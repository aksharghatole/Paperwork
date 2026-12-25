import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as lib from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
const html=fs.readFileSync('index.html','utf8');
const PDF_OPTIONS={isEvalSupported:false,standardFontDataUrl:new URL('../node_modules/pdfjs-dist/standard_fonts/',import.meta.url).href};
const norm=html.slice(html.indexOf('function normalizeOCRText'),html.indexOf('async function addOCRLayer'));
const layer=html.slice(html.indexOf('async function addOCRLayer'),html.indexOf('// Reviewed manual transcription'));
const addOCRLayer=new Function('lib',norm+layer+';return addOCRLayer')(lib);
test('real PDF export contains reviewed searchable text',async()=>{
 const original=await lib.PDFDocument.create();original.addPage([600,800]);
 const bytes=await original.save();
 const view=await pdfjs.getDocument({data:bytes.slice(),...PDF_OPTIONS}).promise;
 const out=await lib.PDFDocument.create(),[dest]=await out.copyPages(original,[0]);out.addPage(dest);
 const font=await out.embedFont(lib.StandardFonts.Helvetica);
 await addOCRLayer(out,dest,{view},{number:1,ocrText:'Paperwork searchable test'},font);
 const exported=await pdfjs.getDocument({data:await out.save(),...PDF_OPTIONS}).promise;
 try{const page=await exported.getPage(1);const content=await page.getTextContent();assert.ok(content.items.some(i=>i.str.includes('Paperwork searchable test')))}finally{await exported.destroy();await view.destroy()}
});

test('image-only redaction removes source text and metadata',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 const original=await lib.PDFDocument.create();original.setTitle('PRIVATE_METADATA');const p=original.addPage([200,200]);p.drawText('PRIVATE_TEXT',{x:20,y:100,size:16});
 const view=await pdfjs.getDocument({data:await original.save(),...PDF_OPTIONS}).promise;
 const sources=new Map([['source',{view}]]);
 const document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>cb(new Blob([c.toBuffer('image/png')]));return c}};
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({}));
 const bytes=await fn([{p:{source:'source',number:1,w:200,h:200,extra:0,marks:[{type:'redact'}]},scale:1,w:200,h:200,regions:[{x:10,y:70,w:180,h:60}]}]);
 const exported=await pdfjs.getDocument({data:bytes.slice(),...PDF_OPTIONS}).promise;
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
 const view=await pdfjs.getDocument({data:bytes.slice(),...PDF_OPTIONS}).promise;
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

test('redacted copy flattens every page and drops forms, attachments, annotations and source metadata',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 const original=await lib.PDFDocument.create();
 original.setTitle('PRIVATE_SOURCE_TITLE');original.setAuthor('PRIVATE_SOURCE_AUTHOR');
 const first=original.addPage([200,200]);
 first.drawText('PRIVATE_PAGE_ONE_TEXT',{x:20,y:100,size:16});
 const sourceImage=createCanvas(12,12),imageContext=sourceImage.getContext('2d');
 imageContext.fillStyle='#00ff00';imageContext.fillRect(0,0,12,12);
 const image=await original.embedPng(sourceImage.toBuffer('image/png'));
 first.drawImage(image,{x:130,y:130,width:12,height:12});
 const second=original.addPage([300,200]);
 second.drawRectangle({x:0,y:0,width:300,height:200,color:lib.rgb(0,1,0)});
 second.setCropBox(20,10,180,120);second.setRotation(lib.degrees(90));
 second.drawText('PRIVATE_PAGE_TWO_TEXT',{x:40,y:80,size:14});
 const form=original.getForm(),field=form.createTextField('PRIVATE_FORM_FIELD');
 field.setText('PRIVATE_FORM_VALUE');field.addToPage(first,{x:20,y:20,width:100,height:20});
 await original.attach(Buffer.from('PRIVATE_ATTACHMENT_PAYLOAD_123'),'private.txt',{mimeType:'text/plain'});
 const sourceBytes=await original.save();
 const view=await pdfjs.getDocument({data:sourceBytes,...PDF_OPTIONS}).promise;
 const source='multi-page-source',sources=new Map([[source,{view}]]);
 const document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>cb(new Blob([c.toBuffer('image/png')]));return c}};
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({}));
 const pages=[];
 for(let n=1;n<=view.numPages;n++){
  const page=await view.getPage(n),viewport=page.getViewport({scale:1});
  const regions=n===1?[{x:10,y:70,w:180,h:60}]:[{x:20,y:30,w:40,h:40}];
  pages.push({p:{source,number:n,w:viewport.width,h:viewport.height,extra:0,marks:regions.map(r=>({type:'redact',...r}))},
    scale:1,w:Math.ceil(viewport.width),h:Math.ceil(viewport.height),regions});
 }
 const bytes=await fn(pages),exported=await pdfjs.getDocument({data:bytes.slice(),...PDF_OPTIONS}).promise;
 try{
  assert.equal(exported.numPages,2);
  for(let n=1;n<=2;n++){
   const page=await exported.getPage(n);
   assert.equal((await page.getTextContent()).items.length,0);
   assert.equal((await page.getAnnotations()).length,0);
  }
  assert.equal((await exported.getMetadata()).info.Title,'Redacted copy');
  const output=await lib.PDFDocument.load(bytes);
  assert.equal(output.getForm().getFields().length,0);
  assert.equal(output.catalog.lookup(lib.PDFName.of('Names')),undefined);
  assert.equal(output.getPageCount(),2);
  // Each flattened page must contain only its newly rendered page image. In particular,
  // the source page's independently embedded image must not survive as a separate XObject.
  for(const page of output.getPages()){
   const resources=page.node.Resources();
   const xObjects=resources?.lookup(lib.PDFName.of('XObject'),lib.PDFDict);
   assert.ok(xObjects,'flattened page must have an image resource');
   const entries=xObjects.entries();
   assert.equal(entries.length,1,'redacted pages must not retain source image objects');
   const imageObject=output.context.lookup(entries[0][1]);
   assert.ok(imageObject instanceof lib.PDFRawStream,'flattened XObject must be an image stream');
   assert.equal(imageObject.dict.get(lib.PDFName.of('Subtype'))?.toString(),'/Image');
  }
  assert.ok(!Buffer.from(bytes).includes(Buffer.from('PRIVATE_ATTACHMENT_PAYLOAD_123')));
  async function renderedPixels(n){
   const page=await exported.getPage(n),viewport=page.getViewport({scale:1});
   const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
   await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   return {viewport,pixel:(x,y)=>Array.from(canvas.getContext('2d').getImageData(x,y,1,1).data)};
  }
  const firstPixels=await renderedPixels(1),secondPixels=await renderedPixels(2);
  assert.deepEqual(firstPixels.pixel(50,100),[0,0,0,255]);
  assert.deepEqual(secondPixels.pixel(40,50),[0,0,0,255]);
  assert.ok(secondPixels.pixel(90,50)[1]>220,'unmarked pixels on the rotated/cropped page remain visible');
  assert.ok(Math.abs(secondPixels.viewport.width-120)<.01);
  assert.ok(Math.abs(secondPixels.viewport.height-180)<.01);
 }finally{await exported.destroy();await view.destroy()}
});

test('redacted export cancellation stops an in-flight page render before encoding',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 let encoded=false,renderCancelled=false;
 const document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>{encoded=true;cb(new Blob([c.toBuffer('image/png')]))};return c}};
 const page={getViewport:()=>({width:20,height:20}),render(){let reject;const promise=new Promise((_,r)=>{reject=r});return {promise,cancel(){renderCancelled=true;reject(new DOMException('cancelled','AbortError'))}}}};
 const sources=new Map([['cancel-source',{view:{getPage:async()=>page}}]]);
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({redactStatus:{textContent:''}}));
 const controller=new AbortController();
 const plan=[{p:{source:'cancel-source',number:1,w:20,h:20,extra:0,marks:[{type:'redact'}]},scale:1,w:20,h:20,regions:[{x:1,y:1,w:5,h:5}]}];
 const pending=fn(plan,controller.signal);await new Promise(resolve=>setImmediate(resolve));controller.abort();
 await assert.rejects(pending,{name:'AbortError'});
 assert.equal(renderCancelled,true);assert.equal(encoded,false);
});


const makeRedactionPlan=new Function('pages','hasRedactions',
 html.slice(html.indexOf('function redactionPlan'),html.indexOf("$('redactExport').onclick"))+';return redactionPlan');

test('redaction plan keeps rounded canvases within per-page and aggregate pixel budgets',()=>{
 const page=()=>({w:14400,h:14400,marks:[{type:'redact',x:1,y:1,w:2,h:2}]});
 const plan=makeRedactionPlan(Array.from({length:8},page),()=>true)();
 assert.equal(plan.length,8);
 let total=0;
 for(const item of plan){const count=item.w*item.h;assert.ok(count<=4_000_000);total+=count}
 assert.ok(total<=32_000_000);
 assert.throws(()=>makeRedactionPlan(Array.from({length:9},page),()=>true)(),/32-megapixel/);
});

test('redaction plan rejects excessive page counts and invalid mask geometry',()=>{
 const page={w:10,h:10,marks:[{type:'redact',x:1,y:1,w:2,h:2}]};
 assert.throws(()=>makeRedactionPlan(Array.from({length:41},()=>page),()=>true)(),/at most 40 pages/);
 assert.throws(()=>makeRedactionPlan([{...page,w:14401}],()=>true)(),/Unsupported page dimensions/);
 assert.throws(()=>makeRedactionPlan([{...page,marks:[{type:'redact',x:10,y:9,w:2,h:2}]}],()=>true)(),/outside its page/);
});


test('redaction plan lowers scale when ceil rounding exceeds the per-page pixel budget',()=>{
 const page={w:89,h:14350,marks:[{type:'redact',x:1,y:1,w:2,h:2}]};
 const [item]=makeRedactionPlan([page],()=>true)();
 assert.ok(item.scale<2.5);
 assert.equal(item.w,Math.ceil(page.w*item.scale));
 assert.equal(item.h,Math.ceil(page.h*item.scale));
 assert.ok(item.w*item.h<=4_000_000);
});

test('redaction plan rejects non-finite, empty, and fully off-page mask geometry',()=>{
 const invalid=[
  {x:NaN,y:1,w:2,h:2},
  {x:1,y:Infinity,w:2,h:2},
  {x:1,y:1,w:0,h:2},
  {x:1,y:1,w:2,h:-1},
  {x:10,y:1,w:2,h:2},
  {x:1,y:10,w:2,h:2},
  {x:-3,y:1,w:2,h:2},
  {x:1,y:-3,w:2,h:2}
 ];
 for(const mark of invalid){
  const page={w:10,h:10,marks:[{type:'redact',...mark}]};
  assert.throws(()=>makeRedactionPlan([page],()=>true)(),/outside its page/,JSON.stringify(mark));
 }
 // A mask crossing the page boundary is valid and is clipped during rendering.
 const partial={w:10,h:10,marks:[{type:'redact',x:-1,y:1,w:3,h:2}]};
 assert.equal(makeRedactionPlan([partial],()=>true)()[0].regions.length,1);
});


const rollbackCancelledMove=new Function('clone',html.slice(html.indexOf('function rollbackCancelledMove'),html.indexOf('function endGesture'))+';return rollbackCancelledMove')((value)=>JSON.parse(JSON.stringify(value)));
test('cancelled annotation move restores its original geometry',()=>{
 const mark={type:'redact',x:40,y:50,w:80,h:90};
 const original={...mark};
 mark.x+=120;mark.y-=20;
 rollbackCancelledMove({move:true,changed:true,mark,original});
 assert.deepEqual(mark,original);
});
test('cancelled annotation draft or untouched selection does not mutate a mark',()=>{
 const mark={type:'redact',x:4,y:5,w:6,h:7};
 rollbackCancelledMove({move:false,changed:false,mark,original:{...mark,x:99}});
 assert.deepEqual(mark,{type:'redact',x:4,y:5,w:6,h:7});
});


test('redacted export render failure aborts before image encoding',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 let encoded=false;
 const document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>{encoded=true;cb(new Blob([c.toBuffer('image/png')]))};return c}};
 const page={getViewport:()=>({width:20,height:20}),render(){return {promise:Promise.reject(new Error('synthetic page render failure')),cancel(){}}}};
 const sources=new Map([['failed-render-source',{view:{getPage:async()=>page}}]]);
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({redactStatus:{textContent:''}}));
 const plan=[{p:{source:'failed-render-source',number:1,w:20,h:20,extra:0,marks:[{type:'redact'}]},scale:1,w:20,h:20,regions:[{x:1,y:1,w:5,h:5}]}];
 await assert.rejects(fn(plan),/synthetic page render failure/);
 assert.equal(encoded,false,'a failed render must never reach PNG encoding');
});


const historyFns=new Function('clone','pages','current','history','future','busy','controls','refresh',
 html.slice(html.indexOf('function checkpoint()'),html.indexOf('function setTool('))+
 ';return {checkpoint,restore,getCurrent:()=>current,setCurrent:value=>{current=value},getPages:()=>pages,getFuture:()=>future}');
test('redaction marks survive undo and redo without mutating saved history',()=>{
 const clone=value=>JSON.parse(JSON.stringify(value));
 let pages=[{id:'page-1',marks:[]}],current=0,busy=false;
 const history=[],future=[];let refreshes=0;
 const controls=()=>{},refresh=()=>{refreshes++};
 const state=historyFns(clone,pages,current,history,future,busy,controls,refresh),{checkpoint,restore}=state;
 checkpoint();
 pages[0].marks.push({id:'mask-1',type:'redact',x:10,y:20,w:30,h:40});
 restore(history,future);pages=state.getPages();
 assert.deepEqual(pages[0].marks,[]);
 assert.equal(history.length,0);
 assert.equal(future.length,1);
 restore(future,history);pages=state.getPages();
 assert.deepEqual(pages[0].marks,[{id:'mask-1',type:'redact',x:10,y:20,w:30,h:40}]);
 assert.equal(history.length,1);
 assert.equal(future.length,0);
 assert.equal(refreshes,2);
});
test('a new redaction edit after undo clears the redo branch',()=>{
 const clone=value=>JSON.parse(JSON.stringify(value));
 let pages=[{id:'page-1',marks:[]}],current=0,busy=false;
 const history=[],future=[];const controls=()=>{},refresh=()=>{};
 const state=historyFns(clone,pages,current,history,future,busy,controls,refresh),{checkpoint,restore}=state;
 checkpoint();pages[0].marks.push({id:'first',type:'redact',x:1,y:1,w:2,h:2});
 restore(history,future);pages=state.getPages();
 checkpoint();pages[0].marks.push({id:'replacement',type:'redact',x:5,y:5,w:3,h:3});
 assert.equal(state.getFuture().length,0);
 restore(state.getFuture(),history);pages=state.getPages();
 assert.deepEqual(pages[0].marks,[{id:'replacement',type:'redact',x:5,y:5,w:3,h:3}]);
});

test('redacted export cancellation while loading a source page prevents rendering',async()=>{
 let resolvePage,renderCalls=0;
 const page={getViewport:()=>({width:20,height:20}),render(){renderCalls++;return {promise:Promise.resolve(),cancel(){}}}};
 const sources=new Map([['loading-source',{view:{getPage:()=>new Promise(resolve=>{resolvePage=resolve})}}]]);
 const document={createElement(){throw new Error('canvas must not be allocated after cancellation')}}; 
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('cancelRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({redactStatus:{textContent:''}}));
 const controller=new AbortController();
 const plan=[{p:{source:'loading-source',number:1,w:20,h:20,extra:0,marks:[{type:'redact'}]},scale:1,w:20,h:20,regions:[{x:1,y:1,w:5,h:5}]}];
 const pending=fn(plan,controller.signal);
 await new Promise(resolve=>setImmediate(resolve));
 controller.abort();
 resolvePage(page);
 await assert.rejects(pending,{name:'AbortError'});
 assert.equal(renderCalls,0,'cancelled source pages must never start rendering');
});

test('redacted export fails closed when a later page cannot render',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 let encodedPages=0,renderedPages=0;
 const makePage=(fails=false)=>({
  getViewport:()=>({width:20,height:20}),
  render(){
   renderedPages++;
   return {promise:fails?Promise.reject(new Error('synthetic second-page render failure')):Promise.resolve(),cancel(){}};
  }
 });
 const sources=new Map([['two-page-source',{view:{getPage:async number=>makePage(number===2)}}]]);
 const document={createElement(){
  const canvas=createCanvas(1,1);
  return {
   set width(value){canvas.width=value},get width(){return canvas.width},
   set height(value){canvas.height=value},get height(){return canvas.height},
   getContext:(...args)=>canvas.getContext(...args),
   toBlob(callback){encodedPages++;callback(new Blob([canvas.toBuffer('image/png')]))}
  };
 }};
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({redactStatus:{textContent:''}}));
 const plan=[1,2].map(number=>({p:{source:'two-page-source',number,w:20,h:20,extra:0,marks:[{type:'redact'}]},
  scale:1,w:20,h:20,regions:[{x:1,y:1,w:5,h:5}]}));
 await assert.rejects(fn(plan),/synthetic second-page render failure/);
 assert.equal(renderedPages,2);
 assert.equal(encodedPages,1,'the first page may be prepared internally, but no partial PDF bytes are returned or downloaded');
});


test('redacted export clips a partially off-page mask while keeping adjacent pixels untouched',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 const original=await lib.PDFDocument.create();original.addPage([20,20]);
 const view=await pdfjs.getDocument({data:await original.save(),...PDF_OPTIONS}).promise;
 const source='clipped-mask-source',sources=new Map([[source,{view}]]);
 const document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>cb(new Blob([c.toBuffer('image/png')]));return c}};
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({redactStatus:{textContent:''}}));
 const plan=[{p:{source,number:1,w:20,h:20,extra:0,marks:[{type:'redact',x:-1,y:1,w:3,h:2}]},
  scale:2.5,w:50,h:50,regions:[{x:-1,y:1,w:3,h:2}]}];
 const bytes=await fn(plan),output=await pdfjs.getDocument({data:bytes.slice(),...PDF_OPTIONS}).promise;
 try{
  const page=await output.getPage(1),viewport=page.getViewport({scale:1}),canvas=createCanvas(20,20);
  await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
  const pixel=(x,y)=>Array.from(canvas.getContext('2d').getImageData(x,y,1,1).data);
  assert.deepEqual(pixel(0,2),[0,0,0,255],'the portion of the mask inside the left page edge remains opaque black');
  assert.deepEqual(pixel(4,2),[255,255,255,255],'pixels immediately outside the clipped mask remain unchanged');
  assert.deepEqual(pixel(0,8),[255,255,255,255],'the mask does not spill beyond its vertical bounds');
 }finally{await output.destroy();await view.destroy()}
});

test('redacted export clips masks at the right, top and bottom page edges',async()=>{
 const {createCanvas}=await import('@napi-rs/canvas');
 const original=await lib.PDFDocument.create();original.addPage([20,20]);
 const view=await pdfjs.getDocument({data:await original.save(),...PDF_OPTIONS}).promise;
 const source='other-edge-mask-source',sources=new Map([[source,{view}]]);
 const document={createElement(){const c=createCanvas(1,1);c.toBlob=cb=>cb(new Blob([c.toBuffer('image/png')]));return c}};
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(lib,sources,document,()=>({redactStatus:{textContent:''}}));
 const marks=[{type:'redact',x:18,y:1,w:3,h:2},{type:'redact',x:1,y:-1,w:2,h:3},{type:'redact',x:1,y:18,w:2,h:3}];
 const plan=[{p:{source,number:1,w:20,h:20,extra:0,marks},scale:2.5,w:50,h:50,regions:marks}];
 const bytes=await fn(plan),output=await pdfjs.getDocument({data:bytes.slice(),...PDF_OPTIONS}).promise;
 try{
  const page=await output.getPage(1),viewport=page.getViewport({scale:1}),canvas=createCanvas(20,20);
  await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
  const pixel=(x,y)=>Array.from(canvas.getContext('2d').getImageData(x,y,1,1).data);
  assert.deepEqual(pixel(19,2),[0,0,0,255],'right-edge mask remains opaque');
  assert.deepEqual(pixel(15,2),[255,255,255,255],'right-edge neighbors remain unchanged');
  assert.deepEqual(pixel(2,0),[0,0,0,255],'top-edge mask remains opaque');
  assert.deepEqual(pixel(2,4),[255,255,255,255],'top-edge neighbors remain unchanged');
  assert.deepEqual(pixel(2,19),[0,0,0,255],'bottom-edge mask remains opaque');
  assert.deepEqual(pixel(2,15),[255,255,255,255],'bottom-edge neighbors remain unchanged');
 }finally{await output.destroy();await view.destroy()}
});


test('redacted export cancellation during PNG encoding prevents page embedding',async()=>{
 let finishEncoding,encodingStarted=false,embedded=false;
 const page={getViewport:()=>({width:20,height:20}),render:()=>({promise:Promise.resolve(),cancel(){}})};
 const sources=new Map([['encoding-source',{view:{getPage:async()=>page}}]]);
 const canvas={width:0,height:0,getContext:()=>({fillRect(){}}),
  toBlob(callback){encodingStarted=true;finishEncoding=()=>callback(new Blob([Uint8Array.of(1,2,3)]));}};
 const document={createElement:()=>canvas};
 const output={setTitle(){},setAuthor(){},setSubject(){},setKeywords(){},setCreator(){},setProducer(){},
  async embedPng(){embedded=true;throw Error('must not embed after cancellation')}};
 const isolatedLib={...lib,PDFDocument:{create:async()=>output}};
 const build=html.slice(html.indexOf('async function buildRedactedPDF'),html.indexOf("$('downloadRedacted').onclick"));
 const fn=new Function('lib','sources','document','$',build+';return buildRedactedPDF')(isolatedLib,sources,document,()=>({redactStatus:{textContent:''}}));
 const controller=new AbortController();
 const plan=[{p:{source:'encoding-source',number:1,w:20,h:20,extra:0,marks:[{type:'redact'}]},
  scale:1,w:20,h:20,regions:[{x:1,y:1,w:5,h:5}]}];
 const pending=fn(plan,controller.signal);
 while(!encodingStarted)await new Promise(resolve=>setImmediate(resolve));
 controller.abort();
 finishEncoding();
 await assert.rejects(pending,{name:'AbortError'});
 assert.equal(embedded,false,'cancelled PNG data must not be embedded in the output PDF');
});
