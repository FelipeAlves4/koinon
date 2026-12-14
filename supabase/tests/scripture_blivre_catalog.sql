-- This runs only on the disposable Supabase database in auth-stack-smoke.
do $$
declare
  verse_count integer;
  chapter_count integer;
  book_count integer;
begin
  select count(*) into book_count from public.scripture_books;
  select count(*) into chapter_count from public.scripture_chapters;
  select count(*) into verse_count from public.scripture_verses where translation_code='blivre';
  if book_count <> 66 or chapter_count <> 1189 or verse_count <> 31100 then
    raise exception 'BLIVRE catalog totals mismatch: books %, chapters %, verses %',book_count,chapter_count,verse_count;
  end if;
  if (select count(*) from public.scripture_translations where code='blivre' and active
      and license_name='Creative Commons Atribuição 3.0 Brasil' and license_version='3.0 BR'
      and license_perpetual and commercial_use_allowed and storage_allowed and display_allowed
      and clipboard_copy_allowed and external_sharing_allowed and attribution_required
      and not share_alike_required and source_sha256='806c23cea78938186e131c3b6b42e94fedc7c75c86f211dfcff4f5f58ff4f1c4'
      and attribution_text like '%Diego Santos%') <> 1 then
    raise exception 'BLIVRE license/provenance record is incomplete';
  end if;
  if (select count(*) from public.scripture_verses where translation_code='blivre' and book_id=19 and chapter_number=23) <> 6 then
    raise exception 'Psalm 23 must contain six verses';
  end if;
  if exists(select 1 from public.scripture_verses where translation_code='blivre' and (text='' or text ~ '[[:cntrl:]]')) then
    raise exception 'BLIVRE catalog contains an empty or control-character verse';
  end if;
end $$;

select 'scripture_blivre_catalog: 66 books, 1,189 chapters, 31,100 verses; license and Psalm 23 verified' as result;

begin;
select set_config('request.jwt.claims',json_build_object('sub',:'member_a','role','authenticated','aud','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.scripture_translations where code='blivre') <> 1 then
    raise exception 'licensed translation is not visible to authenticated members under RLS';
  end if;
  if (select count(*) from public.scripture_verses where translation_code='blivre') <> 31100 then
    raise exception 'licensed verses are not visible to authenticated members under RLS';
  end if;
end $$;
rollback;
