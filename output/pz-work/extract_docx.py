from pathlib import Path
from docx import Document

source = Path('/Users/ghostmelon/Downloads/Положение о стипендиальном конкурсе_вузы 2026 (1) (2).docx')
target = Path('/Users/ghostmelon/Developer/RSHB/machinery/gruzopotok/output/pz-work/regulations_clean.txt')
doc = Document(source)
lines = []
for block in doc.iter_inner_content():
    if hasattr(block, 'rows'):
        for row in block.rows:
            cells = [' '.join(c.text.split()) for c in row.cells]
            lines.append(' | '.join(cells))
    else:
        text = ' '.join(block.text.split())
        if text:
            lines.append(text)
target.write_text('\n'.join(lines), encoding='utf-8')
print(f'{len(doc.paragraphs)} paragraphs, {len(doc.tables)} tables, {len(lines)} extracted lines')
