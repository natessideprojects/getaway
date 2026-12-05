import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAccountUsage} from '../lib/account-usage.mjs';
import {createEngine} from '../lib/engine.mjs';
const now=new Date('2026-12-05T16:00Z');
const payload={api_key:'DO-NOT-RETURN',account_email:'PRIVATE-EMAIL',account_id:'PRIVATE-ID',searches_per_month:250,this_month_usage:15,plan_searches_left:235,total_searches_left:245,extra_credits:10,plan_renewal_date:'2026-12-30'};
const reply=d=>({ok:true,status:200,json:async()=>d});
test('SerpApi uses reported account counts, coalesces refreshes and never forwards account identity or key',async()=>{
 let calls=0;const a=createAccountUsage({env:{SERPAPI_KEY:'test-key'},clock:()=>now,fetcher:async url=>{calls++;assert.equal(new URL(url).pathname,'/account.json');return reply(payload);}});
 await Promise.all([a.refreshSerp(),a.refreshSerp(),a.refreshSerp()]);await a.refreshSerp();assert.equal(calls,1);
 const result=a.account('serpapi');assert.equal(result.used,15);assert.equal(result.limit,250);assert.equal(result.remaining,245);assert.equal(result.extraCredits,10);assert.equal(result.renewsOn,'2026-12-30');assert.equal(result.stale,false);
 assert.ok(!JSON.stringify(result).includes('DO-NOT-RETURN'));assert.ok(!JSON.stringify(result).includes('PRIVATE'));
});
test('failed refresh retains last-known account balance as stale; missing data never becomes zero',async()=>{
 let date=now,fail=false;const a=createAccountUsage({env:{SERPAPI_KEY:'x'},clock:()=>date,fetcher:async()=>{if(fail)throw Error('secret-key');return reply(payload);}});
 await a.refreshSerp();fail=true;date=new Date(now.getTime()+61000);await a.refreshSerp();const r=a.account('serpapi');assert.equal(r.remaining,245);assert.equal(r.status,'unavailable');assert.equal(r.stale,true);
 const unknown=createAccountUsage({env:{SERPAPI_KEY:'x'},clock:()=>now,fetcher:async()=>reply({api_key:'secret'})});await unknown.refreshSerp();assert.equal(unknown.account('serpapi').remaining,null);assert.equal(unknown.account('serpapi').status,'unavailable');
});
test('zero account credits differ from unknown balance and credit-pool accounts need no monthly plan',async()=>{
 const a=createAccountUsage({env:{SERPAPI_KEY:'x'},clock:()=>now,fetcher:async()=>reply({...payload,searches_per_month:null,total_searches_left:0,plan_renewal_date:null})});await a.refreshSerp();assert.equal(a.serpExhausted(),true);assert.equal(a.account('serpapi').limit,null);assert.equal(a.account('serpapi').renewsOn,null);
});
test('provider rate window comes only from Travelpayouts headers and expires rather than inventing a reset balance',()=>{
 let date=now;const a=createAccountUsage({env:{TRAVELPAYOUTS_TOKEN:'x'},clock:()=>date,fetcher:async()=>{throw Error('No flight request expected');}});
 assert.equal(a.account('travelpayouts').status,'unknown');a.observeTravel({status:200,headers:new Headers({'X-Rate-Limit':'600','X-Rate-Limit-Remaining':'599','X-Rate-Limit-Reset':'30'})});
 const r=a.account('travelpayouts');assert.equal(r.limit,600);assert.equal(r.remaining,599);assert.equal(r.used,1);assert.equal(r.resetsAt,'2026-12-05T16:00:30.000Z');assert.equal(r.window,'minute');
 date=new Date(now.getTime()+31000);assert.equal(a.account('travelpayouts').status,'expired');
 a.observeTravel({status:200,headers:new Headers()});assert.equal(a.account('travelpayouts').remaining,null);
 a.observeTravel({status:200,headers:new Headers({'X-Rate-Limit':'600','X-Rate-Limit-Remaining':'-1'})});assert.equal(a.account('travelpayouts').remaining,null);
});
test('usage refresh spends no flight requests; fresh zero balance skips SerpApi until a verified top-up',async()=>{
 let remaining=0,flights=0,accounts=0;const engine=createEngine({env:{SERPAPI_KEY:'x',GOOGLE_DIRECT_ENABLED:'false'},clock:()=>now,fetcher:async url=>{if(url.includes('account.json')){accounts++;return reply({...payload,total_searches_left:remaining});}flights++;return reply({search_parameters:{currency:'USD'},destinations:[]});}});
 await engine.reportUsage();assert.equal(flights,0);assert.equal(engine.usage()[0].used,0);const r=await engine.search({origin:'ATL',strategy:'deals'});assert.equal(r.attempts[0].status,'quota');assert.equal(flights,0);
 remaining=20;await engine.reportUsage({refreshSerp:true});assert.equal(engine.usage()[0].exhausted,false);await engine.search({origin:'LHR',strategy:'deals'});assert.equal(flights,1);assert.equal(accounts,2);
});
test('Travelpayouts 429 is a temporary rate window, never a month-long quota lock',async()=>{
 let date=now,calls=0;const engine=createEngine({env:{TRAVELPAYOUTS_TOKEN:'x',GOOGLE_DIRECT_ENABLED:'false'},clock:()=>date,fetcher:async()=>{calls++;return calls===1?{ok:false,status:429,headers:new Headers({'X-Rate-Limit':'600','X-Rate-Limit-Remaining':'0','X-Rate-Limit-Reset':'10'})}:{...reply({success:true,data:[]}),headers:new Headers({'X-Rate-Limit':'600','X-Rate-Limit-Remaining':'599','X-Rate-Limit-Reset':'59'})};}});
 await engine.search({origin:'ATL',mode:'travelpayouts'});assert.equal(engine.usage()[1].exhausted,false);assert.equal((await engine.reportUsage())[1].account.remaining,0);
 const blocked=await engine.search({origin:'LHR',mode:'travelpayouts'});assert.equal(blocked.attempts[0].status,'rate-limit');assert.equal(calls,1);
 date=new Date(now.getTime()+11000);await engine.search({origin:'JFK',mode:'travelpayouts'});assert.equal(calls,2);assert.equal((await engine.reportUsage())[1].account.remaining,599);
});
test('defaults impose no invented monthly allowance; explicit local safeguards remain separate',async()=>{
 const e=createEngine({env:{GOOGLE_DIRECT_ENABLED:'false'},clock:()=>now});assert.equal(e.usage()[0].limit,null);assert.equal(e.usage()[1].limit,null);
 const r=await e.reportUsage();assert.equal(r[0].account.status,'not-configured');assert.equal(r[2].account.kind,'none');
});
