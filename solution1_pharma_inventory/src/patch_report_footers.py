#!/usr/bin/env python3
"""Post-process the report docx per docx skill toc.md:
- footer PAGE fields get explicit \\* ROMAN / \\* arabic switches
- empty <w:pgNumType/> removed from sections without pageNumbers"""
import re
import shutil
import zipfile
from pathlib import Path

DOC = Path("/home/z/my-project/download/Pharmacy_Inventory_Intelligence_Report.docx")
TMP = Path("/tmp/report_patch")
if TMP.exists():
    shutil.rmtree(TMP)
TMP.mkdir(parents=True)

with zipfile.ZipFile(DOC) as z:
    z.extractall(TMP)

# 1. document.xml: find section order; footer rIds per section
doc_xml = (TMP / "word" / "document.xml").read_text(encoding="utf-8")
n_empty = len(re.findall(r"<w:pgNumType/>", doc_xml))
doc_xml = doc_xml.replace("<w:pgNumType/>", "")
(TMP / "word" / "document.xml").write_text(doc_xml, encoding="utf-8")

# map footer rels -> file names
rels = (TMP / "word" / "_rels" / "document.xml.rels").read_text(encoding="utf-8")
rel_map = dict(re.findall(r'Id="([^"]+)"[^>]*Target="(footer\d+\.xml)"', rels))

# identify which sections use ROMAN vs arabic: sectPr blocks in order
sects = re.findall(r"<w:sectPr[ >].*?</w:sectPr>", doc_xml, flags=re.S)
print(f"sections: {len(sects)}; empty pgNumType removed: {n_empty}")
footer_fmt = {}
for s in sects:
    fids = re.findall(r'<w:footerReference[^>]*r:id="([^"]+)"', s)
    fmt = "ROMAN" if 'w:fmt="upperRoman"' in s else ("arabic" if 'w:fmt="decimal"' in s else None)
    for fid in fids:
        f = rel_map.get(fid)
        if f and fmt:
            footer_fmt[f] = fmt
print("footer formats:", footer_fmt)

for fname, fmt in footer_fmt.items():
    p = TMP / "word" / fname
    if not p.exists():
        continue
    xml = p.read_text(encoding="utf-8")
    xml2 = re.sub(r"(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)",
                  rf"\1 PAGE \\* {fmt} \\* MERGEFORMAT \2", xml)
    if xml2 != xml:
        p.write_text(xml2, encoding="utf-8")
        print(f"patched {fname} -> {fmt}")

# rezip
out = Path("/tmp/report_patched.docx")
if out.exists():
    out.unlink()
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in sorted(TMP.rglob("*")):
        if f.is_file():
            z.write(f, f.relative_to(TMP).as_posix())
shutil.move(out, DOC)
print("post-processing complete:", DOC)
