#!/usr/bin/env python3
"""Remove the placeholder-injected hyperlink entry that add_toc_placeholders.py leaves
inside the TOC field's first paragraph (between 'begin+instrText+separate' and the
paragraph end). That entry renders as a numberless duplicate of the first heading;
the 27 plain placeholder paragraphs that follow already cover every heading.
"""
import re
import zipfile
import shutil
import sys

DOCX = sys.argv[1] if len(sys.argv) > 1 else "./output/Solution2_Analysis_Report.docx"
TMP = DOCX + ".tmp"

with zipfile.ZipFile(DOCX, "r") as z:
    names = z.namelist()
    files = {n: z.read(n) for n in names}

doc = files["word/document.xml"].decode("utf-8")

# The first paragraph inside the TOC sdt: begins with fldChar begin, contains
# instrText TOC, then separate, then an injected <w:hyperlink>. Strip that hyperlink
# so the field paragraph holds only the field structure.
m = re.search(r'(<w:p><w:pPr><w:pStyle w:val="TOC1"/>.*?<w:fldChar w:fldCharType="separate"/></w:r>)(<w:hyperlink.*?</w:hyperlink>)(</w:p>)', doc, flags=re.S)
if not m:
    print("pattern not found - no change")
else:
    doc = doc[:m.start(2)] + doc[m.end(2):]
    print("removed injected hyperlink entry from TOC field paragraph")
    files["word/document.xml"] = doc.encode("utf-8")
    with zipfile.ZipFile(TMP, "w", zipfile.ZIP_DEFLATED) as z:
        for n in names:
            z.writestr(n, files[n])
    shutil.move(TMP, DOCX)
    print("done:", DOCX)
