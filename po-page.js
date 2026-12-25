'use strict';
// Purchase orders (أوامر الشراء, 21 Dec 2026): the company's purchase order, online. Commercial accounts write an order
// to a supplier (supplier and our contact details, subject, items, payment terms, delivery, warranty, reference
// documents, terms and conditions and the four signatures), save it, and print it. Since 22 Dec 2026 the document is
// laid out like the orders the company receives from its clients. Each order is printed in English or in Arabic, as chosen
// on that order (23 Dec 2026); the page around it follows the interface language. What the user types is printed as typed.
// Saved as one shared list (key sfPurchaseOrders) with the other shared lists: sync-safety.js uploads it, merges it
// record by record when two people save at the same time, and refreshes it when the tab is shown again. No table of its
// own. Numbers run SF-PO-<year>-001 and can be typed by hand.
const SF_PO_KEY='sfPurchaseOrders',SF_PO_CURRENCIES=['SAR','USD','EUR'],SF_PO_STATUSES=['draft','issued','cancelled'];
const SF_PO_ROLES=['Prepared by','Reviewed by','Approved by','Approved by'];
let sfPo={view:'list',search:'',draft:null,clean:'',note:'',error:''};
const sfPoBaseShow=showTab,sfPoBaseAllowed=sfUnifiedAllowed,sfPoBaseLock=sfLockApp,sfPoBaseLanguage=sfSetInterfaceLanguage;

const sfPoAr=()=>sfUiLanguage==='ar';
const sfPoT=(en,ar)=>sfPoAr()?ar:en;
const sfPoEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const sfPoCopy=v=>JSON.parse(JSON.stringify(v));

// ── Figures, dates, numbers ──
const sfPoRound=n=>Math.round((Number(n)||0)*100+1e-6)/100;
const sfPoNum=v=>{const n=parseFloat(String(v??'').replace(/,/g,'').trim());return Number.isFinite(n)?n:0};
const sfPoMoney=n=>sfPoRound(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const sfPoQty=v=>sfPoNum(v).toLocaleString('en-US',{maximumFractionDigits:3});
function sfPoLineTotal(item){return sfPoRound(sfPoNum(item?.qty)*sfPoNum(item?.price))}
function sfPoTotals(po){
  const subtotal=sfPoRound((po?.items||[]).reduce((sum,item)=>sum+sfPoLineTotal(item),0)),vatPct=Math.max(0,sfPoNum(po?.vatPct)),vat=sfPoRound(subtotal*vatPct/100);
  return {subtotal,vatPct,vat,total:sfPoRound(subtotal+vat)};
}
const SF_PO_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function sfPoDate(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m&&SF_PO_MONTHS[m[2]-1]?`${m[3]}-${SF_PO_MONTHS[m[2]-1]}-${m[1]}`:''}
function sfPoToday(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function sfPoNextNumber(list,year){
  const re=new RegExp('^SF-PO-'+year+'-(\\d+)$','i');
  const max=(list||[]).reduce((m,r)=>{const hit=re.exec(String(r?.number||'').trim());return hit?Math.max(m,parseInt(hit[1],10)||0):m},0);
  return `SF-PO-${year}-${String(max+1).padStart(3,'0')}`;
}
// The order value in words, as it is written under the items: "Thirty-Three Thousand Eight Hundred Saudi Riyals".
const SF_PO_ONES=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
const SF_PO_TENS=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
const SF_PO_MONEY_NAMES={SAR:['Saudi Riyal','Saudi Riyals','Halala','Halalas'],USD:['US Dollar','US Dollars','Cent','Cents'],EUR:['Euro','Euros','Cent','Cents']};
function sfPoWords(n){
  n=Math.floor(Math.abs(Number(n)||0));if(!n)return 'Zero';
  const under1000=v=>{const h=Math.floor(v/100),r=v%100,low=r<20?SF_PO_ONES[r]:SF_PO_TENS[Math.floor(r/10)]+(r%10?'-'+SF_PO_ONES[r%10]:'');return [h?SF_PO_ONES[h]+' Hundred':'',low].filter(Boolean).join(' ')};
  const out=[];for(const [size,name] of [[1e9,'Billion'],[1e6,'Million'],[1e3,'Thousand'],[1,'']]){const part=Math.floor(n/size);if(part){out.push(under1000(part)+(name?' '+name:''));n%=size}}
  return out.join(' ');
}
function sfPoAmountWords(amount,currency){
  const cents=Math.round(sfPoRound(amount)*100),whole=Math.floor(cents/100),part=cents%100,w=SF_PO_MONEY_NAMES[currency]||SF_PO_MONEY_NAMES.SAR;
  return `${sfPoWords(whole)} ${whole===1?w[0]:w[1]}${part?` and ${sfPoWords(part)} ${part===1?w[2]:w[3]}`:''}`;
}
// The same in Arabic, for an order printed in Arabic: "ثلاثة وأربعون ألف ريال سعودي". The counted noun follows the last two
// digits (3–10 plural, 11–99 singular with tanween, round hundreds singular), and a number standing right before its noun
// drops the final noon or tanween (مئتا ريال، ألف ريال). Halalas and cents are written in figures.
const SF_PO_ONES_AR=['','واحد','اثنان','ثلاثة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','عشرة','أحد عشر','اثنا عشر','ثلاثة عشر','أربعة عشر','خمسة عشر','ستة عشر','سبعة عشر','ثمانية عشر','تسعة عشر'];
const SF_PO_TENS_AR=['','','عشرون','ثلاثون','أربعون','خمسون','ستون','سبعون','ثمانون','تسعون'];
const SF_PO_HUNDREDS_AR=['','مئة','مئتان','ثلاثمئة','أربعمئة','خمسمئة','ستمئة','سبعمئة','ثمانمئة','تسعمئة'];
const SF_PO_GROUPS_AR=[[1e9,['مليار','ملياران','مليارات','مليارًا']],[1e6,['مليون','مليونان','ملايين','مليونًا']],[1e3,['ألف','ألفان','آلاف','ألفًا']]];
const SF_PO_MONEY_NAMES_AR={SAR:[['ريال سعودي','ريالان سعوديان','ريالات سعودية','ريالًا سعوديًا'],'هللة'],USD:[['دولار أمريكي','دولاران أمريكيان','دولارات أمريكية','دولارًا أمريكيًا'],'سنتًا'],EUR:[['يورو','يورو','يورو','يورو'],'سنتًا']};
const sfPoBeforeNounAr=s=>s.replace(/(مئت|ألف|مليون|مليار)ان$/,'$1ا').replace(/(ألف|مليون|مليار)ًا$/,'$1');
function sfPoUnder1000Ar(v){const h=Math.floor(v/100),r=v%100,low=r<20?SF_PO_ONES_AR[r]:(r%10?SF_PO_ONES_AR[r%10]+' و':'')+SF_PO_TENS_AR[Math.floor(r/10)];return [SF_PO_HUNDREDS_AR[h],low].filter(Boolean).join(' و')}
// A count with its noun: [one, two, three to ten, eleven to ninety-nine].
function sfPoCountedAr(n,forms,words){
  const r=n%100;
  if(n===1)return forms[0];if(n===2)return forms[1];
  if(r===0)return sfPoBeforeNounAr(words(n))+' '+forms[0];
  if(r===1)return words(n-1)+' و'+forms[0];if(r===2)return words(n-2)+' و'+forms[1];
  return words(n)+' '+(r<=10?forms[2]:forms[3]);
}
function sfPoWordsAr(n){
  n=Math.floor(Math.abs(Number(n)||0));if(!n)return 'صفر';
  const out=[];for(const [size,forms] of SF_PO_GROUPS_AR){const part=Math.floor(n/size);if(part){out.push(sfPoCountedAr(part,forms,sfPoUnder1000Ar));n%=size}}
  if(n)out.push(sfPoUnder1000Ar(n));return out.join(' و');
}
function sfPoAmountWordsAr(amount,currency){
  const cents=Math.round(sfPoRound(amount)*100),whole=Math.floor(cents/100),part=cents%100,[forms,small]=SF_PO_MONEY_NAMES_AR[currency]||SF_PO_MONEY_NAMES_AR.SAR;
  const main=whole===0?'صفر '+forms[0]:whole===1?forms[0]+(forms[0]===forms[1]?'':' واحد'):sfPoCountedAr(whole,forms,sfPoWordsAr);
  return main+(part?` و${part} ${small}`:'');
}
const SF_PO_MONTHS_AR=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
function sfPoDateAr(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m&&SF_PO_MONTHS_AR[m[2]-1]?`${Number(m[3])} ${SF_PO_MONTHS_AR[m[2]-1]} ${m[1]}`:''}
// A text box with one point per line; a leading "*", "-" or "•" typed by habit is dropped.
function sfPoLines(text){return String(text||'').split(/\r?\n/).map(s=>s.replace(/^\s*[*•\-–]\s*/,'').trim()).filter(Boolean)}

// ── Records ──
function sfPoRead(){
  try{const v=JSON.parse(localStorage.getItem(SF_PO_KEY)||'[]');return Array.isArray(v)?v.filter(r=>r&&typeof r==='object'&&r.id):[]}catch(_){return []}
}
function sfPoWrite(list){
  try{localStorage.setItem(SF_PO_KEY,JSON.stringify(list));return true}
  catch(error){console.error('Purchase orders were not saved',error);return false}
}
const sfPoNewest=list=>[...(list||[])].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
// A new order: the next number, today's date, the company's three signatories, and what stays the same from one order to
// the next, taken from the order saved last: its language, our contact person, telephone and e-mail, and the terms and conditions.
const SF_PO_PHONE='+966 56 959 0822';
// Who signs every order unless it is changed on that order: prepared by, reviewed by, approved by; the fourth place stays free.
const SF_PO_SIGNERS=[{name:'Mohamed Elbalshy',title:'Finance Manager'},{name:'Mahmoud Awwad',title:'Testing and Commissioning Manager'},{name:'Naif Alhassun',title:'General Manager'},{name:'',title:''}];
// The same three on an order printed in Arabic, and what else a new order starts with in each language.
const SF_PO_SIGNERS_AR=[{name:'محمد البلشي',title:'المدير المالي'},{name:'محمود عواد',title:'مدير الاختبارات والتشغيل'},{name:'نايف الحسون',title:'المدير العام'},{name:'',title:''}];
const SF_PO_LANGS=['en','ar'],sfPoLang=po=>po?.lang==='ar'?'ar':'en';
const SF_PO_STARTS={en:{signers:SF_PO_SIGNERS,referenceDoc:'Attached Quotation'},ar:{signers:SF_PO_SIGNERS_AR,referenceDoc:'عرض السعر المرفق'}};
// Changing an order's language: the signatories and the reference line still as the form put them follow the new
// language; anything typed by hand stays as typed.
function sfPoSwitchLanguage(po,lang){
  const from=SF_PO_STARTS[sfPoLang(po)],to=SF_PO_STARTS[lang==='ar'?'ar':'en'],same=(a,b)=>String(a||'').trim()===String(b||'').trim();
  po.signers=SF_PO_ROLES.map((_,i)=>{const cur={name:'',title:'',...(po.signers?.[i]||{})},was=from.signers[i]||{};return same(cur.name,was.name)&&same(cur.title,was.title)?{name:'',title:'',...(to.signers[i]||{})}:cur});
  if(Array.isArray(po.referenceDocs)&&po.referenceDocs.length===1&&same(po.referenceDocs[0],from.referenceDoc))po.referenceDocs=[to.referenceDoc];
  po.lang=lang==='ar'?'ar':'en';return po;
}
function sfPoBlank(list,today,email,contact){
  const last=sfPoNewest(list)[0],lang=sfPoLang(last),start=SF_PO_STARTS[lang],signers=SF_PO_ROLES.map((_,i)=>({name:'',title:'',...(start.signers[i]||{})}));
  return {id:'po_'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),number:sfPoNextNumber(list,String(today).slice(0,4)),date:today,status:'draft',lang,
    supplier:{name:'',vat:'',attention:'',phone:'',email:'',address:''},quoteRef:'',from:'Sky Field Company Limited',project:'',subject:'',
    contact:last?.contact||contact||'',ourPhone:last?.ourPhone||SF_PO_PHONE,ourEmail:last?.ourEmail||email||'',
    currency:'SAR',vatPct:15,items:[{code:'',desc:'',unit:'',qty:'',price:''}],paymentTerms:[],referenceDocs:[start.referenceDoc],notes:[],warranty:[],
    terms:Array.isArray(last?.terms)?sfPoCopy(last.terms):[],signers,createdAt:'',updatedAt:''};
}
// The record as it is saved: trimmed text, numbers as numbers, empty item rows and empty points dropped.
function sfPoClean(po){
  const text=v=>String(v??'').trim(),s=po?.supplier||{},lines=v=>(Array.isArray(v)?v:sfPoLines(v)).map(text).filter(Boolean);
  const items=(po?.items||[]).map(it=>({code:text(it?.code),desc:text(it?.desc),unit:text(it?.unit),qty:sfPoNum(it?.qty),price:sfPoNum(it?.price)})).filter(it=>it.code||it.desc||it.qty||it.price);
  return {id:text(po?.id),number:text(po?.number),date:text(po?.date),status:SF_PO_STATUSES.includes(po?.status)?po.status:'draft',lang:sfPoLang(po),
    supplier:{name:text(s.name),vat:text(s.vat),attention:text(s.attention),phone:text(s.phone),email:text(s.email),address:text(s.address)},quoteRef:text(po?.quoteRef),
    from:text(po?.from)||'Sky Field Company Limited',project:text(po?.project),subject:text(po?.subject),contact:text(po?.contact),ourPhone:text(po?.ourPhone),ourEmail:text(po?.ourEmail),
    currency:SF_PO_CURRENCIES.includes(po?.currency)?po.currency:'SAR',vatPct:Math.max(0,sfPoNum(po?.vatPct)),items,
    paymentTerms:lines(po?.paymentTerms),referenceDocs:lines(po?.referenceDocs),notes:lines(po?.notes),warranty:lines(po?.warranty),terms:lines(po?.terms),
    signers:SF_PO_ROLES.map((_,i)=>({name:text(po?.signers?.[i]?.name),title:text(po?.signers?.[i]?.title)})),
    createdAt:text(po?.createdAt),createdBy:text(po?.createdBy),updatedAt:text(po?.updatedAt)};
}
// What stops a save: [field to point at, message]. Nothing is saved without a number, a supplier and one priced item.
function sfPoProblems(po,list){
  const out=[];
  if(!po.number)out.push(['number',sfPoT('Enter the purchase order reference.','أدخل رقم أمر الشراء.')]);
  else if((list||[]).some(r=>r.id!==po.id&&String(r.number||'').trim().toLowerCase()===po.number.toLowerCase()))
    out.push(['number',sfPoT('Another purchase order already has this reference.','يوجد أمر شراء آخر بالرقم نفسه.')]);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(po.date))out.push(['date',sfPoT('Choose the order date.','اختر تاريخ الأمر.')]);
  if(!po.supplier.name)out.push(['supplier.name',sfPoT('Enter the supplier name.','أدخل اسم المورد.')]);
  if(!po.items.length)out.push(['items',sfPoT('Add at least one item.','أضف صنفًا واحدًا على الأقل.')]);
  else if(po.items.some(it=>!it.desc))out.push(['items',sfPoT('Every item needs a description.','لكل صنف وصف.')]);
  else if(po.items.some(it=>!(it.qty>0)))out.push(['items',sfPoT('Every item needs a quantity above zero.','لكل صنف كمية أكبر من صفر.')]);
  return out;
}
// Suppliers already used, newest first: choosing one fills its contact details.
function sfPoSuppliers(list){
  const seen=new Map();
  for(const r of sfPoNewest(list)){const name=String(r?.supplier?.name||'').trim(),key=name.toLowerCase();if(name&&!seen.has(key))seen.set(key,{...r.supplier,name})}
  return [...seen.values()];
}
function sfPoMatches(po,q){
  q=String(q||'').trim().toLowerCase();if(!q)return true;
  return [po.number,po.supplier?.name,po.project,po.subject,po.quoteRef].some(v=>String(v||'').toLowerCase().includes(q));
}

// ── The document (the same HTML on the page and on paper) ──
// Laid out like the purchase orders the company receives from its clients (22 Dec 2026): letterhead, a rounded box
// with our details on the left and the supplier's on the right, numbered sections, the total in words, and a closing
// box with our signatures beside the supplier's acknowledgement, in the company's own colours (navy and orange, as on
// the quotation). On paper the letterhead and the address band repeat on every page.
const SF_PO_DOC_CSS=`.po-doc{font-family:Arial,'Helvetica Neue',Helvetica,sans-serif;color:#000;background:#fff;line-height:1.4;display:flex;flex-direction:column;position:relative;text-align:start}
.po-doc *{box-sizing:border-box}.po-frame{width:100%;border-collapse:collapse;table-layout:fixed}.po-frame>*>tr>td{padding:0;border:0;vertical-align:top}
.po-head{display:flex;align-items:center;justify-content:space-between;gap:1.5em;padding-bottom:.7em;margin-bottom:.9em;border-bottom:.28em solid #E8610A}.po-head img{height:5em;display:block}
.po-co{margin-inline-start:auto;text-align:right;font-size:.8em;line-height:1.5}.po-co b{display:block;font-size:1.6em;line-height:1.35;font-family:Tahoma,'Tajawal',Arial,sans-serif;direction:rtl;color:#1F3864}.po-co strong{display:block;font-size:1.1em;letter-spacing:.04em;color:#E8610A}
.po-title{margin:.1em 0 .5em;text-align:center;font-size:1.9em;font-weight:700;letter-spacing:.05em;color:#1F3864;text-decoration:underline;text-decoration-color:#E8610A;text-decoration-thickness:.08em;text-underline-offset:.18em}
.po-info{display:grid;grid-template-columns:8.4em minmax(0,1fr) 4.4em minmax(0,1.05fr);border:1px solid #1F3864;border-radius:.7em;overflow:hidden}
.po-info>div{padding:.42em .55em;border-top:1px solid #1F3864;min-width:0;overflow-wrap:anywhere}.po-info>div:nth-child(-n+4){border-top:0}
.po-info .k{border-inline-end:1px solid #1F3864;background:#EEF1F7;color:#1F3864;font-weight:700;font-size:.9em;display:flex;align-items:center}.po-info .k2{border-inline-start:1px solid #1F3864}.po-info .w{grid-column:2/-1}
.po-addr{display:block;font-size:.86em;margin-top:.1em;white-space:pre-line}.po-mail{color:#1F3864}.po-ref{font-weight:700}
.po-sec{margin-top:.95em}.po-sec h2{margin:0 0 .3em;font-size:.86em;font-weight:700;color:#1F3864;text-decoration:underline;text-decoration-color:#E8610A;text-underline-offset:.2em;break-after:avoid}
.po-sec p{margin:0 0 .15em;padding-inline-start:.7em;break-inside:avoid}.po-sec ol{margin:0;padding-inline-start:2.5em}.po-sec li{padding-block:.08em;padding-inline-start:.2em;break-inside:avoid}
.po-box{border:1px solid #1F3864;border-radius:.6em;overflow:hidden}.po-items{width:100%;border-collapse:collapse;table-layout:fixed;font-size:.88em}
.po-items th,.po-items td{padding:.3em .5em;border:1px solid #1F3864;vertical-align:middle;overflow-wrap:anywhere}.po-items tr>:first-child{border-inline-start:0}.po-items tr>:last-child{border-inline-end:0}
.po-items thead th{border-top:0;border-color:#1F3864 #5B6F99;background:#1F3864;color:#fff;font-weight:700;font-size:.9em;letter-spacing:.02em;text-align:center}.po-items tbody:last-child tr:last-child>*{border-bottom:0}
.po-items td.c{text-align:center}.po-items td.n{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}.po-items td.d{white-space:pre-line}.po-items tbody tr{break-inside:avoid}
.po-sum th{text-align:center;font-weight:700;color:#1F3864}.po-sum tr:last-child>*{background:#EEF1F7;font-weight:700}.po-words{margin:.7em 0 0;margin-inline-start:.7em;font-size:.86em;font-weight:700;color:#1F3864;break-inside:avoid}
.po-close{margin-top:1.2em;break-inside:avoid}.po-close>p{margin:0 0 .6em}
.po-sign{display:grid;grid-template-columns:1.45fr 1fr;border:1px solid #1F3864;border-radius:.7em;overflow:hidden;font-size:.86em}
.po-sign>div{padding:.6em .7em .7em;min-width:0}.po-sign>div+div{border-inline-start:1px solid #1F3864}
.po-sign h3{margin:0 0 .5em;font-size:1em;font-weight:700;color:#1F3864;text-align:center;line-height:1.5}.po-sign h3 span{display:block;font-weight:400;color:#000;text-decoration:underline}
.po-signs{display:flex;gap:.7em}.po-signs>div{flex:1;min-width:0;display:flex;flex-direction:column;text-align:center;overflow-wrap:anywhere}
.po-signs b{border-top:1px solid #000;padding-top:.3em;font-weight:700}.po-gap{display:block;height:3.4em}
.po-foot{margin-top:auto;padding-top:1.5em;background:#fff}.po-foot-space{height:0}
.po-foot-in{display:grid;grid-template-columns:1fr 1.25fr .8fr;gap:1.5em;align-items:center;background:#1F3864;color:#fff;border-top:.3em solid #E8610A;padding:.55em 1.2em;font-size:.78em;line-height:1.45}.po-foot-in>div:last-child{text-align:right}
.po-foot [lang=ar]{font-family:Tahoma,'Tajawal',Arial,sans-serif;direction:rtl;text-align:right}
.po-stamp{position:absolute;top:34%;left:50%;transform:translate(-50%,-50%) rotate(-16deg);border:.2em solid #C00000;color:#C00000;font-weight:700;font-size:2.6em;letter-spacing:.12em;padding:.15em .6em;opacity:.55;pointer-events:none}
.po-doc[dir=rtl]{font-family:Tahoma,'Tajawal',Arial,sans-serif}.po-doc[dir=rtl] :is(.po-title,.po-items thead th,.po-stamp){letter-spacing:0}
.po-doc[dir=rtl] .po-info{grid-template-columns:9.4em minmax(0,1fr) 9.4em minmax(0,1.05fr)}.po-doc[dir=rtl] :is(.po-co,.po-foot-in>div:last-child){text-align:left}`;
// Every fixed word on the paper, in the order's language. What the user typed is never translated.
const SF_PO_DOC_TEXT={
 en:{title:'PURCHASE ORDER',cancelled:'CANCELLED',company:'Sky Field Company Limited',date:'DATE:',to:'TO:',ref:'REF:',vat:'VAT#:',contact:'CONTACT:',attn:'ATTN:',tel:'TEL:',email:'EMAIL:',references:'REFERENCES:',project:'PROJECT:',subject:'SUBJECT:',
  scope:'SCOPE OF WORK',code:'ITEM CODE',desc:'DESCRIPTION',unit:'UOM',qty:'QTY',price:'UNIT PRICE',total:'TOTAL PRICE',beforeVat:'TOTAL PRICE (EXCLUDING VAT)',addVat:pct=>`ADD VAT @ ${pct}%`,withVat:'TOTAL PO PRICE (INCLUDING VAT)',
  words:(w,vat)=>`TOTAL PO VALUE SHALL BE ( ${w.toUpperCase()} )${vat?' EXCLUDING VAT':''}`,payment:'PAYMENT TERMS',delivery:'DELIVERY',warranty:'WARRANTY',documents:'REFERENCE DOCUMENTS',terms:'TERMS AND CONDITIONS',none:'Not Applicable',
  closing:'Kindly acknowledge and return a copy of this purchase order, duly signed and stamped, in confirmation of your acceptance of its terms.',behalf:'FOR AND ON BEHALF OF',ack:'ACKNOWLEDGEMENT TO PO',sign:'Signature, date and stamp',roles:SF_PO_ROLES},
 ar:{title:'أمر شراء',cancelled:'ملغي',company:'شركة سماء الميدان المحدودة',date:'التاريخ:',to:'إلى:',ref:'الرقم المرجعي:',vat:'الرقم الضريبي:',contact:'مسؤول التواصل:',attn:'عناية:',tel:'الهاتف:',email:'البريد الإلكتروني:',references:'المراجع:',project:'المشروع:',subject:'الموضوع:',
  scope:'نطاق العمل',code:'رمز الصنف',desc:'الوصف',unit:'الوحدة',qty:'الكمية',price:'سعر الوحدة',total:'السعر الإجمالي',beforeVat:'الإجمالي قبل ضريبة القيمة المضافة',addVat:pct=>`ضريبة القيمة المضافة ${pct}%`,withVat:'إجمالي أمر الشراء شاملًا ضريبة القيمة المضافة',
  words:(w,vat)=>`إجمالي قيمة أمر الشراء ( ${w} )${vat?' غير شامل ضريبة القيمة المضافة':''}`,payment:'شروط الدفع',delivery:'التسليم',warranty:'الضمان',documents:'المستندات المرجعية',terms:'الشروط والأحكام',none:'لا ينطبق',
  closing:'نأمل منكم الإقرار باستلام أمر الشراء هذا وإعادة نسخة منه موقّعة ومختومة، تأكيدًا لقبولكم شروطه.',behalf:'عن وبالنيابة عن',ack:'إقرار باستلام أمر الشراء',sign:'التوقيع والتاريخ والختم',roles:['إعداد','مراجعة','اعتماد','اعتماد']}};
function sfPoDocHtml(po,logo){
  const lang=sfPoLang(po),ar=lang==='ar',L=SF_PO_DOC_TEXT[lang];
  // On an Arabic sheet every typed value keeps its own reading direction (a reference, a telephone, an English name).
  const e=sfPoEsc,typed=v=>ar?`<bdi>${e(v)}</bdi>`:e(v),own=ar?' dir="auto"':'';
  const t=sfPoTotals(po),s=po.supplier||{},has=v=>!!String(v??'').trim(),cell=v=>has(v)?typed(String(v).trim()):'&nbsp;',mail=v=>has(v)?`<span class="po-mail">${typed(String(v).trim())}</span>`:'&nbsp;';
  const lines=v=>(Array.isArray(v)?v:[]).map(x=>String(x||'').trim()).filter(Boolean);
  const currency=SF_PO_CURRENCIES.includes(po.currency)?po.currency:'SAR',cur=e(currency),pct=sfPoQty(t.vatPct),money=n=>ar?`<bdi dir="ltr">${sfPoMoney(n)} ${cur}</bdi>`:`${sfPoMoney(n)} ${cur}`;
  const ours=String(po.from||'').trim(),from=cell(!ours||ours===SF_PO_DOC_TEXT.en.company?L.company:ours),date=ar?sfPoDateAr(po.date):sfPoDate(po.date);
  // The item code column is printed only when an item has a code.
  const items=(po.items||[]).filter(it=>has(it?.desc)||has(it?.code)||sfPoNum(it?.qty)||sfPoNum(it?.price)),coded=items.some(it=>has(it.code)),code=v=>coded?`<td class="c">${cell(v)}</td>`:'';
  const rows=items.map((it,i)=>`<tr><td class="c">${i+1}</td>${code(it.code)}<td class="d"${own}>${has(it.desc)?e(String(it.desc).trim()):'&nbsp;'}</td><td class="c">${cell(it.unit)}</td><td class="c">${sfPoNum(it.qty)?sfPoQty(it.qty):'&nbsp;'}</td><td class="n">${sfPoNum(it.price)?sfPoMoney(it.price):'&nbsp;'}</td><td class="n">${money(sfPoLineTotal(it))}</td></tr>`).join('')
    ||'<tr><td class="c">1</td><td class="d">&nbsp;</td><td class="c">&nbsp;</td><td class="c">&nbsp;</td><td class="n">&nbsp;</td><td class="n">&nbsp;</td></tr>';
  const sum=(label,amount)=>`<tr><th colspan="${coded?6:5}">${label}</th><td class="n">${money(amount)}</td></tr>`;
  const words=t.subtotal>0?`<p class="po-words">${e(L.words(ar?sfPoAmountWordsAr(t.subtotal,currency):sfPoAmountWords(t.subtotal,currency),t.vatPct))}</p>`:'';
  // Sections after the scope are numbered as they are printed. An empty one that always prints says "Not Applicable".
  let no=1;
  const sec=(title,list,always,numbered)=>{const l=lines(list);if(!l.length&&!always)return '';
    const body=!l.length?`<p>${L.none}</p>`:numbered?`<ol>${l.map(x=>`<li>${typed(x)}</li>`).join('')}</ol>`:l.map(x=>`<p${own}>${e(x)}</p>`).join('');
    return `<div class="po-sec"><h2>${++no}- ${title}</h2>${body}</div>`};
  // Our side of the closing box: the signatures that were filled in; all four, blank, when none was.
  const all=L.roles.map((role,i)=>({role,name:String(po.signers?.[i]?.name||'').trim(),title:String(po.signers?.[i]?.title||'').trim()})),filled=all.filter(x=>x.name||x.title);
  const signer=x=>`<div><span>${x.role}</span><span class="po-gap"></span><b>${x.name?typed(`(${x.name})`):'&nbsp;'}</b><span>${cell(x.title)}</span></div>`;
  return `<div class="po-doc" dir="${ar?'rtl':'ltr'}" lang="${lang}">${po.status==='cancelled'?`<div class="po-stamp">${L.cancelled}</div>`:''}
<table class="po-frame"><thead><tr><td><div class="po-head">${logo?`<img src="${e(logo)}" alt="Sky Field Company Limited">`:''}
<div class="po-co"><b lang="ar">شركة سماء الميدان المحدودة</b><strong>Sky Field Company Limited</strong><div>C.R. 1116010788</div><div>VAT No. 310049492300003</div></div></div></td></tr></thead>
<tbody><tr><td><h1 class="po-title">${L.title}</h1>
<div class="po-info"><div class="k">${L.date}</div><div>${cell(date)}</div><div class="k k2">${L.to}</div><div><strong>${cell(s.name)}</strong>${has(s.address)?`<span class="po-addr"${own}>${e(String(s.address).trim())}</span>`:''}</div>
<div class="k">${L.ref}</div><div class="po-ref">${cell(po.number)}</div><div class="k k2">${L.vat}</div><div>${cell(s.vat)}</div>
<div class="k">${L.contact}</div><div>${cell(po.contact)}</div><div class="k k2">${L.attn}</div><div>${cell(s.attention)}</div>
<div class="k">${L.tel}</div><div>${cell(po.ourPhone??SF_PO_PHONE)}</div><div class="k k2">${L.tel}</div><div>${cell(s.phone)}</div>
<div class="k">${L.email}</div><div>${mail(po.ourEmail)}</div><div class="k k2">${L.email}</div><div>${mail(s.email)}</div>
<div class="k">${L.references}</div><div class="w">${cell(po.quoteRef)}</div>
<div class="k">${L.project}</div><div class="w">${cell(po.project)}</div>
<div class="k">${L.subject}</div><div class="w">${cell(po.subject)}</div></div>
<div class="po-sec"><h2>1- ${L.scope}</h2><div class="po-box"><table class="po-items"><colgroup><col style="width:5%">${coded?'<col style="width:14%">':''}<col><col style="width:9%"><col style="width:9%"><col style="width:14%"><col style="width:19%"></colgroup>
<thead><tr><th>#</th>${coded?`<th>${L.code}</th>`:''}<th>${L.desc}</th><th>${L.unit}</th><th>${L.qty}</th><th>${L.price}</th><th>${L.total}</th></tr></thead>
<tbody>${rows}</tbody>
<tbody class="po-sum">${t.vatPct?sum(L.beforeVat,t.subtotal)+sum(L.addVat(pct),t.vat)+sum(L.withVat,t.total):sum(L.total,t.subtotal)}</tbody></table></div>${words}</div>
${sec(L.payment,po.paymentTerms,true)}${sec(L.delivery,po.notes,true)}${sec(L.warranty,po.warranty,true)}${sec(L.documents,po.referenceDocs,false)}${sec(L.terms,po.terms,false,true)}
<div class="po-close"><p>${L.closing}</p>
<div class="po-sign"><div><h3>${L.behalf}<span>${from}</span></h3><div class="po-signs">${(filled.length?filled:all).map(signer).join('')}</div></div>
<div><h3>${L.ack}<span>${cell(s.name)}</span></h3><div class="po-signs"><div><span>&nbsp;</span><span class="po-gap"></span><b>${cell(s.attention)}</b><span>${L.sign}</span></div></div></div></div></div>
</td></tr></tbody><tfoot><tr><td><div class="po-foot-space"></div></td></tr></tfoot></table>
<div class="po-foot"><div class="po-foot-in"><div lang="ar">مبنى 7277، طريق خالد بن عبدالعزيز<br>حي الفاخرية، بريدة 52347<br>المملكة العربية السعودية</div>
<div dir="ltr">Building 7277, King Khalid Rd, Al Fakhriyah Dist.<br>Buraidah 52347, Kingdom of Saudi Arabia</div>
<div dir="ltr">T/ +966 56 959 0822<br>F/ +966 16 383 6005</div></div></div></div>`;
}
function sfPoFileTitle(po){
  const part=(v,f)=>String(v||'').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()||f;
  return `${part(po.supplier?.name,'Supplier')} - ${part(po.number,'Purchase Order')}`;
}
// The printed page: A4, the document alone; printing starts when the logo has loaded. The letterhead is the table's
// header and so repeats on every sheet; the address line is fixed to the foot of every sheet, and the table's footer
// keeps that room free.
function sfPoPrintPage(po,logo){
  return `<!DOCTYPE html><html lang="${sfPoLang(po)}" dir="${sfPoLang(po)==='ar'?'rtl':'ltr'}"><head><meta charset="utf-8"><title>${sfPoEsc(sfPoFileTitle(po))}</title>
<style>@page{size:A4;margin:11mm 13mm 9mm}html,body{margin:0;background:#fff}${SF_PO_DOC_CSS}
.po-doc{font-size:12.5px}@media screen{body{max-width:184mm;margin:0 auto;padding:12mm 0}.po-doc{min-height:272mm}}
@media print{.po-doc{display:block}.po-foot{position:fixed;left:0;right:0;bottom:0;padding-top:0}.po-foot-space{height:17mm}}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${sfPoDocHtml(po,logo)}
<script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`;
}
function sfPoPrint(po){
  const w=window.open('','_blank');if(!w){sfNotice(sfPoT('Allow pop-ups to print.','اسمح بالنوافذ المنبثقة للطباعة.'));return}
  w.document.write(sfPoPrintPage(po,new URL('skyfield-logo.webp',location.href).href));w.document.close();
}

// ── Page: styles ──
function sfPoStyles(){
  if(document.getElementById('sf-po-style'))return;
  const s=document.createElement('style');s.id='sf-po-style';
  s.textContent=`#sf-po-panel{width:100%;min-width:0;display:flex;flex-direction:column;gap:16px}
.po-card{background:#fff;border:1px solid var(--sf-line);border-radius:14px;overflow:hidden;box-shadow:0 1px 3px rgba(31,56,100,.04)}
.po-card-hdr{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;border-bottom:1px solid var(--sf-line)}
.po-card-hdr h3{margin:0;font-size:15px;font-weight:700;color:var(--sf-navy)}.po-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.po-tools input{font-family:inherit;font-size:13px;padding:8px 11px;border-radius:9px;border:1px solid var(--sf-line);min-width:250px;color:var(--sf-text)}
.po-btn{font-family:inherit;font-size:13px;font-weight:600;padding:8px 14px;border-radius:9px;border:1px solid var(--sf-line);background:#fff;color:var(--sf-navy);cursor:pointer;white-space:nowrap;transition:background-color .15s ease-out,border-color .15s ease-out}
.po-btn:active{transform:scale(.97)}@media(hover:hover) and (pointer:fine){.po-btn:hover{border-color:var(--sf-navy);background:#F5F7FB}}
.po-btn.primary{background:var(--sf-orange);border-color:var(--sf-orange);color:#fff}@media(hover:hover) and (pointer:fine){.po-btn.primary:hover{background:#d15608;border-color:#d15608}}
.po-btn.quiet{border-color:transparent;padding-inline:8px}.po-btn.no{color:var(--sf-alert-text)}
.po-btn:focus-visible,.po-form :is(input,select,textarea):focus-visible,.po-tools input:focus-visible{outline:2px solid var(--sf-navy);outline-offset:1px}
.po-table-wrap{overflow-x:auto}.po-table{width:100%;border-collapse:collapse;font-size:13px}
.po-table th{background:#F4F6FA;color:var(--sf-muted);font-weight:700;font-size:12px;text-align:start;padding:10px 12px;white-space:nowrap;border-bottom:1px solid var(--sf-line)}
.po-table td{padding:10px 12px;border-bottom:1px solid var(--sf-line);color:var(--sf-text)}.po-table tr:last-child td{border-bottom:0}
.po-table .po-no{font-weight:700;color:var(--sf-navy);white-space:nowrap}.po-num{font-variant-numeric:tabular-nums;white-space:nowrap}.po-acts{display:flex;gap:2px;justify-content:flex-end;flex-wrap:wrap}
.po-chip{display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap}
.po-chip.draft{background:#EEF0F4;color:var(--sf-muted)}.po-chip.issued{background:#E8F5EC;color:var(--sf-ok-text)}.po-chip.cancelled{background:#FDECEC;color:var(--sf-alert-text)}
.po-empty{padding:34px 16px;color:var(--sf-muted);font-size:14px;text-align:center;line-height:1.8}.po-empty b{display:block;color:var(--sf-navy);font-size:15px}
.po-bar-top{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.po-bar-top h3{margin:0;font-size:17px;color:var(--sf-navy);display:flex;align-items:center;gap:10px;flex-wrap:wrap}.po-bar-top .po-end{margin-inline-start:auto;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.po-note{font-size:12px;font-weight:600;color:var(--sf-ok-text)}.po-error{margin:0;padding:10px 12px;border-radius:10px;background:#FDECEC;border:1px solid #f0c9c7;color:var(--sf-alert-text);font-size:13px}
.po-edit{display:grid;grid-template-columns:minmax(380px,500px) minmax(0,1fr);gap:16px;align-items:start}
.po-form{display:flex;flex-direction:column;gap:12px;min-width:0}
.po-sect{background:#fff;border:1px solid var(--sf-line);border-radius:12px;padding:14px 14px 16px}.po-sect h4{margin:0 0 10px;font-size:13px;font-weight:700;color:var(--sf-navy)}
.po-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px}.po-grid .wide{grid-column:1/-1}
.po-form label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:var(--sf-muted);min-width:0}
.po-form :is(input,select,textarea){font-family:inherit;font-size:14px;padding:8px 10px;border-radius:9px;border:1px solid var(--sf-line);color:var(--sf-text);background:#fff;width:100%;min-width:0}
.po-form textarea{min-height:66px;resize:vertical;line-height:1.5}.po-form .po-bad{border-color:var(--sf-alert)}
.po-form-end{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.po-form-end .po-last{margin-inline-start:auto;display:flex;gap:8px}
.po-hint{margin:6px 0 0;font-size:12px;color:var(--sf-muted);line-height:1.6}
.po-item{display:grid;grid-template-columns:22px minmax(0,1fr) 30px;gap:8px;padding:10px 0;border-top:1px solid var(--sf-line)}.po-item:first-of-type{border-top:0;padding-top:0}
.po-item>b{font-size:13px;color:var(--sf-muted);padding-top:9px;text-align:center}.po-item-main{display:flex;flex-direction:column;gap:8px;min-width:0}
.po-item-nums{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,.8fr) minmax(0,1fr) minmax(0,1.2fr);gap:8px;align-items:end}
.po-line{grid-column:1/-1;font-size:14px;font-weight:700;color:var(--sf-navy);padding:0;text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
.po-x{font-family:inherit;font-size:18px;line-height:1;border:0;background:none;color:var(--sf-muted);cursor:pointer;border-radius:8px;height:36px;align-self:start}
@media(hover:hover) and (pointer:fine){.po-x:hover{background:#FDECEC;color:var(--sf-alert-text)}}
.po-totals{margin:12px 0 0;display:grid;grid-template-columns:1fr auto;gap:4px 16px;font-size:13px;color:var(--sf-muted)}.po-totals dd{margin:0;text-align:end;font-variant-numeric:tabular-nums;color:var(--sf-text)}
.po-totals .po-grand{font-size:15px;font-weight:800;color:var(--sf-navy)}
.po-signers{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr);gap:8px 10px;align-items:center}.po-signers>span{font-size:12px;font-weight:700;color:var(--sf-navy);white-space:nowrap}
.po-preview{position:sticky;top:calc(var(--po-top,0px) + 12px);min-width:0}.po-preview>p{margin:0 0 8px;font-size:12px;font-weight:600;color:var(--sf-muted)}
.po-paper{background:#fff;border:1px solid var(--sf-line);border-radius:4px;box-shadow:0 12px 34px rgba(31,56,100,.12);container-type:inline-size;max-height:calc(100vh - var(--po-top,0px) - 62px);overflow:auto}
.po-paper .po-doc{font-size:clamp(7.5px,1.62cqw,12.5px);padding:5.2cqw 5.6cqw 4.2cqw;min-height:141cqw}
@media(max-width:1180px){.po-edit{grid-template-columns:1fr}.po-preview{position:static}.po-paper{max-height:none}}
@media(max-width:620px){.po-tools{width:100%}.po-tools input{min-width:0;flex:1}.po-grid{grid-template-columns:1fr}.po-item-nums{grid-template-columns:repeat(2,minmax(0,1fr))}.po-signers{grid-template-columns:1fr 1fr}.po-signers>span{grid-column:1/-1}
 .po-table thead{display:none}.po-table tr{display:block;border-bottom:1px solid var(--sf-line);padding:8px 0}.po-table td{display:flex;justify-content:space-between;gap:10px;border:0;padding:5px 14px}
 .po-table td::before{content:attr(data-label);color:var(--sf-muted);font-weight:600;font-size:12px}.po-acts{justify-content:flex-start}}
@media(prefers-reduced-motion:reduce){.po-btn{transition:none}.po-btn:active{transform:none}}
${SF_PO_DOC_CSS}`;
  document.head.appendChild(s);
}

// ── Page: list ──
const sfPoStatusText=s=>({draft:sfPoT('Draft','مسودة'),issued:sfPoT('Issued','صادر'),cancelled:sfPoT('Cancelled','ملغي')})[s]||sfPoT('Draft','مسودة');
const sfPoChip=s=>`<span class="po-chip ${SF_PO_STATUSES.includes(s)?s:'draft'}">${sfPoEsc(sfPoStatusText(s))}</span>`;
function sfPoListHtml(){
  const e=sfPoEsc,all=sfPoNewest(sfPoRead()).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(b.number||'').localeCompare(String(a.number||''))),rows=all.filter(r=>sfPoMatches(r,sfPo.search));
  const head=[sfPoT('Reference','رقم الأمر'),sfPoT('Date','التاريخ'),sfPoT('Supplier','المورد'),sfPoT('Project','المشروع'),sfPoT('Total','الإجمالي'),sfPoT('Status','الحالة')];
  const body=rows.map(r=>{const t=sfPoTotals(r);return `<tr><td class="po-no" data-label="${e(head[0])}"><bdi dir="ltr">${e(r.number)}</bdi></td><td class="po-num" data-label="${e(head[1])}"><bdi dir="ltr">${e(sfPoDate(r.date))}</bdi></td>
<td data-label="${e(head[2])}"><bdi>${e(r.supplier?.name)}</bdi></td><td data-label="${e(head[3])}"><bdi>${e(r.project)}</bdi></td>
<td class="po-num" data-label="${e(head[4])}"><bdi dir="ltr">${sfPoMoney(t.total)} ${e(r.currency||'SAR')}</bdi></td><td data-label="${e(head[5])}">${sfPoChip(r.status)}</td>
<td><div class="po-acts"><button type="button" class="po-btn quiet" data-po-open="${e(r.id)}">${e(sfPoT('Open','فتح'))}</button><button type="button" class="po-btn quiet" data-po-print="${e(r.id)}">${e(sfPoT('Print','طباعة'))}</button>
<button type="button" class="po-btn quiet" data-po-copy="${e(r.id)}">${e(sfPoT('Copy','نسخ'))}</button>${r.status==='draft'?`<button type="button" class="po-btn quiet no" data-po-delete="${e(r.id)}">${e(sfPoT('Delete','حذف'))}</button>`:''}</div></td></tr>`}).join('');
  const empty=all.length?`<p class="po-empty">${e(sfPoT('No purchase order matches the search.','لا يوجد أمر شراء يطابق البحث.'))}</p>`
    :`<p class="po-empty"><b>${e(sfPoT('No purchase orders yet','لا توجد أوامر شراء بعد'))}</b>${e(sfPoT('Write the first one on the company form, then print it for signature.','اكتب أول أمر على نموذج الشركة ثم اطبعه للتوقيع.'))}</p>`;
  return `<section class="po-card"><div class="po-card-hdr"><h3>${e(sfPoT('Saved purchase orders','أوامر الشراء المحفوظة'))}</h3><div class="po-tools">
<input id="sf-po-search" type="search" value="${e(sfPo.search)}" placeholder="${e(sfPoT('Search by reference, supplier or project','ابحث برقم الأمر أو المورد أو المشروع'))}" aria-label="${e(sfPoT('Search purchase orders','البحث في أوامر الشراء'))}">
<button type="button" class="po-btn primary" data-po-new>${e(sfPoT('New purchase order','أمر شراء جديد'))}</button></div></div>
${rows.length?`<div class="po-table-wrap"><table class="po-table"><thead><tr>${head.map(h=>`<th>${e(h)}</th>`).join('')}<th></th></tr></thead><tbody>${body}</tbody></table></div>`:empty}</section>`;
}

// ── Page: editor ──
function sfPoFormDraft(){return sfPoClean(sfPo.draft)}
function sfPoDirty(){return sfPo.view==='edit'&&!!sfPo.draft&&JSON.stringify(sfPoFormDraft())!==sfPo.clean}
function sfPoItemsHtml(){
  const e=sfPoEsc,d=sfPo.draft,cur=e(d.currency);
  return d.items.map((it,i)=>`<div class="po-item"><b>${i+1}</b><div class="po-item-main">
<label>${e(sfPoT('Description','الوصف'))}<textarea data-po-i="${i}" data-po-k="desc" rows="2" dir="auto">${e(it.desc)}</textarea></label>
<div class="po-item-nums"><label>${e(sfPoT('Item code','رمز الصنف'))}<input data-po-i="${i}" data-po-k="code" value="${e(it.code)}" dir="ltr" maxlength="40"></label>
<label>${e(sfPoT('Unit','الوحدة'))}<input data-po-i="${i}" data-po-k="unit" value="${e(it.unit)}" dir="auto" maxlength="20"></label>
<label>${e(sfPoT('Quantity','الكمية'))}<input data-po-i="${i}" data-po-k="qty" type="number" min="0" step="any" inputmode="decimal" dir="ltr" value="${e(it.qty)}"></label>
<label>${e(sfPoT('Unit price','سعر الوحدة'))}<input data-po-i="${i}" data-po-k="price" type="number" min="0" step="any" inputmode="decimal" dir="ltr" value="${e(it.price)}"></label>
<div class="po-line"><bdi dir="ltr"><span data-po-line="${i}">${sfPoMoney(sfPoLineTotal(it))}</span> ${cur}</bdi></div></div></div>
<button type="button" class="po-x" data-po-remove="${i}" aria-label="${e(sfPoT('Remove item','حذف الصنف'))} ${i+1}" title="${e(sfPoT('Remove item','حذف الصنف'))}"${d.items.length>1?'':' hidden'}>×</button></div>`).join('');
}
function sfPoTotalsHtml(){
  const e=sfPoEsc,d=sfPo.draft,t=sfPoTotals(d),cur=e(d.currency),row=(label,v,cls='')=>`<dt class="${cls}">${e(label)}</dt><dd class="${cls}"><bdi dir="ltr">${sfPoMoney(v)} ${cur}</bdi></dd>`;
  return t.vatPct?row(sfPoT('Total before tax','الإجمالي قبل الضريبة'),t.subtotal)+row(sfPoT('Value added tax','ضريبة القيمة المضافة'),t.vat)+row(sfPoT('Total with tax','الإجمالي شامل الضريبة'),t.total,'po-grand')
    :row(sfPoT('Total','الإجمالي'),t.subtotal,'po-grand');
}
function sfPoEditHtml(){
  const e=sfPoEsc,d=sfPo.draft,s=d.supplier,opt=(v,label,cur)=>`<option value="${e(v)}"${String(cur)===String(v)?' selected':''}>${e(label)}</option>`;
  const field=(label,path,value,attrs='',cls='')=>`<label class="${cls}">${e(label)}<input data-po-f="${path}" value="${e(value)}" ${attrs}></label>`;
  const area=(label,key,lines,hint)=>`<section class="po-sect"><h4>${e(label)}</h4><textarea data-po-l="${key}" rows="3" dir="auto" aria-label="${e(label)}">${e((lines||[]).join('\n'))}</textarea><p class="po-hint">${e(hint)}</p></section>`;
  const roles=[sfPoT('Prepared by','إعداد'),sfPoT('Reviewed by','مراجعة'),sfPoT('Approved by','اعتماد'),sfPoT('Approved by','اعتماد')];
  const saved=sfPoRead().some(r=>r.id===d.id),vatKnown=[0,15].includes(sfPoNum(d.vatPct));
  return `<div class="po-bar-top"><button type="button" class="po-btn" data-po-back>${e(sfPoT('Back to the list','العودة إلى القائمة'))}</button>
<h3><bdi dir="ltr" id="sf-po-head-no">${e(d.number||sfPoT('New purchase order','أمر شراء جديد'))}</bdi>${sfPoChip(d.status)}</h3>
<div class="po-end"><span class="po-note" role="status" id="sf-po-note">${e(sfPo.note)}</span>
<button type="button" class="po-btn" data-po-print-draft>${e(sfPoT('Print','طباعة'))}</button><button type="button" class="po-btn primary" data-po-save>${e(sfPoT('Save','حفظ'))}</button></div></div>
<p class="po-error" id="sf-po-error" role="alert"${sfPo.error?'':' hidden'}>${e(sfPo.error)}</p>
<div class="po-edit"><form class="po-form" id="sf-po-form" novalidate autocomplete="off">
<section class="po-sect"><h4>${e(sfPoT('Supplier','المورد'))}</h4><div class="po-grid">
${field(sfPoT('Supplier name','اسم المورد'),'supplier.name',s.name,'list="sf-po-suppliers" dir="auto" maxlength="160" required','wide')}
${field(sfPoT('Attention','عناية'),'supplier.attention',s.attention,'dir="auto" maxlength="120"')}${field(sfPoT('Telephone','الهاتف'),'supplier.phone',s.phone,'dir="ltr" inputmode="tel" maxlength="40"')}
${field(sfPoT('Email','البريد الإلكتروني'),'supplier.email',s.email,'type="email" dir="ltr" maxlength="160"')}${field(sfPoT('Tax number','الرقم الضريبي'),'supplier.vat',s.vat,'dir="ltr" inputmode="numeric" maxlength="40"')}
<label class="wide">${e(sfPoT('Address','العنوان'))}<textarea data-po-f="supplier.address" rows="2" dir="auto" maxlength="300">${e(s.address)}</textarea></label></div>
<datalist id="sf-po-suppliers">${sfPoSuppliers(sfPoRead()).map(x=>`<option value="${e(x.name)}"></option>`).join('')}</datalist></section>
<section class="po-sect"><h4>${e(sfPoT('Order details','بيانات الأمر'))}</h4><div class="po-grid">
${field(sfPoT('Purchase order reference','رقم أمر الشراء'),'number',d.number,'dir="ltr" maxlength="60" required')}${field(sfPoT('Date','التاريخ'),'date',d.date,'type="date" required')}
${field(sfPoT('Subject','الموضوع'),'subject',d.subject,'dir="auto" maxlength="240"','wide')}
${field(sfPoT('Project','المشروع'),'project',d.project,'dir="auto" maxlength="240"','wide')}
${field(sfPoT('Supplier quotation reference','رقم عرض سعر المورد'),'quoteRef',d.quoteRef,'dir="auto" maxlength="120"','wide')}
${field(sfPoT('Our contact person','مسؤول التواصل لدينا'),'contact',d.contact,'dir="auto" maxlength="120"')}${field(sfPoT('Our telephone','هاتفنا'),'ourPhone',d.ourPhone,'dir="ltr" inputmode="tel" maxlength="40"')}
${field(sfPoT('Company email','بريد الشركة'),'ourEmail',d.ourEmail,'type="email" dir="ltr" maxlength="160"','wide')}
<label>${e(sfPoT('Currency','العملة'))}<select data-po-f="currency">${SF_PO_CURRENCIES.map(c=>opt(c,c,d.currency)).join('')}</select></label>
<label>${e(sfPoT('Value added tax','ضريبة القيمة المضافة'))}<select data-po-f="vatPct">${opt(15,'15%',d.vatPct)}${opt(0,sfPoT('No tax','بدون ضريبة'),d.vatPct)}${vatKnown?'':opt(d.vatPct,sfPoQty(d.vatPct)+'%',d.vatPct)}</select></label>
<label>${e(sfPoT('Status','الحالة'))}<select data-po-f="status">${SF_PO_STATUSES.map(x=>opt(x,sfPoStatusText(x),d.status)).join('')}</select></label>
<label>${e(sfPoT('Printed in','لغة الطباعة'))}<select data-po-f="lang">${opt('en','English',sfPoLang(d))}${opt('ar','العربية',sfPoLang(d))}</select></label></div>
<p class="po-hint">${e(sfPoT('The headings on the paper follow this language. What you type is printed as you typed it.','عناوين المستند تتبع هذه اللغة، وما تكتبه يُطبع كما كتبته.'))}</p></section>
<section class="po-sect"><h4>${e(sfPoT('Items','الأصناف'))}</h4><div id="sf-po-items">${sfPoItemsHtml()}</div>
<button type="button" class="po-btn" data-po-add>${e(sfPoT('Add item','إضافة صنف'))}</button><dl class="po-totals" id="sf-po-totals">${sfPoTotalsHtml()}</dl></section>
${area(sfPoT('Payment terms','شروط الدفع'),'paymentTerms',d.paymentTerms,sfPoT('One line for each point. Left empty, the section prints as not applicable.','سطر لكل بند. إذا تُرك فارغًا طُبع القسم بعبارة «لا ينطبق».'))}
${area(sfPoT('Delivery','التسليم'),'notes',d.notes,sfPoT('Delivery terms, place, end user and shipping. Left empty, the section prints as not applicable.','شروط التسليم ومكانه والمستخدم النهائي والشحن. إذا تُرك فارغًا طُبع القسم بعبارة «لا ينطبق».'))}
${area(sfPoT('Warranty','الضمان'),'warranty',d.warranty,sfPoT('Left empty, the section prints as not applicable.','إذا تُرك فارغًا طُبع القسم بعبارة «لا ينطبق».'))}
${area(sfPoT('Reference documents','المستندات المرجعية'),'referenceDocs',d.referenceDocs,sfPoT('One line for each document. Printed only when filled.','سطر لكل مستند. يُطبع عند تعبئته فقط.'))}
${area(sfPoT('Terms and conditions','الشروط والأحكام'),'terms',d.terms,sfPoT('One line for each term; they print numbered. Printed only when filled. The next purchase order starts with these terms.','سطر لكل شرط، وتُطبع مرقّمة. تُطبع عند تعبئتها فقط. يبدأ أمر الشراء التالي بهذه الشروط.'))}
<section class="po-sect"><h4>${e(sfPoT('Signatures','التوقيعات'))}</h4><div class="po-signers">${d.signers.map((x,i)=>`<span>${e(roles[i])}</span>
<input data-po-s="${i}" data-po-k="name" value="${e(x.name)}" dir="auto" maxlength="80" placeholder="${e(sfPoT('Name','الاسم'))}" aria-label="${e(roles[i]+': '+sfPoT('Name','الاسم'))}">
<input data-po-s="${i}" data-po-k="title" value="${e(x.title)}" dir="auto" maxlength="80" placeholder="${e(sfPoT('Job title','المسمى الوظيفي'))}" aria-label="${e(roles[i]+': '+sfPoT('Job title','المسمى الوظيفي'))}">`).join('')}</div>
<p class="po-hint">${e(sfPoT('Every new purchase order starts with the company’s signatories. A change here stays on this order only.','يبدأ كل أمر شراء جديد بأسماء موقّعي الشركة، والتعديل هنا يخص هذا الأمر فقط.'))}</p></section>
<div class="po-form-end">${saved&&d.status==='draft'?`<button type="button" class="po-btn no" data-po-delete="${e(d.id)}">${e(sfPoT('Delete this draft','حذف هذه المسودة'))}</button>`:''}
<div class="po-last"><button type="button" class="po-btn" data-po-print-draft>${e(sfPoT('Print','طباعة'))}</button><button type="button" class="po-btn primary" data-po-save>${e(sfPoT('Save','حفظ'))}</button></div></div>
</form><aside class="po-preview"><p>${e(sfPoT('As it prints','كما سيُطبع'))}</p><div class="po-paper" id="sf-po-doc">${sfPoDocHtml(d,'skyfield-logo.webp')}</div></aside></div>`;
}
function sfPoRender(){
  const panel=document.getElementById('sf-po-panel');if(!panel||panel.hidden)return;
  sfPoStyles();sfPoMeasure();panel.innerHTML=sfPo.view==='edit'&&sfPo.draft?sfPoEditHtml():sfPoListHtml();
}
// The paper stays in view below the page's own fixed title bar, whatever its height on this screen.
function sfPoMeasure(){
  const panel=document.getElementById('sf-po-panel'),bar=document.querySelector('.page-command-bar');if(!panel||panel.hidden||!panel.style?.setProperty)return;
  const cs=bar&&typeof getComputedStyle==='function'?getComputedStyle(bar):null;
  panel.style.setProperty('--po-top',(cs&&cs.position==='sticky'?(parseFloat(cs.top)||0)+bar.offsetHeight:0)+'px');
}
// After typing: the paper and the figures follow; the form itself is left alone so the cursor stays put.
function sfPoRefresh(){
  const d=sfPo.draft;if(!d)return;
  const doc=document.getElementById('sf-po-doc');if(doc)doc.innerHTML=sfPoDocHtml(d,'skyfield-logo.webp');
  const totals=document.getElementById('sf-po-totals');if(totals)totals.innerHTML=sfPoTotalsHtml();
  d.items.forEach((it,i)=>{const el=document.querySelector(`[data-po-line="${i}"]`);if(el)el.textContent=sfPoMoney(sfPoLineTotal(it))});
  const no=document.getElementById('sf-po-head-no');if(no)no.textContent=d.number||sfPoT('New purchase order','أمر شراء جديد');
  if(sfPo.note||sfPo.error){sfPo.note='';sfPo.error='';const n=document.getElementById('sf-po-note');if(n)n.textContent='';const er=document.getElementById('sf-po-error');if(er)er.hidden=true;document.querySelectorAll('.po-bad').forEach(x=>x.classList.remove('po-bad'))}
}
function sfPoStart(record){
  const d=sfPoCopy(record);if(!d.items?.length)d.items=[{code:'',desc:'',unit:'',qty:'',price:''}];
  d.items=d.items.map(it=>({code:it.code||'',desc:it.desc||'',unit:it.unit||'',qty:it.qty===0?'':it.qty??'',price:it.price===0?'':it.price??''}));
  for(const k of ['paymentTerms','referenceDocs','notes','warranty','terms'])d[k]=Array.isArray(d[k])?d[k]:[];
  for(const k of ['subject','contact'])d[k]=d[k]||'';d.lang=sfPoLang(d);d.ourPhone=d.ourPhone??SF_PO_PHONE; // an order saved before 22 Dec has no telephone of ours: the company's
  d.supplier={name:'',vat:'',attention:'',phone:'',email:'',address:'',...(d.supplier||{})};d.signers=SF_PO_ROLES.map((_,i)=>({name:'',title:'',...(d.signers?.[i]||{})}));
  sfPo.draft=d;sfPo.clean=JSON.stringify(sfPoFormDraft());sfPo.view='edit';sfPo.note='';sfPo.error='';sfPoRender();window.scrollTo({top:0});
}
function sfPoNew(){sfPoStart(sfPoBlank(sfPoRead(),sfPoToday(),sfCurrentUser?.email||'',sfTeamMember(sfCurrentUser?.email)?.name||''))}
function sfPoDuplicate(id){
  const list=sfPoRead(),src=list.find(r=>r.id===id);if(!src)return;
  const blank=sfPoBlank(list,sfPoToday(),'');sfPoStart({...sfPoCopy(src),id:blank.id,number:blank.number,date:blank.date,status:'draft',createdAt:'',createdBy:'',updatedAt:''});
}
function sfPoSave(){
  const list=sfPoRead(),rec=sfPoFormDraft(),problems=sfPoProblems(rec,list);
  if(problems.length){
    sfPo.error=problems[0][1];sfPo.note='';const er=document.getElementById('sf-po-error');if(er){er.textContent=sfPo.error;er.hidden=false}
    const el=document.querySelector(problems[0][0]==='items'?'#sf-po-items textarea':`[data-po-f="${problems[0][0]}"]`);if(el){el.classList.add('po-bad');el.focus()}
    return false;
  }
  const now=new Date().toISOString();rec.updatedAt=now;if(!rec.createdAt){rec.createdAt=now;rec.createdBy=sfTeamMember(sfCurrentUser?.email)?.name||sfCurrentUser?.email||''}
  const i=list.findIndex(r=>r.id===rec.id);if(i>=0)list[i]=rec;else list.unshift(rec);
  if(!sfPoWrite(list)){sfNotice(sfPoT('The purchase order was not saved: this browser’s storage is full.','لم يُحفظ أمر الشراء: مساحة التخزين في هذا المتصفح ممتلئة.'));return false}
  sfPo.draft.createdAt=rec.createdAt;sfPo.draft.createdBy=rec.createdBy;sfPo.draft.updatedAt=now;sfPo.clean=JSON.stringify(sfPoFormDraft());
  sfPo.error='';sfPo.note=sfPoT('Saved','تم الحفظ');sfPoRender();
  return true;
}
async function sfPoLeaveEditor(){
  if(sfPoDirty()&&!(await sfConfirm({title:sfPoT('Leave without saving the changes?','هل تريد الخروج دون حفظ التعديلات؟'),ok:sfPoT('Leave','خروج'),danger:true})))return false;
  sfPo.view='list';sfPo.draft=null;sfPo.clean='';sfPo.note='';sfPo.error='';return true;
}
async function sfPoDelete(id){
  const list=sfPoRead(),rec=list.find(r=>r.id===id);if(!rec||rec.status!=='draft')return;
  if(!(await sfConfirm({title:sfPoT(`Delete the draft ${rec.number}?`,`حذف المسودة ${rec.number}؟`),message:sfPoT('This cannot be undone. An issued order is cancelled instead, and stays on the list.','لا يمكن التراجع. الأمر الصادر يُلغى ولا يُحذف، ويبقى في القائمة.'),ok:sfPoT('Delete','حذف'),danger:true})))return;
  sfPoWrite(sfPoRead().filter(r=>r.id!==id));if(sfPo.draft?.id===id){sfPo.view='list';sfPo.draft=null;sfPo.clean=''}sfPoRender();
}
function sfPoSetPath(obj,path,value){const keys=path.split('.');let o=obj;for(const k of keys.slice(0,-1))o=o[k]=o[k]||{};o[keys[keys.length-1]]=value}

// ── Shell: sidebar entry, access, navigation, language ──
const sfPoAllowed=()=>!sfAttendanceOnly&&sfUnifiedProfile?.role!=='accountant'&&!!sfTeamMember(sfCurrentUser?.email);
sfUnifiedAllowed=function(route){return route==='purchaseorders'?sfPoAllowed():sfPoBaseAllowed(route)};
function sfPoTitle(){document.getElementById('app-page-title').textContent=sfPoT('Purchase Orders','أوامر الشراء');
  document.getElementById('app-page-subtitle').textContent=sfPoT('Orders to suppliers on the company form: write, save and print.','أوامر الشراء للموردين على نموذج الشركة: كتابة وحفظ وطباعة.')}
showTab=function(name,button){
  const panel=document.getElementById('sf-po-panel');
  if(name!=='purchaseorders'){
    // An order with unsaved changes: the page changes only after "Leave".
    if(sfUnifiedRoute==='purchaseorders'&&sfPoDirty()){void sfPoLeaveEditor().then(ok=>{if(ok)showTab(name,button)});return}
    if(panel)panel.hidden=true;return sfPoBaseShow(name,button);
  }
  if(!sfAuthReady)return sfPoBaseShow(name,button);
  if(!sfUnifiedAllowed('purchaseorders'))return sfPoBaseShow(sfUnifiedHome());
  for(const tab of sfUnifiedNativeTabs){const el=document.getElementById('tab-'+tab);if(el)el.style.display='none'}
  for(const id of ['sf-unified-panel','sf-equipment-panel','sf-documents-panel','sf-users-panel','sf-leave-panel','sf-library-panel','sf-followup-panel']){const el=document.getElementById(id);if(el)el.hidden=true}
  document.getElementById('command-primary-action').hidden=true;panel.hidden=false;
  sfUnifiedRoute='purchaseorders';sfUnifiedDesired='purchaseorders';document.body.dataset.module='purchaseorders';
  document.querySelectorAll('.side-nav-btn[data-module]').forEach(el=>el.classList.toggle('active',el.dataset.module==='purchaseorders'));
  document.querySelectorAll('.tab-btn').forEach(el=>el.classList.remove('active'));
  sfPoTitle();sfPoRender();
  history.replaceState(null,'','#purchaseorders');localStorage.setItem('sfLastModule','purchaseorders');
  closeSidebar();window.scrollTo({top:0,behavior:'smooth'});sfUnifiedApplyAccess();
};
sfLockApp=function(clear){sfPo={view:'list',search:'',draft:null,clean:'',note:'',error:''};const p=document.getElementById('sf-po-panel');if(p){p.hidden=true;p.innerHTML=''}sfPoBaseLock(clear)};
sfSetInterfaceLanguage=function(lang,persist=true){sfPoBaseLanguage(lang,persist);const p=document.getElementById('sf-po-panel');if(sfUnifiedRoute==='purchaseorders'&&p&&!p.hidden){sfPoTitle();sfPoRender()}};
// The list on screen follows a save made on another device; an order being edited is never touched.
function sfPoListChanged(){const p=document.getElementById('sf-po-panel');if(p&&!p.hidden&&sfPo.view==='list')sfPoRender()}
if(typeof SF_SHARED_LISTS==='object')SF_SHARED_LISTS[SF_PO_KEY]={kind:'records',apply:sfPoListChanged,label:'purchase order',name:r=>r.number||r.id};
if(typeof SF_REFRESHED_IN_PLACE_KEYS==='object')SF_REFRESHED_IN_PLACE_KEYS.add(SF_PO_KEY); // read from storage each time it is drawn: no page reload needed
if(typeof sfCloudPullAll==='function'){const sfPoBasePull=sfCloudPullAll;sfCloudPullAll=async function(){const rows=await sfPoBasePull.apply(this,arguments);sfPoListChanged();return rows}}

document.addEventListener('click',e=>{
  const hit=sel=>e.target.closest?.(sel),inPanel=hit('#sf-po-panel');if(!inPanel)return;let b;
  if(hit('[data-po-new]'))return sfPoNew();
  if((b=hit('[data-po-open]'))){const r=sfPoRead().find(x=>x.id===b.dataset.poOpen);return r?sfPoStart(r):sfPoRender()}
  if((b=hit('[data-po-print]'))){const r=sfPoRead().find(x=>x.id===b.dataset.poPrint);return r&&sfPoPrint(r)}
  if((b=hit('[data-po-copy]')))return sfPoDuplicate(b.dataset.poCopy);
  if((b=hit('[data-po-delete]')))return void sfPoDelete(b.dataset.poDelete);
  if(!sfPo.draft)return;
  if(hit('[data-po-back]'))return void sfPoLeaveEditor().then(ok=>{if(ok)sfPoRender()});
  if(hit('[data-po-save]'))return void sfPoSave();
  if(hit('[data-po-print-draft]'))return sfPoPrint(sfPoFormDraft());
  if(hit('[data-po-add]')){sfPo.draft.items.push({code:'',desc:'',unit:'',qty:'',price:''});document.getElementById('sf-po-items').innerHTML=sfPoItemsHtml();sfPoRefresh();
    return document.querySelector(`[data-po-i="${sfPo.draft.items.length-1}"][data-po-k="desc"]`)?.focus()}
  if((b=hit('[data-po-remove]'))){sfPo.draft.items.splice(Number(b.dataset.poRemove),1);document.getElementById('sf-po-items').innerHTML=sfPoItemsHtml();return sfPoRefresh()}
});
document.addEventListener('input',e=>{
  const t=e.target;if(!t.closest?.('#sf-po-panel'))return;
  if(t.id==='sf-po-search'){sfPo.search=t.value;const keep=t.selectionStart;sfPoRender();const box=document.getElementById('sf-po-search');if(box){box.focus();try{box.setSelectionRange(keep,keep)}catch(_){}}return}
  const d=sfPo.draft;if(!d)return;
  if(t.dataset.poF==='lang')sfPoSwitchLanguage(d,t.value);
  else if(t.dataset.poF){sfPoSetPath(d,t.dataset.poF,t.dataset.poF==='vatPct'?sfPoNum(t.value):t.value)}
  else if(t.dataset.poI!==undefined&&d.items[t.dataset.poI])d.items[t.dataset.poI][t.dataset.poK]=t.value;
  else if(t.dataset.poS!==undefined&&d.signers[t.dataset.poS])d.signers[t.dataset.poS][t.dataset.poK]=t.value;
  else if(t.dataset.poL)d[t.dataset.poL]=sfPoLines(t.value);
  else return;
  sfPoRefresh();
});
document.addEventListener('change',e=>{
  const t=e.target,d=sfPo.draft;if(!d||!t.closest?.('#sf-po-panel'))return;
  // A supplier used before: its contact details are filled in when they are still empty.
  if(t.dataset.poF==='supplier.name'){const known=sfPoSuppliers(sfPoRead()).find(x=>x.name.toLowerCase()===t.value.trim().toLowerCase());
    if(known&&!['vat','attention','phone','email','address'].some(k=>String(d.supplier[k]||'').trim())){d.supplier={...d.supplier,...known,name:t.value};sfPoRender()}}
  // Currency, status and language are shown in more than one place: redraw the form, keeping what was typed.
  if(['currency','status','lang'].includes(t.dataset.poF))sfPoRender();
});
if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('resize',sfPoMeasure);
if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('beforeunload',event=>{if(!window.sfSkipUnloadWarning&&sfPoDirty()){event.preventDefault();event.returnValue=''}});
