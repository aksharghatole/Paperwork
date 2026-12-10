const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
test('local English OCR recognizes synthetic text', {timeout:120000}, async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:8765/');
 const result=await page.evaluate(async()=>{
 const root=new URL('./vendor/ocr/',location.href);
 const library=await import(new URL('tesseract.esm.min.js',root).href);
 const createWorker=library.createWorker||library.default?.createWorker||library.default;
 if(typeof createWorker!=='function')throw Error('Unexpected OCR module exports: '+Object.keys(library).join(', '));
 const worker=await createWorker('eng',1,{workerPath:new URL('worker.min.js',root).href,corePath:new URL('tesseract-core-lstm.wasm.js',root).href,langPath:root.href,lstmOnly:true,workerBlobURL:false,cacheMethod:'none'});
 try{const canvas=document.createElement('canvas');canvas.width=900;canvas.height=180;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,900,180);ctx.fillStyle='black';ctx.font='bold 64px Arial';ctx.fillText('PAPERWORK TEST',30,110);return (await worker.recognize(canvas)).data.text}finally{await worker.terminate()}
 });
 assert.match(result,/PAPERWORK\s+TEST/i);
 }finally{await browser.close()}
});
