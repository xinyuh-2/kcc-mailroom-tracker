'use client';
import {useEffect,useState,Fragment,useRef} from 'react';
import {ColumnEditor,defaults,loadColumns,type Column} from '@/components/records/RecordColumns';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {appendMedia,bounded,type ExportMedia} from '@/lib/mediaExport';
import {loadRecordFields} from '@/lib/recordFields';
import {supabase} from '@/lib/supabase';
import {loadWorkspaceBindings,projectRecord,type DataField} from '@/lib/workspaceBindings';
import {formatValue,mediaTypes,attachmentPaths} from '@/lib/recordFields';
import {fields,type RecordRow} from '@/components/records/CustomRecords';
import CustomRecordActions from '@/components/records/CustomRecordActions';
import {SavedAttachment} from '@/components/records/DynamicRecordViewer';

import type {
  AdminPackageRow,
  PackageStatus,
} from '../types';

function formatDateTime(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Pacific/Honolulu', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));
}

interface PackageTableProps {
  loading: boolean;
  customFilter?: {search:string; status:string; dateField:string; selectedDate:string; selectedMonth:string; startDate:string; endDate:string; sortOrder:string};
  filteredPackages: AdminPackageRow[];
  selectedIds: string[];
  allFilteredSelected: boolean;
  updatingRowId: string | null;

  toggleRowSelection: (id: string) => void;
  toggleSelectAllFiltered: () => void;

  handleQuickStatusChange: (
    pkg: AdminPackageRow,
    nextStatus: PackageStatus
  ) => Promise<void>;

  openPackageMedia: (
    pkg: AdminPackageRow
  ) => Promise<void>;

  setEditingPkg: (
    pkg: AdminPackageRow | null
  ) => void;

  setReviewingPkg: (
    pkg: AdminPackageRow | null
  ) => void;

  handleDeletePackage: (
    pkg: AdminPackageRow
  ) => Promise<void>;
}

export default function PackageTable({
  loading,
  customFilter,
  filteredPackages,
  selectedIds,
  allFilteredSelected,
  updatingRowId,
  toggleRowSelection,
  toggleSelectAllFiltered,
  handleQuickStatusChange,
  openPackageMedia,
  setEditingPkg,
  setReviewingPkg,
  handleDeletePackage,
}: PackageTableProps) {


  const [columns,setColumns]=useState<Column[]>(defaults);
  const [dictionary,setDictionary]=useState<DataField[]>([]);
  const [layoutError,setLayoutError]=useState('');
  const [layoutReady,setLayoutReady]=useState(false);
  const activeColumns=columns.filter(c=>c.visible);
  const [customRows,setCustomRows]=useState<{row:RecordRow; values:Record<string,unknown>}[]>([]);
  const [links,setLinks]=useState<Record<string,string>>({});
  const [linkTarget,setLinkTarget]=useState('');
  const [linkBusy,setLinkBusy]=useState(false);
  const [linkError,setLinkError]=useState('');
  async function changeLink(id:string,target:string){setLinkBusy(true);setLinkError('');try{const {error}=await supabase.rpc('set_workspace_record_link',{p_submission_id:id,p_package_id:target||null});if(error)throw error;setRevision(v=>v+1);setDetail('');}catch(e){setLinkError(String((e as {message?:string}).message??e));}finally{setLinkBusy(false);}}
  const [customError,setCustomError]=useState('');
  const [customLoading,setCustomLoading]=useState(true);
  const [detail,setDetail]=useState<string>('');
  const [revision,setRevision]=useState(0);
  const [source,setSource]=useState('all');
  useEffect(()=>{let live=true; async function load(){
    setCustomLoading(true);setCustomError('');setCustomRows([]);
    try {
      const auth=await supabase.rpc('is_manager'); if(auth.error||auth.data!==true) throw new Error('Manager access required');
      const {bindings,dictionary}=await loadWorkspaceBindings();
      if(live)setDictionary(dictionary);
      try {const layout=await loadColumns();if(live){setColumns(layout);setLayoutReady(true);setLayoutError('');}} catch(e){if(live)setLayoutError(String((e as {message?:string}).message??e));}
      const all=new Map<string,RecordRow>();
      for(const table of ['form_submissions','universal_submission_records']) for(let offset=0;;offset+=200){
        const {data,error}=await supabase.from(table).select('form_id,id,submission_id,form_key,configuration_version,submitted_at,field_values,configuration_snapshot').like('form_key','custom_%').order('id').range(offset,offset+199);
        if(error) throw error;
        for(const row of (data??[]) as RecordRow[]) if(row.form_key.startsWith('custom_')) all.set(row.submission_id,row);
        if(!data||data.length<200) break;
      }
      const nextLinks:Record<string,string>={};
      for(let offset=0;;offset+=200){const {data,error}=await supabase.from('workspace_record_links').select('submission_id,package_id').order('submission_id').range(offset,offset+199);if(error)throw error;for(const r of data??[])nextLinks[r.submission_id]=r.package_id;if(!data||data.length<200)break;}
      if(live)setLinks(nextLinks);
      if(live) setCustomRows([...all.values()].map(row=>({row,values:projectRecord(row.form_id,row.field_values,bindings)})));
    } catch(e){if(live)setCustomError(e&&typeof e==='object'&&'message' in e?String(e.message):String(e));}finally{if(live)setCustomLoading(false);}
  } void load();return()=>{live=false;};},[revision]);
  const visibleCustom=customRows.filter(({row,values})=>{
    if(!customFilter||source==='packages'||(source!=='all'&&source!==row.form_key)||customFilter.status!=='All') return false;
    const f=customFilter;
    if(f.dateField!=='received_at'&&(f.selectedDate||f.selectedMonth||f.startDate||f.endDate)) return false;
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Pacific/Honolulu',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(row.submitted_at));
    if(f.selectedDate&&date!==f.selectedDate||f.selectedMonth&&!date.startsWith(f.selectedMonth+'-')||f.startDate&&date<f.startDate||f.endDate&&date>f.endDate) return false;
    return [row.submission_id,row.configuration_snapshot?.form_name,...Object.values(values).map(formatValue),...Object.values(row.field_values).map(formatValue)].join(' ').toLowerCase().includes(f.search.trim().toLowerCase());
  }).sort((a,b)=>(customFilter?.sortOrder==='oldest'?1:-1)*a.row.submitted_at.localeCompare(b.row.submitted_at));
  const shownPackages=source==='all'||source==='packages'?filteredPackages:[];

  const related=(id:string)=>customRows.filter(({row})=>links[row.submission_id]===id);
  const standalone=visibleCustom.filter(({row})=>!shownPackages.some(p=>p.id===links[row.submission_id]));
  function packageValue(pkg:AdminPackageRow,key:string):unknown {switch(key){case 'recipient_name':return pkg.recipient_name;case 'tracking_number':return pkg.tracking_number;case 'building':return pkg.building;case 'room_number':return pkg.room_number;case 'processed_by':return pkg.received_by;case 'signature':return pkg.signature_url;case 'package_photos':return pkg.photo_urls?.length?pkg.photo_urls:pkg.photo_url;default:{const vals=related(pkg.id).map(r=>r.values[key]).filter(v=>v!=null);return vals.length?vals.flat():null;}}}
  function renderValue(key:string,value:unknown){const field=dictionary.find(d=>d.field_key===key);if(field?.value_kind==='media'){const paths=attachmentPaths(value);return paths.length?paths.map((path,i)=><SavedAttachment key={i} path={path} type={key==='signature'?'signature':key==='package_photos'?'photo':'file'} label={field.label}/>):'—';}return formatValue(value);}
  const [mediaExporting,setMediaExporting]=useState(false);
  const exportController=useRef<AbortController|null>(null);
  const [exportProgress,setExportProgress]=useState('');
  async function exportMediaPdf(){
    if(mediaExporting||!layoutReady||customLoading||customError||layoutError)return;
    const controller=new AbortController(); exportController.current=controller; const signal=controller.signal;
    setMediaExporting(true); setExportProgress('Checking access…');
    try{
      const auth=await bounded(supabase.rpc('is_manager'),signal);if(auth.error||auth.data!==true)throw new Error('Manager access required');
      const doc=await PDFDocument.create();
      const font=await doc.embedFont(StandardFonts.Helvetica); const failures:string[]=[];
      const safe=(v:string)=>v.replace(/[^\x20-\x7e]/g,'?');
      function details(title:string, entries:[string,unknown][]){let page=doc.addPage([612,792]);let y=750;const line=(v:string)=>{if(y<45){page=doc.addPage([612,792]);y=750;}page.drawText(safe(v),{x:36,y,size:10,font});y-=15;};line(title.slice(0,95));for(const [label,value] of entries){const text=safe(label+': '+formatValue(value));for(let i=0;i<text.length;i+=85)line(text.slice(i,i+85));} }
      let completed=0;const total=shownPackages.length+standalone.length;
      for(const pkg of shownPackages){
        if(signal.aborted)throw new Error('Cancelled');setExportProgress(`Record ${completed+1} of ${total}`);
        const items:ExportMedia[]=[{label:'Intake photos',value:pkg.photo_urls?.length?pkg.photo_urls:pkg.photo_url,bucket:'package-photos'},{label:'Delivery photos',value:pkg.delivery_photo_urls?.length?pkg.delivery_photo_urls:pkg.delivery_photo_url,bucket:'package-photos'},{label:'Intake signature',value:pkg.intake_signature_url,bucket:'package-photos'}];
        if(pkg.external_pickup_id){const {data,error}=await bounded(supabase.from('external_pickups').select('signature_url').eq('id',pkg.external_pickup_id).maybeSingle(),signal);if(error)throw error;items.push({label:'Pickup signature',value:data?.signature_url,bucket:'external-pickup-signatures'});}else items.push({label:'Delivery signature',value:pkg.signature_url,bucket:'package-photos'});
        const saved=await bounded(loadRecordFields({packageId:pkg.id,deliveryId:pkg.delivery_id,externalPickupId:pkg.external_pickup_id}),signal);
        for(const f of saved)if(mediaTypes.has(f.field_type))items.push({label:f.field_label,value:f.field_value});
        details(`Package ${pkg.internal_tracking_number||pkg.tracking_number}`, [['Addressee',pkg.recipient_name],['Tracking',pkg.tracking_number],['Building',pkg.building],['Room',pkg.room_number],...saved.filter(f=>!mediaTypes.has(f.field_type)).map(f=>[f.field_label,f.field_value] as [string,unknown])]);
        await appendMedia(doc,`Package ${pkg.internal_tracking_number||pkg.tracking_number} | ${pkg.recipient_name}`,items,signal,failures);
        for(const {row} of related(pkg.id)){details(`Related: ${row.configuration_snapshot?.form_name??row.form_key} | Package ${pkg.internal_tracking_number||pkg.tracking_number}`,fields(row).filter(f=>!mediaTypes.has(f.field_type)).map(f=>[f.field_label,row.field_values[f.field_key]]));await appendMedia(doc,`Related submission ${row.submission_id}`,fields(row).filter(f=>mediaTypes.has(f.field_type)).map(f=>({label:f.field_label,value:row.field_values[f.field_key]})),signal,failures);}
        completed++;
      }
      for(const {row} of standalone){if(signal.aborted)throw new Error('Cancelled');setExportProgress(`Record ${completed+1} of ${total}`);details(row.configuration_snapshot?.form_name??row.form_key,fields(row).filter(f=>!mediaTypes.has(f.field_type)).map(f=>[f.field_label,row.field_values[f.field_key]]));await appendMedia(doc,`${row.configuration_snapshot?.form_name??row.form_key} | ${row.submission_id}`,fields(row).filter(f=>mediaTypes.has(f.field_type)).map(f=>({label:f.field_label,value:row.field_values[f.field_key]})),signal,failures);completed++;}
      if(failures.length)details('Attachment failures',failures.map((f,i)=>[String(i+1),f]));
      if(signal.aborted)throw new Error('Cancelled');setExportProgress('Generating PDF…');
      if(!doc.getPageCount()){alert('No attachments in filtered records.');return;}
      const bytes=await doc.save();if(signal.aborted)return;const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));const a=document.createElement('a');a.href=url;a.download='unified-record-report.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(e){if(!signal.aborted)alert('Media export failed: '+(e instanceof Error?e.message:JSON.stringify(e)));}finally{exportController.current=null;setMediaExporting(false);setExportProgress('');}
  }
  // Export the rendered data columns, in the same order as the visible table.
  function exportVisible(kind: 'csv' | 'pdf') {
    const table = document.getElementById('manager-unified-records');
    if (!table || !layoutReady || customLoading || customError || layoutError) return;
    const headers = activeColumns.map(c => c.label);
    const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody tr'))
      .filter(tr => tr.cells.length === headers.length + 2)
      .map(tr => Array.from(tr.cells).slice(1, -1).map(cell => {
        const select = cell.querySelector('select');
        if (select) return select.options[select.selectedIndex]?.text ?? select.value;
        return cell.innerText.trim();
      }));
    if (kind === 'csv') {
      const quote = (v: string) => '"' + (/^[\s]*[=+@-]|^[\t\r\n]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"';
      const blob = new Blob(['\uFEFF', [headers, ...rows].map(r => r.map(quote).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'unified-records.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    const win = window.open('', '_blank');
    if (!win) { window.alert('Allow pop-ups to print the unified records.'); return; }
    const doc = win.document;
    doc.title = 'Unified records';
    const style = doc.createElement('style'); style.textContent = '@page{size:landscape;margin:12mm}body{font:10pt Arial,sans-serif}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:5px;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#eee}thead{display:table-header-group}tr{break-inside:avoid}'; doc.head.append(style);
    const heading = doc.createElement('h2'); heading.textContent = 'Unified records'; doc.body.append(heading);
    const info = doc.createElement('p'); info.textContent = `${rows.length} records • ${formatDateTime(new Date().toISOString())} HST`; doc.body.append(info);
    const output = doc.createElement('table'); const head = output.createTHead().insertRow();
    headers.forEach(v => {const th = doc.createElement('th'); th.textContent = v; head.append(th);});
    const body = output.createTBody(); rows.forEach(r => {const tr = body.insertRow(); r.forEach(v => {tr.insertCell().textContent = v;});}); doc.body.append(output);
    win.focus(); win.print();
  }
  // Loading State
  if (loading) {
    return (
      <p className="text-sm font-semibold text-gray-600 py-6">
        Loading records...
      </p>
    );
  }

  // Empty State
  if (!customFilter && filteredPackages.length === 0) {
    return (
      <p className="text-sm font-semibold text-gray-600 py-6">
        No matching package records.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      {customFilter&&<div className="flex flex-wrap items-center gap-3 py-3"><label>Data source <select className="border rounded p-2" value={source} onChange={e=>{setSource(e.target.value);setDetail('');}}><option value="all">All sources</option><option value="packages">Packages</option>{[...new Map(customRows.map(({row})=>[row.form_key,row.configuration_snapshot?.form_name??row.form_key])).entries()].map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label><button className="underline" onClick={()=>setRevision(v=>v+1)}>Refresh custom records</button><span>{shownPackages.length} packages · {visibleCustom.length} custom submissions</span>{customLoading&&<span>Loading custom records…</span>}{customError&&<span role="alert" className="text-red-700">{customError}</span>}</div>}
      {customFilter&&layoutReady&&<ColumnEditor columns={columns} dictionary={dictionary} onPublish={setColumns}/>}
      {layoutError&&<p role="alert">Column configuration unavailable: {layoutError}</p>}
      {customFilter && <div className="flex gap-2 py-2"><button type="button" className="border rounded p-2" disabled={!layoutReady || customLoading || !!customError || !!layoutError || !activeColumns.length} onClick={()=>exportVisible('csv')}>Export unified CSV</button><button type="button" className="border rounded p-2" disabled={!layoutReady || customLoading || !!customError || !!layoutError || !activeColumns.length} onClick={()=>exportVisible('pdf')}>Print / Save unified PDF</button><button type="button" className="border rounded p-2" disabled={mediaExporting||!layoutReady||customLoading||!!customError||!!layoutError} onClick={()=>void exportMediaPdf()}>{mediaExporting?exportProgress:"Export detailed PDF"}</button>{mediaExporting&&<button type="button" onClick={()=>exportController.current?.abort()}>Cancel export</button>}</div>}
      <table id={customFilter ? 'manager-unified-records' : undefined} className="w-full text-left border-collapse text-sm">

        {/* Table Header */}
        <thead>
          <tr className="border-b-2 border-gray-200 text-gray-700">

            <th className="py-2.5 px-2">
              <input
                type="checkbox"
                disabled={source!=='all'&&source!=='packages'}
                checked={allFilteredSelected && shownPackages.length>0}
                onChange={toggleSelectAllFiltered}
                aria-label="Select all filtered rows"
              />
            </th>

            {activeColumns.map(c=><th key={c.id} className="py-2.5 px-2 font-extrabold">{c.label}</th>)}
            <th className="py-2.5 px-2 font-extrabold">
              Actions
            </th>

          </tr>
        </thead>

        {/* Table Body */}
        <tbody className="divide-y divide-gray-200">

          {shownPackages.map((pkg) => {
            const idStr = String(pkg.id);
            const isChecked = selectedIds.includes(idStr);

            const isUnattended =
              pkg.is_unattended === true ||
              String(pkg.status) === 'Unattended';

            const reviewStatus =
              pkg.review_status || 'Awaiting Review';

            const reviewClass =
              reviewStatus === 'Resolved'
                ? 'bg-green-100 text-green-800'
                : reviewStatus === 'Reviewed'
                  ? 'bg-blue-100 text-blue-800'
                  : 'bg-amber-100 text-amber-800';

            return (
              <tr
                key={idStr}
                className={
                  isUnattended &&
                  reviewStatus === 'Awaiting Review'
                    ? 'bg-amber-50/50 hover:bg-amber-50'
                    : 'hover:bg-slate-50'
                }
              >

                {/* Row Selection */}
                <td className="py-2.5 px-2">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() =>
                      toggleRowSelection(idStr)
                    }
                    aria-label={`Select ${
                      pkg.internal_tracking_number ||
                      pkg.tracking_number ||
                      idStr
                    }`}
                  />
                </td>

{activeColumns.map(c=><Fragment key={c.id}>{(()=>{switch(c.target){case "legacy:0": return (<td className="py-2.5 px-2">
                  <div className="font-extrabold text-blue-800 whitespace-nowrap">
                    {pkg.internal_tracking_number || '—'}
                  </div>

                  {isUnattended && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      Unattended Mail
                    </span>
                  )}
                </td>);case "legacy:1": return (<td className="py-2.5 px-2">
                  <div className="font-bold text-gray-900 break-all">
                    {pkg.tracking_number || '—'}
                  </div>

                  <div className="text-xs text-gray-500">
                    {pkg.carrier || 'Unknown'}
                  </div>

                  {pkg.notes && (
                    <div
                      title={pkg.notes}
                      className="text-xs font-normal text-gray-500 max-w-xs truncate"
                    >
                      {pkg.notes}
                    </div>
                  )}
                </td>);case "legacy:2": return (<td className="py-2.5 px-2">
                  <div className="font-bold text-gray-900">
                    {pkg.recipient_name || 'Unknown'}
                  </div>

                  <div className="text-xs text-gray-500">
                    {pkg.recipient_email || '—'}
                  </div>
                </td>);case "legacy:3": return (<td className="py-2.5 px-2">
                  <div className="font-semibold">
                    {pkg.building || '—'}
                  </div>

                  {pkg.room_number && (
                    <div className="text-xs text-gray-500">
                      Room: {pkg.room_number}
                    </div>
                  )}
                </td>);case "legacy:4": return (<td className="py-2.5 px-2">
                  {isUnattended ? (
                    <div className="min-w-[140px]">

                      <div className="font-bold text-gray-900">
                        {pkg.found_building || '—'}
                      </div>

                      <div className="text-xs text-gray-600">
                        {pkg.found_location || '—'}
                      </div>

                      {pkg.stored_location && (
                        <div className="mt-1 text-xs font-semibold text-teal-700">
                          Stored: {pkg.stored_location}
                        </div>
                      )}

                    </div>
                  ) : (
                    <span className="text-gray-400">
                      —
                    </span>
                  )}
                </td>);case "legacy:5": return (<td className="py-2.5 px-2 text-xs">
                  <div>
                    {formatDateTime(pkg.intake_completed_at || pkg.received_at)}
                    {isUnattended && !pkg.intake_completed_at && <div className="text-gray-500">Report / received time</div>}
                  </div>

                  <div className="text-gray-500 font-semibold">
                    {pkg.received_by || '—'}
                  </div>
                  {pkg.received_by_position && (
                    <div className="text-xs text-gray-500">
                      {pkg.received_by_position}
                    </div>
                  )}
                </td>);case "legacy:6": return (<td className="py-2.5 px-2 text-xs whitespace-nowrap">
                  {formatDateTime(pkg.delivered_at)}
                </td>);case "legacy:7": return (<td className="py-2.5 px-2 text-xs font-semibold">
                  {pkg.release_method || (pkg.external_pickup_id ? 'External Pickup' : pkg.delivery_id ? 'Internal Delivery' : '—')}
                </td>);case "legacy:8": return (<td className="py-2.5 px-2 text-xs">
                  <div className="font-semibold text-gray-900">
                    {pkg.delivered_by || '—'}
                  </div>
                  {pkg.delivered_by_position && (
                    <div className="text-xs text-gray-500">
                      {pkg.delivered_by_position}
                    </div>
                  )}
                </td>);case "legacy:9": return (<td className="py-2.5 px-2 font-semibold text-gray-900">
                  {pkg.picked_up_by || '—'}
                </td>);case "legacy:10": return (<td className="py-2.5 px-2">
                  <select
                    value={pkg.status || 'Pending'}
                    disabled={updatingRowId === idStr || Boolean(pkg.external_pickup_id || pkg.delivery_id)}
                    onChange={(e) => {
                      const nextStatus = e.target.value;

                      if (
                        nextStatus === 'Pending' ||
                        nextStatus === 'Delivered' ||
                        nextStatus === 'Unattended'
                      ) {
                        void handleQuickStatusChange(
                          pkg,
                          nextStatus
                        );
                      }
                    }}
                    className="p-1.5 border border-gray-300 rounded font-bold text-xs bg-white"
                  >
                    <option value="Pending">
                      Pending
                    </option>

                    <option value="Delivered">
                      Delivered
                    </option>

                    {isUnattended && (
                      <option value="Unattended">
                        Unattended
                      </option>
                    )}
                  </select>
                </td>);case "legacy:11": return (<td className="py-2.5 px-2">
                  {isUnattended ? (
                    <div>

                      <span
                        className={`inline-block px-2 py-1 rounded-full text-xs font-bold whitespace-nowrap ${reviewClass}`}
                      >
                        {reviewStatus}
                      </span>

                      {pkg.reviewed_by && (
                        <div className="mt-1 text-xs text-gray-500">
                          By: {pkg.reviewed_by}
                        </div>
                      )}

                      {pkg.reviewed_at && (
                        <div className="text-[10px] text-gray-500">
                          {formatDateTime(pkg.reviewed_at)}
                        </div>
                      )}

                    </div>
                  ) : (
                    <span className="text-gray-400">
                      —
                    </span>
                  )}
                </td>);default: return <td className="p-2">{renderValue(c.target,packageValue(pkg,c.target))}</td>;}})()}</Fragment>)}
                {/* Package Actions */}
                <td className="py-2.5 px-2">
                  <div className="flex flex-wrap gap-1.5 min-w-[130px]">

                    {/* View Media */}
                    <button
                      type="button"
                      onClick={() =>
                        void openPackageMedia(pkg)
                      }
                      className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold"
                    >
                      Media
                    </button>

                    {related(pkg.id).map(({row})=><button key={row.submission_id} className="text-xs underline text-blue-700" onClick={()=>{setDetail(row.submission_id);setLinkTarget(pkg.id);setLinkError('');}}>Related: {row.configuration_snapshot?.form_name??row.form_key}</button>)}
                    {/* Edit Package */}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPkg({ ...pkg })
                      }
                      className="px-2.5 py-1 rounded bg-blue-100 hover:bg-blue-200 text-blue-900 text-xs font-bold"
                    >
                      Edit
                    </button>

                    {/* Review Unattended Mail */}
                    {isUnattended && (
                      <button
                        type="button"
                        onClick={() =>
                          setReviewingPkg({ ...pkg })
                        }
                        className="px-2.5 py-1 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold"
                      >
                        Review
                      </button>
                    )}

                    {/* Delete Package */}
                    <button
                      type="button"
                      onClick={() =>
                        void handleDeletePackage(pkg)
                      }
                      className="px-2.5 py-1 rounded bg-red-100 hover:bg-red-200 text-red-900 text-xs font-bold"
                    >
                      Delete
                    </button>

                  </div>
                </td>

              </tr>
            );
          })}

          {standalone.map(({row,values})=><tr key={'custom:'+row.submission_id} className="bg-blue-50/40">
            <td className="p-2">—</td>{activeColumns.map(c=><td key={c.id} className="p-2">{c.target==='legacy:0'?<><strong>{row.configuration_snapshot?.form_name??row.form_key}</strong><div className="text-xs">Custom submission</div></>:c.target==='legacy:1'?formatValue(values.tracking_number):c.target==='legacy:2'?formatValue(values.recipient_name):c.target==='legacy:3'?[values.building,values.room_number].filter(v=>v!=null).map(formatValue).join(' / ')||'—':c.target==='legacy:5'?formatDateTime(row.submitted_at):c.target==='legacy:10'?'Custom':c.target.startsWith('legacy:')?'—':renderValue(c.target,values[c.target])}</td>)}
            <td className="p-2"><button className="underline text-blue-700" onClick={()=>{setDetail(detail===row.submission_id?'':row.submission_id);setLinkTarget(links[row.submission_id]??'');setLinkError('');}}>View</button></td>
          </tr>)}
          {shownPackages.length===0&&visibleCustom.length===0&&!customLoading&&<tr><td colSpan={activeColumns.length+2} className="p-4">No matching records.</td></tr>}
        </tbody>
      </table>
      {customRows.filter(({row})=>row.submission_id===detail).map(({row})=><section key={row.submission_id} className="border rounded p-4 space-y-3"><h3 className="font-bold">Submission {row.submission_id}</h3><div className="border rounded p-3 space-y-2"><strong>Package relationship</strong><p className="text-xs">Choose a package from the current filtered records, or leave independent.</p><select className="border rounded p-2 w-full" value={linkTarget} onChange={e=>setLinkTarget(e.target.value)}><option value="">Independent record</option>{linkTarget&&!filteredPackages.some(p=>p.id===linkTarget)&&<option value={linkTarget}>Current linked package ({linkTarget})</option>}{filteredPackages.map(p=><option key={p.id} value={p.id}>{p.internal_tracking_number||p.tracking_number} — {p.recipient_name}</option>)}</select><button disabled={linkBusy} className="border rounded p-2" onClick={()=>void changeLink(row.submission_id,linkTarget)}>Save relationship</button>{linkError&&<p role="alert" className="text-red-700">{linkError}</p>}</div><CustomRecordActions key={row.submission_id} row={row} onDone={()=>{setDetail('');setRevision(v=>v+1);}}/>{fields(row).map(f=><div key={f.field_key}><p className="font-semibold">{f.field_label}</p>{mediaTypes.has(f.field_type)?attachmentPaths(row.field_values[f.field_key]).map((path,i)=><SavedAttachment key={i} path={path} type={f.field_type} label={f.field_label}/>):<p className="whitespace-pre-wrap break-words">{formatValue(row.field_values[f.field_key])}</p>}</div>)}</section>)}
    </div>
  );
}
