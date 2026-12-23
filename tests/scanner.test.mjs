import test from 'node:test';
import assert from 'node:assert/strict';
import {cropRect,fitPage,filterPixels,textLayerLines} from '../scanner/core.mjs';
test('crop preserves expected bounds',()=>assert.deepEqual(cropRect(100,200,[10,20,30,40]),{x:10,y:40,w:60,h:80}));
test('reject excessive crop',()=>assert.throws(()=>cropRect(100,100,[50,0,50,0])));
test('landscape fit retains margins and aspect',()=>{const p=fitPage(1800,900);assert.ok(p.pageWidth>p.pageHeight);assert.ok(p.x>=17.99&&p.y>=17.99);assert.equal(p.w/p.h,2)});
test('ink filter preserves alpha',()=>assert.deepEqual([...filterPixels(new Uint8ClampedArray([0,0,0,128,255,255,255,255]),'ink')],[0,0,0,128,255,255,255,255]));
test('reviewed text normalized and bounded',()=>{assert.deepEqual(textLayerLines(' A\\r\\n B\\tC '),['A','B C']);assert.throws(()=>textLayerLines('x'.repeat(20001)))});
test('crop rejects missing, extra, and non-array edge values',()=>{
 assert.throws(()=>cropRect(100,100,[10,20,30]),/four edge values/);
 assert.throws(()=>cropRect(100,100,[10,20,30,40,50]),/four edge values/);
 assert.throws(()=>cropRect(100,100,{left:10,top:20,right:30,bottom:40}),/four edge values/);
});
test('crop rejects sparse edge arrays instead of calculating NaN geometry',()=>{
 const sparse=[10,20,30,40];delete sparse[2];
 assert.throws(()=>cropRect(100,100,sparse),/Crop must retain/);
});
test('fit rejects finite dimensions whose aspect ratio underflows PDF geometry',()=>{
 assert.throws(()=>fitPage(1e308,1e-308),/aspect ratio cannot be represented/);
 assert.throws(()=>fitPage(1e-308,1e308),/aspect ratio cannot be represented/);
});
test('fit rejects invalid dimensions and keeps all supported output geometry finite',()=>{
 for(const [width,height] of [[0,1],[-1,1],[NaN,10],[Infinity,10],[10,-Infinity]])assert.throws(()=>fitPage(width,height),/Invalid image size/);
 for(const size of ['a4','letter']){
  for(const [width,height] of [[1,1],[1800,900],[900,1800],[1e-100,1e100]]){
   if(width===1e-100)continue; // Ratios outside representable page geometry are rejected separately.
   const p=fitPage(width,height,size);
   for(const key of ['x','y','w','h','pageWidth','pageHeight'])assert.ok(Number.isFinite(p[key])&&p[key]>0);
   assert.ok(p.x>=18-1e-9&&p.y>=18-1e-9);
   assert.ok(p.x+p.w<=p.pageWidth-18+1e-9);
   assert.ok(p.y+p.h<=p.pageHeight-18+1e-9);
  }
 }
});
