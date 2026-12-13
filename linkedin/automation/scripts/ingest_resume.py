#!/usr/bin/env python3
"""Extract text from a local resume into the ignored JSON draft store."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

if __package__:
    from .profile_store import CONTENT_ROOT, write_private_json
else:
    from profile_store import CONTENT_ROOT, write_private_json


MAX_INPUT_BYTES = 20 * 1024 * 1024
SUPPORTED_FORMATS = {".txt": "txt", ".docx": "docx", ".pdf": "pdf"}

# A PDF can drop the space between two words. The reader then sees one long
# token, such as "Engineerspecializing". Split only where the first part is a
# word a resume uses, so a real word such as "internationalization" stays.
SPLIT_WORDS = frozenset(
    """
    engineer engineers engineering developer developers software senior junior
    specializing experienced experience professional technology technologies
    computer science information university institute project projects
    management manager analyst analytics design designer backend frontend
    internship python java javascript database databases security network
    systems application applications customer support marketing finance
    communication leadership education certification certifications docker
    kubernetes postgresql react node mongodb redis
    """.split()
)

def repair_glued_words(text: str) -> str:
    """Put back a space that PDF extraction dropped inside a long word."""
    import re

    def fix(match: "re.Match[str]") -> str:
        word = match.group(0)
        lowered = word.lower()
        for index in range(5, len(word) - 3):
            if lowered[:index] in SPLIT_WORDS:
                return f"{word[:index]} {word[index:]}"
        return word

    return re.sub(r"[A-Za-z]{12,}", fix, text)


# A PDF can also drop the space before a capital letter, which leaves
# "EngineeredDocker" or "andPostgreSQL". Split at that boundary when both
# parts look like words. A short first part must be a common joining word, so
# a name such as "JavaScript" stays whole.
SHORT_WORDS = frozenset("and the for with open data full web api cross".split())

def repair_camel_words(text: str) -> str:
    """Put back a space that PDF extraction dropped before a capital letter."""
    import re

    def fix(match: "re.Match[str]") -> str:
        word = match.group(0)
        parts: list[str] = []
        start = 0
        index = 1
        while index < len(word) - 2:
            # A new word starts at an uppercase letter after a lowercase one.
            # An acronym keeps its letters: "PostgreSQL" is one word, but
            # "andFFmpegpipe" is "and FFmpegpipe".
            acronym = 0
            while index + acronym < len(word) and word[index + acronym].isupper():
                acronym += 1
            mixed = word[index].isupper() and word[index - 1].islower()
            tail = word[index + acronym : index + acronym + 1]
            if mixed and tail.islower() and (word[index + 1].islower() or acronym >= 2):
                left = word[start:index]
                if (len(left) >= 5 or left.lower() in SHORT_WORDS) and len(word) - index >= 4:
                    parts.append(left)
                    start = index
            index += 1
        parts.append(word[start:])
        return " ".join(parts) if len(parts) > 1 else word

    return re.sub(r"[A-Za-z]{10,}", fix, text)


def _docx_text(source_path: Path) -> str:
    from docx import Document
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    document = Document(str(source_path))

    def blocks_text(container: Any) -> list[str]:
        text: list[str] = []
        for block in container.iter_inner_content():
            if isinstance(block, Paragraph):
                if block.text.strip():
                    text.append(block.text.strip())
            elif isinstance(block, Table):
                for row in block.rows:
                    for cell in row.cells:
                        text.extend(blocks_text(cell))
        return text

    return "\n".join(blocks_text(document))


def _pdf_text(source_path: Path) -> str:
    import re

    from pypdf import PdfReader

    reader = PdfReader(str(source_path), strict=True)
    pages: list[str] = []
    for page in reader.pages:
        # Layout mode keeps words such as "Full" together. Plain mode can split
        # a word when a font uses tight kerning. Fall back on old pypdf builds.
        try:
            text = page.extract_text(extraction_mode="layout") or ""
        except (TypeError, ValueError):
            text = ""
        if not text.strip():
            text = page.extract_text() or ""
        lines = [re.sub(r"\s{2,}", " ", line).strip() for line in text.splitlines()]
        page_text = "\n".join(line for line in lines if line)
        if page_text.strip():
            pages.append(page_text.strip())
    return "\n\n".join(pages)


def extract_resume(source_path: Path, output_path: Path) -> dict[str, Any]:
    """Extract supported resume text and write it privately; never return text."""
    source_path = Path(source_path)
    suffix = source_path.suffix.lower()
    if suffix not in SUPPORTED_FORMATS:
        raise ValueError("resume_format_unsupported")
    if not source_path.is_file():
        raise ValueError("resume_file_missing")
    if source_path.stat().st_size > MAX_INPUT_BYTES:
        raise ValueError("resume_too_large")

    file_format = SUPPORTED_FORMATS[suffix]
    try:
        if file_format == "txt":
            text = source_path.read_text(encoding="utf-8-sig")
        elif file_format == "docx":
            text = _docx_text(source_path)
        else:
            text = _pdf_text(source_path)
    except Exception:
        raise ValueError("resume_parse_failed") from None

    text = repair_glued_words(repair_camel_words(text.strip()))
    status = "ok" if text else "ocr_required" if file_format == "pdf" else "empty"
    draft = {
        "version": 1,
        "sourceName": source_path.name,
        "format": file_format,
        "extractedAt": datetime.now(timezone.utc).isoformat(),
        "text": text,
        "characterCount": len(text),
    }
    write_private_json(Path(output_path), draft)
    return {"status": status, "format": file_format, "characterCount": len(text)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resume_path", type=Path)
    parser.add_argument("--content-root", type=Path, default=CONTENT_ROOT)
    args = parser.parse_args(argv)

    output_path = args.content_root / "local" / "resume-draft.json"
    try:
        result = extract_resume(args.resume_path, output_path)
    except (OSError, ValueError):
        print(json.dumps({"status": "error", "reason": "resume_unreadable"}), file=sys.stderr)
        return 2

    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
