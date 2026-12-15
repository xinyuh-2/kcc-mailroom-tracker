'use client';
import {useEffect,useRef,useState} from 'react';
import {cameraEnabled, randomToken, encryptPhoto, compressCameraPhoto, phone, savePhone, loadPhone, clearPhone, validPhone, type PhoneCredentials, type PhoneStatus} from '@/lib/companionCamera';

type Capture={lease:string;draft:string};
export default function MobileCamera(){
  const [creds,setCreds]=useState<PhoneCredentials|null>(null),[status,setStatus]=useState<PhoneStatus|null>(null),[message,setMessage]=useState('Open the private pairing link from your workstation.'),[sending,setSending]=useState(false),[forgetting,setForgetting]=useState(false);
  const locked=useRef(false), current=useRef<PhoneStatus|null>(null), capture=useRef<Capture|null>(null), generation=useRef(0), alive=useRef(false);
  useEffect(()=>{
    alive.current=true;
    if(cameraEnabled){
      try{
        const saved=loadPhone(), params=new URLSearchParams(location.hash.slice(1));
        const workstation=params.get('workstation'),deviceId=params.get('device'),pair=params.get('pair'),key=params.get('key');
        if(workstation&&deviceId&&pair&&key){
          let next:PhoneCredentials={workstation,deviceId,pair,key,phone:randomToken()};
          if(saved?.deviceId===deviceId&&saved.workstation===workstation&&saved.key===key)next=saved;
          else if(saved&&!window.confirm('Replace the saved workstation connection on this phone? Forget the old device on its desktop to revoke access.')){setCreds(saved);history.replaceState(null,'',location.pathname);return;}
          if(!validPhone(next))throw new Error('Invalid pairing link.');
          // Save first so a refresh can safely retry a partially completed claim.
          savePhone(next);history.replaceState(null,'',location.pathname);setCreds(next);
        }else if(saved)setCreds(saved);
      }catch(err){setMessage(err instanceof Error?err.message:'Browser storage or pairing link is unavailable.');}
    }
    return()=>{alive.current=false;generation.current++;};
  },[]);
  useEffect(()=>{
    if(!creds)return;
    const c:PhoneCredentials=creds;
    let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,claimed=c.pair==='';
    async function poll(){
      try{
        if(!claimed){
          await phone(c,'claim',{phoneToken:c.phone},true);
          if(stopped)return;
          savePhone({...c,pair:''});claimed=true;
        }
        const next=await phone<PhoneStatus>(c,'status');
        if(stopped)return;
        current.current=next;setStatus(next);
        if(!locked.current)setMessage(!next.active?'Saved device · waiting for selection on the workstation.':next.accepting?'Ready to take a package photo.':'Selected · waiting for the next package or available photo slot.');
      }catch(err){if(!stopped){current.current=null;setStatus(null);if(!locked.current)setMessage(err instanceof Error?err.message:'Connection interrupted; retrying.');}}
      finally{if(!stopped)timer=setTimeout(poll,2000);}
    }
    void poll();return()=>{stopped=true;current.current=null;capture.current=null;if(timer)clearTimeout(timer);};
  },[creds]);
  async function send(file:File|null){
    if(!file||!creds||locked.current)return;
    const target=capture.current;capture.current=null;
    if(!target||!current.current?.accepting||current.current.lease!==target.lease||current.current.draft!==target.draft){setMessage('The selected camera or package changed. Take another photo.');return;}
    const c=creds,gen=generation.current;
    locked.current=true;setSending(true);setMessage('Sending photo…');
    try{
      const blob=await compressCameraPhoto(file),photoId=crypto.randomUUID();
      const encrypted=await encryptPhoto(blob,c.key,c.workstation,target.draft,photoId);
      if(generation.current!==gen||current.current?.lease!==target.lease||current.current.draft!==target.draft)throw new Error('Camera or package changed. Take another photo.');
      await phone(c,'send',{...target,photoId,...encrypted});
      if(alive.current&&generation.current===gen)setMessage('Photo sent to the workstation. Check the desktop for confirmation.');
    }catch(err){if(alive.current&&generation.current===gen)setMessage(err instanceof Error?err.message:'Photo transfer failed. Check the desktop before retaking.');}
    finally{locked.current=false;if(alive.current&&generation.current===gen)setSending(false);}
  }
  async function forget(){
    if(!creds||locked.current||forgetting)return;
    if(!window.confirm('Forget this saved device? You will need a new pairing link.'))return;
    const c=creds;setForgetting(true);
    try{await phone(c,'forget');}
    catch{if(!window.confirm('Could not confirm remote removal. Remove credentials from this phone anyway? Forget this device on the desktop to revoke its access.')){setForgetting(false);return;}}
    generation.current++;clearPhone();current.current=null;capture.current=null;setCreds(null);setStatus(null);setForgetting(false);setMessage('Device forgotten. Pair again from the workstation.');
  }
  if(!cameraEnabled)return <main className="p-6">Mobile camera is not enabled.</main>;
  return <main className="mx-auto max-w-lg space-y-5 p-5">
    <h1 className="text-2xl font-bold">KCC Mailroom Camera</h1>
    <p className="text-sm text-slate-600">Use an institution-approved phone. No package details are displayed here.</p>
    {status&&<section className="rounded-xl border p-4"><h2 className="font-semibold">{status.name}</h2><p className="text-sm">{status.deviceName}</p><p className={status.active?'text-sm text-green-800':'text-sm text-slate-600'}>{status.active?'Selected camera':'Saved device · standby'}</p></section>}
    <p role="status" className="rounded-lg border p-3 text-sm">{message}</p>
    {creds&&<>
      <label className={'block rounded-xl bg-blue-700 p-6 text-center font-semibold text-white '+(!status?.accepting||sending||forgetting?'opacity-50':'cursor-pointer')}>
        {sending?'Sending…':'Take package photo'}
        <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={!status?.accepting||sending||forgetting} onClick={()=>{const s=current.current;capture.current=s?.accepting&&s.lease&&s.draft?{lease:s.lease,draft:s.draft}:null;}} onChange={e=>{const f=e.currentTarget.files?.[0]??null;e.currentTarget.value='';void send(f);}}/>
      </label>
      <p className="text-xs text-slate-600">This device is remembered in this browser. Bookmark this page or add it to your home screen to reconnect later.</p>
      <button type="button" className="rounded border px-4 py-2" disabled={sending||forgetting} onClick={()=>void forget()}>Forget this device</button>
    </>}
  </main>;
}
