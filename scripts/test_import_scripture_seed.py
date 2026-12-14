import datetime as dt
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from scripts.import_scripture_seed import ImportBlocked, import_sql, parse_seed, validate_catalog, validate_license


def synthetic_seed(duplicate=False):
    parts=["INSERT INTO public.testaments (id, name) VALUES (1, 'Antigo'), (2, 'Novo');"]
    parts.append("INSERT INTO public.books (id, name, abbrev, testament_id) VALUES "+','.join(
        f"({i}, 'Livro {i+1}', 'L{i}', {1 if i<39 else 2})" for i in range(66))+";")
    verses=[f"({i+1}, 'nvi', 1, 1, 'Texto sintético {i} com acento: ação e apóstrofo dobrado: ''fé''.', {i})" for i in range(66)]
    if duplicate: verses.append(verses[0])
    parts.append("INSERT INTO public.verses (id, version, chapter, verse, text, book_id) VALUES "+','.join(verses)+";")
    return '\n'.join(parts)


class ScriptureSeedImporterTests(unittest.TestCase):
    def test_parses_synthetic_fixture_without_modifying_unicode_or_quotes(self):
        catalog=parse_seed(synthetic_seed())
        totals=validate_catalog(catalog,strict=False)
        self.assertEqual(totals,{'testaments':2,'books':66,'chapters':66,'verses':66})
        self.assertIn("ação e apóstrofo dobrado: 'fé'.",catalog.verses[0][4])

    def test_rejects_duplicate_references(self):
        catalog=parse_seed(synthetic_seed(duplicate=True))
        with self.assertRaisesRegex(ImportBlocked,'Duplicate'):
            validate_catalog(catalog,strict=False)

    def test_import_sql_is_idempotent_and_preserves_synthetic_text(self):
        catalog=parse_seed(synthetic_seed())
        now=dt.datetime.now(dt.timezone.utc)
        record={'record_id':'synthetic','display_name':'NVI','publisher':'Fixture','source_url':'https://example.invalid/seed.sql','source_revision':'a'*40,'source_sha256':'b'*64,'license_name':'synthetic test only',
          'license_url':'https://example.invalid/license','proof_sha256':'a'*64,
          'verified_at':now.isoformat(),'expires_at':(now+dt.timedelta(days=20)).isoformat()}
        sql=import_sql(catalog,record,False,strict=False)
        self.assertIn('on conflict(translation_code,book_id,chapter_number,verse_number) do update',sql)
        self.assertIn("ação e apóstrofo dobrado: ''fé''.",sql)
        self.assertIn("values ('nvi','NVI','pt','Fixture'",sql)
        self.assertIn("source_sha256",sql)

    def test_license_requires_all_granted_uses_and_matching_written_proof(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); proof=root/'permission.pdf'; proof.write_bytes(b'synthetic permission fixture')
            seed_hash='b'*64; now=dt.datetime.now(dt.timezone.utc)
            record={'record_id':'synthetic','licensor':'Fixture','license_name':'test','license_url':'https://example.invalid/license',
              'publisher':'Fixture','source_url':'https://example.invalid/seed.sql','source_revision':'a'*40,
              'translation_code':'nvi','display_name':'NVI','approval_state':'approved',
              'verified_at':now.isoformat(),'expires_at':(now+dt.timedelta(days=30)).isoformat(),
              'proof_sha256':hashlib.sha256(proof.read_bytes()).hexdigest(),'source_sha256':seed_hash,
              'commercial_use':True,'store_full_text':True,'display_online':True,'clipboard_copy':True,'external_sharing':True}
            record_file=root/'license.json'; record_file.write_text(json.dumps(record),encoding='utf-8')
            self.assertEqual(validate_license(record_file,proof,seed_hash)['record_id'],'synthetic')
            record['external_sharing']=False; record_file.write_text(json.dumps(record),encoding='utf-8')
            with self.assertRaisesRegex(ImportBlocked,'explicitly cover'):
                validate_license(record_file,proof,seed_hash)

    def test_missing_source_tables_fail_before_any_sql_is_built(self):
        with self.assertRaisesRegex(ImportBlocked,'missing'):
            parse_seed("INSERT INTO public.books (id, name, abbrev, testament_id) VALUES (1, 'a', 'a', 1);")


if __name__=='__main__': unittest.main()
