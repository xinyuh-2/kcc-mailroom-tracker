'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {loadWorkspaceBindings,type DataField,type FieldBinding} from '@/lib/workspaceBindings';
import {PACKAGE_MATCH_FIELD} from '@/lib/automaticRelationships';
type Field={field_key:string;field_label:string;field_type:string};
export default function BindingEditor({formId,showTracking=false,onSaved,trackingOnly=false}:{formId:string;showTracking?:boolean;onSaved?:()=>void;trackingOnly?:boolean}){
 const [fields,setFields]=useState<Field[]>([]),[dictionary,setDictionary]=useState<DataField[]>([]),[bindings,setBindings]=useState<FieldBinding[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(true);
 useEffect(()=>{let live=true;setBusy(true);setMessage('');async function load(){try{const {data,error}=await supabase.from('form_configurations').select('published_config').eq('id',formId).single();if(error)throw error;const result=await loadWorkspaceBindings();if(live){setFields((data.published_config?.sections??[]).flatMap((s:{fields:Field[]})=>s.fields).filter((f:Field)=>!['instructions','divider'].includes(f.field_type)));setDictionary(result.dictionary);setBindings(result.bindings.filter(b=>b.form_id===formId));}}catch(e){if(live)setMessage(String((e as {message?:string}).message??e));}finally{if(live)setBusy(false);}}void load();return()=>{live=false};},[formId]);
 async function save(target:string,source:string){setBusy(true);setMessage('');try{const result=source?await supabase.from('workspace_field_bindings').upsert({form_id:formId,target_field_key:target,source_field_key:source},{onConflict:'form_id,target_field_key'}):await supabase.from('workspace_field_bindings').delete().eq('form_id',formId).eq('target_field_key',target);if(result.error)throw result.error;setBindings(old=>[...old.filter(b=>b.target_field_key!==target),...(source?[{form_id:formId,target_field_key:target,source_field_key:source}]:[])]);setMessage('Connection saved.');onSaved?.();}catch(e){setMessage(String((e as {message?:string}).message??e));}finally{setBusy(false);}}
 function mapping(d:DataField) {
   const current = bindings.find(b => b.target_field_key === d.field_key)?.source_field_key ?? '';
   const tracking = d.field_key === PACKAGE_MATCH_FIELD;
   const options = tracking ? fields.filter(f => ['text','barcode','qr_code'].includes(f.field_type)) : fields;
   return <label key={d.field_key} className="block">
     <span>{tracking ? 'Internal Tracking Number' : d.reference_name + ' — ' + d.label}</span>
     <select className="block w-full rounded border p-2" disabled={busy} value={current}
       onChange={e=>void save(d.field_key,e.target.value)}>
       <option value="">Not connected</option>
       {current && !options.some(f=>f.field_key===current) && <option value={current}>Historical field ({current})</option>}
       {options.map(f=><option key={f.field_key} value={f.field_key}>{f.field_label} ({f.field_type})</option>)}
     </select>
   </label>;
 }
 const tracking = dictionary.find(d=>d.field_key===PACKAGE_MATCH_FIELD);
 return <div className="space-y-3">
   {showTracking && <fieldset className="space-y-2 rounded border p-3">
     <legend className="font-semibold">Connect to other tabs</legend>
     <p className="text-sm">Choose the text, barcode or QR field that stores the internal tracking number. Repeat for each form. Main Log connects matching submissions even before a package exists. Changes save immediately and apply to past submissions.</p>
     {tracking ? mapping(tracking) : !busy && <p role="alert">Internal Tracking Number is missing from the shared dictionary. Ask the database administrator to apply 07-automatic-relationships.sql.</p>}
   </fieldset>}
   {!trackingOnly && <details open={!showTracking}>
     <summary className="cursor-pointer font-medium">Shared column mappings</summary>
     {dictionary.filter(d=>!showTracking || d.field_key!==PACKAGE_MATCH_FIELD).map(mapping)}
   </details>}
   {busy&&<p>Loading or saving…</p>}<p role="status">{message}</p>
 </div>;
}
