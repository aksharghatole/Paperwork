const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
test('module syntax',()=>{new vm.Script(script.replace(/^\s*import .*$/gm,''))});
const plan=script.slice(script.indexOf('function redactionPlan(){'),script.indexOf("$('redactExport').onclick"));
function run(pages){return vm.runInNewContext(plan+'\nredactionPlan()', {pages,hasRedactions:()=>pages.some(p=>p.marks.some(m=>m.type==='redact'))})}
const page={w:600,h:800,marks:[{type:'redact',x:10,y:10,w:40,h:20}]};
test('valid redaction plan',()=>assert.equal(run([page])[0].regions.length,1));
test('reject empty and outside regions',()=>{assert.throws(()=>run([{...page,marks:[]}]),/at least one/);assert.throws(()=>run([{...page,marks:[{...page.marks[0],x:700}]}]),/outside/)});
test('reject oversized documents',()=>assert.throws(()=>run(Array(41).fill(page)),/40 pages/));
test('ordinary save checks redactions before export',()=>assert.match(script,/async function save\(list,name\)\{if\(hasRedactions\(\)\)/));
