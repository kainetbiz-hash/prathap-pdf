import * as pdfjs from './vendor/pdf.mjs';
import {setupWatermark, watermarkLayout} from './watermark.mjs';
import {showPrintDialog} from './print.mjs';
import {setupAnnotations, addAnnotations} from './annotate.mjs';
import {rotatedOrigin} from './text-layer.mjs';
pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.mjs',import.meta.url).href;
const $=id=>document.getElementById(id), MM=25.4/72;
let doc,original,index=0,active,view,renderTask,gen=0,loading=0,assets=[],marks=[];
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
const watermark=setupWatermark(()=>({view,index,total:doc?.numPages||0}),()=>buttons());
const anno=setupAnnotations(()=>({view,index}),()=>buttons());
const msg=t=>$('notice').textContent=t;
const uid=()=>crypto.randomUUID();
const db=new Promise((resolve,reject)=>{const r=indexedDB.open('prathap-pdf',1);r.onupgradeneeded=()=>r.result.createObjectStore('images',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function data(mode,work){const d=await db;return new Promise((ok,no)=>{const tr=d.transaction('images',mode),r=work(tr.objectStore('images'));tr.oncomplete=()=>ok(r.result);tr.onabort=tr.onerror=()=>no(tr.error)})}
db.then(()=>data('readonly',s=>s.getAll())).then(a=>{assets=a;list()}).catch(()=>msg('เบราว์เซอร์นี้ไม่อนุญาตให้บันทึกรูป'));
function list(){$('assets').replaceChildren();for(const a of assets){const row=el('div','asset'),b=el('button'),im=el('img'),t=el('span',null,a.name),del=el('button',null,'×');b.type=del.type='button';b.title=a.kind+': '+a.name;im.src=a.src;im.alt='';b.append(im,t);b.onclick=()=>place(a);del.setAttribute('aria-label','ลบ '+a.name+' จากคลัง');del.onclick=async()=>{if(!confirm('ลบ “'+a.name+'” จากคลังใช่ไหม? รูปที่วางบน PDF แล้วจะยังอยู่'))return;try{await data('readwrite',s=>s.delete(a.id));assets=assets.filter(x=>x!==a);list()}catch{msg('ลบรูปจากคลังไม่สำเร็จ')}};row.append(b,del);$('assets').append(row)}}
$('assetForm').onsubmit=e=>e.preventDefault();
$('add').onclick=()=>$('art').click();
$('art').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(!['image/jpeg','image/png'].includes(f.type)||f.size>20*1024*1024){msg('เลือกรูป PNG หรือ JPG ขนาดไม่เกิน 20 MB');return}
try{const img=await createImageBitmap(f);const scale=Math.min(1,1800/Math.max(img.width,img.height));const c=el('canvas');c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();
const a={id:uid(),kind:$('kind').value,name:$('name').value.trim()||f.name.replace(/\.[^.]*$/,''),src:c.toDataURL('image/png'),ratio:c.height/c.width};await data('readwrite',s=>s.put(a));assets.push(a);$('name').value='';list();msg('เพิ่มรูปในคลังแล้ว กดที่ชื่อรูปเพื่อวางบน PDF')}catch{msg('เพิ่มรูปไม่ได้ ลองตรวจสอบไฟล์หรือพื้นที่เก็บข้อมูลของเบราว์เซอร์')}}
$('open').onclick=$('open2').onclick=()=>$('pdf').click();
$('pdf').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if((marks.length||watermark.snapshot())&&!confirm('เปิดไฟล์ใหม่และทิ้งตำแหน่งที่วางไว้ในไฟล์นี้ใช่ไหม?'))return;const token=++loading;
msg('กำลังเปิด PDF…');let task;
try{const bytes=new Uint8Array(await f.arrayBuffer());task=pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false,useWasm:true,wasmUrl:new URL('./vendor/wasm/',import.meta.url).href,cMapUrl:new URL('./vendor/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/standard_fonts/',import.meta.url).href,enableXfa:false});let encrypted=false;task.onPassword=()=>{encrypted=true;void task.destroy();};let candidate;
try{candidate=await task.promise}catch(error){if(encrypted)throw new Error('ยังไม่รองรับ PDF ที่ตั้งรหัสผ่าน');throw error}if(token!==loading){await candidate.destroy();return}
await PDFLib.PDFDocument.load(bytes,{updateMetadata:false});if(token!==loading){await candidate.destroy();return}
const prior=doc;doc=candidate;original=bytes;index=0;view=null;active=null;marks=[];anno.open(bytes);watermark.reset();$('filename').textContent=f.name;$('empty').hidden=true;$('scroller').hidden=false;$('scroller').scrollTop=0;$('scroller').scrollLeft=0;msg('');await draw();if(prior)void prior.destroy()
}catch(err){if(token===loading)msg(err.message==='ยังไม่รองรับ PDF ที่ตั้งรหัสผ่าน'?err.message:'เปิด PDF ไม่ได้ ลองใช้ไฟล์ PDF ที่ไม่ล็อกหรือไม่เสียหาย');if(task&&doc!==undefined&&token!==loading)void task.destroy()}}
const clamp=(v,min,max)=>Math.min(Math.max(v,min),Math.max(min,max));
const height=m=>m.w*m.a.ratio;
function constrain(m){m.w=clamp(m.w,3,Math.min(view.width,view.height/m.a.ratio));m.x=clamp(m.x,0,view.width-m.w);m.y=clamp(m.y,0,view.height-height(m))}
function place(a){if(!view){msg('เลือกไฟล์ PDF ก่อนวางรูป');return}anno.show(false);const w=Math.min(132,view.width*.42,view.height*.55/a.ratio);const m={id:uid(),p:index,a,w,x:(view.width-w)/2,y:(view.height-w*a.ratio)/2};marks.push(m);active=m;msg('');overlay();buttons()}
function box(node,m){for(const [p,n,v] of [['left',m.x,view.width],['top',m.y,view.height],['width',m.w,view.width],['height',height(m),view.height]])node.style[p]=100*n/v+'%'}
function select(){for(const n of $('overlay').children)n.classList.toggle('current',n.dataset.mid===active?.id);$('remove').hidden=!(view&&active?.p===index)}
function overlay(){
 watermark.render();anno.render();$('overlay').replaceChildren();
 if(view)for(const m of marks.filter(x=>x.p===index)){
  const n=el('button','piece'),i=el('img'),h=el('span','handle');n.type='button';n.dataset.mid=m.id;n.setAttribute('aria-label',m.a.name);i.alt='';i.src=m.a.src;n.append(i,h);box(n,m);$('overlay').append(n);
  n.onclick=()=>{active=m;select()};
  n.onkeydown=e=>{const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d)return;e.preventDefault();active=m;m.x+=d[0]*(e.shiftKey?10:1)/MM;m.y+=d[1]*(e.shiftKey?10:1)/MM;constrain(m);box(n,m);select()};
  n.onpointerdown=e=>{if(e.button!==0||!e.isPrimary)return;e.preventDefault();active=m;select();n.focus({preventScroll:true});const resize=e.target===h,rect=$('overlay').getBoundingClientRect(),{x,y,w}=m;n.setPointerCapture(e.pointerId);
   n.onpointermove=v=>{const dx=(v.clientX-e.clientX)*view.width/rect.width,dy=(v.clientY-e.clientY)*view.height/rect.height;if(resize)m.w=w+(dx+dy*m.a.ratio)/(1+m.a.ratio**2);else{m.x=x+dx;m.y=y+dy}constrain(m);box(n,m)};n.onlostpointercapture=()=>{n.onpointermove=null};
  };
 }
 select();
}
$('overlay').onclick=e=>{if(e.target===$('overlay')){active=null;select()}};
$('remove').onclick=()=>{if(!active||active.p!==index)return;marks=marks.filter(m=>m!==active);active=null;overlay();buttons()};
let exporting=false;
function buttons(){$('wmOpen').disabled=!view||exporting;$('print').disabled=!doc||exporting;$('annotate').disabled=!view||exporting;$('prev').disabled=!doc||index===0;$('next').disabled=!doc||index>=doc.numPages-1;$('save').disabled=!doc||(!marks.length&&!watermark.snapshot()&&!anno.has())||exporting;$('count').textContent=doc?'หน้า '+(index+1)+' / '+doc.numPages:'ยังไม่มีเอกสาร'}
async function draw(){const g=++gen;if(renderTask){renderTask.cancel();try{await renderTask.promise}catch{}}
if(!doc||g!==gen)return;buttons();try{const p=await doc.getPage(index+1);if(g!==gen)return;view=p.getViewport({scale:1});const s=Math.max(0.1,Math.min(1.45,($('scroller').clientWidth-(matchMedia('(max-width:640px)').matches?19:37))/view.width))*Number($('zoom').value);const screen=p.getViewport({scale:s});const q=Math.min(2,devicePixelRatio||1,4096/Math.max(screen.width,screen.height));const vp=p.getViewport({scale:s*q});const c=$('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);$('paper').style.width=screen.width+'px';$('paper').style.height=screen.height+'px';overlay();buttons();
 void p.getAnnotations({intent:'display'}).then(found=>{if(g===gen)anno.nativeNotes(found,view,index)}).catch(()=>{});
 renderTask=p.render({canvas:c,viewport:vp,annotationMode:pdfjs.AnnotationMode.ENABLE});await renderTask.promise}catch(e){if(g===gen&&e.name!=='RenderingCancelledException')msg('แสดงหน้านี้ไม่ได้')}}
function navigate(n){if(!doc||n<0||n>=doc.numPages)return;index=n;active=null;view=null;overlay();buttons();$('scroller').scrollTop=0;draw()}
$('prev').onclick=()=>navigate(index-1);$('next').onclick=()=>navigate(index+1);$('zoom').onchange=draw;
let timer;window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(draw,100)});
async function composePdf(source,bytes,items,wm,annotations){if(!items.length&&!wm&&!annotations.length)return bytes.slice();const out=await PDFLib.PDFDocument.load(bytes,{updateMetadata:false});const images=new Map,views=new Map;
if(wm){
 const image=await out.embedPng(wm.art.src);
 for(const i of wm.pages??Array.from({length:source.numPages},(_,i)=>i)){
  const v=(await source.getPage(i+1)).getViewport({scale:1});views.set(i,v);
  for(const m of watermarkLayout(wm,v)){
   const [x,y]=v.convertToPdfPoint(...rotatedOrigin(m.x,m.y,m.w,m.h,m.angle));
   out.getPage(i).drawImage(image,{x,y,width:m.w/v.userUnit,height:m.h/v.userUnit,opacity:wm.opacity,rotate:PDFLib.degrees(v.rotation-m.angle)});
  }
 }
}
await addAnnotations(PDFLib,out,source,annotations);
for(const m of items){
 const key=m.a.id;
 if(!images.has(key))images.set(key,await out.embedPng(m.a.src));
 if(!views.has(m.p))views.set(m.p,(await source.getPage(m.p+1)).getViewport({scale:1}));
 const v=views.get(m.p),h=height(m),angle=0;
 const [px,py]=rotatedOrigin(m.x,m.y,m.w,h,angle);
 const [x,y]=v.convertToPdfPoint(px,py);
 out.getPage(m.p).drawImage(images.get(key),{x,y,width:m.w/v.userUnit,height:h/v.userUnit,rotate:PDFLib.degrees(v.rotation-angle)});
}
return out.save({updateFieldAppearances:false});
}
async function output(print){
 if(!doc||exporting)return;
 const source=doc,bytes=original,n=$('filename').textContent;
 const items=marks.map(m=>({...m}));const annotations=anno.snapshot();
 const wm=watermark.snapshot();
 if(!print&&!items.length&&!wm&&!annotations.length)return;
 exporting=true;buttons();msg(print?'กำลังเตรียมเอกสารสำหรับพิมพ์…':'กำลังสร้างไฟล์ PDF…');
 try{
  const data=await composePdf(source,bytes,items,wm,annotations);
  if(print){
   await showPrintDialog(pdfjs,data,(i,total)=>msg('กำลังเตรียมพิมพ์ หน้า '+i+' / '+total+'…'));
   msg('เลือกเครื่องพิมพ์ในหน้าต่างพิมพ์ได้เลย');
  }else{
   const blob=new Blob([data],{type:'application/pdf'});const link=el('a');link.href=URL.createObjectURL(blob);link.download=n.replace(/\.pdf$/i,'')+'-ประทับแล้ว.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);msg('สร้าง PDF ใหม่แล้ว ตรวจได้ในรายการดาวน์โหลด');
  }
 }catch(e){console.error(e);msg(print?'เปิดหน้าต่างพิมพ์ไม่ได้ กรุณาลองอีกครั้ง':'สร้างไฟล์ไม่ได้ กรุณาลองเปิด PDF อีกครั้ง')}
 finally{exporting=false;buttons()}
}
$('save').onclick=()=>output(false);
$('print').onclick=()=>output(true);

$('wmOpen').addEventListener('click',()=>anno.show(false));
$('annotate').addEventListener('click',()=>{if(!$('wmPanel').hidden)$('wmClose').click()});
