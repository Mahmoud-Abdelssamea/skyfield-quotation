'use strict';
// Files made in the browser: a table as a PDF, files that ask for a number when they are opened, and saving to the device.
const sfSubtle=crypto.subtle;
function sfSaveFile(bytes,name){
 const url=URL.createObjectURL(new Blob([bytes],{type:name.endsWith('.pdf')?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');
 a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

// Files that ask for a password when they are opened. PDF: standard security, AES-128. Excel: Office "agile" encryption,
// AES-256 with SHA-512, in the container Excel itself uses. The browser's own crypto does the AES and SHA work.
const sfCat=(...a)=>{const o=new Uint8Array(a.reduce((s,b)=>s+b.length,0));let i=0;for(const b of a){o.set(b,i);i+=b.length}return o};
const sfRandom=n=>crypto.getRandomValues(new Uint8Array(n)),sfLe32=n=>new Uint8Array(new Uint32Array([n]).buffer);
const sfHexText=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
function sfMd5(data){
 const S=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21],K=Array.from({length:64},(_,i)=>Math.floor(Math.abs(Math.sin(i+1))*4294967296)>>>0),n=data.length,m=new Uint8Array(((n+8>>6)+1)*64);
 m.set(data);m[n]=128;new DataView(m.buffer).setUint32(m.length-8,n*8,true);const v=new DataView(m.buffer);let h=[0x67452301,0xefcdab89,0x98badcfe,0x10325476];
 for(let o=0;o<m.length;o+=64){let [a,b,c,d]=h;for(let i=0;i<64;i++){const r=i>>4,f=r===0?b&c|~b&d:r===1?d&b|~d&c:r===2?b^c^d:c^(b|~d),g=[i,5*i+1,3*i+5,7*i][r]%16,t=a+f+K[i]+v.getUint32(o+g*4,true)>>>0,s=S[r*4+i%4];a=d;d=c;c=b;b=b+(t<<s|t>>>32-s)>>>0}h=[h[0]+a>>>0,h[1]+b>>>0,h[2]+c>>>0,h[3]+d>>>0]}
 return new Uint8Array(new Uint32Array(h).buffer);
}
function sfRc4(key,data){const s=Array.from({length:256},(_,i)=>i);let j=0;for(let i=0;i<256;i++){j=j+s[i]+key[i%key.length]&255;[s[i],s[j]]=[s[j],s[i]]}let a=0,b=0;return data.map(x=>{a=a+1&255;b=b+s[a]&255;[s[a],s[b]]=[s[b],s[a]];return x^s[s[a]+s[b]&255]})}
async function sfAes(key,iv,data,pad){const k=await sfSubtle.importKey('raw',key,'AES-CBC',false,['encrypt']),out=new Uint8Array(await sfSubtle.encrypt({name:'AES-CBC',iv},k,data));return pad?out:out.slice(0,-16)}
const sfSha512=async(...a)=>new Uint8Array(await sfSubtle.digest('SHA-512',sfCat(...a)));

// The PDF's lock: the dictionary for the trailer, and a function that encrypts the stream of one object.
function sfPdfLock(password){
 const PAD=Uint8Array.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A'.match(/../g),h=>parseInt(h,16)),padded=p=>sfCat(p,PAD).slice(0,32),user=padded(new TextEncoder().encode(password)),id=sfRandom(16);
 const rounds=(key,data)=>{for(let i=0;i<20;i++)data=sfRc4(key.map(b=>b^i),data);return data},again=h=>{for(let i=0;i<50;i++)h=sfMd5(h);return h};
 const O=rounds(again(sfMd5(padded(sfRandom(32)))),user),key=again(sfMd5(sfCat(user,O,sfLe32(-4>>>0),id))),U=sfCat(rounds(key,sfMd5(sfCat(PAD,id))),new Uint8Array(16));
 return {id:sfHexText(id),dict:`<</Filter/Standard/V 4/R 4/Length 128/CF<</StdCF<</CFM/AESV2/AuthEvent/DocOpen/Length 16>>>>/StmF/StdCF/StrF/StdCF/O<${sfHexText(O)}>/U<${sfHexText(U)}>/P -4>>`,
  stream:async(n,data)=>{const iv=sfRandom(16);return sfCat(iv,await sfAes(sfMd5(sfCat(key,Uint8Array.of(n&255,n>>8&255,n>>16&255,0,0),new TextEncoder().encode('sAlT'))),iv,data,true))}};
}
async function sfLockWorkbook(bytes,password){
 const block=h=>Uint8Array.from(h.match(/../g),x=>parseInt(x,16)),b64=b=>btoa(String.fromCharCode(...b)),fill=b=>b.length%16?sfCat(b,new Uint8Array(16-b.length%16)):b;
 const SPIN=crypto.subtle?20000:2000,salt=sfRandom(16),dataSalt=sfRandom(16),secret=sfRandom(32),check=sfRandom(16),mac=sfRandom(64);
 const pw=new Uint8Array(password.length*2);[...password].forEach((c,i)=>{pw[i*2]=c.charCodeAt(0)&255;pw[i*2+1]=c.charCodeAt(0)>>8});
 let h=await sfSha512(salt,pw);for(let i=0;i<SPIN;i++)h=await sfSha512(sfLe32(i),h);
 const by=async(tag,data)=>sfAes((await sfSha512(h,block(tag))).slice(0,32),salt,fill(data)),ivOf=async tail=>(await sfSha512(dataSalt,tail)).slice(0,16);
 const parts=[new Uint8Array(new BigUint64Array([BigInt(bytes.length)]).buffer)];for(let i=0;i*4096<bytes.length;i++)parts.push(await sfAes(secret,await ivOf(sfLe32(i)),fill(bytes.slice(i*4096,(i+1)*4096))));
 const pack=sfCat(...parts),hk=await sfSubtle.importKey('raw',mac,{name:'HMAC',hash:'SHA-512'},false,['sign']),sum=new Uint8Array(await sfSubtle.sign('HMAC',hk,pack));
 const kind='blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512"';
 const xml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password"><keyData saltSize="16" ${kind} saltValue="${b64(dataSalt)}"/><dataIntegrity encryptedHmacKey="${b64(await sfAes(secret,await ivOf(block('5fb2ad010cb9e1f6')),mac))}" encryptedHmacValue="${b64(await sfAes(secret,await ivOf(block('a0677f02b22c8433')),sum))}"/><keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password"><p:encryptedKey spinCount="${SPIN}" saltSize="16" ${kind} saltValue="${b64(salt)}" encryptedVerifierHashInput="${b64(await by('fea7d2763b4b9e79',check))}" encryptedVerifierHashValue="${b64(await by('d7aa0f6d3061344e',await sfSha512(check)))}" encryptedKeyValue="${b64(await by('146e0be7abacd0d6',secret))}"/></keyEncryptor></keyEncryptors></encryption>`;
 const box=XLSX.CFB.utils.cfb_new();XLSX.CFB.utils.cfb_add(box,'/EncryptionInfo',sfCat(Uint8Array.of(4,0,4,0,64,0,0,0),new TextEncoder().encode(xml)));XLSX.CFB.utils.cfb_add(box,'/EncryptedPackage',pack);XLSX.CFB.utils.cfb_del(box,'/\u0001Sh33tJ5');
 return new Uint8Array(XLSX.CFB.write(box,{type:'array'}));
}

// A table as a real PDF file (A4 landscape), without a print window. The browser draws the Arabic on a canvas, and each
// page goes into the PDF as one picture. cols: [{t: heading, w: share of the width, start: true for names}];
// rows and foot: arrays of cells, a cell is text or {v: text, sub: small text, bg, fg, b: bold}.
// password: asked when the file is opened.
async function sfTablePdf({title,sub='',cols,rows,foot=null,key=[],sign=[],size=20,password='',labels=[],look={}}){
 const k={title:'#1f3864',head:'#1f3864',headText:'#fff',line:'#a8b3c2',text:'#172b49',...look};
 const W=2376,H=1680,M=64,font=k.font||"Tahoma,'Segoe UI',Tajawal,Arial,sans-serif",total=cols.reduce((s,c)=>s+c.w,0),xs=[];
 let at=W-M;for(const c of cols){const w=c.w/total*(W-2*M);at-=w;xs.push([at,w])}
 const pages=[];let cv,x,y;
 const face=(px,bold)=>{x.font=`${bold?'bold ':''}${px}px ${font}`};
 const wrap=(text,width)=>{const out=[];for(const part of String(text??'').split('\n')){let line='';for(const word of part.split(' ')){const next=line?line+' '+word:word;if(line&&x.measureText(next).width>width){out.push(line);line=word}else line=next}out.push(line)}return out};
 const page=()=>{cv=document.createElement('canvas');cv.width=W;cv.height=H;x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);x.direction='rtl';x.textBaseline='middle';pages.push(cv);y=M};
 const cellOf=c=>c&&typeof c==='object'?c:{v:c};
 function row(list,{head=false,bold=false,bg=''}={}){
  let at=0;const lh=Math.round(size*1.4),cells=list.map(raw=>{const c=cellOf(raw),n=c.span||1,left=xs[at+n-1][0],w=xs[at][0]+xs[at][1]-left,start=cols[at].start&&!head,b=head||bold||c.b||k.plain,px=c.px||size;at+=n;face(px,b);const lines=wrap(c.v,w-14).map(t=>({t,px,b,fg:c.fg||(head?k.headText:k.text)}));
   if(c.sub){face(size-4);lines.push(...wrap(c.sub,w-14).map(t=>({t,px:size-4,b:false,fg:'#51677d'})))}return {c,lines,left,w,start,lh:Math.round(px*1.4)}});
  const h=Math.max(...cells.map(c=>c.lines.length*c.lh))+18;
  if(y+h>H-M-(head?0:20)&&!head){page();row(cols.map(c=>c.t),{head:true})}
  for(const {c,lines,left,w,start,lh} of cells){x.fillStyle=c.bg||bg||(head?k.head:'#fff');x.fillRect(left,y,w,h);x.strokeStyle=k.line;x.lineWidth=k.plain&&(head||bold)?3:1.5;x.strokeRect(left,y,w,h);
   lines.forEach((l,j)=>{face(l.px,l.b);x.fillStyle=l.fg;x.textAlign=start?'right':'center';x.fillText(l.t,start?left+w-8:left+w/2,y+h/2+(j-(lines.length-1)/2)*lh+1)})}
  y+=h;
 }
 page();x.textAlign='center';face(k.bar?34:38,true);if(k.bar){x.fillStyle=k.bar;x.fillRect(M,y,W-2*M,56)}x.fillStyle=k.title;x.fillText(title,W/2,y+(k.bar?29:20));y+=k.bar?56:54;
 if(sub){face(24);x.fillStyle='#51677d';x.fillText(sub,W/2,y+12);y+=40}
 row(cols.map(c=>c.t),{head:true});rows.forEach((r,i)=>row(r,{bg:i%2&&!k.plain?'#f0f4f8':''}));if(foot)row(foot,{bold:true,bg:k.plain?'':'#fff2c5'});
 const need=(key.length?60:0)+(sign.length?150:0)+(labels.length?160:0);if(need&&y+need>H-M)page();
 if(key.length){y+=36;let kx=W-M;for(const i of key){face(22,true);x.fillStyle=i.bg;x.fillRect(kx-36,y-16,36,32);x.fillStyle=i.fg;x.textAlign='center';x.fillText(i.v,kx-18,y+1);face(22);x.fillStyle='#172b49';x.textAlign='right';x.fillText(i.t,kx-46,y+1);kx-=46+x.measureText(i.t).width+40}y+=24}
 if(sign.length){y+=96;const w=(W-2*M)/sign.length;sign.forEach((s,i)=>{const mid=W-M-w*(i+.5);x.strokeStyle='#172b49';x.beginPath();x.moveTo(mid-w*.32,y);x.lineTo(mid+w*.32,y);x.stroke();face(22);x.fillStyle='#172b49';x.textAlign='center';x.fillText(s,mid,y+28)})}
 if(labels.length){y+=32;const w=(W-2*M)/labels.length;face(25,true);x.fillStyle=k.text;x.textAlign='center';labels.forEach((s,i)=>x.fillText(s,W-M-w*(i+.5),y))}
 if(pages.length>1)pages.forEach((p,i)=>{x=p.getContext('2d');face(18);x.fillStyle='#51677d';x.textAlign='center';x.fillText(`${i+1} / ${pages.length}`,W/2,H-28)});
 return sfPagesPdf(pages,password);
}

// Pages drawn on a canvas (A4 landscape) as one PDF file: one page object, one picture and one drawing command per page.
async function sfPagesPdf(pages,password=''){
 const parts=[],marks=[],enc=new TextEncoder();let len=0;const put=v=>{const b=typeof v==='string'?enc.encode(v):v;parts.push(b);len+=b.length},obj=(n,...v)=>{marks[n]=len;put(`${n} 0 obj\n`);v.forEach(put);put('\nendobj\n')};
 const lock=password?sfPdfLock(password):null,sealed=async(n,data)=>lock?lock.stream(n,data):data;
 put('%PDF-1.6\n');obj(1,'<</Type/Catalog/Pages 2 0 R>>');obj(2,`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_,i)=>`${3+i*3} 0 R`).join(' ')}]>>`);
 for(const [i,p] of pages.entries()){const n=3+i*3,jpg=await sealed(n+1,Uint8Array.from(atob(p.toDataURL('image/jpeg',.93).split(',')[1]),c=>c.charCodeAt(0))),draw=await sealed(n+2,enc.encode('q 841.89 0 0 595.28 0 0 cm /P Do Q'));
  obj(n,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 841.89 595.28]/Resources<</XObject<</P ${n+1} 0 R>>>>/Contents ${n+2} 0 R>>`);
  obj(n+1,`<</Type/XObject/Subtype/Image/Width ${p.width}/Height ${p.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`,jpg,'\nendstream');
  obj(n+2,`<</Length ${draw.length}>>\nstream\n`,draw,'\nendstream')}
 if(lock)obj(3+pages.length*3,lock.dict);
 const start=len;put(`xref\n0 ${marks.length}\n0000000000 65535 f \n${marks.slice(1).map(m=>String(m).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<</Size ${marks.length}/Root 1 0 R${lock?`/Encrypt ${marks.length-1} 0 R/ID[<${lock.id}><${lock.id}>]`:''}>>\nstartxref\n${start}\n%%EOF`);
 const all=new Uint8Array(len);let o=0;for(const b of parts){all.set(b,o);o+=b.length}return all;
}
