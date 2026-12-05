import { createEngine } from '../lib/engine.mjs';

// Vercel instances have a read-only filesystem. Never write the local quota ledger here.
const engine=createEngine();
const headers={'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'};
export async function GET(request) {
 // Browsers label cross-site requests. An <img> or fetch on another site must not spend provider quota.
 const site=request.headers.get('sec-fetch-site');
 if(site&&site!=='same-origin'&&site!=='none')return Response.json({error:'Cross-site requests are not allowed.'},{status:403,headers});
 const url=new URL(request.url);
 const route=url.pathname==='/api/index'?url.searchParams.get('route'):url.pathname.replace(/^\/api\//,'');
 if(route==='status')return Response.json({usage:await engine.reportUsage(),quotaScope:'provider-reported'}, {headers});
 if(route!=='explore')return Response.json({error:'Not found.'},{status:404,headers});
 try { const result=await engine.search(Object.fromEntries(url.searchParams));result.usage=await engine.reportUsage({refreshSerp:!result.cached&&result.attempts.some(a=>a.provider==='SerpApi'&&a.discoveryRequests>0)}); console.info(JSON.stringify({event:'flight-search',source:result.source,cached:result.cached,matching:result.offers.length,requests:result.attempts.map(x=>({provider:x.provider,status:x.status,requests:x.discoveryRequests||0}))})); return Response.json(result,{headers}); }
 catch(e) {return Response.json({error:e.message},{status:400,headers});}
}
