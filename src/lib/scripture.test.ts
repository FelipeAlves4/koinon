import {beforeEach,describe,expect,it,vi} from "vitest";
import {clearDailyScriptureCacheForTests,dailyScriptureEnabled,getCachedDailyVerse,getScriptureReference,parseScriptureReference,saoPauloDate,scriptureDateHash,type ScriptureProvider,type ScriptureVerse} from "@/lib/scripture";

const verse:ScriptureVerse={bookId:66,book:"Livro sintético",chapter:1,verse:1,text:"Texto sintético para teste; não é Escritura.",translation:"fixture",translationName:"Fixture sintética"};
function provider(get:ScriptureProvider["getDailyVerse"]):ScriptureProvider{return {translationCode:"fixture",getDailyVerse:get,getReference:vi.fn(async()=>[])};}

describe("daily scripture contracts",()=>{
 beforeEach(()=>clearDailyScriptureCacheForTests());
 it("selects the same São Paulo calendar date consistently",()=>{
  expect(saoPauloDate(new Date("2026-12-14T02:30:00.000Z"))).toBe("2026-12-13");
  expect(saoPauloDate(new Date("2026-12-14T03:30:00.000Z"))).toBe("2026-12-14");
 });
 it("uses a stable date-based selector that changes across dates",()=>{
  expect(scriptureDateHash("2026-12-14")).toBe(scriptureDateHash("2026-12-14"));
  expect(scriptureDateHash("2026-12-14")).not.toBe(scriptureDateHash("2026-12-15"));
 });
 it("shares one cached provider result for members on the same date and translation",async()=>{
  const get=vi.fn(async()=>verse);const source=provider(get);
  await expect(getCachedDailyVerse(source,"2026-12-14")).resolves.toEqual(verse);
  await expect(getCachedDailyVerse(source,"2026-12-14")).resolves.toEqual(verse);
  expect(get).toHaveBeenCalledTimes(1);
 });
 it("selects a fresh value when the calendar date changes",async()=>{
  const get=vi.fn(async(date:string)=>({...verse,verse:Number(date.slice(-2))}));const source=provider(get);
  const first=await getCachedDailyVerse(source,"2026-12-14");
  const next=await getCachedDailyVerse(source,"2026-12-15");
  expect(first?.verse).toBe(14);expect(next?.verse).toBe(15);expect(get).toHaveBeenCalledTimes(2);
 });
 it("parses exact references and bounded verse ranges without changing their text",()=>{
  expect(parseScriptureReference("Salmos 23:1-3")).toEqual({book:"Salmos",chapter:23,firstVerse:1,lastVerse:3});
  expect(parseScriptureReference("João 3:16")).toEqual({book:"João",chapter:3,firstVerse:16,lastVerse:16});
  expect(parseScriptureReference("João 3:0")).toBeNull();
  expect(parseScriptureReference("João 3:1-80")).toBeNull();
 });
 it("sends only parsed references to the provider and returns its original passage",async()=>{
  const getReference=vi.fn(async()=>[verse]);const source:ScriptureProvider={translationCode:"fixture",getDailyVerse:vi.fn(async()=>null),getReference};
  await expect(getScriptureReference(source,"Salmos 23:1")).resolves.toEqual([verse]);
  expect(getReference).toHaveBeenCalledWith({book:"Salmos",chapter:23,firstVerse:1,lastVerse:1});
  await expect(getScriptureReference(source,"Salmos 0:0")).resolves.toEqual([]);
  expect(getReference).toHaveBeenCalledTimes(1);
 });
 it("does not cache unavailable provider results",async()=>{
  const get=vi.fn().mockRejectedValue(new Error("offline"));const source=provider(get);
  await expect(getCachedDailyVerse(source,"2026-12-14")).rejects.toThrow("offline");
  await expect(getCachedDailyVerse(source,"2026-12-14")).rejects.toThrow("offline");
  expect(get).toHaveBeenCalledTimes(2);
 });
 it("keeps the feature disabled without an explicit flag and an approved translation code",()=>{
  expect(dailyScriptureEnabled({})).toBe(false);
  expect(dailyScriptureEnabled({MEMBER_DAILY_SCRIPTURE_ENABLED:"true"})).toBe(false);
  expect(dailyScriptureEnabled({MEMBER_DAILY_SCRIPTURE_ENABLED:"true",SCRIPTURE_TRANSLATION_CODE:"fixture",SCRIPTURE_LICENSE_APPROVED:"true"})).toBe(false);
  expect(dailyScriptureEnabled({MEMBER_DAILY_SCRIPTURE_ENABLED:"true",SCRIPTURE_TRANSLATION_CODE:"fixture",SCRIPTURE_LICENSE_APPROVED:"true",SCRIPTURE_LICENSE_RECORD_ID:"approved-record"})).toBe(true);
 });
});
