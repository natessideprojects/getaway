import {regions} from './regions.mjs';
import { airports } from './airports.mjs';
import { carriers } from './carriers.mjs';
const $=id=>document.getElementById(id), form=$('search-form');let response=null,installPrompt=null;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>v?new Intl.DateTimeFormat('en-US',{month:'short',day:'2-digit',timeZone:'UTC'}).format(new Date(v.slice(0,10)+'T12:00Z')):'Not supplied';
const time=v=>v?.includes('T')?' · '+v.slice(11,16)+' origin time':'';
$('airports').innerHTML=airports.map(a=>`<option value="${a.code}">${esc(a.city+' · '+a.name+' · '+a.country)}</option>`).join('');
$('carriers').innerHTML=carriers.map(c=>`<option value="${c.code}">${esc(c.name)}</option>`).join('');
function originInfo(){const code=$('origin').value.trim().toUpperCase(),a=airports.find(a=>a.code===code);$('airport-label').textContent=a?`${a.city} · ${a.name}`:'Manual IATA code · enter timezone below';$('timezone-row').hidden=!!a;$('timezone').required=!a;if(a) $('timezone').value=a.timezone;updateDates();}
function updateDates(){try{const zone=airports.find(a=>a.code===$('origin').value.toUpperCase())?.timezone||$('timezone').value;const now=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const end=new Date(now+'T12:00Z');end.setUTCDate(end.getUTCDate()+90);const max=end.toISOString().slice(0,10);for(const id of ['start','end']){$(id).min=now;$(id).max=max;if(!$(id).value||$(id).value<now||$(id).value>max)$(id).value=id==='start'?now:max;}}catch{}}
$('origin').addEventListener('input',originInfo);$('timezone').addEventListener('change',updateDates);originInfo();
// Hidden date fields are disabled so an out-of-range hidden value can never silently block the form.
function customDates(){const on=$('when').value==='custom';$('custom').hidden=!on;$('start').required=$('end').required=on;$('start').disabled=$('end').disabled=!on;}
$('when').addEventListener('change',customDates);customDates();
$('currency').addEventListener('change',()=>{$('symbol').textContent=$('currency').value==='USD'?'$':'€';});
function connection(){const online=navigator.onLine;$('connection').textContent=online?'● ONLINE':'● OFFLINE';$('offline').hidden=online;$('search-button').disabled=!online;}
window.addEventListener('online',connection);window.addEventListener('offline',connection);connection();
function usage(list){
 const checked=a=>a.checkedAt?'Checked '+new Date(a.checkedAt).toLocaleString()+'. ':'';
 const descriptions=list.map(p=>{const a=p.account||{},n=v=>v==null?'unknown':String(v);let detail,summary;
  if(!p.configured){detail=p.id==='google'?'Direct Google disabled':'Key not configured';summary='not configured';}
  else if(p.id==='google'){detail='No subscription quota to report. Google may rate limit direct access.';summary='direct access';}
  else if(p.id==='serpapi'){
   if(a.remaining!=null){const old=a.stale||a.status!=='ok';summary=(old?'last verified ':'')+a.remaining+' account credits';detail=(old?'LAST VERIFIED · ':'ACCOUNT · ')+n(a.used)+' searches used / '+n(a.limit)+' monthly allowance · '+a.remaining+' total credits left'+(a.planRemaining!=null?' ('+a.planRemaining+' plan'+(a.extraCredits!=null?' + '+a.extraCredits+' extra':'')+')':'')+(a.renewsOn?' · renews '+a.renewsOn:'')+'. '+checked(a)+(old?'Refresh unavailable; this is not a current balance.':'Reported by SerpApi.');}
   else{summary='account usage unavailable';detail='Account usage unavailable. No verified credit balance. '+checked(a);}
  }else{
   if(a.status==='ok'){summary=n(a.remaining)+'/'+n(a.limit)+' left in rate window';detail='PROVIDER RATE WINDOW · '+n(a.remaining)+' / '+n(a.limit)+' requests left in the current minute'+(a.resetsAt?' · resets '+new Date(a.resetsAt).toLocaleTimeString():'')+'. '+checked(a)+'Endpoint rate limit, not a monthly credit balance.';}
   else if(a.status==='expired'){summary='rate window ended';detail='Last reported rate window has ended. The next flight search will retrieve a new count. '+checked(a);}
   else if(a.status==='rate-limited'){summary='temporarily rate limited';detail='Provider reports a temporary rate limit'+(a.resetsAt?' until '+new Date(a.resetsAt).toLocaleTimeString():'')+'. No verified remaining count. '+checked(a);}
   else{summary='rate usage not reported yet';detail='No verified remaining count. Travelpayouts reports its per-minute limit in flight-response headers; the next search will read them. No monthly credit balance is supplied.';}
  }
  const local=p.configured&&p.limit!==null?'<small class="sub">Local safeguard only: '+p.used+' / '+p.limit+' '+esc(p.scope)+' attempts. This is separate from provider usage.</small>':'';
  return {name:p.name,summary,html:'<div class="provider"><strong>'+esc(p.name)+'</strong><span>'+esc(detail)+local+'</span></div>'};
 });$('providers').innerHTML=descriptions.map(d=>d.html).join('');$('source-summary').textContent=descriptions.filter((d,i)=>list[i].configured).map(d=>d.name+' '+d.summary).join(' · ')||'No sources configured';
}

function render(){if(!response)return;const data=[...response.offers],sort=$('sort').value;const number=v=>typeof v==='number'?v:Infinity;if(sort==='duration')data.sort((a,b)=>number(a.duration)-number(b.duration));if(sort==='departure')data.sort((a,b)=>(a.departure||'9999').localeCompare(b.departure||'9999'));$('result-count').textContent=`${data.length} ${data.length===1?'getaway':'getaways'}`;
 $('results').innerHTML=data.length?data.map(o=>{const a=airports.find(a=>a.code===o.destination),city=o.city||a?.city||o.destination,country=o.country||a?.country||'Destination';const price=new Intl.NumberFormat('en-US',{style:'currency',currency:o.currency,maximumFractionDigits:2}).format(o.price);return `<article class="flight"><div class="destination"><span class="airport-code">${esc(o.destination?.length===3?o.destination:'↗')}</span><div><span class="city">${esc(city)}</span><span class="sub">${esc(country)}</span></div></div><div class="dates">${esc(date(o.departure)+time(o.departure))}<span class="sub">${o.trip==='round'?'↳ '+esc(date(o.returnDate)+time(o.returnDate)+(o.returnDateSource==='requested'?' · requested':'')):'One way'}</span></div><div class="airline">${esc(o.airline||'Not supplied')}<span class="sub">${esc(o.kind==='demo'?'DEMO FLIGHT':o.sources?.join(' + ')||o.provider||'Provider')}</span></div><div class="journey">${typeof o.duration==='number'?`${Math.floor(o.duration/60)}h ${o.duration%60}m`:'Duration not supplied'}<span class="sub">${typeof o.stops==='number'?o.stops===0?'Nonstop':o.stops+' stop'+(o.stops===1?'':'s'):'Stops not supplied'}</span></div><div class="fare">${esc(price)}<span class="sub">${esc(o.currency)} · ${o.trip==='round'?'ROUND TRIP':'ONE WAY'}</span></div><details><summary aria-label="Details for ${esc(city)}, ${esc(price)}">Details ↗</summary><p>${esc(o.kind==='demo'?'Fictional demo fare.':(o.sources?.join(' + ')||o.source||response.source)+' · Indicative price.')} ${o.checkedAt?'Retrieved '+esc(o.checkedAt)+'.':''} ${o.returnDateSource==='requested'?'Return date reflects the requested stay and must be confirmed on Google.':''} Times shown only where supplied. Layover airports and lengths are not supplied by these discovery results.</p><p>Verify final fare, taxes, fees and availability on the booking site. ${o.sourceRecords?.length>1?esc(o.sourceRecords.map(r=>r.provider+' retrieved '+(r.checkedAt||'time unavailable')).join('; ')):''}</p><a class="external" href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">${o.generic?'Open generic flight search':'View provider flight search'} ↗<span class="sr-only"> for ${esc(city)}</span></a></details></article>`;}).join(''):'<div class="empty">NO MATCHING OPTIONS RETURNED<br>Try a wider departure window or a different airport.<br>This does not mean no flights exist.</div>';
}
async function search(){
 if(!navigator.onLine)return connection();
 const button=$('search-button');button.disabled=true;button.textContent='Searching departures…';
 $('notice').classList.remove('error');
 $('notice').textContent=$('mode').value==='demo'?'Loading fictional demo fares.':'Checking departure dates and combining matching options. Completed dates are kept if another request fails. Identical searches use the short-lived cache.';
 $('retrieval-summary').textContent='Checking provider results…';
 $('results').innerHTML='<div class="empty">CHECKING THE DEPARTURE BOARD…</div>';
 try{
  const params=new URLSearchParams(new FormData(form));params.set('origin',$('origin').value.trim().toUpperCase());
  const r=await fetch('/api/explore?'+params,{signal:AbortSignal.timeout(60000)});const d=await r.json();
  if(!r.ok)throw Error(d.error||'Search unavailable.');response=d;
  $('route').textContent='from '+d.search.origin+(d.search.region!=='any'?' to '+regions.find(r=>r.code===d.search.region)?.name:'');$('sort').value='price';
  const problems=d.attempts.filter(a=>!['ok','not-configured'].includes(a.status)).map(a=>a.provider+': '+a.status.replaceAll('-',' ')+(a.errors?.length?' ('+a.errors.map(e=>e.code).join(', ')+')':'')).join(' · ');
  const notice=d.kind==='demo'?d.notes.join(' '):`Indicative fares from the selected sources. ${d.search.carrier?'Requested carrier '+d.search.carrier+'. ':''}${problems}${d.cached?' · From server cache; no new provider requests.':''}`;
  $('notice').innerHTML=`<strong>${esc(d.source.toUpperCase())}</strong> &nbsp; ${esc(notice)}`;
  $('notice').classList.toggle('error',d.kind==='unavailable');
  $('board-status').textContent=d.kind==='demo'?'DEMO DATA · FICTIONAL FARES':`INDICATIVE FARES · ${d.cached?'CACHED':'RETRIEVED'}`;
  const providers=d.attempts.map(a=>`${a.provider}: ${['ok','partial'].includes(a.status)?a.matching+' matches before budget/deduplication / '+a.returned+' returned'+(a.status==='partial'?' (partial coverage)':''):a.status}`).join(' · ');
  const unknownRegions=d.search.region!=='any'?d.attempts.reduce((n,a)=>n+(a.unknownDestinationRegion||0),0):0;
  $('retrieval-summary').textContent=d.audit?`${d.audit.returned} provider offers retrieved · ${d.audit.matching} match dates, trip/stay, currency, budget, carrier and region · ${d.audit.excluded} excluded · ${d.audit.duplicatesRemoved||0} duplicates merged · no local result cutoff. ${d.cached?'Cached search; 0 new requests':d.attempts.reduce((n,a)=>n+a.discoveryRequests,0)+' provider requests this search'}. ${providers}. ${unknownRegions?unknownRegions+' excluded with unknown destination region. ':''}Discovery is not exhaustive.`:d.kind==='demo'?'Fictional demo offers, filtered to your search. No live inventory.':'No matching provider results. This does not mean no flights exist.';
  const dateCoverage=d.attempts.find(a=>a.dateCoverage)?.dateCoverage;
  if(dateCoverage)$('retrieval-summary').textContent+=' Departure dates checked: '+(dateCoverage.completed.join(', ')||'none')+'. '+(dateCoverage.sampled?'Sampled dates or return-horizon limit: not every day checked. ':'')+(dateCoverage.failed.length?'Unsuccessful dates: '+dateCoverage.failed.join(', ')+'. ':'')+(d.search.trip==='round'?'Round-trip stay: '+d.search.stay+' nights.':'');
  const otherCoverage=d.attempts.filter(a=>a.dateCoverage);if(otherCoverage.length)$('retrieval-summary').textContent+=' '+otherCoverage.map(a=>a.provider+': '+a.dateCoverage.completed.length+'/'+a.dateCoverage.planned.length+' dates checked'+(a.dateCoverage.failed.length?' ('+a.dateCoverage.failed.length+' failed or unattempted)':'')).join(' · ')+'.';
  $('coverage').textContent=`Departure range ${d.search.start} – ${d.search.end} (${d.search.timezone}). Returns no later than ${d.search.horizon}. ${d.notes.join(' ')} Cache TTL ${d.cacheTtlSeconds/60} minutes. USD and EUR are never compared. Retrieved ${d.checkedAt||'no provider fares checked'}.`;
  usage(d.usage);render();
 }catch(e){response=null;$('notice').textContent=e.name==='TimeoutError'?'Search timed out. Please try again.':e.message;$('notice').classList.add('error');$('results').innerHTML='<div class="empty">SEARCH UNAVAILABLE<br>Check your connection and search settings.</div>';$('retrieval-summary').textContent='Search did not complete.';$('result-count').textContent='— getaways';$('board-status').textContent='SEARCH UNAVAILABLE';}
 finally{button.disabled=!navigator.onLine;button.innerHTML='Find getaways <span>↗</span>';}
}
form.addEventListener('submit',e=>{e.preventDefault();search();});$('sort').addEventListener('change',render);
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});$('install').addEventListener('click',async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true;}});
function tick(){$('clock').textContent=new Intl.DateTimeFormat('en-US',{month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date()).toUpperCase();}tick();setInterval(tick,30000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{$('pwa-status').textContent='PWA: service worker active; offline app shell ready. Searches require internet. Install with Chrome/Edge’s Install app menu or iPhone Safari’s Add to Home Screen.';}).catch(()=>{$('pwa-status').textContent='PWA offline shell unavailable. Use localhost or HTTPS in a supported browser.';});else $('pwa-status').textContent='PWA service workers are unsupported in this browser.';
// Loading the app never spends live-provider quota.
fetch('/api/status').then(r=>r.json()).then(d=>{usage(d.usage);if(!d.usage.some(p=>p.configured))search();else{$('notice').textContent='Providers ready. Choose your departure window and search to check fares.';$('results').innerHTML='<div class="empty">WHERE WILL YOU GO NEXT?<br>Choose an airport and find your getaway.</div>';}}).catch(()=>{$('notice').textContent='Server unavailable. Flight searches need an internet connection.';});

function searchCost(){const dated=$('strategy').value==='dates',round=form.elements.trip.value==='round',mode=$('mode').value;$('stay-label').hidden=!dated||!round;if(mode==='demo'){$('search-cost').textContent='Demo data uses no provider requests.';return;}const parts=[];if(['auto','serpapi'].includes(mode))parts.push('SerpApi: '+(dated?'up to 7 date requests':'1 monthly-deals request'));if(['auto','travelpayouts'].includes(mode))parts.push('Travelpayouts: 1 cached-fare request');if(['auto','google'].includes(mode))parts.push('Google direct: up to 7 date requests, without API credits (unofficial; Google can limit access)');$('search-cost').textContent=parts.join(' · ')+'. Available sources run together; exhausted APIs drop out. '+(dated?'Short windows check every day; longer windows sample 7 dates. '+(round?'Stay: '+$('stay').value+' nights. ':''):'Google direct still checks actual dates with a '+$('stay').value+'-night requested stay for round trips. ')+'Duplicate fare options are shown once. Identical searches use the server cache.';}
for(const id of ['strategy','stay','when','mode'])$(id).addEventListener('change',searchCost);form.elements.trip.addEventListener('change',searchCost);searchCost();

async function refreshUsage(){const button=$('refresh-usage');button.disabled=true;try{const r=await fetch('/api/status',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Usage unavailable');const d=await r.json();usage(d.usage);}catch{$('source-summary').textContent='Usage refresh unavailable; displayed counts are last reported values.';}finally{button.disabled=false;}}
$('refresh-usage').addEventListener('click',refreshUsage);setInterval(()=>{if(document.visibilityState==='visible')refreshUsage();},60000);
