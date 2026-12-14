-- Authorized scripture catalog. No translation content is bundled or seeded.
create table public.scripture_translations (
  code text primary key check (code ~ '^[a-z0-9_-]{2,24}$'),
  display_name text not null check (char_length(trim(display_name)) between 2 and 80),
  language_code text not null check (language_code ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  publisher text,
  license_name text,
  license_url text,
  commercial_use_allowed boolean not null default false,
  license_verified_at timestamptz,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  check (not active or (commercial_use_allowed and license_verified_at is not null and license_name is not null and license_url is not null))
);

create table public.scripture_books (
  id smallint primary key check (id between 1 and 66),
  name text not null check (char_length(trim(name)) between 1 and 80),
  abbreviation text not null check (char_length(trim(abbreviation)) between 1 and 12),
  testament text not null check (testament in ('old','new')),
  sort_order smallint not null unique check (sort_order between 1 and 66),
  unique (abbreviation)
);

create table public.scripture_chapters (
  book_id smallint not null references public.scripture_books(id) on delete restrict,
  chapter_number smallint not null check (chapter_number > 0),
  primary key (book_id, chapter_number)
);

create table public.scripture_verses (
  translation_code text not null references public.scripture_translations(code) on delete restrict,
  book_id smallint not null,
  chapter_number smallint not null,
  verse_number smallint not null check (verse_number > 0),
  text text not null check (char_length(trim(text)) > 0),
  primary key (translation_code, book_id, chapter_number, verse_number),
  foreign key (book_id, chapter_number) references public.scripture_chapters(book_id, chapter_number) on delete restrict
);

-- The primary key supports translation/date selection and direct reference lookups.
create index scripture_verse_reference_idx on public.scripture_verses(book_id, chapter_number, verse_number, translation_code);

create table public.member_scripture_favorites (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  identity_id uuid not null references koinon_private.identities(id) on delete cascade,
  translation_code text not null,
  book_id smallint not null,
  chapter_number smallint not null,
  verse_number smallint not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, identity_id, translation_code, book_id, chapter_number, verse_number),
  foreign key (translation_code, book_id, chapter_number, verse_number)
    references public.scripture_verses(translation_code, book_id, chapter_number, verse_number) on delete cascade
);
create index member_scripture_favorites_identity_idx on public.member_scripture_favorites(identity_id, organization_id, created_at desc);

alter table public.scripture_translations enable row level security;
alter table public.scripture_books enable row level security;
alter table public.scripture_chapters enable row level security;
alter table public.scripture_verses enable row level security;
alter table public.member_scripture_favorites enable row level security;

revoke all on public.scripture_translations, public.scripture_books, public.scripture_chapters,
  public.scripture_verses, public.member_scripture_favorites from public, anon, authenticated;
grant select on public.scripture_translations, public.scripture_books, public.scripture_chapters,
  public.scripture_verses to authenticated;
grant select, insert, delete on public.member_scripture_favorites to authenticated;

create policy scripture_translations_approved_read on public.scripture_translations for select to authenticated
  using (active and commercial_use_allowed and license_verified_at is not null and license_url is not null);
create policy scripture_books_approved_read on public.scripture_books for select to authenticated
  using (exists (select 1 from public.scripture_translations t where t.active and t.commercial_use_allowed and t.license_verified_at is not null and t.license_url is not null));
create policy scripture_chapters_approved_read on public.scripture_chapters for select to authenticated
  using (exists (select 1 from public.scripture_translations t where t.active and t.commercial_use_allowed and t.license_verified_at is not null and t.license_url is not null));
create policy scripture_verses_approved_read on public.scripture_verses for select to authenticated
  using (exists (select 1 from public.scripture_translations t where t.code=translation_code and t.active and t.commercial_use_allowed and t.license_verified_at is not null and t.license_url is not null));
create policy member_scripture_favorites_read_own on public.member_scripture_favorites for select to authenticated
  using (identity_id=koinon_private.current_identity_id() and koinon_private.has_member_access(organization_id));
create policy member_scripture_favorites_insert_own on public.member_scripture_favorites for insert to authenticated
  with check (identity_id=koinon_private.current_identity_id() and koinon_private.has_member_access(organization_id));
create policy member_scripture_favorites_delete_own on public.member_scripture_favorites for delete to authenticated
  using (identity_id=koinon_private.current_identity_id() and koinon_private.has_member_access(organization_id));

comment on table public.scripture_translations is 'Translation catalog. Activate only after documented license review; no rows are bundled.';
comment on table public.scripture_verses is 'Authorized translation text only. No fixture or third-party seed is included.';
comment on table public.member_scripture_favorites is 'Private to the canonical member identity within an active member organization.';
