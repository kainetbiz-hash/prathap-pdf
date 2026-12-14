import {loadTextFont, makeTextImage} from './text-layer.mjs';
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export function watermarkPages(scope,range,total,current) {
 if(scope==='all')return Array.from({length:total},(_,i)=>i);
 if(scope==='current')return [current];
 if(!range.trim())return [];
 const pages=new Set;
 for(const part of range.split(/[,，]/)){
  const m=/^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(part);
  if(!m)throw Error();
  const a=Number(m[1]),b=Number(m[2]??a);
  if(a<1||b<a||b>total)throw Error();
  for(let i=a;i<=b;i++)pages.add(i-1);
 }
 return [...pages].sort((a,b)=>a-b);
}

export function watermarkLayout(wm,{width,height}) {
 const basis=Math.min(width,height),image=wm.type==='image';
 let factor=image?(basis*wm.size/100)/wm.art.w:wm.size/48;
 let w=wm.art.w*factor,h=wm.art.h*factor;
 const r=wm.angle*Math.PI/180,c=Math.abs(Math.cos(r)),s=Math.abs(Math.sin(r));
 const bx=c*w+s*h,by=s*w+c*h;
 factor=Math.min(1,width*.93/bx,height*.93/by);
 w*=factor;h*=factor;
 const box=(x,y)=>({x:x-w/2,y:y-h/2,w,h,angle:wm.angle});
 if(image)return [box(clamp(width*wm.x,(c*w+s*h)/2,width-(c*w+s*h)/2),clamp(height*wm.y,(s*w+c*h)/2,height-(s*w+c*h)/2))];
 if(wm.layout!=='repeat')return [box(width/2,height/2)];
 const cols=clamp(Math.floor(width/(w+Math.max(48,basis*.13))),1,12);
 const rows=clamp(Math.floor(height/(h+Math.max(55,basis*.17))),1,14);
 const result=[];
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)result.push(box((x+.5)*width/cols,(y+.5)*height/rows));
 return result;
}

export function setupWatermark(getPage,notify) {
 const $=id=>document.getElementById(id), panel=$('wmPanel'),layer=$('wmLayer');
 let image=null,art=null,key='',x=.5,y=.5,selectedPage=0,fontToken=0,imageToken=0;
 const number=(id,fallback)=>$(id).value.trim()===''?fallback:Number($(id).value);
 function snapshot(){
  const type=$('wmType').value, a=type==='image'?image:art;
  const {total}=getPage();
  if(!a?.src||!total)return null;
  try{
   const scope=$('wmScope').value,raw=$('wmRange').value;
   if(scope==='all')return settings(a,type,null);
   const pages=watermarkPages(scope,raw,total,selectedPage);
   return pages.length?settings(a,type,pages):null;
  }catch{return null}
 }
 function settings(art,type,pages){
  return {art,type,pages,x,y,layout:$('wmLayout').value,size:clamp(number('wmSize',type==='image'?38:48),8,type==='image'?90:180),
   angle:clamp(number('wmAngle',0),-180,180),opacity:Number($('wmOpacity').value)/100};
 }
 function render(){
  layer.replaceChildren();
  const {view,index}=getPage(),wm=snapshot(),editing=!panel.hidden;
  layer.classList.toggle('editing',editing);
  if(!view||!wm||(wm.pages&&!wm.pages.includes(index)))return;
  for(const b of watermarkLayout(wm,view)){
   const node=document.createElement('div');node.className='wmMark';
   const img=new Image();img.src=wm.art.src;img.alt='';img.style.opacity=wm.opacity;node.append(img);
   const move=wm.type==='image'&&editing;
   let grip;
   if(move){
    node.classList.add('movable');grip=document.createElement('span');grip.className='wmResize';node.append(grip);
    node.onpointerdown=e=>{
     if(e.button!==0)return;
     e.preventDefault();e.stopPropagation();
     const rect=layer.getBoundingClientRect(), resize=e.target===grip;
     const sx=e.clientX,sy=e.clientY, ox=(b.x+b.w/2)/view.width,oy=(b.y+b.h/2)/view.height;
     const old=wm.size;node.setPointerCapture(e.pointerId);
     node.onpointermove=ev=>{
      if(resize){$('wmSize').value=Math.round(clamp(old+(ev.clientX-sx)/rect.width*150,8,90))}
      else{x=clamp(ox+(ev.clientX-sx)/rect.width,0,1);y=clamp(oy+(ev.clientY-sy)/rect.height,0,1)}
      position(node,watermarkLayout(snapshot(),view)[0],view);
     };
     node.onlostpointercapture=()=>{node.onpointermove=null;render();notify()};
    };
   }
   position(node,b,view);layer.append(node);
  }
 }
 function position(n,b,v){
  Object.assign(n.style,{left:b.x/v.width*100+'%',top:b.y/v.height*100+'%',width:b.w/v.width*100+'%',height:b.h/v.height*100+'%',transform:'rotate('+b.angle+'deg)'});
 }
 function change(){
  const isImage=$('wmType').value==='image',scope=$('wmScope').value,raw=$('wmRange').value;
  for(const id of ['wmTextRow','wmLayoutRow','wmFontRow','wmColorRow'])$(id).hidden=isImage;
  $('wmFileRow').hidden=!isImage;$('wmRangeRow').hidden=scope!=='range';
  $('wmSizeLabel').textContent=isImage?'ขนาดรูป (%)':'ขนาดอักษร (pt)';
  $('wmSize').max=isImage?'90':'180';
  $('wmOpacityLabel').textContent=$('wmOpacity').value+'%';
  let hint=isImage?'ลากรูปเพื่อย้าย หรือลากมุมเพื่อปรับขนาด':'ปรับแล้วดูตัวอย่างบนหน้า PDF ได้ทันที';
  if(scope==='current')hint='ใส่ลายน้ำเฉพาะหน้า '+(selectedPage+1);
  if(scope==='range'){try{if(!watermarkPages(scope,raw,getPage().total,selectedPage).length)hint='ระบุหน้า เช่น 1, 3-5'}catch{hint='เลขหน้าไม่ถูกต้อง กรุณาระบุหน้าระหว่าง 1 ถึง '+getPage().total}}
  $('wmHelp').textContent=hint;
  const text=$('wmText').value.trim(), color=$('wmColor').value,font=$('wmFont').value;
  const next=JSON.stringify([text,color,font]);
  if(!isImage&&next!==key){
   key=next;
   art=text?makeTextImage(text,48,color,900,font):null;
   const token=++fontToken;
   if(text)Promise.all([loadTextFont(),font==='serif'?document.fonts.load('16px PDFThaiSerif','ข้อความ'):null]).then(()=>{
    if(token!==fontToken)return;
    art=makeTextImage(text,48,color,900,font);render();notify();
   }).catch(()=>{});
  }
  render();notify();
 }
 function show(open){
  panel.hidden=!open;$('wmOpen').setAttribute('aria-expanded',open);render();
 }
 function reset(){
  ++fontToken;++imageToken;image=null;art=null;key='';x=y=.5;selectedPage=0;
  $('wmText').value=$('wmFile').value=$('wmRange').value='';
  $('wmType').value='text';$('wmScope').value='all';$('wmLayout').value='center';$('wmFont').value='sans';
  $('wmSize').value='48';$('wmAngle').value='-35';$('wmOpacity').value='25';$('wmColor').value='#384455';
  show(false);change();
 }
 $('wmOpen').onclick=()=>show(panel.hidden);
 $('wmClose').onclick=()=>show(false);
 $('wmClear').onclick=()=>{reset();show(true)};
 $('wmScope').onchange=()=>{if($('wmScope').value==='current')selectedPage=getPage().index;change()};
 $('wmType').onchange=()=>{$('wmSize').value=$('wmType').value==='image'?38:48;$('wmAngle').value=$('wmType').value==='image'?0:-35;change()};
 for(const id of ['wmRange','wmText','wmLayout','wmFont','wmSize','wmColor','wmAngle','wmOpacity'])$(id).oninput=change;
 $('wmFile').onchange=async()=>{
  const f=$('wmFile').files[0], token=++imageToken;
  if(!f)return;
  try{
   if(!['image/png','image/jpeg'].includes(f.type)||f.size>20*1024*1024)throw Error();
   const img=await createImageBitmap(f),scale=Math.min(1,1800/Math.max(img.width,img.height));
   if(token!==imageToken){img.close();return}
   const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
   c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();
   image={src:c.toDataURL('image/png'),w:c.width,h:c.height};x=y=.5;change();
  }catch{if(token===imageToken){$('wmFile').value='';$('wmHelp').textContent='เปิดรูปไม่ได้ กรุณาเลือก PNG หรือ JPG ไม่เกิน 20 MB'}}
 };
 return {snapshot,render,reset};
}
