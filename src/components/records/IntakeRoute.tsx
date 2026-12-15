import { previewIntake } from '@/lib/intakeRule';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { RegistrySource } from '@/lib/dataSourceRegistry';

export type Route = {form_id:string;filter_key:string|null;match_value:string|null;label_key:string|null};
export async function loadRoutes() {
  const {data,error}=await supabase.from('intake_routes').select('form_id,filter_key,match_value,label_key');
  return {routes:(data ?? []) as Route[],routeError:error ?
    ['42P01','PGRST205'].includes(error.code) ? 'Database setup required. Apply 08-intake-routes.sql to enable this option.' : error.message : ''};
}
export function IntakeRoute({source,route,error,refresh}:{source:RegistrySource;route?:Route;error:string;refresh:()=>void}) {
  const [filter,setFilter]=useState(route ? route.filter_key ?? '' : '-');
  const [value,setValue]=useState(route?.match_value ?? '');
  const [label,setLabel]=useState(route?.label_key ?? '');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const fields=source.fields.filter(f=>f.visible && ['text','dropdown','radio','barcode','qr_code','boolean','checkbox'].includes(f.field_type));
  const labels=fields.filter(f=>!['boolean','checkbox'].includes(f.field_type));
  const valid=filter!=='-' && (!filter || (fields.some(f=>f.field_key===filter) && value.trim())) && (!label || labels.some(f=>f.field_key===label));
  const [samples,setSamples]=useState<Record<string,string>>({});
  const rule={filter_key:filter||null,match_value:filter?value.trim():null,label_key:label||null};
  const preview=previewIntake(rule,samples);
  async function save(remove=false) {
    if(remove && !window.confirm('Stop forwarding and remove waiting entries from Intake? Original reports and completed package links will remain.')) return;
    setBusy(true);setMessage('');
    try {
      const table=supabase.from('intake_routes');
      const result=remove ? await table.delete().eq('form_id',source.id).select().single() :
        await table.upsert({form_id:source.id,...rule}).select().single();
      if(result.error) throw result.error;
      setMessage(remove?'Forwarding stopped.':'Saved for future submissions.');
      refresh();
    } catch(e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  const style='block w-full rounded border bg-white p-2';
  return <fieldset disabled={busy} className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm">
    <h4 className="font-semibold">{source.label} → Package Intake {route && '· Active'}</h4>
    <p>Staff can select a waiting report during intake. Saving the package links the original report to its Main Log record.</p>
    <label className="block">Send new reports
      <select className={style} value={filter} onChange={e=>{setFilter(e.target.value);setValue('');}}>
        <option disabled value="-">Choose a rule</option><option value="">Every submission</option>
        {fields.map(f=><option key={f.field_key} value={f.field_key}>When {f.field_label} equals…</option>)}
      </select>
    </label>
    {filter && filter!=='-' && <label className="block">Matching saved value
      <input className={style} value={value} onChange={e=>setValue(e.target.value)} placeholder="Package"/>
      Use the stored option value, or true for a checked yes/no field. Capitalization is ignored.
    </label>}
    <label className="block">Optional detail visible in the employee queue
      <select className={style} value={label} onChange={e=>setLabel(e.target.value)}>
        <option value="">Form name, date and reference only</option>
        {labels.map(f=><option key={f.field_key} value={f.field_key}>{f.field_label}</option>)}
      </select>
    </label>
    <p>Anyone with the employee page can see these details without signing in. Choose only non-sensitive information. Existing waiting entries keep their original details.</p>
    {valid && <section className="space-y-2 rounded-lg border border-blue-100 bg-white p-3">
      <h5 className="font-semibold">Test this rule</h5>
      <p className="text-xs text-slate-600">Local preview only. No reports, packages or emails are created.</p>
      {fields.filter(f=>f.field_key===filter || f.field_key===label).map(f=>
        <label className="block" key={f.field_key}>Sample {f.field_label}
          <input className={style} value={samples[f.field_key] ?? ''}
            onChange={e=>setSamples({...samples,[f.field_key]:e.target.value})}/>
        </label>)}
      <div role="status" className={preview.matches?'rounded bg-teal-50 p-3 text-teal-900':'rounded bg-slate-100 p-3'}>
        {preview.matches ? <>
          <strong>Would appear in Package Intake</strong>
          <p>{source.label} · Sample report {preview.label}</p>
          <p>After intake, the pending package is available for Delivery or External Pickup.</p>
        </> : 'Would stay in the Main Log only. No intake request.'}
      </div>
    </section>}
    <button className="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-50" disabled={!valid || !!error} onClick={()=>save()}>Save intake rule</button>
    {route && <button className="ml-3 underline" onClick={()=>save(true)}>Stop forwarding</button>}
    <p role="status">{error || message}</p>
  </fieldset>;
}
