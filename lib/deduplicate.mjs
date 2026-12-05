const day=d=>String(d||'').slice(0,10);
const time=d=>String(d||'').includes('T')?String(d).slice(11):null;
const codes=o=>[...new Set(o.airlineCodes||[])].sort().join(',');
const key=o=>JSON.stringify([o.destination,o.trip,day(o.departure),day(o.returnDate),o.currency,o.price,codes(o)]);
function compatible(a,b){
 for(const f of ['departure','returnDate'])if(time(a[f])&&time(b[f])&&time(a[f])!==time(b[f]))return false;
 for(const f of ['duration','stops'])if(typeof a[f]==='number'&&typeof b[f]==='number'&&a[f]!==b[f])return false;
 return true;
}
export function deduplicate(offers){
 const groups=new Map(),result=[];
 for(const offer of offers){
  const k=key(offer),bucket=groups.get(k)||[];
  // Without a carrier code, two anonymous prices cannot establish a duplicate.
  const existing=codes(offer)&&bucket.find(x=>compatible(x,offer));
  const record={provider:offer.provider,source:offer.source,checkedAt:offer.checkedAt,kind:offer.kind,url:offer.url,generic:offer.generic};
  if(existing){
   existing.occurrences++;
   if(!existing.sources.includes(offer.provider))existing.sources.push(offer.provider);
   if(!existing.sourceRecords.some(r=>r.provider===record.provider&&r.url===record.url))existing.sourceRecords.push(record);
   // Preserve explicit provider times and confirmed return dates when another
   // source has only a day or a return inferred from the requested stay.
   for(const f of ['departure','returnDate'])if(!time(existing[f])&&time(offer[f]))existing[f]=offer[f];
   if(existing.returnDateSource==='requested'&&offer.returnDateSource!=='requested')existing.returnDateSource=offer.returnDateSource;
   if(existing.generic&&!offer.generic){existing.url=offer.url;existing.generic=false;}
  }else{const row={...offer,occurrences:1,sources:[offer.provider],sourceRecords:[record]};bucket.push(row);groups.set(k,bucket);result.push(row);}
 }
 return result;
}
