const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
test('module syntax',()=>{new vm.Script('(async()=>{'+script+'\n})')});
const plan=script.slice(script.indexOf('function redactionPlan(){'),script.indexOf("$('redactExport').onclick"));
function run(pages){return vm.runInNewContext(plan+'\nredactionPlan()', {pages,hasRedactions:()=>pages.some(p=>p.marks.some(m=>m.type==='redact'))})}
const page={w:600,h:800,marks:[{type:'redact',x:10,y:10,w:40,h:20}]};
test('valid redaction plan',()=>assert.equal(run([page])[0].regions.length,1));
test('reject empty and outside regions',()=>{assert.throws(()=>run([{...page,marks:[]}]),/at least one/);assert.throws(()=>run([{...page,marks:[{...page.marks[0],x:700}]}]),/outside/)});
test('reject oversized documents',()=>assert.throws(()=>run(Array(41).fill(page)),/40 pages/));
test('ordinary save checks redactions before export',()=>assert.match(script,/async function save\(list,name\)\{if\(hasRedactions\(\)\)/));

const range=script.slice(script.indexOf('function parsePageRange'),script.indexOf('const workspaceTools='));
test('page ranges preserve order and deduplicate',()=>assert.deepEqual(Array.from(vm.runInNewContext(range+"\nparsePageRange('3,1-3',5)")),[2,0,1]));
test('invalid ranges rejected',()=>assert.throws(()=>vm.runInNewContext(range+"\nparsePageRange('5-2',5)"),/ascend/));

const batch=script.slice(script.indexOf('function batchSelection(){'),script.indexOf('function batchControls(){'));
function selectBatch(value,total){return vm.runInNewContext(range+batch+'\nbatchSelection()', {pages:Array(total),$:()=>({value})})}
test('batch OCR accepts ordered unique pages',()=>assert.deepEqual(Array.from(selectBatch('4,1-3,4',10)),[3,0,1,2]));
test('batch OCR rejects more than eight pages',()=>assert.throws(()=>selectBatch('1-9',10),/at most 8/));
test('batch OCR rejects nonexistent pages',()=>assert.throws(()=>selectBatch('11',10),/within/));
test('batch OCR validates all approved rows before atomic checkpoint',()=>{
 const apply=script.slice(script.indexOf("$('applyBatchOCR').onclick="),script.indexOf('const redactDialog='));
 assert.ok(apply.includes('changes.push'));
 assert.ok(apply.indexOf('changes.push')<apply.indexOf('checkpoint();'));
 assert.match(apply,/if\(batchRunning\|\|busy\|\|hasRedactions\(\)\)return/);
});

const wordValidation=script.slice(script.indexOf('function validateWordFile('),script.indexOf('function updateWordChoice('));
const validateWord=vm.runInNewContext(wordValidation+'\nvalidateWordFile');
test('conversion accepts supported nonempty documents only',()=>{
 for(const ext of ['docx','doc','odt','rtf','txt'])assert.equal(validateWord({name:'test.'+ext,size:100}),'');
 assert.ok(validateWord({name:'test.exe',size:100}));
 assert.ok(validateWord({name:'test.docx',size:0}));
 assert.ok(validateWord({name:'test.docx',size:20*1024*1024+1}));
});
const responseReader=script.slice(script.indexOf('async function readConvertedPDF('),script.indexOf("$('directConvert').onclick="));
const readConverted=vm.runInNewContext('const MAX_CONVERT_RESULT=64*1024*1024;'+responseReader+'\nreadConvertedPDF',{Blob,TextDecoder});
test('conversion response validates PDF signature and content type',async()=>{
 const response=(body,type='application/pdf',headers={})=>new Response(body,{headers:{'content-type':type,...headers}});
 assert.equal((await readConverted(response('%PDF-1.7'))).size,8);
 await assert.rejects(readConverted(response('not PDF')),/not a PDF/);
 await assert.rejects(readConverted(response('%PDF-1.7','text/html')),/did not return a PDF/);
 await assert.rejects(readConverted(response('%PDF-1.7','application/pdf',{'content-length':'67108865'})),/exceeds/);
});
test('direct conversion checks capability before upload',()=>{
 const direct=script.slice(script.indexOf("$('directConvert').onclick="),script.indexOf("$('closeConvert').onclick="));
 assert.ok(direct.indexOf('paperwork_direct_conversion')<direct.indexOf("method:'POST'"));
});

test('batch OCR final-page failure preserves reviewed rows and reports retry',async()=>{
 const handler=script.slice(script.indexOf("$('startBatchOCR').onclick="),script.indexOf("$('applyBatchOCR').onclick="));
 const button={},status={},rows=[];
 let calls=0,terminated=0;
 const page={getTextContent:async()=>({items:[]}),getViewport:()=>({width:100,height:100}),render:()=>({promise:Promise.resolve()})};
 const ctx={busy:false,batchRunning:false,ready:true,batchStop:false,batchRows:rows,
 pages:[{marks:[],source:1,number:1},{marks:[],source:1,number:2}],
 sources:new Map([[1,{view:{getPage:async()=>page}}]]),
 $:id=>id==='startBatchOCR'?button:status,batchSelection:()=>[0,1],
 controls:()=>{},batchControls:()=>{},document:{createElement:()=>({getContext:()=>({})})},
 createPDFOCRWorker:async()=>({recognize:async()=>{if(++calls===2)throw Error('synthetic failure');return {data:{text:'Reviewed text'}}},terminate:async()=>{terminated++}}),
 batchResult:(index,p,message,text,retryable=false)=>ctx.batchRows.push({index,input:text?{value:text}:null,retryable,box:{remove(){}}})};
 vm.runInNewContext(handler,ctx);
 await button.onclick();
 assert.match(status.textContent,/^Recognition failed\. Retry unfinished pages\. 1 pages ready/);
 assert.equal(ctx.batchRows[0].input.value,'Reviewed text');
 assert.equal(terminated,1);
 assert.equal(ctx.busy,false);
 await button.onclick();
 assert.equal(calls,3);
 assert.equal(ctx.batchRows.length,2);
 assert.match(status.textContent,/^Batch complete\. 2 pages ready/);
});

test('batch OCR cancellation retains a completed final page and does not repeat recognition',async()=>{
 const handler=script.slice(script.indexOf("$('startBatchOCR').onclick="),script.indexOf("$('applyBatchOCR').onclick="));
 const button={},status={},rows=[];
 let calls=0,terminated=0;
 const page={getTextContent:async()=>({items:[]}),getViewport:()=>({width:100,height:100}),render:()=>({promise:Promise.resolve()})};
 const ctx={busy:false,batchRunning:false,ready:true,batchStop:false,batchRows:rows,
 pages:[{marks:[],source:1,number:1},{marks:[],source:1,number:2}],
 sources:new Map([[1,{view:{getPage:async()=>page}}]]),
 $:id=>id==='startBatchOCR'?button:status,batchSelection:()=>[0,1],
 controls:()=>{},batchControls:()=>{},document:{createElement:()=>({getContext:()=>({})})},
 createPDFOCRWorker:async()=>({recognize:async()=>{if(++calls===2)ctx.batchStop=true;return {data:{text:'Reviewed text'}}},terminate:async()=>{terminated++}}),
 batchResult:(index,p,message,text,retryable=false)=>ctx.batchRows.push({index,input:text?{value:text}:null,retryable,box:{remove(){}}})};
 vm.runInNewContext(handler,ctx);
 await button.onclick();
 assert.match(status.textContent,/^Stopped\. 2 pages ready/);
 assert.equal(ctx.batchRows.length,2);
 assert.equal(ctx.batchRows[0].input.value,'Reviewed text');
 assert.equal(terminated,1);
 assert.equal(ctx.busy,false);
 await button.onclick();
 assert.equal(calls,2);
 assert.equal(ctx.batchRows.length,2);
 assert.match(status.textContent,/^Stopped\. 2 pages ready/);
});

test('batch OCR cancellation during inspection does not create review rows',async()=>{
 const handler=script.slice(script.indexOf("$('startBatchOCR').onclick="),script.indexOf("$('applyBatchOCR').onclick="));
 for(const stage of ['load','text']){
  const button={},status={};
  let inspected=0,workers=0;
  const page={getTextContent:async()=>{inspected++;ctx.batchStop=true;return {items:[{str:'Existing text'}]}}};
  const ctx={busy:false,batchRunning:false,ready:true,batchStop:false,batchRows:[],
   pages:[{marks:[],source:1,number:1}],
   sources:new Map([[1,{view:{getPage:async()=>{if(stage==='load')ctx.batchStop=true;return page}}}]]),
   $:id=>id==='startBatchOCR'?button:status,batchSelection:()=>[0],
   controls:()=>{},batchControls:()=>{},
   createPDFOCRWorker:async()=>{workers++;throw Error('Unexpected OCR worker')},
   batchResult:()=>ctx.batchRows.push({})};
  vm.runInNewContext(handler,ctx);
  await button.onclick();
  assert.equal(inspected,stage==='load'?0:1);
  assert.equal(workers,0);
  assert.equal(ctx.batchRows.length,0);
  assert.equal(ctx.busy,false);
  assert.match(status.textContent,/^Stopped\. 0 pages ready/);
 }
});


test('batch retry preserves edited approvals and terminal skips and retries failure with fresh worker',async()=>{
 const handler=script.slice(script.indexOf("$('startBatchOCR').onclick="),script.indexOf("$('applyBatchOCR').onclick="));
 const button={},status={},seen=[],workers=[];let attempt=0,removed=0;
 const approved={index:0,input:{value:'Corrected transcription'},approve:{checked:true},box:{remove(){assert.fail('review removed')}}};
 const skipped={index:1,input:null,box:{remove(){assert.fail('skip removed')}}};
 const failed={index:2,retryable:true,input:null,box:{remove(){removed++}}};
 const page={getTextContent:async()=>({items:[]}),getViewport:()=>({width:100,height:100}),render:()=>({promise:Promise.resolve()})};
 const ctx={busy:false,batchRunning:false,ready:true,batchStop:false,batchRows:[approved,skipped,failed],
  pages:[1,2,3].map(number=>({marks:[],source:1,number})),
  sources:new Map([[1,{view:{getPage:async n=>{seen.push(n);return page}}}]]),
  $:id=>id==='startBatchOCR'?button:status,batchSelection:()=>[0,1,2],
  controls:()=>{},batchControls:()=>{},document:{createElement:()=>({getContext:()=>({})})},
  createPDFOCRWorker:async()=>{const worker={terminated:0,recognize:async()=>{if(++attempt===1)throw Error('synthetic failure');return {data:{text:'New transcription'}}},terminate:async()=>{worker.terminated++}};workers.push(worker);return worker},
  batchResult:(index,p,message,text,retryable=false)=>ctx.batchRows.push({index,input:text===null?null:{value:text},retryable,box:{remove(){removed++}}})};
 vm.runInNewContext(handler,ctx);
 await button.onclick();
 assert.match(status.textContent,/1 pages ready/);
 assert.equal(ctx.batchRows[0],approved);
 assert.equal(ctx.batchRows[1],skipped);
 assert.equal(approved.approve.checked,true);
 assert.equal(approved.input.value,'Corrected transcription');
 await button.onclick();
 assert.deepEqual(seen,[3,3]);
 assert.equal(removed,2);
 assert.equal(workers.length,2);
 assert.deepEqual(workers.map(w=>w.terminated),[1,1]);
 assert.match(status.textContent,/2 pages ready/);
 assert.equal(ctx.batchRows[2].input.value,'New transcription');
 await button.onclick();
 assert.deepEqual(seen,[3,3]);
});

test('review rows cannot be silently discarded by range edits or Escape',()=>{
 const controls=script.slice(script.indexOf('const batchDialog='),script.indexOf('function batchResult('));
 const elements=new Map(),listeners={};let clears=0,focuses=0;
 const $=id=>{if(!elements.has(id))elements.set(id,{value:'1-3',addEventListener:(event,callback)=>{listeners[event]=callback},replaceChildren:()=>{clears++},focus:()=>{focuses++}});return elements.get(id)};
 const ctx={pages:[{},{},{}],$,parsePageRange:value=>{if(value!=='1-3')throw Error('Invalid');return [0,1,2]}};
 vm.runInNewContext(controls,ctx);
 vm.runInNewContext("batchRows=[{index:0,input:{value:'Corrected'},approve:{checked:true}}];batchControls()",ctx);
 assert.equal($('batchOCRRange').disabled,true);
 assert.equal($('resetBatchOCR').disabled,false);
 assert.equal($('startBatchOCR').textContent,'Retry unfinished pages');
 $('batchOCRRange').oninput();
 assert.equal(clears,0);
 let prevented=false;
 listeners.cancel({preventDefault(){prevented=true}});
 assert.equal(prevented,true);
 assert.match($('batchOCRStatus').textContent,/Review results are kept/);
 assert.equal(vm.runInNewContext('batchRows[0].approve.checked',ctx),true);
 $('resetBatchOCR').onclick();
 assert.equal(clears,1);
 assert.equal(focuses,1);
 assert.equal($('batchOCRRange').disabled,false);
 assert.equal($('applyBatchOCR').disabled,true);
 assert.equal($('startBatchOCR').textContent,'Recognize selected pages');
});

test('batch apply exports only approved edits with one undo checkpoint',async()=>{
 const handler=script.slice(script.indexOf("$('applyBatchOCR').onclick="),script.indexOf('const redactDialog='));
 const button={},status={},pages=[{id:1,source:1,number:1,marks:[]},{id:2,source:1,number:2,marks:[]}];
 let checkpoints=0,closed=0;
 const rows=pages.map((p,index)=>({index,id:p.id,source:p.source,number:p.number,approve:{checked:index===0},input:{value:index===0?'Reviewed correction':'Unapproved OCR'}}));
 const ctx={pages,batchRows:rows,batchRunning:false,busy:false,hasRedactions:()=>false,
  $:id=>id==='applyBatchOCR'?button:status,batchControls(){},controls(){},
  lib:{PDFDocument:{create:async()=>({embedFont:async()=>({encodeText(){}})})},StandardFonts:{Helvetica:'Helvetica'}},
  normalizeOCRText:value=>[value],checkpoint(){checkpoints++},batchDialog:{close(){closed++}},status(){}};
 vm.runInNewContext(handler,ctx);
 await button.onclick();
 assert.equal(pages[0].ocrText,'Reviewed correction');
 assert.equal(pages[1].ocrText,undefined);
 assert.equal(checkpoints,1);
 assert.equal(closed,1);
 assert.equal(ctx.busy,false);
});

test('converted PDF response rejects invalid content lengths before streaming',async()=>{
 const source=script.slice(script.indexOf('async function readConvertedPDF('),script.indexOf("$('directConvert').onclick"));
 assert.ok(source.startsWith('async function readConvertedPDF('));
 const makeResponse=declared=>({ok:true,headers:{get(name){return name==='content-type'?'application/pdf':name==='content-length'?declared:null}},body:{getReader(){throw Error('stream should not be read')}}});
 const context=vm.createContext({MAX_CONVERT_RESULT:64*1024*1024,Blob,TextDecoder});
 vm.runInContext(source,context);
 for(const value of ['Infinity','NaN','-1','1.5','9007199254740993','',' ','1e3','0x10','1,2']){context.response=makeResponse(value);await assert.rejects(vm.runInContext('readConvertedPDF(response)',context),/invalid content length/);}
});


test('stopping during recognition retains the completed current page',async()=>{
 const handler=script.slice(script.indexOf("$('startBatchOCR').onclick="),script.indexOf("$('applyBatchOCR').onclick="));
 const button={},status={},seen=[];let terminated=0;
 const page={getTextContent:async()=>({items:[]}),getViewport:()=>({width:100,height:100}),render:()=>({promise:Promise.resolve()})};
 const ctx={busy:false,batchRunning:false,ready:true,batchStop:false,batchRows:[],pages:[1,2].map(number=>({marks:[],source:1,number})),
  sources:new Map([[1,{view:{getPage:async n=>{seen.push(n);return page}}}]]),
  $:id=>id==='startBatchOCR'?button:status,batchSelection:()=>[0,1],controls(){},batchControls(){},document:{createElement:()=>({getContext:()=>({})})},
  createPDFOCRWorker:async()=>({recognize:async()=>{ctx.batchStop=true;return {data:{text:'Finished page'}}},terminate:async()=>{terminated++}}),
  batchResult:(index,p,message,text)=>ctx.batchRows.push({index,input:{value:text}})};
 vm.runInNewContext(handler,ctx);await button.onclick();
 assert.deepEqual(seen,[1]);assert.equal(terminated,1);assert.equal(ctx.batchRows[0].input.value,'Finished page');
 assert.match(status.textContent,/^Stopped\. 1 pages ready/);assert.equal(ctx.busy,false);
});
