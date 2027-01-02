// SKY FIELD "My account": every signed-in user changes their own password. No e-mail confirmation is asked
// (12 Dec 2026: the company domain cannot send through Resend yet). The same form is used on the payslip page.
(function(){
 'use strict';
 const L=(en,ar)=>typeof sfLang==='function'?sfLang(en,ar):en;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const CODE_DOMAIN='@engineers.skyfield.invalid';
 const isCodeAccount=user=>String(user?.email||'').toLowerCase().endsWith(CODE_DOMAIN);
 const digits=s=>String(s||'').replace(/[٠-٩۰-۹]/g,d=>d.charCodeAt(0)&15);
 // Digits or letters in a row, a short pattern repeated, "password" or the company name with a number, or the employee's own number.
 function easyPassword(next,own){
  const low=next.toLowerCase();
  return ['01234567890123456789','98765432109876543210','abcdefghijklmnopqrstuvwxyz','qwertyuiop'].some(row=>row.includes(low))||/^(.{1,4})\1+$/.test(low)||/^(password|skyfield)[^a-z]*$/.test(low)||own.some(x=>x&&String(x).length>=4&&next.includes(String(x)));
 }
 // One rule for every account: letters, digits or both, 8 or more.
 function passwordProblem(user,next,confirm,member){
  if(next.length<8)return L('The new password needs at least 8 letters or digits.','كلمة المرور الجديدة 8 خانات على الأقل، حروف أو أرقام.');
  if(next.length>72)return L('The new password is too long.','كلمة المرور الجديدة طويلة جدًا.');
  if(easyPassword(next,[isCodeAccount(user)?user.email.slice(0,-CODE_DOMAIN.length):'',member?.employee_no,member?.engineer_id]))
   return L('This password is easy to guess. Do not use letters or numbers in a row or repeated, the company name or your employee number.','كلمة المرور سهلة التخمين. لا تستخدم حروفًا أو أرقامًا متتالية أو مكررة، ولا اسم الشركة أو رقمك الوظيفي.');
  if(next!==confirm)return L('The two new passwords do not match.','كلمتا المرور الجديدتان غير متطابقتين.');
  return '';
 }

 // The current password is checked with a separate client that keeps nothing, so the open session is not replaced.
 async function currentPasswordOk(user,password){
  if(!window.supabase||typeof SUPABASE_URL==='undefined')return true;
  const probe=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'sf-password-check'}});
  const {data,error}=await probe.auth.signInWithPassword({email:user.email,password});
  if(data?.session)try{await probe.auth.signOut({scope:'local'})}catch(_){}
  return !error;
 }

 const memberOf=async user=>(await sfDb.from('sf_daily_members').select('name,engineer_id,employee_no').eq('user_id',user.id).maybeSingle()).data;

 // The change-password form. After a change the page is told, so a payslip waiting for it opens.
 function mountPasswordForm(box,user,member){
  const code=isCodeAccount(user);
  box.innerHTML=`<form class="sfma-section" id="sfma-password" novalidate>
    <h4>${esc(L('Change password','تغيير كلمة المرور'))}</h4>
    <label>${esc(L('Current password','كلمة المرور الحالية'))}<input name="current" type="password" autocomplete="current-password" required dir="ltr"></label>
    <label>${esc(L('New password','كلمة المرور الجديدة'))}<input name="next" type="password" autocomplete="new-password" required dir="ltr" placeholder="${esc(L('Letters or digits, 8 or more','حروف أو أرقام، 8 أو أكثر'))}"></label>
    <label>${esc(L('Repeat the new password','أعد كتابة كلمة المرور الجديدة'))}<input name="confirm" type="password" autocomplete="new-password" required dir="ltr"></label>
    <p class="sf-dialog-error" role="alert" hidden></p><p class="sfma-done" role="status" hidden></p>
    <div class="sf-dialog-actions"><button type="submit" class="btn-primary">${esc(L('Change password','تغيير كلمة المرور'))}</button></div>
   </form>`;
  const pw=box.querySelector('form'),say=(error,done)=>{const e=pw.querySelector('.sf-dialog-error'),d=pw.querySelector('.sfma-done');e.textContent=error||'';e.hidden=!error;d.textContent=done||'';d.hidden=!done};
  const busy=on=>pw.querySelectorAll('button,input').forEach(x=>x.disabled=on);
  pw.onsubmit=async e=>{
   e.preventDefault();say();
   const norm=code?digits:v=>String(v||'');const current=norm(pw.elements.current.value),next=norm(pw.elements.next.value),confirm=norm(pw.elements.confirm.value);
   if(!current)return say(L('Write your current password.','اكتب كلمة المرور الحالية.'));
   const problem=passwordProblem(user,next,confirm,member);if(problem)return say(problem);
   if(next===current)return say(L('The new password is the same as the current one.','كلمة المرور الجديدة هي نفس الحالية.'));
   busy(true);
   try{
    if(!(await currentPasswordOk(user,current)))return say(L('The current password is not correct.','كلمة المرور الحالية غير صحيحة.'));
    const {error}=await sfDb.auth.updateUser({password:next});if(error)throw error;
    pw.reset();say('',L('Password changed. Use the new one next time you sign in.','تم تغيير كلمة المرور. استخدم الجديدة في المرة القادمة.'));
    document.dispatchEvent(new CustomEvent('sf-password-changed'));
   }catch(error){say(L('The password was not changed: ','لم تتغير كلمة المرور: ')+(error?.message||error))}
   finally{busy(false)}
  };
 }
 // For another page: the form for the signed-in user; false when there is no one signed in.
 async function passwordFormInto(box){
  const user=(await sfDb.auth.getUser()).data?.user;if(!user)return false;
  const member=await memberOf(user);if(!box.isConnected)return false;
  mountPasswordForm(box,user,member);return true;
 }

 async function openMyAccount(){
  if(typeof sfDb==='undefined'||!sfDb)return;
  const user=(await sfDb.auth.getUser()).data?.user;if(!user)return;
  const member=await memberOf(user);
  const code=isCodeAccount(user);
  const login=code?user.email.slice(0,-CODE_DOMAIN.length):user.email;
  const dlg=document.createElement('dialog');dlg.className='sf-dialog sf-my-account';dlg.dir=(typeof sfUiLanguage!=='undefined'&&sfUiLanguage==='ar')?'rtl':'ltr';
  dlg.innerHTML=`<div class="sf-dialog-form">
   <h3>${esc(L('My account','حسابي'))}</h3>
   <dl class="sfma-facts"><dt>${esc(L('Name','الاسم'))}</dt><dd><bdi>${esc(member?.name||user.email)}</bdi></dd>
    <dt>${esc(code?L('Login code','كود الدخول'):L('Login email','بريد الدخول'))}</dt><dd dir="ltr">${esc(login)}</dd>
    ${member&&(member.employee_no||code)?`<dt>${esc(L('Employee no.','الرقم الوظيفي'))}</dt><dd dir="ltr">${esc(member.employee_no||member.engineer_id)}</dd>`:''}</dl>
   <div data-sfma-password></div>
   <div class="sf-dialog-actions"><button type="button" class="btn-outline" data-sfma-close>${esc(L('Close','إغلاق'))}</button></div>
  </div>`;
  document.body.appendChild(dlg);
  const close=()=>{try{dlg.close()}catch(_){}dlg.remove()};
  dlg.addEventListener('cancel',e=>{e.preventDefault();close()});
  dlg.querySelector('[data-sfma-close]').onclick=close;
  mountPasswordForm(dlg.querySelector('[data-sfma-password]'),user,member);

  if(typeof dlg.showModal==='function')dlg.showModal();else dlg.setAttribute('open','');
 }

 function addButton(){
  const box=document.getElementById('side-account');if(!box||box.querySelector('.side-myaccount-btn'))return;
  const b=document.createElement('button');b.type='button';b.className='side-myaccount-btn';b.textContent=L('My account','حسابي');
  b.onclick=()=>{if(typeof closeSidebar==='function')closeSidebar();openMyAccount()};
  // First line of the menu that opens from the account row (above the language and Log out).
  const menu=document.getElementById('side-account-menu')||box;menu.insertBefore(b,menu.firstChild);
 }

 const css=document.createElement('style');css.textContent=`
 .side-myaccount-btn{width:100%;margin-top:8px;border:1px solid rgba(255,255,255,.16);border-radius:7px;background:rgba(255,255,255,.06);color:#fff;padding:7px;font:600 11px 'Inter','Tajawal',sans-serif;cursor:pointer}
 .side-myaccount-btn:hover{background:rgba(255,255,255,.14)}
 .sf-my-account{width:min(480px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto}
 .sf-my-account .sfma-facts{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:13px}
 .sf-my-account .sfma-facts dt{color:var(--gray-500,#64748b);font-weight:600}.sf-my-account .sfma-facts dd{margin:0;min-width:0;overflow-wrap:anywhere}
 .sf-my-account .sfma-section{display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--gray-200,#e2e8f0);padding-top:12px}
 .sf-my-account h4{margin:0;font-size:14px;color:var(--navy,#17304c)}
 .sfma-done{margin:0;padding:8px 10px;border-radius:8px;background:#ecfdf3;color:#166534;font-size:12.5px;font-weight:600}`;
 document.head.appendChild(css);

 // The button follows the page language (the switch changes the page direction).
 const relabel=()=>{const b=document.querySelector('.side-myaccount-btn');if(b)b.textContent=L('My account','حسابي')};
 const boot=()=>{addButton();if(typeof MutationObserver==='function')new MutationObserver(relabel).observe(document.documentElement,{attributes:true,attributeFilter:['lang','dir']});};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
 window.sfOpenMyAccount=openMyAccount;
 window.sfPasswordFormInto=passwordFormInto;
 window.sfMyAccountPasswordProblem=passwordProblem; // for tests
})();
