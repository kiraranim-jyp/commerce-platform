const d=require('../sprint-01f/cost-owner.json');const g=new Map(require('../sprint-01e/a-gate.json').map(r=>[r.id,r]));
const by=new Map();d.obs.forEach(o=>{(by.get(o.sid)||by.set(o.sid,[]).get(o.sid)).push(o)});
const legacyKrw=r=>r.source_label==null&&(r.currency||'').toUpperCase()==='KRW';
const verifiedRow=r=>r.source_label==='ORIGIN_FX'||(r.source_label==null&&!legacyKrw(r));
const krLocale=(u,c)=>{if((c||'').toUpperCase()!=='KRW'||!u)return false;try{return /^\/[a-z]{2}-kr\//i.test(new URL(u).pathname)}catch{return false}};
let ties=0;const rows=d.snaps.map(s=>{const recs=by.get(s.id)||[];let unver=false;
 if(recs.length){const lat=recs[0].checked_at;const b=recs.filter(r=>r.checked_at===lat);unver=!b.some(verifiedRow);}
 else unver=krLocale(s.source_url,s.cur);
 const hist=unver?[]:recs.filter(r=>r.source_label!=='MARKET_PROBE'&&r.source_label!=='KR_MARKET'&&!legacyKrw(r));
 const lo=hist[0];if(lo){const tb=hist.filter(r=>r.checked_at===lo.checked_at);if(tb.length>1&&new Set(tb.map(r=>String(r.sold_out)+'|'+(r.sk??r.pk))).size>1)ties++;}
 let cs=unver?'UNVERIFIED_SOURCE_PRICE':'STATIC_SNAPSHOT',why=null;
 if(!unver){if(lo&&lo.sold_out!==true&&(lo.sk!=null||lo.pk!=null))cs='LATEST';else why=!recs.length?'NO_OBSERVATION':!lo?'NO_COST_BASIS_ROW':lo.sold_out===true?'LATEST_SOLD_OUT':'LATEST_NO_PRICE';}
 const cpo=s.cpo&&Object.keys(s.cpo).length?Object.keys(s.cpo).sort().join('+'):'none';
 return {id:s.id,status:s.status,cs,why,validity:s.validity,cur:s.cur,ov:s.ov?s.ov.source:null,cpo,A:g.get(s.id)?g.get(s.id).A:undefined,
  evid:lo&&cs==='LATEST'?hist.filter(r=>r.checked_at===lo.checked_at).map(r=>r.oid):[]};});
const cnt=(a,f)=>a.reduce((m,r)=>{const k=f(r);m[k]=(m[k]||0)+1;return m},{});
console.log('ties w/ differing values',ties);
console.log('costSource',cnt(rows,r=>r.cs+(r.why?'/'+r.why:'')));
const st=rows.filter(r=>r.cs==='STATIC_SNAPSHOT');
for(const w of Object.keys(cnt(st,r=>r.why))){const s=st.filter(r=>r.why===w);console.log('==',w,s.length);
 console.log(' status',cnt(s,r=>r.status),'validity',cnt(s,r=>r.validity));
 console.log(' productOverride',cnt(s,r=>r.ov||'none'),'channel',cnt(s,r=>r.cpo));
 console.log(' A null(dump)',s.filter(r=>r.A==null).length);
 console.log(' noOverride&VALID → A 자동 등록(스마트스토어)',s.filter(r=>!r.ov&&r.validity==='VALID'&&!(r.cpo.includes('smartstore'))).length,
  '(쿠팡)',s.filter(r=>!r.ov&&r.validity==='VALID'&&!(r.cpo.includes('coupang'))).length,'(롯데ON)',s.filter(r=>!r.ov&&r.validity==='VALID').length);}
const U=rows.filter(r=>r.cs==='UNVERIFIED_SOURCE_PRICE');console.log('== UNVERIFIED',U.length,cnt(U,r=>r.status),'ov',cnt(U,r=>r.ov||'none'),'ch',cnt(U,r=>r.cpo));
require('fs').writeFileSync('sprint-01f/classified.json',JSON.stringify(rows));
