const BASE=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'');
const STORAGE='manarover_incoming_referral_code';
export function captureIncomingReferral(){
  const code=new URLSearchParams(window.location.search).get('ref');
  if(code && /^MR[A-F0-9]{14}$/i.test(code)){
    try{window.localStorage.setItem(STORAGE,code.toUpperCase())}catch{/* private mode */}
  }
}
export function clearIncomingReferral(){
  try{window.localStorage.removeItem(STORAGE)}catch{/* Storage may be unavailable in private mode. */}
}
export function referralCodeForRegistration(){
  try{return window.localStorage.getItem(STORAGE)||''}catch{return ''}
}
export async function associateFetch<T=any>(path:string, method='GET', payload?:unknown):Promise<T>{
  const headers:Record<string,string>={'Accept':'application/json'};
  if(method!=='GET'){
    headers['Content-Type']='application/json';
    const r=await fetch(`${BASE}/react/api/auth/session`,{credentials:'include',cache:'no-store'});
    const s=await r.json();headers['X-CSRF-Token']=String(s.csrf_token||'');
    payload={...(payload&&typeof payload==='object'?payload:{}),csrf_token:s.csrf_token||''};
  }
  const r=await fetch(`${BASE}${path}`,{method,credentials:'include',cache:'no-store',headers,
    ...(method!=='GET'?{body:JSON.stringify(payload||{})}:{})});
  let data:any;
  try{data=await r.json()}catch{throw new Error(`Associate API error (${r.status})`)}
  if(!r.ok||data?.success===false)throw new Error(String(data?.message||`Request failed (${r.status})`));
  return data as T;
}
export async function claimIncomingReferral(){
  const code=referralCodeForRegistration();
  if(!code)return;
  const result=await associateFetch('/react/api/associate/claim','POST',{referral_code:code});
  clearIncomingReferral();
  return result;
}
