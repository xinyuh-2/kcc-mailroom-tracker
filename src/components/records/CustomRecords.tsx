'use client';
import {useEffect,useState} from 'react';
import {loadWorkspaceBindings,projectRecord,type DataField,type FieldBinding} from '@/lib/workspaceBindings';
import {supabase} from '@/lib/supabase';
import {formatValue,mediaTypes,attachmentPaths} from '@/lib/recordFields';
import {usePdfQuantity} from './PdfQuantity';
import {SubmissionDetails} from './SubmissionDetails';
import {exportToPdf} from '@/app/admin/utils/exportPdf';

type Field = {field_key:string;field_label:string;field_type:string};
type Snapshot = {form_name?:string;sections?:{section_name?:string;fields?:Field[]}[]};
export type RecordRow = {form_id:string;id:string;submission_id:string;form_key:string;configuration_version:number;submitted_at:string;field_values:Record<string,unknown>;configuration_snapshot:Snapshot};
type Catalog = {form_key:string;form_name:string;published_config:Snapshot|null;version:number};
export function fields(row:RecordRow):Field[]{
 const map=new Map<string,Field>();
 for(const section of row.configuration_snapshot?.sections??[]) for(const field of section.fields??[]) if(!['instructions','divider'].includes(field.field_type)) map.set(field.field_key,field);
 for(const key of Object.keys(row.field_values??{})) if(!map.has(key)) map.set(key,{field_key:key,field_label:key,field_type:'text'});
 return [...map.values()];
}
export default function CustomRecords({mapped=false,sourceKeys}:{mapped?:boolean;sourceKeys?:string[]}){
 const [dictionary,setDictionary]=useState<DataField[]>([]); const [bindings,setBindings]=useState<FieldBinding[]>([]);
 const [catalog,setCatalog]=useState<Catalog[]>([]); const [rows,setRows]=useState<RecordRow[]>([]); const [selected,setSelected]=useState(''); const [search,setSearch]=useState(''); const [detail,setDetail]=useState(''); const [error,setError]=useState(''); const [loading,setLoading]=useState(true); const [revision,setRevision]=useState(0);
 useEffect(()=>{let live=true; async function load(){setLoading(true);setError('');setRows([]);setCatalog([]);try{
 const {data:allowed,error:authError}=await supabase.rpc('is_manager'); if(authError||allowed!==true) throw new Error('Manager access required.');
 const {data:forms,error:formError}=await supabase.from('form_configurations').select('form_key,form_name,published_config,version').like('form_key','custom_%').order('display_order'); if(formError) throw formError;
 const mapping=await loadWorkspaceBindings(); if(live){setDictionary(mapping.dictionary);setBindings(mapping.bindings);}
 const all=new Map<string,RecordRow>();
 for(const table of ['form_submissions','universal_submission_records']) for(let offset=0;;offset+=200){
 let query=supabase.from(table).select('form_id,id,submission_id,form_key,configuration_version,submitted_at,field_values,configuration_snapshot').like('form_key','custom_%'); if(sourceKeys) query=query.in('form_key',sourceKeys); const {data,error}=await query.order('submitted_at',{ascending:false}).order('id').range(offset,offset+199); if(error) throw error;
 for(const row of (data??[]) as RecordRow[]) all.set(row.submission_id,row); if(!data||data.length<200) break;
 }
 const records=[...all.values()].filter(r=>!sourceKeys||sourceKeys.includes(r.form_key)).sort((a,b)=>b.submitted_at.localeCompare(a.submitted_at)); const list=((forms??[]) as Catalog[]).filter(f=>!sourceKeys||sourceKeys.includes(f.form_key)); const visible=list.filter(f=>f.version>0||records.some(r=>r.form_key===f.form_key));
 for(const r of records) if(!visible.some(f=>f.form_key===r.form_key)) visible.push({form_key:r.form_key,form_name:r.configuration_snapshot?.form_name??r.form_key,published_config:null,version:r.configuration_version});
 if(live){setRows(records);setCatalog(visible);setSelected(old=>visible.some(f=>f.form_key===old)?old:visible[0]?.form_key??'');}
 }catch(e){if(live)setError(e&&typeof e==='object'&&'message' in e?String(e.message):String(e));}finally{if(live)setLoading(false);}}
 void load();return()=>{live=false;};},[revision]);
 const current=catalog.find(f=>f.form_key===selected); const records=rows.filter(r=>mapped||r.form_key===selected); const columns=new Map<string,Field>();
 for(const s of current?.published_config?.sections??[]) for(const f of s.fields??[]) if(!['instructions','divider'].includes(f.field_type)) columns.set(f.field_key,f);
 for(const r of records) for(const f of fields(r)) if(!columns.has(f.field_key)) columns.set(f.field_key,f);
 const cols=mapped?dictionary.filter(d=>bindings.some(b=>b.target_field_key===d.field_key)).map(d=>({field_key:d.field_key,field_label:d.label,field_type:d.value_kind==='media'?'photo':'text'})):[...columns.values()]; const value=(r:RecordRow,key:string)=>mapped?projectRecord(r.form_id,r.field_values,bindings)[key]:r.field_values[key]; const filtered=records.filter(r=>[r.submission_id,r.submitted_at,...Object.values(r.field_values??{}).map(formatValue)].join(' ').toLowerCase().includes(search.toLowerCase()));
 const pdf = usePdfQuantity(filtered.length);
 function csv(){const cell=(v:unknown)=>{let s=formatValue(v);if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const lines=[['Submission ID','Submitted at','Version',...cols.map(f=>f.field_label)],...filtered.map(r=>[r.submission_id,r.submitted_at,r.configuration_version,...cols.map(f=>mediaTypes.has(f.field_type)?`${attachmentPaths(value(r,f.field_key)).length} attachment(s)`:value(r,f.field_key))])];const url=URL.createObjectURL(new Blob([lines.map(l=>l.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`${selected}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <section className="rounded-xl border bg-white p-4 space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">{mapped?"Connected form records":"Custom Form Records"}</h2><button className="underline" onClick={()=>setRevision(v=>v+1)}>Refresh</button></div>{loading?<p>Loading records…</p>:error?<p role="alert" className="text-red-700">{error}</p>:<>{!mapped&&<nav className="flex flex-wrap gap-2">{catalog.map(f=><button key={f.form_key} onClick={()=>{setSelected(f.form_key);setDetail('');setSearch('');}} className={`rounded-lg px-4 py-2 ${selected===f.form_key?'bg-blue-700 text-white':'bg-gray-100'}`}>{f.published_config?.form_name??f.form_name} ({rows.filter(r=>r.form_key===f.form_key).length})</button>)}</nav>}{!current&&!mapped?<p>No published custom forms or historical submissions.</p>:<><div className="flex flex-wrap gap-2"><input className="border rounded p-2" placeholder="Search records" value={search} onChange={e=>setSearch(e.target.value)}/><button className="border rounded p-2" onClick={csv}>Export CSV</button>{pdf.control}
 <button type="button" className="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-50"
   disabled={!pdf.count}
   onClick={()=>void exportToPdf([], 'Custom Form Records', {standalone:filtered.slice(0,pdf.count)})}>
   Export PDF ({pdf.count})
 </button></div><div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr><th className="p-2">Submitted (HST)</th><th>Version</th>{mapped&&<th>Source form</th>}{cols.map(f=><th className="p-2" key={f.field_key}>{f.field_label}</th>)}<th>Details</th></tr></thead><tbody>{filtered.map(r=><tr key={r.submission_id} className="border-t"><td className="p-2">{new Date(r.submitted_at).toLocaleString('en-US',{timeZone:'Pacific/Honolulu'})}</td><td>{r.configuration_version}</td>{mapped&&<td>{catalog.find(f=>f.form_key===r.form_key)?.form_name??r.form_key}</td>}{cols.map(f=><td className="p-2" key={f.field_key}>{mediaTypes.has(f.field_type)?`${attachmentPaths(value(r,f.field_key)).length} attachment(s)`:formatValue(value(r,f.field_key))}</td>)}<td><button className="underline" onClick={()=>setDetail(detail===r.submission_id?'':r.submission_id)}>View</button></td></tr>)}</tbody></table></div>{!filtered.length&&<p>No matching records.</p>}{filtered.filter(r=>r.submission_id===detail).map(r=><section key={r.submission_id} className="border rounded p-4 space-y-3"><h3 className="font-bold">Submission {r.submission_id}</h3><SubmissionDetails row={r}/></section>)}</>}</>}</section>;
}
