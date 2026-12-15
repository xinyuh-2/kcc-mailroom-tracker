'use client';
import {useEffect,useState,Fragment,useRef,useMemo} from 'react';
import {ColumnEditor,defaults,loadColumns,type Column} from '@/components/records/RecordColumns';
import styles from './MainLog.module.css';
import type {ReactNode} from 'react';
import {mainLogRows,reportRows} from '@/lib/mainLogRows';
import WorkflowForm from '@/components/forms/WorkflowForm';
import type {DirectoryEntry} from '@/types/mailroom';
import {usePdfQuantity} from '@/components/records/PdfQuantity';
import {SubmissionDetails} from '@/components/records/SubmissionDetails';
import {exportToPdf} from '../utils/exportPdf';
import {PDFDocument} from 'pdf-lib';
import {createRecordLayout} from '@/lib/recordPdfLayout';
import {appendMedia,bounded,type ExportMedia} from '@/lib/mediaExport';
import {loadRecordFields} from '@/lib/recordFields';
import {supabase} from '@/lib/supabase';
import {projectRecord,type DataField,type FieldBinding} from '@/lib/workspaceBindings';
import {formatValue,mediaTypes,attachmentPaths} from '@/lib/recordFields';
import {fields,type RecordRow} from '@/components/records/CustomRecords';
import {loadDataSourceRegistry} from '@/lib/dataSourceRegistry';
import {logSourceFields,readSourceTarget,sourceValue} from '@/lib/logSourceFields';
import {indexConnectedForms,resolvePackageRelationships} from '@/lib/automaticRelationships';
import CustomRecordActions from '@/components/records/CustomRecordActions';
import DynamicRecordViewer, {SavedAttachment} from '@/components/records/DynamicRecordViewer';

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
  filters: ReactNode;
  csvActions: ReactNode;
  bulkActions: ReactNode;
  directory:DirectoryEntry[];
  openIntake:()=>void;
  loading: boolean;
  customFilter?: {search:string; status:string; dateField:string; selectedDate:string; selectedMonth:string; startDate:string; endDate:string; sortOrder:string};
  filteredPackages: AdminPackageRow[];
  allPackages: AdminPackageRow[];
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
  filters, csvActions, bulkActions, directory, openIntake, allPackages,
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
  const [legacyLinks,setLegacyLinks]=useState<Record<string,string>>({});
  const [relationshipBindings,setRelationshipBindings]=useState<FieldBinding[]>([]);
  const {links,status:relationshipStatus}=useMemo(()=>resolvePackageRelationships(allPackages,customRows.map(r=>r.row),relationshipBindings,legacyLinks),[allPackages,customRows,relationshipBindings,legacyLinks]);
  const connectedForms = useMemo(
    () => indexConnectedForms(customRows, links, relationshipStatus),
    [customRows, links, relationshipStatus]
  );
  function formColumn(target: string, row: RecordRow) {
    const ref = readSourceTarget(target);
    if (!ref || ref.formId === row.form_id) return sourceValue(target, row);
    const values = connectedForms(row).map(item => sourceValue(target, item.row)).filter(v => v != null);
    return values.length ? values.flat() : null;
  }
  const [customError,setCustomError]=useState('');
  const [customLoading,setCustomLoading]=useState(true);
  const [detail,setDetail]=useState<string>('');
  const detailsPanel=useRef<HTMLElement>(null);
  useEffect(()=>{if(detail) detailsPanel.current?.scrollIntoView({block:'nearest'});},[detail]);
  const [revision,setRevision]=useState(0);
  const [published,setPublished]=useState<{key:string;label:string}[]>([]);
  const scrollArea=useRef<HTMLDivElement>(null);
  const exportsMenu=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    function outside(event:PointerEvent){
      const menu=exportsMenu.current;
      if(menu?.open && !menu.contains(event.target as Node)) menu.open=false;
    }
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[]);
  function moveColumns(direction:number){
    const area=scrollArea.current;
    if(!area)return;
    const distance=direction*Math.max(150,area.clientWidth-130);
    area.scrollBy({left:distance,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  const [showColumns,setShowColumns]=useState(false);
  const [creating,setCreating]=useState(false);
  const [newForm,setNewForm]=useState('');
  const [notice,setNotice]=useState('');
  const [source,setSource]=useState('all');
  useEffect(()=>{let live=true; async function load(){
    setCustomLoading(true);setCustomError('');setCustomRows([]);
    try {
      const auth=await supabase.rpc('is_manager'); if(auth.error||auth.data!==true) throw new Error('Manager access required');
      const {bindings,dictionary,sources}=await loadDataSourceRegistry();
      if(live) setPublished(sources.filter(s=>s.key.startsWith('custom_') && s.enabled && s.fields.length));
      if(live){setDictionary([...dictionary,...logSourceFields(sources)]);setRelationshipBindings(bindings);}
      try {const layout=await loadColumns();if(live){setColumns(layout);setLayoutReady(true);setLayoutError('');}} catch(e){if(live)setLayoutError(String((e as {message?:string}).message??e));}
      const all=new Map<string,RecordRow>();
      for(const table of ['form_submissions','universal_submission_records']) for(let offset=0;;offset+=200){
        const {data,error}=await supabase.from(table).select('form_id,id,submission_id,form_key,configuration_version,submitted_at,field_values,configuration_snapshot').like('form_key','custom_%').order('id').range(offset,offset+199);
        if(error) throw error;
        for(const row of (data??[]) as RecordRow[]) if(row.form_key.startsWith('custom_')) all.set(row.submission_id,row);
        if(!data||data.length<200) break;
      }
      const nextLinks:Record<string,string>={};
      for(let offset=0;;offset+=200){const {data,error}=await supabase.from('workspace_record_links').select('submission_id,package_id').order('submission_id').range(offset,offset+199);if(error){if(['42P01','PGRST205'].includes(error.code))break;throw error;}for(const r of data??[])nextLinks[r.submission_id]=r.package_id;if(!data||data.length<200)break;}
      if(live)setLegacyLinks(nextLinks);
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
  const logRows=mainLogRows(shownPackages,visibleCustom,customFilter?.dateField ?? 'received_at',customFilter?.sortOrder==='oldest');
  const sources=new Map(customRows.map(({row})=>[row.form_key,row.configuration_snapshot?.form_name??row.form_key]));
  for(const f of published) sources.set(f.key,f.label);
  const [formSelection, setFormSelection] = useState<string[]>([]);
  const selectedRows=logRows.filter(entry=>'pkg' in entry
    ? selectedIds.includes(String(entry.pkg.id)) : formSelection.includes(entry.form.row.submission_id));
  const selectedCount=selectedRows.length;
  const visibleCount=logRows.length;
  const allChecked=visibleCount>0 && selectedCount===visibleCount;
  const pdf=usePdfQuantity(selectedCount || visibleCount);
  const report=selectedCount?selectedRows:logRows;
  const {packages:reportPackages,forms:reportForms}=reportRows(report,links);

  function toggleVisibleRows() {
    if (shownPackages.length && (allChecked || !allFilteredSelected)) toggleSelectAllFiltered();
    setFormSelection(allChecked ? [] : visibleCustom.map(({row}) => row.submission_id));
  }

  function printReport() {
    const slice=report.slice(0,pdf.count);
    const {packages,forms}=reportRows(slice,links);
    void exportToPdf(packages, selectedCount ? 'Selected Mailroom Records' : 'Mailroom Records', {
      order: slice.map(entry=>'pkg' in entry ? 'pkg:'+entry.pkg.id : 'form:'+entry.form.row.submission_id),
      related: id => related(id).map(({row}) => row),
      standalone: forms.map(({row}) => row),
    });
  }

  function packageValue(pkg:AdminPackageRow,key:string):unknown {if(readSourceTarget(key)){const vals=related(pkg.id).map(({row})=>sourceValue(key,row)).filter(v=>v!=null);return vals.length?vals.flat():null;}switch(key){case 'recipient_name':return pkg.recipient_name;case 'tracking_number':return pkg.tracking_number;case 'internal_tracking_number':return pkg.internal_tracking_number;case 'building':return pkg.building;case 'room_number':return pkg.room_number;case 'processed_by':return pkg.received_by;case 'signature':return pkg.signature_url;case 'package_photos':return pkg.photo_urls?.length?pkg.photo_urls:pkg.photo_url;default:{const vals=related(pkg.id).map(r=>r.values[key]).filter(v=>v!=null);return vals.length?vals.flat():null;}}}
  function renderValue(key:string,value:unknown){const field=dictionary.find(d=>d.field_key===key);if(field?.value_kind==='media'){const paths=attachmentPaths(value);return paths.length?paths.map((path,i)=><SavedAttachment key={i} path={path} type={key==='signature'?'signature':key==='package_photos'?'photo':'file'} label={field.label}/>):'—';}return formatValue(value);}
  const [mediaExporting,setMediaExporting]=useState(false);
  const exportController=useRef<AbortController|null>(null);
  const [exportProgress,setExportProgress]=useState('');
  const [readyPdf,setReadyPdf]=useState<string|null>(null);
  const [pdfError,setPdfError]=useState('');
  useEffect(()=>()=>{if(readyPdf)URL.revokeObjectURL(readyPdf);},[readyPdf]);
  async function exportMediaPdf(){
    if(mediaExporting||!layoutReady||customLoading||customError||layoutError)return;
    const controller=new AbortController(); exportController.current=controller; const signal=controller.signal;
    setReadyPdf(null); setPdfError(''); setMediaExporting(true); setExportProgress('Checking access…');
    try{
      const auth=await bounded(supabase.rpc('is_manager'),signal);if(auth.error||auth.data!==true)throw new Error('Manager access required');
      const doc=await PDFDocument.create();
      const layout = await createRecordLayout(doc, formatDateTime(new Date().toISOString()) + ' HST');
      const failures: string[] = [];
      function details(title: string, entries: [string, unknown][]) {
        layout.start(title, entries.map(([label, value]) => [label, formatValue(value)]));
      }
      let completed=0;const total=reportPackages.length+reportForms.length;
      for(const pkg of reportPackages){
        if(signal.aborted)throw new Error('Cancelled');setExportProgress(`Record ${completed+1} of ${total}`);
        const items:ExportMedia[]=[{label:'Intake photos',value:pkg.photo_urls?.length?pkg.photo_urls:pkg.photo_url,bucket:'package-photos'},{label:'Delivery photos',value:pkg.delivery_photo_urls?.length?pkg.delivery_photo_urls:pkg.delivery_photo_url,bucket:'package-photos'},{label:'Intake signature',signature:true,value:pkg.intake_signature_url,bucket:'package-photos'}];
        if(pkg.external_pickup_id){const {data,error}=await bounded(supabase.from('external_pickups').select('signature_url').eq('id',pkg.external_pickup_id).maybeSingle(),signal);if(error)throw error;items.push({label:'Pickup signature',signature:true,value:data?.signature_url,bucket:'external-pickup-signatures'});}else items.push({label:'Delivery signature',signature:true,value:pkg.signature_url,bucket:'package-photos'});
        const saved=await bounded(loadRecordFields({packageId:pkg.id,deliveryId:pkg.delivery_id,externalPickupId:pkg.external_pickup_id}),signal);
        for(const f of saved)if(mediaTypes.has(f.field_type))items.push({label:f.field_label,signature:f.field_type==='signature',value:f.field_value});
        details(`Package ${pkg.internal_tracking_number||pkg.tracking_number}`, [['Addressee',pkg.recipient_name],['Tracking',pkg.tracking_number],['Carrier',pkg.carrier],['Status',pkg.status],['Location',[pkg.building,pkg.room_number].filter(Boolean).join(' · ') || '—'],['Received (HST)',formatDateTime(pkg.intake_completed_at || pkg.received_at)],['Delivered (HST)',formatDateTime(pkg.delivered_at)],['Picked up by',pkg.picked_up_by],...saved.filter(f=>!mediaTypes.has(f.field_type)).map(f=>[f.field_label,f.field_value] as [string,unknown])]);
        await appendMedia(doc,layout,`Package ${pkg.internal_tracking_number||pkg.tracking_number} | ${pkg.recipient_name}`,items,signal,failures);
        for(const {row} of related(pkg.id)){details(`Related: ${row.configuration_snapshot?.form_name??row.form_key} | Package ${pkg.internal_tracking_number||pkg.tracking_number}`,fields(row).filter(f=>!mediaTypes.has(f.field_type)).map(f=>[f.field_label,row.field_values[f.field_key]]));await appendMedia(doc,layout,`Related submission ${row.submission_id}`,fields(row).filter(f=>mediaTypes.has(f.field_type)).map(f=>({label:f.field_label,signature:f.field_type==='signature',value:row.field_values[f.field_key]})),signal,failures);}
        completed++;
      }
      for(const {row} of reportForms){if(signal.aborted)throw new Error('Cancelled');setExportProgress(`Record ${completed+1} of ${total}`);details(row.configuration_snapshot?.form_name??row.form_key,fields(row).filter(f=>!mediaTypes.has(f.field_type)).map(f=>[f.field_label,row.field_values[f.field_key]]));await appendMedia(doc,layout,`${row.configuration_snapshot?.form_name??row.form_key} | ${row.submission_id}`,fields(row).filter(f=>mediaTypes.has(f.field_type)).map(f=>({label:f.field_label,signature:f.field_type==='signature',value:row.field_values[f.field_key]})),signal,failures);completed++;}
      if(failures.length)details('Attachment failures',failures.map((f,i)=>[String(i+1),f]));
      if(signal.aborted)throw new Error('Cancelled');setExportProgress('Generating PDF…');
      if(!doc.getPageCount()){alert('No attachments in filtered records.');return;}
      const bytes=await doc.save();if(signal.aborted)return;const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));setReadyPdf(url);
    }catch(e){if(!signal.aborted){console.error('PDF export failed',e);setPdfError('PDF export failed: '+(e instanceof Error?e.message:JSON.stringify(e)));}}finally{exportController.current=null;setMediaExporting(false);setExportProgress('');}
  }
  // Export the rendered data columns, in the same order as the visible table.
  function exportVisible(kind: 'csv' | 'pdf') {
    const table = document.getElementById('manager-unified-records');
    if (!table || !layoutReady || customLoading || customError || layoutError) return;
    const headers = ['Source',...activeColumns.map(c => c.label)];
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

  const stats = [
    ['Packages', allPackages.length, 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M8 4.5l9 5'],
    ['Pending',allPackages.filter(p=>p.status==='Pending').length,'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0'],
    ['Delivered',allPackages.filter(p=>p.status==='Delivered').length,'M8 12l3 3 5-6 M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0'],
    ['Unattended',allPackages.filter(p=>p.status==='Unattended').length,'M12 3 2 20h20L12 3z M12 9v4m0 3v.3'],
    ['Submissions',customLoading?'…':customError?'—':customRows.length,'M5 3h10l4 4v14H5z M14 3v5h5M9 12h6M9 16h4']
  ] as const;
  return (
    <div className={styles.log}>
      <div className={styles.title}>
        <h2>Main Log</h2>
        <button type="button" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white"
          aria-expanded={creating} onClick={()=>{setCreating(!creating);setNotice('');setNewForm(published.some(f=>f.key===source)?source:'');}}>
          {creating?'Close new record':'+ Add record'}
        </button>
      </div>
      <div className={styles.stats}>
        {stats.map(([label,count,path])=><div key={label}>
          <svg width="36" height="36" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>
          <div><span>{label}</span><strong>{count}</strong></div>
        </div>)}
      </div>
        {creating && <section className="my-3 space-y-3 rounded-xl border border-slate-200 p-4">
          <label className="font-medium">Record type
            <select className="ml-3 rounded border p-2" value={newForm}
              onChange={e=>{if(e.target.value==='intake')openIntake();else setNewForm(e.target.value);}}>
              <option value="">Choose a form</option>
              <option value="intake">Package Intake</option>
              {published.map(f=><option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
          </label>
          <p className="text-sm text-slate-600">Each submission adds one row. Publish a new record type in Workspace Studio.</p>
          {newForm && <WorkflowForm key={newForm} formKey={newForm} directory={directory} onSaved={()=>{
            setNotice('Record saved. If it is hidden, clear the search, date and status filters.');
            setCreating(false);setSource('all');setRevision(v=>v+1);
          }}/>}
        </section>}
        {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}

      <div className={styles.panel}>
        <div className={styles.filters}>
          {filters}
          <select aria-label="Data source" value={source} onChange={e=>{setSource(e.target.value);setDetail('');setFormSelection([]);if(e.target.value!=='all'&&e.target.value!=='packages')selectedIds.forEach(toggleRowSelection);}}><option value="all">All sources</option><option value="packages">Packages</option>{[...sources.entries()].map(([key,name])=><option key={key} value={key}>{name}</option>)}</select>
          <button type="button" title="Refresh custom records" aria-label="Refresh custom records" className={styles.icon} onClick={()=>setRevision(v=>v+1)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 11a8 8 0 1 0-2 7M20 4v7h-7"/></svg>
          </button>
          <button type="button" className={styles.icon} aria-expanded={showColumns} onClick={()=>setShowColumns(!showColumns)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/></svg>Columns
          </button>
        </div>
        {layoutReady&&<div className={styles.editor} hidden={!showColumns}><ColumnEditor expanded columns={columns} dictionary={dictionary} onPublish={setColumns}/></div>}
        {(customError||layoutError)&&<p role="alert" className="p-3 text-sm text-red-700">{customError||layoutError}</p>}
        {bulkActions}
        <div className={styles.tools}>
          <strong>{customLoading?'Loading…':selectedCount?selectedCount+' selected':visibleCount+(visibleCount===1?' record':' records')}</strong>
          <div className={styles.paging}>
            {[-1,1].map(direction=>{
              const label=direction<0?'Previous columns':'Next columns';
              return <button key={label} type="button" aria-label={label} title={label} onClick={()=>moveColumns(direction)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={direction<0?'M15 6l-6 6 6 6':'M9 6l6 6-6 6'}/></svg>
              </button>;
            })}
          </div>
          {pdf.control}
        <button type="button" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          disabled={customLoading || !!customError || !pdf.count} onClick={printReport}>
          Export PDF ({pdf.count})
        </button>

          <details ref={exportsMenu} className={styles.more} onKeyDown={e=>{
            if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}
          }}>
            <summary>More exports</summary>
            <div>
        <button type="button" className="border rounded p-2" disabled={!layoutReady || customLoading || !!customError || !!layoutError || !activeColumns.length} onClick={()=>exportVisible('csv')}>Export unified CSV</button>
        {csvActions}
          <button type="button" className="border rounded p-2" disabled={!layoutReady || customLoading || !!customError || !!layoutError || !activeColumns.length} onClick={()=>exportVisible('pdf')}>Print filtered table</button>
          <button type="button" className="border rounded p-2" disabled={mediaExporting||customLoading||!!customError||!visibleCount} onClick={()=>void exportMediaPdf()}>
            {mediaExporting?exportProgress:"Download with PDF attachments"}
          </button>
          {mediaExporting&&<button type="button" onClick={()=>exportController.current?.abort()}>Cancel export</button>}
          {readyPdf&&<a className="rounded bg-blue-700 px-3 py-2 text-white" href={readyPdf} download="unified-record-report.pdf">Download ready PDF</a>}
          {readyPdf&&<a className="border rounded p-2" href={readyPdf} target="_blank" rel="noopener noreferrer">Open PDF</a>}
          {pdfError&&<span role="alert" className="text-red-700">{pdfError}</span>}

            </div>
          </details>
        </div>
        <div ref={scrollArea} className={styles.scroll} tabIndex={0} role="region" aria-label="Main Log records">
      <table id={customFilter ? 'manager-unified-records' : undefined} className="w-full text-left border-collapse text-sm">

        {/* Table Header */}
        <thead>
          <tr className="border-b-2 border-gray-200 text-gray-700">

            <th className="py-2.5 px-2">
              <input
                type="checkbox"
                disabled={!visibleCount || customLoading}
                checked={allChecked}
                onChange={toggleVisibleRows}
                aria-label="Select all filtered rows"
              />
            </th>

            <th className="px-2 py-2.5">Source</th>
            {activeColumns.map(c=><th key={c.id} className="py-2.5 px-2 font-extrabold">{c.label}</th>)}
            <th className="py-2.5 px-2 font-extrabold">
              Actions
            </th>

          </tr>
        </thead>

        {/* Table Body */}
        <tbody className="divide-y divide-gray-200">

          {logRows.map(entry=>{
            if('form' in entry) {
              const {row,values}=entry.form;
              return <tr key={'custom:'+row.submission_id} className="bg-blue-50/40">
            <td className="p-2">
              <input type="checkbox" aria-label={`Select submission ${row.submission_id}`}
                checked={formSelection.includes(row.submission_id)}
                onChange={()=>setFormSelection(ids=>ids.includes(row.submission_id)
                  ? ids.filter(id=>id!==row.submission_id) : [...ids,row.submission_id])}/>
            </td>
            <td className="min-w-40 px-2 py-3">
              <button className="text-left font-semibold text-blue-800 underline" onClick={()=>setDetail(row.submission_id)}>
                {row.configuration_snapshot?.form_name || sources.get(row.form_key) || row.form_key}
              </button>
              <div className="text-xs text-slate-600">{row.submission_id.slice(0,8)} · {formatDateTime(row.submitted_at)}</div>
              {links[row.submission_id] && <span className="text-xs text-teal-800">Linked to package</span>}
            </td>
            {activeColumns.map(c=><td key={c.id} className="p-2">{c.target==='legacy:0'?formatValue(allPackages.find(p=>p.id===links[row.submission_id])?.internal_tracking_number ?? values.internal_tracking_number):c.target==='legacy:1'?formatValue(values.tracking_number):c.target==='legacy:2'?formatValue(values.recipient_name):c.target==='legacy:3'?[values.building,values.room_number].filter(v=>v!=null).map(formatValue).join(' / ')||'—':c.target==='legacy:5'?formatDateTime(row.submitted_at):c.target==='legacy:10'?'Custom':c.target.startsWith('legacy:')?'—':renderValue(c.target,readSourceTarget(c.target)?formColumn(c.target,row):values[c.target])}</td>)}
            <td className="p-2"><button className="underline text-blue-700" onClick={()=>{setDetail(detail===row.submission_id?'':row.submission_id);}}>View</button></td>
          </tr>;
            }
            const {pkg}=entry;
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
              <Fragment key={idStr}>
              <tr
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

                <td className="px-2 py-3 text-sm font-medium"><span className={styles.source}>{isUnattended?'Security Guard Intake':'Package Intake'}</span></td>
{activeColumns.map(c=><Fragment key={c.id}>{(()=>{switch(c.target){case "legacy:0": return (<td className="py-2.5 px-2">
                  <div className="font-extrabold text-blue-800 whitespace-nowrap">
                    {pkg.internal_tracking_number || '—'}
                  </div>

                  {isUnattended && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      Unattended Mail
                    </span>
                  )}
                </td>);case "legacy:1": return (<td className={styles.tracking}>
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
                    data-status={pkg.status} aria-label="Package status update" value={pkg.status || 'Pending'}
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
                  <div className="flex flex-wrap items-center gap-2 min-w-[205px]">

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

                    <button type="button" className="text-xs underline text-blue-700"
                      aria-expanded={detail === 'package:'+idStr}
                      onClick={()=>setDetail(detail === 'package:'+idStr ? '' : 'package:'+idStr)}>
                      Saved sections
                    </button>
                    {related(pkg.id).map(({row})=><button key={row.submission_id} className="text-xs underline text-blue-700" onClick={()=>{setDetail(row.submission_id);}}>Related: {row.configuration_snapshot?.form_name??row.form_key}</button>)}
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
              {detail === 'package:'+idStr && <tr>
                <td colSpan={activeColumns.length+3} className="p-4">
                  <DynamicRecordViewer packageId={pkg.id} deliveryId={pkg.delivery_id} externalPickupId={pkg.external_pickup_id}/>
                </td>
              </tr>}
              </Fragment>
            );
          })}

          {shownPackages.length===0&&visibleCustom.length===0&&!customLoading&&<tr><td colSpan={activeColumns.length+3} className="p-4">No matching records.</td></tr>}
        </tbody>
      </table>
        </div>
      </div>
      {customRows.filter(({row})=>row.submission_id===detail).map(({row})=><section ref={detailsPanel} key={row.submission_id} className="border rounded p-4 space-y-3"><h3 className="font-bold">Submission {row.submission_id}</h3><div className="border rounded p-3 space-y-2"><strong>Package relationship</strong><p className="text-sm">{relationshipStatus[row.submission_id]}</p>{links[row.submission_id]&&<p className="text-xs">Package: {allPackages.find(p=>p.id===links[row.submission_id])?.internal_tracking_number??links[row.submission_id]}</p>}<p className="text-xs text-slate-500">Configure automatic matching in Data Connections.</p></div>{connectedForms(row).map(({row:other}) => (
          <button type="button" className="mr-3 text-sm text-blue-700 underline" key={other.submission_id}
            onClick={()=>setDetail(other.submission_id)}>
            View {other.configuration_snapshot?.form_name || other.form_key} · {formatDateTime(other.submitted_at)}
          </button>
        ))}
        <CustomRecordActions key={row.submission_id} row={row} onDone={()=>{setDetail('');setRevision(v=>v+1);}}/><SubmissionDetails row={row}/></section>)}
    </div>
  );
}
