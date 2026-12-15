'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { activeCall, activateDevice, createWorkstation, desktop, disconnectCamera, decryptPhoto, loadWorkstation, pairDevice, saveWorkstation, clearWorkstation, type CameraSession, type Workstation, type DeviceList, type DesktopStatus } from '@/lib/companionCamera';

type Props = { session: CameraSession|null; onSession: (s:CameraSession|null)=>void; draftKey:string; ready:boolean; remaining:number; disabled:boolean; canAccept:()=>boolean; onPhoto:(file:File)=>Promise<void> };
const btn='rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50';
export default function CompanionCamera(props:Props) {
  const {session,draftKey}=props;
  const latest=useRef(props);
  useLayoutEffect(()=>{latest.current=props;},[props]);
  const [w,setW]=useState<Workstation|null>(null), [list,setList]=useState<DeviceList|null>(null);
  const [loaded,setLoaded]=useState(false), [working,setWorking]=useState(false), [message,setMessage]=useState(''), [expired,setExpired]=useState(false), [storageProblem,setStorageProblem]=useState(false);
  const [name,setName]=useState('Mailroom Workstation 01'), [deviceName,setDeviceName]=useState(''), [selected,setSelected]=useState('');
  const [invite,setInvite]=useState<{deviceId:string;url:string}|null>(null), [qr,setQr]=useState('');
  const [pending,setPending]=useState<DesktopStatus|null>(null), [failed,setFailed]=useState(false);
  const alive=useRef(false), switching=useRef(false), importing=useRef(false), failedId=useRef<string|null>(null), retryId=useRef<string|null>(null), discardId=useRef<string|null>(null);
  const autoAttempt=useRef(false);
  useEffect(()=>{
    alive.current=true;
    try { const saved=loadWorkstation(); setW(saved); setSelected(saved?.selected??''); }
    catch(err){setStorageProblem(true);setMessage(err instanceof Error?err.message:'Browser storage unavailable');}
    setLoaded(true);
    return()=>{alive.current=false;};
  },[]);
  useEffect(()=>{
    if(!invite){setQr('');return;}
    let cancelled=false;
    void QRCode.toDataURL(invite.url,{width:240,margin:3,errorCorrectionLevel:'M'}).then((url:string)=>{if(!cancelled)setQr(url);}).catch(()=>{if(!cancelled)setMessage('QR unavailable. Use the private link.');});
    return()=>{cancelled=true;};
  },[invite]);
  useEffect(()=>{
    if(!w)return;
    const current:Workstation=w;
    let stopped=false, timer:ReturnType<typeof setTimeout>|undefined;
    async function refresh(){
      try{const next=await desktop<DeviceList>(current,'list');if(!stopped){setList(next);setExpired(false);}}
      catch(err){if(!stopped){const text=err instanceof Error?err.message:'Cannot load devices';setMessage(text);if(/Invalid or expired workstation/i.test(text))setExpired(true);}}
      finally{if(!stopped)timer=setTimeout(refresh,3500);}
    }
    void refresh();return()=>{stopped=true;if(timer)clearTimeout(timer);};
  },[w]);
  useEffect(()=>{
    if(invite&&list?.devices.some(d=>d.id===invite.deviceId&&d.paired)){setInvite(null);setMessage('Device saved. Select it to connect.');}
  },[invite,list]);
  async function activate(id:string){
    if(!w||!id||switching.current||importing.current||latest.current.disabled)return;
    switching.current=true;setWorking(true);setMessage('Connecting camera…');
    try{
      const next=await activateDevice(w,id);
      if(!alive.current){void disconnectCamera(next).catch(()=>{});return;}
      // Publish the new lease before any future capture is accepted.
      latest.current = {...latest.current,session:next};
      latest.current.onSession(next);
      setSelected(id);setW(saveWorkstation({...w,selected:id}));setPending(null);setFailed(false);setMessage('Camera selected. Open the mobile camera page.');
    }catch(err){if(alive.current)setMessage(err instanceof Error?err.message:'Unable to connect');}
    finally{switching.current=false;if(alive.current)setWorking(false);}
  }
  // Reconnect the remembered device after page reload; do not steal a live lease from another tab.
  useEffect(()=>{
    if(!w||!list||session||autoAttempt.current||props.disabled||!w.selected||list.activeDevice)return;
    if(list.devices.some(d=>d.id===w.selected&&d.paired)&&w.keys[w.selected]){autoAttempt.current=true;void activate(w.selected);}
  // activate is intentionally called only once for this mounted form.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[w,list,session,props.disabled]);
  useEffect(()=>{
    if(session===null)return;
    const s:CameraSession=session;
    const draft=crypto.randomUUID(),revision=++s.revision;
    let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,configured:boolean|undefined;
    failedId.current=null;retryId.current=null;discardId.current=null;setFailed(false);setPending(null);
    const call=(action:string,data:Record<string,unknown>={})=>activeCall<DesktopStatus>(s,action,data);
    const current=()=>!stopped&&!switching.current&&latest.current.session?.lease===s.lease&&latest.current.draftKey===draftKey;
    async function poll(){
      try{
        if(!current())return;
        const p=latest.current, accepting=p.ready&&!p.disabled&&p.remaining>0&&p.canAccept()&&!importing.current;
        let result:DesktopStatus;
        if(configured!==accepting){result=await call('configure',{draft,revision,accepting});configured=accepting;}
        else result=await call('status');
        if(!current()||result.draft!==draft||result.lease!==s.lease||result.deviceId!==s.deviceId)return;
        setPending(result.photoId?result:null);
        const id=result.photoId;
        if(!id){failedId.current=null;setFailed(false);return;}
        if(s.accepted.has(id)||discardId.current===id){await call('ack',{draft,photoId:id});s.accepted.delete(id);discardId.current=null;failedId.current=null;setFailed(false);return;}
        if(failedId.current===id&&retryId.current!==id)return;
        if(!accepting||!result.nonce||!result.ciphertext)return;
        importing.current=true;retryId.current=null;
        try{
          const file=await decryptPhoto(s,draft,id,result.nonce,result.ciphertext);
          const next=latest.current;
          if(!current()||!next.ready||next.disabled||next.remaining<1||!next.canAccept())return;
          await next.onPhoto(file);
          s.accepted.add(id);failedId.current=null;
          if(current()){setFailed(false);setMessage('Mobile photo added to intake.');}
        }catch(err){if(current()){failedId.current=id;setFailed(true);setMessage(err instanceof Error?err.message:'Photo import failed');}return;}
        finally{importing.current=false;}
        await call('ack',{draft,photoId:id});s.accepted.delete(id);
      }catch(err){
        if(current()){
          const text=err instanceof Error?err.message:'Camera connection interrupted';
          setMessage(text);
          if(/Active camera lease expired or changed|Invalid or expired workstation/i.test(text)){
            autoAttempt.current=true;latest.current = {...latest.current,session:null};latest.current.onSession(null);setPending(null);setMessage('Camera connection expired or changed. Select Connect to reconnect.');
          }
        }
      }finally{if(!stopped)timer=setTimeout(poll,1500);}
    }
    void poll();return()=>{stopped=true;if(timer)clearTimeout(timer);};
  },[session,draftKey]);
  async function run(action:()=>Promise<void>){
    if(switching.current||importing.current||latest.current.disabled)return;
    switching.current=true;setWorking(true);
    try{await action();}catch(err){if(alive.current)setMessage(err instanceof Error?err.message:'Camera operation failed');}
    finally{switching.current=false;if(alive.current)setWorking(false);}
  }
  function setup(){void run(async()=>{const next=await createWorkstation(name.trim());if(alive.current){setW(next);setMessage('Workstation saved. Pair a phone.');}});}
  function pair(){if(!w||!deviceName.trim())return;void run(async()=>{const next=await pairDevice(w,deviceName.trim());if(alive.current){setW(next.workstation);setInvite({deviceId:next.deviceId,url:next.url});setDeviceName('');setMessage('Open this private link on the phone within five minutes.');}});}
  function disconnect(){if(!w||!session)return;void run(async()=>{await disconnectCamera(session);autoAttempt.current=true;latest.current = {...latest.current,session:null};latest.current.onSession(null);setW(saveWorkstation({...w,selected:null}));setPending(null);setMessage('Camera paused. Saved devices are retained.');});}
  function forget(id:string){if(!w||!id||!window.confirm('Forget this phone? It must be paired again.'))return;void run(async()=>{await desktop(w,'forget',{deviceId:id});const keys={...w.keys};delete keys[id];if(session?.deviceId===id){latest.current = {...latest.current,session:null};latest.current.onSession(null);}if(invite?.deviceId===id)setInvite(null);setW(saveWorkstation({...w,keys,selected:w.selected===id?null:w.selected}));setSelected('');setMessage('Device removed.');});}
  function rename(){if(!w||!selected)return;const old=list?.devices.find(d=>d.id===selected)?.name??'';const next=window.prompt('Device name',old)?.trim();if(!next||next.length>60)return;void run(async()=>{await desktop(w,'rename',{deviceId:selected,name:next});setMessage('Device renamed.');});}
  const disabled=working||props.disabled||!loaded;
  const choices=(list?.devices??[]).filter(d=>d.paired);
  const chosen=choices.find(d=>d.id===selected), active=choices.find(d=>d.id===session?.deviceId);
  return <section className="space-y-3 rounded-xl border border-slate-300 bg-slate-50 p-3" aria-label="Wireless camera">
    <div className="text-sm font-semibold">Wireless Camera</div>
    {!w?<div className="space-y-2"><p className="text-xs">Set up this workstation once. Saved phones can reconnect later.</p><input aria-label="Workstation name" className="w-full rounded border bg-white p-2 text-sm" value={name} maxLength={60} onChange={e=>setName(e.target.value)}/><button type="button" className={btn} disabled={disabled||storageProblem||!name.trim()} onClick={setup}>Set up workstation</button></div>:<>
      <p className="text-xs text-slate-600">{w.name}</p>
      <label className="block text-sm">Saved devices<select className="mt-1 w-full rounded border bg-white p-2" value={selected} disabled={disabled} onChange={e=>setSelected(e.target.value)}><option value="">Select a phone…</option>{choices.map(d=><option key={d.id} value={d.id}>{d.name} — {d.online?'online':'offline'}</option>)}</select></label>
      <div className="flex flex-wrap gap-2"><button type="button" className={btn} disabled={disabled||!chosen||session?.deviceId===selected} onClick={()=>void activate(selected)}>{session?'Switch camera':'Connect'}</button><button type="button" className={btn} disabled={disabled||!chosen} onClick={rename}>Rename</button><button type="button" className={btn} disabled={disabled||!chosen} onClick={()=>forget(selected)}>Forget</button>{session&&<button type="button" className={btn} disabled={disabled} onClick={disconnect}>Disconnect</button>}</div>
      {session&&<p className="text-sm font-medium text-green-800">Selected: {active?.name??'Saved phone'} · {active?.online?'Online':'Waiting for phone'} · {!props.ready?'Scan package first':`${props.remaining} photo slot(s)`}</p>}
      {!session&&list?.activeDevice&&<p className="text-xs text-amber-800">A camera lease is active in another tab or a previous session. Wait for it to expire, or explicitly connect to switch it here.</p>}
      {pending?.photoId&&<div className="flex flex-wrap items-center gap-2 text-xs"><span>Photo pending</span>{failed&&<button type="button" className={btn} disabled={disabled} onClick={()=>{retryId.current=pending.photoId;setMessage('Retrying photo…');}}>Retry</button>}<button type="button" className={btn} disabled={disabled} onClick={()=>{if(!importing.current)discardId.current=pending.photoId;}}>Discard</button></div>}
      <details open={invite?true:undefined} className="space-y-2 border-t pt-2"><summary className="cursor-pointer text-sm font-medium">Pair new device</summary><input aria-label="New device name" placeholder="e.g. Mailroom iPhone" maxLength={60} value={deviceName} onChange={e=>setDeviceName(e.target.value)} className="w-full rounded border bg-white p-2 text-sm"/><button type="button" className={btn} disabled={disabled||!deviceName.trim()||!!invite} onClick={pair}>Create pairing link</button>
      {invite&&<div className="space-y-2"><p className="text-xs">Private single-use link. Do not share publicly.</p><input aria-label="Private pairing link" readOnly value={invite.url} onFocus={e=>e.currentTarget.select()} className="w-full rounded border bg-white p-2 text-xs"/><button type="button" className={btn} onClick={()=>void navigator.clipboard.writeText(invite.url).then(()=>setMessage('Private link copied.')).catch(()=>setMessage('Select and copy the link manually.'))}>Copy link</button>{qr&&<img src={qr} width={240} height={240} alt="Optional pairing QR code"/>}<button type="button" className={btn} disabled={disabled} onClick={()=>forget(invite.deviceId)}>Cancel pairing</button><button type="button" className={btn} disabled={disabled} onClick={()=>setInvite(null)}>Hide link</button></div>}
      {(list?.devices??[]).filter(d=>!d.paired&&d.id!==invite?.deviceId).map(d=><div key={d.id} className="flex items-center justify-between text-xs">{d.name} — pending<button type="button" className={btn} disabled={disabled} onClick={()=>forget(d.id)}>Cancel</button></div>)}
      </details>
      {(expired||list?.devices.length===0)&&!session&&<button type="button" className="text-xs underline" disabled={disabled} onClick={()=>{if(window.confirm('Forget workstation credentials on this browser? This does not revoke any remaining remote devices.')){clearWorkstation();setW(null);setList(null);setSelected('');setInvite(null);setExpired(false);autoAttempt.current=false;}}}>Forget {expired?'expired':'empty'} workstation</button>}
    </>}
    {message&&<p role="status" className="text-xs text-slate-700">{message}</p>}
  </section>;
}
