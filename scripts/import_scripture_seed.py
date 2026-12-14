#!/usr/bin/env python3
"""Guarded importer for an externally supplied Bible Edge NVI seed.

No Bible text ships with this tool. A reviewed rights record and matching written
permission are mandatory; --apply runs psql in a single transaction.
"""
from __future__ import annotations
import argparse, datetime as dt, hashlib, json, os, re, shutil, subprocess, sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator

class ImportBlocked(Exception): pass

@dataclass(frozen=True)
class Catalog:
    testaments: list[tuple[int,str]]
    books: list[tuple[int,str,str,int]]
    verses: list[tuple[int,str,int,int,str,int]]

def sha256_file(path: Path) -> str:
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''): h.update(block)
    return h.hexdigest()

def statements(source: str) -> Iterator[str]:
    start=i=0; quoted=comment=False
    while i<len(source):
        c=source[i]
        if comment:
            if c=='\n': comment=False
        elif quoted:
            if c=="'":
                if i+1<len(source) and source[i+1]=="'": i+=1
                else: quoted=False
        elif c=='-' and i+1<len(source) and source[i+1]=='-': comment=True; i+=1
        elif c=="'": quoted=True
        elif c==';':
            value=source[start:i].strip()
            if value: yield value
            start=i+1
        i+=1
    if source[start:].strip(): raise ImportBlocked('SQL source ends with an incomplete statement.')

def values(payload: str) -> list[list[int|str|None]]:
    rows=[]; i=0
    def ws():
        nonlocal i
        while i<len(payload) and payload[i].isspace(): i+=1
    while True:
        ws()
        if i>=len(payload): return rows
        if payload[i]==',': i+=1; continue
        if payload[i]!='(': raise ImportBlocked('Unsupported SQL value syntax.')
        i+=1; row=[]
        while True:
            ws()
            if i>=len(payload): raise ImportBlocked('Unclosed SQL row.')
            if payload[i]=="'":
                i+=1; chars=[]
                while i<len(payload):
                    if payload[i]=="'":
                        if i+1<len(payload) and payload[i+1]=="'": chars.append("'"); i+=2; continue
                        i+=1; break
                    chars.append(payload[i]); i+=1
                else: raise ImportBlocked('Unclosed SQL string.')
                row.append(''.join(chars))
            else:
                m=re.match(r'(?i)(null)|(-?\d+)',payload[i:])
                if not m: raise ImportBlocked('Unsupported SQL scalar.')
                token=m.group(0); row.append(None if token.lower()=='null' else int(token)); i+=len(token)
            ws()
            if i<len(payload) and payload[i]==',': i+=1; continue
            if i<len(payload) and payload[i]==')': i+=1; rows.append(row); break
            raise ImportBlocked('Unsupported SQL row delimiter.')

def parse_seed(source: str) -> Catalog:
    expected={'public.testaments':('id','name'),'public.books':('id','name','abbrev','testament_id'),
      'public.verses':('id','version','chapter','verse','text','book_id')}
    testament=[]; books=[]; verses=[]; found=set()
    for statement in statements(source):
        m=re.match(r'\s*INSERT\s+INTO\s+([\w.]+)\s*\(([^)]+)\)\s*VALUES\s*(.*)\s*$',statement,re.I|re.S)
        if not m:
            if re.match(r'\s*INSERT\s+INTO\s+',statement,re.I): raise ImportBlocked('Unexpected INSERT format.')
            continue
        table=m.group(1).lower()
        if table not in expected: raise ImportBlocked(f'Unexpected insert target {table}; no rows were written.')
        columns=tuple(x.strip().lower() for x in m.group(2).split(','))
        if columns!=expected[table]: raise ImportBlocked(f'Unexpected source columns for {table}.')
        found.add(table)
        for row in values(m.group(3)):
            if len(row)!=len(expected[table]): raise ImportBlocked(f'Unexpected row width for {table}.')
            if any(value is None for value in row): raise ImportBlocked(f'Unexpected NULL in {table}.')
            try:
                if table=='public.testaments': testament.append((int(row[0]),str(row[1])))
                elif table=='public.books': books.append((int(row[0]),str(row[1]),str(row[2]),int(row[3])))
                else: verses.append((int(row[0]),str(row[1]),int(row[2]),int(row[3]),str(row[4]),int(row[5])))
            except (ValueError,TypeError,IndexError) as e: raise ImportBlocked(f'Malformed row in {table}.') from e
    if found!=set(expected): raise ImportBlocked('Source is missing a required catalog table.')
    return Catalog(testament,books,verses)

def validate_catalog(c: Catalog, strict=True) -> dict[str,int]:
    tids={x[0] for x in c.testaments}
    if len(tids)!=len(c.testaments) or tids!={1,2}: raise ImportBlocked('Expected two unique testaments.')
    ids=[x[0] for x in c.books]; book_ids=set(ids)
    if len(ids)!=66 or sorted(ids)!=list(range(66)): raise ImportBlocked('Expected 66 unique source book ids, 0–65.')
    if len({abbr.casefold() for _,_,abbr,_ in c.books})!=66 or len({name.casefold() for _,name,_,_ in c.books})!=66: raise ImportBlocked('Duplicate book names or abbreviations in source.')
    if any(not name.strip() or not abbr.strip() or testament not in tids for _,name,abbr,testament in c.books): raise ImportBlocked('Invalid book metadata or testament reference.')
    keys=set(); row_ids=set(); chapters={}
    for rid,version,chapter,verse,text,bid in c.verses:
        key=(version.casefold(),bid,chapter,verse)
        if version.casefold()!='nvi' or bid not in book_ids or chapter<1 or verse<1 or not text.strip(): raise ImportBlocked('Invalid verse translation or reference.')
        if '\x00' in text or any(ord(ch)<32 and ch not in '\n\r\t' for ch in text): raise ImportBlocked('Verse contains a character PostgreSQL cannot store.')
        if key in keys or rid in row_ids: raise ImportBlocked('Duplicate verse key or source id.')
        keys.add(key); row_ids.add(rid); chapters.setdefault((bid,chapter),set()).add(verse)
    if {book for book,_ in chapters}!=book_ids: raise ImportBlocked('A book has no verses.')
    for bid in book_ids:
        nums=sorted(ch for book,ch in chapters if book==bid)
        if nums!=list(range(1,nums[-1]+1)): raise ImportBlocked('A book has a missing chapter number.')
    for numbers in chapters.values():
        ordered=sorted(numbers)
        if ordered!=list(range(1,ordered[-1]+1)): raise ImportBlocked('A chapter has a missing verse number.')
    if strict and len(c.verses)!=31062: raise ImportBlocked('Verse total differs from the audited 31,062-row source.')
    return {'testaments':len(c.testaments),'books':len(c.books),'chapters':len(chapters),'verses':len(c.verses)}

def validate_license(record_file: Path, proof_file: Path, seed_hash: str) -> dict[str,Any]:
    try: record=json.loads(record_file.read_text(encoding='utf-8'))
    except (OSError,json.JSONDecodeError) as e: raise ImportBlocked('License record is missing or invalid.') from e
    fields=('record_id','licensor','license_name','license_url','publisher','source_url','source_revision','translation_code','display_name','verified_at','expires_at','proof_sha256','source_sha256')
    if any(not isinstance(record.get(k),str) or not record[k].strip() for k in fields): raise ImportBlocked('License record is missing approval metadata.')
    if record.get('approval_state')!='approved' or record['translation_code']!='nvi': raise ImportBlocked('A human-reviewed NVI license approval is required.')
    scopes=('commercial_use','store_full_text','display_online','clipboard_copy','external_sharing')
    if not all(record.get(s) is True for s in scopes): raise ImportBlocked('Written permission must explicitly cover commercial use, storage, display, copy and external sharing.')
    if not record['license_url'].startswith('https://') or not record['source_url'].startswith('https://') or record['source_sha256'].lower()!=seed_hash: raise ImportBlocked('License/source URL or approved seed checksum does not match.')
    try:
        verified=dt.datetime.fromisoformat(record['verified_at'].replace('Z','+00:00'))
        expires=dt.datetime.fromisoformat(record['expires_at'].replace('Z','+00:00'))
    except ValueError as e: raise ImportBlocked('License dates must be ISO 8601 timestamps.') from e
    now=dt.datetime.now(dt.timezone.utc)
    if not verified.tzinfo or not expires.tzinfo or verified>now or expires<=now or expires<=verified: raise ImportBlocked('License approval is future-dated or expired.')
    if not proof_file.is_file() or sha256_file(proof_file)!=record['proof_sha256'].lower(): raise ImportBlocked('Written proof is missing or its checksum does not match.')
    return record

def quote(value:str)->str:
    if '\x00' in value: raise ImportBlocked('NUL cannot be stored in PostgreSQL text.')
    return "'"+value.replace("'","''")+"'"

def import_sql(c:Catalog,r:dict[str,Any],activate:bool,strict=True)->str:
    totals=validate_catalog(c,strict=strict); verified=dt.datetime.fromisoformat(r['verified_at'].replace('Z','+00:00')).astimezone(dt.timezone.utc).isoformat(); expiry=dt.datetime.fromisoformat(r['expires_at'].replace('Z','+00:00')).astimezone(dt.timezone.utc).isoformat()
    out=['set standard_conforming_strings=on;',
      "insert into public.scripture_translations (code,display_name,language_code,publisher,source_url,source_revision,source_sha256,license_name,license_url,license_record_id,license_document_sha256,commercial_use_allowed,storage_allowed,display_allowed,clipboard_copy_allowed,external_sharing_allowed,license_verified_at,license_expires_at,active) values "+
      "('nvi',"+quote(r['display_name'])+",'pt',"+quote(r['publisher'])+","+quote(r['source_url'])+","+quote(r['source_revision'])+","+quote(r['source_sha256'].lower())+","+','.join(quote(r[k]) for k in ('license_name','license_url','record_id'))+","+quote(r['proof_sha256'].lower())+",true,true,true,true,true,"+quote(verified)+","+quote(expiry)+","+str(activate).lower()+") on conflict(code) do update set display_name=excluded.display_name,language_code=excluded.language_code,publisher=excluded.publisher,source_url=excluded.source_url,source_revision=excluded.source_revision,source_sha256=excluded.source_sha256,license_name=excluded.license_name,license_url=excluded.license_url,license_record_id=excluded.license_record_id,license_document_sha256=excluded.license_document_sha256,commercial_use_allowed=true,storage_allowed=true,display_allowed=true,clipboard_copy_allowed=true,external_sharing_allowed=true,license_verified_at=excluded.license_verified_at,license_expires_at=excluded.license_expires_at,active=excluded.active;"]
    for source_bid,name,abbr,tid in c.books:
        bid=source_bid+1
        out.append(f"insert into public.scripture_books(id,name,abbreviation,testament,sort_order) values({bid},{quote(name)},{quote(abbr)},{quote('old' if tid==1 else 'new')},{bid}) on conflict(id) do update set name=excluded.name,abbreviation=excluded.abbreviation,testament=excluded.testament,sort_order=excluded.sort_order;")
    chapters=sorted({(bid+1,ch) for _,_,ch,_,_,bid in c.verses})
    for bid,ch in chapters: out.append(f'insert into public.scripture_chapters(book_id,chapter_number) values({bid},{ch}) on conflict do nothing;')
    batch=[]
    for _,_,ch,verse,text,bid in c.verses:
        batch.append(f"('nvi',{bid+1},{ch},{verse},{quote(text)})")
        if len(batch)==500:
            out.append('insert into public.scripture_verses(translation_code,book_id,chapter_number,verse_number,text) values '+','.join(batch)+' on conflict(translation_code,book_id,chapter_number,verse_number) do update set text=excluded.text;'); batch=[]
    if batch: out.append('insert into public.scripture_verses(translation_code,book_id,chapter_number,verse_number,text) values '+','.join(batch)+' on conflict(translation_code,book_id,chapter_number,verse_number) do update set text=excluded.text;')
    out.append(f"do $$ begin if (select count(*) from public.scripture_books)<>{totals['books']} then raise exception 'scripture book count mismatch'; end if; if (select count(*) from public.scripture_chapters)<>{totals['chapters']} then raise exception 'scripture chapter count mismatch'; end if; if (select count(*) from public.scripture_verses where translation_code='nvi')<>{totals['verses']} then raise exception 'scripture verse count mismatch'; end if; end $$;")
    return '\n'.join(out)+'\n'

def main(argv=None)->int:
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('seed',type=Path); p.add_argument('--license-record',type=Path,required=True); p.add_argument('--license-proof',type=Path,required=True); p.add_argument('--apply',action='store_true'); p.add_argument('--activate',action='store_true'); a=p.parse_args(argv)
    try:
        if not a.seed.is_file(): raise ImportBlocked('Seed file not found.')
        digest=sha256_file(a.seed); record=validate_license(a.license_record,a.license_proof,digest)
        catalog=parse_seed(a.seed.read_text(encoding='utf-8')); totals=validate_catalog(catalog); sql=import_sql(catalog,record,a.activate)
        print(f"Validated {totals['books']} books, {totals['chapters']} chapters and {totals['verses']} verses; SHA-256 {digest}.")
        if not a.apply: print('Dry run only; database unchanged.'); return 0
        url=os.environ.get('DATABASE_URL'); psql=shutil.which('psql')
        if not url or not psql: raise ImportBlocked('--apply requires DATABASE_URL and psql.')
        result=subprocess.run([psql,'-X','--single-transaction','-v','ON_ERROR_STOP=1','--dbname',url,'-f','-'],input=sql,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=False)
        if result.returncode: print('Import rolled back. psql output suppressed to avoid printing source text.',file=sys.stderr); return result.returncode
        print('Import committed; book, chapter and verse totals verified.'); return 0
    except (ImportBlocked,OSError,UnicodeError) as e:
        print('Import blocked: '+(str(e) if isinstance(e,ImportBlocked) else 'input could not be read.'),file=sys.stderr); return 2

if __name__=='__main__': raise SystemExit(main())
