export const MAX_PAGES=8,MAX_EDGE=1800,MAX_FILE=15*1024*1024;
export function cropRect(width,height,edges){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error('Invalid image dimensions');
 if(!Array.isArray(edges)||edges.length!==4)throw Error('Crop requires four edge values');
 const [left,top,right,bottom]=edges;
 if([0,1,2,3].some(i=>!Number.isFinite(edges[i])||edges[i]<0||edges[i]>90)||left+right>=95||top+bottom>=95)throw Error('Crop must retain at least 5% of each dimension');
 const x=Math.floor(width*left/100),y=Math.floor(height*top/100),endX=Math.ceil(width*(1-right/100)),endY=Math.ceil(height*(1-bottom/100));
 return {x,y,w:Math.max(1,endX-x),h:Math.max(1,endY-y)};
}
export function fitPage(width,height,size='a4'){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error('Invalid image size');
 if(!['a4','letter'].includes(size))throw Error('Unknown PDF page size');
 const [pw,ph]=size==='a4'?[595.28,841.89]:[612,792];
 const [pageWidth,pageHeight]=width>height?[ph,pw]:[pw,ph],margin=18,scale=Math.min((pageWidth-2*margin)/width,(pageHeight-2*margin)/height);
 const w=width*scale,h=height*scale;
 // Reject finite inputs whose aspect ratio is too extreme to represent as non-zero PDF dimensions.
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('Image aspect ratio cannot be represented on a PDF page');
 const x=(pageWidth-w)/2,y=(pageHeight-h)/2;
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<margin-1e-9||y<margin-1e-9||x+w>pageWidth-margin+1e-9||y+h>pageHeight-margin+1e-9)throw Error('Image dimensions cannot be fitted safely on a PDF page');
 return {pageWidth,pageHeight,w,h,x,y};
}
export function filterPixels(pixels,mode,threshold=160){
 if(!['color','gray','ink'].includes(mode)||!Number.isFinite(threshold)||threshold<0||threshold>255)throw Error('Invalid filter');
 if(mode==='color')return pixels;
 for(let i=0;i<pixels.length;i+=4){const gray=Math.round(.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2]),value=mode==='ink'?(gray>=threshold?255:0):gray;pixels[i]=pixels[i+1]=pixels[i+2]=value;}
 return pixels;
}

// Preserve reviewed OCR text in reading order; positioning is approximate, not word-aligned.
export function textLayerLines(value){
 if(typeof value!=='string'||value.length>20000)throw Error('Searchable text is limited to 20,000 characters per page.');
 const lines=value.replace(/\r\n?/g,'\n').replace(/\t/g,' ').split('\n').map(line=>line.trim()).filter(Boolean);
 if(lines.length>500)throw Error('Searchable text is limited to 500 non-empty lines per page.');
 if(lines.some(line=>/[\x00-\x1f\x7f]/.test(line)))throw Error('Remove unsupported control characters from reviewed text.');
 return lines;
}
