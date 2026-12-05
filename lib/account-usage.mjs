const count=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
const headerCount=(r,name)=>{const v=r.headers?.get(name);return typeof v==='string'&&/^\d+$/.test(v.trim())?count(Number(v)):null;};
export function createAccountUsage({env,fetcher,clock}){
 let serp=null,serpAttempt=0,pending=null,travel=null;
 const now=()=>clock().getTime();
 const stamp=()=>clock().toISOString();
 async function refreshSerp(force=false){
  if(!env.SERPAPI_KEY)return;
  if(pending)return pending;
  if(!force&&serpAttempt&&now()-serpAttempt<(serp?.status==='ok'?60000:30000))return;
  serpAttempt=now();
  pending=(async()=>{
   try{
    const r=await fetcher('https://serpapi.com/account.json?'+new URLSearchParams({api_key:env.SERPAPI_KEY}),{signal:AbortSignal.timeout(6000),redirect:'error'});
    if(!r.ok)throw Error('Account unavailable');const d=await r.json();
    const remaining=count(d.total_searches_left);if(remaining===null)throw Error('Account response invalid');
    // Explicit allowlist: Account API echoes the API key, email and account ID.
    // None of those fields may leave this server-side function.
    serp={kind:'monthly-account',status:'ok',used:count(d.this_month_usage),limit:count(d.searches_per_month),remaining,planRemaining:count(d.plan_searches_left),extraCredits:count(d.extra_credits),renewsOn:typeof d.plan_renewal_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d.plan_renewal_date)?d.plan_renewal_date:null,checkedAt:stamp()};
   }catch{serp=serp?.checkedAt?{...serp,status:'unavailable'}:{kind:'monthly-account',status:'unavailable',used:null,limit:null,remaining:null,checkedAt:null};}
  })().finally(()=>pending=null);
  return pending;
 }
 function observeTravel(response){
  const limit=headerCount(response,'X-Rate-Limit'),remaining=headerCount(response,'X-Rate-Limit-Remaining'),reset=headerCount(response,'X-Rate-Limit-Reset');
  const retry=headerCount(response,'Retry-After');
  if(limit!==null&&remaining!==null&&remaining<=limit){travel={kind:'rate-window',status:'ok',limit,remaining,used:limit-remaining,window:'minute',checkedAt:stamp(),resetsAt:reset!==null?new Date(now()+reset*1000).toISOString():null,blockedUntil:response.status===429?now()+(reset??retry??60)*1000:0};}
  else if(response.status===429)travel={kind:'rate-window',status:'rate-limited',limit:null,remaining:null,checkedAt:stamp(),resetsAt:new Date(now()+(retry??60)*1000).toISOString(),blockedUntil:now()+(retry??60)*1000};
  else travel={kind:'rate-window',status:'unavailable',limit:null,remaining:null,checkedAt:stamp(),resetsAt:null,blockedUntil:0};
 }
 function account(id){
  if(id==='google')return {kind:'none',status:'not-applicable',checkedAt:null};
  if(id==='serpapi'){if(!env.SERPAPI_KEY)return {kind:'monthly-account',status:'not-configured',checkedAt:null};return serp?{...serp,stale:serp.status!=='ok'||now()-Date.parse(serp.checkedAt)>60000}:{kind:'monthly-account',status:'unknown',checkedAt:null};}
  if(!env.TRAVELPAYOUTS_TOKEN)return {kind:'rate-window',status:'not-configured',checkedAt:null};
  if(!travel)return {kind:'rate-window',status:'unknown',limit:null,remaining:null,checkedAt:null};
  const {blockedUntil,...safe}=travel;const expired=travel.resetsAt?now()>=Date.parse(travel.resetsAt):now()-Date.parse(travel.checkedAt)>60000;
  return {...safe,status:expired?'expired':safe.status};
 }
 return {account,observeTravel,refreshSerp,serpExhausted:()=>{const a=account('serpapi');return a.status==='ok'&&!a.stale&&a.remaining===0;},travelBlocked:()=>travel?.blockedUntil>now()};
}
