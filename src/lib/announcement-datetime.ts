const zone="America/Sao_Paulo";

export function announcementUtcToLocalInput(value:string|null){
 if(!value)return "";
 const date=new Date(value);
 if(Number.isNaN(date.getTime()))return "";
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date);
 const get=(type:string)=>parts.find(part=>part.type===type)?.value??"";
 return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function offsetAt(date:Date){
 const name=new Intl.DateTimeFormat("en-US",{timeZone:zone,timeZoneName:"shortOffset"}).formatToParts(date).find(part=>part.type==="timeZoneName")?.value??"";
 if(name==="GMT")return 0;
 const match=/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(name);
 if(!match)return null;
 return (match[1]==="+"?1:-1)*(Number(match[2])*60+Number(match[3]??0));
}

export function announcementLocalInputToUtc(value:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
 const naive=new Date(`${value}:00Z`);
 if(Number.isNaN(naive.getTime()))return null;
 let offset=offsetAt(naive);
 if(offset===null)return null;
 let utc=new Date(naive.getTime()-offset*60000);
 const resolved=offsetAt(utc);
 if(resolved===null)return null;
 if(resolved!==offset){offset=resolved;utc=new Date(naive.getTime()-offset*60000);}
 return announcementUtcToLocalInput(utc.toISOString())===value?utc.toISOString():null;
}
