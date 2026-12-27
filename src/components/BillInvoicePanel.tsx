import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import "../styles/bill-lookup.css";

const ROOT=(import.meta.env.VITE_API_BASE_URL||"").replace(/\/$/,"");
export type InvoiceAudience="customer"|"seller"|"public";
export type InvoiceInfo={bill_code:string;order_number:string;barcode:string};
export async function invoiceRequest(audience:InvoiceAudience,id:string,kind:"info"|"invoice",token?:string){
  const path=audience==="seller"?"seller/booking-bills":`${audience}/bills`;
  const response=await fetch(`${ROOT}/react/api/${path}/${encodeURIComponent(id)}/${kind}`,{credentials:"include",cache:"no-store",headers:token?{"X-Public-Order-Token":token}:{}});
  if(!response.ok){let message="Invoice is not available yet.";try{message=(await response.json()).message||message;}catch{ /* keep generic error */ }throw new Error(message);}
  return response;
}
export function saveInvoiceBlob(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export function BillInvoicePanel({audience,id,token}:{audience:InvoiceAudience;id:string;token?:string}){
 const [info,setInfo]=useState<InvoiceInfo|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{let alive=true;setInfo(null);setError("");if(id)void invoiceRequest(audience,id,"info",token).then(r=>r.json()).then(v=>{if(alive)setInfo(v);}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};},[audience,id,token]);
 async function getPdf(print:boolean){const win=print?window.open("","_blank"):null;if(print&&!win){setError("Allow pop-ups to open the printable invoice.");return;}setBusy(true);setError("");try{const blob=await (await invoiceRequest(audience,id,"invoice",token)).blob();if(win){const url=URL.createObjectURL(blob);win.location.href=url;setTimeout(()=>URL.revokeObjectURL(url),300000);}else saveInvoiceBlob(blob,`${info?.bill_code||"invoice"}.pdf`);}catch(e){win?.close();setError((e as Error).message);}finally{setBusy(false);}}
 return <section className="bill-lookup-card"><h2>{audience==="seller"?"Booking invoice / bill code":"Order invoice / bill code"}</h2>{error&&<p role="status">{error}</p>}{info?<><p><strong>Order code:</strong> {info.order_number}</p><div className="bill-lookup-barcode"><img src={info.barcode} alt={`Barcode for ${info.bill_code}`}/><code>{info.bill_code}</code></div><div className="bill-lookup-actions"><button disabled={busy} onClick={()=>void getPdf(false)}>Download invoice PDF</button><button disabled={busy} onClick={()=>void getPdf(true)}>Open printable invoice</button>{audience==="seller"&&<Link to={`/seller/bill-lookup?code=${encodeURIComponent(info.bill_code)}`}>View customer bookings</Link>}</div></>:!error?<p>Loading invoice…</p>:null}</section>;
}
