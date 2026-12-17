import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as lib from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
const html=fs.readFileSync('index.html','utf8');
const norm=html.slice(html.indexOf('function normalizeOCRText'),html.indexOf('async function addOCRLayer'));
const layer=html.slice(html.indexOf('async function addOCRLayer'),html.indexOf('// Reviewed manual transcription'));
const addOCRLayer=new Function('lib',norm+layer+';return addOCRLayer')(lib);
test('real PDF export contains reviewed searchable text',async()=>{
 const original=await lib.PDFDocument.create();original.addPage([600,800]);
 const bytes=await original.save();
 const view=await pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false}).promise;
 const out=await lib.PDFDocument.create(),[dest]=await out.copyPages(original,[0]);out.addPage(dest);
 const font=await out.embedFont(lib.StandardFonts.Helvetica);
 await addOCRLayer(out,dest,{view},{number:1,ocrText:'Paperwork searchable test'},font);
 const exported=await pdfjs.getDocument({data:await out.save(),isEvalSupported:false}).promise;
 try{const page=await exported.getPage(1);const content=await page.getTextContent();assert.ok(content.items.some(i=>i.str.includes('Paperwork searchable test')))}finally{await exported.destroy();await view.destroy()}
});

test('image-only redaction removes source text and metadata',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 const original=await lib.PDFDocument.create();original.setTitle('PRIVATE_METADATA');const p=original.addPage([200,200]);p.drawText('PRIVATE_TEXT',{x:20,y:100,size:16});
 const view=await pdfjs.getDocument({data:await original.save(),isEvalSupported:false}).promise;
 const sources=new Map([['source',{view}]]);
 const document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>cb(new Blob([c.toBuffer('image/png')]));return c}};
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({}));
 const bytes=await fn([{p:{source:'source',number:1,w:200,h:200,extra:0,marks:[{type:'redact'}]},scale:1,w:200,h:200,regions:[{x:10,y:70,w:180,h:60}]}]);
 const exported=await pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false}).promise;
 try{const page=await exported.getPage(1);assert.equal((await page.getTextContent()).items.length,0);assert.equal((await page.getAnnotations()).length,0);assert.notEqual((await exported.getMetadata()).info.Title,'PRIVATE_METADATA');const canvas=createCanvas(200,200);await page.render({canvasContext:canvas.getContext('2d'),viewport:page.getViewport({scale:1})}).promise;assert.deepEqual(Array.from(canvas.getContext('2d').getImageData(50,100,1,1).data),[0,0,0,255])}finally{await exported.destroy();await view.destroy()}
});

const layout=new Function(html.slice(html.indexOf('function posterLayout('),html.indexOf('const posterDialog='))+';return posterLayout')();
const dimensions={width:400,height:300,paperWidth:210,paperHeight:297,margin:10,overlap:10};
test('poster layout preserves overlap and rejects excessive sheets',()=>{
 const p=layout(dimensions);assert.equal(p.cols,3);assert.equal(p.rows,2);assert.equal(p.tiles.length,6);assert.equal(p.tiles[1].x,180);assert.equal(p.tiles[3].y,267);
 assert.throws(()=>layout({...dimensions,overlap:190}),/Invalid/);
 assert.throws(()=>layout({...dimensions,width:10000,height:10000}),/100 sheets/);
});
test('poster PDF has six correctly sized A4 sheets',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 const image=createCanvas(400,300);image.naturalWidth=400;image.naturalHeight=300;
 const ctx=image.getContext('2d');ctx.fillStyle='#ff0000';ctx.fillRect(0,0,180,300);
 ctx.fillStyle='#0000ff';ctx.fillRect(180,0,10,300);
 ctx.fillStyle='#00ff00';ctx.fillRect(190,0,210,300);
 const document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>cb(new Blob([c.toBuffer('image/jpeg')]));return c}};
 const make=new Function('lib','document',html.slice(html.indexOf('async function makePosterPDF('),html.indexOf('async function producePoster('))+';return makePosterPDF')(lib,document);
 const bytes=await make({...dimensions,...layout(dimensions)},image);
 const pdf=await lib.PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),6);
 for(const page of pdf.getPages()){assert.ok(Math.abs(page.getWidth()-210*72/25.4)<.01);assert.ok(Math.abs(page.getHeight()-297*72/25.4)<.01)}
 // Render real output: the same 10 mm blue overlap must appear on both adjacent sheets.
 const view=await pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false}).promise;
 const pt=mm=>mm*72/25.4;
 async function render(n){const page=await view.getPage(n),viewport=page.getViewport({scale:1});const c=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));const context=c.getContext('2d');await page.render({canvasContext:context,viewport}).promise;return (x,y)=>Array.from(context.getImageData(Math.round(pt(x)),Math.round(pt(y)),1,1).data).slice(0,3)}
 const color=(actual,expected)=>assert.ok(actual.every((v,i)=>Math.abs(v-expected[i])<35),`Expected ${expected}, got ${actual}`);
 try{
  const first=await render(1),second=await render(2),last=await render(6);
  color(first(50,50),[255,0,0]);
  color(first(195,50),[0,0,255]);
  color(second(15,50),[0,0,255]);
  color(second(50,50),[0,255,0]);
  color(second(5,50),[255,255,255]); // clipping keeps the left margin blank
  color(last(20,20),[0,255,0]);
  color(last(100,100),[255,255,255]); // no image beyond the final partial tile
 }finally{await view.destroy()}
});
