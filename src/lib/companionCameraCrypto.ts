export const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), v=>v.toString(16).padStart(2,'0')).join('');
export const confirmationCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6,'0');
function bytesToBase64(bytes: Uint8Array) { let s=''; for(let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192)); return btoa(s); }
function base64ToBytes(s:string) { return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); }
async function importKey(hex:string) { if(!/^[0-9a-f]{64}$/.test(hex)) throw new Error('Invalid camera encryption key'); return crypto.subtle.importKey('raw',Uint8Array.from(hex.match(/../g)!, s=>parseInt(s,16)),{name:'AES-GCM'},false,['encrypt','decrypt']); }
const aad=(session:string,draft:string,photo:string)=>new TextEncoder().encode(`${session}:${draft}:${photo}`);
export async function encryptPhoto(blob:Blob,key:string,id:string,draft:string,photoId:string) {
  const nonce=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:aad(id,draft,photoId)},await importKey(key),await blob.arrayBuffer());
  return {nonce:bytesToBase64(nonce),ciphertext:bytesToBase64(new Uint8Array(ciphertext))};
}
export async function decryptPhoto(s:{id:string;key:string},draft:string,photoId:string,nonce:string,ciphertext:string) {
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64ToBytes(nonce),additionalData:aad(s.id,draft,photoId)},await importKey(s.key),base64ToBytes(ciphertext));
  const b=new Uint8Array(plain); if(b.length<4||b.length>1048576||b[0]!==255||b[1]!==216||b[2]!==255)throw new Error('Invalid JPEG photo');
  return new File([plain],'mobile-camera.jpg',{type:'image/jpeg'});
}
