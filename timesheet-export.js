// The month's timesheet as a PDF, one A4 landscape page per engineer, in the office's own layout. Approved days only.
const SF_TS={A:['Attendance','#e2e8f0','#10263f'],F:['Friday','#fef3c7','#9a4a05'],V:['Vacation','#d9f0e0','#1d5b33'],S:['Sick leave','#dbeafe','#1e4a80'],U:['Unpaid leave','#fde2c4','#7a3d00'],X:['Absent','#f8d3d0','#8f1d18']};
const sfTimesheetDate=d=>`${d.slice(8)}-${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(d.slice(5,7))-1]}-${d.slice(0,4)}`;
function sfTimesheetModel(member,rows,month,projectList){
 const own=rows.filter(r=>r.user_id===member.user_id&&r.review==='approved'&&r.day.startsWith(month+'-')),byDay=new Map();
 for(const r of own){if(byDay.has(r.day))throw Error('Duplicate attendance date: '+r.day);byDay.set(r.day,r)}
 const worked=r=>['inside','outside','office'].includes(r.status),ids=[...new Set(own.filter(r=>worked(r)&&r.project_id).map(r=>String(r.project_id)))];
 const days=monthDates(month).map(day=>{
  const r=byDay.get(day),friday=isWeekend(day);let code=friday?'F':'';
  if(r)code=worked(r)?'A':r.status==='absent'?'X':r.status==='leave'?{sick:'S',unpaid:'U'}[r.leave_type]||'V':code;
  return {day,friday,code,overtime:code==='A'?Number(r.overtime)||0:0,project:code==='A'&&r.project_id?ids.indexOf(String(r.project_id))+1:0};
 });
 const count=k=>days.filter(d=>d.code===k).length,name=id=>projectList.find(p=>String(p.id)===id)?.name||id;
 return {member,month,days,count:own.length,counts:Object.fromEntries(['',...Object.keys(SF_TS)].map(k=>[k,count(k)])),
  overtime:days.reduce((s,d)=>s+d.overtime,0),fridayOvertime:days.reduce((s,d)=>s+(d.friday?d.overtime:0),0),
  projects:ids.map((id,i)=>({name:name(id),days:days.filter(d=>d.project===i+1).length})),office:days.filter(d=>d.code==='A'&&!d.project).length};
}
// The lines under the table.
function sfTimesheetSummary(m){
 const n=m.counts,first=m.days[0].day,last=m.days.at(-1).day,days=k=>k+(k===1?' day':' days'),rest=m.days.filter(d=>d.code==='F').map(d=>sfTimesheetDate(d.day).slice(0,6)),fridays=m.days.filter(d=>d.friday&&d.code==='A').length;
 const isolate=s=>'\u2068'+s+'\u2069',many=m.projects.length>1;
 return [[`Period Summary: ${sfTimesheetDate(first)} to ${sfTimesheetDate(last)}`,`Total Calendar Days: ${m.days.length}`,`Working Days (A): ${n.A}${fridays?`, ${fridays} on Friday`:''}`,`Fridays (F): ${n.F}${rest.length?` (${rest.join(', ')})`:''}`,
   ...['V','S','U','X'].filter(k=>n[k]).map(k=>`${SF_TS[k][0]} (${k}): ${n[k]}`),...(n['']?[`Not recorded: ${n['']}`]:[]),...(m.overtime?[`Overtime: ${m.overtime} hours${m.fridayOvertime?`, ${m.fridayOvertime} on Friday`:''}`]:[])],
  [...m.projects.map((p,i)=>`${many?`${i+1} = `:'Project: '}${isolate(p.name)} (${days(p.days)})`),...(m.office?[`Sky Field office (${days(m.office)})`]:[])]].filter(l=>l.length);
}
function sfTimesheetPage(m,logo=null){
 // Drawn in the units of the office's sample (1307 wide), at 300 dots per inch.
 const cv=document.createElement('canvas');cv.width=3508;cv.height=2480;const x=cv.getContext('2d'),W=1307,L=53,R=1254;x.scale(cv.width/W,cv.width/W);
 const navy='#10263f',line='#94a3b8',ink='#0f2036',soft='#f1f5f9',grey='#64748b',font="Arial,Helvetica,'Segoe UI',Tahoma,sans-serif";x.textBaseline='middle';x.direction='ltr';
 const face=(px,bold=true)=>{x.font=`${bold?'bold ':''}${px}px ${font}`};
 const box=(l,t,w,h,bg,edge=line,thick=1.6)=>{if(bg){x.fillStyle=bg;x.fillRect(l,t,w,h)}if(edge){x.strokeStyle=edge;x.lineWidth=thick;x.strokeRect(l,t,w,h)}};
 // One line of text, made smaller when it is wider than its place.
 const text=(s,at,y,{px=13,bold=true,fg=ink,align='center',max=0}={})=>{face(px,bold);while(max&&px>7&&x.measureText(s).width>max)face(px-=.5,bold);x.fillStyle=fg;x.textAlign=align;x.fillText(s,at,y);return x.measureText(s).width};
 const wrap=(words,gap,max)=>{const out=[];for(const w of words){const next=out.length?out.at(-1)+gap+w:w;if(out.length&&x.measureText(next).width<=max)out[out.length-1]=next;else out.push(w)}return out};
 x.fillStyle='#fff';x.fillRect(0,0,W,W);
 // Heading
 if(logo)x.drawImage(logo,L,62,232,232*logo.height/logo.width);else text('SKY FIELD COMPANY LIMITED',L,84,{px:16,align:'left',fg:navy});
 const mid=(L+R)/2,first=m.days[0].day,last=m.days.at(-1).day;
 text('MONTHLY T&C ENGINEERS TIME SHEET',mid,69,{px:23,fg:navy});text('COST CONTROL CARD',mid,93,{px:15,fg:'#475569'});text(`MONTH & YEAR: ${sfTimesheetDate(first)} TO ${sfTimesheetDate(last)}`,mid,114,{px:14});
 x.fillStyle=navy;x.fillRect(L,124,R-L,3);
 // Codes and total
 const n=m.counts,other=m.days.length-n.A-n.F,total=`${m.days.length} Days (${n.A} Work + ${n.F} Fri${other?` + ${other} Other`:''})`,tw=212,t0=R-tw-124;
 box(L,146,R-L,33,'#fff','#cbd5e1');box(L,146,165,33,soft,'#cbd5e1');box(t0,146,124,33,soft,'#cbd5e1');x.beginPath();x.moveTo(R-tw,146);x.lineTo(R-tw,179);x.stroke();
 text('ATTENDANCE CODES:',L+82.5,163);text('TOTAL DAYS:',t0+62,163);text(total,R-tw/2,163,{max:tw-16});
 let at=L+176;for(const k of Object.keys(SF_TS).filter(k=>'AFV'.includes(k)||n[k])){const [t,bg,fg]=SF_TS[k];box(at,155,20,15,bg,k==='F'?'#d97706':line,1.2);text(k,at+10,163,{px:11,fg});at+=28+text(t,at+28,163,{align:'left',fg:'#334155'})+20}
 // Table
 const cols=[27,164,89,44],dl=L+324,dw=(R-80-dl)/m.days.length,top=197,rows=[['REG.',d=>d.code,60]];
 if(m.overtime)rows.push(['O.T.',d=>d.overtime?String(d.overtime):'',30]);if(m.projects.length>1)rows.push(['PROJ.',d=>d.project?String(d.project):'',30]);
 let l=L;['#','NAME & SURNAME','EMPLOYEE NO.','TYPE'].forEach((t,i)=>{box(l,top,cols[i],73,navy);text(t,l+cols[i]/2,top+37,{px:11,fg:'#fff',max:cols[i]-6});l+=cols[i]});box(R-80,top,80,73,navy);text('Remarks',R-40,top+37,{px:11,fg:'#fff'});
 const body=top+73,high=rows.reduce((s,r)=>s+r[2],0)+(rows.length===1?11:0);if(rows.length===1)rows[0][2]=high;
 m.days.forEach((d,i)=>{const a=dl+i*dw,c=a+dw/2,o=d.friday?'#b45309':null;box(a,top,dw,22,o||navy);text(String(i+1),c,top+11.5,{px:10.5,fg:'#fff'});box(a,top+22,dw,32,o||'#1f3a63');text(d.day.slice(8),c,top+32,{px:10,fg:'#fff'});text(sfTimesheetDate(d.day).slice(3,6),c,top+44,{px:10,fg:'#fff'});
  box(a,top+54,dw,19,d.friday?'#fef3c7':'#e2e8f0');text(['SUN','MON','TUE','WED','THU','FRI','SAT'][new Date(d.day+'T12:00:00Z').getUTCDay()],c,top+64,{px:9.5,fg:d.friday?'#9a4a05':ink,max:dw-2});
  let y=body;for(const [type,value,h] of rows){const v=value(d),leave=type==='REG.'&&!'AF'.includes(v);box(a,y,dw,h,d.friday?'#fef3c7':leave&&v?SF_TS[v][1]:'#fff');if(v)text(v,c,y+h/2+.5,{px:type==='REG.'?14:11,fg:type==='REG.'?(v==='A'?ink:SF_TS[v][2]):'#334155',max:dw-3});y+=h}});
 box(L,body,27,high,'#fff');text('1',L+13.5,body+high/2);
 const name=String(m.member.name||''),arabic=/[\u0600-\u06ff]/.test(name);box(L+27,body,164,high,'#fff');const px=arabic?16:13;face(px);const names=wrap(name.split(/\s+/),' ',150);
 x.direction=arabic?'rtl':'ltr';names.forEach((s,i)=>text(s,arabic?L+184:L+35,body+high/2+(i-(names.length-1)/2)*(px+5),{px,align:arabic?'right':'left',max:150}));x.direction='ltr';
 box(L+191,body,89,high,'#fff');text(String(m.member.employee_no||m.member.engineer_id||''),L+235.5,body+high/2,{fg:'#334155',max:82});
 let y=body;for(const [type,,h] of rows){box(L+280,y,44,h,'#fff');text(type,L+302,y+h/2,{px:12,max:40});y+=h}
 box(R-80,body,80,high,'#fff');text(n.A+n.F===m.days.length?'1 month':n.A+(n.A===1?' day':' days'),R-40,body+high/2,{px:12.5});
 face(12.5);const lines=sfTimesheetSummary(m).flatMap(parts=>wrap(parts,'  |  ',R-L-28)),deep=lines.length*21+12;box(L,y,R-L,deep,soft);lines.forEach((s,i)=>text(s,L+13,y+17+i*21,{px:12.5,align:'left',max:R-L-26}));
 x.strokeStyle=line;x.lineWidth=2;x.strokeRect(L,top,R-L,y+deep-top);
 // Foot
 x.fillStyle='#cbd5e1';x.fillRect(L,852,R-L,1.6);text('SKY FIELD COMPANY LIMITED  |  Approved attendance',L,874,{bold:false,px:13,fg:grey,align:'left'});text('Page 1 of 1',R,874,{bold:false,px:13,fg:grey,align:'right'});
 return cv;
}
const sfTimesheetFilename=(member,month)=>'Timesheet_'+String(member.employee_no||member.engineer_id).replace(/[^\w-]/g,'_')+'_'+month+'.pdf';
let sfTimesheetLogo;
// The file is still made when the logo cannot be loaded; the next download tries again.
async function sfTimesheetLogoImage(){if(!sfTimesheetLogo){const img=new Image();img.src='skyfield-logo.webp';try{await img.decode();sfTimesheetLogo=img}catch{return null}}return sfTimesheetLogo}
function sfTimesheetDownload(bytes,name,type){const url=URL.createObjectURL(new Blob([bytes],{type})),link=document.createElement('a');link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}
let sfSimpleListReady=false;
function renderTimesheetControls(){
 if(!me)return;document.body.classList.toggle('sf-simple-timesheet',me.role!=='admin');$('timesheetExportPanel').open=me.role!=='admin';if(me.role!=='admin'){$('monthlySection').querySelector('h2').textContent=language==='en'?'Expenses & Timesheets':'المصروفات والتايم شيت';$('tabReports').textContent=language==='en'?'Expenses & Timesheets':'المصروفات والتايم شيت';
  // Engineers keep their own list of attendance and expenses (status, rejection reason, edit, resubmit, withdraw).
  const sw=document.querySelectorAll('[data-approval-type]');if(sw[0])sw[0].textContent=language==='en'?'My attendance':'حضوري';if(sw[1])sw[1].textContent=language==='en'?'My expenses':'مصروفاتي';
  const engFilter=$('approvalEngineer')?.closest('label');if(engFilter)engFilter.hidden=true;
  if(!sfSimpleListReady){sfSimpleListReady=true;$('approvalState').value='all';if(typeof renderApprovalTable==='function')renderApprovalTable();}
 }const list=me.role==='admin'?(typeof approvalPeople==='function'?approvalPeople():members):members.filter(m=>m.user_id===me.user_id),previous=$('timesheetEngineer').value;
 $('timesheetEngineer').innerHTML=list.map(m=>`<option value="${esc(m.user_id)}">${esc(m.name)} — ${esc(m.employee_no||m.engineer_id)}</option>`).join('');$('timesheetEngineer').value=list.some(m=>m.user_id===previous)?previous:me.user_id;
 if(!$('timesheetEngineer').value&&list.length)$('timesheetEngineer').value=list[0].user_id;
 $('timesheetAll').hidden=me.role!=='admin';
}
async function exportEngineerTimesheets(all=false){
 if(!me)throw Error('Sign in first');if(all&&me.role!=='admin')throw Error('Administrator access required');
 const month=$('month').value;if(me.role!=='admin')$('timesheetEngineer').value=me.user_id;
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error(language==='en'?'Choose a valid month.':'اختر الشهر.');
 const targets=all?members.filter(m=>m.role==='engineer'):members.filter(m=>m.user_id===$('timesheetEngineer').value&&(me.role==='admin'||m.user_id===me.user_id));if(!targets.length)throw Error('Select an engineer.');
 const [year,number]=month.split('-').map(Number),end=`${number===12?year+1:year}-${String(number===12?1:number+1).padStart(2,'0')}-01`;
 $('timesheetOne').disabled=true;$('timesheetAll').disabled=true;
 try{
  const [rows,english,logo]=await Promise.all([allRows('sf_daily_records',month+'-01',end),loadEnglishNames(),sfTimesheetLogoImage()]),files={},skipped=[];
  for(const member of targets){const model=sfTimesheetModel({...member,name:english.get(member.user_id)||member.name},rows,month,projects);if(!model.count){skipped.push(member.name);continue}files[sfTimesheetFilename(member,month)]=await sfPagesPdf([sfTimesheetPage(model,logo)])}
  const names=Object.keys(files);if(!names.length)throw Error(language==='en'?'No approved attendance for this month yet. Pending and rejected records are not exported.':'لا يوجد حضور معتمد لهذا الشهر حتى الآن. السجلات المعلقة والمرفوضة لا تدخل الكشف.');
  if(all)sfTimesheetDownload(fflate.zipSync(files,{level:0}),'SkyField_Timesheets_'+month+'.zip','application/zip');else sfTimesheetDownload(files[names[0]],names[0],'application/pdf');
  message(language==='en'?`Exported ${names.length} timesheet(s). ${skipped.length?skipped.length+' engineers had no matching records.':''}`:`تم تصدير ${names.length} تايم شيت. ${skipped.length?'تم تجاوز '+skipped.length+' مهندس لعدم وجود سجلات مطابقة.':''}`);
 }finally{$('timesheetOne').disabled=false;$('timesheetAll').disabled=false}
}
function setupTimesheetExports(){
 Object.assign(translations,{'تصدير تايم شيت لكل مهندس':'Export engineer timesheets','المهندس':'Engineer','ملف PDF بكل أيام الشهر، من الحضور المعتمد فقط.':'A PDF with every day of the month, from approved attendance only.','تنزيل التايم شيت PDF':'Download timesheet PDF','تنزيل PDF للمهندس':'Download engineer PDF','تنزيل الجميع ZIP':'Download all as ZIP'});
 $('timesheetOne').onclick=()=>run(()=>exportEngineerTimesheets(false));$('timesheetAll').onclick=()=>run(()=>exportEngineerTimesheets(true));
}
