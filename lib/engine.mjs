import {createAccountUsage} from './account-usage.mjs';
import {deduplicate} from './deduplicate.mjs';
import {regions} from '../public/regions.mjs';
import {destinationGeography} from './geography.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {addDays,filterOffers,validate} from './search.mjs';
import {createProviders} from './providers.mjs';
const fixture=JSON.parse(readFileSync(new URL('../public/demo.json',import.meta.url)));
const reasons={'rate-limit':'provider rate limit reached; waiting for the next window','google-rejected':'Google declined this request','google-rate-limited':'Google rate limited this request','google-unavailable':'Google unavailable','response-invalid':'Google response could not be read','unsupported-stay':'direct Google supports stays up to 23 nights',quota:'search limit reached','local-quota':'server search limit reached','invalid-key':'API key rejected',timeout:'request timed out','provider-error':'provider error','currency-unverified':'returned currency could not be verified'};
export function createEngine({env=process.env,fetcher=fetch,storage=null,clock=()=>new Date()}={}){
 const accounts=createAccountUsage({env,fetcher,clock});
 const providers=createProviders(env,fetcher,{observeTravel:accounts.observeTravel}),cache=new Map(),pending=new Map();let ledger={};
 if(storage&&existsSync(storage)){try{ledger=JSON.parse(readFileSync(storage,'utf8'));}catch{throw Error('Quota ledger is unreadable. Restore it before making provider calls.');}}
 const month=()=>clock().toISOString().slice(0,7);
 function save(){if(storage){mkdirSync(new URL('.',storage),{recursive:true});writeFileSync(storage,JSON.stringify(ledger));}}
 function usage(){return providers.map(p=>({name:p.name,id:p.id,configured:p.configured,scope:storage?'installation':'instance',used:ledger[month()]?.[p.name]||0,exhausted:p.id!=='travelpayouts'&&!!ledger[month()]?.[p.name+':exhausted'],limit:p.limit===null?null:Number.isFinite(p.limit)&&p.limit>=0?Math.floor(p.limit):0}));}
 function reserve(name){const p=usage().find(x=>x.name===name);if(p.exhausted||(p.limit!==null&&p.used>=p.limit))return false;ledger[month()]??={};ledger[month()][name]=p.used+1;save();return true;}
 async function execute(s){
  const notes=[],attempts=[],offers=[],sources=[],timestamps=[];
  if(s.mode==='demo'||(s.mode==='auto'&&!providers.some(p=>p.configured))){
   const demo=fixture.filter(x=>x.destination!==s.origin).map(x=>({...x,departure:addDays(s.today,x.offset),returnDate:s.trip==='round'?addDays(s.today,x.offset+x.stay):null,trip:s.trip,currency:s.currency,generic:true,provider:'Demo',kind:'demo'}));
   return {offers:filterOffers(demo,s),source:'DEMO · fictional fares',kind:'demo',checkedAt:null,notes:['Fictional demo fares; no provider requests or live availability.'],attempts};
  }
  const selected=providers.filter(p=>s.mode==='auto'||s.mode===p.id);
  await Promise.all(selected.map(async p=>{
   if(!p.configured){notes.push(p.name+': key not configured.');attempts.push({provider:p.name,status:'not-configured',discoveryRequests:0,returned:0,matching:0});return;}
   let requests=0;
   const beforeRequest=()=>{if(p.id==='serpapi'&&accounts.serpExhausted())throw Object.assign(Error('Account quota reached'),{code:'quota'});if(p.id==='travelpayouts'&&accounts.travelBlocked())throw Object.assign(Error('Rate window reached'),{code:'rate-limit'});if(!reserve(p.name))throw Object.assign(Error('Quota reached'),{code:'local-quota'});requests++;};
   try{
    const result=await p.search(s,{beforeRequest});
    const matches=filterOffers(result.offers,s).map(o=>({...o,provider:p.name,source:result.source,kind:result.kind,checkedAt:result.checkedAt}));
    offers.push(...matches);sources.push(p.name);timestamps.push(result.checkedAt);
    attempts.push({provider:p.name,status:result.errors?.length?'partial':'ok',errors:result.errors,dateCoverage:result.dateCoverage,discoveryRequests:requests,fields:result.fields,returned:result.offers.length,matching:matches.length,unknownDestinationRegion:result.offers.filter(o=>!destinationGeography(o).destinationRegion).length,excluded:result.offers.length-matches.length});
    notes.push(...result.notes);
    if(p.id!=='travelpayouts'&&result.errors?.some(e=>e.code==='quota')){ledger[month()]??={};ledger[month()][p.name+':exhausted']=true;save();}
    if(s.region!=='any'){const unknown=result.offers.filter(o=>!destinationGeography(o).destinationRegion).length;if(unknown)notes.push(p.name+': '+unknown+' returned offers excluded because destination region is unknown.');}
   }catch(e){
    const code=e.code||'provider-error';attempts.push({provider:p.name,status:code,errors:e.errors,dateCoverage:e.dateCoverage,discoveryRequests:requests,returned:0,matching:0});
    if(code==='quota'&&p.id!=='travelpayouts'){ledger[month()]??={};ledger[month()][p.name+':exhausted']=true;save();}
    notes.push(p.name+': '+(reasons[code]||'provider error')+'. Other selected providers are still considered.');
   }
  }));
  attempts.sort((a,b)=>providers.findIndex(p=>p.name===a.provider)-providers.findIndex(p=>p.name===b.provider));
  sources.sort((a,b)=>providers.findIndex(p=>p.name===a)-providers.findIndex(p=>p.name===b));
  const unique=deduplicate(offers);
  offers.splice(0,offers.length,...unique);
  offers.sort((a,b)=>a.price-b.price);
  const returned=attempts.reduce((sum,a)=>sum+(a.returned||0),0),hasResponse=sources.length>0;
  if(s.region!=='any')notes.push('Destination region: '+regions.find(r=>r.code===s.region).name+'. '+(s.region==='OC'?'Oceania is filtered locally for both providers.':'SerpApi is asked for this region; Travelpayouts filters its returned fares locally.')+' All results are checked against airport geography.');
  if(s.carrier)notes.push('Carrier choices are common airline codes, not a verified route list for this airport. A reported carrier match does not establish who operates every connecting segment.');
  if(!offers.length)notes.push('No matching options returned. This does not mean no flights exist.');
  return {offers,source:sources.length?sources.join(' + '):'Providers unavailable',kind:offers.length?(sources.length>1?'combined':offers[0].kind):hasResponse?'empty':'unavailable',audit:{returned,matching:offers.length,excluded:returned-attempts.reduce((n,a)=>n+(a.matching||0),0),duplicatesRemoved:attempts.reduce((n,a)=>n+(a.matching||0),0)-offers.length,locallyTruncated:0},checkedAt:timestamps.filter(Boolean).sort()[0]||null,notes,attempts};
 }
 async function reportUsage({refreshSerp=false}={}){
  await accounts.refreshSerp(refreshSerp);
  const current=accounts.account('serpapi');if(current.status==='ok'&&!current.stale&&current.remaining>0&&ledger[month()]?.['SerpApi:exhausted']){delete ledger[month()]['SerpApi:exhausted'];save();}
  return usage().map(p=>({...p,account:accounts.account(p.id)}));
 }
 return {usage,reportUsage,async search(input){
  // Budget only filters the returned fares, so it is left out of the provider search and the cache key:
  // changing it re-uses the cached provider answer instead of spending more requests.
  const s=validate(input,clock()),wide={...s,budget:null},key=JSON.stringify(wide);let result,cached=false;
  const ttl=r=>r.kind==='unavailable'||r.attempts.some(a=>!['ok','not-configured'].includes(a.status))?30000:900000;
  if(cache.has(key)&&cache.get(key).until>clock().getTime()){result=cache.get(key).result;cached=true;}
  else{if(!pending.has(key))pending.set(key,execute(wide).then(r=>{if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(key,{result:r,until:clock().getTime()+ttl(r)});return r;}).finally(()=>pending.delete(key)));result=await pending.get(key);}
  if(s.budget!==null&&result.offers.some(o=>o.price>s.budget)){
   const offers=result.offers.filter(o=>o.price<=s.budget);
   result={...result,offers,kind:offers.length?result.kind:result.kind==='unavailable'?'unavailable':'empty',audit:result.audit&&{...result.audit,matching:offers.length,excluded:result.audit.returned-offers.reduce((n,o)=>n+(o.occurrences||1),0),duplicatesRemoved:offers.reduce((n,o)=>n+(o.occurrences||1),0)-offers.length},notes:offers.length?result.notes:[...result.notes,'No matching options returned. This does not mean no flights exist.']};
  }
  return {...result,search:s,cached,usage:usage(),cacheTtlSeconds:ttl(result)/1000};
 }};
}
