// SKY FIELD — Proforma invoices, installments and payments.
// Function declarations only (moved from index.html); nothing runs when this file loads.
function setPaymentMethod(value){
  paymentMethod=value==='lc'?'lc':'bank_transfer';
  lcApplicable=paymentMethod==='lc';
  paymentConditionOverrideEn='';paymentConditionOverrideAr='';
  const bank=conds.find(c=>c.cat==='Payment – Bank');
  if(bank&&!bank.modified){bank.text=paymentBankConditionText('en');bank.textAr=paymentBankConditionText('ar');}
  updatePaymentTermControls();refreshPaymentCondition();buildConds();renderQuot();
}
function sfNormalizePaymentRecord(pay){
  const x={...(pay||{})};
  x.amount=Math.max(0,parseFloat(x.amount)||0);
  x.receipts=Array.isArray(x.receipts)?x.receipts.filter(r=>(parseFloat(r.amount)||0)>0).map(r=>({...r,amount:Math.max(0,parseFloat(r.amount)||0)})):[];
  if(!x.receipts.length&&x.status==='paid'&&x.amount>0){
    x.receipts=[{id:'rcpt_legacy_'+String(x.sourceProformaId||Date.now()),amount:x.amount,date:x.receivedDate||x.date||'',reference:x.paymentReference||'',method:x.paymentMethod||'Bank Transfer',createdAt:x.receivedDate||new Date().toISOString()}];
  }
  x.receivedAmount=Math.min(x.amount,x.receipts.reduce((sum,r)=>sum+(parseFloat(r.amount)||0),0));
  x.status=x.receivedAmount<=0?'pending':(x.receivedAmount+0.005>=x.amount?'paid':'partial');
  return x;
}
function paymentReceivedAmount(pay){return sfNormalizePaymentRecord(pay).receivedAmount}
function paymentRemainingAmount(pay){const x=sfNormalizePaymentRecord(pay);return Math.max(0,x.amount-x.receivedAmount)}
// Proforma invoices with no billing entry on a project (not linked, or linked to a missing project).
function sfUnlinkedProformas(){return(typeof proformaInvoices!=='undefined'?proformaInvoices:[]).filter(pi=>!(pi&&pi.projectId&&getInvoicePaymentRecord(pi.projectId,pi.id)?.payment))}
function sfUnlinkedProformaTotal(){return sfUnlinkedProformas().reduce((s,pi)=>{try{return s+(sfNum(resolvedProformaCalculation(pi).grandTotal)||0)}catch(_){return s}},0)}
function paymentBankConditionText(lang='en'){
  if(!lcApplicable)return lang==='ar'
    ? 'يتحمل العميل جميع رسوم التحويلات البنكية وأي رسوم مالية ذات صلة.'
    : 'All bank transfer charges and related financial charges shall be borne solely by the Client.';
  const payerEn=lcBankCharges==='shared'?'equally by the Customer and the Beneficiary':lcBankCharges==='beneficiary'?'solely by the Beneficiary':'solely by the Customer';
  const payerAr=lcBankCharges==='shared'?'بالتساوي بين العميل والمستفيد':lcBankCharges==='beneficiary'?'بالكامل من قبل المستفيد':'بالكامل من قبل العميل';
  return lang==='ar'
    ? `تُتحمل جميع رسوم التحويلات البنكية وإصدار الاعتماد المستندي وتأكيده وإبلاغه وتعديله وتمديده وفروقات المستندات والتفاوض وأي رسوم مالية ذات صلة ${payerAr}.`
    : `All bank transfer charges and all L/C issuance, advising, confirmation, amendment, extension, discrepancy, negotiation, and related financial charges shall be borne ${payerEn}.`;
}

function generatedPaymentConditionText(lang='en'){
  const days=Math.max(0,parseInt(paymentDueDays)||0);
  const ar=lang==='ar';
  const transferInstruction=ar
    ? ' وتُسدد جميع الدفعات مقابل فاتورة صادرة من شركة سماء الميدان، عن طريق تحويل بنكي من الحساب البنكي الرسمي للعميل إلى الحساب المبين في الفاتورة.'
    : " All payments shall be made against Sky Field Company's invoice by bank transfer from the Customer's official corporate bank account to the bank account stated on the invoice.";
  if(lcApplicable){
    const advance=Math.min(100,Math.max(0,parseFloat(lcAdvancePct)||0)),balance=100-advance;
    const lcEn=lcType==='confirmed_at_sight'?'confirmed irrevocable L/C at sight':'irrevocable L/C at sight';
    const lcArticle=lcType==='confirmed_at_sight'?'a':'an';
    const lcAr=lcType==='confirmed_at_sight'?'اعتمادًا مستنديًا مؤكدًا وغير قابل للإلغاء ومستحق الدفع عند الاطلاع':'اعتمادًا مستنديًا غير قابل للإلغاء ومستحق الدفع عند الاطلاع';
    const applicant=lcApplicantName(),beneficiary=lcBeneficiary||'Sky Field Company Limited',docsEn=lcDocumentsPhrase('en'),docsAr=lcDocumentsPhrase('ar');
    const basisEn=lcPaymentBasis==='after_completion'?'after completion of the work':'against monthly progress invoices';
    const basisAr=lcPaymentBasis==='after_completion'?'بعد اكتمال الأعمال':'مقابل فواتير التقدم الشهرية';
    const valueBasisEn=lcCalculationBasis==='including_vat'?'including VAT':'excluding VAT';
    const valueBasisAr=lcCalculationBasis==='including_vat'?'شاملة ضريبة القيمة المضافة':'غير شاملة ضريبة القيمة المضافة';
    const bankEn=lcAcceptableBank?` The issuing bank shall be ${lcAcceptableBank} or another bank accepted in writing by the Beneficiary.`:'';
    const bankAr=lcAcceptableBank?` ويكون البنك المصدر هو ${lcAcceptableBank} أو أي بنك آخر يقبله المستفيد كتابيًا.`:'';
    const validityEn=lcValidityDays?` The L/C shall remain valid for at least ${sfNumberWithDigits(lcValidityDays,'en')} calendar days after the expected completion date.`:'';
    const validityAr=lcValidityDays?` ويظل الاعتماد ساريًا لمدة لا تقل عن ${sfNumberWithDigits(lcValidityDays,'ar')} يومًا تقويميًا بعد تاريخ الإنجاز المتوقع.`:'';
    if(ar)return `شروط الدفع — الاعتماد المستندي (L/C):\n(أ) دفعة التعبئة: يدفع العميل ${advance}% من قيمة أمر الشراء عن طريق التحويل البنكي خلال ${sfNumberWithDigits(lcAdvanceDays,'ar')} أيام تقويمية من تاريخ توقيع أمر الشراء، وفي جميع الأحوال قبل بدء التعبئة.\n(ب) دفعة التقدم: يفتح العميل خلال ${sfNumberWithDigits(lcOpenDays,'ar')} أيام تقويمية من توقيع أمر الشراء وقبل التعبئة ${lcAr} لصالح ${beneficiary}، وبعملة ${lcCurrency}، يغطي نسبة ${balance}% من قيمة أمر الشراء ${valueBasisAr}. ويتم السحب ${basisAr}.${bankAr}\n(ج) شرط التوقيع خلال ${sfNumberWithDigits(lcDocumentDays,'ar')} يومًا: إذا لم يوقع طالب الاعتماد (${applicant}) على أي من المستندات المطلوبة (${docsAr}) أو يرفضها بملاحظات كتابية مبررة خلال ${sfNumberWithDigits(lcDocumentDays,'ar')} يومًا تقويميًا من تاريخ ثبوت الاستلام، فيحق للمستفيد تقديم المستندات والتفاوض على الاعتماد دون توقيع طالب الاعتماد، بموجب إقرار من المستفيد مع ما يثبت الإرسال أو الاستلام.\n(د) التزام دفع مستقل: تُسدد جميع المبالغ المستحقة إلى ${beneficiary} في مواعيدها دون ربطها بتحصيل العميل من المالك أو العميل النهائي أو أي طرف ثالث. ويمنح تأخر السداد شركة سماء الميدان تمديدًا مناسبًا للمدة واسترداد التكاليف الإضافية الموثقة، دون الإخلال بحقها في تعليق الأعمال وفق شرط تأخر السداد.\n(هـ) الصياغة والقواعد: يقدم العميل مسودة الاعتماد وقائمة المستندات إلى ${beneficiary} للمراجعة والموافقة الكتابية قبل الإصدار. ويخضع الاعتماد إلى ${lcRules}، ولا يسري أي تعديل دون موافقة المستفيد كتابيًا.${validityAr}`;
    return `Payment Terms — Letter of Credit (L/C):\n(a) Mobilization Payment: The Customer shall pay ${advance}% of the Purchase Order value by bank transfer within ${sfNumberWithDigits(lcAdvanceDays,'en')} calendar days from signing the Purchase Order and, in all cases, before mobilization.\n(b) Progress Payment: Within ${sfNumberWithDigits(lcOpenDays,'en')} calendar days from signing the Purchase Order and before mobilization, the Customer shall open ${lcArticle} ${lcEn} in favour of ${beneficiary}, in ${lcCurrency}, covering ${balance}% of the Purchase Order value ${valueBasisEn}. Drawings shall be made ${basisEn}.${bankEn}\n(c) Mandatory Countersignature Clause — ${sfNumberWithDigits(lcDocumentDays,'en')} calendar days: If any of the required documents (${docsEn}) are not countersigned by the Applicant (${applicant}) or rejected with justified written comments within ${sfNumberWithDigits(lcDocumentDays,'en')} calendar days from confirmed receipt, the Beneficiary may present and negotiate under the L/C without the Applicant's countersignature by providing a Beneficiary declaration together with evidence of submission or receipt.\n(d) Independent Payment Obligation: All amounts due to ${beneficiary} shall be paid on time and shall not be conditional upon or linked to the Customer's receipt of payment from the Project Owner, End Client, or any other third party. Payment delay shall entitle Sky Field Company to a corresponding extension of time and reimbursement of documented additional costs, without prejudice to its right to suspend work under the late-payment condition.\n(e) L/C Wording and Rules: The Customer shall submit the draft L/C and document list to ${beneficiary} for written review and acceptance before issuance. The L/C shall be subject to ${lcRules}, and no amendment shall become effective without the Beneficiary's written acceptance.${validityEn}`;
  }
  if(paymentTermType==='full_advance') return (ar?'شروط الدفع: تُدفع نسبة 100% مقدمًا عند إصدار أمر الشراء وقبل تعبئة الموارد أو بدء العمل.':'Payment Terms: 100% advance payment shall be made upon Purchase Order issuance and before mobilization or commencement of the work.')+transferInstruction;
  if(paymentTermType==='advance_balance'){
    const pct=Math.min(100,Math.max(0,parseFloat(paymentAdvancePct)||0));
    const bal=100-pct;
    if(paymentBalanceBasis==='monthly_progress') {
      return (ar?`شروط الدفع: تُدفع نسبة ${pct}% مقدمًا عند إصدار أمر الشراء، وتُفوتر النسبة المتبقية البالغة ${bal}% شهريًا وفق نسبة الأعمال المنجزة والمعتمدة، وتُسدد خلال ${days} يومًا من تاريخ الفاتورة.`:`Payment Terms: ${pct}% advance payment shall be made upon Purchase Order issuance. The remaining ${bal}% shall be invoiced monthly based on the approved percentage of completed work and shall be paid within ${days} days from the invoice date.`)+transferInstruction;
    }
    return (ar?`شروط الدفع: تُدفع نسبة ${pct}% مقدمًا عند إصدار أمر الشراء، وتُسدد النسبة المتبقية البالغة ${bal}% خلال ${days} يومًا بعد اكتمال العمل وتقديم الفاتورة.`:`Payment Terms: ${pct}% advance payment shall be made upon Purchase Order issuance, and the remaining ${bal}% shall be paid within ${days} days after completion of the work and submission of the invoice.`)+transferInstruction;
  }
  if(paymentTermType==='after_completion') return (ar?`شروط الدفع: تُفوتر نسبة 100% من قيمة العقد بعد اكتمال العمل، وتُسدد خلال ${days} يومًا من تاريخ الفاتورة.`:`Payment Terms: 100% of the contract value shall be invoiced after completion of the work and shall be paid within ${days} days from the invoice date.`)+transferInstruction;
  if(paymentTermType==='monthly_progress') return (ar?`شروط الدفع: تُصدر الفواتير وفق التقدم الشهري المعتمد أو كشوف الساعات الموقعة، وتُسدد خلال ${days} يومًا من تاريخ الفاتورة.`:`Payment Terms: invoices shall be issued based on approved monthly progress or signed timesheets and shall be paid within ${days} days from the invoice date.`)+transferInstruction;
  return ar?(paymentCustomTextAr.trim()||paymentCustomText.trim()||'شروط الدفع: وفق ما يتم الاتفاق عليه ويُذكر في أمر الشراء.'):(paymentCustomText.trim()||'Payment Terms: as mutually agreed and stated in the Purchase Order.');
}
function paymentConditionText(lang='en'){
  if(lang==='ar'&&paymentConditionOverrideAr.trim())return paymentConditionOverrideAr.trim();
  if(lang==='en'&&paymentConditionOverrideEn.trim())return paymentConditionOverrideEn.trim();
  return generatedPaymentConditionText(lang);
}
function refreshPaymentCondition(){
  const bank=conds.find(c=>c.cat==='Payment – Bank');
  if(bank&&!bank.modified){bank.text=paymentBankConditionText('en');bank.textAr=paymentBankConditionText('ar');}
  const previous=conds.find(c=>c.cat==='Payment – Selected');
  conds=conds.filter(c=>c.cat!=='Payment' && c.cat!=='Payment – Selected');
  const insertAt=Math.max(0,conds.findIndex(c=>c.cat==='Payment – Late'));
  const generatedEn=generatedPaymentConditionText('en'),generatedAr=generatedPaymentConditionText('ar');
  const item={
    id:previous?.id||`payment_${Date.now()}`,
    text:paymentConditionText('en'),textAr:paymentConditionText('ar'),cat:'Payment – Selected',enabled:previous?.enabled!==false,
    modified:!!(paymentConditionOverrideEn||paymentConditionOverrideAr),defaultText:generatedEn,defaultTextAr:generatedAr
  };
  if(insertAt>=0) conds.splice(insertAt,0,item); else conds.unshift(item);
  normalizeConditionMetadata(conds,conditionType);
}
function updatePaymentTermControls(){
  const adv=document.getElementById('advance-pct-wrap');
  const basis=document.getElementById('payment-balance-basis-wrap');
  const days=document.getElementById('payment-days-wrap');
  const custom=document.getElementById('payment-custom-text');
  const customAr=document.getElementById('payment-custom-text-ar');
  const paymentSelect=document.getElementById('payment-term-type');
  if(paymentSelect)paymentSelect.disabled=lcApplicable;
  if(adv) adv.style.display=!lcApplicable&&paymentTermType==='advance_balance'?'block':'none';
  if(basis) basis.style.display=!lcApplicable&&paymentTermType==='advance_balance'?'block':'none';
  if(days) days.style.display=!lcApplicable&&['advance_balance','after_completion','monthly_progress'].includes(paymentTermType)?'block':'none';
  if(custom) custom.style.display=!lcApplicable&&paymentTermType==='custom'?'block':'none';
  if(customAr) customAr.style.display=!lcApplicable&&paymentTermType==='custom'?'block':'none';
  updateLcControls();
}
function setPaymentTermType(type){
  paymentTermType=['full_advance','advance_balance','after_completion','monthly_progress','custom'].includes(type)?type:'full_advance';
  updatePaymentTermControls();
  updatePaymentTerms();
}
function updatePaymentTerms(){
  paymentAdvancePct=parseFloat(document.getElementById('payment-advance-pct')?.value)||0;
  paymentDueDays=parseInt(document.getElementById('payment-due-days')?.value)||0;
  paymentBalanceBasis=document.getElementById('payment-balance-basis')?.value||'monthly_progress';
  paymentCustomText=document.getElementById('payment-custom-text')?.value||'';
  paymentCustomTextAr=document.getElementById('payment-custom-text-ar')?.value||'';
  paymentConditionOverrideEn='';paymentConditionOverrideAr='';
  refreshPaymentCondition();
  buildConds();renderQuot();
}
function invoiceNumberFromQuote(qno){
  const raw=String(qno||'').trim()||('SF-Q-'+new Date().getFullYear()+'-001');
  if(/^INV-|^IQ-|INVOICE/i.test(raw)) return raw;
  return 'IQ-'+raw;
}
function createInvoiceFromQuotation(id){
  const src=savedQuotes.find(q=>q.id===id); if(!src)return;
  const snap=deepClone(src.snapshot);
  snap.type='invoice';
  snap.meta.qno = invoiceNumberFromQuote(snap.meta?.qno || src.number);
  snap.meta.qdate = sfRiyadhToday();
  snap.meta['qo-ref'] = snap.meta['qo-ref'] ? ('Invoice Quotation – '+snap.meta['qo-ref']) : 'Invoice Quotation';
  const rec={
    id:'inv_'+Date.now(), type:'invoice', number:snap.meta.qno, client:src.client, project:src.project,
    station:src.station, subject:snap.meta['qo-ref'], date:snap.meta.qdate, total:src.total, items:src.items,
    sourceQuotation:src.number, projectId:src.projectId||'', snapshot:snap, updatedAt:new Date().toISOString()
  };
  savedQuotes.unshift(rec); activeQuoteId=rec.id;
  // If the source quotation was already linked to a project, keep this invoice in the same project automatically.
  if(rec.projectId) syncProjectFromQuotation(rec);
  saveSavedQuotes(); applyQuotationSnapshot(snap); renderSavedQuotations(); showExport('invoice');
}
function fmtPiSAR(n){ return 'SAR '+fmtMoney(n); }
function saveProformaStore(){
  const stored=sfCachePerRecordCollection('sfProformaInvoices',proformaInvoices); // a full browser does not stop the upload below
  updateSidebarCounts();
  if(document.body.dataset.module==='dashboard') renderDashboard();
  return sfSyncDirtyInvoices().then(result=>sfWarnIfNowhereSaved('invoices',stored)?{...result,nowhere:true}:result);
}
function updateProformaBadge(){ const b=document.getElementById('tab-pi-badge'); if(b)b.textContent=proformaInvoices.length; }
async function nextProformaNumber(reserve=false){return sfGetDocumentNumber('invoice',reserve)}

function commitProformaSequence(number){
  const mt=String(number||'').match(/^SF-PI-(\d{4})-(\d+)$/i); if(!mt)return;
  const key='sf_pi_seq_'+mt[1], seq=parseInt(mt[2],10)||0;
  const old=parseInt(localStorage.getItem(key)||'0',10)||0;
  if(seq>old)localStorage.setItem(key,String(seq));
}
function snapshotTotals(snap){
  if(snap && snap.totals) return snap.totals;
  const meta=(snap&&snap.meta)||{};
  const rateN=parseFloat(meta.rate)||1500, hpdN=parseFloat(meta.hpd)||8, profitN=parseFloat(meta.profit)||0, vatN=parseFloat(meta.vat)||0;
  let actH=0,eqC=0,customC=0,optionalC=0;
  Object.entries((snap&&snap.selActs)||{}).forEach(([ky,a])=>actH+=(parseFloat(a.dur)||0)*(parseFloat((snap.actQty||{})[ky])||1));
  ((snap&&snap.customSOW)||[]).forEach(c=>{if(customSOWType(c)==='main')return;const v=(parseFloat(c.qty)||0)*(parseFloat(c.unitPrice)||0);if(c.optional)optionalC+=v;else customC+=v;});
  Object.entries((snap&&snap.selEq)||{}).forEach(([i,e])=>eqC+=(parseFloat(e.daily)||0)*(parseFloat((snap.eqQty||{})[i])||1));
  const engC=actH/hpdN*rateN+customC, subBeforeDiscount=(engC+eqC)*(1+profitN/100);
  const dv=parseFloat(meta['discount-value'])||0, dtype=meta['discount-type']||'pct';
  const discA=Math.max(0,Math.min(dtype==='fixed'?dv:subBeforeDiscount*dv/100,subBeforeDiscount));
  const sub=subBeforeDiscount-discA,vatA=sub*vatN/100;
  return {actH,eqC,customC,optionalC,engC,subBeforeDiscount,discA,sub,vatA,tot:sub+vatA};
}
function collectProformaBaseItems(snap,includeOptional){
  const meta=snap.meta||{}, rateN=parseFloat(meta.rate)||1500, hpdN=parseFloat(meta.hpd)||8;
  const exportOpts=snap.exportOptions||{};
  // Sections intentionally hidden in the quotation export must never reappear in the Proforma Invoice.
  // Missing options in older saved quotations are treated as visible for backward compatibility.
  const g=(id)=>exportOpts[id]!==false;
  const showActivities=g('eo-act-show');
  const showEquipment=g('eo-eq-show');
  const showActivityCode=g('eo-act-code');
  const showActQty=g('eo-act-qty');
  const showActCost=g('eo-act-cost');
  const showActHrs=g('eo-act-hrs'); // for required custom SOW rows this is the only place a unit price is ever shown in the quotation
  const showEquipmentMfr=g('eo-eq-mfr');
  const showEqDaily=g('eo-eq-daily');
  const showEqDays=g('eo-eq-days');
  const showEqTotal=g('eo-eq-total');
  const items=[];
  if(showActivities){
    Object.entries(snap.selActs||{}).forEach(([ky,a])=>{
      const qty=parseFloat((snap.actQty||{})[ky])||1;
      items.push({itemId:'activity:'+ky,sn:'',description:a.task||'Testing activity',specification:showActivityCode?(a.code||''):'',remark:a.cat||'',qty,unit:a.unit||'EA',rawUnitPrice:(parseFloat(a.dur)||0)/hpdN*rateN,optional:false,
        showQty:showActQty,showUnitPrice:showActCost,showTotal:showActCost});
    });
  }
  (snap.customSOW||[]).forEach(c=>{
    if(customSOWType(c)==='main')return;
    if(c.optional&&!includeOptional)return;
    // Required custom SOW rows are rendered inside the same activities table in the quotation, so they follow
    // the same Qty/Cost toggles there; their unit price is only ever revealed via the Hours/Rate column.
    // Optional (quoted-separately) rows always show every column in the quotation, so they do here too.
    const followsActivityToggles = !c.optional;
    items.push({itemId:'scope:'+(c.id||c.sn||String(items.length+1)),sn:c.sn||'',description:c.text||'Scope item',specification:c.spec||'',remark:c.remark||'',qty:parseFloat(c.qty)||1,unit:c.unit||'EA',rawUnitPrice:parseFloat(c.unitPrice)||0,optional:!!c.optional,
      showQty: followsActivityToggles?showActQty:true,
      showUnitPrice: followsActivityToggles?showActHrs:true,
      showTotal: followsActivityToggles?showActCost:true});
  });
  if(showEquipment){
    Object.entries(snap.selEq||{}).forEach(([i,e])=>{
      const qty=parseFloat((snap.eqQty||{})[i])||1;
      items.push({itemId:'equipment:'+i,sn:'',description:e.kit||'Test equipment rental',specification:showEquipmentMfr?(e.mfr||''):'',remark:'Equipment Rental',qty,unit:SF_EQ_UNIT_TEXT[sfEqUnitOf(e)][3],rawUnitPrice:parseFloat(e.daily)||0,optional:false,
        showQty:showEqDays,showUnitPrice:showEqDaily,showTotal:showEqTotal});
    });
  }
  const totals=snapshotTotals(snap);
  const requiredTarget=parseFloat(totals.subBeforeDiscount)||0;
  // When every detailed section is hidden, use one customer-facing lump-sum line instead of
  // exposing the hidden lists or blocking the Proforma Invoice completely.
  if(!items.some(x=>!x.optional)&&requiredTarget>0){
    items.push({
      itemId:'lumpsum:quotation',
      sn:'1',
      description:snap.customSOWLabel||meta['qo-ref']||meta['proj-name']||'Testing & Commissioning Works as per Quotation',
      specification:'',remark:'',qty:1,unit:'Lot',rawUnitPrice:requiredTarget,optional:false,
      showQty:true,showUnitPrice:true,showTotal:true
    });
  }
  const requiredRaw=items.filter(x=>!x.optional).reduce((sum,x)=>sum+x.qty*x.rawUnitPrice,0);
  // Keep the commercial quotation total unchanged while distributing hidden internal section costs
  // only across the customer-visible lines.
  const factor=requiredRaw>0?requiredTarget/requiredRaw:1;
  return items.map((x,idx)=>{
    const baseUnit=x.optional?x.rawUnitPrice:x.rawUnitPrice*factor;
    return {...x,sn:x.sn||String(idx+1),baseUnitPrice:roundMoney(baseUnit),baseLineTotal:roundMoney(x.qty*baseUnit)};
  });
}
function progressItemKey(item){ return item.itemId||progressLegacyKey(item); }
function hasProgressInvoiceAfter(pi){
  if(!pi||pi.basis!=='progress')return false;
  const stamp=pi.createdAt||pi.issueDate||'';
  return proformaInvoices.some(p=>p.id!==pi.id&&p.basis==='progress'&&(p.sourceQuoteId||'')===(pi.sourceQuoteId||'')&&((p.createdAt||p.issueDate||'')>stamp));
}
function scaleProformaItems(items,scale,targetTotal){
  const rows=items.map((x,idx)=>{
    const total=roundMoney(x.baseLineTotal*scale);
    return {...x,sn:x.sn||String(idx+1),unitPrice:roundMoney(total/(x.qty||1)),total};
  });
  const sum=roundMoney(rows.reduce((s,x)=>s+x.total,0));
  const diff=roundMoney(targetTotal-sum);
  if(rows.length&&Math.abs(diff)>=0.01){
    const last=rows[rows.length-1];last.total=roundMoney(last.total+diff);last.unitPrice=roundMoney(last.total/(last.qty||1));
  }
  return rows;
}
function calculateProforma(snap,opts){
  const totals=snapshotTotals(snap), vatN=parseFloat((snap.meta||{}).vat)||0;
  const items=collectProformaBaseItems(snap,!!opts.includeOptional);
  const optionalBase=items.filter(x=>x.optional).reduce((sum,x)=>sum+x.baseLineTotal,0);
  const baseBefore=roundMoney((parseFloat(totals.subBeforeDiscount)||0)+optionalBase);
  const baseDiscount=roundMoney(parseFloat(totals.discA)||0);
  const baseAfter=roundMoney((parseFloat(totals.sub)||0)+optionalBase);
  const fullVatAmount=roundMoney(baseAfter*vatN/100);
  const fullGrandTotal=roundMoney(baseAfter+fullVatAmount);
  const fullTotals={
    totalBeforeDiscount:baseBefore,
    discount:baseDiscount,
    totalAfterDiscount:baseAfter,
    vatPct:vatN,
    vatAmount:fullVatAmount,
    grandTotal:fullGrandTotal
  };

  let totalBefore=baseBefore,discount=baseDiscount,totalAfter=baseAfter,vatAmount=fullVatAmount,grandTotal=fullGrandTotal,scale=1;
  let lineItems=scaleProformaItems(items,1,baseBefore);

  if(opts.basis==='percentage'){
    const pct=(parseFloat(opts.percentage)||0)/100;
    // Display the complete quotation values first, then calculate the requested percentage from them.
    // The requested total is exactly the selected percentage of the full quotation total including VAT.
    totalBefore=roundMoney(baseBefore*pct);
    discount=roundMoney(baseDiscount*pct);
    totalAfter=roundMoney(baseAfter*pct);
    grandTotal=roundMoney(fullGrandTotal*pct);
    vatAmount=roundMoney(grandTotal-totalAfter);
    scale=pct;
    // Keep line items at their full quotation values. Do not reduce each row to 10%, 20%, etc.
    lineItems=scaleProformaItems(items,1,baseBefore);
  }else if(opts.basis==='fixed'){
    const fixed=roundMoney(parseFloat(opts.fixedAmount)||0);
    if(opts.fixedMode==='includingVat'){
      totalAfter=roundMoney(fixed/(1+vatN/100));
      vatAmount=roundMoney(fixed-totalAfter);
      grandTotal=fixed;
    }else{
      totalAfter=fixed;
      vatAmount=roundMoney(totalAfter*vatN/100);
      grandTotal=roundMoney(totalAfter+vatAmount);
    }
    totalBefore=totalAfter;
    discount=0;
    scale=baseBefore>0?totalBefore/baseBefore:1;
    lineItems=scaleProformaItems(items,scale,totalBefore);
  }else if(opts.basis==='progress'){
    // Use the net contract value after the quotation discount. This prevents a progress invoice
    // from billing percentages against the pre-discount quotation amount.
    // Quotation items removed from this invoice are left out; items added on the invoice are billed in full below.
    const removed=new Set(opts.removedKeys||[]);
    const progressItems=collectProgressContractItems(snap,!!opts.includeOptional).filter(x=>!removed.has(progressItemKey(x)));
    // Each item carries its own prior (already invoiced) and current (now reported) cumulative
    // completion %. Only the difference between them is billed on this invoice.
    const progMap={};
    (opts.itemProgress||[]).forEach(p=>{progMap[p.key]=p;});
    let sum=0;
    const rows=progressItems.map((x,idx)=>{
      const key=progressItemKey(x);
      const p=progMap[key]||progMap[progressLegacyKey(x)]||{priorPct:0,currentPct:0};
      const priorPct=Math.max(0,parseFloat(p.priorPct)||0);
      const currentPct=Math.max(0,parseFloat(p.currentPct)||0);
      const deltaPct=Math.max(0,currentPct-priorPct);
      // A quantity typed on the invoice re-prices the line at the quotation's unit price.
      const typedQty=parseFloat(p.qty),qty=typedQty>0&&x.qty>0?typedQty:x.qty;
      const lineTotal=qty===x.qty?x.baseLineTotal:roundMoney(x.baseLineTotal/x.qty*qty);
      const total=roundMoney(lineTotal*deltaPct/100);
      sum+=total;
      return {...x,sn:x.sn||String(idx+1),qty,quoteQty:x.qty,priorPct,currentPct,deltaPct,autoPriorPct:Number.isFinite(parseFloat(p.autoPriorPct))?parseFloat(p.autoPriorPct):priorPct,
        baseLineTotal:lineTotal,contractLineTotal:lineTotal,unitPrice:roundMoney(qty?total/qty:0),total};
    });
    // Items added on this invoice (not in the quotation): quantity × unit price, billed 100% now.
    (opts.extraItems||[]).forEach((e,i)=>{
      const qty=Math.max(0,parseFloat(e.qty)||0),price=Math.max(0,parseFloat(e.unitPrice)||0),total=roundMoney(qty*price);
      sum+=total;
      rows.push({itemId:'extra:'+i,extra:true,sn:String(rows.length+1),description:String(e.description||'').trim()||'Additional item',specification:'',remark:'',qty,unit:String(e.unit||'').trim()||'EA',
        optional:false,showQty:true,showUnitPrice:true,showTotal:true,quoteQty:0,priorPct:0,currentPct:100,deltaPct:100,autoPriorPct:0,
        baseUnitPrice:price,baseLineTotal:total,contractLineTotal:total,unitPrice:price,total});
    });
    totalBefore=roundMoney(sum);
    discount=0;
    totalAfter=totalBefore;
    vatAmount=roundMoney(totalAfter*vatN/100);
    grandTotal=roundMoney(totalAfter+vatAmount);
    scale=baseBefore>0?totalBefore/baseBefore:1;
    lineItems=rows;
  }

  return {
    lineItems,
    totalBeforeDiscount:totalBefore,
    discount,
    totalAfterDiscount:totalAfter,
    vatPct:vatN,
    vatAmount,
    grandTotal,
    fullTotals,
    fullTotalBeforeDiscount:fullTotals.totalBeforeDiscount,
    fullDiscount:fullTotals.discount,
    fullTotalAfterDiscount:fullTotals.totalAfterDiscount,
    fullVatAmount:fullTotals.vatAmount,
    fullGrandTotal:fullTotals.grandTotal,
    requestedPercentage:opts.basis==='percentage'?(parseFloat(opts.percentage)||0):100,
    isPercentageRequest:opts.basis==='percentage'
  };
}
function proformaBasisLabel(pi){
  if(pi.basis==='percentage')return `${fmtMoney(pi.percentage)}% Fixed Advance`;
  if(pi.basis==='fixed')return `Fixed Amount (${pi.fixedMode==='includingVat'?'Including VAT':'Before VAT'})`;
  if(pi.basis==='progress')return 'Progress-Based Invoice (Per-Item Completion %)';
  return 'Full Quotation Amount';
}
function autoPaymentDescription(source,basis,pct){
  const q=source?.number||source?.snapshot?.meta?.qno||'';
  if(basis==='percentage')return `${fmtMoney(parseFloat(pct)||0)}% Advance Payment against Quotation No. ${q}`;
  if(basis==='fixed')return `Fixed Payment Request against Quotation No. ${q}`;
  if(basis==='progress')return `Progress Payment (Per-Item Completion) against Quotation No. ${q}`;
  return `Full Payment against Quotation No. ${q}`;
}
function updatePiBasisUI(){
  const basis=document.getElementById('pi-basis').value;
  document.getElementById('pi-pct-wrap').style.display=basis==='percentage'?'':'none';
  document.getElementById('pi-fixed-wrap').style.display=basis==='fixed'?'':'none';
  document.getElementById('pi-fixed-mode-wrap').style.display=basis==='fixed'?'':'none';
  document.getElementById('pi-progress-wrap').style.display=basis==='progress'?'':'none';
  if(piWorkingSource){
    const desc=document.getElementById('pi-payment-desc');
    const old=desc.dataset.auto||'';
    const next=autoPaymentDescription(piWorkingSource,basis,document.getElementById('pi-percentage').value);
    if(!desc.value||desc.value===old)desc.value=next;
    desc.dataset.auto=next;
  }
}
// Called on the basis <select> onchange. Rebuilds the progress table structure (only needed when
// switching basis or when the item list itself changes) then recalculates the live totals.
function onPiBasisChange(){
  updatePiBasisUI();
  if(document.getElementById('pi-basis').value==='progress')renderPiProgressRows();
  recalcProformaModal();
}
// Builds (or rebuilds) the per-item completion-% table for progress-based invoicing.
// Preserves any percentage the user already typed for a given item across rebuilds, and pre-fills
// values from pendingProgressValues (used once, right after opening/editing a record).
// Items of this progress invoice: quotation items can be removed (and restored), and items not in the quotation can be
// added (description, quantity, unit, unit price; billed in full). Both are saved with the invoice.
let piRemovedKeys=new Set(),piExtraItems=[];
function piResetItemChanges(pi){piRemovedKeys=new Set((pi&&pi.removedItems)||[]);piExtraItems=((pi&&pi.extraItems)||[]).map(e=>({...e}))}
function piRemoveItem(key){piRemovedKeys.add(key);renderPiProgressRows();recalcProformaModal()}
function piRestoreItems(){piRemovedKeys=new Set();renderPiProgressRows();recalcProformaModal()}
function piAddExtraItem(){piExtraItems.push({description:'',qty:1,unit:'EA',unitPrice:0});renderPiProgressRows();recalcProformaModal();
  const rows=document.querySelectorAll('#pi-progress-wrap .pi-extra-desc');rows[rows.length-1]?.focus()}
function piRemoveExtra(i){piExtraItems.splice(i,1);renderPiProgressRows();recalcProformaModal()}
function piExtraInput(i,field,value){if(!piExtraItems[i])return;piExtraItems[i][field]=value;recalcProformaModal()}
function renderPiProgressRows(){
  const wrap=document.getElementById('pi-progress-wrap');if(!wrap||!piWorkingSource)return;
  const snap=piWorkingSource.snapshot||piWorkingSource.quoteSnapshot||{};
  const includeOptional=document.getElementById('pi-include-optional').checked;
  const allItems=collectProgressContractItems(snap,includeOptional),items=allItems.filter(it=>!piRemovedKeys.has(progressItemKey(it)));
  const removedNames=allItems.filter(it=>piRemovedKeys.has(progressItemKey(it))).map(it=>it.description||'');
  const existingId=document.getElementById('pi-id').value;
  const priorMap=getPriorProgressMap(piWorkingSource,existingId);
  const keep={},keepQty={},keepPrior={};
  wrap.querySelectorAll('.pi-prog-pct').forEach(inp=>{keep[inp.dataset.key]=inp.value;});
  wrap.querySelectorAll('.pi-prog-qty').forEach(inp=>{keepQty[inp.dataset.key]=inp.value;});
  wrap.querySelectorAll('.pi-prog-prior').forEach(inp=>{keepPrior[inp.dataset.key]=inp.value;});
  const pendQty=(pendingProgressValues&&pendingProgressValues.__qty)||{},pendPrior=(pendingProgressValues&&pendingProgressValues.__prior)||{};
  const inputStyle='width:70px;padding:4px 6px;border:1px solid var(--gray-200);border-radius:5px;font-size:11px';
  if(!allItems.length&&!piExtraItems.length){
    wrap.innerHTML='<div class="pi-progress-note">No line items available for this quotation.</div>';
    return;
  }
  const ar=sfUiLanguage==='ar',removeBtn=(onclick,label)=>`<button type="button" class="pi-item-remove" onclick="${onclick}" aria-label="${escHtml(label)}" title="${escHtml(label)}">✕</button>`;
  wrap.innerHTML=`<table class="pi-progress-table"><thead><tr>
      <th>Item</th><th class="num">Qty</th><th class="num">Line Amount</th>
      <th class="num">Previously Invoiced %</th><th class="num">Completion % Now *</th><th class="num">This Invoice</th>
    </tr></thead><tbody>${items.map((it,i)=>{
      const key=progressItemKey(it);
      const prior=Math.max(priorMap[key]||0,priorMap[progressLegacyKey(it)]||0,priorMap.__advancePct||0);
      const legacyKey=progressLegacyKey(it);
      const pending=pendingProgressValues?((key in pendingProgressValues)?pendingProgressValues[key]:pendingProgressValues[legacyKey]):undefined;
      const val=keep[key]!==undefined?keep[key]:(pending!==undefined?pending:'');
      const pick=(kept,pend,def)=>kept[key]!==undefined?kept[key]:((key in pend)?pend[key]:((legacyKey in pend)?pend[legacyKey]:def));
      const carriedQty=(priorMap.__qty||{})[key]??(priorMap.__qty||{})[legacyKey];
      const qtyVal=pick(keepQty,pendQty,carriedQty>0?carriedQty:it.qty),priorVal=pick(keepPrior,pendPrior,prior);
      return `<tr data-key="${escHtml(key)}" data-base="${it.baseLineTotal}" data-prior="${prior}" data-qty="${it.qty}">
        <td><div class="pi-item-name">${removeBtn(`piRemoveItem(${escHtml(JSON.stringify(key))})`,ar?'حذف البند من هذه الفاتورة':'Remove item from this invoice')}<span>${escHtml(it.description||('Item '+(i+1)))}</span></div></td>
        <td class="num"><input type="number" class="pi-prog-qty" data-key="${escHtml(key)}" min="0" step="any" style="${inputStyle}" value="${escHtml(String(qtyVal))}" aria-label="Quantity" oninput="recalcProformaModal()"></td>
        <td class="num pi-prog-line">${fmtPiSAR(it.baseLineTotal)}</td>
        <td class="num"><input type="number" class="pi-prog-prior" data-key="${escHtml(key)}" min="0" max="100" step="0.01" style="${inputStyle}" value="${escHtml(String(priorVal))}" aria-label="Previously invoiced %" oninput="recalcProformaModal()"></td>
        <td class="num"><input type="number" class="pi-prog-pct" data-key="${escHtml(key)}" min="0" max="100" step="0.01" value="${escHtml(String(val))}" oninput="recalcProformaModal()"></td>
        <td class="num pi-prog-amt">SAR 0.00</td>
      </tr>`;
    }).join('')}${piExtraItems.map((e,i)=>`<tr class="pi-extra-row" data-extra="${i}">
        <td><div class="pi-item-name">${removeBtn(`piRemoveExtra(${i})`,ar?'حذف البند':'Remove item')}<input type="text" class="pi-extra-desc" maxlength="300" style="width:100%;min-width:140px;padding:4px 6px;border:1px solid var(--gray-200);border-radius:5px;font-size:11px" value="${escHtml(e.description||'')}" placeholder="${escHtml(ar?'وصف البند':'Item description')}" aria-label="${escHtml(ar?'وصف البند':'Item description')}" oninput="piExtraInput(${i},'description',this.value)"></div></td>
        <td class="num"><input type="number" class="pi-extra-qty" min="0" step="any" style="${inputStyle}" value="${escHtml(String(e.qty??''))}" aria-label="Quantity" oninput="piExtraInput(${i},'qty',this.value)"><input type="text" class="pi-extra-unit" maxlength="20" style="width:52px;margin-top:3px;padding:3px 5px;border:1px solid var(--gray-200);border-radius:5px;font-size:10.5px" value="${escHtml(e.unit||'')}" placeholder="${escHtml(ar?'الوحدة':'Unit')}" aria-label="${escHtml(ar?'الوحدة':'Unit')}" oninput="piExtraInput(${i},'unit',this.value)"></td>
        <td class="num"><input type="number" class="pi-extra-price" min="0" step="0.01" style="${inputStyle}" value="${escHtml(String(e.unitPrice??''))}" aria-label="${escHtml(ar?'سعر الوحدة':'Unit price')}" title="${escHtml(ar?'سعر الوحدة':'Unit price')}" oninput="piExtraInput(${i},'unitPrice',this.value)"></td>
        <td class="num">—</td><td class="num">100%</td>
        <td class="num pi-extra-amt">SAR 0.00</td>
      </tr>`).join('')}</tbody></table>
    <div class="pi-item-tools"><button type="button" class="pi-item-add" onclick="piAddExtraItem()">+ ${escHtml(ar?'إضافة بند':'Add item')}</button>${removedNames.length?`<span class="pi-item-removed">${escHtml((ar?'محذوف من هذه الفاتورة: ':'Removed from this invoice: ')+removedNames.join('، '))}</span><button type="button" class="pi-item-restore" onclick="piRestoreItems()">${escHtml(ar?'استرجاع':'Restore')}</button>`:''}</div>
    <div class="pi-progress-note">Enter the cumulative completion % for each item. The system deducts all earlier progress invoices and any percentage advance already issued, and bills only the new difference. Line Amount is the net contract value after quotation discount. Quantity and Previously Invoiced % can be changed for this invoice: the line is then priced at the quotation's unit price.</div>
    <div class="pi-invoiced-warn" id="pi-prog-warn" aria-live="polite" style="display:none;font-size:12px;margin:6px 2px 0"></div>`;
  pendingProgressValues=null;
}
function currentPiOptions(){
  const basis=document.getElementById('pi-basis').value;
  const opts={
    basis,
    percentage:parseFloat(document.getElementById('pi-percentage').value)||0,
    fixedAmount:parseFloat(document.getElementById('pi-fixed-amount').value)||0,
    fixedMode:document.getElementById('pi-fixed-mode').value,
    includeOptional:document.getElementById('pi-include-optional').checked
  };
  if(basis==='progress'){opts.itemProgress=currentProgressInputs();opts.removedKeys=[...piRemovedKeys];opts.extraItems=piExtraItems.map(e=>({...e}))}
  return opts;
}
function canCreateProformaFromQuote(rec){
  return !!(rec && rec.type==='quotation' && rec.projectId && projects.find(p=>p.id===rec.projectId));
}
function updateProformaAvailabilityControls(){
  const rec=activeQuoteId?savedQuotes.find(q=>q.id===activeQuoteId):null;
  const allowed=canCreateProformaFromQuote(rec);
  ['pi-from-current-btn','pi-current-action-btn'].forEach(id=>{
    const btn=document.getElementById(id);
    if(btn)btn.style.display=allowed?'':'none';
  });
}
function resolvedProformaCalculation(pi){
  const current=pi&&pi.totals?pi.totals:{};
  if(pi&&pi.basis==='percentage'&&(!current.fullTotals||!Number.isFinite(Number(current.fullGrandTotal)))){
    return calculateProforma(pi.quoteSnapshot||{}, {
      basis:pi.basis||'full',percentage:parseFloat(pi.percentage)||0,
      fixedAmount:parseFloat(pi.fixedAmount)||0,fixedMode:pi.fixedMode||'beforeVat',includeOptional:!!pi.includeOptional
    });
  }
  return current;
}
// Everything already invoiced against the same quotation (the other invoices, incl. VAT). Monthly rentals are invoiced
// against one quotation, so going past its total only asks for confirmation; it is never blocked.
function sfInvoicedForQuote(src,excludeId){
  if(!src)return 0;
  return roundMoney(proformaInvoices.reduce((sum,p)=>p&&p.id!==excludeId&&(p.sourceQuoteId||'')===(src.id||'')?sum+(parseFloat(resolvedProformaCalculation(p).grandTotal)||0):sum,0));
}
function piQuotationFull(calc){
  const quote=piWorkingSource?.issuedSnapshot?savedQuotes.find(q=>q.id===piWorkingSource.id):null;
  return roundMoney(quote?.snapshot?calculateProforma(quote.snapshot,{basis:'full',includeOptional:document.getElementById('pi-include-optional').checked}).fullGrandTotal:calc.fullGrandTotal);
}
function piInvoicedStatus(calc){
  const before=sfInvoicedForQuote(piWorkingSource,document.getElementById('pi-id').value),full=piQuotationFull(calc);
  return {before,full,remaining:roundMoney(Math.max(0,full-before)),after:roundMoney(before+(parseFloat(calc.grandTotal)||0))};
}
function piRenderInvoicedNote(calc){
  const el=document.getElementById('pi-invoiced-note');if(!el)return;
  const s=piInvoicedStatus(calc),over=s.after>s.full+0.01,ar=sfUiLanguage==='ar';
  el.className='pi-invoiced-note'+(over?' over':'');
  el.innerHTML=(ar?`<span>تمت فوترة <strong>${fmtPiSAR(s.before)}</strong> من ${fmtPiSAR(s.full)} (شامل الضريبة) على هذا العرض · المتبقي: <strong>${fmtPiSAR(s.remaining)}</strong></span>`
      :`<span>Already invoiced for this quotation: <strong>${fmtPiSAR(s.before)}</strong> of ${fmtPiSAR(s.full)} (incl. VAT) · Remaining: <strong>${fmtPiSAR(s.remaining)}</strong></span>`)
    +(s.before>0&&s.remaining>0.005?`<button type="button" onclick="piFillRemaining()">${ar?'فوترة المتبقي':'Invoice the remaining'} ${fmtPiSAR(s.remaining)}</button>`:'')
    +(over?`<div class="pi-invoiced-warn">${ar?`بهذه الفاتورة يصبح الإجمالي ${fmtPiSAR(s.after)}، أي أكثر من قيمة العرض.`:`With this invoice the total becomes ${fmtPiSAR(s.after)}, more than the quotation.`}</div>`:'');
}
// An issued invoice keeps the quotation as it was when it was issued (issuedSnapshot). It used to be priced again from the
// current quotation whenever it was opened and saved, so changing a note could change the amount of a paid invoice.
// When the quotation changed since, the form shows both amounts and a button to use the current one on purpose.
function piQuotationChanged(issued,current){
  const all={basis:'full',includeOptional:true},a=calculateProforma(issued,all),b=calculateProforma(current,all);
  return !sfSameData({items:a.lineItems,totals:a.fullTotals},{items:b.lineItems,totals:b.fullTotals});
}
function piRenderPriceNote(){
  const el=document.getElementById('pi-price-note');if(!el)return;
  const src=piWorkingSource,quote=src?.issuedSnapshot?savedQuotes.find(q=>q.id===src.id):null;
  if(!quote?.snapshot||!piQuotationChanged(src.issuedSnapshot,quote.snapshot)){el.innerHTML='';return}
  const opts=currentPiOptions(),issued=calculateProforma(src.issuedSnapshot,opts).grandTotal,current=calculateProforma(quote.snapshot,opts).grandTotal;
  const ar=sfUiLanguage==='ar',same=Math.abs(issued-current)<0.005,no=escHtml(quote.number||''),A=`<strong>${fmtPiSAR(issued)}</strong>`,B=`<strong>${fmtPiSAR(current)}</strong>`;
  const text=src.usesCurrent
    ?(ar?`هذه الفاتورة محسوبة الآن من عرض السعر ${no} الحالي: ${B}. وبأسعار وقت الإصدار كانت ${A}.`:`This invoice is now priced from the current quotation ${no}: ${B}. At its issued prices it was ${A}.`)
    :same?(ar?`تغيّرت بنود عرض السعر ${no} بعد إصدار هذه الفاتورة. تبقى الفاتورة على بنودها وقت الإصدار، والمبلغ لا يتغير: ${A}.`:`Quotation ${no} changed after this invoice was issued. The invoice keeps its issued items; the amount is the same: ${A}.`)
    :(ar?`تغيّر عرض السعر ${no} بعد إصدار هذه الفاتورة. تبقى الفاتورة على أسعارها وقت الإصدار: ${A}. وبأسعار العرض الحالي تصبح ${B}.`:`Quotation ${no} changed after this invoice was issued. The invoice keeps its issued prices: ${A}. At the current quotation prices it would be ${B}.`);
  const button=src.usesCurrent?(ar?'الرجوع إلى أسعار وقت الإصدار':'Back to the issued prices'):same?(ar?'استخدام بنود العرض الحالي':'Use the current quotation items'):(ar?'استخدام أسعار العرض الحالي':'Use the current quotation prices');
  el.innerHTML=`<span>${text}</span><button type="button" onclick="piUseCurrentQuotation(${src.usesCurrent?'false':'true'})">${button}</button>`;
}
function piUseCurrentQuotation(on){
  const src=piWorkingSource,quote=src?.issuedSnapshot?savedQuotes.find(q=>q.id===src.id):null;if(!quote?.snapshot)return;
  piWorkingSource={...src,usesCurrent:!!on,snapshot:on?quote.snapshot:src.issuedSnapshot};
  if(document.getElementById('pi-basis').value==='progress')renderPiProgressRows();
  recalcProformaModal();
}
// Fills the exact remaining balance (incl. VAT) as a fixed amount, so the invoices add up to the quotation total.
function piFillRemaining(){
  if(!piWorkingSource)return;
  const s=piInvoicedStatus(calculateProforma(piWorkingSource.snapshot||piWorkingSource.quoteSnapshot||{},currentPiOptions()));
  if(s.remaining<=0.005)return;
  document.getElementById('pi-basis').value='fixed';document.getElementById('pi-fixed-mode').value='includingVat';
  document.getElementById('pi-fixed-amount').value=s.remaining.toFixed(2);onPiBasisChange();
}
function recalcProformaModal(){
  if(!piWorkingSource)return;
  updatePiBasisUI();
  const calc=calculateProforma(piWorkingSource.snapshot||piWorkingSource.quoteSnapshot||{},currentPiOptions());
  piRenderInvoicedNote(calc);piRenderPriceNote();
  if(currentPiOptions().basis==='progress'){
    const rowsMap={};(calc.lineItems||[]).forEach(li=>{rowsMap[progressItemKey(li)]=li;});
    let lower=0;
    document.querySelectorAll('#pi-progress-wrap tr[data-key]').forEach(tr=>{
      const li=rowsMap[tr.dataset.key];const cell=tr.querySelector('.pi-prog-amt'),line=tr.querySelector('.pi-prog-line');
      if(cell)cell.textContent=fmtPiSAR(li?li.total:0);
      if(line&&li)line.textContent=fmtPiSAR(li.contractLineTotal);
      if(li&&li.priorPct<(parseFloat(tr.dataset.prior)||0)-0.0001)lower++;
    });
    const extras=(calc.lineItems||[]).filter(li=>li.extra);
    document.querySelectorAll('#pi-progress-wrap tr[data-extra]').forEach(tr=>{const li=extras[Number(tr.dataset.extra)],cell=tr.querySelector('.pi-extra-amt');if(cell)cell.textContent=fmtPiSAR(li?li.total:0)});
    // Typing a lower "previously invoiced %" than the earlier invoices add up to can bill the same work twice: warn, never block.
    const warn=document.getElementById('pi-prog-warn');
    if(warn){warn.style.display=lower?'':'none';
      warn.textContent=lower?sfLang('Previously Invoiced % is lower than what the earlier invoices add up to on '+lower+' item(s). The same work may be invoiced twice.','نسبة «المُفوتَر سابقًا» أقل مما تجمعه الفواتير السابقة في '+lower+' بند. قد يُفوتَر نفس العمل مرتين.'):'';}
  }
  const el=document.getElementById('pi-live-summary');if(!el)return;
  if(currentPiOptions().basis==='progress'){
    el.innerHTML=`
      <div class="pi-live-box"><div class="lbl">This Invoice Before VAT</div><div class="val">${fmtPiSAR(calc.totalAfterDiscount)}</div></div>
      <div class="pi-live-box"><div class="lbl">VAT ${fmtMoney(calc.vatPct)}%</div><div class="val">${fmtPiSAR(calc.vatAmount)}</div></div>
      <div class="pi-live-box total"><div class="lbl">Amount Due</div><div class="val">${fmtPiSAR(calc.grandTotal)}</div></div>`;
    return calc;
  }
  if(currentPiOptions().basis==='percentage'){
    const pct=currentPiOptions().percentage;
    el.innerHTML=`
      <div class="pi-live-box"><div class="lbl">Full Quotation Before VAT</div><div class="val">${fmtPiSAR(calc.fullTotalAfterDiscount)}</div></div>
      <div class="pi-live-box"><div class="lbl">Full Quotation VAT</div><div class="val">${fmtPiSAR(calc.fullVatAmount)}</div></div>
      <div class="pi-live-box total"><div class="lbl">Full Quotation Total</div><div class="val">${fmtPiSAR(calc.fullGrandTotal)}</div></div>
      <div class="pi-live-box"><div class="lbl">Requested ${fmtMoney(pct)}% Before VAT</div><div class="val">${fmtPiSAR(calc.totalAfterDiscount)}</div></div>
      <div class="pi-live-box"><div class="lbl">VAT on ${fmtMoney(pct)}%</div><div class="val">${fmtPiSAR(calc.vatAmount)}</div></div>
      <div class="pi-live-box total"><div class="lbl">Amount Due (${fmtMoney(pct)}%)</div><div class="val">${fmtPiSAR(calc.grandTotal)}</div></div>`;
  }else{
    el.innerHTML=`
      <div class="pi-live-box"><div class="lbl">Before Discount</div><div class="val">${fmtPiSAR(calc.totalBeforeDiscount)}</div></div>
      <div class="pi-live-box"><div class="lbl">Discount</div><div class="val">${fmtPiSAR(calc.discount)}</div></div>
      <div class="pi-live-box"><div class="lbl">After Discount</div><div class="val">${fmtPiSAR(calc.totalAfterDiscount)}</div></div>
      <div class="pi-live-box"><div class="lbl">VAT ${fmtMoney(calc.vatPct)}%</div><div class="val">${fmtPiSAR(calc.vatAmount)}</div></div>
      <div class="pi-live-box total"><div class="lbl">Total Incl. VAT</div><div class="val">${fmtPiSAR(calc.grandTotal)}</div></div>`;
  }
  return calc;
}
// Counts the times the invoice form was opened or closed, so a save that finishes later never touches another invoice's form.
let piSession=0;
function clearPiModal(){
  piSession++;
  ['pi-id','pi-source-id','pi-number','pi-date','pi-client','pi-client-vat','pi-client-address','pi-attention','pi-client-tel','pi-client-email','pi-project','pi-subject','pi-quote-ref','pi-po-ref','pi-payment-desc','pi-notes','pi-fixed-amount'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
  document.getElementById('pi-basis').value='full';document.getElementById('pi-percentage').value='10';document.getElementById('pi-fixed-mode').value='beforeVat';document.getElementById('pi-include-optional').checked=false;
  document.getElementById('pi-progress-wrap').innerHTML='';document.getElementById('pi-progress-wrap').style.display='none';
  pendingProgressValues=null;piResetItemChanges(null);
}
async function openProformaFromQuotation(id){
  const src=savedQuotes.find(q=>q.id===id);if(!src)return;
  if(src.type==='invoice'){alert('Create a Proforma Invoice from the original quotation, not from a legacy Invoice Quotation.');return;}
  if(!canCreateProformaFromQuote(src)){alert('A Proforma Invoice can only be created after this quotation is converted and linked to a Project. Please click “Add as Project” first.');return;}
  clearPiModal();activeProformaId='';piWorkingSource=src;
  const m=src.snapshot?.meta||{};
  document.getElementById('pi-number').value=await nextProformaNumber(false);
  document.getElementById('pi-date').value=sfRiyadhToday();
  document.getElementById('pi-source-id').value=src.id;
  document.getElementById('pi-client').value=m.client||src.client||'';
  document.getElementById('pi-attention').value=m['client-attn']||'';
  document.getElementById('pi-client-tel').value=m['client-tel']||'';
  document.getElementById('pi-client-email').value=m['client-email']||'';
  document.getElementById('pi-project').value=m['proj-name']||src.project||'';
  document.getElementById('pi-subject').value=m['qo-ref']||src.subject||'';
  document.getElementById('pi-quote-ref').value=src.number||m.qno||'';
  const linked=src.projectId?projects.find(p=>p.id===src.projectId):null;
  document.getElementById('pi-po-ref').value=(linked&&linked.pos&&linked.pos.length?sfPoRecord(linked.pos[0]).number:'');
  document.getElementById('pi-modal-title').textContent='Create Proforma Invoice from '+(src.number||'Quotation');
  document.getElementById('pi-signature-status').textContent=proformaSignature?'Saved signature will be used.':'';
  document.getElementById('pi-stamp-status').textContent=proformaStamp?'Saved stamp will be used.':'';
  updatePiBasisUI();if(document.getElementById('pi-basis').value==='progress')renderPiProgressRows();recalcProformaModal();
  document.getElementById('pi-modal-overlay').classList.add('open');
}
function createProformaFromCurrent(){
  if(!activeQuoteId){alert('Please save the current quotation first, then create the Proforma Invoice from the saved record.');return;}
  const src=savedQuotes.find(q=>q.id===activeQuoteId);
  if(!src||src.type!=='quotation'){alert('Please load or save the original quotation first.');return;}
  if(!canCreateProformaFromQuote(src)){alert('Convert this quotation to a Project first using “Add as Project”. The Proforma Invoice option will then become available.');return;}
  openProformaFromQuotation(src.id);
}
function editProforma(id){
  const pi=proformaInvoices.find(p=>p.id===id);if(!pi)return;
  if(hasProgressInvoiceAfter(pi)){alert('This progress invoice cannot be edited because a later progress invoice already exists. Delete or revise the latest invoice first to preserve the cumulative billing history.');return;}
  clearPiModal();activeProformaId=id;
  const savedSrc=savedQuotes.find(q=>q.id===pi.sourceQuoteId);
  const src=savedSrc||{id:pi.sourceQuoteId,number:pi.sourceQuotation,type:'quotation',snapshot:pi.quoteSnapshot,projectId:pi.projectId};
  const issued=pi.quoteSnapshot&&Object.keys(pi.quoteSnapshot).length?pi.quoteSnapshot:null;
  if(savedSrc&&!savedSrc.projectId&&pi.projectId&&projects.find(p=>p.id===pi.projectId)){
    savedSrc.projectId=pi.projectId;saveSavedQuotes();
  }
  if(!canCreateProformaFromQuote(src)){alert('This Proforma Invoice must be linked to an existing Project before it can be edited. Use “Link Project” first.');return;}
  piWorkingSource=issued?{...src,snapshot:issued,issuedSnapshot:issued}:src;
  const map={
    'pi-id':pi.id,'pi-source-id':pi.sourceQuoteId,'pi-number':pi.number,'pi-date':pi.issueDate,'pi-client':pi.clientName,'pi-client-vat':pi.clientVat,
    'pi-client-address':pi.clientAddress,'pi-attention':pi.attention,'pi-client-tel':pi.clientTel,'pi-client-email':pi.clientEmail,'pi-project':pi.projectName,
    'pi-subject':pi.subject,'pi-quote-ref':pi.quotationRef,'pi-po-ref':pi.poRef,'pi-payment-desc':pi.paymentDescription,'pi-notes':pi.notes,
    'pi-percentage':pi.percentage,'pi-fixed-amount':pi.fixedAmount
  };
  Object.entries(map).forEach(([id,val])=>{const e=document.getElementById(id);if(e)e.value=val??'';});
  document.getElementById('pi-basis').value=pi.basis||'full';document.getElementById('pi-fixed-mode').value=pi.fixedMode||'beforeVat';document.getElementById('pi-include-optional').checked=!!pi.includeOptional;
  document.getElementById('pi-modal-title').textContent='Edit Proforma Invoice '+pi.number;
  document.getElementById('pi-signature-status').textContent=proformaSignature?'Saved signature will be used.':'';
  document.getElementById('pi-stamp-status').textContent=proformaStamp?'Saved stamp will be used.':'';
  if(pi.basis==='progress'){
    piResetItemChanges(pi);
    pendingProgressValues={};
    pendingProgressValues.__qty={};pendingProgressValues.__prior={};
    (pi.itemsProgress||[]).forEach(ip=>{pendingProgressValues[ip.key]=ip.currentPct;
      if(parseFloat(ip.qty)>0)pendingProgressValues.__qty[ip.key]=ip.qty;
      if(ip.priorEdited)pendingProgressValues.__prior[ip.key]=ip.priorPct;});
    updatePiBasisUI();renderPiProgressRows();
  }else{
    updatePiBasisUI();
  }
  document.getElementById('pi-payment-desc').value=pi.paymentDescription||'';recalcProformaModal();
  document.getElementById('pi-modal-overlay').classList.add('open');
}
function closeProformaModal(){piSession++;document.getElementById('pi-modal-overlay').classList.remove('open');piWorkingSource=null;}
function handleProformaImage(input,type){
  const f=input.files&&input.files[0];if(!f)return;
  if(!f.type.startsWith('image/')){alert('Please choose an image file.');input.value='';return;}
  const r=new FileReader();r.onload=e=>{
    if(type==='signature'){proformaSignature=e.target.result;localStorage.setItem('sfProformaSignature',proformaSignature);document.getElementById('pi-signature-status').textContent='Signature saved.';}
    else{proformaStamp=e.target.result;localStorage.setItem('sfProformaStamp',proformaStamp);document.getElementById('pi-stamp-status').textContent='Stamp saved.';}
  };r.readAsDataURL(f);input.value='';
}
function validateProforma(calc){
  const id=document.getElementById('pi-id').value,number=document.getElementById('pi-number').value.trim(),date=document.getElementById('pi-date').value,client=document.getElementById('pi-client').value.trim(),opts=currentPiOptions();
  if(!number)return 'Proforma Invoice Number is required.';
  if(proformaInvoices.some(p=>p.number.toLowerCase()===number.toLowerCase()&&p.id!==id))return 'This Proforma Invoice Number already exists.';
  if(!date)return 'Issue Date is required.';
  if(!client)return 'Client Name is required.';
  if(!calc.lineItems.length)return 'At least one invoice line is required.';
  if(opts.basis==='percentage'&&(opts.percentage<=0||opts.percentage>100))return 'Percentage must be greater than 0 and not more than 100.';
  if(opts.basis==='percentage'){
    const src=piWorkingSource;
    const priorAdvance=getPriorAdvancePct(src,id);
    if(proformaInvoices.some(p=>p.id!==id&&p.basis==='progress'&&(p.sourceQuoteId||'')===(src.id||'')))return 'An advance invoice cannot be added after progress invoicing has started.';
    if(priorAdvance+opts.percentage>100.0001)return `Total advance invoices cannot exceed 100%. Previously invoiced advance: ${fmtMoney(priorAdvance)}%.`;
  }
  if(opts.basis==='fixed'&&opts.fixedAmount<=0)return 'Fixed Amount must be greater than zero.';
  if(opts.basis==='progress'){
    const extras=opts.extraItems||[];
    if((!opts.itemProgress||!opts.itemProgress.length)&&!extras.length)return 'No line items are available for a progress-based invoice.';
    if(extras.some(e=>!String(e.description||'').trim()))return sfLang('Enter a description for every added item.','اكتب وصفًا لكل بند مضاف.');
    if(extras.some(e=>!(parseFloat(e.qty)>0)||!(parseFloat(e.unitPrice)>0)))return sfLang('Every added item needs a quantity and a unit price above zero.','كل بند مضاف يحتاج كمية وسعر وحدة أكبر من صفر.');
    if(opts.itemProgress.some(p=>p.qty!==undefined&&!(p.qty>0)))return 'Quantity must be greater than zero.';
    if(opts.itemProgress.some(p=>p.priorPct>100.0001))return 'Previously Invoiced % cannot exceed 100%.';
    if(opts.itemProgress.some(p=>p.currentPct<p.priorPct-0.0001))return 'Completion % cannot be lower than the percentage already invoiced for an item.';
    if(opts.itemProgress.some(p=>p.currentPct>100.0001))return 'Completion % cannot exceed 100%.';
    if(!opts.itemProgress.some(p=>(p.currentPct-p.priorPct)>0.0001)&&!extras.length)return 'Enter a completion % greater than what was previously invoiced for at least one item.';
  }
  if(calc.totalAfterDiscount<=0||calc.grandTotal<=0)return 'Requested Proforma Invoice amount must be greater than zero.';
  if(calc.grandTotal<0||!Number.isFinite(calc.grandTotal))return 'The total calculation is invalid.';
  return '';
}
async function saveProforma(openPreview){return sfOneSave('proforma','#pi-modal-overlay [onclick^="saveProforma"]',()=>saveProformaNow(openPreview))}
async function saveProformaNow(openPreview){
  if(!piWorkingSource)return;
  const session=piSession,left=()=>session!==piSession; // the form was closed while a question or the number was awaited
  if(!canCreateProformaFromQuote(piWorkingSource)){alert('A Proforma Invoice can only be saved for a quotation linked to an existing Project.');return;}
  const existingId=document.getElementById('pi-id').value,piNoEl=document.getElementById('pi-number');
  const autoNumber=()=>!existingId&&/^SF-PI-\d{4}-\d+$/i.test(piNoEl.value.trim())&&!sfReservedDocumentNumbers.has(piNoEl.value.trim());
  // A colleague may have used the suggested number meanwhile: suggest the next one (nothing is reserved yet).
  if(autoNumber()&&proformaInvoices.some(p=>String(p.number||'').toLowerCase()===piNoEl.value.trim().toLowerCase())){const suggested=await nextProformaNumber(false);if(left())return;piNoEl.value=suggested}
  const opts=currentPiOptions(),calc=calculateProforma(piWorkingSource.snapshot||piWorkingSource.quoteSnapshot||{},opts),err=validateProforma(calc);if(err){alert(err);return;}
  const src=piWorkingSource;
  const inv=piInvoicedStatus(calc),q=src.number||src.snapshot?.meta?.qno||'';
  if(inv.after>inv.full+0.01&&!(await sfConfirm({title:sfLang('This invoice goes past the quotation total. Continue?','هذه الفاتورة تتجاوز قيمة العرض. هل تريد المتابعة؟'),message:sfUiLanguage==='ar'
    ?`تمت فوترة ${fmtPiSAR(inv.before)} من ${fmtPiSAR(inv.full)} على عرض السعر ${q}. هذه الفاتورة (${fmtPiSAR(calc.grandTotal)}) تجعل الإجمالي ${fmtPiSAR(inv.after)}، أي أكثر من قيمة العرض.\n\n(مثلاً إيجار شهري يُفوتر على نفس العرض)`
    :`Already invoiced against quotation ${q}: ${fmtPiSAR(inv.before)} of ${fmtPiSAR(inv.full)}. This invoice (${fmtPiSAR(calc.grandTotal)}) brings the total to ${fmtPiSAR(inv.after)}, more than the quotation.\n\n(For example, a monthly rental invoiced against the same quotation.)`,
    ok:sfLang('Save invoice','حفظ الفاتورة')})))return;
  if(left())return;
  // The number is reserved only once the form is complete, so a failed check or a closed dialog skips no number.
  if(autoNumber()){const reserved=await nextProformaNumber(true);if(left())return;piNoEl.value=reserved}
  const old=existingId?proformaInvoices.find(p=>p.id===existingId):null; // read after the waits: a background save may have replaced it
  const arabicItems=old?old.arabicItems:proformaCarriedArabic(calc.lineItems); // the Arabic of the items, see proformaArabicEdit
  const rec={
    id:existingId||('pi_'+Date.now()),type:'proforma',number:document.getElementById('pi-number').value.trim(),issueDate:document.getElementById('pi-date').value,
    clientName:document.getElementById('pi-client').value.trim(),clientAddress:document.getElementById('pi-client-address').value.trim(),clientVat:document.getElementById('pi-client-vat').value.trim(),
    attention:document.getElementById('pi-attention').value.trim(),clientTel:document.getElementById('pi-client-tel').value.trim(),clientEmail:document.getElementById('pi-client-email').value.trim(),
    projectName:document.getElementById('pi-project').value.trim(),subject:document.getElementById('pi-subject').value.trim(),quotationRef:document.getElementById('pi-quote-ref').value.trim(),
    poRef:document.getElementById('pi-po-ref').value.trim(),paymentDescription:document.getElementById('pi-payment-desc').value.trim(),notes:document.getElementById('pi-notes').value.trim(),
    basis:opts.basis,percentage:opts.percentage,fixedAmount:opts.fixedAmount,fixedMode:opts.fixedMode,includeOptional:opts.includeOptional,
    sourceQuoteId:src.id||old?.sourceQuoteId||'',sourceQuotation:src.number||old?.sourceQuotation||'',projectId:src.projectId||old?.projectId||'',quoteSnapshot:deepClone(src.snapshot||src.quoteSnapshot||{}),
    lineItems:calc.lineItems,totals:calc,...(arabicItems?.length?{arabicItems}:{}),...(old?.taxInvoices?.length?{taxInvoices:old.taxInvoices}:{}),
    removedItems:opts.basis==='progress'?[...(opts.removedKeys||[])]:[],
    extraItems:opts.basis==='progress'?(opts.extraItems||[]).map(e=>({description:String(e.description||'').trim(),qty:parseFloat(e.qty)||0,unit:String(e.unit||'').trim()||'EA',unitPrice:parseFloat(e.unitPrice)||0})):[],
    itemsProgress:opts.basis==='progress'?calc.lineItems.filter(li=>!li.extra).map(li=>({itemId:li.itemId||'',key:progressItemKey(li),legacyKey:progressLegacyKey(li),description:li.description,priorPct:li.priorPct,currentPct:li.currentPct,deltaPct:li.deltaPct,
      qty:li.qty,quoteQty:li.quoteQty,priorEdited:Math.abs((li.priorPct||0)-(li.autoPriorPct||0))>0.0001})):[],
    createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString(),
    _syncRevision:old?._syncRevision,_syncUpdatedAt:old?._syncUpdatedAt,_syncDeletedAt:old?._syncDeletedAt
  };
  const idx=proformaInvoices.findIndex(p=>p.id===rec.id);if(idx>=0)proformaInvoices[idx]=rec;else proformaInvoices.unshift(rec);
  commitProformaSequence(rec.number);activeProformaId=rec.id;
  // From here the form belongs to this invoice: saving again updates it instead of making another one.
  document.getElementById('pi-id').value=rec.id;document.getElementById('pi-modal-title').textContent='Edit Proforma Invoice '+rec.number;
  const syncResult=await saveProformaStore();updateProformaBadge();
  if(syncResult.conflicts.some(item=>item.id===rec.id))return;
  const failed=syncResult.errors.find(item=>item.id===rec.id);
  if(failed){renderProformas();if(!syncResult.nowhere)sfTellUnsent(['Proforma Invoice '+rec.number,'الفاتورة المبدئية '+rec.number],failed.error);return;}
  if(rec.projectId)syncProformaToProject(rec);
  renderProformas();if(!left())closeProformaModal();
  if(openPreview)previewProforma(rec.id);else alert('Proforma Invoice saved: '+rec.number);
}
function getInvoicePaymentRecord(projectId,sourceProformaId){
  const project=projects.find(p=>p.id===projectId);if(!project)return null;
  const index=(project.payments||[]).findIndex(x=>x.sourceProformaId===sourceProformaId);if(index<0)return null;
  project.payments[index]=sfNormalizePaymentRecord(project.payments[index]);
  return{project,payment:project.payments[index],index};
}
function invoicePaymentStatus(pi){const rec=pi&&pi.projectId?getInvoicePaymentRecord(pi.projectId,pi.id):null;return rec?.payment?.status||'pending'}
function sfRenderPayments(){renderProjects();renderProformas();if(document.body.dataset.module==='dashboard')renderDashboard()}
async function recordInvoicePayment(projectId,sourceProformaId){
  const rec=getInvoicePaymentRecord(projectId,sourceProformaId);if(!rec){alert('The linked payment record could not be found. Update the Project link for this invoice and try again.');return}
  const{payment}=rec,remaining=paymentRemainingAmount(payment);if(remaining<=0.005){alert('This invoice is already fully paid.');return}
  // One form (dialogs.js): amount checked against the balance, date from a date picker, method from a list.
  const entry=await sfAskPayment({remaining,title:'Record payment received'});if(!entry)return;
  const receipt={id:'rcpt_'+Date.now()+'_'+Math.floor(Math.random()*10000),amount:roundMoney(entry.amount),date:entry.date,reference:entry.reference,method:entry.method,createdAt:new Date().toISOString()};
  // The project may have been refreshed while the form was open: put the receipt on the project as it is now.
  const now=getInvoicePaymentRecord(projectId,sourceProformaId);if(!now){sfTellSkippedReceipts([{payment,receipt,reason:'gone'}]);renderProformas();return}
  const put=sfPutReceipt(now.payment,receipt,payment);
  if(put.status!=='added'){sfTellSkippedReceipts([{payment:now.payment,receipt,reason:put.status,left:put.left}]);renderProjects();renderProformas();return}
  now.project.payments[now.index]=put.payment;now.project.updatedAt=new Date().toISOString();
  sfReceiptsNote(projectId,put.payment,[receipt]);
  const saving=saveProjects();sfRenderPayments();
  const invoice=(proformaInvoices.find(x=>x.id===sourceProformaId)||{}).number||payment.label||'';
  sfTellProjectSave(await saving,projectId,[`The receipt of ${fmtPiSAR(receipt.amount)} on invoice ${invoice}`,`تحصيل ${fmtPiSAR(receipt.amount)} على الفاتورة ${invoice}`]);
}
async function setInvoicePaymentStatus(projectId,sourceProformaId,newStatus){
  if(newStatus==='paid')return recordInvoicePayment(projectId,sourceProformaId);
  const rec=getInvoicePaymentRecord(projectId,sourceProformaId);if(!rec){alert('The linked payment record could not be found.');return}
  const{payment}=rec,ar=sfUiLanguage==='ar',received=paymentReceivedAmount(payment),number=(proformaInvoices.find(x=>x.id===sourceProformaId)||{}).number||payment.label||'';
  if(!(await sfConfirm({title:ar?`إرجاع الفاتورة ${number} إلى غير مدفوعة؟`:`Mark invoice ${number} as not paid?`,
    message:ar?`سيتم مسح ${received>0?'الإيصالات المسجلة بقيمة '+fmtPiSAR(received):'حالة الدفع'}. استخدم هذا فقط إذا سُجّلت الدفعة بالخطأ.`:`This clears ${received>0?'the recorded receipt(s) of '+fmtPiSAR(received):'the paid status'}. Use this only if the payment was recorded by mistake.`,
    ok:ar?'إرجاع إلى غير مدفوعة':'Mark as not paid',danger:true})))return;
  const now=getInvoicePaymentRecord(projectId,sourceProformaId);if(!now){alert('The linked payment record could not be found.');return} // refreshed while the question was open
  Object.assign(now.payment,{receipts:[],receivedAmount:0,status:'pending',receivedDate:'',paymentReference:'',paymentMethod:''});
  now.project.updatedAt=new Date().toISOString();const saving=saveProjects();sfRenderPayments();
  sfTellProjectSave(await saving,projectId,[`"Not paid" on invoice ${number}`,`إرجاع الفاتورة ${number} إلى غير مدفوعة`]);
}
function invoiceStatusActionHtml(projectId,sourceProformaId,status){
  if(!projectId||!sourceProformaId)return'';
  return status==='paid'?'':`<button class="pay-action-btn mark-paid" onclick="recordInvoicePayment('${projectId}','${sourceProformaId}')">＋ Record Payment</button>`;
}
function invoiceUndoPaymentItem(projectId,sourceProformaId,status){
  return projectId&&sourceProformaId&&status==='paid'?`<button type="button" class="sf-more-item" onclick="setInvoicePaymentStatus('${projectId}','${sourceProformaId}','pending')">Mark as not paid…</button>`:'';
}

function renderProformas(){
  updateProformaBadge();const grid=document.getElementById('pi-grid');if(!grid)return;
  const q=(document.getElementById('pi-search')||{value:''}).value.toLowerCase();
  const projectLabel=id=>id==='__none'?'Not linked / غير مرتبط':((projects.find(x=>x.id===id)||{}).name||(proformaInvoices.find(x=>x.projectId===id)||{}).projectName||id);
  sfFillFilterOptions('if-client',proformaInvoices.map(p=>p.clientName),'All clients / كل العملاء');
  sfFillFilterOptions('if-project',proformaInvoices.map(p=>p.projectId||'__none'),'All projects / كل المشاريع',projectLabel);
  const fv=id=>(document.getElementById(id)||{value:''}).value,fs=fv('if-status'),fc=fv('if-client'),fp=fv('if-project'),ft=fv('if-tax');
  const pay=new Map(proformaInvoices.map(p=>[p,sfInvoicePayment(p)]));
  const rows=proformaInvoices.filter(p=>{
    const tax=proformaTaxInvoices(p);
    if(![p.number,p.clientName,p.projectName,p.sourceQuotation,p.poRef,p.subject,...tax.map(t=>t.number)].join(' ').toLowerCase().includes(q))return false;
    const st=pay.get(p).status;
    if(fs&&!(fs==='unpaid'?st!=='paid':st===fs))return false;
    if(fc&&String(p.clientName||'').trim()!==fc)return false;
    if(fp&&(p.projectId||'__none')!==fp)return false;
    if(ft&&(ft==='attached'?!tax.length:tax.length||(ft==='paid'&&st!=='paid')))return false;
    return true;
  });
  sfListCount('if-count',rows.length,proformaInvoices.length,'invoice(s)');
  const sum=k=>rows.reduce((s,p)=>s+(pay.get(p)[k]||0),0),filteredNote=rows.length===proformaInvoices.length?'All invoices':'Filtered';
  const summary=document.getElementById('pi-summary');
  if(summary)summary.innerHTML=proformaInvoices.length?`
    <div class="pfs-card"><div class="pfs-lbl">Invoices / الفواتير</div><div class="pfs-val">${rows.length}</div><div class="pfs-sub">${filteredNote}</div></div>
    <div class="pfs-card"><div class="pfs-lbl">Total incl. VAT</div><div class="pfs-val">${fmtSAR(sum('total'))}</div><div class="pfs-sub">Incl. VAT · ${filteredNote}</div></div>
    <div class="pfs-card"><div class="pfs-lbl">Received / المستلم</div><div class="pfs-val tone-ok">${fmtSAR(sum('received'))}</div><div class="pfs-sub">Incl. VAT · recorded receipts</div></div>
    <div class="pfs-card"><div class="pfs-lbl">Outstanding / المتبقي</div><div class="pfs-val tone-warn">${fmtSAR(sum('remaining'))}</div><div class="pfs-sub">Incl. VAT · not yet received</div></div>`:'';
  if(!rows.length){grid.innerHTML=`<div class="proj-empty" style="grid-column:1/-1"><div class="pe-icon">📄</div><p>${proformaInvoices.length?'No invoices match your search or filters. / لا توجد فواتير مطابقة.':'No Proforma Invoices saved yet. Convert a saved quotation to a Project first, then use Create Proforma.'}</p></div>`;return;}
  grid.innerHTML=rows.map(p=>{
    const pt=resolvedProformaCalculation(p);
    const paymentRec=p.projectId?getInvoicePaymentRecord(p.projectId,p.id):null;
    const paymentStatus=paymentRec?.payment?.status||'pending';
    const receivedAmount=paymentRec?.payment?paymentReceivedAmount(paymentRec.payment):0;
    const receiptMeta=receivedAmount>0&&paymentRec?.payment
      ? [`Received ${fmtPiSAR(receivedAmount)}`,paymentRec.payment.receivedDate,paymentRec.payment.paymentReference].filter(Boolean).join(' · ')
      : '';
    const taxCell=proformaTaxCell(p,pay.get(p).status);
    return `<div class="quote-card ${p.id===activeProformaId?'active-record':''}">
    <div class="quote-card-hdr"><div class="quote-no">${escHtml(p.number)}</div><span class="pay-badge ${escHtml(paymentStatus)}" style="text-transform:uppercase">${escHtml(paymentStatus)}</span></div>
    <div class="quote-card-body">
      <div class="quote-line"><span>Client</span><strong>${escHtml(p.clientName||'-')}</strong></div>
      <div class="quote-line"><span>Project</span><strong>${escHtml(p.projectName||'-')}</strong></div>
      <div class="quote-line"><span>Source Quotation</span><strong>${escHtml(p.sourceQuotation||p.quotationRef||'-')}</strong></div>
      <div class="quote-line"><span>PO / Contract</span><strong>${escHtml(p.poRef||'-')}</strong></div>
      <div class="quote-line"><span>Issue Date</span><strong>${escHtml(p.issueDate||'-')}</strong></div>
      <div class="quote-line"><span>Basis</span><strong>${escHtml(proformaBasisLabel(p))}</strong></div>
      ${p.basis==='percentage'?`<div class="quote-line"><span>Full quotation incl. VAT</span><strong>${fmtPiSAR(pt.fullGrandTotal)}</strong></div>`:''}
      <div class="quote-line"><span>${p.basis==='percentage'?'Requested amount before VAT':'Before VAT'}</span><strong>${fmtPiSAR(pt.totalAfterDiscount)}</strong></div>
      <div class="quote-line"><span>VAT</span><strong>${fmtPiSAR(pt.vatAmount)}</strong></div>
      <div class="quote-line"><span>${p.basis==='percentage'?'Amount due incl. VAT':'Total incl. VAT'}</span><strong>${fmtPiSAR(pt.grandTotal)}</strong></div>
      ${p.projectId?`<div class="quote-line"><span>Linked Project</span><strong style="color:var(--orange-dark)">📁 ${escHtml((projects.find(x=>x.id===p.projectId)||{}).name||'Linked')}</strong></div>`:''}
      ${receiptMeta?`<div class="quote-line"><span>Payment Receipt</span><strong style="color:#15803d">${escHtml(receiptMeta)}</strong></div>`:''}
      ${taxCell?`<div class="quote-line"><span>Tax invoice</span>${taxCell}</div>`:''}
    </div>
    <div class="quote-actions">
      ${p.projectId?invoiceStatusActionHtml(p.projectId,p.id,paymentStatus):''}
      <button class="btn-quote-load" onclick="editProforma('${p.id}')">Load/Edit</button>
      <button class="btn-quote-preview" onclick="previewProforma('${p.id}')">Preview / Print</button>
      <button class="btn-quote-copy" onclick="createNextProforma('${p.id}')">Next Invoice</button>
      <button class="btn-quote-copy" onclick="linkProformaToProject('${p.id}')">${p.projectId?'📁 Update Project':'📁 Link Project'}</button>
      ${proformaTaxInvoices(p).length?'':`<button class="btn-quote-invoice" onclick="proformaTaxEdit('${p.id}')">Attach tax invoice</button>`}
      ${sfMoreMenu([proformaTaxInvoices(p).length?`<button type="button" class="sf-more-item" onclick="proformaTaxEdit('${p.id}')">Add or remove tax invoice…</button>`:'',p.projectId?invoiceUndoPaymentItem(p.projectId,p.id,paymentStatus):'',`<button type="button" class="sf-more-item danger" onclick="deleteProforma('${p.id}')">Delete invoice…</button>`])}
    </div></div>`;
  }).join('');
}
function createNextProforma(id){
  const previous=proformaInvoices.find(p=>p.id===id);if(!previous)return;
  const src=savedQuotes.find(q=>q.id===previous.sourceQuoteId);
  if(!src||!canCreateProformaFromQuote(src)){alert('The original project quotation is missing or is no longer linked to this project.');return;}
  openProformaFromQuotation(src.id);
  document.getElementById('pi-basis').value='progress';
  onPiBasisChange();
  document.getElementById('pi-payment-desc').value=autoPaymentDescription(src,'progress',0);
}
function removeProformaFromProjects(id){
  let changed=false;
  projects.forEach(p=>{
    const proformas=p.proformas||[],payments=p.payments||[];
    const nextProformas=proformas.filter(x=>x.id!==id),nextPayments=payments.filter(x=>x.sourceProformaId!==id);
    if(nextProformas.length!==proformas.length||nextPayments.length!==payments.length){
      p.proformas=nextProformas;p.payments=nextPayments;p.updatedAt=new Date().toISOString();changed=true;
    }
  });
  return changed?saveProjects():Promise.resolve({conflicts:[],errors:[]});
}
async function deleteProforma(id){
  const pi=proformaInvoices.find(p=>p.id===id);if(!pi)return;
  const tax=proformaTaxInvoices(pi).map(t=>t.number);
  if(tax.length){alert(sfLang(`${pi.number} was not deleted: tax invoice ${tax.join(', ')} is attached to it. Remove the tax invoice first.`,`لم تُحذف الفاتورة ${pi.number}: مرفقة بها الفاتورة الضريبية ${tax.join('، ')}. أزل الفاتورة الضريبية أولًا.`));return}
  const linkedProject=projects.find(p=>p.id===pi.projectId);
  const linkedPayment=(linkedProject?.payments||[]).find(x=>x.sourceProformaId===id);
  // One question: a paid invoice says so in the details.
  const paidNote=linkedPayment?.status==='paid'?sfLang('This invoice is marked as PAID. Deleting it will also remove the linked payment record.\n','هذه الفاتورة مسجلة كمدفوعة. حذفها سيحذف سجل الدفعة المرتبط بها أيضًا.\n'):'';
  if(!(await sfConfirm({title:sfUiLanguage==='ar'?`حذف فاتورة البروفورما ${pi.number}${pi.clientName?' للعميل '+pi.clientName:''}؟`:`Delete Proforma Invoice ${pi.number}${pi.clientName?' for '+pi.clientName:''}?`,
    message:paidNote+sfLang('This cannot be undone.','لا يمكن التراجع عن الحذف.'),ok:sfLang('Delete invoice','حذف الفاتورة'),danger:true})))return;
  const deletion=await sfSyncInvoiceDelete(pi);
  if(!deletion.ok&&deletion.status==='conflict'){
    sfApplyInvoiceConflict({id,status:'conflict',remote:deletion.remote});sfCachePerRecordCollection('sfProformaInvoices',proformaInvoices);renderProformas();
    alert('This Proforma Invoice was changed by another team member. The latest version has been loaded and was not deleted.');return;
  }
  if(!deletion.ok){alert('The Proforma Invoice was not deleted because the shared database could not confirm the operation. Please retry when the connection is available.');return;}
  proformaInvoices=proformaInvoices.filter(p=>p.id!==id);sfCachePerRecordCollection('sfProformaInvoices',proformaInvoices);
  const projectSync=await removeProformaFromProjects(id);
  if(projectSync.conflicts.length||projectSync.errors.length)alert('The invoice was deleted, but its linked Project changed at the same time. Review the Project payment ledger before continuing.');
  if(activeProformaId===id)activeProformaId='';updateProformaBadge();renderProformas();renderProjects();
}
// ── Tax invoices ──
// The tax invoice is issued in the accounting program. Its file is kept with the proforma it belongs to
// (taxInvoices: [{number, date, file}], the file in the private company storage), so a paid proforma without one shows.
// One tax invoice may cover several proformas: each of them can use the same stored file. The printed proforma is unchanged.
function proformaTaxInvoices(pi){return(Array.isArray(pi?.taxInvoices)?pi.taxInvoices:[]).filter(t=>t&&t.number&&t.file?.storagePath)}
function proformaTaxNumber(value){return String(value||'').replace(/[\u0660-\u0669]/g,d=>d.charCodeAt(0)-0x660).replace(/[\u06F0-\u06F9]/g,d=>d.charCodeAt(0)-0x6F0).replace(/\s+/g,' ').trim()}
function proformaTaxHas(pi,number){const key=proformaTaxNumber(number).toLowerCase();return proformaTaxInvoices(pi).find(t=>proformaTaxNumber(t.number).toLowerCase()===key)}
// The same tax invoice on another proforma: {pi, entry}, or null.
function proformaTaxElsewhere(number,exceptId){
  if(!proformaTaxNumber(number))return null;
  for(const pi of proformaInvoices){const entry=pi&&pi.id!==exceptId&&proformaTaxHas(pi,number);if(entry)return{pi,entry}}
  return null;
}
// The proformas that use a stored file: it is deleted only when there is none.
function proformaTaxUsers(path){return proformaInvoices.filter(p=>proformaTaxInvoices(p).some(t=>t.file.storagePath===path))}
function proformaTaxOpen(id,index){const t=proformaTaxInvoices(proformaInvoices.find(p=>p.id===id))[index];if(t)return sfOpenDocumentRecord(t.file)}
// What the list and the project page show: the files to open, a mark on a paid proforma without one, or nothing.
function proformaTaxCell(pi,status){
  const list=proformaTaxInvoices(pi);
  if(list.length)return `<span class="pi-tax-files">${list.map((t,i)=>`<button type="button" class="pi-tax-open" title="${escHtml(t.file.name||'')}" onclick="proformaTaxOpen('${pi.id}',${i})">📎 <bdi>${escHtml(t.number)}</bdi> · <bdi>${escHtml(pdDate(t.date))}</bdi></button>`).join('')}</span>`;
  return status==='paid'?'<span class="pi-tax-missing">Not attached</span>':'';
}
// change: the list of tax invoices → the new list. Resolves 'saved', 'unsent' (kept here, sent later), 'again' (someone else
// changed the proforma: the newer one is loaded and nothing was added to it) or 'gone' (deleted by someone else).
async function proformaSaveTaxInvoices(id,change){
  const pi=proformaInvoices.find(p=>p.id===id);if(!pi)return 'gone';
  const next=change(proformaTaxInvoices(pi));
  if(next.length)pi.taxInvoices=next;else delete pi.taxInvoices;
  pi.updatedAt=new Date().toISOString();
  const result=await saveProformaStore();renderProformas();
  if(result.conflicts.some(item=>item.id===id))return proformaInvoices.some(p=>p.id===id)?'again':'gone';
  const failed=result.errors.find(item=>item.id===id);if(!failed)return 'saved';
  if(!result.nowhere)sfTellUnsent(['Tax invoice of '+pi.number,'الفاتورة الضريبية للفاتورة '+pi.number],failed.error);
  return 'unsent';
}
function proformaTaxEdit(id){
  const start=proformaInvoices.find(p=>p.id===id);if(!start||document.querySelector('dialog.pi-tax-dialog'))return;
  const now=()=>proformaInvoices.find(p=>p.id===id),d=new Date(),today=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const dlg=document.createElement('dialog');dlg.className='sf-dialog pi-texts pi-tax-dialog';dlg.dir=sfUiLanguage==='ar'?'rtl':'ltr';dlg.setAttribute('aria-labelledby','pi-tax-title');
  dlg.innerHTML=`<form method="dialog" class="sf-dialog-form" novalidate>
    <h3 id="pi-tax-title">${sfLang('Tax invoice for','الفاتورة الضريبية للفاتورة')} <bdi>${escHtml(start.number)}</bdi></h3>
    <p class="sf-dialog-note"><bdi>${escHtml(start.clientName||'')}</bdi><br>${sfLang('Total incl. VAT:','الإجمالي شامل الضريبة:')} <bdi>${fmtPiSAR(resolvedProformaCalculation(start).grandTotal)}</bdi></p>
    <div class="pi-tax-list"></div>
    <label>${sfLang('Tax invoice file (PDF or image)','ملف الفاتورة الضريبية (PDF أو صورة)')}<input name="file" type="file" accept=".pdf,image/*"></label>
    <label>${sfLang('Tax invoice number','رقم الفاتورة الضريبية')}<input name="number" type="text" maxlength="40" dir="auto" autocomplete="off"></label>
    <p class="sf-dialog-note pi-tax-hint" role="status" hidden></p>
    <label>${sfLang('Tax invoice date','تاريخ الفاتورة الضريبية')}<input name="date" type="date" max="${today}"></label>
    <p class="sf-dialog-error" role="alert" hidden></p>
    <div class="sf-dialog-actions"><button type="button" class="btn-outline" data-dlg-cancel>${sfLang('Close','إغلاق')}</button><button type="submit" class="btn-primary">${sfLang('Attach tax invoice','إرفاق الفاتورة الضريبية')}</button></div>
  </form>`;
  const form=dlg.querySelector('form'),f=form.elements,list=dlg.querySelector('.pi-tax-list'),hint=dlg.querySelector('.pi-tax-hint'),err=dlg.querySelector('.sf-dialog-error'),save=dlg.querySelector('[type=submit]'),saveText=save.textContent;
  let closed=false,uploaded=null,guess=''; // uploaded: the chosen file already in the storage but not on the proforma yet
  const drop=async()=>{const u=uploaded;uploaded=null;if(u&&!proformaTaxUsers(u.doc.storagePath).length)await sfRemoveStoredDocument(u.doc)};
  const close=()=>{if(closed)return;closed=true;try{dlg.close()}catch(_){}dlg.remove();if(!save.disabled)void drop()};
  const fail=(text,name)=>{err.textContent=text;err.hidden=false;if(name)f[name].focus()};
  const busy=text=>{save.disabled=!!text;save.textContent=text||saveText;list.querySelectorAll('button').forEach(b=>b.disabled=!!text)};
  const draw=()=>{
    const rows=proformaTaxInvoices(now());list.hidden=!rows.length;
    list.innerHTML=rows.map((t,i)=>`<div class="pi-tax-row"><span><strong><bdi>${escHtml(t.number)}</bdi></strong><small><bdi>${escHtml(pdDate(t.date))}</bdi> · <bdi>${escHtml(t.file.name||'')}</bdi></small></span><button type="button" class="btn-outline" data-open="${i}">${sfLang('Open','فتح')}</button><button type="button" class="btn-outline" data-remove="${i}">${sfLang('Remove','إزالة')}</button></div>`).join('');
    list.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>sfOpenDocumentRecord(rows[b.dataset.open]?.file));
    list.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>remove(rows[b.dataset.remove]));
  };
  const lost=()=>{close();alert(sfLang(`Proforma Invoice ${start.number} was deleted on another device.`,`حُذفت الفاتورة المبدئية ${start.number} من جهاز آخر.`))};
  const again=()=>fail(sfLang('This proforma was changed on another device and its latest version is loaded. Press the button again.','تغيّرت الفاتورة المبدئية من جهاز آخر وحُمّلت أحدث نسخة منها. اضغط الزر مرة أخرى.'));
  const remove=async t=>{
    if(!t||save.disabled)return;err.hidden=true;const others=proformaTaxUsers(t.file.storagePath).filter(p=>p.id!==id).map(p=>p.number);
    if(!(await sfConfirm({title:sfLang(`Remove tax invoice ${t.number} from this proforma?`,`إزالة الفاتورة الضريبية ${t.number} من هذه الفاتورة؟`),
      message:others.length?sfLang(`The file stays on ${others.join(', ')}.`,`يبقى الملف مرفقًا بالفاتورة ${others.join('، ')}.`):sfLang('Its file is deleted from the website and cannot be restored.','يُحذف ملفها من الموقع ولا يمكن استرجاعه.'),
      ok:sfLang('Remove','إزالة'),danger:true}))||closed||save.disabled)return;
    busy(sfLang('Saving…','جارٍ الحفظ…'));
    let result;try{result=await proformaSaveTaxInvoices(id,all=>all.filter(x=>x.file.storagePath!==t.file.storagePath||proformaTaxNumber(x.number)!==proformaTaxNumber(t.number)))}finally{busy('')}
    if(result==='gone')return lost();
    // The file goes only once the server has the proforma without it, and no other proforma uses it.
    if(result==='saved'&&!proformaTaxUsers(t.file.storagePath).length)await sfRemoveStoredDocument(t.file);
    draw();if(result==='again')again();
  };
  const showElsewhere=()=>{
    const other=proformaTaxElsewhere(f.number.value,id);hint.hidden=!other;
    if(other){hint.textContent=sfLang(`Also attached to ${other.pi.number}. Leave the file empty to use the same file.`,`مرفقة أيضًا بالفاتورة ${other.pi.number}. اترك الملف فارغًا لاستخدام الملف نفسه.`);if(!f.date.value)f.date.value=other.entry.date||''}
  };
  f.number.oninput=showElsewhere;
  // The accounting program names its files by the invoice number (26218 ….PDF): offered, and never put over a typed number.
  f.file.onchange=()=>{
    err.hidden=true;const number=(String(f.file.files[0]?.name||'').match(/(?:^|\D)(\d{5})(?!\d)/)||[])[1]||'';
    if(number&&(!f.number.value.trim()||f.number.value===guess)){f.number.value=guess=number;showElsewhere()}
  };
  dlg.addEventListener('cancel',e=>{e.preventDefault();close()});
  dlg.querySelector('[data-dlg-cancel]').onclick=close;
  form.onsubmit=async e=>{
    e.preventDefault();if(save.disabled)return;err.hidden=true;
    const file=f.file.files[0]||null,number=proformaTaxNumber(f.number.value),date=f.date.value,pi=now();
    if(!pi)return lost();
    const other=proformaTaxElsewhere(number,id);
    if(!file&&!other)return fail(sfLang('Choose the tax invoice file.','اختر ملف الفاتورة الضريبية.'),'file');
    if(file&&!sfPoFileAllowed(file))return fail(sfLang('Choose a PDF or an image file.','اختر ملف PDF أو صورة.'),'file');
    if(file&&!file.size)return fail(sfLang('This file is empty.','هذا الملف فارغ.'),'file');
    if(file&&file.size>25*1024*1024)return fail(sfLang('The file is larger than 25 MB.','حجم الملف أكبر من 25 ميجابايت.'),'file');
    if(!number)return fail(sfLang('Enter the tax invoice number.','اكتب رقم الفاتورة الضريبية.'),'number');
    if(proformaTaxHas(pi,number))return fail(sfLang(`Tax invoice ${number} is already attached here.`,`الفاتورة الضريبية ${number} مرفقة هنا بالفعل.`),'number');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T00:00:00')))return fail(sfLang('Choose the tax invoice date.','اختر تاريخ الفاتورة الضريبية.'),'date');
    if(date>today)return fail(sfLang('The date cannot be in the future.','لا يمكن أن يكون التاريخ في المستقبل.'),'date');
    if(file&&!(sfDb&&sfCurrentUser))return fail(sfLang('Sign in first, then attach the file.','سجّل الدخول أولًا ثم أرفق الملف.'));
    busy(sfLang('Uploading…','جارٍ الرفع…'));
    let result='';
    try{
      if(other&&!(await sfConfirm({title:sfLang(`Attach tax invoice ${number} here too?`,`إرفاق الفاتورة الضريبية ${number} هنا أيضًا؟`),message:sfLang(`It is already attached to ${other.pi.number}. Continue only if it covers both.`,`هي مرفقة بالفاتورة ${other.pi.number}. تابع فقط إذا كانت تغطي الفاتورتين.`),ok:sfLang('Attach here too','إرفاقها هنا أيضًا')})))return;
      if(closed)return;
      if(uploaded&&uploaded.file!==file)await drop();
      if(file&&!uploaded){
        try{uploaded={file,doc:await sfUploadDocument(file,'tax-invoice',id)}}
        catch(error){console.error('Tax invoice upload failed',error);if(!closed)fail(sfLang('The file could not be uploaded and nothing was saved. Check the connection and try again.','تعذر رفع الملف ولم يُحفظ شيء. تحقق من الاتصال وحاول مرة أخرى.')+(error?.message?` (${error.message})`:''));return}
        if(closed)return; // closed while uploading: the file is taken back below
      }
      const doc=file?uploaded.doc:other.entry.file;
      result=await proformaSaveTaxInvoices(id,all=>[...all,{number,date,file:doc}]);
      if(result==='saved'||result==='unsent')uploaded=null; // the file now belongs to the proforma
    }finally{busy('');if(closed)await drop()}
    if(result==='again'){draw();return again()}
    if(result==='gone')return lost();
    close();
  };
  draw();document.body.appendChild(dlg);if(typeof dlg.showModal==='function')dlg.showModal();else dlg.setAttribute('open','');
}
async function linkProformaToProject(id){
  const pi=proformaInvoices.find(p=>p.id===id);if(!pi)return;
  if(pi.projectId&&projects.find(p=>p.id===pi.projectId)){
    const sourceQuote=savedQuotes.find(q=>q.id===pi.sourceQuoteId);
    if(sourceQuote&&!sourceQuote.projectId){sourceQuote.projectId=pi.projectId;syncProjectFromQuotation(sourceQuote);saveSavedQuotes();}
    syncProformaToProject(pi);renderSavedQuotations();renderProformas();updateProformaAvailabilityControls();alert('Linked project updated.');return;
  }
  if(!projects.length){alert('No projects are available. Create a project first, or link the source quotation using “Add as Project”.');return;}
  const pick=await sfAskChoice({title:'Link to which project?',items:projects.map(p=>({label:p.name||p.id,sub:[p.client,p.status].filter(Boolean).join(' · ')}))});
  if(pick===null)return;const chosen=projects[pick];
  pi.projectId=chosen.id;pi.updatedAt=new Date().toISOString();
  const sourceQuote=savedQuotes.find(q=>q.id===pi.sourceQuoteId);
  if(sourceQuote){sourceQuote.projectId=chosen.id;syncProjectFromQuotation(sourceQuote);saveSavedQuotes();}
  const syncResult=await saveProformaStore();
  if(syncResult.conflicts.some(item=>item.id===pi.id)||syncResult.errors.some(item=>item.id===pi.id))return;
  syncProformaToProject(pi);renderSavedQuotations();renderProformas();updateProformaAvailabilityControls();alert('Proforma Invoice and its source quotation are linked to '+chosen.name+'.');
}
// ── The language an invoice is printed in ──
// Chosen on the invoice preview (English or Arabic) and independent of the website language. It is a print choice only:
// the saved invoice is never changed. This browser remembers the last choice.
let sfInvoiceLang='';
function sfInvoicePrintLang(){
  if(!sfInvoiceLang)try{sfInvoiceLang=localStorage.getItem('sf-invoice-print-language')||''}catch(_){}
  return sfInvoiceLang==='ar'?'ar':'en';
}
function sfSetInvoicePrintLang(lang){
  sfInvoiceLang=lang==='ar'?'ar':'en';
  try{localStorage.setItem('sf-invoice-print-language',sfInvoiceLang)}catch(_){}
  if(activeProformaId)previewProforma(activeProformaId);
}
// Every fixed word on the paper. What was typed (client, project, items, notes) prints as it was typed.
function proformaDocText(lang){
  return lang==='ar'?{
    supplier:'المورّد',client:'العميل',noClient:'لم تُسجَّل بيانات العميل.',supplierName:'اسم المورّد',nameOther:'الاسم بالإنجليزية',supplierAddress:'العنوان',supplierVat:'الرقم الضريبي',tel:'الهاتف',fax:'الفاكس',
    clientName:'اسم العميل',clientAddress:'العنوان',clientVat:'الرقم الضريبي',attention:'عناية',email:'البريد الإلكتروني',
    issueDate:'تاريخ الإصدار',number:'رقم الفاتورة المبدئية',project:'المشروع',subject:'الموضوع',quoteRef:'مرجع عرض السعر',poRef:'مرجع أمر الشراء / العقد',basis:'أساس الدفع',payment:'وصف الدفعة',
    sn:'م',description:'الوصف',specification:'المواصفات',remark:'ملاحظات',qty:'الكمية',unit:'الوحدة',contractLine:'قيمة البند<br>في العقد (ريال)',unitPrice:'سعر الوحدة<br>(ريال)',prior:'السابق %',current:'الحالي %',thisInvoice:'هذه الفاتورة %',total:'الإجمالي<br>(ريال)',
    words:'المبلغ كتابةً:',fullTitle:'إجمالي عرض السعر بالكامل',beforeDiscount:'الإجمالي قبل الخصم',discount:'الخصم',afterDiscount:'الإجمالي بعد الخصم',vat:p=>`ضريبة القيمة المضافة ${p}%`,fullWithVat:'الإجمالي الكامل شامل الضريبة',
    requested:p=>`الدفعة المطلوبة ${p}%`,partBeforeVat:p=>`قيمة ${p}% قبل الضريبة`,partVat:p=>`الضريبة على ${p}%`,due:'المبلغ المستحق شامل الضريبة',
    fullNote:'يعرض جدول البنود والملخص الأول قيمة عرض السعر كاملة. ويُحسب المبلغ المستحق بالنسبة المحددة من إجمالي عرض السعر.',withoutVat:'الإجمالي قبل الضريبة',withVat:'الإجمالي شامل الضريبة',
    notes:'ملاحظات:',prepared:'إعداد',date:'التاريخ:',signature:'التوقيع المعتمد',signatureBox:'التوقيع',stamp:'ختم الشركة',stampBox:'ختم الشركة',vatNo:'الرقم الضريبي:'
  }:{
    supplier:'Supplier',client:'Client',noClient:'Client details not provided.',supplierName:'Supplier Name',nameOther:'الاسم بالعربية',supplierAddress:'Supplier Address',supplierVat:'Supplier VAT No.',tel:'Telephone',fax:'Fax',
    clientName:'Client Name',clientAddress:'Client Address',clientVat:'Client VAT No.',attention:'Attention',email:'Email',
    issueDate:'Issue Date',number:'Proforma Invoice No.',project:'Project',subject:'Subject',quoteRef:'Quotation Reference',poRef:'PO / Contract Ref.',basis:'Payment Basis',payment:'Payment Description',
    sn:'SN',description:'Description',specification:'Specification',remark:'Remark',qty:'Qty',unit:'Unit',contractLine:'Contract Line<br>Amount (SAR)',unitPrice:'Unit Price<br>(SAR)',prior:'Prior %',current:'Current %',thisInvoice:'This Invoice %',total:'Total Price<br>(SAR)',
    words:'Amount in Words:',fullTitle:'Full Quotation Value',beforeDiscount:'Total Before Discount',discount:'Discount',afterDiscount:'Total After Discount',vat:p=>`VAT ${p}%`,fullWithVat:'Full Total Including VAT',
    requested:p=>`Requested ${p}% Payment`,partBeforeVat:p=>`${p}% Before VAT`,partVat:p=>`VAT on ${p}%`,due:'Amount Due Including VAT',
    fullNote:'The line-item table and first summary show the complete quotation value. The amount due is calculated from the selected percentage of the full quotation total.',withoutVat:'Total Without VAT',withVat:'Total Including VAT',
    notes:'Notes:',prepared:'Prepared By',date:'Date:',signature:'Authorized Signature',signatureBox:'Signature',stamp:'Company Stamp',stampBox:'Company Stamp',vatNo:'VAT No.:'
  };
}
// Texts the website itself wrote on the invoice, in Arabic. A text someone typed or changed comes back as it is.
function proformaBasisLabelAr(pi){
  if(pi.basis==='percentage')return `دفعة مقدمة ${fmtMoney(pi.percentage)}%`;
  if(pi.basis==='fixed')return `مبلغ ثابت (${pi.fixedMode==='includingVat'?'شامل الضريبة':'قبل الضريبة'})`;
  if(pi.basis==='progress')return 'حسب نسبة إنجاز كل بند';
  return 'قيمة عرض السعر كاملة';
}
function proformaPaymentTextAr(text){
  const t=String(text||'').trim(),m=/^(.+?) against Quotation No\. (\S+)$/.exec(t);if(!m)return t;
  const pct=/^([\d.,]+)% Advance Payment$/.exec(m[1]);
  const what=pct?`دفعة مقدمة ${pct[1]}%`:{'Fixed Payment Request':'دفعة بمبلغ ثابت','Progress Payment (Per-Item Completion)':'دفعة حسب نسبة إنجاز البنود','Full Payment':'سداد كامل القيمة'}[m[1]];
  return what?`${what} مقابل عرض السعر رقم ${m[2]}`:t;
}
function proformaUnitAr(unit){
  const u=String(unit||'EA').trim(),ar={ea:'عدد',lot:'مقطوعية',day:'يوم',days:'يوم','man-day':'يوم عمل',week:'أسبوع',month:'شهر',hour:'ساعة',panel:'لوحة',panels:'لوحة',cable:'كابل',joint:'وصلة',engineer:'مهندس'}[u.toLowerCase()];
  return ar||u;
}
// ── Arabic texts of the items ──
// Descriptions, specifications and remarks are typed once, in the quotation's language. For the Arabic paper their Arabic is
// kept on the invoice (arabicItems: [{en, ar}]) and belongs to the text itself: when the English text changes, the old Arabic
// is not used. Nothing else of the invoice changes, so it can be written on an issued or an already followed invoice too.
function proformaTextKey(text){return String(text||'').replace(/\s+/g,' ').trim()}
function proformaDisplayItems(pi,resolved=resolvedProformaCalculation(pi)){return(pi.basis==='percentage'||!(pi.lineItems||[]).length)?(resolved.lineItems||[]):(pi.lineItems||[])}
function proformaArabicMap(pi){
  return new Map((Array.isArray(pi?.arabicItems)?pi.arabicItems:[]).map(x=>[proformaTextKey(x?.en),String(x?.ar||'').trim()]).filter(([en,ar])=>en&&ar));
}
// The texts that need Arabic, each once: not what is already in Arabic, a number or a code without letters, or what the website translates itself.
function proformaItemTexts(items){
  const seen=new Set(),out=[];
  (items||[]).forEach((x,i)=>['description','specification','remark'].forEach(kind=>{
    const key=proformaTextKey(x[kind]);if(!key||seen.has(key)||/[\u0600-\u06FF]/.test(key)||!/[A-Za-z]/.test(key)||(kind==='remark'&&key==='Equipment Rental'))return;
    seen.add(key);out.push({key,kind,item:i,sn:String(x.sn||i+1),text:String(x[kind]).trim()});
  }));
  return out;
}
// Arabic already written for the same text on other invoices (the one changed last wins).
function proformaKnownArabic(exceptId){
  const known=new Map();
  proformaInvoices.filter(p=>p&&p.id!==exceptId&&p.arabicItems).sort((a,b)=>String(a.updatedAt||'').localeCompare(String(b.updatedAt||''))).forEach(p=>proformaArabicMap(p).forEach((ar,en)=>known.set(en,ar)));
  return known;
}
// A new invoice (the next month of the same quotation) starts with the Arabic already written for the same texts.
function proformaCarriedArabic(items){
  const known=proformaKnownArabic('');
  return proformaItemTexts(items).filter(t=>known.has(t.key)).map(t=>({en:t.key,ar:known.get(t.key)}));
}
function proformaRenderArabicBar(pi,items,arabic,ar){
  const bar=document.getElementById('pi-arabic');if(!bar)return;
  const texts=ar?proformaItemTexts(items):[],done=texts.filter(t=>arabic.has(t.key)).length;
  bar.hidden=!texts.length;bar.dir=sfUiLanguage==='ar'?'rtl':'ltr';
  bar.innerHTML=!texts.length?'':`<span>${done===texts.length?sfLang('All item texts have Arabic.','كل نصوص البنود لها ترجمة عربية.')
    :done?sfLang(`Item texts with Arabic: ${done} of ${texts.length}. The rest print as typed.`,`نصوص البنود المكتوبة بالعربية: ${done} من ${texts.length}. الباقي يُطبع كما كُتب.`)
    :sfLang('Item texts print as typed, in English.','نصوص البنود تُطبع كما كُتبت بالإنجليزية.')}</span><button type="button" onclick="proformaArabicEdit()">${done?sfLang('Edit Arabic texts','تعديل النصوص العربية'):sfLang('Add Arabic texts','إضافة النصوص العربية')}</button>`;
}
function proformaArabicEdit(){
  const pi=proformaInvoices.find(p=>p.id===activeProformaId);if(!pi||document.querySelector('dialog.pi-arabic-dialog'))return;
  const texts=proformaItemTexts(proformaDisplayItems(pi)),own=proformaArabicMap(pi),known=proformaKnownArabic(pi.id),kinds={description:sfLang('Description','الوصف'),specification:sfLang('Specification','المواصفات'),remark:sfLang('Remark','ملاحظات')};
  if(!texts.length)return;
  const dlg=document.createElement('dialog');dlg.className='sf-dialog pi-texts pi-arabic-dialog';dlg.dir=sfUiLanguage==='ar'?'rtl':'ltr';
  dlg.setAttribute('aria-labelledby','pi-arabic-title');
  dlg.innerHTML=`<form method="dialog" class="sf-dialog-form" novalidate>
    <h3 id="pi-arabic-title">${sfLang('Arabic texts of the items','النصوص العربية للبنود')}</h3>
    <p class="sf-dialog-note">${sfLang('Used on the Arabic invoice only. An empty box prints the text as typed. Amounts do not change.','تظهر في الفاتورة العربية فقط. الخانة الفارغة يُطبع نصها كما كُتب. المبالغ لا تتغير.')}</p>
    ${texts.map((t,i)=>{const suggested=!own.has(t.key)&&known.has(t.key);return `${i&&texts[i-1].item===t.item?'':`<h4>${sfLang('Item','البند')} ${escHtml(t.sn)}</h4>`}<label><span>${kinds[t.kind]}</span><bdi dir="auto">${multilineHtml(t.text)}</bdi><textarea dir="rtl" lang="ar" maxlength="600" rows="${t.text.length>70?3:2}">${escHtml(own.get(t.key)||known.get(t.key)||'')}</textarea>${suggested?`<small>${sfLang('From another invoice. Check it before saving.','من فاتورة أخرى. راجعه قبل الحفظ.')}</small>`:''}</label>`}).join('')}
    <div class="sf-dialog-actions"><button type="button" class="btn-outline" data-dlg-cancel>${sfLang('Cancel','إلغاء')}</button><button type="submit" class="btn-primary">${sfLang('Save Arabic texts','حفظ النصوص العربية')}</button></div>
  </form>`;
  const boxes=[...dlg.querySelectorAll('textarea')],start=boxes.map(b=>b.value),save=dlg.querySelector('[type=submit]');
  const close=()=>{try{dlg.close()}catch(_){}dlg.remove()};
  const cancel=async()=>{
    if(boxes.some((b,i)=>b.value!==start[i])&&!(await sfConfirm({title:sfLang('Close without saving?','إغلاق بدون حفظ؟'),message:sfLang('The Arabic you typed will be lost.','سيُفقد النص العربي الذي كتبته.'),ok:sfLang('Close without saving','إغلاق بدون حفظ'),cancel:sfLang('Keep writing','متابعة الكتابة'),danger:true})))return;
    close();
  };
  dlg.addEventListener('cancel',e=>{e.preventDefault();cancel()});
  dlg.querySelector('[data-dlg-cancel]').onclick=cancel;
  dlg.querySelector('form').onsubmit=async e=>{
    e.preventDefault();if(save.disabled)return;save.disabled=true;
    try{if(await proformaSaveArabic(pi.id,texts.map((t,i)=>[t.key,boxes[i].value])))close()}finally{save.disabled=false}
  };
  document.body.appendChild(dlg);if(typeof dlg.showModal==='function')dlg.showModal();else dlg.setAttribute('open','');
  setTimeout(()=>(boxes.find(b=>!b.value)||boxes[0]).focus(),30);
}
// True when the window can close. After "changed by someone else" the newer invoice is loaded and the window stays open with
// what was typed: saving again puts it on that newer invoice.
async function proformaSaveArabic(id,entries){
  const pi=proformaInvoices.find(p=>p.id===id);if(!pi)return true;
  const map=proformaArabicMap(pi);entries.forEach(([key,value])=>{const ar=String(value||'').trim();if(ar)map.set(key,ar);else map.delete(key)});
  const list=m=>[...m].map(([en,ar])=>({en,ar})),next=list(map);
  if(JSON.stringify(next)!==JSON.stringify(list(proformaArabicMap(pi)))){ // the server returns the two fields in another order
    if(next.length)pi.arabicItems=next;else delete pi.arabicItems;
    pi.updatedAt=new Date().toISOString();
    const result=await saveProformaStore(),redraw=()=>{if(activeProformaId===id&&document.getElementById('proforma-preview').classList.contains('print-active'))previewProforma(id)};
    if(result.conflicts.some(item=>item.id===id)){if(proformaInvoices.some(p=>p.id===id)){redraw();return false}closeProformaPreview();return true}
    redraw();
    const failed=result.errors.find(item=>item.id===id);
    if(failed&&!result.nowhere)sfTellUnsent(['Arabic texts of '+pi.number,'النصوص العربية للفاتورة '+pi.number],failed.error);
  }
  return true;
}
function previewProforma(id){
  const pi=proformaInvoices.find(p=>p.id===id);if(!pi)return;activeProformaId=id;
  const lang=sfInvoicePrintLang(),ar=lang==='ar',L=proformaDocText(lang);
  // On the Arabic sheet every typed value keeps its own reading direction (a reference, a telephone, an English name).
  const row=ar?(label,value)=>value?`<div class="pi-info-row"><div class="key">${label}</div><div class="value"><bdi>${escHtml(String(value))}</bdi></div></div>`:'':infoRow;
  const typed=v=>ar?`<bdi>${escHtml(v)}</bdi>`:escHtml(v),own=ar?' dir="auto"':'',amount=n=>ar?`<bdi dir="ltr">${fmtMoney(n)}</bdi> ريال`:fmtPiSAR(n);
  const wholeRef=h=>h.replace(/ رقم ([^\s<]+)(?=<\/bdi>)/,' رقم <span style="white-space:nowrap">$1</span>'); // the quotation number is not split over two lines
  const unit=u=>ar?typed(proformaUnitAr(u)):escHtml(u||'EA'),arabic=proformaArabicMap(pi),itemText=v=>multilineHtml(ar&&arabic.get(proformaTextKey(v))||v),remark=v=>ar&&v==='Equipment Rental'?'تأجير أجهزة':itemText(v);
  const c=proformaCompanySettings,logo=document.querySelector('.logo-wrap img')?.src||'';
  const resolved=resolvedProformaCalculation(pi);
  const displayItems=proformaDisplayItems(pi,resolved);
  const hasSpec=displayItems.some(x=>x.specification),hasRemark=displayItems.some(x=>x.remark);
  // A column only appears if at least one line item still shows it; individual cells are blanked
  // for items whose own toggle was off in the source quotation (e.g. a hidden Qty or Cost column).
  const hasQtyCol=displayItems.some(x=>x.showQty!==false);
  const hasPriceCol=displayItems.some(x=>x.showUnitPrice!==false);
  const hasTotalCol=displayItems.some(x=>x.showTotal!==false);
  const isProgress=pi.basis==='progress';
  const rows=displayItems.map((x,i)=>`<tr>
    <td class="center" style="width:5%">${escHtml(x.sn||String(i+1))}</td>
    <td${own}>${itemText(x.description)}</td>
    ${hasSpec?`<td${own}>${itemText(x.specification)}</td>`:''}
    ${hasRemark?`<td${own}>${remark(x.remark)}</td>`:''}
    ${hasQtyCol?`<td class="center" style="width:6%">${x.showQty!==false?fmtMoney(x.qty).replace('.00',''):''}</td><td class="center" style="width:7%">${x.showQty!==false?unit(x.unit):''}</td>`:''}
    ${hasPriceCol?`<td class="num" style="width:12%">${x.showUnitPrice!==false?fmtMoney(isProgress?(x.contractLineTotal||x.baseLineTotal||0):x.unitPrice):''}</td>`:''}
    ${isProgress?`<td class="center" style="width:7%">${fmtMoney(x.priorPct||0)}%</td><td class="center" style="width:7%">${fmtMoney(x.currentPct||0)}%</td><td class="center" style="width:7%">${fmtMoney(x.deltaPct||0)}%</td>`:''}
    ${hasTotalCol?`<td class="num" style="width:13%">${x.showTotal!==false?fmtMoney(x.total):''}</td>`:''}</tr>`).join('');
  // Column widths. The table has a fixed layout, which takes its widths from the first row (the header), so widths
  // set on the body cells were ignored and every column came out equal: Description and Specification were squeezed.
  const piW=isProgress?{sn:4.5,qty:5,unit:6.5,price:10.5,pct:7.5,total:10.5}:{sn:5,qty:6,unit:7,price:12,pct:0,total:13};
  const piColgroup='<colgroup>'+[piW.sn,null,hasSpec?null:undefined,hasRemark?null:undefined,hasQtyCol?piW.qty:undefined,hasQtyCol?piW.unit:undefined,hasPriceCol?piW.price:undefined,
    ...(isProgress?[piW.pct,piW.pct,piW.pct]:[]),hasTotalCol?piW.total:undefined].filter(w=>w!==undefined).map(w=>w===null?'<col>':`<col style="width:${w}%">`).join('')+'</colgroup>';
  const supplierRows=(ar?row(L.supplierName,c.nameAr)+row(L.nameOther,c.nameEn)+row(L.supplierAddress,c.addressAr):row(L.supplierName,c.nameEn)+row(L.nameOther,c.nameAr)+row(L.supplierAddress,c.addressEn)+row('العنوان',c.addressAr))+row(L.supplierVat,c.vat)+row(L.tel,c.telephone)+row(L.fax,c.fax);
  const clientRows=row(L.clientName,pi.clientName)+row(L.clientAddress,pi.clientAddress)+row(L.clientVat,pi.clientVat)+row(L.attention,pi.attention)+row(L.tel,pi.clientTel)+row(L.email,pi.clientEmail);
  const paymentText=ar?proformaPaymentTextAr(pi.paymentDescription):pi.paymentDescription,issued=ar?sfPoDateAr(pi.issueDate)||pi.issueDate:pi.issueDate,pct=fmtMoney(pi.percentage);
  const words=ar?sfPoAmountWordsAr(resolved.grandTotal,'SAR')+' فقط لا غير':amountInWords(resolved.grandTotal),sum=(label,n)=>`<div class="pi-summary-row"><span>${label}</span><span>${amount(n)}</span></div>`;
  const t=resolved;
  const doc=document.getElementById('pi-preview-doc');doc.dir=ar?'rtl':'ltr';doc.lang=lang;
  document.querySelectorAll('[data-pi-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.piLang===lang)));
  proformaRenderArabicBar(pi,displayItems,arabic,ar);
  doc.innerHTML=`
    <div class="pi-doc-header"><div class="pi-doc-logo"><img src="${logo}"></div><div class="pi-doc-title"><div class="ar">فاتورة مبدئية</div>${ar?'<div class="warning">هذه فاتورة مبدئية وليست فاتورة ضريبية.</div>':'<div class="en">PROFORMA INVOICE</div><div class="warning">This document is a Proforma Invoice and not a Tax Invoice.<br><span dir="rtl">هذه فاتورة مبدئية وليست فاتورة ضريبية.</span></div>'}</div></div>
    <div class="pi-doc-body">
      <div class="pi-party-grid"><div class="pi-party-box"><div class="pi-party-hdr">${L.supplier}</div><div class="pi-party-content">${supplierRows}</div></div><div class="pi-party-box"><div class="pi-party-hdr">${L.client}</div><div class="pi-party-content">${clientRows||'<div style="font-size:10px;color:#9ca3af">'+L.noClient+'</div>'}</div></div></div>
      <div class="pi-ref-grid">
        ${row(L.issueDate,issued)}${row(L.number,pi.number)}${row(L.project,pi.projectName)}${row(L.subject,pi.subject)}${row(L.quoteRef,pi.quotationRef||pi.sourceQuotation)}${row(L.poRef,pi.poRef)}${row(L.basis,ar?proformaBasisLabelAr(pi):proformaBasisLabel(pi))}${ar?wholeRef(row(L.payment,paymentText)):row(L.payment,paymentText)}
      </div>
      <div class="pi-table-wrap"><table class="pi-table">${piColgroup}<thead><tr>${[L.sn,L.description,hasSpec&&L.specification,hasRemark&&L.remark,hasQtyCol&&L.qty,hasQtyCol&&L.unit,hasPriceCol&&(isProgress?L.contractLine:L.unitPrice),...(isProgress?[L.prior,L.current,L.thisInvoice]:[]),hasTotalCol&&L.total].filter(Boolean).map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      <div class="pi-summary-wrap">
        <div><div class="pi-payment-note">${ar?(paymentText?`<strong>${wholeRef(typed(paymentText))}</strong><br>`:'')+'نأمل منكم التكرم بصرف قيمة الفاتورة المبدئية الموضحة أعلاه، ولكم جزيل الشكر.':`<strong>${escHtml(pi.paymentDescription||'Kindly arrange payment of the above Proforma Invoice amount.')}</strong><br>Kindly arrange payment of the above Proforma Invoice amount.<div class="ar">نأمل منكم التكرم بصرف قيمة الفاتورة المبدئية الموضحة أعلاه، ولكم جزيل الشكر.</div>`}</div><div class="pi-words"><strong>${L.words}</strong> ${escHtml(words)}</div></div>
        <div>
          ${pi.basis==='percentage'?`
          <div class="pi-summary">
            <div class="pi-summary-title">${L.fullTitle}</div>
            ${sum(L.beforeDiscount,t.fullTotalBeforeDiscount)}
            ${sum(L.discount,t.fullDiscount)}
            ${sum(L.afterDiscount,t.fullTotalAfterDiscount)}
            ${sum(L.vat(fmtMoney(t.vatPct)),t.fullVatAmount)}
            ${sum(L.fullWithVat,t.fullGrandTotal)}
          </div>
          <div class="pi-summary-request">
            <div class="pi-summary-title">${L.requested(pct)}</div>
            ${sum(L.partBeforeVat(pct),t.totalAfterDiscount)}
            ${sum(L.partVat(pct),t.vatAmount)}
            ${sum(L.due,t.grandTotal)}
          </div>
          <div class="pi-full-value-note">${L.fullNote}</div>`:`
          <div class="pi-summary">
            ${sum(L.withoutVat,t.totalBeforeDiscount)}
            ${sum(L.discount,t.discount)}
            ${sum(L.afterDiscount,t.totalAfterDiscount)}
            ${sum(L.vat(fmtMoney(t.vatPct)),t.vatAmount)}
            ${sum(L.withVat,t.grandTotal)}
          </div>`}
        </div>
      </div>
      ${pi.notes?`<div class="pi-notes"><strong>${L.notes}</strong><br>${ar?`<bdi>${multilineHtml(pi.notes)}</bdi>`:multilineHtml(pi.notes)}</div>`:''}
      <div class="pi-signatures">
        <div class="pi-sig-box"><div class="label">${L.prepared}</div><div style="margin-top:24px">${typed(pi.preparedBy||(ar?c.nameAr:'Sky Field Company Limited'))}</div><div style="margin-top:14px">${L.date} ${typed(issued||'')}</div></div>
        <div class="pi-sig-box"><div class="label">${L.signature}</div>${proformaSignature?`<img src="${proformaSignature}">`:`<div class="pi-sig-placeholder">${L.signatureBox}</div>`}</div>
        <div class="pi-sig-box"><div class="label">${L.stamp}</div>${proformaStamp?`<img src="${proformaStamp}">`:`<div class="pi-sig-placeholder">${L.stampBox}</div>`}</div>
      </div>
    </div>
    <div class="pi-doc-footer"><strong>${escHtml(c.nameEn)} · ${escHtml(c.nameAr)}</strong><br>${ar?'هاتف':'Tel'}: ${ar?`<bdi dir="ltr">${escHtml(c.telephone)}</bdi>`:escHtml(c.telephone)} &nbsp; | &nbsp; ${ar?'فاكس':'Fax'}: ${ar?`<bdi dir="ltr">${escHtml(c.fax)}</bdi>`:escHtml(c.fax)} &nbsp; | &nbsp; ${L.vatNo} ${escHtml(c.vat)}</div>`;
  const old=document.getElementById('export-preview');old.classList.remove('print-active');old.style.display='none';
  const el=document.getElementById('proforma-preview');el.classList.add('print-active');el.style.display='block';sfApplyPreviewTitle('proforma');renderProformas();
}
function closeProformaPreview(){const el=document.getElementById('proforma-preview');el.style.display='none';el.classList.remove('print-active');sfRestoreAppTitle();}
function sfPaymentNetRatio(p,pay){
  const pi=pay?.sourceProformaId&&typeof proformaInvoices!=='undefined'?proformaInvoices.find(x=>x.id===pay.sourceProformaId):null;
  if(pi){try{const t=resolvedProformaCalculation(pi)||{},g=parseFloat(t.grandTotal),n=parseFloat(t.totalAfterDiscount);if(g>0&&n>=0&&n<=g+0.005)return n/g}catch(_){}}
  return 1/(1+sfProjectVatPct(p)/100);
}

async function openProformaFromProject(projectId){
  const p=projects.find(x=>x.id===projectId);if(!p)return;
  const quoteIds=(p.quotes||[]).filter(q=>q.type==='quotation').map(q=>q.id);
  const candidates=quoteIds.map(id=>savedQuotes.find(q=>q.id===id)).filter(q=>q&&q.type==='quotation');
  if(!candidates.length){alert('This project has no linked original quotation. Link the quotation to the project first.');return;}
  let src=candidates[0];
  if(candidates.length>1){
    const i=await sfAskChoice({title:'Select the quotation / station to invoice',items:candidates.map(q=>({label:q.number||'',sub:q.station||q.subject||q.project||''}))});
    if(i===null)return;src=candidates[i];
  }
  openProformaFromQuotation(src.id);
}
function sfInvoicePayment(p){
  const rec=p.projectId?getInvoicePaymentRecord(p.projectId,p.id):null,total=resolvedProformaCalculation(p).grandTotal||0;
  if(!rec?.payment)return{status:'pending',total,received:0,remaining:total};
  return{status:rec.payment.status||'pending',total,received:paymentReceivedAmount(rec.payment),remaining:paymentRemainingAmount(rec.payment)};
}
function projectInvoiceRecords(p){return proformaInvoices.filter(x=>x.projectId===p.id)}
function projectInvoiceTotal(p){return (p.payments||[]).reduce((a,x)=>a+sfNum(x.amount),0)}

async function pmTogglePaymentStatus(index){
  const pay=sfNormalizePaymentRecord(pmTempPays[index]);if(!pay)return;
  if(pay.status==='paid'){
    if(!(await sfConfirm({title:sfUiLanguage==='ar'?`إرجاع ${pay.label||'الدفعة'} إلى غير مدفوعة؟`:`Mark ${pay.label||'this payment'} as not paid?`,
      message:sfUiLanguage==='ar'?`سيتم مسح الإيصالات المسجلة بقيمة ${fmtPiSAR(paymentReceivedAmount(pay))} عند حفظ المشروع.`:`The recorded receipt(s) of ${fmtPiSAR(paymentReceivedAmount(pay))} are cleared when you save the project.`,
      ok:sfLang('Mark as not paid','إرجاع إلى غير مدفوعة'),danger:true})))return;Object.assign(pay,{receipts:[],status:'pending',receivedDate:'',paymentReference:'',paymentMethod:''});
  }else{
    const entry=await sfAskPayment({remaining:paymentRemainingAmount(pay),title:'Record payment received'});if(!entry)return;
    pay.receipts=Array.isArray(pay.receipts)?pay.receipts:[];pay.receipts.push({id:'rcpt_'+Date.now()+'_'+Math.floor(Math.random()*10000),amount:roundMoney(entry.amount),date:entry.date,reference:entry.reference,method:entry.method,createdAt:new Date().toISOString()});
  }
  pmTempPays[index]=sfNormalizePaymentRecord(pay);renderPmLists();
}
