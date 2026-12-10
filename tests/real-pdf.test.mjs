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
