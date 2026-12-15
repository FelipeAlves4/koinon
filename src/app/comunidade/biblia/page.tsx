import Link from "next/link";
import {BookOpen,Bookmark,ChevronLeft,ChevronRight,Search} from "lucide-react";
import {CommunityShell} from "@/components/community-shell";
import {setScriptureFavorite} from "@/app/comunidade/scripture-actions";
import {getMemberCommunityContext} from "@/lib/member-community";
import {createClient} from "@/lib/supabase/server";
import {dailyScriptureEnabled,parseScriptureReference,type ScriptureVerse} from "@/lib/scripture";
import {SupabaseScriptureProvider} from "@/lib/scripture-provider";
export const dynamic="force-dynamic";

function State({title,detail}:{title:string;detail:string}){
 return <section className="community-state-card scripture-state" role="status"><BookOpen size={24} aria-hidden="true"/><h1>{title}</h1><p>{detail}</p></section>;
}

function FavoriteButton({verse,orgId,saved,returnBook,returnChapter}:{verse:ScriptureVerse;orgId:string;saved:boolean;returnBook:number;returnChapter:number}){
 return <form action={setScriptureFavorite} className="scripture-favorite-form"><input type="hidden" name="org" value={orgId}/><input type="hidden" name="translation" value={verse.translation}/><input type="hidden" name="book" value={verse.bookId}/><input type="hidden" name="chapter" value={verse.chapter}/><input type="hidden" name="verse" value={verse.verse}/><input type="hidden" name="favorite" value={String(!saved)}/><button type="submit" aria-label={saved?`Remover ${verse.book} ${verse.chapter}:${verse.verse} dos favoritos`:`Salvar ${verse.book} ${verse.chapter}:${verse.verse} nos favoritos`}><Bookmark size={16} fill={saved?"currentColor":"none"} aria-hidden="true"/><span>{saved?"Salvo":"Favoritar"}</span></button><input type="hidden" name="returnBook" value={returnBook}/><input type="hidden" name="returnChapter" value={returnChapter}/></form>;
}

function VerseList({verses,orgId,favorites,returnBook,returnChapter}:{verses:ScriptureVerse[];orgId:string;favorites:Set<string>;returnBook:number;returnChapter:number}){
 return <ol className="scripture-verse-list">{verses.map(verse=>{
  const key=`${verse.bookId}:${verse.chapter}:${verse.verse}`;
  return <li id={`versiculo-${verse.verse}`} key={key}><span className="scripture-verse-number" aria-label={`Versículo ${verse.verse}`}>{verse.verse}</span><p>{verse.text}</p><FavoriteButton verse={verse} orgId={orgId} saved={favorites.has(key)} returnBook={returnBook} returnChapter={returnChapter}/></li>;
 })}</ol>;
}

type ApprovedTranslation={code:string;displayName:string;licenseRecordId:string;attributionText:string;attributionUrl:string};
type LibraryData={translation:ApprovedTranslation;translations:ApprovedTranslation[];books:Awaited<ReturnType<SupabaseScriptureProvider["getBooks"]>>;favorites:Awaited<ReturnType<SupabaseScriptureProvider["getFavorites"]>>;favoriteKeys:Set<string>;book:Awaited<ReturnType<SupabaseScriptureProvider["getBooks"]>>[number];chapters:number[];chapter:number;previous:number|undefined;next:number|undefined;reference:string;parsedReference:ReturnType<typeof parseScriptureReference>;searched:ScriptureVerse[];chapterVerses:ScriptureVerse[]};
type LibraryResult={data:LibraryData}|{error:"translation"|"catalog"|"unavailable"};

async function loadLibrary(params:{livro?:string;capitulo?:string;referencia?:string;view?:string;traducao?:string},orgId:string):Promise<LibraryResult>{
 try{
  const client=await createClient();
  const result=await client.from("scripture_translations").select("code,display_name,license_record_id,attribution_text,attribution_url").eq("active",true).eq("commercial_use_allowed",true).eq("storage_allowed",true).eq("display_allowed",true).eq("clipboard_copy_allowed",true).eq("external_sharing_allowed",true).order("display_name");
  if(result.error||!result.data?.length)return {error:"translation"};
  const translations:ApprovedTranslation[]=result.data.map(item=>({code:item.code,displayName:item.display_name,licenseRecordId:item.license_record_id!,attributionText:item.attribution_text!,attributionUrl:item.attribution_url!}));
  const translation=translations.find(item=>item.code===params.traducao)||translations.find(item=>item.code===process.env.SCRIPTURE_TRANSLATION_CODE)||translations[0];
  const provider=new SupabaseScriptureProvider(client,translation.code),[books,favorites]=await Promise.all([provider.getBooks(),provider.getFavorites(orgId)]);
  if(!books.length)return {error:"catalog"};
  const favoriteKeys=new Set(favorites.map(item=>`${item.bookId}:${item.chapter}:${item.verse}`));
  const bookId=Number(params.livro),book=books.find(item=>item.id===bookId)??books[0];
  const chapters=await provider.getChapters(book.id),requestedChapter=Number(params.capitulo),chapter=chapters.includes(requestedChapter)?requestedChapter:chapters[0]??1;
  const selectedIndex=chapters.indexOf(chapter),previous=chapters[selectedIndex-1],next=chapters[selectedIndex+1];
  const reference=params.referencia?.trim()??"",parsedReference=reference?parseScriptureReference(reference):null;
  const searched=parsedReference?await provider.getReference(parsedReference):[];
  const chapterVerses=params.view==="favorites"||reference?[]:await provider.getChapter(book.id,chapter);
  return {data:{translation,translations,books,favorites,favoriteKeys,book,chapters,chapter,previous,next,reference,parsedReference,searched,chapterVerses}};
 }catch{return {error:"unavailable"};}
}

export default async function ScriptureLibrary({searchParams}:{searchParams:Promise<{org?:string;livro?:string;capitulo?:string;referencia?:string;view?:string;status?:string;traducao?:string}>}){
 const params=await searchParams,context=await getMemberCommunityContext(params.org);
 if(context.error)return <main className="community-app"><section className="community-state" role="alert"><h1>Acesso indisponível</h1><p>Não foi possível conferir seu vínculo agora.</p></section></main>;
 if(!context.current)return <main className="community-app"><section className="community-state" role="status"><h1>Bíblia digital</h1><p>Entre em uma comunidade autorizada para consultar a leitura.</p><Link className="community-button community-button-secondary" href="/comunidade">Voltar à comunidade</Link></section></main>;
 const church=context.current;
 if(!dailyScriptureEnabled())return <CommunityShell church={church} churches={context.churches} section="bible"><div className="community-editorial scripture-library"><p className="community-kicker">Salmo23 · leitura</p><State title="Bíblia digital em preparação" detail="A leitura estará disponível quando a tradução e as permissões de uso estiverem aprovadas."/></div></CommunityShell>;
  const result=await loadLibrary(params,church.organization_id);
  if("error" in result){
   const state=result.error==="translation"?{title:"Tradução indisponível",detail:"A fonte autorizada ainda não está ativa neste ambiente. Nenhum texto foi carregado."}:result.error==="catalog"?{title:"Catálogo indisponível",detail:"A tradução foi aprovada, mas o catálogo ainda não está disponível."}:{title:"Leitura temporariamente indisponível",detail:"Não foi possível carregar o capítulo agora. Atualize a página para tentar novamente."};
   return <CommunityShell church={church} churches={context.churches} section="bible"><div className="community-editorial scripture-library"><p className="community-kicker">Salmo23 · leitura</p><State title={state.title} detail={state.detail}/></div></CommunityShell>;
  }
  const {translation,translations,books,favorites,favoriteKeys,book,chapters,chapter,previous,next,reference,parsedReference,searched,chapterVerses}=result.data;
  const {code,displayName:licenseName,attributionText,attributionUrl}=translation;
  const returnUrl=(b:number,c:number)=>`/comunidade/biblia?org=${encodeURIComponent(church.organization_id)}&livro=${b}&capitulo=${c}&traducao=${encodeURIComponent(code)}`;
  return <CommunityShell church={church} churches={context.churches} section="bible"><div className="community-editorial scripture-library">
    <header className="community-page-head"><p className="community-kicker">Salmo23 · leitura bíblica</p><h1 className="community-title">Bíblia digital</h1><p className="community-lead">Leia no seu ritmo, encontre uma passagem ou guarde versículos para revisitar.</p><p className="scripture-translation-line">Tradução: <strong>{licenseName}</strong></p></header>
   {params.status==="saved"&&<p className="community-feedback" role="status">Favorito atualizado.</p>}{params.status==="error"&&<p className="community-feedback is-error" role="alert">Não foi possível atualizar o favorito. Tente novamente.</p>}
   <section className="scripture-tool-panel" aria-label="Navegação da Bíblia"><form method="get" className="scripture-select-form"><input type="hidden" name="org" value={church.organization_id}/><label>Tradução<select name="traducao" defaultValue={code}>{translations.map(item=><option value={item.code} key={item.code}>{item.displayName}</option>)}</select></label><label>Livro<select name="livro" defaultValue={String(book.id)}><optgroup label="Antigo Testamento">{books.filter(item=>item.testament==="old").map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</optgroup><optgroup label="Novo Testamento">{books.filter(item=>item.testament==="new").map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</optgroup></select></label><label>Capítulo<select name="capitulo" defaultValue={String(chapter)}>{chapters.map(item=><option value={item} key={item}>{item}</option>)}</select></label><button className="community-button" type="submit">Abrir capítulo</button></form>
    <form method="get" className="scripture-search-form"><input type="hidden" name="org" value={church.organization_id}/><input type="hidden" name="traducao" value={code}/><label htmlFor="scripture-reference"><Search size={17} aria-hidden="true"/>Buscar referência</label><div><input id="scripture-reference" name="referencia" defaultValue={reference} placeholder="Ex.: João 3:16" maxLength={80}/><button className="community-button" type="submit">Buscar</button></div><p>Você pode informar um versículo ou um trecho de até 50 versículos.</p></form>
   </section>
   <nav className="scripture-library-links" aria-label="Opções da Bíblia"><Link href={returnUrl(book.id,chapter)}>Ler capítulo</Link><Link href={`/comunidade/biblia?org=${encodeURIComponent(church.organization_id)}&traducao=${encodeURIComponent(code)}&view=favorites`}>Meus favoritos <span>({favorites.length})</span></Link></nav>
    {reference?<section className="scripture-reading" aria-labelledby="scripture-reference-title"><h2 id="scripture-reference-title">{parsedReference?reference:"Referência não reconhecida"}</h2>{!parsedReference?<p>Use o formato Livro 3:16 ou Livro 3:16–18.</p>:searched.length?<VerseList verses={searched} orgId={church.organization_id} favorites={favoriteKeys} returnBook={book.id} returnChapter={chapter}/>:<p>Não encontramos essa referência no catálogo autorizado.</p>}<aside className="scripture-attribution"><p>{attributionText}</p><a href={attributionUrl} target="_blank" rel="noreferrer">Licença e origem da tradução</a></aside></section>:params.view==="favorites"?<section className="scripture-reading" aria-labelledby="scripture-favorites-title"><h2 id="scripture-favorites-title">Meus favoritos</h2>{favorites.length?<ul className="scripture-favorites-list">{favorites.map(item=><li key={`${item.bookId}:${item.chapter}:${item.verse}`}><div><Link href={`${returnUrl(item.bookId,item.chapter)}#versiculo-${item.verse}`}><strong>{item.book} {item.chapter}:{item.verse}</strong></Link><p>{item.text}</p><small>{item.translationName}</small></div><FavoriteButton verse={{bookId:item.bookId,book:item.book,chapter:item.chapter,verse:item.verse,text:item.text,translation:code,translationName:item.translationName,attributionText:item.attributionText,attributionUrl:item.attributionUrl}} orgId={church.organization_id} saved returnBook={item.bookId} returnChapter={item.chapter}/></li>)}</ul>:<p>Os versículos que você salvar aparecerão aqui. Seus favoritos são privados.</p>}<aside className="scripture-attribution"><p>{attributionText}</p><a href={attributionUrl} target="_blank" rel="noreferrer">Licença e origem da tradução</a></aside></section>:<section className="scripture-reading" aria-labelledby="scripture-chapter-title"><div className="scripture-chapter-heading"><div><p className="community-kicker">{book.testament==="old"?"Antigo Testamento":"Novo Testamento"}</p><h2 id="scripture-chapter-title">{book.name} {chapter}</h2></div><span>{licenseName}</span></div><div className="scripture-chapter-nav">{previous?<Link href={returnUrl(book.id,previous)}><ChevronLeft size={17} aria-hidden="true"/> Capítulo anterior</Link>:<span/>}{next?<Link href={returnUrl(book.id,next)}>Próximo capítulo <ChevronRight size={17} aria-hidden="true"/></Link>:<span/>}</div>{chapterVerses.length?<VerseList verses={chapterVerses} orgId={church.organization_id} favorites={favoriteKeys} returnBook={book.id} returnChapter={chapter}/>:<State title="Capítulo indisponível" detail="Este capítulo ainda não está no catálogo autorizado."/>}<div className="scripture-chapter-nav">{previous?<Link href={returnUrl(book.id,previous)}><ChevronLeft size={17} aria-hidden="true"/> Capítulo anterior</Link>:<span/>}{next?<Link href={returnUrl(book.id,next)}>Próximo capítulo <ChevronRight size={17} aria-hidden="true"/></Link>:<span/>}</div><aside className="scripture-attribution"><p>{attributionText}</p><a href={attributionUrl} target="_blank" rel="noreferrer">Licença e origem da tradução</a></aside></section>}
   </div></CommunityShell>;
}
