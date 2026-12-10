// SKY FIELD "My account": every signed-in user changes their own password; employees who sign in with an employee
// code confirm their reminder e-mail (used for password resets and SEC card reminders) with a one-time link.
// Server side: supabase/functions/my-account and supabase/attendance/36-email-confirmation.sql.
(function(){
 'use strict';
 const L=(en,ar)=>typeof sfLang==='function'?sfLang(en,ar):en;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const CODE_DOMAIN='@engineers.skyfield.invalid';
 const isCodeAccount=user=>String(user?.email||'').toLowerCase().endsWith(CODE_DOMAIN);
 const digits=s=>String(s||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
 const EMAIL=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
 const redirect=()=>/^https?:$/.test(location.protocol)?location.origin+location.pathname:'';

 // The password rule the server keeps: employee-code accounts digits only (8+), others 8+ characters.
 function passwordProblem(user,next,confirm){
  if(isCodeAccount(user)&&!/^[0-9]{8,}$/.test(next))return L('Employee-code accounts use digits only (8 or more).','حسابات كود الموظف: أرقام فقط (8 أو أكثر).');
  if(next.length<8)return L('The new password needs at least 8 characters.','كلمة المرور الجديدة 8 أحرف على الأقل.');
  if(next.length>72)return L('The new password is too long.','كلمة المرور الجديدة طويلة جدًا.');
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

 function emailStatus(m){
  if(!m?.contact_email)return {cls:'none',text:L('No email yet','لا يوجد بريد بعد')};
  return m.contact_email_verified_at?{cls:'ok',text:L('Confirmed','مؤكد')}:{cls:'warn',text:L('Not confirmed','غير مؤكد')};
 }

 async function openMyAccount(){
  if(typeof sfDb==='undefined'||!sfDb)return;
  const user=(await sfDb.auth.getUser()).data?.user;if(!user)return;
  const {data:member}=await sfDb.from('sf_daily_members').select('name,engineer_id,employee_no,contact_email,contact_email_verified_at,is_active').eq('user_id',user.id).maybeSingle();
  const code=isCodeAccount(user),status=emailStatus(member);
  const login=code?user.email.slice(0,-CODE_DOMAIN.length):user.email;
  const dlg=document.createElement('dialog');dlg.className='sf-dialog sf-my-account';dlg.dir=(typeof sfUiLanguage!=='undefined'&&sfUiLanguage==='ar')?'rtl':'ltr';
  dlg.innerHTML=`<div class="sf-dialog-form">
   <h3>${esc(L('My account','حسابي'))}</h3>
   <dl class="sfma-facts"><dt>${esc(L('Name','الاسم'))}</dt><dd><bdi>${esc(member?.name||user.email)}</bdi></dd>
    <dt>${esc(code?L('Login code','كود الدخول'):L('Login email','بريد الدخول'))}</dt><dd dir="ltr">${esc(login)}</dd>
    ${member&&(member.employee_no||code)?`<dt>${esc(L('Employee no.','الرقم الوظيفي'))}</dt><dd dir="ltr">${esc(member.employee_no||member.engineer_id)}</dd>`:''}</dl>
   <form class="sfma-section" id="sfma-password" novalidate>
    <h4>${esc(L('Change password','تغيير كلمة المرور'))}</h4>
    <label>${esc(L('Current password','كلمة المرور الحالية'))}<input name="current" type="password" autocomplete="current-password" required></label>
    <label>${esc(L('New password','كلمة المرور الجديدة'))}<input name="next" type="password" autocomplete="new-password" required${code?' inputmode="numeric"':''} placeholder="${esc(code?L('Digits only, 8 or more','أرقام فقط، 8 أو أكثر'):L('8 characters or more','8 أحرف أو أكثر'))}"></label>
    <label>${esc(L('Repeat the new password','أعد كتابة كلمة المرور الجديدة'))}<input name="confirm" type="password" autocomplete="new-password" required${code?' inputmode="numeric"':''}></label>
    <p class="sf-dialog-error" role="alert" hidden></p><p class="sfma-done" role="status" hidden></p>
    <div class="sf-dialog-actions"><button type="submit" class="btn-primary">${esc(L('Change password','تغيير كلمة المرور'))}</button></div>
   </form>
   <form class="sfma-section" id="sfma-email" novalidate>
    <h4>${esc(L('My email','بريدي الإلكتروني'))}</h4>
    ${code&&member?.is_active?`<p class="sf-dialog-note">${esc(L('Used for password resets and SEC card reminders. A link is sent to confirm it.','يُستخدم لاستعادة كلمة المرور وتذكير بطاقة SEC، ويصلك رابط لتأكيده.'))}</p>
    <p class="sfma-status"><span class="sfma-badge ${status.cls}">${esc(status.text)}</span>${member.contact_email?` <bdi dir="ltr">${esc(member.contact_email)}</bdi>`:''}</p>
    <label>${esc(L('Email address','البريد الإلكتروني'))}<input name="email" type="email" dir="ltr" maxlength="254" autocomplete="email" value="${esc(member.contact_email||'')}" required></label>
    <p class="sf-dialog-error" role="alert" hidden></p><p class="sfma-done" role="status" hidden></p>
    <div class="sf-dialog-actions"><button type="submit" class="btn-primary">${esc(L('Send confirmation link','إرسال رابط التأكيد'))}</button></div>`
    :`<p class="sfma-status"><span class="sfma-badge ok">${esc(L('Confirmed','مؤكد'))}</span> <bdi dir="ltr">${esc(user.email)}</bdi></p>
    <p class="sf-dialog-note">${esc(code?L('Your account is not active for email reminders. Ask the administrator.','حسابك غير مفعّل لتذكيرات البريد. تواصل مع الإدارة.'):L('You sign in with this email, so password reset links come here.','تدخل بهذا البريد، فرابط استعادة كلمة المرور يصل إليه.'))}</p>`}
   </form>
   <div class="sf-dialog-actions"><button type="button" class="btn-outline" data-sfma-close>${esc(L('Close','إغلاق'))}</button></div>
  </div>`;
  document.body.appendChild(dlg);
  const close=()=>{try{dlg.close()}catch(_){}dlg.remove()};
  dlg.addEventListener('cancel',e=>{e.preventDefault();close()});
  dlg.querySelector('[data-sfma-close]').onclick=close;
  const say=(form,error,done)=>{const e=form.querySelector('.sf-dialog-error'),d=form.querySelector('.sfma-done');e.textContent=error||'';e.hidden=!error;d.textContent=done||'';d.hidden=!done};
  const busy=(form,on)=>form.querySelectorAll('button,input').forEach(x=>x.disabled=on);

  const pw=dlg.querySelector('#sfma-password');
  pw.onsubmit=async e=>{
   e.preventDefault();say(pw);
   const norm=code?digits:v=>String(v||'');const current=norm(pw.elements.current.value),next=norm(pw.elements.next.value),confirm=norm(pw.elements.confirm.value);
   if(!current)return say(pw,L('Write your current password.','اكتب كلمة المرور الحالية.'));
   const problem=passwordProblem(user,next,confirm);if(problem)return say(pw,problem);
   if(next===current)return say(pw,L('The new password is the same as the current one.','كلمة المرور الجديدة هي نفس الحالية.'));
   busy(pw,true);
   try{
    if(!(await currentPasswordOk(user,current)))return say(pw,L('The current password is not correct.','كلمة المرور الحالية غير صحيحة.'));
    const {error}=await sfDb.auth.updateUser({password:next});if(error)throw error;
    pw.reset();say(pw,'',L('Password changed. Use the new one next time you sign in.','تم تغيير كلمة المرور. استخدم الجديدة في المرة القادمة.'));
   }catch(error){say(pw,L('The password was not changed: ','لم تتغير كلمة المرور: ')+(error?.message||error))}
   finally{busy(pw,false)}
  };

  const em=dlg.querySelector('#sfma-email');
  if(em.elements.email)em.onsubmit=async e=>{
   e.preventDefault();say(em);
   const email=String(em.elements.email.value||'').trim().toLowerCase();
   if(!EMAIL.test(email)||email.endsWith(CODE_DOMAIN))return say(em,L('Write a valid email address.','اكتب بريدًا إلكترونيًا صحيحًا.'));
   busy(em,true);
   try{
    const {data,error}=await sfDb.functions.invoke('my-account',{body:{action:'send-confirm',email,redirect:redirect()}});
    const s=data?.status||(error?'ERROR':'');
    const text={SENT:['',L(`A confirmation link was sent to ${email}. Open it within 1 hour.`,`أُرسل رابط التأكيد إلى ${email}. افتحه خلال ساعة.`)],
     LIMITED:[L('Too many links in the last hour. Try again later.','طلبات كثيرة خلال الساعة الأخيرة. حاول لاحقًا.')],
     EMAIL_INVALID:[L('Write a valid email address.','اكتب بريدًا إلكترونيًا صحيحًا.')],
     MAIL_NOT_CONFIGURED:[L('Email sending is not set up yet. Ask the administrator.','إرسال البريد غير مُعد بعد. تواصل مع الإدارة.')]}[s]
     ||[L('The link could not be sent. Try again or ask the administrator.','تعذر إرسال الرابط. حاول مرة أخرى أو تواصل مع الإدارة.')];
    say(em,text[0],text[1]);
   }finally{busy(em,false)}
  };
  if(typeof dlg.showModal==='function')dlg.showModal();else dlg.setAttribute('open','');
 }

 // Opening the e-mailed link: ?confirm_email=<token> → confirm, tell the user, and clean the address bar.
 async function confirmFromLink(){
  const params=new URLSearchParams(location.search),token=params.get('confirm_email');
  if(!token)return;
  params.delete('confirm_email');history.replaceState(null,'',location.pathname+(params.toString()?'?'+params:'')+location.hash);
  let status='ERROR';
  try{const {data}=await sfDb.functions.invoke('my-account',{body:{action:'confirm',token}});status=data?.status||'ERROR'}catch(_){}
  const msg={OK:L('Your email is confirmed. Thank you.','تم تأكيد بريدك الإلكتروني. شكرًا.'),
   USED:L('This link was already used. Your email is confirmed if you opened it before.','هذا الرابط استُخدم من قبل.'),
   EXPIRED:L('This link has expired. Send a new one from My account.','انتهت صلاحية الرابط. أرسل رابطًا جديدًا من «حسابي».')}[status]
   ||L('This confirmation link is not valid. Send a new one from My account.','رابط التأكيد غير صالح. أرسل رابطًا جديدًا من «حسابي».');
  if(typeof sfNotice==='function')sfNotice(msg);else alert(msg);
 }

 function addButton(){
  const box=document.getElementById('side-account');if(!box||box.querySelector('.side-myaccount-btn'))return;
  const b=document.createElement('button');b.type='button';b.className='side-myaccount-btn';b.textContent=L('My account','حسابي');
  b.onclick=()=>{if(typeof closeSidebar==='function')closeSidebar();openMyAccount()};
  const logout=box.querySelector('.side-logout-btn');box.insertBefore(b,logout||null);
 }

 const css=document.createElement('style');css.textContent=`
 .side-myaccount-btn{width:100%;margin-top:8px;border:1px solid rgba(255,255,255,.16);border-radius:7px;background:rgba(255,255,255,.06);color:#fff;padding:7px;font:600 11px 'Inter','Tajawal',sans-serif;cursor:pointer}
 .side-myaccount-btn:hover{background:rgba(255,255,255,.14)}
 .sf-my-account{width:min(480px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto}
 .sf-my-account .sfma-facts{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:13px}
 .sf-my-account .sfma-facts dt{color:var(--gray-500,#64748b);font-weight:600}.sf-my-account .sfma-facts dd{margin:0;min-width:0;overflow-wrap:anywhere}
 .sf-my-account .sfma-section{display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--gray-200,#e2e8f0);padding-top:12px}
 .sf-my-account h4{margin:0;font-size:14px;color:var(--navy,#17304c)}
 .sf-my-account .sfma-status{margin:0;font-size:13px;display:flex;flex-wrap:wrap;align-items:center;gap:6px}
 .sfma-badge{display:inline-block;border-radius:999px;padding:2px 9px;font-size:11.5px;font-weight:700}
 .sfma-badge.ok{background:#e7f6ec;color:#166534}.sfma-badge.warn{background:#fff4e5;color:#9a4b00}.sfma-badge.none{background:#f1f5f9;color:#475569}
 .sfma-done{margin:0;padding:8px 10px;border-radius:8px;background:#ecfdf3;color:#166534;font-size:12.5px;font-weight:600}`;
 document.head.appendChild(css);

 // The button follows the page language (the switch changes the page direction).
 const relabel=()=>{const b=document.querySelector('.side-myaccount-btn');if(b)b.textContent=L('My account','حسابي')};
 const boot=()=>{addButton();if(typeof MutationObserver==='function')new MutationObserver(relabel).observe(document.documentElement,{attributes:true,attributeFilter:['lang','dir']});
  if(typeof sfDb!=='undefined'&&sfDb)confirmFromLink();};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
 window.sfOpenMyAccount=openMyAccount;
 window.sfMyAccountPasswordProblem=passwordProblem; // for tests
})();
