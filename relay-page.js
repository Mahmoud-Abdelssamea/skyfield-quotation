'use strict';
// Relay testing page (اختبار الريليهات): an engineer loads the client's final-setting PDF (MiCOM S1 Agile settings
// report), checks the settings read from it, gets the secondary-injection points with the SEC format limits, types the
// measured values (pass / fail shown at once) and downloads the Word test report. Nothing is saved on the server: the
// sheet lives in this browser tab only. Calculations: relay-calc.js. PDF text: pdf.js, loaded only on this page.
let sfRelay=null,sfRelayWanted=location.hash.slice(1)==='relays';
const sfRelayBaseShow=showTab,sfRelayBaseAllowed=sfUnifiedAllowed,sfRelayBaseLock=sfLockApp,sfRelayBaseLanguage=sfSetInterfaceLanguage;
const RL=(en,ar)=>sfUiLanguage==='ar'?ar:en;
const rlEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const rlNum=v=>v==null||v===''||!Number.isFinite(Number(v))?'':String(Math.round(Number(v)*1e4)/1e4);
const RL_PDFJS='pdf-4.10.38.min.mjs',RL_PDFJS_WORKER='pdf.worker-4.10.38.min.mjs';

function sfRelayNew(){
  const today=new Date(),p=n=>String(n).padStart(2,'0');
  sfRelay={fileName:'',settings:null,multiples:'2, 5',measured:{},touched:false,
    info:{date:`${p(today.getDate())}/${p(today.getMonth()+1)}/${today.getFullYear()}`,customer:'SEC',contractor:'',substation:'',contract:'',panel:'',bay:'',feeder:'',drawing:'',
      tester:sfUnifiedProfile?.name||'',testerId:sfUnifiedProfile?.employee_no||'',witness:'',witnessRole:'CSD Engineer',checksDone:false,auxVoltage:'',optoVoltage:'',ratedCurrent:'',frequency:'60 Hz',optos:8,outputs:8,leds:8,remarks:'',
      equipment:{description:'CMC 356',make:'OMICRON',serial:'',calibrated:'',due:''}}};
}
// Settings typed by hand when the PDF is a scan: the usual four stages, to be filled in.
function sfRelayManual(){
  const st=(id,kind,n,curve)=>({id,kind,n,func:'',curve,is:null,tms:curve==='DT'?null:0.1,td:null,delay:curve==='DT'?0:null,dir:'',enabled:true});
  sfRelay.fileName='';sfRelay.settings={model:'',serial:'',description:'',plant:'',settingValues:'Secondary',activeGroup:1,ct:{phasePrimary:null,phaseSecondary:1,efPrimary:null,efSecondary:1},
    stages:[st('I>1','phase',1,'SI'),st('I>3','phase',3,'DT'),st('IN>1','earth',1,'SI'),st('IN>3','earth',3,'DT')],warnings:[],cells:0,manual:true};
  sfRelay.touched=true;sfRelayRender();
}

// ── PDF → text lines (items on the same baseline joined left to right) ──
async function sfRelayPdfText(file){
  const pdfjs=await import(new URL(RL_PDFJS,location.href).href);
  pdfjs.GlobalWorkerOptions.workerSrc=new URL(RL_PDFJS_WORKER,location.href).href;
  const doc=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise,lines=[];
  for(let i=1;i<=doc.numPages;i++){
    const content=await (await doc.getPage(i)).getTextContent(),rows=new Map();
    for(const it of content.items){if(!it.str)continue;const y=Math.round(it.transform[5]);const key=[...rows.keys()].find(k=>Math.abs(k-y)<=2)??y;(rows.get(key)||rows.set(key,[]).get(key)).push(it)}
    for(const y of [...rows.keys()].sort((a,b)=>b-a))lines.push(rows.get(y).sort((a,b)=>a.transform[4]-b.transform[4]).map(t=>t.str).join(' ').replace(/\s+/g,' ').trim());
  }
  return lines.join('\n');
}
async function sfRelayLoadFile(file){
  if(!file)return;
  if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf'){sfNotice(RL('Choose the settings report as a PDF file.','اختر تقرير الإعدادات بصيغة PDF.'));return}
  const box=document.getElementById('rt-drop');if(box)box.dataset.busy='1';
  try{
    const settings=SFRelay.parseSettingsText(await sfRelayPdfText(file));
    sfRelay.fileName=file.name;sfRelay.settings=settings;sfRelay.measured={};sfRelay.touched=true;
    if(settings.description&&!sfRelay.info.feeder)sfRelay.info.feeder=settings.description;
    if(settings.plant&&!sfRelay.info.substation)sfRelay.info.substation=settings.plant;
    if(settings.ct.phaseSecondary&&!sfRelay.info.ratedCurrent)sfRelay.info.ratedCurrent=String(settings.ct.phaseSecondary);
  }catch(error){console.error(error);sfNotice(RL('The PDF could not be read: ','تعذرت قراءة ملف PDF: ')+(error?.message||error))}
  finally{if(box)delete box.dataset.busy}
  sfRelayRender();
}

// ── Results ──
function sfRelayPlan(){
  if(!sfRelay?.settings)return [];
  const multiples=String(sfRelay.multiples).split(/[,،\s]+/).map(Number).filter(m=>m>1&&m<=30);
  return SFRelay.buildPlan(sfRelay.settings,{multiples:multiples.length?multiples:[2]});
}
// Each check is pass when every entered value is inside its window, fail when any is outside, empty when none entered.
function sfRelayResults(plan){
  const m=sfRelay.measured,out={},cells={};
  const group=(key,list)=>{const r=list.map(([v,lim])=>{const j=SFRelay.judge(v,lim);return j});list.forEach(([,,id],i)=>{if(id)cells[id]=r[i]});out[key]=r.includes('fail')?'fail':r.includes('pass')?'pass':''};
  const flag=(key,list)=>{const r=list.map(([v,want])=>!v?'':v===want?'pass':'fail');list.forEach(([,,id],i)=>{cells[id]=r[i]});out[key]=r.includes('fail')?'fail':r.includes('pass')?'pass':''};
  for(const st of plan){
    if(!st.dt)group(`${st.id}.pudo`,st.phases.flatMap(p=>[[m[`${st.id}.pu.${p}`],st.pickup,`${st.id}.pu.${p}`],[m[`${st.id}.do.${p}`],st.dropoff,`${st.id}.do.${p}`]]));
    else flag(`${st.id}.tripnotrip`,st.phases.flatMap(p=>[[m[`${st.id}.trip.${p}`],'Trip',`${st.id}.trip.${p}`],[m[`${st.id}.notrip.${p}`],'No trip',`${st.id}.notrip.${p}`]]));
    st.timing.forEach((tm,i)=>group(`${st.id}.t${i}`,st.phases.map(p=>[m[`${st.id}.t${i}.${p}`],tm.limits,`${st.id}.t${i}.${p}`])));
  }
  return {groups:out,cells};
}

// ── Page ──
function sfRelayStyles(){
  if(document.getElementById('sf-relay-style'))return;
  const s=document.createElement('style');s.id='sf-relay-style';
  s.textContent=`#sf-relay-panel{width:100%;min-width:0;display:flex;flex-direction:column;gap:18px;color:var(--sf-text)}
#sf-relay-panel .rt-step{background:#fff;border:1px solid var(--sf-line);border-radius:12px;padding:18px 20px;min-width:0}
#sf-relay-panel .rt-step>header{display:flex;align-items:baseline;gap:12px;margin-bottom:12px;flex-wrap:wrap}
#sf-relay-panel .rt-step>header b{font-size:12px;font-weight:700;color:#fff;background:var(--sf-navy);width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;flex:none;transform:translateY(-1px)}
#sf-relay-panel .rt-step>header h3{margin:0;font-size:16px;color:var(--sf-navy)}
#sf-relay-panel .rt-step>header p{margin:0;font-size:12.5px;color:var(--sf-muted);flex-basis:100%;padding-inline-start:34px}
#sf-relay-panel .rt-step[aria-disabled="true"]{opacity:.55}
#rt-drop{display:flex;align-items:center;gap:14px;border:1.5px dashed #b8c2d6;border-radius:10px;padding:18px;cursor:pointer;background:#fafbfd;transition:border-color .15s,background .15s}
#rt-drop:hover,#rt-drop.over{border-color:var(--sf-orange);background:#fff7f1}
#rt-drop[data-busy]{pointer-events:none;opacity:.6}
#rt-drop svg{width:34px;height:34px;flex:none;stroke:var(--sf-navy);fill:none;stroke-width:1.6}
#rt-drop strong{display:block;font-size:14px}#rt-drop span{font-size:12.5px;color:var(--sf-muted)}
#sf-relay-panel .rt-link{background:none;border:0;padding:0;color:var(--sf-navy);font:inherit;font-size:12.5px;text-decoration:underline;cursor:pointer}
#sf-relay-panel .rt-file{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;margin-top:12px}
#sf-relay-panel .rt-file span{color:var(--sf-muted)}#sf-relay-panel .rt-file bdi{color:var(--sf-text);font-weight:600}
#sf-relay-panel .rt-warn{margin:10px 0 0;padding:9px 12px;border-radius:8px;background:#fff6e6;color:var(--sf-warn-text);font-size:12.5px;list-style:none}
#sf-relay-panel .rt-warn li+li{margin-top:3px}
#sf-relay-panel .rt-scroll{overflow-x:auto;margin:0 -4px;padding:0 4px}
#sf-relay-panel table{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums}
#sf-relay-panel th{font-size:11.5px;font-weight:600;color:var(--sf-muted);text-align:start;padding:6px 8px;border-bottom:1px solid var(--sf-line);white-space:nowrap}
#sf-relay-panel td{padding:6px 8px;border-bottom:1px solid #eef0f5;vertical-align:middle}
#sf-relay-panel input[type=text],#sf-relay-panel input[type=number],#sf-relay-panel select,#sf-relay-panel textarea{font:inherit;font-size:13px;border:1px solid #cfd6e3;border-radius:7px;padding:6px 8px;background:#fff;color:var(--sf-text);min-width:0}
#sf-relay-panel input:focus-visible,#sf-relay-panel select:focus-visible,#sf-relay-panel textarea:focus-visible,#sf-relay-panel button:focus-visible{outline:2px solid var(--sf-orange);outline-offset:1px}
#sf-relay-panel .rt-settings input[type=number]{width:96px}#sf-relay-panel .rt-settings select{width:170px}
#sf-relay-panel .rt-ct{display:flex;flex-wrap:wrap;gap:10px 18px;margin-top:12px;font-size:12.5px;align-items:center}
#sf-relay-panel .rt-ct label{display:flex;align-items:center;gap:6px;color:var(--sf-muted)}#sf-relay-panel .rt-ct input{width:84px}
#sf-relay-panel .rt-stage{margin-top:16px}#sf-relay-panel .rt-stage:first-of-type{margin-top:0}
#sf-relay-panel .rt-stage h4{margin:0 0 8px;font-size:14px;color:var(--sf-navy);display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}
#sf-relay-panel .rt-stage h4 small{font-size:12px;font-weight:500;color:var(--sf-muted)}
#sf-relay-panel .rt-sub{font-size:12px;font-weight:600;color:var(--sf-muted);margin:12px 0 4px}
#sf-relay-panel .rt-window{white-space:nowrap;color:var(--sf-muted);font-size:12px}
#sf-relay-panel .rt-inject{font-weight:700;color:var(--sf-navy);white-space:nowrap}
/* A measured value sits in a small gauge: the shaded part is the accepted window, the mark is the reading. */
#sf-relay-panel .rt-m{display:inline-flex;flex-direction:column;gap:3px;width:92px}
#sf-relay-panel .rt-m input{width:100%;text-align:center}
#sf-relay-panel .rt-m select{width:100%}
#sf-relay-panel .rt-gauge{position:relative;height:5px;border-radius:3px;background:#edf0f5}
#sf-relay-panel .rt-gauge::before{content:'';position:absolute;inset:0 33.3%;background:#d5e6dc;border-radius:2px}
#sf-relay-panel .rt-gauge i{position:absolute;top:-2px;width:3px;height:9px;border-radius:2px;background:var(--sf-navy);transform:translateX(-50%);display:none}
#sf-relay-panel .rt-m[data-r] .rt-gauge i{display:block}
#sf-relay-panel .rt-m[data-r="pass"] input,#sf-relay-panel .rt-m[data-r="pass"] select{border-color:var(--sf-ok);background:#f2faf5}
#sf-relay-panel .rt-m[data-r="fail"] input,#sf-relay-panel .rt-m[data-r="fail"] select{border-color:var(--sf-alert);background:#fdf3f2}
#sf-relay-panel .rt-m[data-r="fail"] .rt-gauge i{background:var(--sf-alert)}
#sf-relay-panel .rt-res{font-size:12px;font-weight:700;white-space:nowrap}
#sf-relay-panel .rt-res[data-r="pass"]{color:var(--sf-ok-text)}#sf-relay-panel .rt-res[data-r="fail"]{color:var(--sf-alert-text)}#sf-relay-panel .rt-res:not([data-r]){color:#b0b6c3}
#sf-relay-panel .rt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px 14px}
#sf-relay-panel .rt-grid label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--sf-muted);font-weight:600}
#sf-relay-panel .rt-grid .wide{grid-column:1/-1}
#sf-relay-panel .rt-fieldset{border:0;padding:0;margin:14px 0 0}#sf-relay-panel .rt-fieldset legend{font-size:12.5px;font-weight:700;color:var(--sf-navy);padding:0;margin-bottom:8px}
#sf-relay-panel .rt-check{display:flex;align-items:center;gap:8px;margin-top:14px;font-size:13px;cursor:pointer}#sf-relay-panel .rt-check input{width:16px;height:16px;accent-color:var(--sf-navy)}
#sf-relay-panel .rt-actions{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;margin-top:16px}
#sf-relay-panel .rt-tally{font-size:13px;color:var(--sf-muted)}#sf-relay-panel .rt-tally b{color:var(--sf-text)}
#sf-relay-panel .rt-tally .f{color:var(--sf-alert-text)}
#sf-relay-panel .rt-note{font-size:12px;color:var(--sf-muted);margin:8px 0 0}
#sf-relay-panel .rt-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;font-size:12.5px;color:var(--sf-muted)}
@media (max-width:640px){#sf-relay-panel .rt-step{padding:14px}#sf-relay-panel .rt-step>header p{padding-inline-start:0}}
@media (prefers-reduced-motion:reduce){#rt-drop{transition:none}}`;
  document.head.appendChild(s);
}
const RL_CURVES=[['SI','IEC Standard Inverse (SI)'],['VI','IEC Very Inverse (VI)'],['EI','IEC Extremely Inverse (EI)'],['LTI','UK Long Time Inverse'],['DT','Definite Time (DT)'],['ieee','IEEE / US (time by hand)']];
function sfRelayStageRow(st,i){
  const dt=st.curve==='DT',ieee=st.curve==='ieee';
  return `<tr><th scope="row" style="color:var(--sf-navy)"><bdi dir="ltr">${rlEsc(st.id)}</bdi>${st.func?`<div style="font-weight:400;font-size:11px" dir="ltr">${rlEsc(st.func)}</div>`:''}</th>
<td><input type="checkbox" data-rt-stage="${i}" data-f="enabled" ${st.enabled?'checked':''} aria-label="${rlEsc(RL('Test this stage','اختبار هذه المرحلة'))}"></td>
<td><select data-rt-stage="${i}" data-f="curve">${RL_CURVES.map(([v,t])=>`<option value="${v}" ${st.curve===v?'selected':''}>${t}</option>`).join('')}${['unknown','off'].includes(st.curve)?`<option value="${st.curve}" selected>${st.curve==='off'?'Disabled':'?'}</option>`:''}</select></td>
<td><input type="number" step="any" min="0" dir="ltr" data-rt-stage="${i}" data-f="is" value="${rlNum(st.is)}"></td>
<td>${dt?'—':ieee?`<input type="number" step="any" min="0" dir="ltr" data-rt-stage="${i}" data-f="manualTime" value="${rlNum(st.manualTime)}" placeholder="s" title="${rlEsc(RL('Expected time at each test point (s)','الزمن المتوقع بالثانية'))}">`:`<input type="number" step="any" min="0" dir="ltr" data-rt-stage="${i}" data-f="tms" value="${rlNum(st.tms)}">`}</td>
<td>${dt?`<input type="number" step="any" min="0" dir="ltr" data-rt-stage="${i}" data-f="delay" value="${rlNum(st.delay)}">`:'—'}</td></tr>`;
}
// Measured value input with its gauge; kind 'num' or 'trip' (select). id is the measured key.
function sfRelayMeasure(id,limits,r,kind='num',want=''){
  const v=sfRelay.measured[id]??'';
  if(kind==='trip')return `<span class="rt-m" ${r?`data-r="${r}"`:''}><select data-rt-m="${rlEsc(id)}" aria-label="${rlEsc(id)}"><option value=""></option><option ${v==='Trip'?'selected':''}>Trip</option><option ${v==='No trip'?'selected':''}>No trip</option></select></span>`;
  let pos='';if(r&&limits){const span=limits.max-limits.min||1,lo=limits.min-span,p=Math.max(0,Math.min(100,(Number(v)-lo)/(span*3)*100));pos=`style="left:${p.toFixed(1)}%"`}
  return `<span class="rt-m" ${r?`data-r="${r}"`:''}><input type="text" inputmode="decimal" dir="ltr" data-rt-m="${rlEsc(id)}" value="${rlEsc(v)}" aria-label="${rlEsc(id)}" autocomplete="off"><span class="rt-gauge" aria-hidden="true"><i ${pos}></i></span></span>`;
}
const rlWin=l=>l?`<span class="rt-window" dir="ltr">${rlNum(l.min)} – ${rlNum(l.max)}</span>`:'—';
const rlRes=r=>`<span class="rt-res" ${r?`data-r="${r}"`:''}>${r==='pass'?RL('Pass','مطابق'):r==='fail'?RL('Fail','غير مطابق'):'—'}</span>`;
function sfRelaySheet(plan,results){
  if(!plan.length)return `<p class="rt-note">${rlEsc(RL('Turn on at least one stage above to get its test points.','فعّل مرحلة واحدة على الأقل بالأعلى لتظهر نقاط الاختبار.'))}</p>`;
  const R=results.cells,G=results.groups;
  return plan.map(st=>{
    const ph=st.phases,phName=p=>p==='N'?RL('Neutral','الأرضي'):p;
    const title=`<h4><bdi dir="ltr">${rlEsc(st.id)}</bdi> <small dir="ltr">${rlEsc(SFRelay.CURVE_NAME[st.curve]||st.curve)} · Is ${rlNum(st.is)} A${st.dt?` · ${rlNum(st.delay)} s`:st.tms!=null?` · TMS ${rlNum(st.tms)}`:''}</small></h4>`;
    let pick;
    if(!st.dt)pick=`<div class="rt-sub">${rlEsc(RL('Pick-up and drop-off (A) · limits from the SEC format','الالتقاط والارتداد (أمبير) · حدود فورمة SEC'))}</div>
<div class="rt-scroll"><table><thead><tr><th>${rlEsc(RL('Phase','الفاز'))}</th><th>${rlEsc(RL('Pick-up window','نطاق الالتقاط'))}</th><th>${rlEsc(RL('Pick-up','الالتقاط'))}</th><th>${rlEsc(RL('Drop-off window','نطاق الارتداد'))}</th><th>${rlEsc(RL('Drop-off','الارتداد'))}</th></tr></thead><tbody>
${ph.map(p=>`<tr><td><b>${phName(p)}</b></td><td>${rlWin(st.pickup)}</td><td>${sfRelayMeasure(`${st.id}.pu.${p}`,st.pickup,R[`${st.id}.pu.${p}`])}</td><td>${rlWin(st.dropoff)}</td><td>${sfRelayMeasure(`${st.id}.do.${p}`,st.dropoff,R[`${st.id}.do.${p}`])}</td></tr>`).join('')}
</tbody></table></div><p class="rt-note">${rlEsc(RL('Raise the current slowly until the start LED lights (pick-up), then lower it until it resets (drop-off).','ارفع التيار ببطء حتى يضيء مؤشر البدء (التقاط) ثم اخفضه حتى يرجع (ارتداد).'))} ${rlRes(G[`${st.id}.pudo`])}</p>`;
    else pick=`<div class="rt-sub">${rlEsc(RL('Trip / no trip','فصل / عدم فصل'))}</div>
<div class="rt-scroll"><table><thead><tr><th>${rlEsc(RL('Phase','الفاز'))}</th><th>${rlEsc(RL('Inject','حقن'))} <span dir="ltr">1.05 × Is</span></th><th>${rlEsc(RL('Result','النتيجة'))}</th><th>${rlEsc(RL('Inject','حقن'))} <span dir="ltr">0.95 × Is</span></th><th>${rlEsc(RL('Result','النتيجة'))}</th></tr></thead><tbody>
${ph.map(p=>`<tr><td><b>${phName(p)}</b></td><td class="rt-inject" dir="ltr">${rlNum(st.trip)} A → Trip</td><td>${sfRelayMeasure(`${st.id}.trip.${p}`,null,R[`${st.id}.trip.${p}`],'trip')}</td><td class="rt-inject" dir="ltr">${rlNum(st.noTrip)} A → No trip</td><td>${sfRelayMeasure(`${st.id}.notrip.${p}`,null,R[`${st.id}.notrip.${p}`],'trip')}</td></tr>`).join('')}
</tbody></table></div><p class="rt-note">${rlRes(G[`${st.id}.tripnotrip`])}</p>`;
    const timing=`<div class="rt-sub">${rlEsc(RL('Operating time (s)','زمن التشغيل بالثانية'))}</div>
<div class="rt-scroll"><table><thead><tr><th>${rlEsc(RL('Inject on the CMC','الحقن على الـ CMC'))}</th><th>${rlEsc(RL('Expected','المتوقع'))}</th><th>${rlEsc(RL('Accepted','المقبول'))}</th>${ph.map(p=>`<th>${phName(p)}</th>`).join('')}<th>${rlEsc(RL('Result','النتيجة'))}</th></tr></thead><tbody>
${st.timing.map((tm,i)=>`<tr><td class="rt-inject" dir="ltr">${rlNum(tm.inject)} A <span class="rt-window">(${tm.multiple} × Is)</span></td><td dir="ltr"><b>${tm.expected==null?'—':rlNum(tm.expected)}</b></td><td>${rlWin(tm.limits)}</td>${ph.map(p=>`<td>${sfRelayMeasure(`${st.id}.t${i}.${p}`,tm.limits,R[`${st.id}.t${i}.${p}`])}</td>`).join('')}<td>${rlRes(G[`${st.id}.t${i}`])}</td></tr>`).join('')}
</tbody></table></div>${st.kind==='earth'?`<p class="rt-note">${rlEsc(RL('Earth fault: inject one phase only (for example R-N).','الأرضي: احقن فاز واحد فقط (مثلًا R-N).'))}</p>`:''}`;
    return `<section class="rt-stage">${title}${pick}${timing}</section>`;
  }).join('');
}
function sfRelayField(key,label,opts={}){
  const path=key.split('.'),v=path.reduce((o,k)=>o?.[k],sfRelay.info)??'';
  return `<label class="${opts.wide?'wide':''}">${rlEsc(label)}${opts.area?`<textarea rows="2" data-rt-info="${key}">${rlEsc(v)}</textarea>`:`<input type="${opts.type||'text'}" data-rt-info="${key}" value="${rlEsc(v)}" ${opts.ltr?'dir="ltr"':''} ${opts.type==='number'?'min="0" max="64"':''}>`}</label>`;
}
function sfRelayRender(){
  const panel=document.getElementById('sf-relay-panel');if(!panel||!sfRelay)return;
  sfRelayStyles();
  const s=sfRelay.settings,plan=sfRelayPlan(),results=sfRelayResults(plan),vals=Object.values(results.groups);
  const pass=vals.filter(v=>v==='pass').length,fail=vals.filter(v=>v==='fail').length,empty=vals.filter(v=>!v).length;
  const focus=document.activeElement?.dataset?.rtM||document.activeElement?.dataset?.rtInfo,focusSel=focus?(document.activeElement.selectionStart??null):null;
  panel.innerHTML=`<div class="rt-top"><span>${rlEsc(RL('MiCOM P14x · over-current and earth fault. Nothing on this page is saved: download the report before you leave.','MiCOM P14x · زيادة التيار والأرضي. لا يُحفظ شيء في هذه الصفحة: نزّل التقرير قبل أن تغادر.'))}</span>${s?`<button type="button" class="rt-link" data-rt-act="reset">${rlEsc(RL('Start a new test','بدء اختبار جديد'))}</button>`:''}</div>
<section class="rt-step"><header><b>1</b><h3>${rlEsc(RL('Settings file','ملف الإعدادات'))}</h3><p>${rlEsc(RL('The final setting approved by the client, as printed from MiCOM S1 Agile (PDF).','الإعدادات النهائية المعتمدة من العميل كما طُبعت من MiCOM S1 Agile (PDF).'))}</p></header>
<label id="rt-drop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M12 11v6"/><path d="M9.5 13.5 12 11l2.5 2.5"/></svg><div><strong>${rlEsc(s&&!s.manual?RL('Load another settings PDF','تحميل ملف إعدادات آخر'):RL('Choose the settings PDF','اختر ملف الإعدادات PDF'))}</strong><span>${rlEsc(RL('or drop it here. It is read in this browser and not uploaded.','أو اسحبه هنا. يُقرأ داخل المتصفح ولا يُرفع.'))}</span></div><input type="file" accept="application/pdf,.pdf" hidden data-rt-file></label>
<p class="rt-note">${rlEsc(RL('A scanned PDF has no text to read.','ملف PDF المصوّر لا يحتوي نصًا يُقرأ.'))} <button type="button" class="rt-link" data-rt-act="manual">${rlEsc(RL('Type the settings instead','اكتب الإعدادات يدويًا'))}</button></p>
${s?`<div class="rt-file">${s.manual?`<span>${rlEsc(RL('Settings typed by hand','إعدادات مكتوبة يدويًا'))}</span>`:`<span>${rlEsc(RL('File','الملف'))}: <bdi>${rlEsc(sfRelay.fileName)}</bdi></span><span>${rlEsc(RL('Model','الموديل'))}: <bdi dir="ltr">${rlEsc(s.model||'—')}</bdi></span><span>${rlEsc(RL('Serial','السيريال'))}: <bdi dir="ltr">${rlEsc(s.serial||'—')}</bdi></span><span>${rlEsc(RL('Group','المجموعة'))}: <bdi>${s.activeGroup}</bdi></span><span>${rlEsc(RL('Setting values','قيم الإعدادات'))}: <bdi>${rlEsc(s.settingValues)}</bdi></span>`}</div>
${s.warnings.length?`<ul class="rt-warn">${s.warnings.map(w=>`<li dir="ltr">${rlEsc(w)}</li>`).join('')}</ul>`:''}`:''}
</section>
<section class="rt-step" ${s?'':'aria-disabled="true"'}><header><b>2</b><h3>${rlEsc(RL('Check the settings','راجع الإعدادات'))}</h3><p>${rlEsc(RL('Compare with the printed final setting and correct anything read wrongly. Currents are secondary amps.','قارن بالإعدادات المطبوعة وصحّح أي قيمة قُرئت خطأ. التيارات بالأمبير الثانوي.'))}</p></header>
${s?`<div class="rt-scroll rt-settings"><table><thead><tr><th>${rlEsc(RL('Stage','المرحلة'))}</th><th>${rlEsc(RL('Test','اختبار'))}</th><th>${rlEsc(RL('Characteristic','المنحنى'))}</th><th>Is (A)</th><th>TMS</th><th>${rlEsc(RL('Time delay (s)','زمن التأخير بالثانية'))}</th></tr></thead><tbody>${s.stages.map(sfRelayStageRow).join('')}</tbody></table></div>
<div class="rt-ct"><label>${rlEsc(RL('Phase CT','CT الفاز'))} <input type="number" step="any" min="0" dir="ltr" data-rt-ct="phasePrimary" value="${rlNum(s.ct.phasePrimary)}"> / <input type="number" step="any" min="0" dir="ltr" data-rt-ct="phaseSecondary" value="${rlNum(s.ct.phaseSecondary)}"> A</label>
<label>${rlEsc(RL('E/F CT','CT الأرضي'))} <input type="number" step="any" min="0" dir="ltr" data-rt-ct="efPrimary" value="${rlNum(s.ct.efPrimary)}"> / <input type="number" step="any" min="0" dir="ltr" data-rt-ct="efSecondary" value="${rlNum(s.ct.efSecondary)}"> A</label>
<label>${rlEsc(RL('Timing points (× Is)','نقاط الزمن × Is'))} <input type="text" dir="ltr" data-rt-mult value="${rlEsc(sfRelay.multiples)}" style="width:90px"></label></div>`:`<p class="rt-note">${rlEsc(RL('Load the settings file first.','حمّل ملف الإعدادات أولًا.'))}</p>`}
</section>
<section class="rt-step" ${s?'':'aria-disabled="true"'}><header><b>3</b><h3>${rlEsc(RL('Test sheet','ورقة الاختبار'))}</h3><p>${rlEsc(RL('Inject the current shown, then type what the relay did. Each value is checked against the accepted window at once.','احقن التيار الظاهر ثم اكتب ما قاسته. كل قيمة تُقارن بالنطاق المقبول فورًا.'))}</p></header>
${s?`<div class="rt-sub">${rlEsc(RL('Measurement check (A)','اختبار القياس بالأمبير'))}</div><div class="rt-scroll"><table><thead><tr><th>${rlEsc(RL('Injected','المحقون'))}</th><th>IL1</th><th>IL2</th><th>IL3</th><th>IN</th></tr></thead><tbody><tr>
<td>${sfRelayMeasure('meas.inj',null,'')}</td>${['L1','L2','L3','N'].map(p=>`<td>${sfRelayMeasure('meas.'+p,null,'')}</td>`).join('')}</tr></tbody></table></div>${sfRelaySheet(plan,results)}`:`<p class="rt-note">${rlEsc(RL('The injection points appear here after the settings.','نقاط الحقن تظهر هنا بعد الإعدادات.'))}</p>`}
</section>
<section class="rt-step" ${s?'':'aria-disabled="true"'}><header><b>4</b><h3>${rlEsc(RL('Report','التقرير'))}</h3><p>${rlEsc(RL('These details go in the header and first table of the Word report. You can still edit the report in Word.','هذه البيانات تظهر في رأس التقرير وأول جدول. يمكنك تعديل التقرير في Word بعد التنزيل.'))}</p></header>
${s?`<div class="rt-grid">${sfRelayField('substation',RL('Substation','المحطة'))}${sfRelayField('customer',RL('Customer','العميل'))}${sfRelayField('contractor',RL('Main contractor','المقاول الرئيسي'))}${sfRelayField('contract',RL('Contract no.','رقم العقد'),{ltr:true})}
${sfRelayField('panel',RL('Panel no.','رقم اللوحة'),{ltr:true})}${sfRelayField('bay',RL('Bay','الـ Bay'),{ltr:true})}${sfRelayField('feeder',RL('Feeder','الفيدر'),{ltr:true})}${sfRelayField('drawing',RL('Drawing no.','رقم المخطط'),{ltr:true})}
${sfRelayField('date',RL('Test date','تاريخ الاختبار'),{ltr:true})}${sfRelayField('tester',RL('Testing engineer','مهندس الاختبار'))}${sfRelayField('testerId',RL('Engineer ID no.','رقم المهندس'),{ltr:true})}${sfRelayField('witness',RL('Witnessed by','الشاهد'))}${sfRelayField('witnessRole',RL('Witness role','صفة الشاهد'))}
${sfRelayField('auxVoltage',RL('Aux. voltage','جهد التغذية'),{ltr:true})}${sfRelayField('optoVoltage',RL('Opto input voltage','جهد المداخل'),{ltr:true})}${sfRelayField('ratedCurrent',RL('Rated current In (A)','التيار المقنن In'),{ltr:true})}${sfRelayField('frequency',RL('Frequency','التردد'),{ltr:true})}
${sfRelayField('optos',RL('Opto inputs (rows)','عدد المداخل'),{type:'number'})}${sfRelayField('outputs',RL('Output relays (rows)','عدد المخارج'),{type:'number'})}${sfRelayField('leds',RL('LEDs (rows)','عدد اللمبات'),{type:'number'})}</div>
<fieldset class="rt-fieldset"><legend>${rlEsc(RL('Test set','جهاز الاختبار'))}</legend><div class="rt-grid">${sfRelayField('equipment.description',RL('Model','الموديل'),{ltr:true})}${sfRelayField('equipment.make',RL('Make','الشركة'),{ltr:true})}${sfRelayField('equipment.serial',RL('Serial no.','السيريال'),{ltr:true})}${sfRelayField('equipment.calibrated',RL('Calibration date','تاريخ المعايرة'),{ltr:true})}${sfRelayField('equipment.due',RL('Calibration due','انتهاء المعايرة'),{ltr:true})}</div></fieldset>
<label class="rt-check"><input type="checkbox" data-rt-info="checksDone" ${sfRelay.info.checksDone?'checked':''}> ${rlEsc(RL('Mechanical checks and function test done (ticks Yes in the report)','تمت الفحوص الميكانيكية واختبار الوظائف، وتُعلَّم Yes في التقرير'))}</label>
<div class="rt-grid" style="margin-top:12px">${sfRelayField('remarks',RL('Remarks','ملاحظات'),{wide:true,area:true})}</div>
<div class="rt-actions"><button type="button" class="btn-primary" data-rt-act="word">${rlEsc(RL('Download Word report','تنزيل تقرير Word'))}</button>
<span class="rt-tally" role="status"><b>${pass}</b> ${rlEsc(RL('passed','مطابق'))} · <b class="${fail?'f':''}">${fail}</b> ${rlEsc(RL('failed','غير مطابق'))} · <b>${empty}</b> ${rlEsc(RL('not entered','لم يُدخل'))}</span></div>`:''}
</section>`;
  if(focus){const el=panel.querySelector(`[data-rt-m="${CSS.escape(focus)}"],[data-rt-info="${CSS.escape(focus)}"]`);if(el){el.focus();if(focusSel!=null&&el.setSelectionRange&&el.type==='text')try{el.setSelectionRange(focusSel,focusSel)}catch(_){}}}
}

// The site logo (WebP) is redrawn as PNG for the report header; the report is still made if that fails.
let sfRelayLogoCache=null;
async function sfRelayLogo(){
  if(sfRelayLogoCache)return sfRelayLogoCache;
  try{const img=new Image();img.src='skyfield-logo.webp';await img.decode();
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);
    const blob=await new Promise(r=>c.toBlob(r,'image/png'));if(!blob)return null;
    return sfRelayLogoCache={data:new Uint8Array(await blob.arrayBuffer()),width:c.width,height:c.height};
  }catch(error){console.warn('Relay report logo',error);return null}
}
async function sfRelayDownload(){
  const plan=sfRelayPlan(),results=sfRelayResults(plan),info=sfRelay.info,s=sfRelay.settings;
  const files=SFRelay.buildDocxFiles({plan,settings:s,measured:sfRelay.measured,results:results.groups,info,fileName:sfRelay.fileName,logo:await sfRelayLogo()});
  const zip=fflate.zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,v instanceof Uint8Array?v:fflate.strToU8(v)])),{level:6});
  const name=`Relay test ${[info.substation,info.panel||info.feeder,s.model].filter(Boolean).join(' ')||'MiCOM'} ${String(info.date).replace(/\//g,'-')}.docx`.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000);
}

// ── Events ──
document.addEventListener('change',e=>{
  const t=e.target;if(!t?.closest||!t.closest('#sf-relay-panel'))return;
  if(t.matches('[data-rt-file]'))return void sfRelayLoadFile(t.files?.[0]);
  const s=sfRelay?.settings;
  if(t.dataset.rtStage!=null&&s){const st=s.stages[Number(t.dataset.rtStage)],f=t.dataset.f;
    if(f==='enabled')st.enabled=t.checked;else if(f==='curve'){st.curve=t.value;if(t.value!=='off'&&t.value!=='unknown')st.enabled=true}
    else st[f]=t.value===''?null:Number(t.value);
    sfRelay.touched=true;return sfRelayRender()}
  if(t.dataset.rtCt&&s){s.ct[t.dataset.rtCt]=t.value===''?null:Number(t.value);return}
  if(t.matches('[data-rt-mult]')){sfRelay.multiples=t.value;return sfRelayRender()}
  if(t.tagName==='SELECT'&&t.dataset.rtM){sfRelay.measured[t.dataset.rtM]=t.value;sfRelay.touched=true;return sfRelayRender()}
});
document.addEventListener('input',e=>{
  const t=e.target;if(!t?.closest||!t.closest('#sf-relay-panel')||!sfRelay)return;
  if(t.dataset.rtM&&t.tagName==='INPUT'){sfRelay.measured[t.dataset.rtM]=t.value.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace('٫','.');sfRelay.touched=true;sfRelayMarkOne(t)}
  else if(t.dataset.rtInfo){const path=t.dataset.rtInfo.split('.'),last=path.pop(),o=path.reduce((a,k)=>a[k],sfRelay.info);o[last]=t.type==='checkbox'?t.checked:t.type==='number'?Math.max(0,Math.min(64,Number(t.value)||0)):t.value;sfRelay.touched=true}
});
// Live mark for one measured value and the result of its check, without redrawing the page.
function sfRelayMarkOne(input){
  const plan=sfRelayPlan(),results=sfRelayResults(plan),panel=document.getElementById('sf-relay-panel');
  for(const el of panel.querySelectorAll('input[data-rt-m]')){
    const id=el.dataset.rtM,box=el.closest('.rt-m'),r=results.cells[id]||'';if(r)box.dataset.r=r;else delete box.dataset.r;
    const st=plan.find(x=>id.startsWith(x.id+'.')),key=id.slice((st?.id.length||0)+1),i=box.querySelector('.rt-gauge i');
    let l=null;if(st){if(key.startsWith('pu.'))l=st.pickup;else if(key.startsWith('do.'))l=st.dropoff;else{const m=key.match(/^t(\d+)\./);if(m)l=st.timing[Number(m[1])]?.limits}}
    if(i&&l&&r){const span=l.max-l.min||1;i.style.left=Math.max(0,Math.min(100,(Number(sfRelay.measured[id])-(l.min-span))/(span*3)*100)).toFixed(1)+'%'}
  }
  // Row and stage results and the tally.
  const tally=panel.querySelector('.rt-tally'),vals=Object.values(results.groups);
  if(tally){const pass=vals.filter(v=>v==='pass').length,fail=vals.filter(v=>v==='fail').length,empty=vals.filter(v=>!v).length;
    tally.innerHTML=`<b>${pass}</b> ${rlEsc(RL('passed','مطابق'))} · <b class="${fail?'f':''}">${fail}</b> ${rlEsc(RL('failed','غير مطابق'))} · <b>${empty}</b> ${rlEsc(RL('not entered','لم يُدخل'))}`}
  sfRelayResultLabels(panel,plan,results);
}
// Result labels follow the order they are drawn in: per stage, pick-up (or trip) then each timing row.
function sfRelayResultLabels(panel,plan,results){
  const keys=plan.flatMap(st=>[st.dt?`${st.id}.tripnotrip`:`${st.id}.pudo`,...st.timing.map((_,i)=>`${st.id}.t${i}`)]);
  // In the drawn sheet the trip/pick-up label comes before the timing rows of the same stage.
  panel.querySelectorAll('.rt-stage .rt-res').forEach((el,i)=>{const r=results.groups[keys[i]]||'';if(r)el.dataset.r=r;else el.removeAttribute('data-r');el.textContent=r==='pass'?RL('Pass','مطابق'):r==='fail'?RL('Fail','غير مطابق'):'—'});
}
document.addEventListener('click',e=>{
  const t=e.target;if(!t?.closest)return;const a=t.closest('#sf-relay-panel [data-rt-act]');if(!a)return;
  const act=a.dataset.rtAct;
  if(act==='manual')return sfRelayManual();
  if(act==='word')return void sfRelayDownload().catch(error=>{console.error(error);sfNotice(RL('The report could not be made: ','تعذر إنشاء التقرير: ')+(error?.message||error))});
  if(act==='reset')return void sfConfirm({title:RL('Start a new test? The values on this page will be cleared.','بدء اختبار جديد؟ ستُمسح القيم الحالية.'),ok:RL('Start new','بدء جديد'),danger:true}).then(ok=>{if(ok){sfRelayNew();sfRelayRender()}});
});
['dragover','dragleave','drop'].forEach(type=>document.addEventListener(type,e=>{
  const box=e.target?.closest?.('#rt-drop');if(!box)return;e.preventDefault();
  box.classList.toggle('over',type==='dragover');if(type==='drop')void sfRelayLoadFile(e.dataTransfer?.files?.[0]);
}));
window.addEventListener('beforeunload',e=>{if(sfRelay?.touched&&sfUnifiedRoute==='relays'){e.preventDefault();e.returnValue=''}});

// ── Shell: sidebar entry, access, navigation, language ──
// Engineers and administrators (accountant-only and equipment-only accounts do not test relays).
sfUnifiedAllowed=function(route){return route==='relays'?!!sfUnifiedProfile&&['admin','engineer'].includes(sfUnifiedProfile.role):sfRelayBaseAllowed(route)};
function sfRelayTitle(){document.getElementById('app-page-title').textContent=RL('Relay testing','اختبار الريليهات');
  document.getElementById('app-page-subtitle').textContent=RL('Final settings to injection points, results and the Word test report.','من الإعدادات النهائية إلى نقاط الحقن والنتائج وتقرير Word.')}
showTab=function(name,button){
  const panel=document.getElementById('sf-relay-panel');
  if(name!=='relays'){if(panel)panel.hidden=true;return sfRelayBaseShow(name,button)}
  if(!sfAuthReady||!sfUnifiedProfile){sfRelayWanted=true;return}
  if(!sfUnifiedAllowed('relays'))return sfRelayBaseShow('dashboard');
  for(const tab of sfUnifiedNativeTabs){const el=document.getElementById('tab-'+tab);if(el)el.style.display='none'}
  for(const id of ['sf-unified-panel','sf-equipment-panel','sf-documents-panel','sf-users-panel','sf-leave-panel','sf-library-panel']){const el=document.getElementById(id);if(el)el.hidden=true}
  document.querySelector('.lv-sheet')?.remove();
  document.getElementById('command-primary-action').hidden=true;panel.hidden=false;
  sfUnifiedRoute='relays';sfUnifiedDesired='relays';document.body.dataset.module='relays';
  document.querySelectorAll('.side-nav-btn[data-module]').forEach(el=>el.classList.toggle('active',el.dataset.module==='relays'));
  document.querySelectorAll('.tab-btn').forEach(el=>el.classList.remove('active'));
  if(!sfRelay)sfRelayNew();
  sfRelayTitle();sfRelayRender();
  history.replaceState(null,'','#relays');localStorage.setItem('sfLastModule','relays');
  closeSidebar();window.scrollTo({top:0,behavior:'smooth'});sfUnifiedApplyAccess();
};
// The profile arrives after sign-in; open the page then if the address asked for it.
const sfRelayBaseApply=sfUnifiedApplyAccess;
sfUnifiedApplyAccess=function(){sfRelayBaseApply();if(sfRelayWanted&&sfAuthReady&&sfUnifiedProfile){sfRelayWanted=false;if(sfUnifiedAllowed('relays'))showTab('relays')}};
sfLockApp=function(clear){sfRelay=null;sfRelayWanted=false;const p=document.getElementById('sf-relay-panel');if(p){p.hidden=true;p.innerHTML=''}sfRelayBaseLock(clear)};
sfSetInterfaceLanguage=function(lang,persist=true){sfRelayBaseLanguage(lang,persist);if(sfUnifiedRoute==='relays'&&!document.getElementById('sf-relay-panel')?.hidden){sfRelayTitle();sfRelayRender()}};
