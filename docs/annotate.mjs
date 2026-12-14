import {loadTextFont} from './text-layer.mjs';
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const edited=m=>m.kind!=='text'&&m.kind!=='note'||!!m.value.trim();
const font=n=>n+'px PDFThai, system-ui, sans-serif';
const imageCache=new Map();
function getImage(src){
 let img=imageCache.get(src);
 if(!img){img=new Image();img.src=src;imageCache.set(src,img);if(imageCache.size>80)imageCache.delete(imageCache.keys().next().value);}
 return img;
}
function linesFor(ctx,text,max){
 const lines=[];
 for(const row of text.split('\n')){
  let line='';
  for(const char of new Intl.Segmenter('th',{granularity:'grapheme'}).segment(row)){
   if(line&&ctx.measureText(line+char.segment).width>max){lines.push(line);line=''}
   line+=char.segment;
  }
  lines.push(line);
 }
 return lines;
}
function paint(ctx,m,placeholder=false){
 const {x,y,w,h,kind}=m;
 ctx.save();ctx.globalAlpha=m.opacity/100;ctx.strokeStyle=ctx.fillStyle=m.color;ctx.lineWidth=m.size;
 ctx.lineCap=ctx.lineJoin='round';
 if(kind==='text'){
  ctx.font=font(m.size);ctx.textBaseline='top';
  const lines=linesFor(ctx,m.value|| (placeholder?'พิมพ์ข้อความ…':''),w);
  for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],x,y+i*m.size*1.32);
 }else if(kind==='highlight')ctx.fillRect(x,y,w,h);
 else if(kind==='rect')ctx.strokeRect(x,y,w,h);
 else if(kind==='ellipse'){ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,2*Math.PI);ctx.stroke()}
 else if(kind==='line'||kind==='arrow'){
  const x1=x+(m.flipX?w:0),y1=y+(m.flipY?h:0),x2=x+(m.flipX?0:w),y2=y+(m.flipY?0:h);
  ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
  if(kind==='arrow'){const a=Math.atan2(y2-y1,x2-x1),l=Math.min(Math.hypot(w,h)*.40,Math.max(8,m.size*4));
   ctx.lineTo(x2-l*Math.cos(a-.5),y2-l*Math.sin(a-.5));ctx.moveTo(x2,y2);ctx.lineTo(x2-l*Math.cos(a+.5),y2-l*Math.sin(a+.5))}
  ctx.stroke();
 }else if(kind==='pen'){
  ctx.beginPath();
  for(const [i,[u,v]] of m.points.entries())i?ctx.lineTo(x+w*u,y+h*v):ctx.moveTo(x+w*u,y+h*v);
  ctx.stroke();
 }else if(kind==='image'){const img=getImage(m.src);if(img.complete&&img.naturalWidth)ctx.drawImage(img,x,y,w,h)}
 else if(kind==='note'){
  ctx.fillStyle='#ffce4b';ctx.fillRect(x,y,w,h);
  ctx.strokeStyle='#5a4414';ctx.lineWidth=1;ctx.strokeRect(x,y,w,h);
  for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(x+w*.24,y+i*h*.22);ctx.lineTo(x+w*.76,y+i*h*.22);ctx.stroke()}
 }
 ctx.restore();
}

const lifetime=7*24*60*60*1000;
function storage(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('prathap-annotations',1);req.onupgradeneeded=()=>req.result.createObjectStore('drafts');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
function draftIO(db,key,record){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('drafts',record?'readwrite':'readonly'),s=tx.objectStore('drafts');
  let req;
  if(record){
   req=record.items.length?s.put(record,key):s.delete(key);
   const cursor=s.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){if(c.value.time<Date.now()-lifetime)c.delete();c.continue()}};
  }else req=s.get(key);
  tx.oncomplete=()=>resolve(req.result);tx.onabort=tx.onerror=()=>reject(tx.error);
 });
}
export function setupAnnotations(getPage,notify){
 const $=id=>document.getElementById(id),c=$('annoCanvas'),ctx=c.getContext('2d'),panel=$('annoPanel');
 let items=[],undo=[],redo=[],tool='select',selected=null,drag=null,temp=null,updating=false;
 let key=null,token=0,rev=0,db;
 const native=new Map(),pop=$('notePopup'),noteText=$('noteText'),noteLayer=$('noteLayer');
 let openedNote=null;
 function notesOnPage(){const {index}=getPage();return [...(native.get(index)||[]),...items.filter(m=>m.kind==='note'&&m.p===index)]}
 function nativeNotes(found,view,index){
  native.set(index,found.filter(m=>m.subtype==='Text'&&m.rect&&(m.contentsObj?.str||m.contents)).map((m,i)=>{
   const [xa,ya,xb,yb]=view.convertToViewportRectangle(m.rect);
   return {id:'native-'+index+'-'+i,p:index,kind:'note',origin:true,x:Math.min(xa,xb),y:Math.min(ya,yb),value:m.contentsObj?.str||m.contents};
  }));renderNotes();
 }
 function closeNote(){
  const id=openedNote,m=items.find(v=>v.id===id);
  openedNote=null;
  if(m&&!edited(m)){items=items.filter(v=>v!==m);if(selected===id)selected=null;changed()}
  else renderNotes();
 }
 function openNote(m){
  openedNote=m.id;selected=m.origin?null:m.id;sync();render();
  pop.scrollIntoView({block:'nearest',inline:'nearest'});
  if(!m.origin)noteText.focus({preventScroll:true});else $('noteDismiss').focus({preventScroll:true});
 }
 function renderNotes(){
  const {view,index}=getPage();
  const list=view?notesOnPage():[];
  const ids=list.map(m=>[m.id,m.x,m.y].join(':')).join('|');
  const geometry=view?ids+'@'+view.width+'x'+view.height:'';
  if(noteLayer.dataset.geometry!==geometry){
   noteLayer.dataset.geometry=geometry;
   noteLayer.replaceChildren(...list.map((m,i)=>{
    const b=document.createElement('button');b.type='button';b.className='notePin';b.textContent=i+1;
    b.style.left=100*m.x/view.width+'%';b.style.top=100*m.y/view.height+'%';
    b.setAttribute('aria-label','เปิดโน้ต '+(i+1)+' หน้า '+(index+1));b.setAttribute('aria-controls','notePopup');
    if(m.origin)b.classList.add('noteExisting');
    b.onclick=()=>{const latest=notesOnPage().find(v=>v.id===m.id);if(latest)openNote(latest)};
    return b;
   }));
  }
  const noteIndex=list.findIndex(m=>m.id===openedNote),m=list[noteIndex];
  for(const [i,b] of [...noteLayer.children].entries())b.setAttribute('aria-expanded',String(i===noteIndex));
  pop.hidden=!m;
  if(!m){openedNote=null;return}
  const w=c.clientWidth,h=c.clientHeight;
  if(w<1||h<1)return;
  const left=w*m.x/view.width,top=h*m.y/view.height;
  const popw=Math.max(0,Math.min(300,w-16)),poph=pop.offsetHeight||174;
  pop.style.width=popw+'px';
  pop.style.left=clamp(left+33,8,Math.max(8,w-popw-8))+'px';
  pop.style.top=(top+poph+8<=h?Math.max(8,top):Math.max(8,Math.min(top-poph-5,h-poph-8)))+'px';
  $('noteTitle').textContent='โน้ต '+(noteIndex+1)+' · หน้า '+(index+1);
  noteText.readOnly=!!m.origin;
  if(noteText.dataset.note!==m.id||document.activeElement!==noteText)noteText.value=m.value;
  noteText.dataset.note=m.id;
 }
 $('noteDismiss').onclick=$('noteDone').onclick=closeNote;
 pop.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();closeNote()}};
 noteText.oninput=()=>{
  const m=items.find(v=>v.id===openedNote);if(!m)return;
  const prior=items;items=items.map(v=>v===m?{...v,value:noteText.value}:v);commit(prior);
 };
 const defaults={select:['#d12b32',3,100],text:['#152830',24,100],highlight:['#ffe240',3,36],rect:['#d12b32',3,100],ellipse:['#d12b32',3,100],line:['#d12b32',3,100],arrow:['#d12b32',3,100],pen:['#1a60cc',3,100],image:['#000000',3,100],note:['#ffce4b',3,100]};
 const textTool=m=>m&&(m.kind==='text'||m.kind==='note');
 const selectedItem=()=>items.find(m=>m.id===selected&&m.p===getPage().index);
 function commit(prior){
  undo.push(prior);if(undo.length>40)undo.shift();redo=[];changed();
 }
 function persist(){
  if(!key)return;
  const id=key,record={time:Date.now(),items:items.filter(edited)};
  (db??=storage()).then(x=>draftIO(x,id,record)).catch(()=>{});
 }
 function changed(){rev++;persist();sync();render();notify()}
 function open(bytes){
  const id=++token; key=null;rev=0;items=[];native.clear();openedNote=null;undo=[];redo=[];selected=null;drag=temp=null;show(false);
  if(crypto.subtle)crypto.subtle.digest('SHA-256',bytes).then(async digest=>{
   if(id!==token)return;
   key=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
   const early=rev;
   if(early){persist();return}
   const saved=await draftIO(await (db??=storage()),key);
   if(id!==token||rev!==early||!saved||saved.time<Date.now()-lifetime)return;
   items=saved.items;sync();render();notify();
   if(items.length)$('annoHint').textContent='กู้คืนงาน Annotate ที่บันทึกไว้บนเครื่องนี้แล้ว';
  }).catch(()=>{});
 }
 function show(open){panel.hidden=!open;$('annotate').setAttribute('aria-expanded',open);c.classList.toggle('annoActive',open);if(open)setTool('select');else{temp=drag=null;render()}}
 function sync(){
  const m=selectedItem();if(!m)selected=null;
  $('annoUndo').disabled=!undo.length;$('annoRedo').disabled=!redo.length;$('annoDelete').disabled=!m;
  $('annoEdit').hidden=m?.kind!=='text';
  $('annoEdit').querySelector('span').textContent=m?.kind==='note'?'โน้ต PDF':'ข้อความ';
  if(m&&document.activeElement!==$('annoValue'))$('annoValue').value=m.value??'';
  $('annoSizeLabel').querySelector('span').textContent=(m?.kind||tool)==='text'?'ขนาดอักษร (pt)':'ความหนา (pt)';
  for(const [id,property] of [['annoColor','color'],['annoSize','size'],['annoOpacity','opacity']])if(m&&document.activeElement!==$(id))$(id).value=m[property];
 }
 function setTool(t){
  tool=t;selected=null;temp=null;
  for(const b of $('annoTools').querySelectorAll('[data-tool]'))b.setAttribute('aria-pressed',b.dataset.tool===tool);
  c.classList.toggle('annoSelect',tool==='select');
  if(t!=='select'){const [col,size,alpha]=defaults[t];$('annoColor').value=col;$('annoSize').value=size;$('annoOpacity').value=alpha}
  $('annoHint').textContent=t==='select'?'คลิกชิ้นงานเพื่อย้าย ปรับขนาด หรือแก้ไข':'text,note,image'.split(',').includes(t)?'คลิกตำแหน่งที่ต้องการบนหน้า PDF':'ลากบนหน้า PDF เพื่อวาง';
  sync();render();
 }
 function render(){
  const {view,index}=getPage();if(!view){ctx.clearRect(0,0,c.width,c.height);renderNotes();return}
  const r=c.getBoundingClientRect(),scale=Math.min(2*devicePixelRatio,3200/Math.max(view.width,view.height),Math.max(1,r.width/view.width*devicePixelRatio));
  const cw=Math.ceil(view.width*scale),ch=Math.ceil(view.height*scale);
  if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch}
  ctx.setTransform(cw/view.width,0,0,ch/view.height,0,0);ctx.clearRect(0,0,view.width,view.height);
  for(const m of items)if(m.p===index&&m.kind!=='note')paint(ctx,m,!panel.hidden&&m.id===selected);
  if(temp)paint(ctx,temp,true);
  const m=selectedItem();
  if(m&&!panel.hidden&&m.kind!=='note'){
   ctx.strokeStyle='#087065';ctx.lineWidth=1;ctx.setLineDash([4,3]);ctx.strokeRect(m.x,m.y,m.w,m.h);ctx.setLineDash([]);
   if(m.kind!=='note'){ctx.fillStyle='#fff';ctx.fillRect(m.x+m.w-4,m.y+m.h-4,8,8);ctx.strokeRect(m.x+m.w-4,m.y+m.h-4,8,8)}
  }
  renderNotes();
 }
 const coords=e=>{
  const {view}=getPage(),rect=c.getBoundingClientRect();
  return [clamp((e.clientX-rect.left)*view.width/rect.width,0,view.width),clamp((e.clientY-rect.top)*view.height/rect.height,0,view.height)];
 };
 const find=(x,y)=>items.findLast(m=>m.p===getPage().index&&x>=m.x-6&&y>=m.y-6&&x<=m.x+m.w+6&&y<=m.y+m.h+6);
 function style(){return {color:$('annoColor').value,size:clamp($('annoSize').valueAsNumber||3,1,144),opacity:$('annoOpacity').valueAsNumber||100}}
 function sizeText(m){const {view}=getPage();if(!view||m.kind!=='text')return;ctx.font=font(m.size);m.h=Math.max(m.size*1.32,linesFor(ctx,m.value||'พิมพ์ข้อความ…',m.w).length*m.size*1.32)}
 function add(m){const prior=items;items=[...items,m];setTool('select');selected=m.id;commit(prior);if(m.kind==='note')openNote(m);else if(m.kind==='text'){$('annoValue').value=m.value;$('annoValue').focus({preventScroll:true})}}
 c.onpointerdown=e=>{
  const {view,index:p}=getPage();if(!view||e.button!==0||!e.isPrimary)return;
  e.preventDefault();c.focus({preventScroll:true});const [x,y]=coords(e);
  if(tool==='select'){
   const prev=selectedItem(),grip=prev&&prev.kind!=='note'&&Math.hypot(x-prev.x-prev.w,y-prev.y-prev.h)<10;
   const m=grip?prev:find(x,y);selected=m?.id??null;sync();render();
   if(!m)return;
   drag={x,y,prior:items,m,mode:grip?'resize':'move',id:e.pointerId};
  }else if(tool==='text'||tool==='note'){
   const m={id:crypto.randomUUID(),kind:tool,p,x,y,w:tool==='text'?Math.max(40,Math.min(200,view.width-x)):20,h:20,value:'',...style()};
   m.x=Math.min(m.x,view.width-m.w);m.y=Math.min(m.y,view.height-m.h);sizeText(m);add(m);return;
  }else if(tool==='image'){
   if(!pendingImage)return;
   const {src,ratio}=pendingImage,w=Math.min(144,view.width*.5,view.height*.5/ratio),h=w*ratio;
   add({id:crypto.randomUUID(),kind:tool,p,x:Math.min(x,view.width-w),y:Math.min(y,view.height-h),w,h,src,...style()});pendingImage=null;return;
  }else{
   temp={id:crypto.randomUUID(),p,kind:tool,x,y,w:0,h:0,...style()};
   drag={x,y,prior:items,mode:'draw',raw:[[x,y]],id:e.pointerId};
  }
  c.setPointerCapture(e.pointerId);
 };
 c.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const [x,y]=coords(e),{view}=getPage(),dx=x-drag.x,dy=y-drag.y;
  if(drag.mode==='draw'){
   if(temp.kind==='pen'){if(drag.raw.length<6000)drag.raw.push([x,y]);const a=drag.raw;let l=x,r=x,t=y,b=y;for(const [u,v] of a){l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v)}Object.assign(temp,{x:l,y:t,w:Math.max(1,r-l),h:Math.max(1,b-t)});temp.points=a.map(([u,v])=>[(u-l)/temp.w,(v-t)/temp.h]);}
   else Object.assign(temp,{x:Math.min(x,drag.x),y:Math.min(y,drag.y),w:Math.abs(dx),h:Math.abs(dy),flipX:dx<0,flipY:dy<0});
  }else{
   const m={...drag.m};
   if(drag.mode==='move'){m.x=clamp(m.x+dx,0,Math.max(0,view.width-m.w));m.y=clamp(m.y+dy,0,Math.max(0,view.height-m.h))}
   else{m.w=clamp(m.w+dx,3,view.width-m.x);m.h=clamp(m.h+dy,3,view.height-m.y);if(m.kind==='text'){m.size=clamp(Math.round(drag.m.size*m.h/drag.m.h),6,144);sizeText(m)}if(m.kind==='image'){const a=drag.m.h/drag.m.w;m.w=Math.min(m.w,(view.height-m.y)/a);m.h=m.w*a}}
   items=items.map(v=>v.id===m.id?m:v);
  }
  render();
 };
 c.onpointerup=c.onpointercancel=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const {prior,mode}=drag;
  if(e.type==='pointercancel'){items=prior;drag=temp=null;render();return}
  if(mode==='draw'&&temp&&Math.max(temp.w,temp.h)>4){items=[...items,temp];commit(prior)}
  else if(mode!=='draw'&&items!==prior)commit(prior);
  drag=temp=null;render();
 };
 c.tabIndex=0;
 c.onkeydown=e=>{
  const m=selectedItem();if(!m)return;
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();$('annoDelete').click()}
  const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];const {view}=getPage();
  if(d&&view){e.preventDefault();const prior=items;items=items.map(v=>v===m?{...v,x:clamp(v.x+d[0],0,Math.max(0,view.width-v.w)),y:clamp(v.y+d[1],0,Math.max(0,view.height-v.h))}:v);commit(prior)}
 };
 c.ondblclick=()=>{if(textTool(selectedItem()))$('annoValue').focus()};
 let pendingImage=null,loadId=0;
 $('annoTools').onclick=e=>{const t=e.target.closest('[data-tool]')?.dataset.tool;if(!t)return;if(t==='image')$('annoImage').click();else setTool(t)};
 $('annoImage').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;const id=++loadId, opened=token;
  try{
   if(!['image/png','image/jpeg'].includes(f.type)||f.size>20*1024*1024)throw Error();
   const im=await createImageBitmap(f);if(id!==loadId||opened!==token){im.close();return}
   const a=document.createElement('canvas'),ratio=im.height/im.width,k=Math.min(1,1600/Math.max(im.width,im.height));
   a.width=Math.max(1,Math.round(im.width*k));a.height=Math.max(1,Math.round(im.height*k));a.getContext('2d').drawImage(im,0,0,a.width,a.height);im.close();
   const src=a.toDataURL('image/png');await getImage(src).decode();
   if(id===loadId&&opened===token){pendingImage={src,ratio};setTool('image')}
  }catch{$('annoHint').textContent='เลือกรูป PNG หรือ JPG ขนาดไม่เกิน 20 MB'}
 };
 const modify=(fn)=>{const m=selectedItem();if(!m)return;const prior=items,n={...m};fn(n);items=items.map(v=>v===m?n:v);commit(prior)};
 $('annoValue').oninput=()=>modify(m=>{m.value=$('annoValue').value;sizeText(m)});
 for(const [id,prop] of [['annoColor','color'],['annoSize','size'],['annoOpacity','opacity']])$(id).oninput=()=>modify(m=>{m[prop]=style()[prop];sizeText(m)});
 $('annoDelete').onclick=()=>{const m=selectedItem();if(!m)return;const prior=items;items=items.filter(v=>v!==m);selected=null;commit(prior)};
 $('annoUndo').onclick=()=>{if(!undo.length)return;redo.push(items);items=undo.pop();selected=null;changed()};
 $('annoRedo').onclick=()=>{if(!redo.length)return;undo.push(items);items=redo.pop();selected=null;changed()};
 $('annotate').onclick=()=>show(panel.hidden);$('annoClose').onclick=()=>show(false);
 loadTextFont().then(render).catch(()=>{});
 return {open,show,render,nativeNotes,has:()=>items.some(edited),snapshot:()=>items.filter(edited).slice()};
}

export async function addAnnotations(lib,out,source,items){
 const groups=new Map;
 for(const m of items){if(!groups.has(m.p))groups.set(m.p,[]);groups.get(m.p).push(m)}
 if(groups.size)await loadTextFont().catch(()=>{});
 for(const [i,list] of groups){
  const page=out.getPage(i),v=(await source.getPage(i+1)).getViewport({scale:1});
  const draw=list.filter(m=>m.kind!=='note');
  if(draw.length){
   const c=document.createElement('canvas'),s=Math.min(3,4096/Math.max(v.width,v.height));
   c.width=Math.ceil(v.width*s);c.height=Math.ceil(v.height*s);const ctx=c.getContext('2d');ctx.scale(c.width/v.width,c.height/v.height);
   for(const m of draw){if(m.kind==='image')await getImage(m.src).decode();paint(ctx,m)}
   const image=await out.embedPng(c.toDataURL('image/png'));
   const [x,y]=v.convertToPdfPoint(0,v.height);page.drawImage(image,{x,y,width:v.width/v.userUnit,height:v.height/v.userUnit,rotate:lib.degrees(v.rotation)});
   c.width=c.height=0;
  }
  for(const m of list.filter(m=>m.kind==='note')){
   const [x,y]=v.convertToPdfPoint(m.x,m.y),[x2,y2]=v.convertToPdfPoint(m.x+m.w,m.y+m.h);
   const note=out.context.obj({Type:'Annot',Subtype:'Text',Name:'Comment',Contents:lib.PDFHexString.fromText(m.value),Rect:[Math.min(x,x2),Math.min(y,y2),Math.max(x,x2),Math.max(y,y2)],Open:false,C:[1,.81,.30]});
   page.node.addAnnot(out.context.register(note));
  }
 }
}
