#!/usr/bin/env python3
"""Post-process the generated report docx (docx skill toc.md requirements):
1. Remove empty <w:pgNumType/> elements (confuses WPS).
2. Patch footer PAGE fields with explicit format switches:
   - footer referenced by the front-matter section (Roman) -> PAGE \\* ROMAN \\* MERGEFORMAT
   - footer referenced by the body section (Arabic)       -> PAGE \\* arabic \\* MERGEFORMAT
Footer files are resolved via document.xml sectPr footerReference r:id -> document.xml.rels.
"""
import re
import sys
import zipfile
import shutil

DOCX = sys.argv[1] if len(sys.argv) > 1 else "./output/Solution2_Analysis_Report.docx"
TMP = DOCX + ".tmp"

with zipfile.ZipFile(DOCX, "r") as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

doc = files["word/document.xml"].decode("utf-8")

# 1. remove empty pgNumType
doc, n_removed = re.subn(r"<w:pgNumType/>", "", doc)

# 2. map sectPr order -> footerReference ids (default footers only)
sect_prs = re.findall(r"<w:sectPr[^>]*>.*?</w:sectPr>|<w:sectPr[^>]*/>", doc, flags=re.S)
refs = []  # (section_index, rid)
for i, sp in enumerate(sect_prs):
    m = re.findall(r'<w:footerReference w:type="default" r:id="(rId\d+)"', sp)
    refs.append((i, m[0] if m else None))
print("sections:", len(sect_prs), "footer refs:", refs)

rels = files["word/_rels/document.xml.rels"].decode("utf-8")
rid_to_file = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="(footer\d+\.xml)"', rels))

# section 0 = cover (no footer), section 1 = front matter (Roman), section 2 = body (Arabic)
fmt_for_section = {1: "ROMAN", 2: "arabic"}
patched = []
for idx, rid in refs:
    if rid is None:
        continue
    fname = "word/" + rid_to_file.get(rid, "")
    if fname not in files:
        continue
    fmt = fmt_for_section.get(idx)
    if fmt is None:
        continue
    xml = files[fname].decode("utf-8")
    xml2, n = re.subn(
        r"(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)",
        r"\1 PAGE \\* " + fmt + r" \\* MERGEFORMAT \2",
        xml)
    if n:
        files[fname] = xml2.encode("utf-8")
        patched.append((fname, fmt, n))

files["word/document.xml"] = doc.encode("utf-8")
print("pgNumType removed:", n_removed, "| footers patched:", patched)

with zipfile.ZipFile(TMP, "w", zipfile.ZIP_DEFLATED) as z:
    for n in names:
        z.writestr(n, files[n])
shutil.move(TMP, DOCX)
print("post-processing complete:", DOCX)
