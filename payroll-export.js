function sfPayrollXml(value){return String(value??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));}
// The figures of one row, shared by the Excel and the PDF so columns, amounts and notes cannot drift apart.
function sfPayrollExportValues(r,sheet,index){
 const c=payrollCalcStandalone(r,sheet.standardDays),num=sfNum;
 const divisor=r.salaryModel===2?30:Math.max(1,Math.min(31,num(sheet.standardDays)||30));
 const days=Math.min(divisor,Math.max(0,num(r.attendanceDays))),additions=num(r.otherAllowance)+num(r.otherEarnings);
 const notes=[r.notes,num(r.otherAllowance)?`بدلات أخرى: ${num(r.otherAllowance)}`:'',num(r.otherEarnings)?`مكافآت أخرى: ${num(r.otherEarnings)}`:''].filter(Boolean).join(' | ');
 return {divisor,additions,values:[index+1,r.name,r.nationality,String(r.iqama??''),String(r.employeeNo??''),r.profession,num(r.baseSalary),num(r.housingTransport),num(r.carAllowance??r.siteCar),num(r.siteAllowance),days,num(r.overtimeHours),c.attendanceSalary+num(r.siteAllowance)+additions,c.overtimeAmount,num(r.deductions),c.net,notes]};
}

// The payroll sheet in the office's own layout (the December 2026 workbook), for Excel and PDF from the same rows.
const SF_CP={heads:['م','الاسم','الجنسية','رقم الإقامة','رقم الوظيفي','المهنة','الراتب الأساسي','بدلات اخري','نصيب اليوم','عدد ايام الحضور','الراتب بالحضور','ساعات الإضافي','اجمالى الإضافي / بدل المواقع + بدل سيارة','خصم تامينات','خصومات','الاجمالى','ملاحظات'],
 signs:['إدارة شؤون الموظفين','الحسابات','مسؤول القسم','المدير العام'],months:['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']};
function sfCompanyTitle(month){const [y,m]=month.split('-').map(Number);return `مرتبات موظفين شركة سماء الميدان المحدودة فرع الرياض ( موقع الملز قسم الاختبارات ) لشهر (${m})  ${SF_CP.months[m-1]}  ${y}`}
// One row: the attendance salary covers basic + housing and transport; car, site and overtime go in their own column.
// The parts are rounded so that they add up to the net on the employee's payslip.
function sfCompanyRow(r,sheet,i){
 const r2=v=>Math.round((v+Number.EPSILON)*100)/100,lines=Array.isArray(r.deductionLines)?r.deductionLines:[],c=payrollCalcStandalone(r,sheet.standardDays),{divisor,values}=sfPayrollExportValues(r,sheet,i),base=values[6],other=values[7],days=values[10],ded=r2(values[14]),gosi=r2(lines.filter(l=>l.kind==='insurance').reduce((s,l)=>s+sfNum(l.amount),0));
 const notes=[...lines.map(l=>l.kind==='insurance'?`خصم تامينات ${l.amount}`:`خصم ${l.amount} ${l.reason}`),values[16]].filter(Boolean).join(' / ');
 const daily=r2((base+other)/divisor),pay=r2((base+other)/divisor*days),extra=r2(r2(c.gross)-pay),net=Math.max(0,r2(pay+extra-ded));
 return {divisor,values:[i+1,r.name,r.nationality,String(r.iqama??''),String(r.employeeNo??''),r.profession,base,other,daily,days,pay,values[11],extra,gosi,r2(ded-gosi),net,notes]};
}
function sfCompanyRows(sheet){
 const rows=sfSortPayrollRows(sheet.rows).map((r,i)=>sfCompanyRow(r,sheet,i)),totals=[];
 for(let k=6;k<16;k++)totals.push(Math.round(rows.reduce((s,r)=>s+r.values[k],0)*100)/100);
 return {rows,totals};
}
function sfCompanyWorkbook(template,sheet){
 const files=fflate.unzipSync(template),{rows,totals}=sfCompanyRows(sheet),L=[...'ABCDEFGHIJKLMNOPQ'],last=rows.length+2,T=last+1,x=sfPayrollXml;
 const cell=(col,n,s,v,f)=>`<c r="${col}${n}" s="${s}"${f||v===''||v==null?'':typeof v==='number'?'':' t="inlineStr"'}>${f?`<f>${x(f)}</f><v>${v}</v>`:v===''||v==null?'':typeof v==='number'?`<v>${v}</v>`:`<is><t xml:space="preserve">${x(v)}</t></is>`}</c>`;
 const row=(n,ht,cells)=>`<row r="${n}" ht="${ht}" customHeight="1">${cells.join('')}</row>`,number=v=>/^[1-9]\d{0,14}$/.test(v)?Number(v):v;
 const out=[row(1,36,L.map((c,i)=>cell(c,1,44,i?'':sfCompanyTitle(sheet.month)))),row(2,45,L.map((c,i)=>cell(c,2,[22,23,23,23,23,23,23,23,24,24,24,24,34,34,23,23,23][i],SF_CP.heads[i])))];
 const look=[18,25,11,11,26,21,26,26,27,21,26,21,21,21,21,27,40];
 rows.forEach(({divisor,values},i)=>{const n=i+3,lines=Math.ceil(String(values[16]||'').length/30),formula={I:`ROUND((H${n}+G${n})/${divisor},2)`,K:`ROUND((H${n}+G${n})/${divisor}*J${n},2)`,P:`MAX(0,ROUND(K${n}+M${n}-N${n}-O${n},2))`};
  out.push(row(n,Math.max(36,lines*20),L.map((c,k)=>cell(c,n,look[k],k===3||k===4?number(values[k]):values[k],formula[c]))))});
 out.push(row(T,39,L.map((c,k)=>k<6?cell(c,T,46,k?'':'الاجمالى'):k===16?cell(c,T,30,''):cell(c,T,k===15?29:28,totals[k-6],`SUM(${c}3:${c}${last})`))));
 out.push(row(T+1,39,L.map((c,k)=>cell(c,T+1,47,{0:SF_CP.signs[0],4:SF_CP.signs[1],8:SF_CP.signs[2],12:SF_CP.signs[3]}[k]||''))),row(T+2,62.25,L.map(c=>cell(c,T+2,45,''))));
 const merges=['A1:Q1',`A${T}:F${T}`,`A${T+1}:D${T+1}`,`E${T+1}:H${T+1}`,`I${T+1}:K${T+1}`,`M${T+1}:Q${T+1}`,`A${T+2}:Q${T+2}`],key='xl/worksheets/sheet1.xml';
 files[key]=fflate.strToU8(fflate.strFromU8(files[key]).replace('<sheetData></sheetData>',()=>`<sheetData>${out.join('')}</sheetData>`).replace('<mergeCells></mergeCells>',`<mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${m}"/>`).join('')}</mergeCells>`));
 const book='xl/workbook.xml';files[book]=fflate.strToU8(fflate.strFromU8(files[book]).replace('<definedNames></definedNames>',`<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'الأختبارات'!$A$1:$Q$${T+2}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'الأختبارات'!$1:$2</definedName></definedNames>`));
 return fflate.zipSync(files,{level:6});
}
function sfCompanyPdf(sheet,password=''){
 const {rows,totals}=sfCompanyRows(sheet),yellow='#ffff00',red='#ff0000',w=[2.4,17,5.2,9.6,6.2,13.6,7.8,7,6.7,8.8,8.3,7.6,10.4,6.6,6.3,8.8,16.5];
 return sfTablePdf({title:sfCompanyTitle(sheet.month),sub:sheet.status==='approved'?'':'مسودة غير معتمدة',cols:SF_CP.heads.map((t,i)=>({t,w:w[i]})),rows:rows.map(r=>r.values.map(v=>String(v??''))),
  foot:[{v:'الاجمالى',span:6,bg:yellow,fg:red,px:30},...totals.map((v,k)=>k===9?{v:String(v),bg:yellow,fg:red,px:27}:{v:String(v),px:23}),''],
  labels:SF_CP.signs,size:21,password,look:{bar:yellow,title:red,head:'#b7dee8',headText:red,line:'#000',text:'#000',plain:true,font:"Calibri,'Segoe UI',Tahoma,Arial,sans-serif"}});
}

// ── Attendance of the month, one line per employee ──
// data: the answer of sf_payroll_files: the rows of the approved sheet and each person's approved days.
const SF_ATT_KEY={inside:['د','داخل الرياض','#2f6fb3','#fff'],outside:['خ','خارج الرياض','#7b4fb0','#fff'],office:['ك','مكتب','#cfd8e3','#26394d'],paid:['ج','إجازة مدفوعة','#9fd3ad','#1d4d2b'],unpaid:['ج','إجازة بدون راتب','#f2c879','#5a3a00'],absent:['غ','غياب','#d9534f','#fff'],friday:['ع','جمعة','#f7f9fb','#9aa9b8'],none:['—','غير مسجل','#fff','#9aa9b8']};
function sfAttendanceCodes(days,month){
 const by=new Map((days||[]).map(d=>[String(d.day).slice(0,10),d])),[y,m]=month.split('-').map(Number);
 return Array.from({length:new Date(Date.UTC(y,m,0)).getUTCDate()},(_,i)=>{
  const d=by.get(`${month}-${String(i+1).padStart(2,'0')}`);
  if(d)return d.status==='leave'?(['annual','sick','emergency'].includes(d.leave_type)?'paid':'unpaid'):SF_ATT_KEY[d.status]?d.status:'none';
  return new Date(Date.UTC(y,m-1,i+1)).getUTCDay()===5?'friday':'none';
 });
}
function sfAttendancePdf(data,password=''){
 const rows=sfSortPayrollRows(data.rows).map(r=>({r,codes:sfAttendanceCodes(data.attendance?.[r.engineerId],data.month)})),days=rows[0]?.codes.length||31,[y,m]=data.month.split('-').map(Number);
 const totals=[['داخل','inside'],['خارج','outside'],['مكتب','office'],['إجازة','paid'],['بدون راتب','unpaid'],['غياب','absent']],used=new Set(rows.flatMap(x=>x.codes));
 return sfTablePdf({title:`حضور شركة سماء الميدان، ${SF_CP.months[m-1]} ${y}`,sub:'معتمد',cols:[{t:'الموظف',w:13,start:true},...Array.from({length:days},(_,i)=>({t:String(i+1),w:2.35})),...totals.map(([t])=>({t,w:2.9}))],
  rows:rows.map(({r,codes})=>[{v:r.name,sub:r.employeeNo,b:true},...codes.map(k=>({v:SF_ATT_KEY[k][0],bg:SF_ATT_KEY[k][2],fg:SF_ATT_KEY[k][3],b:!['friday','none'].includes(k)})),...totals.map(([,k])=>({v:String(codes.filter(c=>c===k).length),b:true}))]),
  key:Object.entries(SF_ATT_KEY).filter(([k])=>used.has(k)).map(([,[v,t,bg,fg]])=>({v,t,bg,fg})),sign:['المدير العام','إدارة شؤون الموظفين'],size:20,password});
}

// ── The files themselves ──
const sfPayrollFileName=(what,month,ext,draft=false)=>`${what} قسم الاختبارات شهر ${Number(month.slice(5))}-${month.slice(0,4)}${draft?' - مسودة':''}.${ext}`;
async function sfPayrollTemplate(){
 if(typeof fflate==='undefined')throw Error('fflate');
 const response=await fetch('company-payroll-template.xlsx?v=20261230-office');if(!response.ok)throw Error('template');
 return new Uint8Array(await response.arrayBuffer());
}
// A number makes the file ask for it when it is opened (HR's files); the administrator's files are not locked.
async function sfPayrollExcelFile(sheet,number=''){const book=sfCompanyWorkbook(await sfPayrollTemplate(),sheet);return number?sfLockWorkbook(book,number):book}

// The buttons of the payroll page.
async function sfPayrollDownload(make){
 try{await make()}catch(error){console.warn('Payroll file',error);alert(sfLang('The file could not be prepared. Check the connection, then try again.','تعذر تجهيز الملف. تحقق من الاتصال ثم أعد المحاولة.'))}
}
function sfPayrollSheetToExport(id){
 const sheet=payrollSheetForAction(id);if(sheet?.rows?.length)return sheet;
 alert(sfLang('This sheet has no employees yet.','لا يوجد موظفون في هذا الكشف بعد.'));return null;
}
async function payrollExportXlsx(id=''){
 const sheet=sfPayrollSheetToExport(id);if(!sheet)return;
 await sfPayrollDownload(async()=>sfSaveFile(await sfPayrollExcelFile(sheet),sfPayrollFileName('كشف رواتب',sheet.month,'xlsx',sheet.status!=='approved')));
}
async function payrollPrint(id=''){
 const sheet=sfPayrollSheetToExport(id);if(!sheet)return;
 await sfPayrollDownload(async()=>sfSaveFile(await sfCompanyPdf(sheet),sfPayrollFileName('كشف رواتب',sheet.month,'pdf',sheet.status!=='approved')));
}
// The approved days of an approved sheet.
async function sfPayrollAttendanceFile(){
 const sheet=sfCurrentPayroll;if(sheet?.status!=='approved')return;
 await sfPayrollDownload(async()=>{const {data,error}=await sfDb.rpc('sf_payroll_files',{p_month:sheet.month});if(error)throw error;sfSaveFile(await sfAttendancePdf(data),sfPayrollFileName('حضور',sheet.month,'pdf'))});
}
