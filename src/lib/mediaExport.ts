import { resolveMediaReference, type MediaBucket } from '@/lib/universalMedia';
import { attachmentPaths } from '@/lib/recordFields';
import { PDFDocument, StandardFonts } from 'pdf-lib';
export type ExportMedia = {label:string; value:unknown; bucket?:MediaBucket};
export function bounded<T>(work:PromiseLike<T>, signal:AbortSignal, ms=20000):Promise<T>{
 return new Promise((resolve,reject)=>{if(signal.aborted){reject(new Error('Cancelled'));return;} const stop=()=>finish(new Error('Cancelled')); const timer=setTimeout(()=>finish(new Error('Request timed out')),ms); function finish(error?:Error,value?:T){clearTimeout(timer);signal.removeEventListener('abort',stop);if(error)reject(error);else resolve(value as T);} signal.addEventListener('abort',stop,{once:true}); Promise.resolve(work).then(v=>finish(undefined,v),e=>finish(e instanceof Error?e:new Error(String(e))));});
}
export async function appendMedia(doc:PDFDocument, title:string, fields:ExportMedia[], signal:AbortSignal, failures:string[]) {
  const seen=new Set<string>();
  const font=await doc.embedFont(StandardFonts.Helvetica);
  const safe=(s:string)=>s.replace(/[^\x20-\x7e]/g,'?').slice(0,110);
  for(const field of fields) for(const path of attachmentPaths(field.value)) {
    if(signal.aborted)throw new Error('Cancelled'); const key=(field.bucket??'custom-form-media')+':'+path.replace(/^custom-form-media\//,''); if(seen.has(key)) continue; seen.add(key);
    try { const url=await bounded(resolveMediaReference(path,field.bucket),signal);
    const controller=new AbortController(); const abort=()=>controller.abort(); signal.addEventListener('abort',abort,{once:true}); const timer=setTimeout(abort,20000); let response:Response; let bytes:ArrayBuffer; try {response=await fetch(url,{signal:controller.signal}); bytes=await response.arrayBuffer();} finally {clearTimeout(timer);signal.removeEventListener('abort',abort);}
    if(!response.ok) throw new Error(`Cannot download ${field.label} (${response.status})`);

    if(bytes.byteLength>20*1024*1024) throw new Error('Attachment exceeds 20 MB');
    const type=(response.headers.get('content-type')??'').split(';')[0];
    const page=doc.addPage([612,792]);
    page.drawText(safe(title),{x:36,y:750,size:12,font});
    page.drawText(safe(field.label),{x:36,y:730,size:11,font});
    if(type==='application/pdf'||/\.pdf$/i.test(path)) {
      const original=await PDFDocument.load(bytes); const pages=await doc.copyPages(original,original.getPageIndices());
      page.drawText('Original attachment follows.',{x:36,y:700,size:11,font}); pages.forEach(p=>doc.addPage(p));
    } else {
      if(!['image/png','image/jpeg','image/webp'].includes(type)) throw new Error(`Unsupported attachment type: ${type}`);
      const bitmap=await bounded(createImageBitmap(new Blob([bytes],{type})),signal);
      const canvas=document.createElement('canvas'); const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height)); canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext('2d'); if(!ctx){bitmap.close();throw new Error('Image conversion unavailable');} ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
      const image=await doc.embedPng(canvas.toDataURL('image/png')); const size=image.scaleToFit(540,650);page.drawImage(image,{x:(612-size.width)/2,y:710-size.height,width:size.width,height:size.height});
    }
    } catch(e){if(signal.aborted)throw e;failures.push(title+' | '+field.label+' | '+(e instanceof Error?e.message:'Attachment failed'));}
  }
}
