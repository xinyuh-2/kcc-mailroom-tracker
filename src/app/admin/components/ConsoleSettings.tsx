'use client';
import {useEffect,useState} from 'react';
import {ColumnEditor,loadColumns,type Column} from '@/components/records/RecordColumns';
import type {DataField} from '@/lib/workspaceBindings';
import {loadDataSourceRegistry} from '@/lib/dataSourceRegistry';
import {logSourceFields} from '@/lib/logSourceFields';
import {exportToCsv} from '../utils/exportCsv';
import {exportToPdf} from '../utils/exportPdf';
import type {AdminPackageRow} from '../types';
export default function ConsoleSettings({mode,packages,onMainLog}:{mode:'log'|'export';packages:AdminPackageRow[];onMainLog:()=>void}){
 const [columns,setColumns]=useState<Column[]|null>(null);
 const [dictionary,setDictionary]=useState<DataField[]>([]);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{if(mode!=='log')return;let live=true;setColumns(null);setError('');Promise.all([loadColumns(),loadDataSourceRegistry()]).then(([c,b])=>{if(live){setColumns(c);setDictionary([...b.dictionary,...logSourceFields(b.sources)]);}}).catch(e=>{if(live)setError(e?.message??String(e));});return()=>{live=false};},[mode]);
 async function download(kind:'csv'|'pdf'){setBusy(true);setError('');try{if(kind==='csv')await exportToCsv(packages,'mailroom-filtered-export');else await exportToPdf(packages,'Mailroom Filtered Report');}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
 return <section className="space-y-4"><h2 className="text-2xl font-semibold">{mode==='log'?'Log Settings':'Export Settings'}</h2>{error&&<p role="alert" className="text-red-700">{error}</p>}{mode==='log'?<><p className="text-sm text-slate-600">Configure the shared Main Log columns. Published changes apply when the log is reopened.</p>{columns?<ColumnEditor columns={columns} dictionary={dictionary} onPublish={setColumns}/>:!error&&<p role="status">Loading column configuration…</p>}</>:<><div className="rounded-lg border p-4 space-y-3"><h3 className="font-semibold">Unified exports</h3><p className="text-sm text-slate-600">Export connected records, configured columns and detailed attachments using the existing Main Log export controls.</p><button type="button" className="rounded bg-[#243b53] px-4 py-2 text-white" onClick={onMainLog}>Open Main Log exports</button></div><div className="rounded-lg border p-4 space-y-3"><h3 className="font-semibold">Package-only exports</h3><p className="text-sm text-slate-600">{packages.length} packages matching the current Main Log filters. These exports do not include custom submissions.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className="rounded border px-3 py-2" onClick={()=>void download('csv')}>Filtered CSV</button><button type="button" disabled={busy} className="rounded border px-3 py-2" onClick={()=>void download('pdf')}>Filtered PDF</button></div></div></> }</section>;
}
