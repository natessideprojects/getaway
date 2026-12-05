// Google Explore wire layout adapted from fli 0.11.1 (MIT).
// See THIRD_PARTY_NOTICES.md. This is an unofficial, changeable interface.
const at=(value,...path)=>path.reduce((v,k)=>v?.[k],value);
const mid=v=>typeof v==='string'&&/^\/(m|g)\//.test(v);
const failure=code=>Object.assign(Error(code),{code});
export function googleRequest(s,date){
 const area={any:'/m/02j71',NA:'/m/059g4',SA:'/m/06n3y',EU:'/m/02j9z',AF:'/m/0dg3n1',AS:'/m/0j0k',OC:'/m/05nrg'}[s.region||'any'];
 const slice=[[[[s.origin,0]]],[[[area,6]]],s.trip==='round'?[4,23,s.stay,s.stay]:null,0,s.carrier?[s.carrier]:null,null,date,null];
 const inner=Array(26).fill(null);inner[2]=s.trip==='round'?1:2;inner[4]=[];inner[5]=1;inner[6]=[1,0,0,0];inner[13]=[slice];inner[17]=inner[24]=inner[25]=1;
 const payload=[[],null,null,inner,null,1,null,0,null,0,[447,712],3];
 return new URLSearchParams({'f.req':JSON.stringify([null,JSON.stringify(payload)])}).toString();
}
function field(data,wanted){
 let i=0;function varint(){let v=0,m=1;for(let n=0;n<8&&i<data.length;n++){const b=data[i++];v+=(b&127)*m;if(!(b&128))return v;m*=128;}throw Error('Invalid token');}
 while(i<data.length){const tag=varint(),wire=tag&7,id=Math.floor(tag/8);if(wire===2){const size=varint(),end=i+size;if(end>data.length)throw Error('Invalid token');const part=data.subarray(i,end);i=end;if(id===wanted)return part;}else if(wire===0)varint();else if(wire===1)i+=8;else if(wire===5)i+=4;else throw Error('Invalid token');}
 return null;
}
export function priceCurrency(token){try{if(typeof token!=='string'||token.length>32768)return null;const outer=field(Buffer.from(token,'base64url'),3),code=outer&&field(outer,3)?.toString('utf8');return /^[A-Z]{3}$/.test(code||'')?code:null;}catch{return null;}}
export function decodeGoogle(text){
 if(typeof text!=='string'||text.length>8_000_000)throw failure('response-invalid');
 const clean=text.trimStart().replace(/^\)\]\}'/,''),frames=clean.split(/\n\d+\r?\n(?=\[)/),destinations=new Map(),prices=new Map(),errors=[];
 if(frames.length>300)throw failure('response-invalid');
 let seen=false;
 for(let frame of frames){frame=frame.trim().replace(/^\d+\s*(?=\[)/,'');if(!frame)continue;let rows;try{rows=JSON.parse(frame);}catch{throw failure('response-invalid');}
  if(!Array.isArray(rows))throw failure('response-invalid');
  for(const row of rows){if(row?.[0]!=='wrb.fr')continue;seen=true;
   if(Number.isInteger(row?.[5]?.[0])&&row[5][0]>0){errors.push({code:'google-rejected'});continue;}
   if(typeof row[2]!=='string')continue;let chunk;try{chunk=JSON.parse(row[2]);}catch{throw failure('response-invalid');}
   for(const d of at(chunk,3,0)||[]){if(!Array.isArray(d)||!mid(d[0])||typeof d[2]!=='string')continue;destinations.set(d[0],{name:d[2],country:d[4],departure:d[11],outboundArrival:d[28]});}
   for(const p of at(chunk,4,0)||[]){if(!Array.isArray(p)||!mid(p[0]))continue;const amount=at(p,1,0,1),currency=priceCurrency(at(p,1,1)),summary=p[6];if(typeof amount!=='number'||!Number.isFinite(amount)||amount<0||!currency)continue;prices.set(p[0],{price:amount,currency,airlineCode:at(summary,0),airline:at(summary,1),stops:at(summary,2),duration:at(summary,3),destination:at(summary,5)});}
  }
 }
 if(!seen||!destinations.size)throw failure(errors.length?'google-rejected':'response-invalid');
 return {rows:[...destinations].map(([id,d])=>({...d,...prices.get(id)})),errors};
}
