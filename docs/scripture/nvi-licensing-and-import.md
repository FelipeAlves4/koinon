# NVI licensing and guarded import

**Status:** NVI remains blocked pending signed written authorization. No Bible Edge code or NVI text is included in Salmo23. The independent importer now supports the separately licensed BLIVRE catalog; see [Open Scripture integration](open-scripture-integration.md). The NVI translation remains disabled.

## Rights status

The Bible Edge repository identifies its payload as NVI and its `package.json` declares ISC for the software. The repository does not provide a separate NVI text license. ISC software terms do not grant rights to the translation.

Biblica's current permissions page says Bible text is copyrighted, use in an app or website requires written permission, and full Bible licenses are granted to registered legal entities. It separately describes limits for general quotations and distinguishes commercial use. Those general quotation limits do not authorize importing and storing a full translation. The exact agreement must cover Salmo23's actual product, commercial model, full-text storage/backups, online display, member copy, external sharing, territories, term, and the source edition. Native share/copy controls must stay disabled unless those uses are expressly covered.

No authorization document was provided for this change. The NVI data was not imported into Salmo23 or Supabase. The only examination of the candidate seed was structural: in a temporary audit checkout, the importer parser verified 2 testament rows, 66 books, 1,187 chapters and 31,062 unique verse references, with continuous chapter and verse numbering. The seed's SHA-256 in that audit checkout was `C15C5403D36AAD82735743382E86F6583530F10DE1AEE5F0426BA1069D107276`. The parser reported no verse text; no text was committed to the Salmo23 repository.

## Approval record

Before import, the legal/product owner must review the signed agreement and create an external JSON record (keep it outside Git) with these fields:

```json
{
  "approval_state": "approved",
  "record_id": "internal approval identifier",
  "licensor": "rights holder named in agreement",
  "license_name": "written agreement title",
  "license_url": "https://official-rights-page.example/",
  "publisher": "publisher named in agreement",
  "source_url": "https://github.com/rribeiro1/bible-edge/blob/<reviewed-commit>/seed/data.sql",
  "source_revision": "exact Git commit or immutable source revision",
  "source_sha256": "sha256 of the authorized seed/data.sql file",
  "translation_code": "nvi",
  "display_name": "NVI",
  "verified_at": "2026-12-14T12:00:00Z",
  "expires_at": "2027-12-14T12:00:00Z",
  "proof_sha256": "sha256 of the signed permission document",
  "commercial_use": true,
  "store_full_text": true,
  "display_online": true,
  "clipboard_copy": true,
  "external_sharing": true
}
```

Every scope must be explicitly granted. `true` is a statement from the human reviewer, not a conclusion made by the importer. The importer binds its run to the exact proof and seed checksums, blocks an expired/mismatched/partial grant, and defaults to dry-run. Keep the signed document, record, owner approval, permitted territories, edition, and renewal reminder in the organization's controlled legal records.

## Import procedure after approval

1. Obtain `seed/data.sql` through the approved channel and verify it is the edition covered by the signed agreement.
2. Have the legal/product owner complete and review the external approval record above; calculate both SHA-256 values. Store the proof/record outside the repository and do not commit the seed.
3. Run the standard-library structural checks with synthetic fixtures: `py -3.12 -m unittest scripts.test_import_scripture_seed -v`.
4. Run a dry run with the external paths. It prints row totals and the seed hash, never Bible text:

   ```powershell
   py -3.12 scripts/import_scripture_seed.py "D:\approved\seed\data.sql" `
     --license-record "D:\approved\nvi-license.json" `
     --license-proof "D:\approved\signed-permission.pdf"
   ```

5. Review dry-run totals (2 testaments, 66 books, 1,187 chapters, 31,062 verses), output checksum, permission scopes, and the target migration in a disposable PostgreSQL database first. Then set `DATABASE_URL` from the approved secret manager and run the same command with `--apply`. `psql --single-transaction` imports/upserts the catalog and rolls back the complete operation on any error. `--activate` is a separate explicit switch; even an active catalog is not shown until the independent server feature flag and matching license record ID are configured.
6. Run database count/reference checks and authenticated RLS/E2E tests in isolated homologation. Renew or disable the translation before the documented expiry date. Never run the import against production as part of this PR.

## Adaptation and guarantees

The independent SQL parser accepts only the three expected INSERT shapes from the candidate dump and rejects unknown columns, incomplete SQL, duplicate identifiers/references, invalid book/testament/chapter/verse references, missing numbering, empty text and PostgreSQL-incompatible NUL/control characters. A translation code is supplied by the reviewed rights record; the NVI candidate uses `nvi`, while the separately licensed eBible USFM source uses `blivre`. It preserves Unicode and verse wording after UTF-8 decoding; it does not paraphrase, normalize or generate verse text. (USFM import removes structural markup and editorial footnotes.) SQL literals are escaped with PostgreSQL standard strings. Source book IDs `0–65` are mapped to Salmo23 catalog IDs `1–66`; verse/chapter/reference numbers remain unchanged.

The import is idempotent on translation/reference keys and transactional. It does not create a service, database or credential for the browser. The import writes the immutable source URL/revision/checksum, license record ID/document checksum, granted scopes, verification date and expiry into `scripture_translations`. RLS exposes content only while that record is active and unexpired. Member favorites are saved through a narrow RPC that resolves the canonical identity and verifies active member access; the database RLS still isolates reads and direct writes.

## First-party rights references

- [Biblica permissions](https://www.biblica.com/permissions/) — current app/website and full-text permission requirements.
- [API.Bible NVI commercial licensing note](https://care.api.bible/article/394-commercial-licensing-for-the-niv) — NVI commercial rights require a direct inquiry to Biblica.
- [Bible Edge source repository](https://github.com/rribeiro1/bible-edge) — candidate software and seed location; does not itself prove text rights.
