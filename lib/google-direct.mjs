import {createDatedSearch} from './dated-search.mjs';
import {googleRequest,decodeGoogle} from './google-wire.mjs';
import {addDays} from './search.mjs';
export function createGoogleProvider(env,fetcher){
 let blockedUntil=0;
 const searchDates=createDatedSearch(async params=>{
  const s=JSON.parse(params.context),date=params.outbound_date;
  const url='https://www.google.com/_/FlightsFrontendUi/data/travel.frontend.flights.FlightsFrontendService/GetExploreDestinations?'+new URLSearchParams({curr:s.currency,hl:'en',gl:'us'});
  let response;try{response=await fetcher(url,{method:'POST',body:googleRequest(s,date),headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','Origin':'https://www.google.com','x-same-domain':'1','User-Agent':'Getaway/0.1'},redirect:'error',signal:AbortSignal.timeout(12000)});}catch(e){throw Object.assign(Error('Google unavailable'),{code:['TimeoutError','AbortError'].includes(e.name)?'timeout':'google-unavailable'});}
  if(response.status===429)blockedUntil=Date.now()+60000;
  if(!response.ok)throw Object.assign(Error('Google unavailable'),{code:response.status===429?'google-rate-limited':'google-unavailable'});
  const declared=Number(response.headers?.get('content-length'));if(declared>8_000_000)throw Object.assign(Error('Response too large'),{code:'response-invalid'});
  let decoded;try{decoded=decodeGoogle(await response.text());}catch(e){if(e.code==='google-rejected')blockedUntil=Date.now()+30000;throw e;}
  // An arrival date in this response is outbound landing, NOT the return.
  // Round trips pin the request to an exact stay and label the calculated
  // return as requested rather than supplied/confirmed by Google's response.
  return {search_parameters:{currency:s.currency},destinations:decoded.rows.map(d=>({name:d.name,country:d.country,destination_airport:{code:d.destination},start_date:d.departure,end_date:s.trip==='round'&&d.departure?addDays(d.departure,s.stay):null,flight_price:d.currency===s.currency?d.price:undefined,airline:d.airline,airline_code:d.airlineCode,flight_duration:d.duration,number_of_stops:d.stops,returnDateSource:s.trip==='round'?'requested':null})),errors:decoded.errors};
 });
 return {name:'Google direct',id:'google',configured:env.GOOGLE_DIRECT_ENABLED!=='false',limit:null,async search(s,{beforeRequest=()=>{}}={}){
  if(blockedUntil>Date.now())throw Object.assign(Error('Google cooling down'),{code:'google-rate-limited'});
  if(s.trip==='round'&&s.stay>23)throw Object.assign(Error('Unsupported stay'),{code:'unsupported-stay'});
  const d=await searchDates(s,{context:JSON.stringify({origin:s.origin,region:s.region,currency:s.currency,trip:s.trip,stay:s.stay,carrier:s.carrier})},beforeRequest);
  return {offers:d.rows.map(x=>({destination:x.destination_airport.code,city:x.name,country:x.country,departure:x.start_date,returnDate:x.end_date,returnDateSource:x.returnDateSource,price:x.flight_price,currency:s.currency,trip:s.trip,airline:x.airline,airlineCodes:String(x.airline_code||'').split(/[^A-Z0-9]+/).filter(Boolean),duration:x.flight_duration,stops:x.number_of_stops})),dateCoverage:d.dateCoverage,errors:d.errors,notes:[...d.notes.map(n=>n.replaceAll('SerpApi','Google direct')),'Google direct uses an unofficial Explore interface. No API subscription quota; Google can still limit or reject requests. Only priced, currency-verified options are eligible.',...(s.trip==='round'?['Round-trip fare requested with a fixed '+s.stay+'-night stay. The return date is calculated from that request, not independently supplied in the response; confirm it on Google.']:[])],fields:['destination','departure','price','currency','airline','duration','stops'],source:'Google Explore · direct (unofficial)',kind:'provider',checkedAt:d.checkedAt};
 }};
}
