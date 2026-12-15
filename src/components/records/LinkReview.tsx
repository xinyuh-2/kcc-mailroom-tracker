import {useEffect, useRef, useState} from 'react';
import {supabase} from '@/lib/supabase';
import type {MappingPlan} from '@/lib/connectionMap';
import {PACKAGE_MATCH_FIELD} from '@/lib/automaticRelationships';

export function LinkReview({plans,close,refresh}:{plans:MappingPlan[];close:()=>void;refresh:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  const [index,setIndex]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const plan=plans[index];
  useEffect(()=>{ref.current?.showModal();},[]);
  async function save(){
    if(!plan?.changes.length || busy) return;
    setBusy(true);
    try {
      const {error}=await supabase.from('workspace_field_bindings')
        .upsert(plan.changes,{onConflict:'form_id,target_field_key'});
      if(error) throw error;
      refresh();
      close();
    } catch(e) {
      setError((e as Error).message || 'Could not save the connection.');
    } finally {setBusy(false);}
  }
  return <dialog ref={ref} onCancel={e=>{e.preventDefault();if(!busy)close();}}
    aria-label="Review field connection" className="m-auto w-[min(92vw,440px)] space-y-4 rounded-2xl p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/40">
    <h3 className="text-lg font-semibold">{plan?'Review connection':'These fields cannot be linked'}</h3>
    {plan ? <>
      {plans.length>1 && <label>Destination field
        <select className="ml-2 rounded border p-2" disabled={busy} value={index} onChange={e=>setIndex(Number(e.target.value))}>
          {plans.map((p,i)=><option value={i} key={p.target.field_key}>{p.target.label}</option>)}
        </select></label>}
      <div className="rounded-lg bg-slate-50 p-3 text-sm">
        {plan.summary.map((line,i)=><p key={i}>{line}</p>)}
        <p className="mt-2 font-semibold text-blue-800">→ {plan.target.label}</p>
      </div>
      <p className="text-sm">{plan.target.field_key===PACKAGE_MATCH_FIELD
        ? 'Matching internal tracking numbers will link existing and future submissions across forms and packages.'
        : 'This shared mapping applies to existing and future submissions. It does not copy values into other forms or overwrite package data.'}</p>
    </> : <p>Start with a custom form field and choose a compatible shared field. Two custom forms can match by internal tracking number using text, barcode or QR fields. Built-in package links are fixed.</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex justify-end gap-3">
      <button className="rounded border px-3 py-2" disabled={busy} onClick={close}>Cancel</button>
      {!!plan?.changes.length && <button className="rounded bg-blue-700 px-3 py-2 text-white" onClick={save} disabled={busy}>{busy?'Saving…':'Save connection'}</button>}
    </div>
  </dialog>;
}
