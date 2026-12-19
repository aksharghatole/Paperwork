import {cropRect,fitPage,filterPixels,MAX_PAGES,MAX_EDGE,MAX_FILE,textLayerLines} from './core.mjs';
const $=id=>document.getElementById(id),make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node};
let pages=[],current=0,busy=false;
const embedded=window.parent!==window&&new URLSearchParams(location.search).get('embedded')==='paperwork'&&(()=>{try{const parentURL=new URL(document.referrer);return parentURL.origin===location.origin&&[new URL('../',location.href).pathname,new URL('../index.html',location.href).pathname].includes(parentURL.pathname)}catch{return false}})();
if(embedded){$('sendPaperwork').hidden=false;document.title='Paperwork — Scan pages';document.querySelector('header').hidden=true;document.querySelector('h1').textContent='Scan pages';}

const selected=()=>pages[current],edges=['left','top','right','bottom'],controls=['camera','files','clear','rotate','reset','apply','ocr','copy','text','pdf','sendPaperwork','jpeg','txt','size','searchable','mode','threshold',...edges];
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error)}
function update(){for(const id of controls)$(id).disabled=busy;$('threshold').disabled=busy||$('mode').value!=='ink';for(const b of $('pages').querySelectorAll('button'))b.disabled=busy||b.dataset.boundary==='true';const p=selected();for(const id of ['editor','recognition','exports'])$(id).hidden=!p;$('clear').disabled=busy||!p;$('copy').disabled=busy||!p?.text;$('txt').disabled=busy||!pages.some(p=>p.text.trim())}
function setBusy(value){busy=value;update()}
function processed(p,out=document.createElement('canvas')){
 const {x,y,w,h}=cropRect(p.source.width,p.source.height,p.crop),rot=p.rotation;
 out.width=rot%180?h:w;out.height=rot%180?w:h;
 const ctx=out.getContext('2d',{willReadFrequently:p.mode!=='color'});ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height);ctx.save();ctx.translate(out.width/2,out.height/2);ctx.rotate(rot*Math.PI/180);ctx.drawImage(p.source,x,y,w,h,-w/2,-h/2,w,h);ctx.restore();
 if(p.mode!=='color'){const data=ctx.getImageData(0,0,out.width,out.height);filterPixels(data.data,p.mode,p.threshold);ctx.putImageData(data,0,0)}
 return out;
}
function pageList(){const list=$('pages');list.replaceChildren();pages.forEach((p,i)=>{const card=make('div');card.className='page'+(i===current?' active':'');const choose=make('button','Page '+(i+1));choose.setAttribute('aria-pressed',String(i===current));choose.onclick=()=>{current=i;show()};const name=make('small',p.name.slice(0,36));const moves=make('div');moves.className='moves';for(const [label,delta] of [['↑',-1],['↓',1]]){const b=make('button',label);b.className='quiet';b.setAttribute('aria-label','Move page '+(i+1)+(delta<0?' earlier':' later'));b.dataset.boundary=String(i+delta<0||i+delta>=pages.length);b.onclick=()=>{const active=selected();[pages[i],pages[i+delta]]=[pages[i+delta],pages[i]];current=pages.indexOf(active);show()};moves.append(b)}const remove=make('button','Delete');remove.className='quiet';remove.setAttribute('aria-label','Delete page '+(i+1));remove.onclick=()=>{const active=selected();pages.splice(i,1);current=Math.max(0,pages.includes(active)?pages.indexOf(active):Math.min(i,pages.length-1));show();status('Page removed.')};moves.append(remove);card.append(choose,name,moves);list.append(card)})}
function show(){pageList();const p=selected();if(p){edges.forEach((id,i)=>$(id).value=String(p.crop[i]));$('mode').value=p.mode;$('threshold').value=String(p.threshold);$('text').value=p.text;processed(p,$('preview'))}else{$('preview').width=1;$('preview').height=1;$('text').value=''}update()}
async function addFiles(files){if(busy)return;setBusy(true);let added=0,errors=[];try{for(const file of files){if(pages.length>=MAX_PAGES){errors.push('Maximum eight pages reached');break}try{if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>MAX_FILE)throw Error('Use JPEG, PNG or WebP up to 15 MiB');const image=await createImageBitmap(file);try{if(image.width*image.height>50e6)throw Error('Image dimensions exceed limit');const ratio=Math.min(1,MAX_EDGE/Math.max(image.width,image.height));const source=document.createElement('canvas');source.width=Math.max(1,Math.round(image.width*ratio));source.height=Math.max(1,Math.round(image.height*ratio));const ctx=source.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,source.width,source.height);ctx.drawImage(image,0,0,source.width,source.height);pages.push({name:file.name,source,crop:[0,0,0,0],rotation:0,mode:'color',threshold:160,text:''});added++}finally{image.close()}}catch(e){errors.push(file.name+': '+e.message)}}if(added)current=pages.length-added;show();status('Added '+added+' page(s). '+errors.join(' · '),errors.length>0)}finally{setBusy(false)}}
for(const id of ['camera','files'])$(id).onchange=async e=>{const files=[...e.target.files];e.target.value='';if(files.length)await addFiles(files)};
$('clear').onclick=()=>{if(!pages.length||!confirm('Clear all pages and recognized text?'))return;pages=[];current=0;show();status('Document cleared.')};
function change(p,patch){const changed=Object.entries(patch).some(([key,value])=>Array.isArray(value)?value.some((edge,i)=>edge!==p[key][i]):value!==p[key]);if(!changed){show();status('No page changes. Reviewed text retained.');return}Object.assign(p,patch);p.text='';show();status('Page edits applied. Recognize text again if needed.')}
$('rotate').onclick=()=>{const p=selected();if(p)change(p,{rotation:(p.rotation+90)%360})};
$('reset').onclick=()=>{const p=selected();if(p)change(p,{crop:[0,0,0,0],rotation:0,mode:'color',threshold:160})};
$('mode').onchange=()=>{$('threshold').disabled=$('mode').value!=='ink'};
$('apply').onclick=()=>{const p=selected();if(!p)return;try{if(edges.some(id=>$(id).value===''||!$(id).validity.valid))throw Error('Enter valid crop values');const crop=edges.map(id=>Number($(id).value));cropRect(p.source.width,p.source.height,crop);change(p,{crop,mode:$('mode').value,threshold:Number($('threshold').value)})}catch(e){status(e.message,true)}};
$('text').oninput=()=>{if(selected()){selected().text=$('text').value;update()}};
const asset=name=>new URL('../vendor/ocr/'+name,location.href).href;
let ocrLibrary;
function loadOcrLibrary(){
 if(!ocrLibrary)ocrLibrary=import('../vendor/ocr/tesseract.esm.min.js').catch(error=>{ocrLibrary=null;throw error});
 return ocrLibrary;
}
$('ocr').onclick=async()=>{const p=selected();if(!p||busy)return;if(p.text.trim()&&!confirm('Recognize this page again? Existing reviewed text will be replaced if new text is found.')){status('Recognition cancelled. Reviewed text retained.');return}setBusy(true);let worker;try{status('Starting local English OCR…');const library=await loadOcrLibrary(),createWorker=library.createWorker||library.default?.createWorker||library.default;if(typeof createWorker!=='function')throw Error('OCR worker export unavailable ('+Object.keys(library).join(', ')+')');worker=await createWorker('eng',1,{workerPath:asset('worker.min.js'),corePath:asset('tesseract-core-lstm.wasm.js'),langPath:asset(''),lstmOnly:true,workerBlobURL:false,cacheMethod:'none',logger:m=>{if(typeof m.progress==='number')status(m.status+' · '+Math.round(m.progress*100)+'%')}});const {data}=await worker.recognize(processed(p));const recognized=data.text.trim();if(recognized){p.text=recognized;$('text').value=p.text;status('Recognition complete. Check text for errors.')}else{status(p.text?'No text recognized. Previous reviewed text retained.':'No text recognized. Try a clearer image.',true)}}catch(e){status('OCR failed: '+(typeof e?.message==='string'?e.message:String(e??'Unknown error')),true)}finally{if(worker)try{await worker.terminate()}catch{}setBusy(false)}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(selected().text);status('Recognized text copied.')}catch{status('Clipboard unavailable; select and copy the text manually.',true)}};
const blobOf=(canvas,type='image/jpeg',quality=.88)=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Image encoding failed')),type,quality));
function download(blob,name){const url=URL.createObjectURL(blob),a=make('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)}
$('jpeg').onclick=async()=>{if(busy||!selected())return;setBusy(true);try{download(await blobOf(processed(selected())),'pocketscan-page-'+(current+1)+'.jpg');status('Image exported.')}catch(e){status(e.message,true)}finally{setBusy(false)}};
$('txt').onclick=()=>{if(!busy)download(new Blob([pages.map((p,i)=>'--- Page '+(i+1)+' ---\n'+(p.text||'[No recognized text]')).join('\n\n')],{type:'text/plain;charset=utf-8'}),'pocketscan-text.txt')};
async function buildPDF(){
 const lib=await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.esm.min.js'),doc=await lib.PDFDocument.create(),searchable=$('searchable').checked;
 const lines=pages.map(p=>searchable?textLayerLines(p.text):[]),font=lines.some(row=>row.length)?await doc.embedFont(lib.StandardFonts.Helvetica):null;
 // Fail explicitly instead of silently dropping characters unsupported by the standard font.
 if(font){for(let i=0;i<lines.length;i++)for(const line of lines[i])try{font.encodeText(line)}catch{throw Error('Page '+(i+1)+' contains characters unsupported by the searchable font. Correct the text or disable the searchable layer.')}}
 for(let i=0;i<pages.length;i++){
  const canvas=processed(pages[i]),blob=await blobOf(canvas),image=await doc.embedJpg(await blob.arrayBuffer()),layout=fitPage(canvas.width,canvas.height,$('size').value),page=doc.addPage([layout.pageWidth,layout.pageHeight]);page.drawImage(image,{x:layout.x,y:layout.y,width:layout.w,height:layout.h});canvas.width=canvas.height=1;
  if(lines[i].length){
   const step=Math.min(14,layout.h/(lines[i].length+1));
   // A PDF text rendering mode of 3 is invisible but remains searchable/extractable.
   page.pushOperators(lib.pushGraphicsState(),lib.setTextRenderingMode(lib.TextRenderingMode.Invisible));
   for(let j=0;j<lines[i].length;j++){const line=lines[i][j],width=font.widthOfTextAtSize(line,1),size=Math.min(12,step*.8,layout.w/Math.max(width,1));page.drawText(line,{x:layout.x,y:layout.y+layout.h-(j+1)*step,size,font})}
   page.pushOperators(lib.popGraphicsState());
  }
 }
 return await doc.save();
}
$('pdf').onclick=async()=>{if(busy||!pages.length)return;setBusy(true);try{status('Building PDF locally…');download(new Blob([await buildPDF()],{type:'application/pdf'}),'pocketscan.pdf');status('PDF exported.')}catch(e){status('PDF export failed: '+e.message,true)}finally{setBusy(false)}};
let sending=false;
$('sendPaperwork').onclick=async()=>{
 if(!embedded||busy||!pages.length)return;setBusy(true);sending=true;
 try{status('Building scan locally…');const pdf=await buildPDF();if(pdf.byteLength>64*1024*1024)throw Error('Scan exceeds 64 MiB.');const bytes=pdf.buffer.slice(pdf.byteOffset,pdf.byteOffset+pdf.byteLength);status('Adding pages to Paperwork…');window.parent.postMessage({type:'paperwork:scan-pdf',bytes},location.origin,[bytes]);}
 catch(e){sending=false;setBusy(false);status('Could not send scan: '+e.message,true)}
};
window.addEventListener('message',e=>{
 if(!embedded||!sending||e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='paperwork:scan-result')return;
 sending=false;setBusy(false);status(e.data.ok?'Pages added to Paperwork.':String(e.data.message||'Import failed.'),!e.data.ok);
});

show();
$('offline').textContent='Local processing; internet may be required to load PDF tools.';
