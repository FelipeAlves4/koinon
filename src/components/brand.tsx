import Image from "next/image";

/** The supplied artwork is raster; sizing preserves its original aspect ratio. */
export function Brand({light=false,compact=false}:{light?:boolean;compact?:boolean}){
 return <span className={`brand salmo23-brand${light?" brand-light":""}${compact?" salmo23-brand-compact":""}`}>
  <Image src="/brand/salmo23/simbolo.png" alt="" width={42} height={42} className="salmo23-brand-symbol" priority/>
  {!compact&&<span className="salmo23-brand-name">Salmo23</span>}
 </span>;
}
