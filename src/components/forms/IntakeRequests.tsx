import {useState,useEffect} from 'react';
import {supabase} from '@/lib/supabase';
export type RequestRow={request_id:string;form_name:string;display_text:string|null;queued_at:string};
export default function IntakeRequests({selected,choose,disabled}:{selected:RequestRow|null;choose:(r:RequestRow|null)=>void;disabled:boolean}) {
  const [rows,setRows]=useState<RequestRow[]>([]);
  const [message,setMessage]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let live=true;
    async function load(){
      const {data,error}=await supabase.rpc('list_intake_requests');
      if(!live)return;
      setRows(data ?? []);
      setMessage(error && !['PGRST202','42883'].includes(error.code)?'Unable to load forwarded reports.':'');
    }
    void load();
    return ()=>{live=false;};
  },[revision,selected]);
  if(!rows.length && !selected && !message) return null;
  return <fieldset disabled={disabled} className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-4">
    <div className="flex justify-between"><h3 className="font-semibold">Forwarded reports awaiting intake</h3>
      <button type="button" className="underline" onClick={()=>setRevision(r=>r+1)}>Refresh</button></div>
    {message && <p role="alert">{message}</p>}
    <div className="max-h-52 overflow-auto">
      {(selected?[selected]:rows).map(r=><button type="button" key={r.request_id}
        className="block w-full rounded border bg-white p-3 text-left" onClick={()=>choose(selected?null:r)}>
        <strong>{r.form_name} · {r.request_id.slice(0,8)}</strong> {r.display_text}
        <p>{new Date(r.queued_at).toLocaleString('en-US',{timeZone:'Pacific/Honolulu'})} HST · {selected?'Cancel selection':'Use for intake'}</p>
      </button>)}
    </div>
  </fieldset>;
}
