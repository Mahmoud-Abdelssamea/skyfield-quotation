'use strict';
// My payslip (كشف الراتب): each employee's own monthly payslip, printable or saved as PDF. The database returns only the
// caller's row of approved payroll sheets, from day 30 of the month (the last day of February), starting with December 2026
// (supabase/2026-12-31-payslip-day-30.sql). The amounts come from payrollCalcStandalone, the payroll sheet's own formula.
// The form is plain, in both languages, without a logo (asked 30 Dec 2026).
const sfPayslipEmpty=()=>({checked:false,access:false,loading:false,failed:false,today:'',first:'2026-12',slips:[],month:'',locked:false,ready:[],changed:false});
let sfPayslip=sfPayslipEmpty(),sfPayslipCall=0;
let sfPayslipWanted=location.hash.slice(1)==='payslip'||(!location.hash&&localStorage.getItem('sfLastModule')==='payslip');
const sfPayslipBaseShow=showTab,sfPayslipBaseAllowed=sfUnifiedAllowed,sfPayslipBaseUnlock=sfUnlockApp,sfPayslipBaseLock=sfLockApp,sfPayslipBaseLanguage=sfSetInterfaceLanguage;

const sfPayslipT=(en,ar)=>sfUiLanguage==='ar'?ar:en;
const sfPayslipMoney=v=>(Number(v)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const sfPayslipRound=v=>Math.round(((Number(v)||0)+Number.EPSILON)*100)/100;
const sfPayslipMonth=(ym,lang)=>new Date(ym+'-15T12:00:00').toLocaleDateString(lang==='ar'?'ar-SA-u-ca-gregory-nu-latn':'en-GB',{month:'long',year:'numeric'});
const sfPayslipDate=d=>{const [y,m,x]=String(d||'').slice(0,10).split('-');return x?`${x}/${m}/${y}`:''};
// The first and last day of a month as 01/12/2026 and 31/12/2026.
function sfPayslipPeriod(ym){const [y,m]=ym.split('-').map(Number);return [`01/${ym.slice(5)}/${y}`,`${new Date(Date.UTC(y,m,0)).getUTCDate()}/${ym.slice(5)}/${y}`]}
// The day a month's payslip opens: its day 30, or the last day of February. The database applies the same rule.
const sfPayslipOutDay=ym=>{const [y,m]=ym.split('-').map(Number);return `${ym}-${Math.min(30,new Date(Date.UTC(y,m,0)).getUTCDate())}`};
const sfPayslipShift=(ym,n)=>{const [y,m]=ym.split('-').map(Number);return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7)};

// The lines of one payslip. Payments show the full month; days not earned (absence, unpaid leave) are a deduction,
// so the take-home pay is exactly the net of the payroll sheet.
function sfPayslipModel(slip){
  const r=slip.row||{},d=slip.days||{},n=sfNum,round=sfPayslipRound,calc=payrollCalcStandalone(r,slip.standardDays);
  const days=r.salaryModel===2?30:Math.max(1,Math.min(31,n(slip.standardDays)||30)),paid=Math.min(days,n(r.attendanceDays)),off=round(days-paid);
  const inside=n(d.inside),outside=n(d.outside),where=inside&&outside?[`${inside} يوم داخل الرياض و${outside} خارجها`,`${inside} days inside Riyadh, ${outside} outside`]
    :inside?[`${inside} يوم داخل الرياض`,`${inside} days inside Riyadh`]:outside?[`${outside} يوم خارج الرياض`,`${outside} days outside Riyadh`]:['',''];
  if(n(d.allowanceCap)){where[0]+=' (الحد الأقصى للشهر)';where[1]+=' (monthly maximum)'}
  const payments=[
    ['الراتب الأساسي','Basic salary',r.baseSalary],
    ['بدل السكن والتنقل','Housing and transportation',r.housingTransport],
    ['بدل السيارة','Car allowance',r.carAllowance??r.siteCar],
    ['بدل الموقع','Site allowance',r.siteAllowance,...where],
    ['العمل الإضافي','Overtime',calc.overtimeAmount,...(n(r.overtimeHours)?[`${n(r.overtimeHours)} ساعة`,`${n(r.overtimeHours)} hours`]:[])],
    ['بدلات أخرى','Other allowances',r.otherAllowance],
    ['إضافات أخرى','Other earnings',r.otherEarnings]
  ].map(([ar,en,amount,noteAr='',noteEn=''])=>({ar,en,amount:round(n(amount)),noteAr,noteEn})).filter(x=>x.amount>0);
  const gross=round(payments.reduce((s,x)=>s+x.amount,0)),net=round(calc.net),other=round(n(r.deductions));
  // Deductions with a reason each are listed one by one when they make up the whole amount.
  const lines=Array.isArray(r.deductionLines)?r.deductionLines:[],listed=lines.length>0&&round(lines.reduce((s,x)=>s+n(x.amount),0))===other;
  // The remainder up to the net, so the printed column always adds up to the cent.
  const unearned=off>0?(net>0?round(gross-other-net):round(calc.monthlyPackage-calc.attendanceSalary)):0;
  const absent=n(d.absent),unpaid=n(d.unpaidLeave),known=absent+unpaid===off;
  const reason=known&&absent&&!unpaid?['غياب','Absence']:known&&unpaid&&!absent?['إجازة بدون راتب','Unpaid leave']:known&&absent?['غياب وإجازة بدون راتب','Absence and unpaid leave']:['أيام غير مستحقة','Unpaid days'];
  const deductions=[...(unearned>0?[{ar:reason[0],en:reason[1],amount:unearned,noteAr:`${off} يوم من ${days}`,noteEn:`${off} of ${days} days`}]:[]),
    ...(listed?lines.map(x=>({ar:x.kind==='insurance'?'تأمينات':'خصم',en:x.kind==='insurance'?'Insurance':'Deduction',amount:round(n(x.amount)),noteAr:String(x.reason||''),noteEn:String(x.reason||''),once:true})):other>0?[{ar:'خصومات أخرى',en:'Other deductions',amount:other,noteAr:'',noteEn:''}]:[])];
  const count=v=>v==null?null:n(v);
  return {month:slip.month,name:r.name||'',employeeNo:r.employeeNo||'',profession:r.profession||'',approved:slip.approved_at||'',payments,deductions,gross,deducted:round(deductions.reduce((s,x)=>s+x.amount,0)),net,
    days:[['أيام العمل','Working days',count(d.worked)],['إجازة مدفوعة','Paid leave',count(d.paidLeave)],['إجازة بدون راتب','Unpaid leave',count(d.unpaidLeave)],['غياب','Absence',count(d.absent)],['الأيام المدفوعة','Paid days',`${paid} / ${days}`]].filter(x=>x[2]!==null)};
}

const SF_PAYSLIP_CSS=`.ps-doc{--ps-line:#51617c;color:#172b49;font-size:14px;line-height:1.5;display:flex;flex-direction:column;gap:14px}
.ps-doc *{box-sizing:border-box}
.ps-box{border:1px solid var(--ps-line)}
.ps-title{text-align:center;padding:12px;border-bottom:1px solid var(--ps-line)}
.ps-title h2{margin:0;font-size:17px;font-weight:700;color:#1f3864}.ps-title p{margin:2px 0 0;font-size:15px;font-weight:600}
.ps-who{display:grid;grid-template-columns:1fr 1fr;margin:0}
.ps-who div{display:flex;flex-wrap:wrap;gap:0 8px;padding:7px 12px;min-width:0}.ps-who div:nth-child(even){border-inline-start:1px solid var(--ps-line)}
.ps-who dt{color:#47566f}.ps-who dd{margin:0;font-weight:700;overflow-wrap:anywhere}
.ps-cols{display:grid;grid-template-columns:1fr 1fr}
.ps-col{display:flex;flex-direction:column;min-width:0}.ps-col+.ps-col{border-inline-start:1px solid var(--ps-line)}
.ps-col h3,.ps-days h3{margin:0;padding:8px 12px;font-size:14px;font-weight:700;border-bottom:1px solid var(--ps-line);background:#eef2f8}
.ps-col dl,.ps-days dl{margin:0;padding:6px 0;flex:1}
.ps-line{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:5px 12px}
.ps-line dt small{display:block;color:#47566f;font-size:12px;font-weight:400;line-height:1.45}
.ps-line dd,.ps-sum span:last-child{margin:0;min-width:5.6em;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.ps-none{margin:0;padding:11px 12px;color:#47566f}
.ps-sum{display:flex;justify-content:space-between;gap:12px;padding:9px 12px;font-weight:700;border-top:1px solid var(--ps-line)}
.ps-net{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 16px;padding:12px;font-weight:700}
.ps-net b{font-size:21px;font-weight:700;color:#1f3864;white-space:nowrap;font-variant-numeric:tabular-nums}
.ps-days{width:min(100%,420px)}
.ps-foot{margin:0;font-size:12px;color:#47566f}
@media screen and (max-width:620px){.ps-title span{display:block}.ps-title .ps-sep{display:none}.ps-days{width:100%}.ps-who,.ps-cols{grid-template-columns:1fr}.ps-who div:nth-child(even){border-inline-start:0}.ps-col+.ps-col{border-inline-start:0;border-top:1px solid var(--ps-line)}}`;

// The form itself, the same on the screen and on paper: the page language first, the other language beside it.
function sfPayslipDoc(slip){
  const p=sfPayslipModel(slip),ar=sfUiLanguage==='ar',e=escHtml;
  const say=(a,b)=>`<span lang="${ar?'ar':'en'}" dir="${ar?'rtl':'ltr'}">${e(ar?a:b)}</span>`,also=(a,b)=>`<span lang="${ar?'en':'ar'}" dir="${ar?'ltr':'rtl'}">${e(ar?b:a)}</span>`;
  const both=(a,b)=>`${say(a,b)}<span class="ps-sep"> / </span>${also(a,b)}`;
  const line=x=>`<div class="ps-line"><dt>${say(x.ar+(x.noteAr?`: ${x.noteAr}`:''),x.en+(x.noteEn?`: ${x.noteEn}`:''))}<small>${also(x.ar+(x.noteAr&&!x.once?`: ${x.noteAr}`:''),x.en+(x.noteEn&&!x.once?`: ${x.noteEn}`:''))}</small></dt><dd dir="ltr">${sfPayslipMoney(x.amount)}</dd></div>`;
  const col=(a,b,list,total,none)=>`<section class="ps-col"><h3>${both(a,b)}</h3>${list.length?`<dl>${list.map(line).join('')}</dl>`:`<dl><div class="ps-none">${none}</div></dl>`}<div class="ps-sum"><span>${both('الإجمالي','Total')}</span><span dir="ltr">${sfPayslipMoney(total)}</span></div></section>`;
  const who=(a,b,v,ltr)=>`<div><dt>${both(a,b)}:</dt><dd${ltr?' dir="ltr"':''}><bdi>${e(v||'—')}</bdi></dd></div>`,[from,to]=sfPayslipPeriod(p.month);
  return `<article class="ps-doc"><div class="ps-box"><div class="ps-title"><h2>${both('شركة سماء الميدان المحدودة','Sky Field Company Limited')}</h2><p>${both('كشف الراتب الشهري','Monthly Payslip')}</p></div>
<dl class="ps-who">${who('الاسم','Name',p.name)}${who('الرقم الوظيفي','Employee no.',p.employeeNo,1)}${who('الفترة','Pay period',`${from} - ${to}`,1)}${who('المهنة','Profession',p.profession)}</dl></div>
<div class="ps-box ps-cols">${col('الاستحقاقات','Payments',p.payments,p.gross,'—')}${col('الخصومات','Deductions',p.deductions,p.deducted,both('لا توجد خصومات','No deductions'))}</div>
<div class="ps-box ps-net"><span>${both('صافي الراتب','Take home pay')}</span><b dir="ltr">${sfPayslipMoney(p.net)} SAR</b></div>
<section class="ps-box ps-days"><h3>${both('الإجازات والأيام','Vacation and days')}</h3><dl>${p.days.map(([a,b,v])=>`<div class="ps-line"><dt>${both(a,b)}</dt><dd dir="ltr">${v}</dd></div>`).join('')}</dl></section>
${p.approved?`<p class="ps-foot">${both('تاريخ اعتماد الرواتب','Payroll approved')}: <bdi dir="ltr">${sfPayslipDate(p.approved)}</bdi></p>`:''}</article>`;
}

const sfPayslipCurrent=()=>sfPayslip.slips.find(s=>s.month===sfPayslip.month)||sfPayslip.slips[0]||null;
function sfPayslipStyles(){
  if(document.getElementById('sf-payslip-style'))return;
  const s=document.createElement('style');s.id='sf-payslip-style';
  s.textContent=`#sf-payslip-panel{width:100%;max-width:900px;min-width:0}
.ps-bar{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:12px;margin-bottom:14px}
.ps-bar label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:var(--sf-muted)}
.ps-bar select{font-size:14px;padding:9px 12px;min-width:190px;border-radius:9px;border:1px solid var(--sf-line);background:#fff;color:var(--sf-text)}
.ps-btn{font-size:14px;font-weight:600;padding:10px 18px;border-radius:9px;border:1px solid var(--sf-orange);background:var(--sf-orange);color:#fff;cursor:pointer;transition:transform 140ms ease-out}
.ps-btn:active{transform:scale(.97)}@media(hover:hover) and (pointer:fine){.ps-btn:hover{background:#d15608;border-color:#d15608}}
.ps-paper{background:#fff;border:1px solid var(--sf-line);border-radius:12px;padding:20px}
.ps-msg{background:#fff;border:1px solid var(--sf-line);border-radius:12px;padding:26px 20px;text-align:center;line-height:1.8}
.ps-msg h3{margin:0 0 4px;font-size:16px;color:var(--sf-navy)}.ps-msg p{margin:0 0 12px;color:var(--sf-muted);font-size:14px}
.ps-lock{max-width:440px;margin:0 auto;background:#fff;border:1px solid var(--sf-line);border-radius:12px;padding:24px 20px;color:var(--sf-text);line-height:1.7}
.ps-lock h3{margin:0 0 4px;font-size:18px;color:var(--sf-navy)}.ps-lock p{margin:0;font-size:14px}.ps-lock h4{display:none}
.ps-lock form{display:flex;flex-direction:column;gap:14px;margin:18px 0}.ps-lock label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:600;color:var(--sf-navy)}
.ps-lock input{font:inherit;font-size:16px;font-weight:400;padding:11px 12px;border:1px solid var(--sf-line);border-radius:9px;background:#fff;color:var(--sf-text)}.ps-lock input:focus{outline:2px solid var(--sf-orange);outline-offset:0;border-color:var(--sf-orange)}
.ps-lock [data-ps-password]>p{margin:18px 0 12px}.ps-lock [data-ps-password]>.ps-btn{width:100%;margin-bottom:18px}
.ps-lock .btn-primary{width:100%;justify-content:center;text-align:center;font-size:15px;padding:12px}.ps-lock .ps-hint{color:var(--sf-muted);font-size:13px}
.ps-wait.ps-done{background:#eef7f1;color:var(--sf-ok-text)}
.ps-wait{margin:0 0 14px;padding:10px 14px;border-radius:10px;background:#FFF1E0;color:var(--sf-warn-text);font-size:14px;line-height:1.7}
@media(max-width:620px){.ps-paper{padding:12px}.ps-bar label,.ps-bar select,.ps-btn{width:100%}}
@media(prefers-reduced-motion:reduce){.ps-btn{transition:none}.ps-btn:active{transform:none}}
${SF_PAYSLIP_CSS}`;
  document.head.appendChild(s);
}
// The newest month whose payslip day has come.
function sfPayslipNewest(){const t=sfPayslip.today,run=t.slice(0,7);return !t?'':t>=sfPayslipOutDay(run)?run:sfPayslipShift(run,-1)}
// The month whose payslip is due now while its payroll is not approved yet; '' when nothing is due.
function sfPayslipDue(){const due=sfPayslipNewest();return due>=sfPayslip.first&&!sfPayslip.slips.some(s=>s.month===due)?due:''}
function sfPayslipRender(){
  const panel=document.getElementById('sf-payslip-panel');if(!panel||!sfPayslip.access)return;
  sfPayslipStyles();
  const T=sfPayslipT,e=escHtml,name=ym=>sfPayslipMonth(ym,sfUiLanguage),slip=sfPayslipCurrent();
  if(sfPayslip.failed&&!slip){panel.innerHTML=`<div class="ps-msg" role="alert"><h3>${e(T('The payslip could not be loaded','تعذر تحميل كشف الراتب'))}</h3><p>${e(T('Check the connection, then try again.','تحقق من الاتصال ثم أعد المحاولة.'))}</p><button type="button" class="ps-btn" data-ps-retry>${e(T('Try again','إعادة المحاولة'))}</button></div>`;return}
  if(sfPayslip.locked)return sfPayslipLocked(panel);
  const due=sfPayslipDue(),waiting=due?T(`The payslip for ${name(due)} is not issued yet. It appears here once payroll is approved.`,`لم يصدر كشف راتب ${name(due)} بعد. سيظهر هنا بعد اعتماد الرواتب.`):'';
  const done=sfPayslip.changed?`<p class="ps-wait ps-done" role="status">${e(T('Password changed. Use the new one next time you sign in.','تم تغيير كلمة المرور. استخدم الجديدة عند تسجيل الدخول القادم.'))}</p>`:'';
  if(!slip){
    // The month a first payslip is expected for: the running month, never before December 2026.
    const running=sfPayslip.today.slice(0,7),next=running>=sfPayslip.first?running:sfPayslip.first;
    const text=waiting||(sfPayslip.today?T(`The payslip for ${name(next)} appears here on ${sfPayslipDate(sfPayslipOutDay(next))}, after payroll is approved.`,`يظهر كشف راتب ${name(next)} هنا يوم ${sfPayslipDate(sfPayslipOutDay(next))} بعد اعتماد الرواتب.`):'');
    panel.innerHTML=`${done}<div class="ps-msg"><h3>${e(T('No payslip yet','لا يوجد كشف راتب بعد'))}</h3><p>${e(text)}</p></div>`;return;
  }
  panel.innerHTML=`${done}${waiting?`<p class="ps-wait" role="status">${e(waiting)}</p>`:''}<div class="ps-bar"><label>${e(T('Month','الشهر'))}<select data-ps-month>${sfPayslip.slips.map(s=>`<option value="${e(s.month)}"${s===slip?' selected':''}>${e(name(s.month))}</option>`).join('')}</select></label>
<button type="button" class="ps-btn" data-ps-print>${e(T('Print or save as PDF','طباعة أو حفظ PDF'))}</button></div><div class="ps-paper">${sfPayslipDoc(slip)}</div>`;
}
// The office password must be replaced first: the server sends no figures until then (sf_my_payslips → password_change).
function sfPayslipLocked(panel){
  const T=sfPayslipT,e=escHtml,mark=sfUiLanguage+':'+sfPayslip.ready.join();
  if(panel.querySelector('[data-ps-lock]')?.dataset.psLock===mark)return; // keep what is being typed
  const text=sfPayslip.ready.length?T(`Your payslip for ${sfPayslipMonth(sfPayslip.ready[0],'en')} is ready. Replace the password the company gave you to open it.`,`كشف راتب ${sfPayslipMonth(sfPayslip.ready[0],'ar')} جاهز. غيّر كلمة المرور التي استلمتها من الشركة لعرضه.`)
    :T('Your payslip will appear here. To keep it private, first replace the password the company gave you.','سيظهر كشف راتبك هنا. لحماية بياناتك، غيّر أولًا كلمة المرور التي استلمتها من الشركة.');
  panel.innerHTML=`<div class="ps-lock" data-ps-lock="${e(mark)}"><h3>${e(T('Change your password first','غيّر كلمة المرور أولًا'))}</h3><p>${e(text)}</p><div data-ps-password></div><p class="ps-hint">${e(T('Forgot the current password? Ask the administration for a new one, then change it here.','نسيت كلمة المرور الحالية؟ اطلب من الإدارة كلمة جديدة، ثم غيّرها من هنا.'))}</p></div>`;
  return sfPayslipForm(panel);
}
// The form needs the connection: say so while it loads, and offer another try when it does not come.
async function sfPayslipForm(panel){
  const old=panel.querySelector('[data-ps-password]');if(!old)return;
  const T=sfPayslipT,e=escHtml,box=old.cloneNode(false);old.replaceWith(box); // an earlier, slower try can no longer write here
  box.innerHTML=`<p class="ps-hint" role="status">${e(T('Loading…','جارٍ التحميل…'))}</p>`;
  let ok=false;
  try{
    if(!window.sfPasswordFormInto&&document.readyState==='loading')await new Promise(done=>document.addEventListener('DOMContentLoaded',done,{once:true}));
    ok=await Promise.race([window.sfPasswordFormInto?.(box),new Promise(done=>setTimeout(done,SF_PAYSLIP_WAIT,false))]);
  }catch(error){console.warn('Password form not loaded',error)}
  if(ok||!box.isConnected||box.querySelector('form'))return;
  box.innerHTML=`<p role="alert">${e(T('The password form did not load. Check the connection, then try again.','تعذر تحميل خانات كلمة المرور. تحقق من الاتصال ثم أعد المحاولة.'))}</p><button type="button" class="ps-btn" data-ps-form-retry>${e(T('Try again','إعادة المحاولة'))}</button>`;
}
const SF_PAYSLIP_WAIT=15000;
function sfPayslipPrint(){
  const slip=sfPayslipCurrent();if(!slip)return;
  const w=window.open('','_blank');if(!w){sfNotice(sfPayslipT('Allow pop-ups to print.','اسمح بالنوافذ المنبثقة للطباعة.'));return}
  const ar=sfUiLanguage==='ar';
  // The page title is the file name the browser suggests for the PDF.
  w.document.write(`<!DOCTYPE html><html lang="${ar?'ar':'en'}" dir="${ar?'rtl':'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(`Payslip ${slip.month} - ${slip.row?.name||''}`)}</title>
<style>@page{size:A4;margin:14mm}body{margin:0;font-family:'Segoe UI',Tahoma,Arial,sans-serif}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}@media screen{body{padding:16px;max-width:820px;margin:auto}}${SF_PAYSLIP_CSS}
@media print{.ps-doc{font-size:12.5px}.ps-box{break-inside:avoid}}</style></head><body>${sfPayslipDoc(slip)}
<script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
  w.document.close();
}

// ── Loading and the new-payslip mark in the menu (first ten days of the month, until it is opened on this device) ──
async function sfPayslipLoad(){
  const call=++sfPayslipCall;sfPayslip.loading=true;
  let data=null;
  try{const res=await sfDb.rpc('sf_my_payslips');if(res.error)throw res.error;data=res.data||{}}catch(error){console.warn('Payslip not loaded',error)}
  if(call!==sfPayslipCall)return false; // a newer request, or the account signed out meanwhile
  sfPayslip.loading=false;sfPayslip.failed=!data;
  if(data)Object.assign(sfPayslip,{access:data.access===true,today:data.today||'',first:data.first_month||sfPayslip.first,slips:Array.isArray(data.slips)?data.slips:[],locked:data.password_change===true,ready:Array.isArray(data.ready)?data.ready:[]});
  return true;
}
// Kept on this device only (names starting with "sf" are shared between the office accounts).
const SF_PAYSLIP_SEEN='skyfield:payslip-seen';
const sfPayslipSeenKey=()=>`${sfCurrentUser?.id||''}:${sfPayslip.slips[0]?.month||''}`;
function sfPayslipBadge(){
  const b=document.querySelector('.side-nav-btn[data-module="payslip"] .side-nav-count');if(!b)return;
  const latest=sfPayslip.slips[0]?.month,fresh=sfPayslip.locked?sfPayslip.ready.length>0:!!latest&&!!sfPayslip.today&&latest===sfPayslipNewest()&&(latest===sfPayslip.today.slice(0,7)||Number(sfPayslip.today.slice(8))<=10)&&localStorage.getItem(SF_PAYSLIP_SEEN)!==sfPayslipSeenKey();
  b.textContent=fresh?'1':'';b.hidden=!fresh;
}
function sfPayslipSeen(){if(sfPayslip.slips.length){try{localStorage.setItem(SF_PAYSLIP_SEEN,sfPayslipSeenKey())}catch{}}sfPayslipBadge()}

// ── Shell: sidebar entry, access, navigation, language ──
sfUnifiedAllowed=function(route){return route==='payslip'?sfPayslip.access:sfPayslipBaseAllowed(route)};
async function sfPayslipCheckAccess(){
  if(!(await sfPayslipLoad())||!sfCurrentUser)return;
  sfPayslip.checked=true;sfUnifiedApplyAccess();sfPayslipBadge();
  if(sfPayslipWanted&&sfPayslip.access)showTab('payslip');
  sfPayslipWanted=false;
}
function sfPayslipTitle(){document.getElementById('app-page-title').textContent=sfPayslipT('My payslip','كشف الراتب');
  document.getElementById('app-page-subtitle').textContent=sfPayslipT('Your monthly payslip, from day 30 of the month.','كشف راتبك الشهري، من يوم 30 في الشهر.')}
showTab=function(name,button){
  const panel=document.getElementById('sf-payslip-panel');
  if(name!=='payslip'){if(panel)panel.hidden=true;return sfPayslipBaseShow(name,button)}
  if(!sfAuthReady||!sfPayslip.checked){sfPayslipWanted=true;return}
  if(!sfUnifiedAllowed('payslip'))return sfPayslipBaseShow(sfUnifiedHome());
  for(const tab of sfUnifiedNativeTabs){const el=document.getElementById('tab-'+tab);if(el)el.style.display='none'}
  for(const id of ['sf-unified-panel','sf-equipment-panel','sf-documents-panel','sf-users-panel','sf-leave-panel','sf-library-panel','sf-followup-panel','sf-po-panel']){const el=document.getElementById(id);if(el)el.hidden=true}
  document.getElementById('command-primary-action').hidden=true;panel.hidden=false;
  sfUnifiedRoute='payslip';sfUnifiedDesired='payslip';document.body.dataset.module='payslip';
  document.querySelectorAll('.side-nav-btn[data-module]').forEach(el=>el.classList.toggle('active',el.dataset.module==='payslip'));
  document.querySelectorAll('.tab-btn').forEach(el=>el.classList.remove('active'));
  sfPayslip.changed=false;sfPayslipTitle();sfPayslipRender();sfPayslipSeen();void sfPayslipReload();
  history.replaceState(null,'','#payslip');localStorage.setItem('sfLastModule','payslip');
  closeSidebar();window.scrollTo({top:0,behavior:'smooth'});sfUnifiedApplyAccess();
};
async function sfPayslipReload(){if(!(await sfPayslipLoad()))return;const p=document.getElementById('sf-payslip-panel');if(p&&!p.hidden&&sfUnifiedRoute==='payslip'){sfPayslipRender();sfPayslipSeen()}}
sfUnlockApp=function(user){sfPayslip=sfPayslipEmpty();sfPayslipBaseUnlock(user);void sfPayslipCheckAccess()};
// Signing out leaves no salary figure on the page or in memory.
sfLockApp=function(clear){sfPayslipCall++;sfPayslip=sfPayslipEmpty();sfPayslipBadge();const p=document.getElementById('sf-payslip-panel');if(p){p.hidden=true;p.innerHTML=''}sfPayslipBaseLock(clear)};
sfSetInterfaceLanguage=function(lang,persist=true){sfPayslipBaseLanguage(lang,persist);const p=document.getElementById('sf-payslip-panel');if(sfUnifiedRoute==='payslip'&&p&&!p.hidden){sfPayslipTitle();sfPayslipRender()}};
document.addEventListener('click',e=>{
  if(!e.target.closest?.('#sf-payslip-panel'))return;
  if(e.target.closest('[data-ps-print]'))return sfPayslipPrint();
  if(e.target.closest('[data-ps-form-retry]'))return void sfPayslipForm(document.getElementById('sf-payslip-panel'));
  if(e.target.closest('[data-ps-retry]'))void sfPayslipReload();
});
// The password was changed here or in "My account": ask the server again and open what is ready.
document.addEventListener('sf-password-changed',async()=>{if(!sfPayslip.locked)return;sfPayslip.changed=true;await sfPayslipReload()});
document.addEventListener('change',e=>{if(e.target?.matches?.('#sf-payslip-panel [data-ps-month]')){sfPayslip.month=e.target.value;sfPayslipRender()}});
