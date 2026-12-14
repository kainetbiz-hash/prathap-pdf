const RASTER_SCALE=4;
let fontReady;
export function loadTextFont() {
  return fontReady ||= document.fonts.load('16px PDFThai', 'ข้อความ');
}
const font = size => size+'px PDFThai, system-ui, sans-serif';
const graphemes=new Intl.Segmenter('th', {granularity:'grapheme'});
export function makeTextImage(value, size, color, maxWidth, style='sans') {
  const face=n=>style==='serif'?n+'px PDFThaiSerif, PDFThai, serif':style==='bold'?'bold '+font(n):font(n);
  const surface=document.createElement('canvas');
  let ctx=surface.getContext('2d');
  ctx.font=face(size);
  let lines=[];
  for(const para of value.split('\n')){
    let line='';
    for(const {segment} of graphemes.segment(para)){
      if(line && ctx.measureText(line+segment).width>maxWidth){lines.push(line);line=''}
      line+=segment;
    }
    lines.push(line);
  }
  const padding=Math.max(2,size*.17), gap=size*.25;
  const metrics=lines.map(line=>{
    const m=ctx.measureText(line||' ');
    return {left:Math.max(0,m.actualBoundingBoxLeft||0), right:Math.max(m.width,m.actualBoundingBoxRight||0),
      ascent:Math.max(size*.91,m.actualBoundingBoxAscent||0), descent:Math.max(size*.26,m.actualBoundingBoxDescent||0)};
  });
  const left=Math.max(...metrics.map(m=>m.left));
  const width=Math.max(size, ...metrics.map(m=>m.right))+left+padding*2;
  const height=metrics.reduce((sum,m)=>sum+m.ascent+m.descent,0)+gap*(lines.length-1)+padding*2;
  const scale=Math.min(RASTER_SCALE, 8192/Math.max(width,height), Math.sqrt(16_000_000/(width*height)));
  surface.width=Math.ceil(width*scale);surface.height=Math.ceil(height*scale);
  ctx=surface.getContext('2d');ctx.scale(surface.width/width,surface.height/height);ctx.font=face(size);ctx.fillStyle=color;
  let y=padding;
  lines.forEach((line,i)=>{const m=metrics[i];ctx.fillText(line,padding+left,y+m.ascent);y+=m.ascent+m.descent+gap;});
  return {w:width,h:height,src:value.trim()?surface.toDataURL('image/png'):null};
}
export function rotatedOrigin(x,y,w,h,angle){
  const theta=angle*Math.PI/180;
  return [x+w/2-w/2*Math.cos(theta)-h/2*Math.sin(theta),y+h/2-w/2*Math.sin(theta)+h/2*Math.cos(theta)];
}
