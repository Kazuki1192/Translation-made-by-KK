import argparse
import json
from pathlib import Path

from docx import Document


def replace_docx(source_path: Path, translations_path: Path, inplace: bool) -> Path:
    with translations_path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)

    lines = data.get("lines", [])
    if not isinstance(lines, list):
        raise ValueError("Invalid translations file: 'lines' must be a list.")

    doc = Document(str(source_path))
    paragraphs = doc.paragraphs

    for i in range(min(len(lines), len(paragraphs))):
        paragraphs[i].text = lines[i]

    if len(lines) > len(paragraphs):
        for line in lines[len(paragraphs) :]:
            doc.add_paragraph(line)

    output_path = source_path if inplace else source_path.with_name(f"{source_path.stem}-replaced.docx")
    doc.save(str(output_path))
    return output_path


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Replace DOCX paragraph text using the exported translations JSON."
    )
    parser.add_argument("--source", required=True, help="Path to the original .docx file")
    parser.add_argument(
        "--translations", required=True, help="Path to the *-translations.json file"
    )
    parser.add_argument(
        "--inplace",
        action="store_true",
        help="Overwrite the original file instead of creating *-replaced.docx",
    )
    args = parser.parse_args()

    source_path = Path(args.source).expanduser().resolve()
    translations_path = Path(args.translations).expanduser().resolve()

    if not source_path.exists():
        raise FileNotFoundError(f"Source file not found: {source_path}")
    if not translations_path.exists():
        raise FileNotFoundError(f"Translations file not found: {translations_path}")

    output_path = replace_docx(source_path, translations_path, args.inplace)
    print(f"Saved: {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
