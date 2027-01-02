'use strict';
// Sidebar behaviour (the menu itself is in index.html, in the administrator's order).
// 1. Order: daily work on top (Dashboard, Approvals, Leave requests), then the groups. An employee's own pages come
//    first instead, in the order they are used: attendance, expenses, timesheet, leave, payslip.
// 2. Groups, for the system administrator, whose menu is long: each heading opens and closes its group; only ONE
//    group is open at a time (opening one, or going to a page of another group, closes the rest); the open group is
//    remembered on this device. The pages above the groups are never folded, and a closed group shows how many
//    things wait inside it. Every other account keeps the plain list.
// 3. Account row at the bottom: opens My account, the language and Log out.
// 4. Phone drawer: Escape closes it (the ✕ button is in index.html).
const SF_NAV_FOLD_FROM=11; // and only when that many menu items are visible
const SF_NAV_OWN=['attendance','expenses','timesheets','leave','payslip']; // an employee's pages, in their order
let sfNavOpen=(()=>{try{const v=JSON.parse(localStorage.getItem('sfNavOpenGroups')||'[]');return Array.isArray(v)?v.slice(-1):[]}catch{return []}})();
let sfNavActiveGroup='',sfNavSeenRoute='',sfNavShiftAt=0;
const sfNavVisible=b=>b.style.display!=='none'&&!b.hidden;
function sfNavGroups(){
  const groups=[];
  for(const label of document.querySelectorAll('.side-nav .side-nav-label[data-group]')){
    const buttons=[];let el=label.nextElementSibling;
    while(el&&!el.classList.contains('side-nav-label')){if(el.classList.contains('side-nav-btn'))buttons.push(el);el=el.nextElementSibling}
    groups.push({key:label.dataset.group,label,buttons});
  }
  return groups;
}
function sfNavSave(){try{localStorage.setItem('sfNavOpenGroups',JSON.stringify(sfNavOpen))}catch{}}
function sfNavStyles(){
  if(document.getElementById('sf-nav-groups-style'))return;
  const s=document.createElement('style');s.id='sf-nav-groups-style';
  s.textContent=`.side-nav-btn[data-folded]{display:none!important}
.side-nav-folding .side-nav-label{cursor:pointer;display:flex;align-items:center;gap:8px;margin-top:2px;padding:10px 10px 8px;border-radius:8px;font-size:11px;color:rgba(255,255,255,.62);user-select:none;transition:background .15s,color .15s}
.side-nav-folding .side-nav-label:hover,.side-nav-folding .side-nav-label:focus-visible{background:rgba(255,255,255,.06);color:#fff;outline:none}
.side-nav-folding .side-nav-label::after{content:'▾';margin-inline-start:auto;font-size:12px;line-height:1;transition:transform .2s;opacity:.8}
.side-nav-folding .side-nav-label[aria-expanded="false"]::after{transform:rotate(-90deg)}
html[dir="rtl"] .side-nav-folding .side-nav-label[aria-expanded="false"]::after{transform:rotate(90deg)}
.side-nav-folding .side-nav-label.has-active{color:#fdba74}
.side-nav-folding .side-nav-label[data-attn]::before{content:attr(data-attn);order:1;margin-inline-start:auto;background:var(--orange);color:#fff;border-radius:12px;padding:2px 7px;font-size:11px;font-weight:700;letter-spacing:0;line-height:1.3}
.side-nav-folding .side-nav-label[data-attn]::after{order:2;margin-inline-start:0}`;
  document.head.appendChild(s);
}
// The order of the pages for this account. Nothing moves when the order is already right.
function sfNavArrange(){
  const nav=document.querySelector('.side-nav'),top=nav?.querySelector('.side-nav-top'),mine=nav?.querySelector('.side-nav-label[data-group="mine"]');
  if(!top||!mine)return;
  const own=typeof sfUnifiedProfile!=='undefined'&&sfUnifiedProfile?.role==='engineer';
  const btn=m=>nav.querySelector('.side-nav-btn[data-module="'+m+'"]');
  const line=(after,list)=>{for(const m of list){const el=btn(m);if(!el||!after)continue;if(after.nextElementSibling!==el)after.after(el);after=el}};
  line(btn('dashboard'),own?SF_NAV_OWN:['timesheets','leave']);
  if(!own)line(mine,['attendance','expenses','payslip']);
}
function sfNavApply(){
  const nav=document.querySelector('.side-nav');if(!nav)return;
  sfNavStyles();
  const groups=sfNavGroups(),count=[...nav.querySelectorAll('.side-nav-btn')].filter(sfNavVisible).length,fold=typeof sfUnifiedAccess!=='undefined'&&sfUnifiedAccess?.users_admin===true&&count>=SF_NAV_FOLD_FROM;
  nav.classList.toggle('side-nav-folding',fold);
  // Arriving on a page of another group opens that group (it can still be closed by hand).
  // (Only the page really open: before sign-in finishes, the Dashboard item is marked by default.)
  const route=typeof sfUnifiedRoute==='string'&&sfUnifiedRoute?sfUnifiedRoute:document.body?.dataset?.module||'';
  const active=groups.find(g=>g.buttons.some(b=>b.classList.contains('active')&&sfNavVisible(b)&&b.dataset.module===route));
  if(active&&active.key!==sfNavActiveGroup){sfNavActiveGroup=active.key;if(sfNavOpen.join()!==active.key){sfNavOpen=[active.key];sfNavSave()}}
  else if(!active)sfNavActiveGroup=''; // a page above the groups: coming back to a group opens it again
  // A page moved above the groups (an employee's own pages, after an administrator used this browser) is never folded.
  for(const b of nav.querySelectorAll('.side-nav-top .side-nav-btn[data-folded]'))b.removeAttribute('data-folded');
  for(const g of groups){
    const open=!fold||sfNavOpen.includes(g.key);
    if(fold){g.label.setAttribute('role','button');g.label.tabIndex=0;g.label.setAttribute('aria-expanded',String(open))}
    else{g.label.removeAttribute('role');g.label.removeAttribute('tabindex');g.label.removeAttribute('aria-expanded')}
    g.label.classList.toggle('has-active',fold&&!open&&g===active);
    // A closed group still says how much waits inside it.
    const waiting=fold&&!open?g.buttons.filter(sfNavVisible).reduce((n,b)=>n+[...b.querySelectorAll('.side-nav-alert')].reduce((s,c)=>s+(c.hidden?0:parseInt(c.textContent,10)||0),0),0):0;
    if(waiting){if(g.label.dataset.attn!==String(waiting))g.label.dataset.attn=waiting}else if('attn' in g.label.dataset)delete g.label.dataset.attn;
    for(const b of g.buttons)b.toggleAttribute('data-folded',fold&&!open);
  }
  // The open page stays in view: a long group could leave it below the edge of the menu.
  if(route&&route!==sfNavSeenRoute){
    sfNavSeenRoute=route;
    const b=[...nav.querySelectorAll('.side-nav-btn.active')].find(x=>sfNavVisible(x)&&!x.hasAttribute('data-folded'));
    if(b){const r=b.getBoundingClientRect(),n=nav.getBoundingClientRect();if(r.top<n.top)nav.scrollTop-=n.top-r.top+8;else if(r.bottom>n.bottom)nav.scrollTop+=r.bottom-n.bottom+8}
  }
}
function sfNavToggle(label){
  const nav=label.closest('.side-nav'),key=label.dataset.group,was=label.getBoundingClientRect().top;
  sfNavOpen=sfNavOpen.includes(key)?[]:[key];sfNavSave();sfNavApply();
  // The heading that was pressed stays under the pointer. Closing the group above it lifts the list; when the menu
  // cannot scroll to make up for it, a second quick press is ignored so that it does not open a page by accident.
  const moved=label.getBoundingClientRect().top-was;
  if(moved&&nav){nav.scrollTop+=moved;if(Math.abs(label.getBoundingClientRect().top-was)>4)sfNavShiftAt=performance.now()}
}
// Runs whenever the menu is redrawn for the account or the page changes (after the group headings are updated).
const sfNavBaseRefresh=sfUnifiedRefreshNavGroups;
sfUnifiedRefreshNavGroups=function(){sfNavArrange();sfNavBaseRefresh();sfNavApply()};
document.addEventListener('click',e=>{if(e.detail&&performance.now()-sfNavShiftAt<400&&e.target.closest?.('.side-nav .side-nav-btn')){e.stopPropagation();e.preventDefault()}},true);
document.addEventListener('click',e=>{const label=e.target.closest?.('.side-nav-folding .side-nav-label[data-group]');if(label)sfNavToggle(label)});
document.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const label=e.target.closest?.('.side-nav-folding .side-nav-label[data-group]');if(label){e.preventDefault();sfNavToggle(label)}});
// A count that changes inside a closed group (something new waits, or was dealt with) updates its heading.
if(typeof MutationObserver==='function'){const nav=document.querySelector('.side-nav');
  if(nav)new MutationObserver(list=>{if(list.some(m=>(m.target.nodeType===1?m.target:m.target.parentElement)?.closest?.('.side-nav-count')))sfNavApply()}).observe(nav,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden']})}

// ── Account row: My account, the language and Log out open from it ──
function sfAccountMenu(open){
  const row=document.getElementById('side-account-toggle'),menu=document.getElementById('side-account-menu');if(!row||!menu)return;
  const show=open===undefined?menu.hidden:!!open;
  if(menu.hidden===!show)return;
  menu.hidden=!show;row.setAttribute('aria-expanded',String(show));
}
document.addEventListener('click',e=>{
  if(!e.target.closest)return;
  if(e.target.closest('#side-account-toggle'))return sfAccountMenu();
  // A press anywhere else closes it; the language list inside it stays open while a language is picked.
  if(!e.target.closest('#side-account-menu .sf-language-switcher'))sfAccountMenu(false);
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  const menu=document.getElementById('side-account-menu');
  if(menu&&!menu.hidden){sfAccountMenu(false);document.getElementById('side-account-toggle')?.focus();return}
  // The phone drawer, unless a window is open above it (the window takes Escape first).
  if(document.body.classList.contains('nav-open')&&!document.querySelector('dialog[open]')){closeSidebar();document.querySelector('.mobile-nav-toggle')?.focus()}
});
const sfNavBaseLock=sfLockApp;
sfLockApp=function(clear){sfAccountMenu(false);return sfNavBaseLock(clear)};
