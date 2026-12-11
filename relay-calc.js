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
   ct:{phasePrimary:null,phaseSecondary:null,efPrimary:null,efSecondary:null},stages:[],warnings:[],cells:0};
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
 function run(text,o={}){return `<w:r><w:rPr>${o.b?'<w:b/>':''}${o.color?`<w:color w:val="${o.color}"/>`:''}${o.sz?`<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>`:''}${o.u?'<w:u w:val="single"/>':''}</w:rPr><w:t xml:space="preserve">${x(text)}</w:t></w:r>`}
 function para(text,o={}){const runs=Array.isArray(text)?text.map(t=>typeof t==='string'?run(t,o):run(t.text,{...o,...t})).join(''):run(text,o);
  return `<w:p><w:pPr>${o.keep?'<w:keepNext/>':''}<w:spacing w:before="${o.before??60}" w:after="${o.after??60}"/>${o.center?'<w:jc w:val="center"/>':''}</w:pPr>${runs}</w:p>`}
 function cell(content,w,o={}){
  const shade=o.fill?`<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>`:'';
  const span=o.span?`<w:gridSpan w:val="${o.span}"/>`:'';const vm=o.vmerge?`<w:vMerge${o.vmerge==='restart'?' w:val="restart"':''}/>`:'';
  return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span}${vm}${shade}<w:vAlign w:val="center"/></w:tcPr>${para(content??'',{center:o.center!==false,b:o.b,sz:o.sz??18,before:20,after:20,color:o.color,keep:o.keep})}</w:tc>`}
 // rows: [[cellSpec,...]], cellSpec = text | {t,span,b,fill,vmerge,color}
 function table(widths,rows,o={}){
  const grid=widths.map(w=>`<w:gridCol w:w="${w}"/>`).join('');
  // A short table stays on one page with its heading; a long list keeps only its header rows with the first row.
  const trs=rows.map((r,ri)=>{const keep=rows.length<=14?ri<rows.length-1:ri<(o.head||0);let col=0;const tcs=r.map(c=>{const s=typeof c==='object'&&c!==null?c:{t:c};const span=s.span||1;const w=widths.slice(col,col+span).reduce((a,b)=>a+b,0);col+=span;
   return cell(s.t,w,{span:span>1?span:0,b:s.b??(ri<(o.head||0)),fill:s.fill??(ri<(o.head||0)?'DCE3EF':''),vmerge:s.vmerge,color:s.color,center:s.center,keep})}).join('');
   return `<w:tr><w:trPr><w:cantSplit/>${ri<(o.head||0)?'<w:tblHeader/>':''}</w:trPr>${tcs}</w:tr>`}).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a,b)=>a+b,0)}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(b=>`<w:${b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${trs}</w:tbl>${para('',{before:0,after:40})}`}
 const RES={pass:['PASS','1F7A3A'],fail:['FAIL','B42318']};
 const res=r=>RES[r]?{t:RES[r][0],b:true,color:RES[r][1]}:'';
 const W=9600; // usable width in twips (A4, 2 cm margins ≈ 9638)
 function headingBlock(text){return para(text,{b:true,u:true,sz:21,before:200,after:80,keep:true})}

 function buildReportXml(d){
  const p=d.plan||[],info=d.info||{},s=d.settings||{},m=d.measured||{};
  const val=(k)=>m[k]??'';const parts=[];
  parts.push(headingBlock('1. GENERAL DATA AND INFORMATION:'));
  const ct=s.ct||{};
  parts.push(table([2400,2400,2400,2400],[
   [{t:'Panel Name',b:true},info.panel||'',{t:'Aux. Voltage',b:true},info.auxVoltage||''],
   [{t:'Bay Name',b:true},info.bay||'',{t:'Serial No.',b:true},s.serial||''],
   [{t:'Manufacturer',b:true},info.manufacturer||'Schneider Electric (MiCOM)',{t:'Model / Order No.',b:true},s.model||''],
   [{t:'Rated Current In',b:true},info.ratedCurrent?info.ratedCurrent+' A':'',{t:'Frequency',b:true},info.frequency||'60 Hz'],
   [{t:'Opto I/P volts',b:true},info.optoVoltage||'',{t:'CT Ratio',b:true},ct.phasePrimary&&ct.phaseSecondary?`${fmt(ct.phasePrimary)}/${fmt(ct.phaseSecondary)} A`:''],
   [{t:'Designation',b:true},s.description||info.feeder||'',{t:'Location',b:true},info.substation||s.plant||'']]));
  parts.push(headingBlock('2. MECHANICAL CHECKS AND VISUAL INSPECTION:'));
  parts.push(para('As per the approved test procedure. Results recorded in the relay checks below.',{sz:18,keep:true}));
  const checks=(title,list)=>{parts.push(headingBlock(title));parts.push(table([1400,6200,2000],[['SERIAL NO.','Relay Checks','Result'],...list.map((t,i)=>[String(i+1),{t,center:false},''])],{head:1}))};
  checks('3. RELAY CHECKS (With Relay De-energized):',['Visual Inspection / Rating Information','Case Earthing','Wiring against Diagram','Watchdog contacts (closed / open as per diagram)']);
  checks('4. RELAY CHECKS (With Relay Energized):',['Watchdog contacts (change over on energising)','Alarm (yellow) LED – Test Mode enabled under Commissioning Test menu','Out of service (yellow) LED – Test Mode enabled under Commissioning Test menu','Trip (red) LED – apply any fault to produce a trip condition']);
  const io=(title,note,head,prefix,count)=>{parts.push(headingBlock(title));if(note)parts.push(para(note,{sz:18,keep:true}));
   parts.push(table([1200,2400,4000,2000],[['SL.NO',head,'DESCRIPTION','RESULT'],...Array.from({length:count},(_,i)=>[String(i+1),`${prefix} ${i+1}`,'',''])],{head:1}))};
  io('5. INPUT OPTO-ISOLATORS CHECKS (With Relay Energized):','Go to the SYSTEM DATA column to check the status of the inputs.','INPUT NO','OPTO',info.optos||8);
  io('6. OUTPUT RELAYS CHECKS (With Relay Energized):','Go to Commissioning Test, Test mode, Test Pattern and apply a contact test to each relay.','OUTPUT NO','RL',info.outputs||8);
  io('7. LED INDICATORS CHECK:','','LED NO','LED',info.leds||8);
  parts.push(headingBlock('8. TESTING AT FINAL SETTINGS:'));
  parts.push(para([{text:'Setting file: ',b:true},d.fileName||'—',{text:'    Setting values: ',b:true},s.settingValues||'Secondary'],{sz:18}));
  parts.push(para([{text:'CT Primary Amps: ',b:true},ct.phasePrimary!=null?fmt(ct.phasePrimary)+' A':'',{text:'    CT Secondary Amps: ',b:true},ct.phaseSecondary!=null?fmt(ct.phaseSecondary)+' A':'',{text:'    E/F CT: ',b:true},ct.efPrimary&&ct.efSecondary?`${fmt(ct.efPrimary)}/${fmt(ct.efSecondary)} A`:''],{sz:18}));
  parts.push(para('8.1 Measurement Test:',{b:true,sz:19,keep:true}));
  parts.push(table([2400,1800,1800,1800,1800],[['','IL1','IL2','IL3','IN'],[{t:'Injected current (A)',b:true},val('meas.inj'),val('meas.inj'),val('meas.inj'),val('meas.injN')],[{t:'Display reading (A)',b:true},val('meas.L1'),val('meas.L2'),val('meas.L3'),val('meas.N')]],{head:1}));
  let sec=2;
  for(const kind of ['phase','earth']){
   const stages=p.filter(x=>x.kind===kind);if(!stages.length)continue;
   parts.push(para(`8.${sec++} ${kind==='phase'?'Over Current Protection':'Earth Fault Protection'}:`,{b:true,sz:19,before:160,keep:true}));
   for(const st of stages){
    const ph=st.phases,n=ph.length,name=`STAGE ${st.n} (${st.id})`;
    if(!st.dt){
     parts.push(para(`PICK-UP AND DROP-OFF TEST FOR ${name}:`,{b:true,sz:18,keep:true}));
     const w0=1500,wr=Math.floor((W-w0-1100)/(n*2));
     parts.push(table([w0,...Array(n*2).fill(wr),1100],[
      [{t:'Current Setting Is',vmerge:'restart'},...ph.map(x=>({t:x==='N'?'Neutral':x+'-Phase',span:2})),{t:'Result',vmerge:'restart'}],
      [{t:'',vmerge:'cont'},...ph.flatMap(()=>['Pick-up','Drop-off']),{t:'',vmerge:'cont'}],
      [`${fmt(st.is)} A`,...ph.flatMap(x=>[val(`${st.id}.pu.${x}`),val(`${st.id}.do.${x}`)]),res(d.results?.[`${st.id}.pudo`])]],{head:2}));
     parts.push(para(`Limits: pick-up ${fmt(st.pickup?.min)} – ${fmt(st.pickup?.max)} A (setting ±5 %), drop-off ${fmt(st.dropoff?.min)} – ${fmt(st.dropoff?.max)} A (0.95 × setting ±5 %).`,{sz:16,color:'444444'}));
     parts.push(para(`TIMING TEST FOR ${name}:`,{b:true,sz:18,keep:true}));
     const fixed=[1100,1300,800,1200,1300],wph=Math.floor((W-fixed.reduce((a,b)=>a+b,0)-1000)/n);
     parts.push(table([...fixed,...Array(n).fill(wph),1000],[
      [{t:'Current setting Is',vmerge:'restart'},{t:'Curve Setting',vmerge:'restart'},{t:'TMS',vmerge:'restart'},{t:'Injected current (A)',vmerge:'restart'},{t:'Op. Time Calculated (s)',vmerge:'restart'},{t:'Actual Op. Time (s)',span:n},{t:'Result',vmerge:'restart'}],
      [...Array(5).fill({t:'',vmerge:'cont'}),...ph.map(x=>x==='N'?'Neutral':x+'-Phase'),{t:'',vmerge:'cont'}],
      ...st.timing.map((tm,i)=>[`${fmt(st.is)} A`,st.curve==='ieee'?st.func:st.curve,st.tms!=null?fmt(st.tms,4):(st.td!=null?'TD '+fmt(st.td):''),`${fmt(tm.inject)} (${tm.multiple}×Is)`,fmt(tm.expected),...ph.map(x=>val(`${st.id}.t${i}.${x}`)),res(d.results?.[`${st.id}.t${i}`])])],{head:2}));
     parts.push(para('Inverse time stages: ±40 ms or 5 %, whichever is greater.',{sz:16,color:'444444'}));
    }else{
     parts.push(para(`PICK-UP TEST FOR ${name}:`,{b:true,sz:18,keep:true}));
     const w0=1700,wr=Math.floor((W-w0-1100)/(n*2));
     parts.push(table([w0,...Array(n*2).fill(wr),1100],[
      [{t:'Current Setting Is',vmerge:'restart'},...ph.map(x=>({t:x==='N'?'Neutral':x+'-Phase',span:2})),{t:'Result',vmerge:'restart'}],
      [{t:'',vmerge:'cont'},...ph.flatMap(()=>[`TRIP @ ${fmt(st.trip)} A`,`NO TRIP @ ${fmt(st.noTrip)} A`]),{t:'',vmerge:'cont'}],
      [`${fmt(st.is)} A`,...ph.flatMap(x=>[val(`${st.id}.trip.${x}`),val(`${st.id}.notrip.${x}`)]),res(d.results?.[`${st.id}.tripnotrip`])]],{head:2}));
     parts.push(para(`TIMING TEST FOR ${name}:`,{b:true,sz:18,keep:true}));
     const fixed=[1800,1400,1600],wph=Math.floor((W-fixed.reduce((a,b)=>a+b,0)-1000)/n),tm=st.timing[0];
     parts.push(table([...fixed,...Array(n).fill(wph),1000],[
      [{t:'Current Setting Is',vmerge:'restart'},{t:'Set Time (ms)',vmerge:'restart'},{t:'Injected current (A)',vmerge:'restart'},{t:'Operating time at 2 × Is (ms)',span:n},{t:'Result',vmerge:'restart'}],
      [...Array(3).fill({t:'',vmerge:'cont'}),...ph.map(x=>x==='N'?'Neutral':x),{t:'',vmerge:'cont'}],
      [`${fmt(st.is)} A`,st.delay!=null?fmt(st.delay*1000,1):'',fmt(tm?.inject),...ph.map(x=>{const v=val(`${st.id}.t0.${x}`);return v===''||!Number.isFinite(Number(v))?v:fmt(Number(v)*1000,1)}),res(d.results?.[`${st.id}.t0`])]],{head:2}));
     parts.push(para('Definite time stages: ±40 ms or 2 %, whichever is greater.',{sz:16,color:'444444'}));
    }
   }
  }
  parts.push(headingBlock('TEST EQUIPMENT DETAIL:'));
  const eq=info.equipment||{};
  parts.push(table([800,2600,1600,1700,1450,1450],[['Sl. No','Description','Make','Equipment Sl. No','Calibration Date','Calibration Due Date'],['1',eq.description||'Secondary injection test set',eq.make||'OMICRON',eq.serial||'',eq.calibrated||'',eq.due||'']],{head:1}));
  if(info.remarks)parts.push(para([{text:'Remarks: ',b:true},info.remarks],{sz:18}));
  parts.push(para('Calculated values: SKY FIELD relay test sheet, IEC 60255-151 curve equations.',{sz:14,color:'777777',before:200}));
  return parts.join('');
 }
 function buildHeaderXml(info,s){
  const title=info.title||`OVER CURRENT AND EARTH FAULT PROTECTION RELAY (MICOM ${String(s?.model||'').slice(0,4)||'P14x'})`;
  const t=table([3200,3200,3200],[
   [{t:'SITE TEST REPORT',b:true},{t:`Customer: ${info.customer||''}`},{t:`DATE: ${info.date||''}`}],
   [{t:`Contractor’s Name: ${info.contractor||''}`},{t:info.substation||'',b:true},{t:`Contract No.: ${info.contract||''}`}],
   [{t:title,span:3,b:true}],
   [{t:`Panel No: ${info.panel||''}`},{t:`Dwg No: ${info.drawing||''}`},{t:`Feeder Name: ${info.feeder||''}`}],
   [{t:`TESTING ENGINEER\nName: ${info.tester||''}`},{t:'Signature:'},{t:`${info.witnessRole||'CSD- Engineer'}\nName: ${info.witness||''}   Signature:`}]]);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${t.replace(/\n/g,' ')}</w:hdr>`;
 }
 function buildFooterXml(){
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run('Page ',{sz:16})}<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>${run(' of ',{sz:16})}<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
 }
 // Files of the .docx package; zip(files) is fflate.zipSync with strings turned into bytes by the caller.
 function buildDocxFiles(d){
  const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  return {
   '[Content_Types].xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
   '_rels/.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
   'docProps/core.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(d.info?.title||'Relay test report')}</dc:title><dc:creator>SKY FIELD</dc:creator></cp:coreProperties>`,
   'word/_rels/document.xml.rels':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`,
   'word/styles.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
   'word/header1.xml':buildHeaderXml(d.info||{},d.settings||{}),
   'word/footer1.xml':buildFooterXml(),
   'word/document.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${buildReportXml(d)}<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="3200" w:right="1134" w:bottom="1000" w:left="1134" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>`
  };
 }

 const api={num,curveOf,parseSettingsText,expectedTime,timeLimits,pickupLimits,dropoffLimits,buildPlan,judge,buildDocxFiles,CURVE_NAME,IEC};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.SFRelay=api;
})(typeof window!=='undefined'?window:globalThis);
