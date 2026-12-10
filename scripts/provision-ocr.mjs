import { mkdir, copyFile, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const root = 'vendor/ocr';
await mkdir(root,{recursive:true});
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
execFileSync(npm,['install','--no-save','--ignore-scripts','--no-audit','--no-fund','tesseract.js@5.1.1','tesseract.js-core@5.1.1','@tesseract.js-data/eng@1.0.0'],{stdio:'inherit',shell:process.platform==='win32'});
const assets = [
 ['tesseract.js/dist/tesseract.esm.min.js','tesseract.esm.min.js'],
 ['tesseract.js/dist/worker.min.js','worker.min.js'],
 ['tesseract.js-core/tesseract-core-lstm.wasm.js','tesseract-core-lstm.wasm.js'],
 ['tesseract.js-core/tesseract-core-lstm.wasm','tesseract-core-lstm.wasm'],
 ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz','eng.traineddata.gz']
];
for(const [source,name] of assets){
 const path=join('node_modules',source);
 if(!(await stat(path)).size)throw Error('Empty asset: '+source);
 await copyFile(path,join(root,name));
}
console.log('Local OCR assets ready.');
