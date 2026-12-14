import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {describe,expect,it} from "vitest";

const migration=readFileSync(resolve(process.cwd(),"supabase/migrations/20261223130000_scripture_catalog.sql"),"utf8");

describe("scripture catalog migration safeguards",()=>{
 it("requires commercial license evidence before a translation can be activated",()=>{
  expect(migration).toMatch(/check\s*\(not active or \(commercial_use_allowed and license_verified_at is not null and license_name is not null and license_url is not null\)\)/i);
  expect(migration).toMatch(/using \(active and commercial_use_allowed and license_verified_at is not null and license_url is not null\)/i);
 });
 it("protects member favorites with canonical identity and active member access",()=>{
  expect(migration).toMatch(/identity_id\s*=\s*koinon_private\.current_identity_id\(\)/i);
  expect(migration).toMatch(/koinon_private\.has_member_access\(organization_id\)/i);
  expect(migration.match(/create policy member_scripture_favorites_/gi)).toHaveLength(3);
 });
 it("enables RLS on every table and includes no imported translation or verse data",()=>{
  expect(migration.match(/alter table public\.scripture_[a-z_]+ enable row level security/gi)).toHaveLength(4);
  expect(migration).not.toMatch(/insert into public\.scripture_(translations|books|chapters|verses)/i);
 });
});
