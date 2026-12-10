'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { loadRecordFields, type RecordLinks, type SavedField } from '@/lib/recordFields';
const types = new Set(['text','textarea','email','phone','barcode','qr_code','number','decimal','checkbox','boolean']);
export default function DynamicRecordEditor({packageId,deliveryId,externalPickupId}: RecordLinks) {
  const [rows,setRows] = useState<SavedField[]>([]);
  const [draft,setDraft] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [revision,setRevision] = useState(0);
  useEffect(()=>{ let live=true; setRows([]); setDraft({});
    loadRecordFields({packageId,deliveryId,externalPickupId}).then(r=>{if(live)setRows(r.filter(f=>!f.id.includes(':')&&types.has(f.field_type)));}).catch(e=>{if(live)setMessage(String(e));});
    return ()=>{live=false;};
  },[packageId,deliveryId,externalPickupId,revision]);
  async function save(){setBusy(true);setMessage('');try{
    const changes=rows.filter(r=>Object.prototype.hasOwnProperty.call(draft,r.id)).map(r=>{
      const raw=draft[r.id]; let value: unknown=raw;
      if(['number','decimal'].includes(r.field_type)){value=raw.trim()===''?null:Number(raw);if(value!==null&&!Number.isFinite(value))throw new Error('Invalid number');}
      if(['checkbox','boolean'].includes(r.field_type))value=raw==='true';
      return {id:r.id,expected:r.field_value,value};
    });
    const {error}=await supabase.rpc('edit_legacy_dynamic_fields',{p_package_id:packageId,p_changes:changes});if(error)throw new Error(error.message);
    setMessage('Additional fields saved. Close and reopen the record to refresh the viewer.');setRevision(v=>v+1);
  }catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
  return <section className="border-t pt-3 space-y-2"><h3 className="font-bold">Edit additional fields</h3><p className="text-xs">Saved separately from package details. Media, choices and universal snapshots remain read-only.</p>{rows.map(r=>{const value=draft[r.id]??String(r.field_value??'');const change=(v:string)=>setDraft(d=>({...d,[r.id]:v}));return <label key={r.id} className="block text-sm">{r.field_label} · v{r.configuration_version}{['checkbox','boolean'].includes(r.field_type)?<select disabled={busy} className="block border rounded w-full" value={value} onChange={e=>change(e.target.value)}><option value="">Not set</option><option value="true">Yes</option><option value="false">No</option></select>:<input disabled={busy} className="block border rounded w-full p-2" value={value} onChange={e=>change(e.target.value)}/>}</label>;})}<button type="button" disabled={busy||!Object.keys(draft).length} onClick={()=>void save()} className="bg-blue-700 text-white rounded px-3 py-2 disabled:opacity-50">Save additional fields</button>{message&&<p role="status" className="text-sm">{message}</p>}</section>;
}
