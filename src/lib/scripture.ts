export type ScriptureVerse = {
  bookId: number;
  book: string;
  chapter: number;
  verse: number;
  text: string;
  translation: string;
  translationName: string;
  attributionText?: string;
  attributionUrl?: string;
};

export type ScriptureReference = {
  book: string;
  chapter: number;
  firstVerse: number;
  lastVerse: number;
};

export interface ScriptureProvider {
  readonly translationCode: string;
  getDailyVerse(date: string): Promise<ScriptureVerse | null>;
  getReference(reference: ScriptureReference): Promise<ScriptureVerse[]>;
}

export type ScriptureBook = {id:number;name:string;abbreviation:string;testament:"old"|"new";sortOrder:number};
export type ScriptureFavorite = {bookId:number;chapter:number;verse:number;book:string;text:string;translationName:string;attributionText?:string;attributionUrl?:string};
export interface ScriptureLibraryProvider extends ScriptureProvider {
  getBooks():Promise<ScriptureBook[]>;
  getChapters(bookId:number):Promise<number[]>;
  getChapter(bookId:number,chapter:number):Promise<ScriptureVerse[]>;
  getFavorites(organizationId:string):Promise<ScriptureFavorite[]>;
}

export function dailyScriptureEnabled(env: { MEMBER_DAILY_SCRIPTURE_ENABLED?: string; SCRIPTURE_LICENSE_APPROVED?: string; SCRIPTURE_LICENSE_RECORD_ID?: string; SCRIPTURE_TRANSLATION_CODE?: string } = process.env as { MEMBER_DAILY_SCRIPTURE_ENABLED?: string; SCRIPTURE_LICENSE_APPROVED?: string; SCRIPTURE_LICENSE_RECORD_ID?: string; SCRIPTURE_TRANSLATION_CODE?: string }): boolean {
  return env.MEMBER_DAILY_SCRIPTURE_ENABLED === "true"
    && env.SCRIPTURE_LICENSE_APPROVED === "true"
    && Boolean(env.SCRIPTURE_LICENSE_RECORD_ID?.trim())
    && Boolean(env.SCRIPTURE_TRANSLATION_CODE?.trim());
}

export function saoPauloDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function scriptureDateHash(date: string): number {
  let hash = 2166136261;
  for (let i = 0; i < date.length; i += 1) hash = Math.imul(hash ^ date.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function parseScriptureReference(input: string): ScriptureReference | null {
  const match = input.trim().match(/^(.+?)\s+(\d{1,3}):([1-9]\d{0,2})(?:\s*[-–]\s*([1-9]\d{0,2}))?$/u);
  if (!match) return null;
  const chapter = Number(match[2]);
  const firstVerse = Number(match[3]);
  const lastVerse = Number(match[4] ?? match[3]);
  if (chapter < 1 || firstVerse < 1 || lastVerse < firstVerse || lastVerse - firstVerse > 49) return null;
  return { book: match[1].trim(), chapter, firstVerse, lastVerse };
}

export async function getScriptureReference(provider: ScriptureProvider, input: string): Promise<ScriptureVerse[]> {
  const reference = parseScriptureReference(input);
  return reference ? provider.getReference(reference) : [];
}

type CacheEntry = { expiresAt: number; promise: Promise<ScriptureVerse | null> };
const dailyCache = new Map<string, CacheEntry>();
const DAILY_CACHE_TTL = 26 * 60 * 60 * 1000;

/** Shared scripture content is safe to reuse across members; authorization still gates each route. */
export function getCachedDailyVerse(
  provider: ScriptureProvider,
  date: string,
  now = Date.now(),
): Promise<ScriptureVerse | null> {
  const key = `${provider.translationCode}:${date}`;
  const cached = dailyCache.get(key);
  if (cached && cached.expiresAt > now) return cached.promise;
  if (cached) dailyCache.delete(key);

  const promise = provider.getDailyVerse(date).catch((error: unknown) => {
    dailyCache.delete(key);
    throw error;
  });
  dailyCache.set(key, { expiresAt: now + DAILY_CACHE_TTL, promise });
  while (dailyCache.size > 64) dailyCache.delete(dailyCache.keys().next().value!);
  return promise;
}

export function clearDailyScriptureCacheForTests(): void {
  dailyCache.clear();
}
