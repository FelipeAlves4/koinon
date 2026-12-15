import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {describe,expect,it} from "vitest";

const migration=readFileSync(resolve(process.cwd(),"supabase/migrations/20261223130000_scripture_catalog.sql"),"utf8");

describe("scripture catalog migration safeguards",()=>{
 it("requires commercial license evidence before a translation can be activated",()=>{
  expect(migration).toMatch(/check\s*\(not active or \(commercial_use_allowed and storage_allowed and display_allowed\s+and clipboard_copy_allowed and external_sharing_allowed/i);
  expect(migration).toMatch(/license_document_sha256 is not null/i);
  expect(migration).toMatch(/source_sha256 is not null/i);
  expect(migration).toMatch(/license_expires_at > now\(\)/i);
  expect(migration).toMatch(/license_perpetual/i);
  expect(migration).toMatch(/attribution_text is not null and attribution_url is not null/i);
  expect(migration).toMatch(/license_verified_at <= now\(\)/i);
  expect(migration).toMatch(/using \(active and commercial_use_allowed and storage_allowed and display_allowed\s+and clipboard_copy_allowed and external_sharing_allowed/i);
 });
 it("protects member favorites with canonical identity and active member access",()=>{
  expect(migration).toMatch(/identity_id\s*=\s*koinon_private\.current_identity_id\(\)/i);
  expect(migration).toMatch(/koinon_private\.has_member_access\(organization_id\)/i);
  expect(migration.match(/create policy member_scripture_favorites_/gi)).toHaveLength(3);
  expect(migration).toMatch(/create function public\.set_member_scripture_favorite/i);
  expect(migration).toMatch(/koinon_private\.current_identity_id\(\)/i);
 });
 it("enables RLS on every table and includes no imported translation or verse data",()=>{
  expect(migration.match(/alter table public\.scripture_[a-z_]+ enable row level security/gi)).toHaveLength(4);
  expect(migration).toMatch(/foreign key \(book_id\) references public\.scripture_books\(id\)/i);
  expect(migration).not.toMatch(/insert into public\.scripture_(translations|books|chapters|verses)/i);
 });
});
