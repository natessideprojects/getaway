import {test} from 'node:test';
import assert from 'node:assert/strict';
import {googleRequest,decodeGoogle,priceCurrency} from '../lib/google-wire.mjs';
import {createEngine} from '../lib/engine.mjs';
import {deduplicate} from '../lib/deduplicate.mjs';
const clock=()=>new Date('2026-12-05T16:00Z');
const input={origin:'ATL',when:'custom',start:'2026-12-12',end:'2026-12-12',carrier:'DL',budget:500};
const token=c=>Buffer.from([26,5,26,3,...Buffer.from(c)]).toString('base64url');
function body({price=100,currency='USD',date='2026-12-12',reject=false,damaged=false}={}){
 if(damaged)return '<html>Sign in or verify</html>';
 if(reject)return `)]}'\n\n${JSON.stringify([['wrb.fr',null,null,null,null,[13]]])}`;
 const dest=Array(29).fill(null);dest[0]='/m/test';dest[2]='Montréal';dest[4]='United States';dest[11]=date;dest[28]='2026-12-13';
 const summary=['DL','Delta',0,120,null,'JFK'];const priced=['/m/test',[[null,price],token(currency)],null,null,null,null,summary];
 const a=[];a[4]=[[priced]];const b=[];b[3]=[[dest]];
 return `)]}'\n\n`+[a,b].map(c=>JSON.stringify([['wrb.fr',null,JSON.stringify(c)]])).map(s=>'999\n'+s+'\n').join('');
}
const http=(text)=>({ok:true,status:200,headers:new Headers(),text:async()=>text});
const json=d=>({ok:true,status:200,json:async()=>d});
test('Google request pins trip type, region, carrier, date and round-trip stay',()=>{
 const decoded=JSON.parse(JSON.parse(new URLSearchParams(googleRequest({...input,trip:'round',region:'EU',stay:7},input.start)).get('f.req'))[1]);
 assert.equal(decoded[3][2],1);assert.deepEqual(decoded[3][13][0][2],[4,23,7,7]);assert.deepEqual(decoded[3][13][0][4],['DL']);assert.equal(decoded[3][13][0][6],input.start);assert.equal(decoded[3][13][0][1][0][0][0],'/m/02j9z');
});
test('parser joins out-of-order chunks, ignores inaccurate frame lengths, and verifies currency',()=>{
 const d=decodeGoogle(body());assert.equal(d.rows[0].price,100);assert.equal(d.rows[0].name,'Montréal');assert.equal(d.rows[0].currency,'USD');assert.equal(priceCurrency(token('EUR')),'EUR');assert.equal(priceCurrency('invalid'),null);
 assert.throws(()=>decodeGoogle(body({reject:true})),/google-rejected/);assert.throws(()=>decodeGoogle(body({damaged:true})),/response-invalid/);
 assert.equal(decodeGoogle(body({price:-1})).rows[0].price,undefined);
});
test('all sources run concurrently; matching Google and API fares collapse into one row with provenance',async()=>{
 let started=0;let release;const barrier=new Promise(r=>release=r);
 const engine=createEngine({env:{SERPAPI_KEY:'fake',TRAVELPAYOUTS_TOKEN:'fake',GOOGLE_DIRECT_ENABLED:'true'},clock,fetcher:async url=>{
  if(++started===3)release();await barrier;
  if(url.includes('FlightsFrontend'))return http(body());
  if(url.includes('serpapi'))return json({search_parameters:{currency:'USD'},destinations:[{name:'New York',destination_airport:{code:'JFK'},start_date:input.start,end_date:'2026-12-19',flight_price:100,airline:'Delta',airline_code:'DL',flight_duration:120,number_of_stops:0}]});
  return json({success:true,data:[{destination:'JFK',departure_at:input.start,return_at:'2026-12-19',price:100,airline:'DL',duration_to:120,transfers:0}]});
 }});
 const r=await engine.search(input);assert.equal(started,3);assert.equal(r.offers.length,1);assert.equal(r.offers[0].sources.length,3);assert.equal(r.offers[0].sourceRecords.length,3);assert.equal(r.audit.duplicatesRemoved,2);assert.equal(r.audit.excluded,0);assert.equal(r.offers[0].occurrences,3);
 const narrowed=await engine.search({...input,budget:90});assert.equal(started,3);assert.equal(narrowed.offers.length,0);assert.equal(narrowed.audit.excluded,3);assert.equal(narrowed.audit.duplicatesRemoved,0);
});
test('Google continues when both APIs are exhausted and has no artificial subscription quota',async()=>{
 const engine=createEngine({env:{SERPAPI_KEY:'fake',SERPAPI_MONTHLY_LIMIT:'0',TRAVELPAYOUTS_TOKEN:'fake',TRAVELPAYOUTS_MONTHLY_LIMIT:'0',GOOGLE_DIRECT_ENABLED:'true'},clock,fetcher:async url=>{assert.ok(url.includes('FlightsFrontend'));return http(body());}});
 const r=await engine.search(input);assert.equal(r.offers.length,1);assert.equal(r.offers[0].provider,'Google direct');assert.equal(r.offers[0].returnDate,'2026-12-19');assert.equal(r.offers[0].returnDateSource,'requested');assert.notEqual(r.offers[0].returnDate,'2026-12-13');assert.equal(r.usage.find(p=>p.id==='google').limit,null);assert.equal(r.attempts.filter(a=>a.status==='local-quota').length,2);
});
test('Google block or currency mismatch never becomes invented inventory',async()=>{
 for(const options of [{reject:true},{damaged:true},{currency:'EUR'}]){
  const engine=createEngine({env:{GOOGLE_DIRECT_ENABLED:'true'},clock,fetcher:async()=>http(body(options))});const r=await engine.search({...input,mode:'google'});assert.equal(r.offers.length,0);assert.notEqual(r.kind,'demo');
 }
});
test('dedup preserves real alternatives with different times, price, carrier, duration or stops',()=>{
 const base={destination:'JFK',trip:'round',departure:input.start,returnDate:'2026-12-19',currency:'USD',price:100,airlineCodes:['DL'],duration:120,stops:0,provider:'SerpApi'};
 const rows=[base,{...base,provider:'Google direct'}, {...base,price:101},{...base,airlineCodes:['UA']},{...base,duration:150},{...base,stops:1},{...base,departure:input.start+'T09:00'},{...base,departure:input.start+'T10:00'}];
 const result=deduplicate(rows);assert.equal(result.length,6);assert.equal(result[0].sources.length,2);assert.equal(result.reduce((n,o)=>n+o.occurrences,0),8);
 assert.equal(deduplicate([{...base,airlineCodes:[]},{...base,airlineCodes:[]}]).length,2);
});
