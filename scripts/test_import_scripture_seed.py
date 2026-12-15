import datetime as dt
import hashlib
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from scripts.import_scripture_seed import ImportBlocked, import_sql, parse_seed, parse_usfm_zip, validate_catalog, validate_license


def synthetic_seed(duplicate=False):
    parts = ["INSERT INTO public.testaments (id, name) VALUES (1, 'Antigo'), (2, 'Novo');"]
    parts.append("INSERT INTO public.books (id, name, abbrev, testament_id) VALUES " + ",".join(
        f"({i}, 'Livro {i + 1}', 'L{i}', {1 if i < 39 else 2})" for i in range(66)
    ) + ";")
    verses = [f"({i + 1}, 'blivre', 1, 1, 'Texto sintético {i} com acento: ação e apóstrofo dobrado: ''fé''.', {i})" for i in range(66)]
    if duplicate:
        verses.append(verses[0])
    parts.append("INSERT INTO public.verses (id, version, chapter, verse, text, book_id) VALUES " + ",".join(verses) + ";")
    return "\n".join(parts)


def license_record(proof, source_hash, *, code="blivre", perpetual=False):
    now = dt.datetime.now(dt.timezone.utc)
    return {
        "record_id": "synthetic", "licensor": "Fixture", "license_name": "Fixture CC BY", "license_version": "1.0",
        "license_url": "https://example.invalid/license", "publisher": "Fixture", "source_url": "https://example.invalid/source",
        "source_revision": "fixture-v1", "source_sha256": source_hash, "translation_code": code,
        "display_name": "Fixture", "verified_at": now.isoformat(), "expires_at": None if perpetual else (now + dt.timedelta(days=30)).isoformat(),
        "license_perpetual": perpetual, "proof_sha256": hashlib.sha256(proof).hexdigest(),
        "commercial_use": True, "store_full_text": True, "display_online": True, "clipboard_copy": True, "external_sharing": True,
        "attribution_required": True, "share_alike_required": False, "attribution_text": "Fixture attribution",
        "attribution_url": "https://example.invalid/attribution", "expected_books": 66, "expected_chapters": 66,
        "expected_verses": 66, "known_missing_verses": [], "approval_state": "approved",
    }


def usfm_fixture(path):
    new_testament_codes = ["MAT", "MRK", "LUK", "JHN", "ACT", "ROM", "1CO", "2CO", "GAL", "EPH", "PHP", "COL", "1TH", "2TH", "1TI", "2TI", "TIT", "PHM", "HEB", "JAS", "1PE", "2PE", "1JN", "2JN", "3JN", "JUD", "REV"]
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for i in range(66):
            code = f"O{i:02d}" if i < 39 else new_testament_codes[i - 39]
            archive.writestr(f"{i + 1:02d}-{code}.usfm", f"\\id {code}\n\\ide UTF-8\n\\toc2 Livro {i + 1}\n\\toc3 L{i}\n\\c 1\n\\p\n\\v 1 Palavra \\add preservada\\add* da Escritura. \\f + \\fr 1:1 \\ft nota editorial\\f*\n")


class ScriptureSeedImporterTests(unittest.TestCase):
    def test_parses_sql_fixture_without_modifying_unicode_or_quotes(self):
        catalog = parse_seed(synthetic_seed(), "blivre")
        totals = validate_catalog(catalog)
        self.assertEqual(totals, {"testaments": 2, "books": 66, "chapters": 66, "verses": 66})
        self.assertIn("ação e apóstrofo dobrado: 'fé'.", catalog.verses[0][4])

    def test_rejects_duplicate_references(self):
        catalog = parse_seed(synthetic_seed(duplicate=True), "blivre")
        with self.assertRaisesRegex(ImportBlocked, "Duplicate"):
            validate_catalog(catalog)

    def test_parses_usfm_zip_and_discards_only_editorial_footnotes(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "fixture.zip"
            usfm_fixture(source)
            catalog = parse_usfm_zip(source, "blivre")
            self.assertEqual(validate_catalog(catalog), {"testaments": 2, "books": 66, "chapters": 66, "verses": 66})
            self.assertEqual(catalog.verses[0][4], "Palavra preservada da Escritura.")

    def test_import_sql_is_idempotent_and_preserves_synthetic_text(self):
        catalog = parse_seed(synthetic_seed(), "blivre")
        proof = b"synthetic permission fixture"
        record = license_record(proof, "b" * 64, code="blivre")
        record["display_name"] = "Bíblia Livre"
        record["publisher"] = "Diego Santos, Mario Sérgio e Marco Teles"
        record["source_sha256"] = "b" * 64
        sql = import_sql(catalog, record, False)
        self.assertIn("on conflict(translation_code,book_id,chapter_number,verse_number) do update", sql)
        self.assertIn("ação e apóstrofo dobrado: ''fé''.", sql)
        self.assertIn("values ('blivre','Bíblia Livre','pt','Diego Santos, Mario Sérgio e Marco Teles'", sql)
        self.assertIn("attribution_text", sql)
        self.assertIn("'blivre'", sql)

    def test_license_requires_all_commercial_scopes_source_pin_and_proof(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            proof = root / "permission.htm"
            proof_bytes = b"synthetic permission fixture"
            proof.write_bytes(proof_bytes)
            source_hash = "b" * 64
            record = license_record(proof_bytes, source_hash, perpetual=True)
            record_file = root / "license.json"
            record_file.write_text(json.dumps(record), encoding="utf-8")
            self.assertEqual(validate_license(record_file, proof, source_hash)["record_id"], "synthetic")
            record["external_sharing"] = False
            record_file.write_text(json.dumps(record), encoding="utf-8")
            with self.assertRaisesRegex(ImportBlocked, "explicitly allow"):
                validate_license(record_file, proof, source_hash)

    def test_catalog_requires_expected_totals_and_known_missing_references(self):
        catalog = parse_seed(synthetic_seed(), "blivre")
        record = {"translation_code": "blivre", "expected_books": 66, "expected_chapters": 66,
                  "expected_verses": 65, "known_missing_verses": []}
        with self.assertRaisesRegex(ImportBlocked, "Verses total"):
            validate_catalog(catalog, record)

    def test_missing_source_tables_fail_before_sql_is_built(self):
        with self.assertRaisesRegex(ImportBlocked, "missing"):
            parse_seed("INSERT INTO public.books (id, name, abbrev, testament_id) VALUES (1, 'a', 'a', 1);")


if __name__ == "__main__":
    unittest.main()
