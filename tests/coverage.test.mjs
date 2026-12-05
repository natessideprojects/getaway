import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine as actualEngine} from '../lib/engine.mjs';
const createEngine=options=>actualEngine({...options,env:{GOOGLE_DIRECT_ENABLED:'false',...options?.env}});
import {GET} from '../api/index.mjs';
const clock=()=>new Date('2026-10-30T16:00Z');
const response=data=>({ok:true,status:200,json:async()=>data});
const offer=(price=100)=>({name:'New York',destination_airport:{code:'JFK'},start_date:'2026-11-03',end_date:'2026-11-10',flight_price:price});
test('no local truncation: every one of 501 matching offers survives normalization',async()=>{
 const engine=createEngine({env:{SERPAPI_KEY:'fake'},clock,fetcher:async()=>response({search_parameters:{currency:'USD'},destinations:Array.from({length:502},(_,i)=>offer(i))})});
 const r=await engine.search({strategy:'deals',origin:'ATL',budget:500});assert.equal(r.offers.length,501);assert.deepEqual(r.audit,{returned:502,matching:501,excluded:1,duplicatesRemoved:0,locallyTruncated:0});
});
test('retired broader parameters never trigger multiple requests',async()=>{
 const durations=[];const engine=createEngine({env:{SERPAPI_KEY:'fake'},clock,fetcher:async url=>{durations.push(new URL(url).searchParams.get('travel_duration'));return response({search_parameters:{currency:'USD'},destinations:[offer()]});}});
 const r=await engine.search({strategy:'deals',origin:'ATL',coverage:'broad'});assert.deepEqual(durations,['2']);assert.equal(r.offers.length,1);assert.equal(r.usage[0].used,1);assert.equal(r.attempts[0].discoveryRequests,1);assert.equal(r.audit.returned,1);
});
test('local request ceiling prevents additional uncached requests',async()=>{
 let calls=0;const engine=createEngine({env:{SERPAPI_KEY:'fake',SERPAPI_MONTHLY_LIMIT:'1'},clock,fetcher:async()=>{calls++;return response({search_parameters:{currency:'USD'},destinations:[offer()]});}});
 const r=await engine.search({strategy:'deals',origin:'ATL'});assert.equal(calls,1);assert.equal(r.offers.length,1);const limited=await engine.search({strategy:'deals',origin:'ATL',trip:'oneway'});assert.equal(calls,1);assert.equal(limited.attempts[0].status,'local-quota');assert.equal(r.usage[0].used,1);
});
test('Travelpayouts uses one page and reports a full provider page without local truncation',async()=>{
 const pages=[];const engine=createEngine({env:{TRAVELPAYOUTS_TOKEN:'fake'},clock,fetcher:async url=>{const page=new URL(url).searchParams.get('page');pages.push(page);return response({success:true,data:Array.from({length:page==='1'?1000:2},()=>({destination:'JFK',price:99,departure_at:'2026-11-03T12:00:00Z',return_at:'2026-11-10T12:00:00Z'}))});}});
 const r=await engine.search({strategy:'deals',origin:'ATL',coverage:'broad'});assert.deepEqual(pages,['1']);assert.equal(r.offers.length,1000);assert.equal(r.attempts.find(a=>a.provider==='Travelpayouts').discoveryRequests,1);assert.match(r.notes.join(' '),/additional cached records/);
});
test('serverless Web handler serves status and validates requests without filesystem writes',async()=>{
 const status=await GET(new Request('https://example.test/api/index?route=status'));assert.equal(status.status,200);assert.equal((await status.json()).quotaScope,'provider-reported');
 const bad=await GET(new Request('https://example.test/api/index?route=explore&origin=BAD-CODE'));assert.equal(bad.status,400);assert.equal(bad.headers.get('cache-control'),'no-store');
 assert.equal((await GET(new Request('https://example.test/api/index?route=secret'))).status,404);
});
test('an empty matching set still reports all retrieved offers and filter exclusions',async()=>{
 const engine=createEngine({env:{SERPAPI_KEY:'fake'},clock,fetcher:async()=>response({search_parameters:{currency:'USD'},destinations:[offer(200),offer(300)]})});
 const r=await engine.search({strategy:'deals',origin:'ATL',budget:150});assert.equal(r.kind,'empty');assert.deepEqual(r.audit,{returned:2,matching:0,excluded:2,duplicatesRemoved:0,locallyTruncated:0});
});
test('changing only the budget re-uses the cached provider answer and filters locally',async()=>{
 let calls=0;const engine=createEngine({env:{SERPAPI_KEY:'fake'},clock,fetcher:async()=>{calls++;return response({search_parameters:{currency:'USD'},destinations:[offer()]});}});
 const all=await engine.search({strategy:'deals',origin:'ATL'});assert.equal(calls,1);assert.equal(all.offers.length,1);
 const capped=await engine.search({strategy:'deals',origin:'ATL',budget:1});assert.equal(calls,1);assert.equal(capped.cached,true);assert.equal(capped.offers.length,0);assert.equal(capped.kind,'empty');assert.equal(capped.search.budget,1);
 const roomy=await engine.search({strategy:'deals',origin:'ATL',budget:999999});assert.equal(calls,1);assert.equal(roomy.offers.length,1);
});
