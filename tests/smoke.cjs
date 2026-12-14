const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFile,stat}=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {resolve}=require('node:path');
const dir=resolve(__dirname,'../docs');
test('application entry point, modules and PWA use portable paths', async()=>{
 const html=await readFile(resolve(dir,'index.html'),'utf8');
 const names=['app.mjs','annotate.mjs','install.mjs','print.mjs','text-layer.mjs','watermark.mjs','sw.js'];
 for(const x of names)execFileSync(process.execPath,['--check',resolve(dir,x)]);
 for(const [,name] of html.matchAll(/(?:href|src)="(\.\/[^"?]+)(?:\?[^"]*)?"/g))assert((await stat(resolve(dir,name))).isFile(), name);
 const m=JSON.parse(await readFile(resolve(dir,'app.webmanifest'),'utf8'));
 assert.equal(m.display,'standalone');
 assert.equal(m.start_url,'./');
 for(const icon of m.icons)assert((await stat(resolve(dir,icon.src))).size>0);
});
test('PDF library roundtrips a one-page PDF with mock drawn content', async()=>{
 const {PDFDocument,rgb}=require(resolve(dir,'vendor/pdf-lib.min.js'));
 const p=await PDFDocument.create();const page=p.addPage([300,400]);
 page.drawRectangle({x:50,y:50,width:100,height:25,color:rgb(0,0.4,0.2)});
 const bytes=await p.save();
 assert.equal(Buffer.from(bytes).subarray(0,4).toString(),'%PDF');
 assert.equal((await PDFDocument.load(bytes)).getPageCount(),1);
});
