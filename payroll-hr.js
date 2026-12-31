'use strict';
// The monthly payroll round with HR, from January 2027 (supabase/2026-12-30-payroll-hr.sql):
// HR writes the deductions (names only, no salary) → the administrator approves the payroll sheet once → HR downloads the
// payroll (PDF, Excel) and the attendance (PDF). HR's files ask for a number when they are opened; the number comes from
// the database with the files and is never shown on the page. HR's page is open to the person who has the permission
// (sf_my_access().payroll_hr); the second half of this file is the administrator's side, on the payroll page.
// HR opens any month from December 2026 to the next one. The deductions of a month can be changed until its day 30, and
// "I have finished" appears from day 20 (supabase/2026-12-31-payroll-hr-days.sql applies the same days).
const SF_HR_FIRST_MONTH='2027-01';
let sfHrCallNo=0;
const sfHrEmpty=()=>({data:null,seq:sfHrCallNo,failed:false,open:''});
let sfHr=sfHrEmpty();
const sfHrBaseShow=showTab,sfHrBaseAllowed=sfUnifiedAllowed,sfHrBaseLock=sfLockApp,sfHrBaseLanguage=sfSetInterfaceLanguage;

const sfHrT=(en,ar)=>sfUiLanguage==='ar'?ar:en;
const sfHrRound=v=>Math.round((v+Number.EPSILON)*100)/100;
const sfHrSum=lines=>sfHrRound((lines||[]).reduce((s,l)=>s+sfNum(l.amount),0));
const sfHrMonthName=ym=>new Date(ym+'-15T12:00:00').toLocaleDateString(sfUiLanguage==='ar'?'ar-SA-u-ca-gregory-nu-latn':'en-GB',{month:'long',year:'numeric'});
const sfHrDay=d=>String(d||'').slice(0,10).split('-').reverse().join('/');
// When the employees see the payslip of a month: its day 30 (sfPayslipOutDay), or at once when that day has come.
function sfHrPayslipOut(ym){const day=sfPayslipOutDay(ym);return sfRiyadhToday()<day?sfHrDay(day):''}
const sfHrReason=l=>l.kind==='insurance'?sfHrT('Insurance','تأمينات'):String(l.reason||'');
function sfHrCount(n){return sfUiLanguage!=='ar'?`${n} deduction${n===1?'':'s'}`:n===1?'خصم واحد':n===2?'خصمان':n<=10?`${n} خصومات`:`${n} خصمًا`}
function sfHrSummary(){
 const lines=(sfHr.data?.people||[]).flatMap(p=>p.lines);
 return lines.length?sfHrT(`${sfHrCount(lines.length)}, ${payrollMoney(sfHrSum(lines))} SAR in total`,`${sfHrCount(lines.length)} بإجمالي ${payrollMoney(sfHrSum(lines))} ريال`):sfHrT('no deductions','لا توجد خصومات');
}
const SF_HR_ERRORS={
 MONTH_APPROVED:['The payroll of this month is approved, so its deductions can no longer change.','اعتُمد كشف هذا الشهر، ولا يمكن تغيير خصوماته.'],
 MONTH_LOCKED:['The time for the deductions of this month is over. Ask the administrator for a change.','انتهى موعد تعديل خصومات هذا الشهر. للتعديل تواصل مع المدير.'],
 FINISH_EARLY:['It is too early to say that the deductions of this month are complete.','لم يحن موعد إبلاغ المدير بانتهاء خصومات هذا الشهر بعد.'],
 MONTH_BUSY:['The administrator is approving this month now. Try again in a while.','المدير يعتمد كشف هذا الشهر الآن. أعد المحاولة بعد قليل.'],
 INVALID_AMOUNT:['Write an amount above zero.','اكتب مبلغًا أكبر من صفر.'],
 REASON_REQUIRED:['Write the reason. The employee sees it on the payslip.','اكتب سبب الخصم. يظهر السبب للموظف في كشف راتبه.'],
 EMPLOYEE_APPROVED:['The salary of this employee is already approved for this month.','راتب هذا الموظف معتمد بالفعل لهذا الشهر.'],
 EMPLOYEE_UNKNOWN:['This employee is no longer on the staff list. Refresh the page.','هذا الموظف لم يعد في القائمة. حدّث الصفحة.'],
 NUMBER_MISSING:['The number of the files is not set. Ask the administrator.','لم يُضبط رقم حماية الملفات. تواصل مع المدير.'],
 PASSWORD_CHANGE:['Replace the password the company gave you, then download the files.','غيّر كلمة المرور التي استلمتها من الشركة، ثم نزّل الملفات.'],
 MONTH_OPEN:['This month is not approved yet.','لم يُعتمد كشف هذا الشهر بعد.'],
 ACCESS_DENIED:['This page is not open to this account.','هذه الصفحة غير متاحة لهذا الحساب.']};
function sfHrError(error){const text=String(error?.message||error||''),code=Object.keys(SF_HR_ERRORS).find(k=>text.includes(k));return sfHrT(...(SF_HR_ERRORS[code]||['Not saved. Check the connection, then try again.','لم يتم الحفظ. تحقق من الاتصال ثم أعد المحاولة.']))}
// Every function answers with the month as it is now, so the page never guesses. An answer that arrives after a newer one,
// or after signing out, is dropped.
async function sfHrRpc(name,args){const call=++sfHrCallNo,{data,error}=await sfDb.rpc(name,args);if(error)throw error;if(call>sfHr.seq&&sfCurrentUser){sfHr.seq=call;sfHr.data=data;sfHr.failed=false}}

// ── One person's deductions: the list and the form, the same for HR and the administrator ──
function sfHrEditor(userId,lines){
 const T=sfHrT,e=escHtml;
 return `<div class="ph-editor">${lines.length?`<ul class="ph-lines">${lines.map(l=>`<li><b dir="ltr">${payrollMoney(l.amount)}</b><span>${e(sfHrReason(l))}</span><button type="button" class="ph-btn small quiet" data-hr-remove="${e(l.id)}" aria-label="${e(T('Delete','حذف')+' '+payrollMoney(l.amount)+' '+sfHrReason(l))}">${e(T('Delete','حذف'))}</button></li>`).join('')}</ul>`:''}
<form class="ph-form" data-hr-user="${e(userId)}" novalidate><label>${e(T('Amount (SAR)','المبلغ بالريال'))}<input name="amount" inputmode="decimal" autocomplete="off" dir="ltr"></label><label>${e(T('Type','النوع'))}<select name="kind"><option value="deduction">${e(T('Deduction','خصم'))}</option><option value="insurance">${e(T('Insurance','تأمينات'))}</option></select></label><label>${e(T('Reason','سبب الخصم'))}<input name="reason" autocomplete="off" maxlength="120"></label><button class="ph-btn go">${e(T('Save deduction','حفظ الخصم'))}</button><p class="ph-err" role="alert" hidden></p></form></div>`;
}
const sfHrAmount=text=>{const t=String(text).replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace('٫','.').replace(/[,٬\s]/g,'');return /^\d+(\.\d{1,2})?$/.test(t)?Number(t):0};
async function sfHrAdd(form){
 const err=form.querySelector('.ph-err'),fail=(text,field)=>{err.textContent=text;err.hidden=false;if(field)form.elements[field].focus()};
 const amount=sfHrAmount(form.elements.amount.value),kind=form.elements.kind.value,reason=kind==='insurance'?'':form.elements.reason.value.trim().replace(/\s+/g,' ');
 if(!(amount>0&&amount<=100000))return fail(sfHrT(...SF_HR_ERRORS.INVALID_AMOUNT),'amount');
 if(kind!=='insurance'&&reason.length<3)return fail(sfHrT(...SF_HR_ERRORS.REASON_REQUIRED),'reason');
 const button=form.querySelector('button');button.disabled=true;
 try{await sfHrRpc('sf_payroll_deduction_add',{p_month:sfHr.data.month,p_user:form.dataset.hrUser,p_amount:amount,p_kind:kind,p_reason:reason})}
 catch(error){button.disabled=false;if(sfHrShut(error)){await sfHrAfterClosed(error);return}return fail(sfHrError(error))}
 sfHrChanged();document.querySelector('.ph-form input[name="amount"]')?.focus();
}
async function sfHrRemove(id,button){
 button.disabled=true;
 try{await sfHrRpc('sf_payroll_deduction_remove',{p_id:id})}
 catch(error){button.disabled=false;if(sfHrShut(error)){await sfHrAfterClosed(error);return}sfNotice(sfHrError(error));return}
 sfHrChanged();
}
// The month was approved, or its day 30 came, while this page was open: show its new state and say why nothing was saved.
const sfHrShut=error=>/MONTH_(APPROVED|LOCKED)/.test(error?.message||'');
async function sfHrAfterClosed(error){sfNotice(sfHrError(error));sfHr.open='';await sfHrLoad(sfHr.data?.month)}
function sfHrChanged(){if(sfUnifiedRoute==='payrollhr')return sfHrRender();if(sfCurrentPayroll&&sfPayrollHrRound(sfCurrentPayroll)&&sfCurrentPayroll.status!=='approved')payrollRenderRows()}

// ── HR's page ──
const sfHrAllowed=()=>!!sfAuthReady&&sfUnifiedAccess?.payroll_hr===true;
async function sfHrLoad(month=null){
 const mine=sfHr;
 try{await sfHrRpc('sf_payroll_hr_month',{p_month:month||null})}
 catch(error){console.warn('Payroll deductions',error?.message);mine.failed=true}
 if(sfHr===mine)sfHrRender();
}
const SF_HR_STEPS=[['HR deductions','خصومات الموارد البشرية'],['Administrator approval','اعتماد المدير'],['Files ready','الملفات جاهزة']];
function sfHrSteps(d){const at=d.closed?3:d.finished_at||d.locked?1:0;return `<ol class="ph-steps">${SF_HR_STEPS.map((t,i)=>`<li class="${i<at?'done':i===at?'now':''}"${i===at?' aria-current="step"':''}>${escHtml(sfHrT(...t))}</li>`).join('')}</ol>`}
const sfHrMsg=(kind,text)=>`<p class="ph-msg ${kind}" role="status">${escHtml(text)}</p>`;
function sfHrTitle(){
 document.getElementById('app-page-title').textContent=sfHr.data?.files?sfHrT('Payroll files','ملفات الشهر'):sfHrT('Payroll deductions','خصومات الشهر');
 document.getElementById('app-page-subtitle').textContent=sfHr.data?sfHrMonthName(sfHr.data.month):'';
}
function sfHrRender(){
 const panel=document.getElementById('sf-payrollhr-panel');if(!panel||panel.hidden)return;
 const d=sfHr.data,T=sfHrT,e=escHtml;sfHrTitle();
 if(!d){panel.innerHTML=sfHr.failed?`<div class="ph-none" role="alert"><h2>${e(T('The page could not be loaded','تعذر تحميل الصفحة'))}</h2><p>${e(T('Check the connection, then try again.','تحقق من الاتصال ثم أعد المحاولة.'))}</p><button type="button" class="ph-btn" data-hr-retry>${e(T('Try again','إعادة المحاولة'))}</button></div>`:`<p class="ph-msg" role="status">${e(T('Loading…','جارٍ التحميل…'))}</p>`;return}
 const lost=sfHr.failed?sfHrMsg('bad',T('The page could not be refreshed. Check the connection.','تعذر تحديث الصفحة. تحقق من الاتصال.')):'';
 const months=d.months||[],pick=lost+(months.length>1?`<label class="ph-month">${e(T('Month','الشهر'))}<select data-hr-month>${months.map(m=>`<option value="${e(m.month)}"${m.month===d.month?' selected':''}>${e(sfHrMonthName(m.month)+(m.closed?T(' (approved)',' (معتمد)'):m.locked?T(' (locked)',' (مقفل)'):''))}</option>`).join('')}</select></label>`:'');
 const done=sfHr.changed&&!d.password_change?sfHrMsg('ok',T('Password changed. Use the new one next time you sign in.','تم تغيير كلمة المرور. استخدم الجديدة عند تسجيل الدخول القادم.')):'';
 if(d.closed&&!d.files){ // approved before HR had a part in the round
  panel.innerHTML=pick+sfHrMsg('ok',T('This month is approved. Its deductions are for viewing only.','هذا الشهر معتمد. خصوماته للعرض فقط.'))+sfHrReadOnly(d);return;
 }
 if(d.closed&&d.password_change)return sfHrLocked(panel,pick,d);
 if(d.closed){
  const files=[['pdf-pay','Payroll','كشف الرواتب','PDF'],['xl-pay','Payroll','كشف الرواتب','Excel'],['pdf-att','Attendance','الحضور','PDF']];
  panel.innerHTML=pick+sfHrSteps(d)+done+sfHrMsg('ok',T('The administrator approved the timesheet and the payroll. Each file asks for a number when it is opened.','اعتمد المدير التايم شيت والرواتب. كل ملف محمي برقم سري يُطلب عند فتحه.'))
   +`<ul class="ph-box ph-dl">${files.map(([k,en,ar,f])=>`<li><span>${e(T(en,ar))} <b>${f}</b></span><button type="button" class="ph-btn small" data-hr-file="${k}" aria-label="${e(T('Download','تنزيل')+' '+T(en,ar)+' '+f)}">${e(T('Download','تنزيل'))}</button></li>`).join('')}</ul>`+sfHrReadOnly(d);
  return;
 }
 const lockDay=sfHrDay(d.lock_day),finishDay=sfHrDay(d.finish_day);
 const rows=sfHrPeople(d.people).map(p=>{const open=sfHr.open===p.user_id;return `<tr class="${open?'ph-open':''}">${sfHrWho(p)}<td class="n" data-l="${e(T('Total','إجمالي الخصم'))}"><bdi>${payrollMoney(sfHrSum(p.lines))}</bdi></td><td class="mid" data-l="${e(T('Reason','السبب'))}">${sfHrReasons(p.lines)||e(T('None','لا يوجد'))}</td><td class="wide"><button type="button" class="ph-btn small" data-hr-open="${e(p.user_id)}" aria-expanded="${open}">${e(open?T('Close','إغلاق'):p.lines.length?T('Edit deductions','تعديل الخصومات'):T('Add deduction','إضافة خصم'))}</button></td></tr>${open?`<tr class="ph-edit"><td colspan="4">${sfHrEditor(p.user_id,p.lines)}</td></tr>`:''}`}).join('');
 // Said early, so that the files do not wait for it after the approval.
 const early=d.password_change?`<div class="ph-msg ph-early" role="status"><span>${e(T('The files hold every salary. Replace the password the company gave you before you download them.','ملفات الشهر فيها رواتب كل الموظفين. غيّر كلمة المرور التي استلمتها من الشركة قبل تنزيلها.'))}</span><button type="button" class="ph-btn small" data-hr-account>${e(T('Change password','تغيير كلمة المرور'))}</button></div>`:'';
 if(d.locked){ // its day 30 has come: nothing changes until the approval
  panel.innerHTML=pick+sfHrSteps(d)+done+early+sfHrMsg('wait',T(`The deductions of this month were locked on ${lockDay}. For a change, ask the administrator. The payroll and attendance files appear here after the approval.`,`أُقفل تعديل خصومات هذا الشهر يوم ${lockDay}. للتعديل تواصل مع المدير. تظهر ملفات الرواتب والحضور هنا بعد اعتماده.`))+sfHrReadOnly(d);return;
 }
 const say=d.finished_at?['ok',T(`The administrator knows that the deductions are complete. You can still change them until the approval, and before ${lockDay}.`,`أُبلغ المدير بانتهاء الخصومات. يمكنك التعديل ما لم يُعتمد الكشف، وقبل يوم ${lockDay}.`)]
  :d.can_finish?['wait',T(`Write the deductions, if any, then tell the administrator that you have finished. They are locked on ${lockDay}. The payroll and attendance files appear here after the approval.`,`سجّل الخصومات إن وجدت، ثم أبلغ المدير بانتهائك. يُقفل التعديل يوم ${lockDay}. تظهر ملفات الرواتب والحضور هنا بعد اعتماد المدير.`)]
  :['wait',T(`Write the deductions, if any. They are locked on ${lockDay}. The button “I have finished the deductions” appears on ${finishDay}.`,`سجّل الخصومات إن وجدت. يُقفل التعديل يوم ${lockDay}. يظهر زر «انتهيت من الخصومات» يوم ${finishDay}.`)];
 panel.innerHTML=pick+sfHrSteps(d)+done+early+sfHrMsg(...say)
  +`<div class="ph-box"><table class="ph-t cards"><thead><tr><th>${e(T('Employee','الموظف'))}</th><th class="n">${e(T('Total','إجمالي الخصم'))}</th><th>${e(T('Reason','السبب'))}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
  +(d.finished_at||!d.can_finish?'':`<div class="ph-act"><button type="button" class="ph-btn go" data-hr-finish>${e(T('I have finished the deductions','انتهيت من الخصومات'))}</button></div>`);
}
const sfHrPeople=people=>sfSortPayrollRows(people.map(p=>({...p,engineerId:'attendance_'+p.user_id,employeeNo:p.employee_no})));
const sfHrWho=p=>`<td class="who"><b><bdi>${escHtml(p.name)}</bdi></b><small>${escHtml([p.employeeNo,p.profession].filter(Boolean).join(sfUiLanguage==='ar'?'، ':', '))}</small></td>`;
// A month that can no longer be changed: only the people who have a deduction, without buttons.
function sfHrReadOnly(d){
 const T=sfHrT,e=escHtml,people=sfHrPeople(d.people.filter(p=>p.lines.length));
 if(!people.length)return `<p class="ph-msg ph-view">${e(T('No deductions in this month.','لا توجد خصومات في هذا الشهر.'))}</p>`;
 return `<div class="ph-box ph-view"><table class="ph-t cards"><caption>${e(T('Deductions','الخصومات')+': '+sfHrSummary())}</caption><thead><tr><th>${e(T('Employee','الموظف'))}</th><th class="n">${e(T('Total','إجمالي الخصم'))}</th><th>${e(T('Reason','السبب'))}</th></tr></thead><tbody>${people.map(p=>`<tr>${sfHrWho(p)}<td class="n" data-l="${e(T('Total','إجمالي الخصم'))}"><bdi>${payrollMoney(sfHrSum(p.lines))}</bdi></td><td class="mid" data-l="${e(T('Reason','السبب'))}">${sfHrReasons(p.lines)}</td></tr>`).join('')}</tbody></table></div>`;
}
// The files are ready but the account still has the office password: the database sends nothing until it is replaced
// (PASSWORD_CHANGE). The form is the one of the payslip page.
function sfHrLocked(panel,pick,d){
 const T=sfHrT,e=escHtml,mark=sfUiLanguage+':'+d.month;
 if(!sfHr.failed&&panel.querySelector('[data-ps-lock]')?.dataset.psLock===mark)return; // keep what is being typed
 sfPayslipStyles();
 panel.innerHTML=pick+sfHrSteps(d)+`<div class="ps-lock" data-ps-lock="${e(mark)}"><h3>${e(T('Change your password first','غيّر كلمة المرور أولًا'))}</h3><p>${e(T(`The files of ${sfHrMonthName(d.month)} are ready. They hold every salary, so first replace the password the company gave you.`,`ملفات ${sfHrMonthName(d.month)} جاهزة، وفيها رواتب كل الموظفين. غيّر كلمة المرور التي استلمتها من الشركة لتنزيلها.`))}</p><div data-ps-password></div><p class="ps-hint">${e(T('Forgot the current password? Ask the administration for a new one, then change it here.','نسيت كلمة المرور الحالية؟ اطلب من الإدارة كلمة جديدة، ثم غيّرها من هنا.'))}</p></div>`+sfHrReadOnly(d);
 void sfPayslipForm(panel);
}
// The reasons of one person's lines; the amounts beside them when there is more than one.
function sfHrReasons(lines){return (lines||[]).map(l=>escHtml(sfHrReason(l))+(lines.length>1?`: <bdi>${payrollMoney(l.amount)}</bdi>`:'')).join('<br>')}
async function sfHrFinish(button){
 if(!(await sfConfirm({title:sfHrT('Tell the administrator that the deductions are complete?','إبلاغ المدير بانتهاء الخصومات؟'),message:sfHrSummary()+'.',ok:sfHrT('Tell the administrator','إبلاغ المدير')})))return;
 button.disabled=true;
 try{await sfHrRpc('sf_payroll_hr_finish',{p_month:sfHr.data.month});sfHr.open='';sfHrRender()}
 catch(error){button.disabled=false;if(sfHrShut(error))return void await sfHrAfterClosed(error);sfNotice(sfHrError(error))}
}
// The locked Excel is packed with the spreadsheet library, loaded when it is first needed.
function sfHrExcelTool(){return window.XLSX?Promise.resolve():new Promise((ok,fail)=>{const s=document.createElement('script');s.src='xlsx-0.20.3.full.min.js';s.onload=()=>ok();s.onerror=()=>fail(Error('xlsx'));document.head.appendChild(s)})}
async function sfHrFile(kind,button){
 const label=button.textContent;button.disabled=true;button.textContent=sfHrT('Preparing…','جارٍ التجهيز…');
 try{
  const {data,error}=await sfDb.rpc('sf_payroll_files',{p_month:sfHr.data.month});if(error)throw error;
  if(!data?.number)throw Error('NUMBER_MISSING'); // never a file without its lock
  const sheet={month:data.month,status:'approved',standardDays:data.standardDays,rows:data.rows};
  if(kind==='xl-pay'){await sfHrExcelTool();sfSaveFile(await sfPayrollExcelFile(sheet,data.number),sfPayrollFileName('كشف رواتب',data.month,'xlsx'))}
  else if(kind==='pdf-pay')sfSaveFile(await sfCompanyPdf(sheet,data.number),sfPayrollFileName('كشف رواتب',data.month,'pdf'));
  else sfSaveFile(await sfAttendancePdf(data,data.number),sfPayrollFileName('حضور',data.month,'pdf'));
 }catch(error){
  console.warn('Payroll file',error?.message);const known=Object.keys(SF_HR_ERRORS).some(k=>String(error?.message||'').includes(k));
  if(/PASSWORD_CHANGE/.test(error?.message||''))void sfHrLoad(sfHr.data?.month); // the office reset it meanwhile: show the form
  sfNotice(known?sfHrError(error):sfHrT('The file could not be prepared. Check the connection, then try again.','تعذر تجهيز الملف. تحقق من الاتصال ثم أعد المحاولة.'));
 }finally{button.disabled=false;button.textContent=label}
}

// ── The administrator's side, on the payroll page ──
// A month of the round: its deductions come from HR's list, not from a typed total.
const sfPayrollHrRound=sheet=>!!sheet&&String(sheet.month||'')>=SF_HR_FIRST_MONTH;
const sfPayrollHrRow=r=>sfPayrollHrRound(sfCurrentPayroll)&&String(r.engineerId||'').startsWith('attendance_');
const sfPayrollHrCurrent=sheet=>!!sfHr.data&&sfHr.data.month===sheet?.month;
async function sfPayrollHrLoad(month){await sfHrRpc('sf_payroll_hr_month',{p_month:month})}
function sfPayrollHrApply(sheet){
 if(!sfPayrollHrCurrent(sheet))return;
 const by=new Map(sfHr.data.people.map(p=>['attendance_'+p.user_id,p.lines]));
 for(const r of sheet.rows){if(!String(r.engineerId||'').startsWith('attendance_'))continue;const lines=by.get(r.engineerId)||[];r.deductionLines=lines.map(({id,amount,kind,reason})=>({id,amount,kind,reason}));r.deductions=sfHrSum(lines)}
}
// A saved draft is opened without a new calculation: bring the month's deductions once, then show them (see the render below).
let sfPayrollHrBusy='';
async function sfPayrollHrEnsure(){
 const sheet=sfCurrentPayroll;if(!sfHasAccess('payroll')||!sfPayrollVisible()||!sfPayrollHrRound(sheet)||sheet.status==='approved'||sfPayrollHrCurrent(sheet)||sfPayrollHrBusy===sheet.month||sfHr.failed)return;
 sfPayrollHrBusy=sheet.month;
 try{await sfPayrollHrLoad(sheet.month)}catch(error){console.warn('Payroll deductions',error?.message);sfHr.failed=true}
 sfPayrollHrBusy='';payrollRenderRows();
}
// Deductions of somebody who is not on the general sheet would be lost silently.
function sfPayrollHrMissing(sheet){if(sheet.projectId||!sfPayrollHrCurrent(sheet))return [];const on=new Set(sheet.rows.map(r=>r.engineerId));return sfHr.data.people.filter(p=>p.lines.length&&!on.has('attendance_'+p.user_id)).map(p=>p.name)}
// Why the month cannot be approved, or ''.
function sfPayrollHrStop(sheet){
 const comma=sfUiLanguage==='ar'?'، ':', ',over=sheet.rows.filter(r=>sfNum(r.deductions)>payrollCalcRow(r).gross+0.005).map(r=>r.name),missing=sfPayrollHrMissing(sheet);
 if(over.length)return sfHrT(`Cannot approve: the deductions are more than the earnings of ${over.join(comma)}. Correct the deduction, then approve again.`,`لا يمكن الاعتماد: الخصومات أكبر من المستحقات لدى ${over.join(comma)}. عدّل الخصم ثم اعتمد مرة أخرى.`);
 if(missing.length)return sfHrT(`Cannot approve: there are deductions for ${missing.join(comma)}, who is not on the sheet. Add the employee or ask HR to delete the deduction.`,`لا يمكن الاعتماد: توجد خصومات على ${missing.join(comma)} وليس في الكشف. أضف الموظف أو اطلب من الموارد البشرية حذف الخصم.`);
 return '';
}
const sfPayrollHrQuestion=sheet=>sfHrT(`Approve the timesheet and payroll of ${sfHrMonthName(sheet.month)}?`,`اعتماد تايم شيت ورواتب ${sfHrMonthName(sheet.month)}؟`);
function sfPayrollHrConsequence(sheet){
 const out=sfHrPayslipOut(sheet.month);
 return (sfHr.data?.finished_at||sfHr.data?.locked?'':sfHrT('HR has not confirmed that the deductions are complete, and none can be added after the approval. ','الموارد البشرية لم تؤكد انتهاء الخصومات، ولن تُضاف خصومات بعد الاعتماد. '))
  +sfHrT(`HR can then download the payroll and attendance files, and each employee sees the payslip ${out?`on ${out}`:'at once'}.`,`بعد الاعتماد يستطيع مسؤول الموارد البشرية تنزيل ملفات الرواتب والحضور، ويظهر لكل موظف كشف راتبه ${out?`يوم ${out}`:'فورًا'}.`);
}
// Just before the approval is saved: stop new deductions, and make sure that what was reviewed is what is recorded.
async function sfPayrollHrHold(sheet){
 const seen=sfCanon(sheet.rows.map(r=>[r.engineerId,r.deductionLines||[]]));
 try{await sfHrRpc('sf_payroll_month_hold',{p_month:sheet.month,p_on:true})}catch(error){sfPayrollApproveNotice(sfHrT('Not approved: the deductions could not be confirmed. Check the connection, then try again.','لم يتم الاعتماد: تعذر تأكيد الخصومات. تحقق من الاتصال ثم أعد المحاولة.'));return false}
 sfPayrollHrApply(sheet);
 if(sfCurrentPayroll===sheet&&sfCanon(sheet.rows.map(r=>[r.engineerId,r.deductionLines||[]]))===seen&&!sfPayrollHrMissing(sheet).length)return true;
 await sfPayrollHrRelease(sheet);payrollRenderRows();
 sfPayrollApproveNotice(sfHrT('Not approved: the deductions changed while you were reviewing. Check the figures, then approve again.','لم يتم الاعتماد: تغيّرت الخصومات أثناء المراجعة. راجع القيم ثم اعتمد مرة أخرى.'));return false;
}
async function sfPayrollHrRelease(sheet){try{await sfDb.rpc('sf_payroll_month_hold',{p_month:sheet.month,p_on:false})}catch(error){console.warn('Payroll hold',error?.message)}}
function sfPayrollHrNote(sheet){
 if(sheet.status==='approved'&&sfPendingKeys().includes('sfPayrollSheets'))return ['bad',sfHrT('The approval is not saved yet. Keep this page open and check the connection.','لم يُحفظ الاعتماد بعد. أبقِ هذه الصفحة مفتوحة وتحقق من الاتصال.')];
 if(sheet.status==='approved'){const out=sfHrPayslipOut(sheet.month);return ['ok',sfHrT(`Approved and locked. HR can download the files, and each employee ${out?`sees the payslip on ${out}`:'can see the payslip now'}.`,`الكشف معتمد ومقفل، والملفات متاحة للموارد البشرية. ${out?`يظهر كشف الراتب لكل موظف يوم ${out}`:'كشف الراتب متاح الآن لكل موظف'}.`)]}
 if(sfHr.failed)return ['bad',sfHrT('The HR deductions could not be loaded. Press “Refresh payroll”.','تعذر تحميل خصومات الموارد البشرية. اضغط «تحديث الحساب من الحضور».')];
 if(!sfPayrollHrCurrent(sheet))return ['',sfHrT('Loading the HR deductions…','جارٍ تحميل خصومات الموارد البشرية…')];
 const stop=sfPayrollHrStop(sheet);if(stop)return ['bad',stop];
 if(sfHr.data.finished_at)return ['ok',sfHrT(`HR has finished the deductions: ${sfHrSummary()}.`,`انتهت الموارد البشرية من الخصومات: ${sfHrSummary()}.`)];
 if(sfHr.data.locked)return ['ok',sfHrT(`HR can no longer change the deductions since ${sfHrDay(sfHr.data.lock_day)}: ${sfHrSummary()}. You still can, until the approval.`,`أُقفلت الخصومات على الموارد البشرية يوم ${sfHrDay(sfHr.data.lock_day)}: ${sfHrSummary()}. يمكنك التعديل حتى الاعتماد.`)];
 if(!sfHr.data.hr?.length)return ['wait',sfHrT(`Nobody has the “Payroll deductions” permission yet. Give it on Users & Permissions. Recorded so far: ${sfHrSummary()}.`,`لم تُمنح صلاحية «خصومات الرواتب» لأحد بعد. فعّلها من «المستخدمون والصلاحيات». المسجل حتى الآن: ${sfHrSummary()}.`)];
 return ['wait',sfHrT(`HR has not confirmed that the deductions are complete. Recorded so far: ${sfHrSummary()}.`,`لم تؤكد الموارد البشرية انتهاء الخصومات بعد. المسجل حتى الآن: ${sfHrSummary()}.`)];
}
const sfPayrollHrRenderBase=payrollRenderRows;
payrollRenderRows=function(){
 const sheet=sfCurrentPayroll;if(sfPayrollHrRound(sheet)&&sheet.status!=='approved')sfPayrollHrApply(sheet); // a draft always shows HR's list as it is now
 sfPayrollHrRenderBase();const note=document.getElementById('payroll-hr-note'),file=document.getElementById('payroll-attendance-file');if(!note||!sheet)return;
 file.hidden=!(sheet.status==='approved'&&!sheet.projectId);
 note.hidden=!sfPayrollHrRound(sheet);if(note.hidden)return;
 const [kind,text]=sfPayrollHrNote(sheet);note.className='ph-msg '+kind;note.textContent=text;void sfPayrollHrEnsure();
};
// Each deduction with its reason in the opened row; the form while the sheet is a draft.
function sfPayrollHrDetail(r){
 const lines=r.deductionLines||[],title=`<h4>${escHtml(sfHrT('Deductions','الخصومات'))}</h4>`;
 if(sfCurrentPayroll.status!=='approved')return sfPayrollHrCurrent(sfCurrentPayroll)?title+sfHrEditor(r.engineerId.slice(11),lines):'';
 return lines.length?title+`<ul class="ph-lines">${lines.map(l=>`<li><b dir="ltr">${payrollMoney(l.amount)}</b><span>${escHtml(sfHrReason(l))}</span></li>`).join('')}</ul>`:'';
}

// ── Shell: sidebar entry, access, navigation, language ──
sfUnifiedAllowed=function(route){return route==='payrollhr'?sfHrAllowed():sfHrBaseAllowed(route)};
showTab=function(name,button){
 const panel=document.getElementById('sf-payrollhr-panel');
 if(name!=='payrollhr'){
  if(panel)panel.hidden=true;
  // Coming back to the payroll page asks HR's list again.
  if(name==='payroll'&&sfUnifiedRoute!=='payroll'){sfHrCallNo++;sfHr=sfHrEmpty()}
  return sfHrBaseShow(name,button);
 }
 if(!sfAuthReady)return sfHrBaseShow(name,button);
 if(!sfUnifiedAllowed('payrollhr'))return sfHrBaseShow(sfUnifiedHome());
 for(const tab of sfUnifiedNativeTabs){const el=document.getElementById('tab-'+tab);if(el)el.style.display='none'}
 for(const id of ['sf-unified-panel','sf-equipment-panel','sf-documents-panel','sf-users-panel','sf-leave-panel','sf-library-panel','sf-followup-panel','sf-po-panel','sf-payslip-panel']){const el=document.getElementById(id);if(el)el.hidden=true}
 document.getElementById('command-primary-action').hidden=true;panel.hidden=false;
 sfUnifiedRoute='payrollhr';sfUnifiedDesired='payrollhr';document.body.dataset.module='payrollhr';
 document.querySelectorAll('.side-nav-btn[data-module]').forEach(el=>el.classList.toggle('active',el.dataset.module==='payrollhr'));
 document.querySelectorAll('.tab-btn').forEach(el=>el.classList.remove('active'));
 sfHr.open='';sfHr.changed=false;sfHrRender();void sfHrLoad(sfHr.data?.month);
 history.replaceState(null,'','#payrollhr');localStorage.setItem('sfLastModule','payrollhr');
 closeSidebar();window.scrollTo({top:0,behavior:'smooth'});sfUnifiedApplyAccess();
};
// Signing out leaves nothing on the page or in memory.
sfLockApp=function(clear){sfHrCallNo++;sfHr=sfHrEmpty();const p=document.getElementById('sf-payrollhr-panel');if(p){p.hidden=true;p.innerHTML=''}sfHrBaseLock(clear)};
sfSetInterfaceLanguage=function(lang,persist=true){sfHrBaseLanguage(lang,persist);if(sfUnifiedRoute==='payrollhr')sfHrRender();else if(sfUnifiedRoute==='payroll'&&sfCurrentPayroll)payrollRenderRows()};
document.addEventListener('click',event=>{
 const b=event.target.closest?.('button');if(!b||!b.closest('#sf-payrollhr-panel,#tab-payroll'))return;const d=b.dataset;
 if(d.hrRemove)return void sfHrRemove(d.hrRemove,b);
 if(d.hrOpen){sfHr.open=sfHr.open===d.hrOpen?'':d.hrOpen;sfHrRender();document.querySelector(sfHr.open?'.ph-form input[name="amount"]':`[data-hr-open="${d.hrOpen}"]`)?.focus();return}
 if(d.hrFile)return void sfHrFile(d.hrFile,b);
 if('hrFinish' in d)return void sfHrFinish(b);
 if('hrAccount' in d)return void window.sfOpenMyAccount?.();
 if('psFormRetry' in d)return void sfPayslipForm(document.getElementById('sf-payrollhr-panel'));
 if('hrRetry' in d){sfHr.failed=false;sfHrRender();void sfHrLoad()}
});
// The password was changed here or in "My account": ask again and open the files.
document.addEventListener('sf-password-changed',()=>{if(sfUnifiedRoute!=='payrollhr'||!sfHr.data?.password_change)return;sfHr.changed=true;void sfHrLoad(sfHr.data.month)});
// Coming back to the tab: the month may have been approved, or the password changed, meanwhile. Not while a deduction is being written.
window.addEventListener('focus',()=>{if(sfUnifiedRoute==='payrollhr'&&sfHr.data&&(!sfHr.data.closed||sfHr.data.password_change)&&!sfHr.open)void sfHrLoad(sfHr.data.month)});
document.addEventListener('submit',event=>{const form=event.target.closest?.('.ph-form');if(!form)return;event.preventDefault();void sfHrAdd(form)});
document.addEventListener('change',event=>{
 if(event.target?.matches?.('#sf-payrollhr-panel [data-hr-month]')){sfHr.open='';void sfHrLoad(event.target.value);return}
 // Insurance has its own column in the sheet and needs no written reason.
 if(event.target?.name==='kind'&&event.target.form?.classList.contains('ph-form')){const reason=event.target.form.elements.reason,on=event.target.value==='insurance';reason.disabled=on;if(on)reason.value=''}
});
