const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
test('scanner imports image and hands PDF to same-origin parent',{timeout:90000},async()=>{
 const browser=await chromium.launch();
 try{
 const page=await browser.newPage();
 await page.route('**/scanner-test-parent',route=>route.fulfill({contentType:'text/html',body:'<iframe src="/scanner/?embedded=paperwork"></iframe>'}));
 await page.route('**/index.html',route=>route.fulfill({contentType:'text/html',body:'<iframe src="/scanner/?embedded=paperwork"></iframe><script>window.addEventListener("message",e=>{if(e.data.type==="paperwork:scan-pdf")window.received=Array.from(new Uint8Array(e.data.bytes));})</script>'}));
 await page.goto('http://127.0.0.1:8765/index.html');
 const frame=page.frameLocator('iframe');
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=100;c.height=100;return c.toDataURL().split(',')[1]});
 await frame.locator('#files').setInputFiles({name:'scan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await frame.locator('#text').fill('Reviewed text');
 await frame.locator('#apply').click();
 assert.equal(await frame.locator('#text').inputValue(),'Reviewed text');
 await frame.locator('#reset').click();
 assert.equal(await frame.locator('#text').inputValue(),'Reviewed text');
 page.once('dialog',dialog=>dialog.dismiss());
 await frame.locator('#ocr').click();
 assert.equal(await frame.locator('#text').inputValue(),'Reviewed text');
 assert.match(await frame.locator('#status').textContent(),/Recognition cancelled/);
 await frame.locator('#rotate').click();
 assert.equal(await frame.locator('#text').inputValue(),'');
 await frame.locator('#sendPaperwork').click({timeout:15000});
 await page.waitForFunction(()=>window.received?.length>5,{},{timeout:45000});
 const bytes=await page.evaluate(()=>window.received);
 assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');
 }finally{await browser.close()}
});
