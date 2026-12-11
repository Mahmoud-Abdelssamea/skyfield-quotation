'use strict';
// SKY FIELD relay testing: reads a MiCOM S1 Agile "Settings File Report" (text pulled from the client's final-setting
// PDF), works out the secondary-injection test points for over-current / earth-fault stages with the SEC test-format
// limits, judges measured results and builds the Word test report. Pure functions: also loaded by the tests in Node.
(function(root){
 // ── Reading the settings report ──
 // Report lines look like "35.27: I>1 Current Set: 1.000 A" (cell, name, value); headings like "GROUP 1 OVERCURRENT".
 const CELL=/^([0-9A-F]{2}\.[0-9A-F]{2})\s*:\s*([^:]+?)\s*:\s*(.*)$/i;
 const UNIT={a:1,ma:1e-3,ka:1e3,s:1,ms:1e-3,v:1,kv:1e3};
 function num(text){
  const m=String(text||'').replace(/,/g,'').match(/(-?\d+(?:\.\d+)?(?:e[-+]?\d+)?)\s*(ma|ka|a|ms|s|kv|v)?\b/i);
  if(!m)return null;const v=Number(m[1])*(UNIT[(m[2]||'').toLowerCase()]??1);
  return Number.isFinite(v)?Math.round(v*1e9)/1e9:null;
 }
 // Characteristic named in a "Function" cell. IEEE/US curves are listed but not calculated yet (time entered by hand).
 function curveOf(text){
  const t=String(text||'').toLowerCase();
  if(!t||/disabled|^off$/.test(t))return 'off';
  if(/ieee|^us\b|us st|us inverse/.test(t))return 'ieee';
  if(/s\s*inverse|standard inv|\bsi\b/.test(t))return 'SI';
  if(/v\s*inverse|very inv|\bvi\b/.test(t))return 'VI';
  if(/e\s*inverse|extrem|\bei\b/.test(t))return 'EI';
  if(/long time|uk lt|\blti\b/.test(t))return 'LTI';
  if(/\bdt\b|definite|enabled/.test(t))return 'DT';
  return 'unknown';
 }
 const STAGE=/^(I|IN1|IN)\s*>\s*(\d)\s+(Function|Status|Current(?: Set)?|TMS|Time Delay|Time Dial|Direction)$/i;
 function parseSettingsText(text){
  const lines=String(text||'').split(/\r?\n/).map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
  const out={model:'',serial:'',description:'',plant:'',settingValues:'Secondary',activeGroup:1,
   ct:{phasePrimary:null,phaseSecondary:null,efPrimary:null,efSecondary:null},stages:[],warnings:[],cells:0,labels:{opto:{},relay:{},led:{}}};
  const raw={};let group=0;
  for(const line of lines){
   const g=line.match(/^GROUP\s+(\d)\b/i);if(g){group=Number(g[1]);continue}
   const m=line.match(CELL);if(!m)continue;out.cells++;
   const name=m[2].trim(),value=m[3].trim(),key=name.toLowerCase();
   if(key==='model number')out.model=value;
   else if(key==='serial number')out.serial=value;
   else if(key==='description')out.description=value;
   else if(key==='plant reference')out.plant=value;
   else if(key==='setting values')out.settingValues=/primary/i.test(value)?'Primary':'Secondary';
   else if(key==='active group'||key==='active settings'){const n=value.match(/\d/);if(n)out.activeGroup=Number(n[0])}
   else if(key==='phase ct primary')out.ct.phasePrimary=num(value);
   else if(/^phase ct sec/.test(key))out.ct.phaseSecondary=num(value);
   else if(key==='e/f ct primary')out.ct.efPrimary=num(value);
   else if(/^e\/f ct sec/.test(key))out.ct.efSecondary=num(value);
   let lb;
   if((lb=name.match(/^(?:opto\s*input|opto|input)\s*(\d{1,2})$/i)))out.labels.opto[lb[1]]=value;
   else if((lb=name.match(/^(?:relay|output)\s*(\d{1,2})$/i)))out.labels.relay[lb[1]]=value;
   else if((lb=name.match(/^led\s*(\d{1,2})$/i)))out.labels.led[lb[1]]=value;
   const s=name.match(STAGE);if(!s)continue;
   const kind=s[1].toUpperCase()==='I'?'phase':'earth',id=`${kind==='phase'?'I':'IN'}>${s[2]}`;
   (raw[group]??={});const st=(raw[group][id]??={id,kind,n:Number(s[2])});
   const field=s[3].toLowerCase();
   if(field==='function'||field==='status')st.func=value;
   else if(field.startsWith('current'))st.isText=value;
   else if(field==='tms')st.tms=num(value);
   else if(field==='time delay')st.delay=num(value);
   else if(field==='time dial')st.td=num(value);
   else if(field==='direction')st.dir=value;
  }
  const pick=raw[out.activeGroup]||raw[0]||raw[Object.keys(raw)[0]]||{};
  for(const st of Object.values(pick).sort((a,b)=>(a.kind===b.kind?a.n-b.n:a.kind==='phase'?-1:1))){
   const curve=curveOf(st.func);
   const stage={id:st.id,kind:st.kind,n:st.n,func:st.func||'',curve,is:num(st.isText),tms:st.tms??null,td:st.td??null,delay:st.delay??null,dir:st.dir||'',enabled:curve!=='off'};
   // Settings given in primary amps are turned into secondary with the CT ratio of that input.
   if(out.settingValues==='Primary'&&stage.is!=null){
    const pri=st.kind==='phase'?out.ct.phasePrimary:out.ct.efPrimary,sec=st.kind==='phase'?out.ct.phaseSecondary:out.ct.efSecondary;
    if(pri&&sec)stage.is=Math.round(stage.is*sec/pri*1e6)/1e6;else out.warnings.push(`${st.id}: CT ratio missing, current left in primary amps`);
   }
   if(stage.enabled&&stage.is==null)out.warnings.push(`${st.id}: current setting not found`);
   if(stage.enabled&&stage.curve==='ieee')out.warnings.push(`${st.id}: IEEE/US curve — enter the expected time by hand`);
   if(stage.enabled&&stage.curve==='unknown')out.warnings.push(`${st.id}: characteristic "${st.func}" not recognised`);
   out.stages.push(stage);
  }
  if(!out.cells)out.warnings.push('No setting cells found: is this a MiCOM S1 settings report with real text (not a scan)?');
  else if(!out.stages.length)out.warnings.push('No over-current or earth-fault stages found in this file.');
  return out;
 }

 // ── Expected operating times ──
 // IEC 60255-151: t = TMS × k / (M^α − 1); UK long-time inverse uses the same form. DT: the set delay.
 const IEC={SI:[0.14,0.02],VI:[13.5,1],EI:[80,2],LTI:[120,1]};
 const CURVE_NAME={SI:'IEC Standard Inverse',VI:'IEC Very Inverse',EI:'IEC Extremely Inverse',LTI:'UK Long Time Inverse',DT:'Definite Time',ieee:'IEEE / US curve',unknown:'Not recognised',off:'Disabled'};
 function expectedTime(stage,multiple){
  if(!(multiple>1))return null;
  if(stage.curve==='DT')return stage.delay??null;
  const c=IEC[stage.curve];if(!c||stage.tms==null)return null;
  return stage.tms*c[0]/(Math.pow(multiple,c[1])-1);
 }
 // SEC format limits (MiCOM P14x OC & EF): pick-up setting ±5 %, drop-off 0.95 × setting ±5 %,
 // time ±40 ms or 5 % (inverse) / 2 % (definite), whichever is greater.
 const r4=v=>v==null?null:Math.round(v*1e4)/1e4;
 function timeLimits(t,curve){if(t==null)return null;const tol=Math.max(0.04,t*(curve==='DT'?0.02:0.05));return {min:r4(Math.max(0,t-tol)),max:r4(t+tol)}}
 function pickupLimits(is){return is==null?null:{expected:r4(is),min:r4(is*0.95),max:r4(is*1.05)}}
 function dropoffLimits(is){if(is==null)return null;const d=is*0.95;return {expected:r4(d),min:r4(d*0.95),max:r4(d*1.05)}}
 // Test plan for the enabled stages: IDMT stages are timed at each chosen multiple of Is; DT stages at 2 × Is.
 function buildPlan(settings,opts={}){
  const multiples=(opts.multiples||[2,5]).filter(m=>m>1);
  return (settings.stages||[]).filter(s=>s.enabled).map(s=>{
   const phases=s.kind==='phase'?['R','Y','B']:['N'];
   const dt=s.curve==='DT';
   const timing=(dt?[2]:multiples).map(m=>{const t=s.manualTime!=null&&!dt?s.manualTime:expectedTime(s,m);return {multiple:m,inject:s.is==null?null:r4(s.is*m),expected:r4(t),limits:timeLimits(t,s.curve)}});
   return {...s,phases,dt,pickup:pickupLimits(s.is),dropoff:dropoffLimits(s.is),noTrip:s.is==null?null:r4(s.is*0.95),trip:s.is==null?null:r4(s.is*1.05),timing};
  });
 }
 function judge(value,limits){
  const v=Number(String(value??'').trim());
  if(String(value??'').trim()===''||!Number.isFinite(v)||!limits)return '';
  return v>=limits.min-1e-9&&v<=limits.max+1e-9?'pass':'fail';
 }

 // ── Word report (.docx) in the SEC test-format layout ──
 // Child elements keep the order of the WordprocessingML schema (Word refuses files that do not).
 const x=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const fmt=(v,d=3)=>v==null||v===''?'':Number(v).toFixed(d).replace(/\.?0+$/,'')||'0';
 function run(text,o={}){return `<w:r><w:rPr>${o.font?`<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}" w:cs="${o.font}"/>`:''}${o.b?'<w:b/>':''}${o.color?`<w:color w:val="${o.color}"/>`:''}${o.sz?`<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>`:''}${o.u?'<w:u w:val="single"/>':''}</w:rPr><w:t xml:space="preserve">${x(text)}</w:t></w:r>`}
 function para(text,o={}){const runs=Array.isArray(text)?text.map(t=>typeof t==='string'?run(t,o):run(t.text,{...o,...t})).join(''):run(text,o);
  return `<w:p><w:pPr>${o.keep?'<w:keepNext/>':''}<w:spacing w:before="${o.before??60}" w:after="${o.after??60}"/>${o.center?'<w:jc w:val="center"/>':''}</w:pPr>${runs}</w:p>`}
 function cell(content,w,o={}){
  const shade=o.fill?`<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>`:'';
  const span=o.span?`<w:gridSpan w:val="${o.span}"/>`:'';const vm=o.vmerge?`<w:vMerge${o.vmerge==='restart'?' w:val="restart"':''}/>`:'';
  return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span}${vm}${shade}<w:vAlign w:val="center"/></w:tcPr>${o.raw||para(content??'',{center:o.center!==false,b:o.b,sz:o.sz??18,before:20,after:20,color:o.color,keep:o.keep})}</w:tc>`}
 // rows: [[cellSpec,...]], cellSpec = text | {t,span,b,fill,vmerge,color}
 function table(widths,rows,o={}){
  const grid=widths.map(w=>`<w:gridCol w:w="${w}"/>`).join('');
  // A short table stays on one page with its heading; a long list keeps only its header rows with the first row.
  const trs=rows.map((r,ri)=>{const keep=o.noKeep?false:rows.length<=14?ri<rows.length-1:ri<(o.head||0);let col=0;const tcs=r.map(c=>{const s=typeof c==='object'&&c!==null?c:{t:c};const span=s.span||1;const w=widths.slice(col,col+span).reduce((a,b)=>a+b,0);col+=span;
   return cell(s.t,w,{span:span>1?span:0,b:s.b??(ri<(o.head||0)),fill:s.fill??(ri<(o.head||0)?'DCE3EF':''),vmerge:s.vmerge,color:s.color,center:s.center,keep,raw:s.raw,sz:s.sz})}).join('');
   return `<w:tr><w:trPr><w:cantSplit/>${o.minHeight?.[ri]?`<w:trHeight w:val="${o.minHeight[ri]}"/>`:''}${ri<(o.head||0)?'<w:tblHeader/>':''}</w:trPr>${tcs}</w:tr>`}).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a,b)=>a+b,0)}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(b=>`<w:${b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${trs}</w:tbl>${para('',{before:0,after:40})}`}
 const RES={pass:['PASS','1F7A3A'],fail:['FAIL','B42318']};
 const res=r=>RES[r]?{t:RES[r][0],b:true,color:RES[r][1]}:'';
 const W=9640; // usable width in twips (A4, 2 cm margins)
 const NAVY='1F3864',GREY='BFBFBF',GREEN='C2D69B',HEAD='DCE3EF';
 const BOX_ON={text:'☑',font:'Segoe UI Symbol'},BOX_OFF={text:'☐',font:'Segoe UI Symbol'};
 function headingBlock(text){return para(text,{b:true,u:true,sz:21,before:220,after:80,keep:true})}
 function sub(text){return para(text,{b:true,sz:19,before:140,after:60,keep:true})}
 function note(text){return para(text,{sz:16,color:'404040',before:40,after:80})}
 const fieldRuns=(code,sz)=>`<w:r><w:rPr><w:sz w:val="${sz}"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="${sz}"/></w:rPr><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:rPr><w:sz w:val="${sz}"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="${sz}"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="${sz}"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
 const pagePara=sz=>`<w:p><w:pPr><w:spacing w:before="20" w:after="20"/><w:jc w:val="center"/></w:pPr>${run('Page ',{sz,b:true})}${fieldRuns('PAGE',sz)}${run(' of ',{sz,b:true})}${fieldRuns('NUMPAGES',sz)}</w:p>`;
 const phaseName=p=>p==='N'?'E/F (R-N)':`${p}-N`;
 const ms=v=>v===''||v==null||!Number.isFinite(Number(v))?(v??''):fmt(Number(v)*1000,1);
 const relayName=s=>`MiCOM ${String(s?.model||'').slice(0,4)||'P14x'}`;
 // Worked example of the expected operating time, as the engineer would write it by hand.
 function curveText(st){
  if(st.dt)return [`Definite time: the relay trips after the set delay t = ${fmt(st.delay*1000,1)} ms for any current above Is.`];
  const c=IEC[st.curve]?{k:IEC[st.curve][0],a:IEC[st.curve][1]}:null;
  if(!c)return ['Characteristic not calculated on the sheet: the expected time was entered by the engineer.'];
  const first=st.timing[0];
  return [`Operating time (IEC 60255-151): t = TMS × ${c.k} / ((I / Is)^${c.a} − 1)`,
   first&&first.expected!=null?`At ${first.multiple} × Is: t = ${fmt(st.tms,4)} × ${c.k} / (${first.multiple}^${c.a} − 1) = ${fmt(first.expected)} s`:''].filter(Boolean);
 }
 function boxes(on){return [on?BOX_ON:BOX_OFF,' Yes   ',BOX_OFF,' N/A']}

 function buildReportXml(d){
  const p=d.plan||[],info=d.info||{},s=d.settings||{},m=d.measured||{},labels=s.labels||{};
  const val=k=>m[k]??'';const parts=[];const ct=s.ct||{};
  const ratio=(a,b)=>a&&b?`${fmt(a)}/${fmt(b)} A`:'';
  parts.push(headingBlock('1. GENERAL INFORMATION:'));
  const L=t=>({t,b:true,center:false,fill:'F2F2F2'}),V=t=>({t:t??'',center:false});
  parts.push(table([2300,2520,2300,2520],[
   [L('Make'),V(info.manufacturer||'Schneider Electric (MiCOM)'),L('Type / Model'),V(s.model)],
   [L('Serial Number'),V(s.serial),L('Designation'),V(s.description||info.feeder)],
   [L('Panel No. / Bay'),V([info.panel,info.bay].filter(Boolean).join(' / ')),L('Main Contractor'),V(info.contractor)],
   [L('Rated Current In'),V(info.ratedCurrent?info.ratedCurrent+' A':''),L('Frequency'),V(info.frequency||'60 Hz')],
   [L('Aux. Voltage'),V(info.auxVoltage),L('Opto I/P Voltage'),V(info.optoVoltage)],
   [L('Phase CT Ratio'),V(ratio(ct.phasePrimary,ct.phaseSecondary)),L('E/F CT Ratio'),V(ratio(ct.efPrimary,ct.efSecondary))],
   [L('Setting File'),V(d.fileName||(s.manual?'Typed by hand':'')),L('Setting Values / Group'),V(`${s.settingValues||'Secondary'} / Group ${s.activeGroup||1}`)]]));
  const ticks=(title,list)=>{parts.push(headingBlock(title));
   parts.push(table([900,6340,2400],[['Item','Description','Verified'],...list.map((t,i)=>[String(i+1),{t,center:false},{t:boxes(!!info.checksDone)}])],{head:1}))};
  ticks('2. MECHANICAL CHECK AND VISUAL INSPECTION (tick if verified):',['Inspect for physical damage / defects.','Verify connections as per approved drawing.','Check tightness of all connections.','Case earthing checked.','Rating information (In, Vx, Vn) as per drawing.']);
  ticks('3. FUNCTION TEST:',['Test switch / test plug checked for correct function.','Watchdog contacts checked (relay de-energised and energised).','Alarm and Out-of-service LEDs checked with Test Mode enabled.','Trip LED and trip contacts checked.','Indications / targets checked.']);
  parts.push(headingBlock('4. TEST KIT DETAILS:'));
  const eq=info.equipment||{};
  parts.push(table([2000,2000,1940,1850,1850],[['MAKE','MODEL','S.No.','CAL DATE','CAL DUE DATE'],[eq.make||'OMICRON',eq.description||'CMC 356',eq.serial||'',eq.calibrated||'',eq.due||'']],{head:1}));
  const io=(title,howTo,head,prefix,count,names)=>{parts.push(headingBlock(title));if(howTo)parts.push(para(howTo,{sz:17,keep:true}));
   parts.push(table([1000,1900,4740,2000],[['SL.NO',head,'LABEL / ASSIGNMENT','RESULT'],...Array.from({length:count},(_,i)=>[String(i+1),`${prefix} ${i+1}`,{t:names?.[i+1]||'',center:false},''])],{head:1}))};
  io('5. INPUT OPTO-ISOLATORS CHECK (relay energised):','Energise each input and check its status in the SYSTEM DATA / COMMISSION TESTS column.','INPUT','OPTO',info.optos||8,labels.opto);
  io('6. OUTPUT RELAYS CHECK (relay energised):','Commissioning Tests → Test Mode → Test Pattern: operate each contact and check it at the terminals.','OUTPUT','RL',info.outputs||8,labels.relay);
  io('7. LED INDICATORS CHECK:','','LED','LED',info.leds||8,labels.led);

  parts.push(headingBlock('8. MEASUREMENTS:'));
  parts.push(para('Inject the current below and read the primary current on the relay display (MEASUREMENTS 1). Calculated value = injected current × CT ratio.',{sz:17,keep:true}));
  const prim=(inj,pri,sec)=>inj===''||!Number.isFinite(Number(inj))||!pri||!sec?'':fmt(Number(inj)*pri/sec,2);
  const injN=val('meas.injN')||val('meas.inj');
  parts.push(table([2000,2540,2550,2550],[['Phase','Injected current (A)','Calculated value (primary A)','Measured value (A)'],
   ...['L1','L2','L3'].map(ph=>[{t:'I'+ph,b:true},val('meas.inj'),prim(val('meas.inj'),ct.phasePrimary,ct.phaseSecondary),val('meas.'+ph)]),
   [{t:'IN',b:true},injN,prim(injN,ct.efPrimary,ct.efSecondary),val('meas.N')]],{head:1}));

  parts.push(headingBlock('9. PROTECTION TESTS AT FINAL SETTINGS:'));
  let sec=1;const tally={pass:0,fail:0,empty:0},failed=[];
  const judgeRow=(list)=>{const r=list.map(([v,lim])=>typeof lim==='string'?(!v?'':v===lim?'pass':'fail'):judge(v,lim));return r.includes('fail')?'fail':r.includes('pass')?'pass':''};
  const count=(r,label)=>{if(r==='pass')tally.pass++;else if(r==='fail'){tally.fail++;failed.push(label)}else tally.empty++};
  for(const kind of ['phase','earth']){
   const stages=p.filter(x=>x.kind===kind);if(!stages.length)continue;
   parts.push(sub(`9.${sec++} ${kind==='phase'?'Over Current Protection (50/51)':'Earth Fault Protection (50N/51N)'}:`));
   for(const st of stages){
    const name=`STAGE ${st.n} (${st.id})`;
    parts.push(para([{text:'Setting: ',b:true},`${st.id} = ${fmt(st.is)} A, ${CURVE_NAME[st.curve]||st.curve}${st.dt?`, t = ${fmt(st.delay*1000,1)} ms`:st.tms!=null?`, TMS = ${fmt(st.tms,4)}`:''}${st.dir&&!/non/i.test(st.dir)?`, ${st.dir}`:''}`],{sz:18,before:120,keep:true}));
    for(const line of curveText(st))parts.push(para(line,{sz:17,color:NAVY,keep:true,before:20,after:20}));
    if(!st.dt){
     parts.push(para(`PICK-UP AND DROP-OFF TEST – ${name}:`,{b:true,sz:18,keep:true,before:100}));
     parts.push(table([1500,1700,1700,1700,1700,1340],[['Fault Type','Calculated pick-up (A)','Measured pick-up (A)','Calculated drop-off (A)','Measured drop-off (A)','Result'],
      ...st.phases.map(ph=>{const pu=val(`${st.id}.pu.${ph}`),dr=val(`${st.id}.do.${ph}`),r=judgeRow([[pu,st.pickup],[dr,st.dropoff]]);count(r,`${st.id} pick-up ${ph}`);
       return [{t:phaseName(ph),b:true},fmt(st.pickup?.expected),pu,fmt(st.dropoff?.expected),dr,res(r)]})],{head:1}));
     parts.push(note(`Accepted: pick-up ${fmt(st.pickup?.min)} – ${fmt(st.pickup?.max)} A (setting ±5 %); drop-off ${fmt(st.dropoff?.min)} – ${fmt(st.dropoff?.max)} A (0.95 × setting ±5 %). [SEC commissioning test format]`));
     parts.push(para(`TIMING TEST – ${name}:`,{b:true,sz:18,keep:true,before:100}));
     parts.push(table([1500,1900,1700,1900,1500,1140],[['Fault Type','Injected current (A)','Calculated time (s)','Accepted time (s)','Measured time (s)','Result'],
      ...st.timing.flatMap((tm,i)=>st.phases.map(ph=>{const v=val(`${st.id}.t${i}.${ph}`),r=judgeRow([[v,tm.limits]]);count(r,`${st.id} time ${tm.multiple}×Is ${ph}`);
       return [{t:phaseName(ph),b:true},`${fmt(tm.inject)} (${tm.multiple} × Is)`,tm.expected==null?'':fmt(tm.expected),tm.limits?`${fmt(tm.limits.min)} – ${fmt(tm.limits.max)}`:'',v,res(r)]}))],{head:1}));
     parts.push(note('Time accuracy: ±40 ms or ±5 % of the calculated time, whichever is greater. [SEC commissioning test format]'));
    }else{
     parts.push(para(`PICK-UP TEST – ${name}:`,{b:true,sz:18,keep:true,before:100}));
     parts.push(table([1500,1500,1300,1500,1500,1300,1040],[['Fault Type',`Injected 1.05 × Is (A)`,'Measured','Injected 0.95 × Is (A)','Expected','Measured','Result'],
      ...st.phases.map(ph=>{const tr=val(`${st.id}.trip.${ph}`),nt=val(`${st.id}.notrip.${ph}`),r=judgeRow([[tr,'Trip'],[nt,'No trip']]);count(r,`${st.id} trip / no trip ${ph}`);
       return [{t:phaseName(ph),b:true},`${fmt(st.trip)} → TRIP`,tr,fmt(st.noTrip),'NO TRIP',nt,res(r)]})],{head:1}));
     const tm=st.timing[0];
     parts.push(para(`TIMING TEST – ${name}:`,{b:true,sz:18,keep:true,before:100}));
     parts.push(table([1500,1900,1700,1900,1500,1140],[['Fault Type','Injected current (A)','Set time (ms)','Accepted time (ms)','Measured time (ms)','Result'],
      ...st.phases.map(ph=>{const v=val(`${st.id}.t0.${ph}`),r=judgeRow([[v,tm?.limits]]);count(r,`${st.id} time ${ph}`);
       return [{t:phaseName(ph),b:true},tm?`${fmt(tm.inject)} (${tm.multiple} × Is)`:'',fmt(st.delay*1000,1),tm?.limits?`${ms(tm.limits.min)} – ${ms(tm.limits.max)}`:'',ms(v),res(r)]})],{head:1}));
     parts.push(note('Time accuracy: ±40 ms or ±2 % of the set time, whichever is greater. [SEC commissioning test format]'));
    }
   }
  }
  parts.push(headingBlock('10. CONCLUSION AND REMARKS:'));
  const total=tally.pass+tally.fail+tally.empty;
  parts.push(para(!total?'No protection test points.':tally.fail?`${tally.fail} of ${total} test points are outside the accepted limits: ${failed.join('; ')}.`:tally.empty?`${tally.pass} of ${total} test points recorded, all within the accepted limits; ${tally.empty} not recorded.`:`All ${total} test points are within the accepted limits. The relay is fit for service at the final settings.`,{sz:18,b:!!tally.fail,color:tally.fail?'B42318':undefined}));
  if(info.remarks)parts.push(para([{text:'Remarks: ',b:true},info.remarks],{sz:18}));
  parts.push(para('Calculated values: SKY FIELD relay test sheet (IEC 60255-151 curve equations, SEC commissioning test format limits).',{sz:14,color:'777777',before:200}));
  return {xml:parts.join(''),tally};
 }
 function logoDrawing(logo){
  const cx=Math.round(1.55*914400),cy=Math.round(cx*logo.height/logo.width);
  return `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="SKY FIELD logo"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
 }
 const HF_NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
 // Header on every page (T01 layout): logo, report title, date, substation (grey), description (green), panel and page count.
 function buildHeaderXml(info,s,logo){
  const desc=info.title||`O/C & E/F (50/51, 50N/51N) RELAY FINAL TEST – ${relayName(s)}`;
  const t=table([2600,4140,2900],[
   [{raw:logo?logoDrawing(logo):para('SKY FIELD',{b:true,sz:28,color:NAVY,center:true}),vmerge:'restart'},{t:'TEST REPORT',b:true,sz:24},{t:[{text:'Date of Testing: ',b:true},info.date||''],center:false}],
   [{t:'',vmerge:'cont'},{t:[{text:'Contractor’s Ref.: ',b:true},'SKY FIELD CO.']},{t:[{text:'Customer: ',b:true},info.customer||''],center:false}],
   [{t:[{text:'Name of Substation: ',b:true},info.substation||s?.plant||''],span:2,fill:GREY,center:false,sz:19},{t:[{text:'Contract No.: ',b:true},info.contract||''],center:false}],
   [{t:[{text:'Description: ',b:true},desc],span:2,fill:GREEN,center:false,sz:18},{t:[{text:'Feeder: ',b:true},info.feeder||''],center:false}],
   [{t:[{text:'Panel No.: ',b:true},info.panel||'',{text:'      Dwg No.: ',b:true},info.drawing||''],span:2},{raw:pagePara(18)}]],{noKeep:true});
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${HF_NS}>${t}<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p></w:hdr>`;
 }
 // Footer on every page: signature block of the testing engineer and the witness.
 function buildFooterXml(info){
  const t=table([2100,3000,1500,3040],[
   [{t:[{text:'DATE: ',b:true},info.date||''],center:false},{t:'SKY FIELD CO.',b:true},{t:'ID No.',b:true},{t:[{text:'WITNESSED BY: ',b:true},info.witnessRole||'CSD Engineer'],center:false}],
   [{t:'ENG NAME:',b:true,center:false},info.tester||'',info.testerId||'',info.witness||''],
   [{t:'SIGNATURE:',b:true,center:false},'','','']],{noKeep:true,minHeight:{2:520}});
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${HF_NS}>${t}</w:ftr>`;
 }
 // Files of the .docx package: strings, plus the logo bytes (Uint8Array) when given. The caller zips them.
 function buildDocxFiles(d){
  const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const logo=d.logo&&d.logo.data&&d.logo.width&&d.logo.height?d.logo:null,info=d.info||{},s=d.settings||{};
  const body=buildReportXml(d);
  const border=['top','left','bottom','right'].map(b=>`<w:${b} w:val="single" w:sz="8" w:space="20" w:color="000000"/>`).join('');
  const files={
   '[Content_Types].xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
   '_rels/.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
   'docProps/core.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(info.title||'Relay test report')}</dc:title><dc:creator>SKY FIELD</dc:creator></cp:coreProperties>`,
   'word/_rels/document.xml.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`,
   'word/styles.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
   'word/header1.xml':buildHeaderXml(info,s,logo),
   'word/footer1.xml':buildFooterXml(info),
   'word/document.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.xml}<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2700" w:right="1134" w:bottom="2050" w:left="1134" w:header="420" w:footer="380" w:gutter="0"/><w:pgBorders w:offsetFrom="page">${border}</w:pgBorders></w:sectPr></w:body></w:document>`
  };
  if(logo){files['word/_rels/header1.xml.rels']=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/></Relationships>`;files['word/media/logo.png']=logo.data}
  return files;
 }

 const api={num,curveOf,parseSettingsText,expectedTime,timeLimits,pickupLimits,dropoffLimits,buildPlan,judge,buildDocxFiles,CURVE_NAME,IEC};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.SFRelay=api;
})(typeof window!=='undefined'?window:globalThis);
