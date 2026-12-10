'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {loadWorkspaceBindings,projectRecord} from '@/lib/workspaceBindings';
import {formatValue,mediaTypes,attachmentPaths} from '@/lib/recordFields';
import {fields,type RecordRow} from '@/components/records/CustomRecords';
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


  const [customRows,setCustomRows]=useState<{row:RecordRow; values:Record<string,unknown>}[]>([]);
  const [customError,setCustomError]=useState('');
  const [customLoading,setCustomLoading]=useState(true);
  const [detail,setDetail]=useState<string>('');
  const [revision,setRevision]=useState(0);
  const [source,setSource]=useState('all');
  useEffect(()=>{let live=true; async function load(){
    setCustomLoading(true);setCustomError('');setCustomRows([]);
    try {
      const auth=await supabase.rpc('is_manager'); if(auth.error||auth.data!==true) throw new Error('Manager access required');
      const {bindings}=await loadWorkspaceBindings();
      const all=new Map<string,RecordRow>();
      for(const table of ['form_submissions','universal_submission_records']) for(let offset=0;;offset+=200){
        const {data,error}=await supabase.from(table).select('form_id,id,submission_id,form_key,configuration_version,submitted_at,field_values,configuration_snapshot').like('form_key','custom_%').order('id').range(offset,offset+199);
        if(error) throw error;
        for(const row of (data??[]) as RecordRow[]) if(row.form_key.startsWith('custom_')) all.set(row.submission_id,row);
        if(!data||data.length<200) break;
      }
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
      <table className="w-full text-left border-collapse text-sm">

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

            <th className="py-2.5 px-2 font-extrabold">
              Internal Tracking #
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Company Tracking #
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Addressee
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Destination
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Found Location
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Intake / Received (HST)
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Released (HST)
            </th>
            <th className="py-2.5 px-2 font-extrabold">
              Release Method
            </th>
            <th className="py-2.5 px-2 font-extrabold">
              Delivered By
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Picked Up By
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Status
            </th>

            <th className="py-2.5 px-2 font-extrabold">
              Review Status
            </th>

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

                {/* Internal Tracking Number */}
                <td className="py-2.5 px-2">
                  <div className="font-extrabold text-blue-800 whitespace-nowrap">
                    {pkg.internal_tracking_number || '—'}
                  </div>

                  {isUnattended && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      Unattended Mail
                    </span>
                  )}
                </td>

                {/* Carrier Tracking Number */}
                <td className="py-2.5 px-2">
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
                </td>

                {/* Recipient Information */}
                <td className="py-2.5 px-2">
                  <div className="font-bold text-gray-900">
                    {pkg.recipient_name || 'Unknown'}
                  </div>

                  <div className="text-xs text-gray-500">
                    {pkg.recipient_email || '—'}
                  </div>
                </td>

                {/* Intended Destination */}
                <td className="py-2.5 px-2">
                  <div className="font-semibold">
                    {pkg.building || '—'}
                  </div>

                  {pkg.room_number && (
                    <div className="text-xs text-gray-500">
                      Room: {pkg.room_number}
                    </div>
                  )}
                </td>

                {/* Found Location */}
                <td className="py-2.5 px-2">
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
                </td>

                {/* Received Information */}
                <td className="py-2.5 px-2 text-xs">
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
                </td>

                <td className="py-2.5 px-2 text-xs whitespace-nowrap">
                  {formatDateTime(pkg.delivered_at)}
                </td>
                <td className="py-2.5 px-2 text-xs font-semibold">
                  {pkg.release_method || (pkg.external_pickup_id ? 'External Pickup' : pkg.delivery_id ? 'Internal Delivery' : '—')}
                </td>
                {/* Delivering Staff */}
                <td className="py-2.5 px-2 text-xs">
                  <div className="font-semibold text-gray-900">
                    {pkg.delivered_by || '—'}
                  </div>
                  {pkg.delivered_by_position && (
                    <div className="text-xs text-gray-500">
                      {pkg.delivered_by_position}
                    </div>
                  )}
                </td>

                {/* Picked Up By */}
                <td className="py-2.5 px-2 font-semibold text-gray-900">
                  {pkg.picked_up_by || '—'}
                </td>

                {/* Package Status */}
                <td className="py-2.5 px-2">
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
                </td>

                {/* Review Status */}
                <td className="py-2.5 px-2">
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
                </td>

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

          {visibleCustom.map(({row,values})=><tr key={'custom:'+row.submission_id} className="bg-blue-50/40">
            <td className="p-2">—</td><td className="p-2"><strong>{row.configuration_snapshot?.form_name??row.form_key}</strong><div className="text-xs">Custom submission</div></td>
            <td className="p-2">{formatValue(values.tracking_number)}</td><td className="p-2 font-bold">{formatValue(values.recipient_name)}</td>
            <td className="p-2">{[values.building,values.room_number].filter(v=>v!=null).map(formatValue).join(' / ')||'—'}</td><td>—</td><td className="p-2">{formatDateTime(row.submitted_at)}</td><td>—</td><td>—</td><td>—</td><td>—</td><td>Custom</td><td>—</td>
            <td className="p-2"><button className="underline text-blue-700" onClick={()=>setDetail(detail===row.submission_id?'':row.submission_id)}>View</button></td>
          </tr>)}
          {shownPackages.length===0&&visibleCustom.length===0&&!customLoading&&<tr><td colSpan={14} className="p-4">No matching records.</td></tr>}
        </tbody>
      </table>
      {visibleCustom.filter(({row})=>row.submission_id===detail).map(({row})=><section key={row.submission_id} className="border rounded p-4 space-y-3"><h3 className="font-bold">Submission {row.submission_id}</h3>{fields(row).map(f=><div key={f.field_key}><p className="font-semibold">{f.field_label}</p>{mediaTypes.has(f.field_type)?attachmentPaths(row.field_values[f.field_key]).map((path,i)=><SavedAttachment key={i} path={path} type={f.field_type} label={f.field_label}/>):<p className="whitespace-pre-wrap break-words">{formatValue(row.field_values[f.field_key])}</p>}</div>)}</section>)}
    </div>
  );
}
