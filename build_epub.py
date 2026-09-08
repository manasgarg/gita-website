#!/usr/bin/env python3
"""Build a self-contained EPUB with one Bhagavad Gita verse per spine item."""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).parent
CHAPTERS_DIR = ROOT / "data" / "chapters"
DEFAULT_OUTPUT = ROOT / "dist" / "bhagavad-gita.epub"
BOOK_TITLE = "Śrīmad Bhagavad Gītā"
BOOK_CREATOR = "Translations by Swami Ramsukhdas and Swami Gambirananda"

REQUIRED_FIELDS = (
    "mool_shloka",
    "hindi_translation_ramsukhdas",
    "english_translation_gambirananda",
)

CONTAINER_XML = """<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
"""

STYLESHEET = """@charset "UTF-8";
html { color: #211d18; background: #fffdf8; }
body {
  margin: 0 auto;
  padding: 5%;
  max-width: 42rem;
  font-family: Georgia, "Noto Serif", serif;
  line-height: 1.55;
}
header { margin: 0 0 1.5rem; text-align: center; }
.chapter {
  margin: 0 0 .25rem;
  color: #80602f;
  font-size: .72rem;
  font-weight: normal;
  letter-spacing: .12em;
  text-transform: uppercase;
}
h1 { margin: 0; font-size: 1.1rem; font-weight: normal; }
.reference { margin: .4rem 0 0; color: #766d61; font-size: .82rem; }
section { margin: 1.35rem 0; }
h2 {
  margin: 0 0 .5rem;
  padding-bottom: .25rem;
  border-bottom: 1px solid #d9ccb7;
  color: #80602f;
  font-size: .72rem;
  letter-spacing: .08em;
  text-transform: uppercase;
}
p { margin: 0; orphans: 2; widows: 2; }
.sanskrit, .hindi {
  font-family: "Noto Serif Devanagari", "Nirmala UI", "Kohinoor Devanagari", serif;
}
.sanskrit { font-size: 1.12em; line-height: 1.8; text-align: center; white-space: pre-line; }
.hindi { line-height: 1.7; }
nav ol { padding-left: 1.4rem; }
nav li { margin: .25rem 0; }
nav ol ol { margin-bottom: .75rem; }
a { color: #6f4d1f; text-decoration: none; }
"""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"EPUB output path (default: {DEFAULT_OUTPUT.relative_to(ROOT)})",
    )
    return parser.parse_args()


def load_chapters() -> list[dict]:
    chapters = []
    for path in sorted(CHAPTERS_DIR.glob("*.json")):
        chapter = json.loads(path.read_text(encoding="utf-8"))
        for verse in chapter["verses"]:
            missing = [key for key in REQUIRED_FIELDS if not verse.get("fields", {}).get(key)]
            if missing:
                raise ValueError(f"Verse {verse.get('verse_id')} is missing: {', '.join(missing)}")
        chapters.append(chapter)

    if len(chapters) != 18:
        raise ValueError(f"Expected 18 chapters, found {len(chapters)}")
    return chapters


def xhtml_document(
    title: str,
    body: str,
    language: str = "en",
    stylesheet_href: str = "../styles/book.css",
) -> str:
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="{language}" lang="{language}">
<head>
  <meta charset="UTF-8"/>
  <title>{html.escape(title)}</title>
  <link rel="stylesheet" type="text/css" href="{stylesheet_href}"/>
</head>
<body>
{body}
</body>
</html>
"""


def verse_filename(chapter: int, verse: int) -> str:
    return f"text/ch{chapter:02d}-v{verse:03d}.xhtml"


def render_verse(chapter: dict, verse: dict) -> str:
    chapter_number = chapter["chapter"]
    verse_number = verse["verse"]
    reference = verse["verse_id"]
    fields = verse["fields"]
    title = f"Bhagavad Gita {reference}"
    body = f"""<article class="verse-page" epub:type="chapter">
  <header>
    <p class="chapter">Chapter {chapter_number}</p>
    <h1>{html.escape(chapter['title'])}</h1>
    <p class="reference">Verse {html.escape(reference)}</p>
  </header>
  <section xml:lang="sa-Deva" lang="sa-Deva">
    <h2>Sanskrit</h2>
    <p class="sanskrit">{html.escape(fields['mool_shloka'])}</p>
  </section>
  <section xml:lang="hi" lang="hi">
    <h2>Hindi · Swami Ramsukhdas</h2>
    <p class="hindi">{html.escape(fields['hindi_translation_ramsukhdas'])}</p>
  </section>
  <section xml:lang="en" lang="en">
    <h2>English · Swami Gambirananda</h2>
    <p>{html.escape(fields['english_translation_gambirananda'])}</p>
  </section>
</article>"""
    return xhtml_document(title, body)


def render_navigation(chapters: list[dict]) -> str:
    chapter_items = []
    for chapter in chapters:
        verse_items = []
        for verse in chapter["verses"]:
            href = verse_filename(chapter["chapter"], verse["verse"])
            verse_items.append(
                f'        <li><a href="{href}">Verse {html.escape(verse["verse_id"])}</a></li>'
            )
        chapter_items.append(
            "\n".join([
                f'    <li><a href="{verse_filename(chapter["chapter"], 1)}">'
                f'Chapter {chapter["chapter"]}: {html.escape(chapter["title"])}</a>',
                "      <ol>",
                *verse_items,
                "      </ol>",
                "    </li>",
            ])
        )

    body = "\n".join([
        '  <nav epub:type="toc" id="toc" role="doc-toc">',
        "    <h1>Contents</h1>",
        "    <ol>",
        *chapter_items,
        "    </ol>",
        "  </nav>",
    ])
    return xhtml_document("Contents", body, stylesheet_href="styles/book.css")


def render_ncx(chapters: list[dict], identifier: str) -> str:
    points = []
    play_order = 1
    for chapter in chapters:
        chapter_play_order = play_order
        play_order += 1
        children = []
        for verse in chapter["verses"]:
            href = verse_filename(chapter["chapter"], verse["verse"])
            children.append(f"""      <navPoint id="verse-{chapter['chapter']}-{verse['verse']}" playOrder="{play_order}">
        <navLabel><text>Verse {html.escape(verse['verse_id'])}</text></navLabel>
        <content src="{href}"/>
      </navPoint>""")
            play_order += 1
        points.append(f"""    <navPoint id="chapter-{chapter['chapter']}" playOrder="{chapter_play_order}">
      <navLabel><text>Chapter {chapter['chapter']}: {html.escape(chapter['title'])}</text></navLabel>
      <content src="{verse_filename(chapter['chapter'], 1)}"/>
{chr(10).join(children)}
    </navPoint>""")

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="{identifier}"/></head>
  <docTitle><text>{BOOK_TITLE}</text></docTitle>
  <navMap>
{chr(10).join(points)}
  </navMap>
</ncx>
"""


def render_package(chapters: list[dict], identifier: str, modified: str) -> str:
    manifest_items = []
    spine_items = []
    for chapter in chapters:
        for verse in chapter["verses"]:
            item_id = f"v-{chapter['chapter']}-{verse['verse']}"
            href = verse_filename(chapter["chapter"], verse["verse"])
            manifest_items.append(
                f'    <item id="{item_id}" href="{href}" media-type="application/xhtml+xml"/>'
            )
            spine_items.append(f'    <itemref idref="{item_id}"/>')

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">{identifier}</dc:identifier>
    <dc:title>{BOOK_TITLE}</dc:title>
    <dc:creator>{BOOK_CREATOR}</dc:creator>
    <dc:language>sa</dc:language>
    <dc:language>hi</dc:language>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">{modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="styles/book.css" media-type="text/css"/>
{chr(10).join(manifest_items)}
  </manifest>
  <spine toc="ncx">
{chr(10).join(spine_items)}
  </spine>
</package>
"""


def source_timestamp() -> int:
    value = os.environ.get("SOURCE_DATE_EPOCH")
    return int(value) if value else int(time.time())


def zip_info(path: str, timestamp: int, compress_type: int) -> zipfile.ZipInfo:
    dt = datetime.fromtimestamp(timestamp, timezone.utc)
    year = min(max(dt.year, 1980), 2107)
    info = zipfile.ZipInfo(path, (year, dt.month, dt.day, dt.hour, dt.minute, dt.second))
    info.compress_type = compress_type
    info.external_attr = 0o644 << 16
    return info


def build_epub(output: Path) -> tuple[int, int]:
    chapters = load_chapters()
    source_bytes = b"".join(
        path.read_bytes() for path in sorted(CHAPTERS_DIR.glob("*.json"))
    )
    identifier = f"urn:sha256:{hashlib.sha256(source_bytes).hexdigest()}"
    timestamp = source_timestamp()
    modified = datetime.fromtimestamp(timestamp, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w") as book:
        book.writestr(
            zip_info("mimetype", timestamp, zipfile.ZIP_STORED),
            "application/epub+zip",
        )
        files = {
            "META-INF/container.xml": CONTAINER_XML,
            "EPUB/styles/book.css": STYLESHEET,
            "EPUB/nav.xhtml": render_navigation(chapters),
            "EPUB/toc.ncx": render_ncx(chapters, identifier),
            "EPUB/package.opf": render_package(chapters, identifier, modified),
        }
        for chapter in chapters:
            for verse in chapter["verses"]:
                files[f"EPUB/{verse_filename(chapter['chapter'], verse['verse'])}"] = render_verse(
                    chapter, verse
                )
        for path, content in files.items():
            book.writestr(zip_info(path, timestamp, zipfile.ZIP_DEFLATED), content.encode("utf-8"))

    verse_count = sum(len(chapter["verses"]) for chapter in chapters)
    return verse_count, output.stat().st_size


def main() -> None:
    args = parse_args()
    verse_count, size = build_epub(args.output)
    print(f"Built {args.output} with {verse_count} verses ({size / 1024 / 1024:.1f} MB)")


if __name__ == "__main__":
    main()
