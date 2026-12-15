#!/usr/bin/env python3
"""Import an externally sourced, explicitly licensed Bible catalog.

Supports Bible Edge's INSERT-only SQL and eBible.org USFM ZIP packages. Source
text is never included with this script. Dry-run is the default; --apply uses
psql --single-transaction. Rights records and proof files are reviewed inputs.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator


class ImportBlocked(Exception):
    pass


@dataclass(frozen=True)
class Catalog:
    testaments: list[tuple[int, str]]
    books: list[tuple[int, str, str, int]]
    verses: list[tuple[int, str, int, int, str, int]]
    omissions: list[str]


USFM_INLINE_MARKERS = {"add", "rq"}
NEW_TESTAMENT_BOOKS = {
    "MAT", "MRK", "LUK", "JHN", "ACT", "ROM", "1CO", "2CO", "GAL", "EPH",
    "PHP", "COL", "1TH", "2TH", "1TI", "2TI", "TIT", "PHM", "HEB", "JAS",
    "1PE", "2PE", "1JN", "2JN", "3JN", "JUD", "REV",
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def statements(source: str) -> Iterator[str]:
    start = index = 0
    quoted = comment = False
    while index < len(source):
        char = source[index]
        if comment:
            if char == "\n":
                comment = False
        elif quoted:
            if char == "'":
                if index + 1 < len(source) and source[index + 1] == "'":
                    index += 1
                else:
                    quoted = False
        elif char == "-" and index + 1 < len(source) and source[index + 1] == "-":
            comment = True
            index += 1
        elif char == "'":
            quoted = True
        elif char == ";":
            value = source[start:index].strip()
            if value:
                yield value
            start = index + 1
        index += 1
    if source[start:].strip():
        raise ImportBlocked("SQL source ends with an incomplete statement.")


def values(payload: str) -> list[list[int | str | None]]:
    rows: list[list[int | str | None]] = []
    index = 0

    def whitespace() -> None:
        nonlocal index
        while index < len(payload) and payload[index].isspace():
            index += 1

    while True:
        whitespace()
        if index >= len(payload):
            return rows
        if payload[index] == ",":
            index += 1
            continue
        if payload[index] != "(":
            raise ImportBlocked("Unsupported SQL value syntax.")
        index += 1
        row: list[int | str | None] = []
        while True:
            whitespace()
            if index >= len(payload):
                raise ImportBlocked("Unclosed SQL row.")
            if payload[index] == "'":
                index += 1
                chars: list[str] = []
                while index < len(payload):
                    if payload[index] == "'":
                        if index + 1 < len(payload) and payload[index + 1] == "'":
                            chars.append("'")
                            index += 2
                            continue
                        index += 1
                        break
                    chars.append(payload[index])
                    index += 1
                else:
                    raise ImportBlocked("Unclosed SQL string.")
                row.append("".join(chars))
            else:
                match = re.match(r"(?i)(null)|(-?\d+)", payload[index:])
                if not match:
                    raise ImportBlocked("Unsupported SQL scalar.")
                token = match.group(0)
                row.append(None if token.lower() == "null" else int(token))
                index += len(token)
            whitespace()
            if index < len(payload) and payload[index] == ",":
                index += 1
                continue
            if index < len(payload) and payload[index] == ")":
                index += 1
                rows.append(row)
                break
            raise ImportBlocked("Unsupported SQL row delimiter.")


def parse_seed(source: str, translation_code: str = "nvi") -> Catalog:
    expected = {
        "public.testaments": ("id", "name"),
        "public.books": ("id", "name", "abbrev", "testament_id"),
        "public.verses": ("id", "version", "chapter", "verse", "text", "book_id"),
    }
    testaments: list[tuple[int, str]] = []
    books: list[tuple[int, str, str, int]] = []
    verses: list[tuple[int, str, int, int, str, int]] = []
    omissions: list[str] = []
    found: set[str] = set()
    for statement in statements(source):
        match = re.match(r"\s*INSERT\s+INTO\s+([\w.]+)\s*\(([^)]+)\)\s*VALUES\s*(.*)\s*$", statement, re.I | re.S)
        if not match:
            if re.match(r"\s*INSERT\s+INTO\s+", statement, re.I):
                raise ImportBlocked("Unexpected INSERT format.")
            continue
        table = match.group(1).lower()
        if table not in expected:
            raise ImportBlocked(f"Unexpected insert target {table}; no rows were written.")
        columns = tuple(column.strip().lower() for column in match.group(2).split(","))
        if columns != expected[table]:
            raise ImportBlocked(f"Unexpected source columns for {table}.")
        found.add(table)
        for row in values(match.group(3)):
            if len(row) != len(expected[table]) or any(value is None for value in row):
                raise ImportBlocked(f"Unexpected row shape in {table}.")
            try:
                if table == "public.testaments":
                    testaments.append((int(row[0]), str(row[1])))
                elif table == "public.books":
                    books.append((int(row[0]), str(row[1]), str(row[2]), int(row[3])))
                else:
                    code = str(row[1]).casefold()
                    if code != translation_code.casefold():
                        raise ImportBlocked("Source translation code does not match the approved record.")
                    verses.append((int(row[0]), code, int(row[2]), int(row[3]), str(row[4]), int(row[5])))
            except (ValueError, TypeError, IndexError) as error:
                if isinstance(error, ImportBlocked):
                    raise
                raise ImportBlocked(f"Malformed row in {table}.") from error
    if found != set(expected):
        raise ImportBlocked("Source is missing a required catalog table.")
    return Catalog(testaments, books, verses, omissions)


def _strip_usfm_verse_markup(value: str) -> str:
    # Footnotes are editorial apparatus, not verse text. Inline addition/quote
    # markers are formatting: remove markers while preserving their words.
    value, footnotes = re.subn(r"\\f\s.*?\\f\*", "", value)
    if "\\f" in value or footnotes < 0:
        raise ImportBlocked("Malformed USFM footnote marker.")
    value = re.sub(r"\s*\\(?:add|rq)\*?\s*", " ", value)
    if re.search(r"\\[A-Za-z][A-Za-z0-9*+-]*", value):
        raise ImportBlocked("Unsupported inline USFM marker inside verse text.")
    return value.strip()


def parse_usfm_zip(path: Path, translation_code: str) -> Catalog:
    try:
        archive = zipfile.ZipFile(path)
    except (OSError, zipfile.BadZipFile) as error:
        raise ImportBlocked("USFM package is missing or invalid.") from error
    with archive:
        files = sorted(
            (name for name in archive.namelist() if name.lower().endswith(".usfm")),
            key=lambda name: int(re.match(r"^(\d+)-", Path(name).name).group(1)) if re.match(r"^(\d+)-", Path(name).name) else 999,
        )
        if len(files) != 66:
            raise ImportBlocked("Expected exactly 66 USFM book files.")
        testament_names: list[tuple[int, str]] = [(1, "Antigo Testamento"), (2, "Novo Testamento")]
        book_rows: list[tuple[int, str, str, int]] = []
        verse_rows: list[tuple[int, str, int, int, str, int]] = []
        omissions: list[str] = []
        seen_codes: set[str] = set()
        source_id = 0
        source_row_id = 0
        for filename in files:
            try:
                content = archive.read(filename).decode("utf-8-sig")
            except (UnicodeError, KeyError) as error:
                raise ImportBlocked("USFM book is not valid UTF-8.") from error
            code_match = re.search(r"^\\id\s+([^\s]+)", content, re.M)
            name_match = re.search(r"^\\toc2\s+(.+?)\s*$", content, re.M)
            abbrev_match = re.search(r"^\\toc3\s+(.+?)\s*$", content, re.M)
            if not code_match or not name_match or not abbrev_match:
                raise ImportBlocked("USFM book is missing its ID or display metadata.")
            source_code = code_match.group(1).upper()
            if source_code in seen_codes:
                raise ImportBlocked("Duplicate USFM book ID.")
            seen_codes.add(source_code)
            testament_id = 2 if source_code in NEW_TESTAMENT_BOOKS else 1
            name, abbreviation = name_match.group(1), abbrev_match.group(1)
            if not name.strip() or not abbreviation.strip():
                raise ImportBlocked("USFM book display metadata is empty.")
            book_id = source_id
            book_rows.append((book_id, name, abbreviation, testament_id))
            source_id += 1

            chapter = 0
            for line in content.splitlines():
                chapter_match = re.match(r"^\\c\s+(\d+)\s*$", line)
                if chapter_match:
                    chapter = int(chapter_match.group(1))
                    if chapter < 1:
                        raise ImportBlocked("Invalid USFM chapter number.")
                    continue
                verse_match = re.match(r"^\\v\s+(\d+)(?:\s+(.*))?$", line)
                if verse_match:
                    if chapter < 1:
                        raise ImportBlocked("USFM verse appears before its chapter.")
                    verse_number = int(verse_match.group(1))
                    text = _strip_usfm_verse_markup(verse_match.group(2) or "")
                    if not text:
                        omissions.append(f"{name} {chapter}:{verse_number}")
                        continue
                    verse_rows.append((source_row_id, translation_code.casefold(), chapter, verse_number, text, book_id))
                    source_row_id += 1
        if len(seen_codes) != 66 or seen_codes & NEW_TESTAMENT_BOOKS != NEW_TESTAMENT_BOOKS:
            raise ImportBlocked("USFM canonical book coverage is incomplete.")
        if any(row[3] != 1 for row in book_rows[:39]) or any(row[3] != 2 for row in book_rows[39:]):
            raise ImportBlocked("USFM files are not ordered as the 66-book Protestant canon.")
        return Catalog(testament_names, book_rows, verse_rows, omissions)


def validate_catalog(catalog: Catalog, record: dict[str, Any] | None = None) -> dict[str, int]:
    testament_ids = {row[0] for row in catalog.testaments}
    if len(testament_ids) != len(catalog.testaments) or testament_ids != {1, 2}:
        raise ImportBlocked("Expected two unique testaments.")
    source_book_ids = [row[0] for row in catalog.books]
    if len(source_book_ids) != 66 or len(set(source_book_ids)) != 66:
        raise ImportBlocked("Expected 66 unique canonical books.")
    if len({name.casefold() for _, name, _, _ in catalog.books}) != 66 or len({abbr.casefold() for _, _, abbr, _ in catalog.books}) != 66:
        raise ImportBlocked("Duplicate book names or abbreviations in source.")
    if any(not name.strip() or not abbrev.strip() or testament not in testament_ids for _, name, abbrev, testament in catalog.books):
        raise ImportBlocked("Invalid book metadata or testament reference.")

    keys: set[tuple[str, int, int, int]] = set()
    row_ids: set[int] = set()
    chapters: dict[tuple[int, int], set[int]] = {}
    for row_id, translation, chapter, verse, text, book_id in catalog.verses:
        key = (translation.casefold(), book_id, chapter, verse)
        if translation.casefold() != (record or {}).get("translation_code", translation).casefold() or book_id not in set(source_book_ids) or chapter < 1 or verse < 1 or not text.strip():
            raise ImportBlocked("Invalid translation, book, chapter, verse or empty verse text.")
        if "\x00" in text or any(ord(char) < 32 and char not in "\n\r\t" for char in text):
            raise ImportBlocked("Verse contains a character PostgreSQL cannot store.")
        if key in keys or row_id in row_ids:
            raise ImportBlocked("Duplicate verse key or source row id.")
        keys.add(key)
        row_ids.add(row_id)
        chapters.setdefault((book_id, chapter), set()).add(verse)
    if {book for book, _ in chapters} != set(source_book_ids):
        raise ImportBlocked("A book has no verses.")
    for book_id in source_book_ids:
        numbers = sorted(chapter for book, chapter in chapters if book == book_id)
        if numbers != list(range(1, numbers[-1] + 1)):
            raise ImportBlocked("A book has a missing chapter number.")

    totals = {"testaments": len(catalog.testaments), "books": len(catalog.books), "chapters": len(chapters), "verses": len(catalog.verses)}
    if record:
        for name in ("books", "chapters", "verses"):
            expected = record.get(f"expected_{name}")
            if not isinstance(expected, int) or expected != totals[name]:
                raise ImportBlocked(f"{name.title()} total does not match the approved source manifest.")
        expected_missing = set(record.get("known_missing_verses", []))
        actual_missing: set[str] = set()
        for book_id, name, _, _ in catalog.books:
            for (verse_book_id, chapter), numbers in chapters.items():
                if verse_book_id != book_id:
                    continue
                actual_missing.update(f"{name} {chapter}:{number}" for number in set(range(1, max(numbers) + 1)) - numbers)
        actual_missing.update(catalog.omissions)
        if actual_missing != expected_missing:
            raise ImportBlocked("Missing verse references differ from the approved source manifest.")
    return totals


def validate_license(record_file: Path, proof_file: Path, source_hash: str) -> dict[str, Any]:
    try:
        record = json.loads(record_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ImportBlocked("License record is missing or invalid.") from error
    fields = (
        "record_id", "licensor", "license_name", "license_version", "license_url", "publisher",
        "source_url", "source_revision", "translation_code", "display_name", "verified_at",
        "proof_sha256", "source_sha256", "attribution_text", "attribution_url",
    )
    if any(not isinstance(record.get(field), str) or not record[field].strip() for field in fields):
        raise ImportBlocked("License record is missing provenance or attribution metadata.")
    if record.get("approval_state") != "approved" or not re.fullmatch(r"[a-z0-9_-]{2,24}", record["translation_code"]):
        raise ImportBlocked("An explicitly reviewed license record and valid translation code are required.")
    scopes = ("commercial_use", "store_full_text", "display_online", "clipboard_copy", "external_sharing")
    if not all(record.get(scope) is True for scope in scopes):
        raise ImportBlocked("License must explicitly allow commercial use, storage, display, copy and sharing.")
    if not record["license_url"].startswith("https://") or not record["source_url"].startswith("https://") or not record["attribution_url"].startswith("https://"):
        raise ImportBlocked("License, source and attribution URLs must use HTTPS.")
    if record["source_sha256"].lower() != source_hash:
        raise ImportBlocked("Source package checksum does not match the approved manifest.")
    try:
        verified = dt.datetime.fromisoformat(record["verified_at"].replace("Z", "+00:00"))
    except ValueError as error:
        raise ImportBlocked("License verification date must be an ISO 8601 timestamp.") from error
    if not verified.tzinfo or verified > dt.datetime.now(dt.timezone.utc):
        raise ImportBlocked("License approval is missing a timezone or future-dated.")
    perpetual = record.get("license_perpetual") is True
    expires_at = record.get("expires_at")
    if perpetual:
        if expires_at is not None:
            raise ImportBlocked("Perpetual licenses must not have a fictitious expiry date.")
    else:
        if not isinstance(expires_at, str):
            raise ImportBlocked("An expiring license needs an explicit expiry date.")
        try:
            expires = dt.datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
        except ValueError as error:
            raise ImportBlocked("License expiry must be an ISO 8601 timestamp.") from error
        if not expires.tzinfo or expires <= dt.datetime.now(dt.timezone.utc) or expires <= verified:
            raise ImportBlocked("License approval is expired or has an invalid expiry date.")
    if not proof_file.is_file() or sha256_file(proof_file) != record["proof_sha256"].lower():
        raise ImportBlocked("License proof is missing or its checksum does not match.")
    return record


def quote(value: str) -> str:
    if "\x00" in value:
        raise ImportBlocked("NUL cannot be stored in PostgreSQL text.")
    return "'" + value.replace("'", "''") + "'"


def import_sql(catalog: Catalog, record: dict[str, Any], activate: bool) -> str:
    totals = validate_catalog(catalog, record)
    verified = dt.datetime.fromisoformat(record["verified_at"].replace("Z", "+00:00")).astimezone(dt.timezone.utc).isoformat()
    expires_at = record.get("expires_at")
    expiry_sql = quote(dt.datetime.fromisoformat(expires_at.replace("Z", "+00:00")).astimezone(dt.timezone.utc).isoformat()) if expires_at else "null"
    code = record["translation_code"].casefold()
    license_values = [
        quote(code), quote(record["display_name"]), "'pt'", quote(record["publisher"]), quote(record["source_url"]),
        quote(record["source_revision"]), quote(record["source_sha256"].lower()), quote(record["license_name"]),
        quote(record["license_version"]), quote(record["license_url"]), quote(record["record_id"]),
        quote(record["proof_sha256"].lower()), quote(record["attribution_text"]), quote(record["attribution_url"]),
        str(record.get("attribution_required", True)).lower(), str(record.get("share_alike_required", False)).lower(),
        str(record.get("license_perpetual", False)).lower(), "true", "true", "true", "true", "true",
        quote(verified), expiry_sql, str(activate).lower(),
    ]
    columns = "code,display_name,language_code,publisher,source_url,source_revision,source_sha256,license_name,license_version,license_url,license_record_id,license_document_sha256,attribution_text,attribution_url,attribution_required,share_alike_required,license_perpetual,commercial_use_allowed,storage_allowed,display_allowed,clipboard_copy_allowed,external_sharing_allowed,license_verified_at,license_expires_at,active"
    updates = """display_name=excluded.display_name,language_code=excluded.language_code,publisher=excluded.publisher,source_url=excluded.source_url,source_revision=excluded.source_revision,source_sha256=excluded.source_sha256,license_name=excluded.license_name,license_version=excluded.license_version,license_url=excluded.license_url,license_record_id=excluded.license_record_id,license_document_sha256=excluded.license_document_sha256,attribution_text=excluded.attribution_text,attribution_url=excluded.attribution_url,attribution_required=excluded.attribution_required,share_alike_required=excluded.share_alike_required,license_perpetual=excluded.license_perpetual,commercial_use_allowed=true,storage_allowed=true,display_allowed=true,clipboard_copy_allowed=true,external_sharing_allowed=true,license_verified_at=excluded.license_verified_at,license_expires_at=excluded.license_expires_at,active=excluded.active"""
    output = [
        "set standard_conforming_strings=on;",
        f"insert into public.scripture_translations ({columns}) values ({','.join(license_values)}) on conflict(code) do update set {updates};",
    ]
    source_to_catalog_id: dict[int, int] = {}
    for source_id, name, abbreviation, testament_id in catalog.books:
        book_id = source_id + 1
        source_to_catalog_id[source_id] = book_id
        testament = "old" if testament_id == 1 else "new"
        output.append(f"insert into public.scripture_books(id,name,abbreviation,testament,sort_order) values({book_id},{quote(name)},{quote(abbreviation)},{quote(testament)},{book_id}) on conflict(id) do update set name=excluded.name,abbreviation=excluded.abbreviation,testament=excluded.testament,sort_order=excluded.sort_order;")
    chapter_keys = sorted({(source_to_catalog_id[book], chapter) for _, _, chapter, _, _, book in catalog.verses})
    for book_id, chapter in chapter_keys:
        output.append(f"insert into public.scripture_chapters(book_id,chapter_number) values({book_id},{chapter}) on conflict do nothing;")
    batch: list[str] = []
    for _, _, chapter, verse, text, source_book in catalog.verses:
        batch.append(f"({quote(code)},{source_to_catalog_id[source_book]},{chapter},{verse},{quote(text)})")
        if len(batch) == 500:
            output.append(f"insert into public.scripture_verses(translation_code,book_id,chapter_number,verse_number,text) values {','.join(batch)} on conflict(translation_code,book_id,chapter_number,verse_number) do update set text=excluded.text;")
            batch.clear()
    if batch:
        output.append(f"insert into public.scripture_verses(translation_code,book_id,chapter_number,verse_number,text) values {','.join(batch)} on conflict(translation_code,book_id,chapter_number,verse_number) do update set text=excluded.text;")
    output.append(
        "do $$ begin "
        f"if (select count(*) from public.scripture_books)<>{totals['books']} then raise exception 'scripture book count mismatch'; end if; "
        f"if (select count(*) from public.scripture_chapters)<>{totals['chapters']} then raise exception 'scripture chapter count mismatch'; end if; "
        f"if (select count(*) from public.scripture_verses where translation_code={quote(code)})<>{totals['verses']} then raise exception 'scripture verse count mismatch'; end if; "
        "end $$;"
    )
    return "\n".join(output) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--format", choices=("auto", "bibleedge-sql", "usfm-zip"), default="auto")
    parser.add_argument("--translation-code")
    parser.add_argument("--license-record", type=Path, required=True)
    parser.add_argument("--license-proof", type=Path, required=True)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--activate", action="store_true")
    args = parser.parse_args(argv)
    try:
        if not args.source.is_file():
            raise ImportBlocked("Source file not found.")
        digest = sha256_file(args.source)
        record = validate_license(args.license_record, args.license_proof, digest)
        if args.translation_code and args.translation_code.casefold() != record["translation_code"].casefold():
            raise ImportBlocked("CLI translation code differs from the approved license record.")
        source_format = args.format
        if source_format == "auto":
            source_format = "usfm-zip" if zipfile.is_zipfile(args.source) else "bibleedge-sql"
        if source_format == "usfm-zip":
            catalog = parse_usfm_zip(args.source, record["translation_code"])
        else:
            catalog = parse_seed(args.source.read_text(encoding="utf-8"), record["translation_code"])
        totals = validate_catalog(catalog, record)
        sql = import_sql(catalog, record, args.activate)
        print(f"Validated {totals['books']} books, {totals['chapters']} chapters and {totals['verses']} verses; source SHA-256 {digest}.")
        if not args.apply:
            print("Dry run only; database unchanged.")
            return 0
        database_url = os.environ.get("DATABASE_URL")
        psql = shutil.which("psql")
        if not database_url or not psql:
            raise ImportBlocked("--apply requires DATABASE_URL and psql.")
        result = subprocess.run([psql, "-X", "--single-transaction", "-v", "ON_ERROR_STOP=1", "--dbname", database_url, "-f", "-"], input=sql, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
        if result.returncode:
            print("Import rolled back. psql output suppressed to avoid printing source text.", file=sys.stderr)
            return result.returncode
        print("Import committed; book, chapter and verse totals verified.")
        return 0
    except (ImportBlocked, OSError, UnicodeError) as error:
        print("Import blocked: " + (str(error) if isinstance(error, ImportBlocked) else "input could not be read."), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
