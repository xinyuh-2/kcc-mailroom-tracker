import { supabase } from '@/lib/supabase';
import { randomToken } from './companionCameraCrypto';
export { randomToken, encryptPhoto, decryptPhoto } from './companionCameraCrypto';
export const cameraEnabled = process.env.NEXT_PUBLIC_COMPANION_CAMERA_ENABLED === 'true';
export type Workstation = { id: string; token: string; name: string; keys: Record<string,string>; selected: string | null };
export type CameraSession = { id: string; desktopToken: string; deviceId: string; lease: string; key: string; revision: number; accepted: Set<string> };
export type Device = { id: string; name: string; paired: boolean; online: boolean; expiresAt: string };
export type DeviceList = { name: string; activeDevice: string | null; devices: Device[] };
export type DesktopStatus = { deviceId: string; lease: string; draft: string | null; photoId: string | null; nonce: string | null; ciphertext: string | null };
export type PhoneStatus = { name: string; deviceName: string; active: boolean; lease: string | null; draft: string | null; accepting: boolean };
export type PhoneCredentials = { workstation: string; deviceId: string; phone: string; key: string; pair: string };
const scope = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const STORE = 'kcc-camera-v2-desktop:' + scope;
const PHONE = 'kcc-camera-v2-phone:' + scope;
const TOKEN = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function loadWorkstation(): Workstation | null {
  const value = localStorage.getItem(STORE);
  if (!value) return null;
  const w = JSON.parse(value) as Workstation;
  if (!UUID.test(w.id) || !TOKEN.test(w.token) || !w.keys || typeof w.name !== 'string') throw new Error('Saved workstation credentials are invalid. Do not overwrite them; reset only after disconnecting old devices.');
  return w;
}
export function saveWorkstation(w: Workstation) { localStorage.setItem(STORE, JSON.stringify(w)); return w; }
export function clearWorkstation() { localStorage.removeItem(STORE); }
export function savePhone(c: PhoneCredentials) { localStorage.setItem(PHONE, JSON.stringify(c)); }
export function clearPhone() { localStorage.removeItem(PHONE); }
export function validPhone(c: PhoneCredentials) { return UUID.test(c.workstation) && UUID.test(c.deviceId) && TOKEN.test(c.phone) && TOKEN.test(c.key) && (c.pair === '' || TOKEN.test(c.pair)); }
export function loadPhone(): PhoneCredentials | null {
  const value = localStorage.getItem(PHONE);
  if (!value) return null;
  const c = JSON.parse(value) as PhoneCredentials;
  if (!validPhone(c)) throw new Error('Invalid saved phone credentials.');
  return c;
}
export async function createWorkstation(name: string): Promise<Workstation> {
  const token = randomToken();
  const { data, error } = await supabase.rpc('camera_v2_create', { p_token: token, p_name: name });
  if (error || typeof data !== 'string') throw new Error(error?.message || 'Workstation creation failed');
  return saveWorkstation({ id: data, token, name, keys: {}, selected: null });
}
export async function desktop<T>(w: Pick<Workstation,'id'|'token'>, action: string, data: Record<string,unknown> = {}): Promise<T> {
  const result = await supabase.rpc('camera_v2_desktop', { p_workstation: w.id, p_token: w.token, p_action: action, p_data: data });
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}
export async function phone<T>(c: PhoneCredentials, action: string, data: Record<string,unknown> = {}, claiming = false): Promise<T> {
  const result = await supabase.rpc('camera_v2_phone', { p_device: c.deviceId, p_token: claiming ? c.pair : c.phone, p_action: action, p_data: data });
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}
export async function pairDevice(w: Workstation, name: string) {
  const pairToken = randomToken(), key = randomToken();
  const result = await desktop<{deviceId:string}>(w, 'pair', { name, pairToken });
  const next = saveWorkstation({ ...w, keys: { ...w.keys, [result.deviceId]: key } });
  const url = new URL('/mobile-camera', window.location.origin);
  url.hash = new URLSearchParams({ workstation: w.id, device: result.deviceId, pair: pairToken, key }).toString();
  return { workstation: next, deviceId: result.deviceId, url: url.toString() };
}
export async function activateDevice(w: Workstation, deviceId: string): Promise<CameraSession> {
  const key = w.keys[deviceId];
  if (!key || !TOKEN.test(key)) throw new Error('Device key not available in this browser. Forget the device and pair again.');
  const result = await desktop<{lease:string;deviceId:string}>(w, 'activate', {deviceId});
  return { id: w.id, desktopToken: w.token, deviceId, lease: result.lease, key, revision: 0, accepted: new Set() };
}
export function activeCall<T>(s: CameraSession, action: string, data: Record<string,unknown> = {}) {
  return desktop<T>({ id:s.id, token:s.desktopToken }, action, { ...data, lease:s.lease });
}
// Called by existing DynamicForm cleanup. Pause the active lease, not the saved device.
export function disconnectCamera(s: CameraSession) { return activeCall(s, 'pause'); }
export async function compressCameraPhoto(file:File):Promise<Blob> {
  if(!file.type.startsWith('image/')||!file.size||file.size>25*1024*1024) throw new Error('Select an image under 25 MB');
  const url=URL.createObjectURL(file);
  try {
    const image=new Image(); await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('Cannot open image'));image.src=url;});
    const scale=Math.min(1,1000/image.naturalWidth,1000/image.naturalHeight);
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const ctx=canvas.getContext('2d'); if(!ctx)throw new Error('Cannot compress image');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Cannot encode image')),'image/jpeg',0.72));
    if(blob.size>1048576) throw new Error('Photo is too large after compression');return blob;
  } finally { URL.revokeObjectURL(url); }
}
