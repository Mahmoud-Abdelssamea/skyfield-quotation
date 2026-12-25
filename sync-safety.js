// SKY FIELD — sync safety: an edit that has not reached the server is never replaced by the server copy.
//
// Two kinds of data are synced:
//  • shared keys (equipment, engineers, payroll sheets, settings…): each change is uploaded with
//    sf_workspace_save_key. A failed upload used to be forgotten, and the next download replaced it.
//  • records (quotations, projects, invoices): uploaded one by one; a failed upload was kept in memory
//    only, so a download or a new sign-in replaced it.
// Both are now written to a list kept in this browser ('skyfield:unsaved', outside the synced 'sf…'
// keys) until the server confirms them. While anything is on that list, a download keeps the local
// version of those items, and a full refresh waits until they are saved. Uploads are retried when
// the connection returns and every 30 seconds. Errors the server will always refuse (permissions,
// invalid data) are not retried: the change cannot be saved, so it is dropped with a message.

const SF_UNSAVED_STORE='skyfield:unsaved';
// changed: the record differs from the last copy the server confirmed
const SF_RECORD_KINDS={quotes:{cache:'sfSavedQuotations',list:()=>savedQuotes,set:v=>{savedQuotes=v},changed:r=>sfQuoteSyncSnapshots.get(r.id)!==sfQuoteSyncPayloadKey(r)},
 projects:{cache:'sfProjects',list:()=>projects,set:v=>{projects=v},changed:r=>sfProjectSyncSnapshots.get(r.id)!==sfRecordSyncPayloadKey(r)},
 invoices:{cache:'sfProformaInvoices',list:()=>proformaInvoices,set:v=>{proformaInvoices=v},changed:r=>sfInvoiceSyncSnapshots.get(r.id)!==sfRecordSyncPayloadKey(r)}};
let sfRetryTimer=null;
let sfUnsavedMemory=null; // the unsaved list when this browser has no room for it

// ── The copy of quotations, projects and invoices kept in this browser ─────────────────────────────────
// A browser gives the site about 5.2 million characters. The three lists reached 86% of that on 25 Dec 2026,
// and 3 of their 4.3 million characters were the same condition texts repeated in every quotation and invoice.
//  • sfCachePack writes each long text once and a short mark wherever it is used; sfCacheUnpack puts every text
//    back, so the records in memory and on the server are exactly as before. A list without repeats stays plain
//    JSON, and lists saved by an older version of the page are read as they are.
//  • The copy only makes opening faster: the server holds every saved record. So a full browser never stops a
//    save or a sign-in. The copy is cut down to what has not reached the server yet, and it is filled again later.
const SF_CACHE_MARK='\uE000',SF_CACHE_MIN_TEXT=40;
function sfCachePack(list){
 const texts=[],index=new Map();let uses=0;
 const records=JSON.stringify(list||[],(key,value)=>{
  if(typeof value!=='string')return value;
  if(value.length>=SF_CACHE_MIN_TEXT){
   uses++;let i=index.get(value);if(i===undefined){i=texts.length;index.set(value,i);texts.push(value)}
   return SF_CACHE_MARK+i.toString(36);
  }
  return value.startsWith(SF_CACHE_MARK)?SF_CACHE_MARK+'='+value:value; // a real text that starts with the mark
 });
 if(uses===texts.length)return JSON.stringify(list||[]);
 return '{"packed":1,"texts":'+JSON.stringify(texts)+',"records":'+records+'}';
}
function sfCacheUnpack(raw){
 const value=JSON.parse(raw||'[]');if(Array.isArray(value))return value;
 if(!value||value.packed!==1||!Array.isArray(value.texts)||!Array.isArray(value.records))throw new Error('Unknown local list format');
 const back=v=>{
  if(typeof v==='string'){
   if(!v.startsWith(SF_CACHE_MARK))return v;if(v[1]==='=')return v.slice(2);
   const text=value.texts[parseInt(v.slice(1),36)];if(text===undefined)throw new Error('Damaged local list');return text;
  }
  if(Array.isArray(v)){for(let i=0;i<v.length;i++)v[i]=back(v[i])}
  else if(v&&typeof v==='object'){for(const k of Object.keys(v))v[k]=back(v[k])}
  return v;
 };
 return back(value.records);
}
// A copy that cannot be read counts as empty: the list comes from the server right after sign-in.
function sfCacheRead(key){
 try{return sfCacheUnpack(localStorage.getItem(key))}
 catch(error){console.warn('The local copy of '+key+' could not be read; it will be downloaded again.',error);return []}
}
function sfIsQuotaError(error){
 return !!error&&(error.name==='QuotaExceededError'||error.name==='NS_ERROR_DOM_QUOTA_REACHED'||(typeof error.code==='number'&&(error.code===22||error.code===1014)));
}
// Records that must stay in this browser: on the unsaved list, or never confirmed by the server.
function sfCacheUnsavedOnly(kind,list){
 const ids=sfDirtyIds(kind);
 return (Array.isArray(list)?list:[]).filter(r=>r&&(ids.has(String(r.id))||r._syncRevision===undefined||r._syncRevision===null));
}
// Saves one list. Returns false when even the unsaved records did not fit; it never throws, because the upload
// that follows is what really saves the record.
function sfCacheWrite(key,list){
 const kind=Object.keys(SF_RECORD_KINDS).find(k=>SF_RECORD_KINDS[k].cache===key),wasPaused=typeof sfSyncPaused!=='undefined'&&sfSyncPaused;
 if(typeof sfSyncPaused!=='undefined')sfSyncPaused=true;
 try{
  try{localStorage.setItem(key,sfCachePack(list));return true}catch(error){if(!sfIsQuotaError(error))throw error}
  const changed=(Array.isArray(list)?list:[]).filter(r=>{try{return SF_RECORD_KINDS[kind].changed(r)}catch(_){return false}});
  for(const part of [changed,sfCacheUnsavedOnly(kind,list)]){
   try{localStorage.setItem(key,sfCachePack(part));console.warn('Browser storage is full: only unsaved records of '+key+' are kept here.');return true}
   catch(error){if(!sfIsQuotaError(error))throw error}
  }
  return false;
 }catch(error){console.warn('The local copy of '+key+' was not saved',error);return false}
 finally{if(typeof sfSyncPaused!=='undefined')sfSyncPaused=wasPaused}
}
// Makes room for another value: cuts one of the three lists down to its unsaved records, so call it again while there
// is still no room. set/remove are the browser's own functions. Returns false when there is nothing left to cut.
function sfCacheMakeRoom(set,remove,exceptKey){
 for(const kind of ['invoices','quotes','projects']){
  const key=SF_RECORD_KINDS[kind].cache;if(key===exceptKey)continue;
  const raw=localStorage.getItem(key);if(!raw||raw.length<500)continue;
  let keep;try{keep=sfCacheUnsavedOnly(kind,sfCacheUnpack(raw))}catch(_){keep=[]}
  const next=keep.length?sfCachePack(keep):'';if(next.length>=raw.length)continue;
  remove(key);if(next)set(key,next);return true;
 }
 return false;
}
// Told once per save when neither this browser nor the server has the change.
function sfWarnIfNowhereSaved(kind,stored){
 if(stored||!sfDirtyIds(kind).size)return false;
 alert(sfLang('This change is not saved yet: the server did not answer and this browser is full. Keep this page open; it will try again.',
  'لم يُحفظ هذا التعديل بعد: لم يستجب الخادم، ومساحة هذا المتصفح ممتلئة. اترك هذه الصفحة مفتوحة وستُعاد المحاولة.'));
 sfScheduleSyncRetry();return true;
}

function sfUnsavedRead(){
 try{const v=sfUnsavedMemory?JSON.parse(JSON.stringify(sfUnsavedMemory)):JSON.parse(localStorage.getItem(SF_UNSAVED_STORE)||'null');if(v&&typeof v==='object')return{uid:v.uid||'',keys:Array.isArray(v.keys)?v.keys:[],quotes:v.quotes||[],projects:v.projects||[],invoices:v.invoices||[]}}catch(_){}
 return{uid:'',keys:[],quotes:[],projects:[],invoices:[]};
}
function sfUnsavedWrite(state){
 const uid=(typeof sfCurrentUser!=='undefined'&&sfCurrentUser?.id)||state.uid||'';
 // written with the original setItem path is fine: the key does not start with 'sf', so it is never synced
 try{localStorage.setItem(SF_UNSAVED_STORE,JSON.stringify({...state,uid}));sfUnsavedMemory=null}
 catch(error){if(!sfIsQuotaError(error))throw error;sfUnsavedMemory={...state,uid};console.warn('The unsaved list is kept in memory: this browser is full.')}
}
function sfUnsavedUpdate(fn){const s=sfUnsavedRead();fn(s);s.keys=[...new Set(s.keys)];['quotes','projects','invoices'].forEach(k=>s[k]=[...new Set(s[k].map(String))]);sfUnsavedWrite(s)}
// A different account on this browser: its unsaved list does not apply.
function sfUnsavedAdopt(userId){const s=sfUnsavedRead();if(s.uid&&s.uid!==userId){sfUnsavedMemory=null;localStorage.removeItem(SF_UNSAVED_STORE)}}
function sfPendingMark(key){sfUnsavedUpdate(s=>s.keys.push(key))}
function sfPendingClear(key){sfUnsavedUpdate(s=>{s.keys=s.keys.filter(k=>k!==key)})}
function sfPendingKeys(){return sfUnsavedRead().keys}
function sfDirtyMark(kind,id,on){if(!SF_RECORD_KINDS[kind]||id==null)return;sfUnsavedUpdate(s=>{s[kind]=s[kind].filter(x=>x!==String(id));if(on)s[kind].push(String(id))})}
function sfDirtyIds(kind){return new Set(sfUnsavedRead()[kind]||[])}
function sfUnsavedCount(){const s=sfUnsavedRead();return s.keys.length+s.quotes.length+s.projects.length+s.invoices.length}

// Network trouble is retried; a refusal from the database (permission, invalid data, raised error) is not.
// Database codes have five characters: a full browser reports the bare number 22 and is not a refusal.
function sfIsPermanentSyncError(error){
 const code=String(error?.code||'');
 return /^(42|22|23|P0)[0-9A-Z]{3}$/i.test(code);
}
function sfShowUnsavedStatus(failed){
 const n=sfUnsavedCount();
 if(n>0)setCloudStatus('error',`${n} change${n>1?'s':''} not saved yet — retrying`);
 else if(failed===false)setCloudStatus('','Saved securely');
}
function sfScheduleSyncRetry(){
 if(sfRetryTimer)return;
 sfRetryTimer=setTimeout(async()=>{sfRetryTimer=null;if(!sfUnsavedCount())return;await sfRetryUnsaved();if(sfUnsavedCount())sfScheduleSyncRetry()},30000);
}
async function sfRetryUnsaved(){
 if(typeof sfDb==='undefined'||!sfDb||!sfCurrentUser)return;
 await sfFlushPendingCloudKeys();
 try{await sfSyncDirtyQuotes();await sfSyncDirtyProjects();await sfSyncDirtyInvoices();}catch(error){console.warn('Retry of unsaved records failed',error)}
 sfShowUnsavedStatus(sfUnsavedCount()>0);
}

// Shared keys: one upload at a time per key, always sending the latest local value.
const sfPushChains=new Map();
function sfPushQueued(key){
 const next=(sfPushChains.get(key)||Promise.resolve()).catch(()=>{}).then(()=>sfPushNow(key));
 const clean=()=>{if(sfPushChains.get(key)===next)sfPushChains.delete(key)};sfPushChains.set(key,next);next.then(clean,clean);
 return next;
}
// Shared lists are saved only over the server copy this device last saw (sf_workspace_save_key_if); if someone saved in
// between, the page merges with the newer copy and tries again (twice at most). Before that function exists, the plain save.
async function sfSaveSharedChecked(key,value){
 const expected=SF_SHARED_LISTS[key]?sfBaseRead(key):null;
 if(expected!==null){const {error}=await sfDb.rpc('sf_workspace_save_key_if',{p_key:key,p_value:value,p_expected:expected});if(!error||!/PGRST202|Could not find the function/.test(String(error.code)+' '+String(error.message)))return {error}}
 return sfDb.rpc('sf_workspace_save_key',{p_key:key,p_value:value});
}
async function sfPushNow(key,attempt=0){
 if(typeof sfDb==='undefined'||!sfDb||!sfCurrentUser){setCloudStatus('error','Sign in required');return false}
 try{if(SF_SHARED_LISTS[key]&&!(await sfMergeSharedBeforePush(key)))return true;}catch(error){setCloudStatus('error','Could not check latest cloud data; changes remain pending.');sfScheduleSyncRetry();return false;}
 const raw=localStorage.getItem(key);
 if(raw===null){sfPendingClear(key);return true}
 let value;try{value=JSON.parse(raw)}catch{value=raw}
 setCloudStatus('saving','Saving…');
 try{
  const {error}=await sfSaveSharedChecked(key,value);
  if(error&&/SHARED_LIST_CHANGED/.test(String(error.message))&&attempt<2)return sfPushNow(key,attempt+1);
  if(error)throw error;
  if(SF_SHARED_LISTS[key])sfBaseWrite(key,value);
  if(localStorage.getItem(key)===raw)sfPendingClear(key); // a newer edit stays on the list for its own upload
  sfShowUnsavedStatus(false);return true;
 }catch(error){
  console.error('Secure cloud push failed for',key,error);
  if(sfIsPermanentSyncError(error)){sfPendingClear(key);setCloudStatus('error','Not saved: '+(error?.message||'refused by the server'));return false}
  sfShowUnsavedStatus(true);sfScheduleSyncRetry();return false;
 }
}
async function sfFlushPendingCloudKeys(){
 for(const key of sfPendingKeys()){
  if(typeof sfShouldSyncKey==='function'&&!sfShouldSyncKey(key)){sfPendingClear(key);continue}
  await sfPushQueued(key);
 }
 return sfPendingKeys().length;
}

// Downloads: keep the local value of unsaved shared keys and the local version of unsaved records.
function sfUnsavedCaptureLocal(){
 const s=sfUnsavedRead(),keys={},records={};
 s.keys.forEach(k=>{const v=localStorage.getItem(k);if(v!==null)keys[k]=v});
 Object.entries(SF_RECORD_KINDS).forEach(([kind,cfg])=>{
  const ids=new Set(s[kind]);if(!ids.size)return;
  let list=sfCacheRead(cfg.cache);
  try{const mem=cfg.list();if(Array.isArray(mem)&&mem.length)list=mem}catch(_){}
  records[kind]=(Array.isArray(list)?list:[]).filter(r=>r&&ids.has(String(r.id))).map(r=>JSON.parse(JSON.stringify(r)));
 });
 return{keys,records};
}
function sfUnsavedRestoreLocal(captured){
 if(!captured)return;
 const wasPaused=sfSyncPaused;sfSyncPaused=true;
 try{
  Object.entries(captured.keys||{}).forEach(([k,v])=>localStorage.setItem(k,v));
  Object.entries(captured.records||{}).forEach(([kind,recs])=>{
   if(!recs.length)return;const cfg=SF_RECORD_KINDS[kind];
   const list=sfCacheRead(cfg.cache);
   recs.forEach(r=>{const i=list.findIndex(x=>x&&String(x.id)===String(r.id));if(i>=0)list[i]=r;else list.unshift(r)});
   sfCacheWrite(cfg.cache,list);
  });
 }finally{sfSyncPaused=wasPaused}
}
// After a record list is replaced by the server list: put the unsaved local versions back. Their sync
// snapshot stays the server's, so the next upload sends them (and a real conflict is still detected).
function sfKeepUnsavedRecords(kind,localBefore){
 const ids=sfDirtyIds(kind);if(!ids.size||!Array.isArray(localBefore))return 0;
 const cfg=SF_RECORD_KINDS[kind],list=cfg.list();let kept=0;
 localBefore.filter(r=>r&&ids.has(String(r.id))).forEach(r=>{const i=list.findIndex(x=>String(x.id)===String(r.id));if(i>=0)list[i]=r;else list.unshift(r);kept++});
 if(kept)sfCacheWrite(cfg.cache,list);
 return kept;
}
// Records saved or deleted on this page while a list download was in flight: for those the download is older,
// so the page's own version wins and a deletion is not undone. Their sync snapshot stays the previous one,
// so unsent changes are still uploaded and a real conflict is still detected.
const sfTouched={quotes:new Map(),projects:new Map(),invoices:new Map()};
function sfTouch(kind,id){if(sfTouched[kind]&&id!=null)sfTouched[kind].set(String(id),Date.now())}
function sfMergeTouched(kind,serverList,localList,since,snapshots,prevSnapshots){
 const ids=[...(sfTouched[kind]||new Map())].filter(([,at])=>at>=since).map(([id])=>id);
 if(!ids.length)return serverList;
 const out=serverList.slice(),local=Array.isArray(localList)?localList:[];
 for(const id of ids){
  const mine=local.find(r=>r&&String(r.id)===id),i=out.findIndex(r=>r&&String(r.id)===id);
  if(mine){if(i>=0)out[i]=mine;else out.unshift(mine)}else if(i>=0)out.splice(i,1);
  if(snapshots){if(prevSnapshots&&prevSnapshots.has(id))snapshots.set(id,prevSnapshots.get(id));else snapshots.delete(id)}
 }
 return out;
}
window.addEventListener('beforeunload',event=>{if(!window.sfSkipUnloadWarning&&sfUnsavedCount()>0){event.preventDefault();event.returnValue='';}});

// Serialize writes of the same record and send the latest local version at dispatch.
const sfRecordPushChains=new Map();
function sfQueueRecordSave(kind,record,send){
 if(!record?.id)return Promise.resolve({ok:false});
 sfTouch(kind,record.id);
 const key=kind+':'+record.id;
 const next=(sfRecordPushChains.get(key)||Promise.resolve()).catch(()=>{}).then(()=>{
  const latest=SF_RECORD_KINDS[kind].list().find(r=>String(r.id)===String(record.id));
  if(!latest)return {ok:false,status:'removed-locally'};
  return send(JSON.parse(JSON.stringify(latest)));
 });
 sfRecordPushChains.set(key,next);
 next.then(()=>{if(sfRecordPushChains.get(key)===next)sfRecordPushChains.delete(key)},()=>{if(sfRecordPushChains.get(key)===next)sfRecordPushChains.delete(key)});
 return next;
}
function sfAcceptRecordReply(kind,updated,sentKey,signature){
 const list=SF_RECORD_KINDS[kind].list(),i=list.findIndex(r=>String(r.id)===String(updated.id));
 if(i<0)return false; // do not recreate something deleted while the request was in flight
 const changed=signature(list[i])!==sentKey;
 if(changed)list[i]={...list[i],_syncRevision:updated._syncRevision,_syncUpdatedAt:updated._syncUpdatedAt,_syncDeletedAt:updated._syncDeletedAt};
 else list[i]=updated;
 return changed;
}

// ── Shared lists saved as one value (payroll sheets, engineers, signature, stamp) ─────────────────────
// The server stores each of these as a single value and keeps whatever arrives last. An open tab that
// was loaded earlier could therefore upload an old copy and undo work saved on another device (for
// example a payroll approval). Now, before uploading, the device reads the server copy; if it changed
// since this device last saw it, the two are merged record by record: a record changed on one side
// only keeps that change; a record changed on both sides keeps the server version and a message says
// which. The lists are also refreshed when the tab is shown again.
const SF_SHARED_LISTS={
 sfPayrollSheets:{kind:'records',apply:v=>{sfPayrollSheets=Array.isArray(v)?v:[]},label:'payroll sheet',name:r=>[r.month,r.status].filter(Boolean).join(' · ')||r.id},
 // Engineers shown in the app are rebuilt from the attendance accounts plus these saved details.
 sfEngineers:{kind:'records',apply:v=>{sfEngineers=Array.isArray(v)?v:[];if(typeof sfApplyAttendanceRoster==='function')sfApplyAttendanceRoster()},label:'engineer',name:r=>r.name||r.id},
 sfDeletedDefaultEngineerIds:{kind:'set',apply:v=>{sfDeletedDefaultEngineerIds=new Set(Array.isArray(v)?v:[])}},
 sfProformaSignature:{kind:'value',apply:v=>{try{proformaSignature=v}catch(_){}},label:'invoice signature'},
 sfProformaStamp:{kind:'value',apply:v=>{try{proformaStamp=v}catch(_){}},label:'invoice stamp'},
};
const SF_BASE_PREFIX='skyfield:base:'; // last server copy this device saw (local only, never synced)
function sfCanon(v){ // stable text for comparison: the database may reorder fields inside records
 if(Array.isArray(v))return '['+v.map(sfCanon).join(',')+']';
 if(v&&typeof v==='object')return '{'+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+':'+sfCanon(v[k])).join(',')+'}';
 return JSON.stringify(v===undefined?null:v);
}
const sfParseRaw=raw=>{if(raw===null||raw===undefined)return null;try{return JSON.parse(raw)}catch(_){return raw}};
function sfBaseRead(key){const v=localStorage.getItem(SF_BASE_PREFIX+key);return v===null?null:sfParseRaw(v)}
function sfBaseWrite(key,value){localStorage.setItem(SF_BASE_PREFIX+key,JSON.stringify(value===undefined?null:value))}
function sfSharedBaseFromRows(rows){(rows||[]).forEach(r=>{if(r&&SF_SHARED_LISTS[r.key])sfBaseWrite(r.key,typeof r.value==='string'?sfParseRaw(r.value):r.value)})}
async function sfFetchSharedValues(keys){
 const owner=typeof sfDataUserId==='function'?sfDataUserId():null;if(!owner||!keys.length)return {};
 const {data,error}=await sfDb.from('sf_user_store').select('key,value').eq('user_id',owner).in('key',keys);
 if(error)throw error;const out={};(data||[]).forEach(r=>{out[r.key]=typeof r.value==='string'?sfParseRaw(r.value):r.value});return out;
}
function sfMergeRecords(base,local,remote){
 const map=a=>new Map((Array.isArray(a)?a:[]).filter(x=>x&&x.id!=null).map(x=>[String(x.id),x]));
 const B=map(base),L=map(local),R=map(remote),same=(x,y)=>sfCanon(x)===sfCanon(y);
 const order=[...[...R.keys()].filter(id=>!L.has(id)&&!B.has(id)),...L.keys(),...[...R.keys()].filter(id=>!L.has(id)&&B.has(id))];
 const ids=[...new Set([...order,...B.keys()])],list=[],conflicts=[];
 for(const id of ids){
  const b=B.get(id),l=L.get(id),r=R.get(id),localChanged=!same(b,l),remoteChanged=!same(b,r);
  if(!localChanged){if(r)list.push(r);continue}           // only the server changed (or nothing)
  if(!remoteChanged){if(l)list.push(l);continue}          // only this device changed (an edit or a deletion)
  if(same(l,r)){if(l)list.push(l);continue}               // both made the same change
  if(r)list.push(r);conflicts.push(l||r);                 // both changed differently: the server copy stays
 }
 return{list,conflicts};
}
function sfApplySharedLocal(key,value){
 const cfg=SF_SHARED_LISTS[key],wasPaused=sfSyncPaused;sfSyncPaused=true;
 try{localStorage.setItem(key,typeof value==='string'&&cfg.kind==='value'?value:JSON.stringify(value))}finally{sfSyncPaused=wasPaused}
 cfg.apply(value);
}
function sfRerenderShared(){
 [['payrollRenderSaved'],['renderEngineers'],['updateSidebarCounts'],['renderCostPlan']].forEach(([fn])=>{try{if(typeof window[fn]==='function')window[fn]()}catch(e){console.warn('Refresh of',fn,'failed',e)}});
}
// Called before uploading a shared list. Returns false when nothing needs uploading.
async function sfMergeSharedBeforePush(key){
 const cfg=SF_SHARED_LISTS[key];let remoteAll;
 try{remoteAll=await sfFetchSharedValues([key])}catch(error){console.warn('Could not read the server copy of',key,error);throw error}
 if(!(key in remoteAll))return true;                      // nothing on the server yet
 const remote=remoteAll[key],base=sfBaseRead(key),local=sfParseRaw(localStorage.getItem(key));
 if(base===null||sfCanon(remote)===sfCanon(base))return true; // the server has not changed since this device saw it
 let merged=remote,conflicts=[];
 if(cfg.kind==='records')({list:merged,conflicts}=sfMergeRecords(base,local,remote));
 else if(cfg.kind==='set')merged=[...new Set([...(Array.isArray(remote)?remote:[]),...(Array.isArray(local)?local:[])])];
 else if(sfCanon(local)!==sfCanon(base)&&sfCanon(local)!==sfCanon(remote))conflicts=[local];
 sfApplySharedLocal(key,merged);sfBaseWrite(key,remote);sfRerenderShared();
 if(conflicts.length){
  const names=cfg.kind==='records'?conflicts.map(c=>cfg.name(c)).slice(0,5).join('، '):cfg.label;
  const msg=`Changed on another device at the same time; the saved version was kept: ${names}. Please review and edit again if needed.`;
  setCloudStatus('error',msg);try{alert(msg)}catch(_){}
 }
 if(sfCanon(merged)===sfCanon(remote)){sfPendingClear(key);sfShowUnsavedStatus(false);return false}
 return true;
}
let sfSharedRefreshTimer=null,sfSharedRefreshedAt=0;
async function sfRefreshSharedLists(){
 if(typeof sfDb==='undefined'||!sfDb||!sfCurrentUser)return;
 sfSharedRefreshedAt=Date.now();
 const keys=Object.keys(SF_SHARED_LISTS).filter(k=>typeof sfShouldSyncKey!=='function'||sfShouldSyncKey(k));
 let remote;try{remote=await sfFetchSharedValues(keys)}catch(_){return}
 const pending=new Set(sfPendingKeys());let changed=false;
 for(const key of keys){
  if(!(key in remote))continue;
  if(pending.has(key)){sfPushQueued(key);continue}      // unsaved here: merge and upload instead
  const local=sfParseRaw(localStorage.getItem(key)),server=remote[key];
  if(sfCanon(local)!==sfCanon(server)){sfApplySharedLocal(key,server);changed=true}
  sfBaseWrite(key,server);
 }
 if(changed)sfRerenderShared();
}
function sfScheduleSharedRefresh(){clearTimeout(sfSharedRefreshTimer);sfSharedRefreshTimer=setTimeout(sfRefreshSharedLists,600)}
// Coming back to the page checks at most once a minute: focus also fires every time you click from the
// embedded attendance or equipment section back to the page (one account made 732 checks in a day).
function sfSharedRefreshOnReturn(){if(Date.now()-sfSharedRefreshedAt>=60000)sfScheduleSharedRefresh()}
// Listeners only where a page exists (the file is also loaded by Node tests without a document).
if(typeof document!=='undefined'&&typeof window!=='undefined'){
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sfSharedRefreshOnReturn()});
 window.addEventListener('focus',sfSharedRefreshOnReturn);
 setInterval(()=>{if(document.visibilityState==='visible')sfRefreshSharedLists()},120000);
}
