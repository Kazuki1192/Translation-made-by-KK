# Translate Desk

Local, static HTML + JS translation editor.

## How to use
1. Open `index.html` in your browser.
2. Paste your OpenAI API key.
3. Pick a source file (one sentence per line).
4. Optional: pick a reference file for context.
5. Click Translate, edit if needed, then Download.

## DOCX replacement workflow (keeps original layout)
The app exports two files:
- `*-translated.docx` (plain DOCX made from translated lines)
- `*-translations.json` (for automated replacement)

To replace paragraph text in the original Word file:
1. Install Python 3 and `python-docx`:
   `pip install python-docx`
2. Run the script:
   `python replace_docx.py --source original.docx --translations original-translations.json`
3. Optional overwrite:
   `python replace_docx.py --source original.docx --translations original-translations.json --inplace`

Note: paragraph styles are preserved, but inline formatting within a paragraph may be lost.
