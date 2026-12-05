'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

type Settings = { manual_cleanup_enabled: boolean; storage_capacity_bytes: number; enabled: boolean; retention_months: number; start_date: string; end_date: string | null; last_cleanup_at: string | null };
type StorageUsage = { total_bytes: number; total_files: number; unknown_file_sizes: number; measured_at: string; buckets: { bucket_id: string; bucket_name: string; file_count: number; bytes_used: number }[] };
const formatBytes = (n: number) => n >= 1e9 ? `${(n/1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n/1e6).toFixed(2)} MB` : n >= 1e3 ? `${(n/1e3).toFixed(1)} KB` : `${n} B`;
type Schedule = { id: string; log_month: string; scheduled_delete_date: string; status: string; hold_reason: string | null; manually_adjusted: boolean; packages_deleted: number };
type Recovery = { schedule_id: string; log_month: string; recoverable_until: string | null; purge_hold: boolean; purge_hold_reason: string | null; package_count: number; can_restore: boolean };
type History = { id: string; started_at: string; status: string; packages_deleted: number; deliveries_deleted: number; external_pickups_deleted: number; photos_deleted: number; signatures_deleted: number; custom_media_deleted: number; error_message: string | null };
const btn = 'rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40';
const primary = `${btn} bg-blue-700 text-white`;
const panel = 'space-y-4 rounded-xl border bg-white p-5';
const input = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';
const date = (v: string | null) => v ? new Date(v).toLocaleString('en-US', {timeZone:'Pacific/Honolulu'}) + ' HST' : '—';
const month = (v: string) => new Date(v + 'T12:00:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Pacific/Honolulu',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

export default function DataRetentionTab() {
  const [settings,setSettings] = useState<Settings|null>(null);
  const [usage,setUsage] = useState<StorageUsage|null>(null);
  const [usageError,setUsageError] = useState('');
  const [manualOpen,setManualOpen] = useState(false);
  const [manualMonth,setManualMonth] = useState('');
  const [confirmation,setConfirmation] = useState('');
  const [manualPreview,setManualPreview] = useState<Record<string,unknown>|null>(null);
  const [months,setMonths] = useState(3);
  const [schedules,setSchedules] = useState<Schedule[]>([]);
  const [recovery,setRecovery] = useState<Recovery[]>([]);
  const [history,setHistory] = useState<History[]>([]);
  const [preview,setPreview] = useState<Record<string,unknown>|null>(null);
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const lock = useRef(false);
  async function rpc(name:string,args:Record<string,unknown> = {}) {
    const {data,error} = await supabase.rpc(name,args);
    if(error) throw error;
    return data;
  }
  async function loadUsage() {
    setUsageError('');
    setManualPreview(null);setConfirmation('');
    try {
      const data = await rpc('get_mailroom_storage_usage');
      if (!data || !Array.isArray(data.buckets) || !Number.isFinite(Number(data.total_bytes))) throw new Error('Unexpected storage usage response');
      setUsage(data as StorageUsage);
    } catch {
      setUsage(null);
      setUsageError('Unable to load storage usage. Refresh to try again.');
    }
  }
  async function load() {
    const [s,b,r,h] = await Promise.all([
      supabase.from('data_retention_settings').select('*').eq('id',1).single(),
      supabase.from('monthly_deletion_schedules').select('*').order('log_month',{ascending:false}),
      rpc('get_recently_deleted_packages'),
      supabase.from('data_cleanup_history').select('*').order('started_at',{ascending:false}).limit(50)
    ]);
    if(s.error) throw s.error; if(b.error) throw b.error; if(h.error) throw h.error;
    if(!Array.isArray(r)) throw new Error('Unexpected recovery response');
    setSettings(s.data as Settings); setMonths(s.data.retention_months);
    setSchedules((b.data||[]) as Schedule[]); setRecovery(r as Recovery[]); setHistory((h.data||[]) as History[]); setPreview(null);
    await loadUsage();
  }
  async function run(action:()=>Promise<void>) {
    if(lock.current) return; lock.current=true; setBusy(true); setError(''); setNotice('');
    try { await action(); } catch(e) {setError(typeof e==='object' && e!==null && 'message' in e ? String(e.message):String(e));}
    finally {lock.current=false;setBusy(false);}
  }
  useEffect(()=>{void run(load);},[]);
  function mutate(name:string,args:Record<string,unknown>,msg:string) {
    void run(async()=>{await rpc(name,args); try {await load();setNotice(msg);} catch(e){setNotice('Change saved. Refresh to see updated records.');throw e;}});
  }
  function scheduleAction(s:Schedule,action:string) {
    let newDate:string|null=null; let reason:string|null=null;
    if(action==='reschedule') {newDate=window.prompt('New deletion date (YYYY-MM-DD)',s.scheduled_delete_date);if(!newDate)return;if(!/^\d{4}-\d{2}-\d{2}$/.test(newDate)){setError('Enter a date in YYYY-MM-DD format.');return;}}
    if(action==='hold'||action==='cancel'){reason=window.prompt('Reason for '+action);if(reason===null)return;}
    if(!window.confirm(`${action} schedule for ${month(s.log_month)}?`))return;
    mutate('manage_monthly_deletion_schedule',{p_schedule_id:s.id,p_action:action,p_new_date:newDate,p_reason:reason},'Schedule updated.');
  }
  function hold(r:Recovery) {
    const reason=r.purge_hold?null:window.prompt('Reason for permanent deletion hold');
    if(!r.purge_hold && reason===null)return;
    if(!window.confirm(r.purge_hold?'Release permanent deletion hold?':'Protect this batch from permanent deletion?'))return;
    mutate('manage_permanent_deletion_hold',{p_schedule_id:r.schedule_id,p_hold:!r.purge_hold,p_reason:reason},'Recovery hold updated.');
  }
  function extend(r:Recovery){const raw=window.prompt('Extend recovery by how many days?','30');if(raw===null)return;const days=Number(raw);if(!Number.isInteger(days)||days<1||days>365){setError('Enter 1–365 whole days.');return;}mutate('extend_monthly_recovery',{p_schedule_id:r.schedule_id,p_days:days},'Recovery extended.');}
  const capacity = Number(settings?.storage_capacity_bytes);
  const percent = usage && capacity > 0 ? Number(usage.total_bytes) / capacity * 100 : null;
  const barColor = percent === null ? 'bg-gray-400' : percent >= 90 ? 'bg-red-600' : percent >= 70 ? 'bg-amber-500' : 'bg-green-600';
  return <div className="space-y-5 text-gray-900">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-bold">Data Retention</h2><p className="text-sm text-gray-500">Monthly retention and recovery · Hawaiʻi time</p></div><button className={btn} disabled={busy} onClick={()=>void run(load)}>Refresh</button></div>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice&&<p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}{busy&&<p role="status" className="text-sm text-gray-500">Loading / saving…</p>}
    {settings&&<>
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">Storage Usage</h3><p className="text-xs text-gray-500">Supabase project file storage</p></div><button className={btn} disabled={busy} onClick={()=>void run(loadUsage)}>Refresh usage</button></div>
      {usageError&&<p role="alert" className="text-sm text-red-700">{usageError}</p>}
      {usage&&<>
        <div className="flex flex-wrap items-end justify-between gap-2"><div><span className="text-3xl font-bold">{formatBytes(Number(usage.total_bytes))}</span><span className="text-sm text-gray-500"> / {capacity>0?formatBytes(capacity):'Capacity not configured'}</span></div>{percent!==null&&<strong>{percent.toFixed(1)}% used</strong>}</div>
        {percent!==null&&<><div role="progressbar" aria-label="Storage usage against configured capacity" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.max(0,percent))} className="h-3 overflow-hidden rounded-full bg-gray-200"><div className={`h-full rounded-full ${barColor}`} style={{width:`${Math.min(100,Math.max(0,percent))}%`}}/></div><div className="flex flex-wrap justify-between gap-2 text-sm text-gray-600"><span>{usage.total_files} files</span><span>{formatBytes(Math.max(0,capacity-Number(usage.total_bytes)))} remaining against configured capacity</span></div>{percent>=70&&<p className={`text-sm font-semibold ${percent>=90?'text-red-700':'text-amber-700'}`}>{percent>=100?'Configured capacity reached or exceeded.':percent>=90?'Storage is approaching capacity. Review historical records.':'Storage usage is increasing.'}</p>}</>}
        {usage.unknown_file_sizes>0&&<p className="text-sm text-amber-700">{usage.unknown_file_sizes} files have unknown sizes. Usage may be underestimated.</p>}
        <div className="space-y-3 border-t pt-3"><h4 className="text-sm font-bold">Storage breakdown</h4>{usage.buckets.map(b=><div key={b.bucket_id} className="space-y-1"><div className="flex flex-wrap justify-between gap-2 text-sm"><span>{({'package-photos':'Package photos','signatures':'Delivery signatures','external-pickup-signatures':'External pickup signatures','custom-form-media':'Custom form attachments'} as Record<string,string>)[b.bucket_id]||b.bucket_name} <span className="text-xs text-gray-500">({b.file_count} files)</span></span><strong>{formatBytes(Number(b.bytes_used))}</strong></div><div className="h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-blue-600" style={{width:`${Number(usage.total_bytes)>0?Math.min(100,Number(b.bytes_used)/Number(usage.total_bytes)*100):0}%`}}/></div></div>)}</div>
        <p className="text-xs text-gray-500">Measured: {date(usage.measured_at)}. Capacity is a configured project budget, not a verified billing quota. File storage only; excludes database size and bandwidth.</p>
      </>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><div><h4 className="text-sm font-bold">Manual permanent cleanup</h4><p className="text-xs text-gray-500">Review historical records to reclaim storage.</p></div><button className={btn+' text-red-700'} disabled={busy} onClick={()=>{setManualOpen(v=>!v);setManualPreview(null);setConfirmation('');}}>{manualOpen?'Close cleanup':'Manage cleanup'}</button></div>
      {manualOpen&&<div className="space-y-4 rounded-lg border p-4">
        <p className="text-sm text-gray-600">Preview completed historical months. No records or files are deleted by this preview.</p>
        <div className="flex flex-wrap items-end gap-3"><label className="grid gap-1 text-sm">Delivery month<input type="month" className={input} value={manualMonth} disabled={busy} onChange={e=>{setManualMonth(e.target.value);setManualPreview(null);setConfirmation('');}}/></label><button className={primary} disabled={busy||!manualMonth} onClick={()=>void run(async()=>{setManualPreview(null);setConfirmation('');const url=process.env.NEXT_PUBLIC_SUPABASE_URL;if(!url)throw new Error('Supabase URL missing');const result=await rpc('preview_confirmed_manual_cleanup',{p_log_month:manualMonth+'-01',p_storage_host:new URL(url).hostname});if(!result||typeof result!=='object')throw new Error('Unexpected cleanup preview');setManualPreview(result as Record<string,unknown>);})}>Preview cleanup</button></div>
        {manualPreview&&<><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{[['Eligible packages','packages_eligible'],['Eligible deliveries','deliveries_eligible'],['Eligible pickups','external_pickups_eligible'],['Protected packages','protected_packages'],['Shared files protected','shared_files_protected'],['Reclaimable files','estimated_reclaimable_files']].map(([label,key])=><div key={key} className="rounded-lg border p-3"><p className="text-xs text-gray-500">{label}</p><strong className="text-xl">{String(manualPreview[key]??'Unavailable')}</strong></div>)}</div>
        <div className="rounded-lg bg-slate-50 p-3 text-sm"><p>Estimated reclaimable storage: <strong>{manualPreview.estimate_complete===true&&manualPreview.estimated_reclaimable_bytes!=null?formatBytes(Number(manualPreview.estimated_reclaimable_bytes)):'Unavailable'}</strong></p>{usage&&usage.unknown_file_sizes===0&&manualPreview.estimate_complete===true&&manualPreview.estimated_reclaimable_bytes!=null&&<p>Estimated usage after cleanup: {formatBytes(Math.max(0,Number(usage.total_bytes)-Number(manualPreview.estimated_reclaimable_bytes)))}</p>}{manualPreview.estimate_complete!==true&&<p className="text-amber-700">Unverified references or sizes: {String(manualPreview.unverified_references??'Unknown')}. Storage estimate is incomplete.</p>}</div></>}
        <p className="text-sm text-red-700">Permanent deletion cannot be undone through the application. Files are removed asynchronously; refresh usage after the worker finishes.</p>
        {manualPreview?.blocked===true&&<p className="text-sm text-amber-700">This month is protected by a manager hold or recovery schedule.</p>}
        {!settings.manual_cleanup_enabled&&<p className="text-sm text-gray-500">Manual execution is disabled in the database.</p>}
        <label className="grid gap-1 text-sm">Type DELETE to confirm<input className={input} value={confirmation} disabled={busy||!settings.manual_cleanup_enabled} onChange={e=>setConfirmation(e.target.value)}/></label>
        <button className={btn+' text-red-700'} disabled={busy||!settings.manual_cleanup_enabled||manualPreview?.blocked===true||manualPreview?.estimate_complete!==true||typeof manualPreview?.scope_token!=='string'||Number(manualPreview?.packages_eligible??0)<=0||confirmation!=='DELETE'} onClick={()=>void run(async()=>{const url=process.env.NEXT_PUBLIC_SUPABASE_URL;if(!url)throw new Error('Supabase URL missing');const result=await rpc('execute_confirmed_manual_cleanup',{p_log_month:manualMonth+'-01',p_confirmation:confirmation,p_scope_token:manualPreview?.scope_token,p_storage_host:new URL(url).hostname});setManualPreview(null);setConfirmation('');setNotice(`Deleted ${result.packages_deleted} packages. ${result.media_queued} file jobs queued.`);try{await load();}catch(e){setNotice('Deletion committed. Refresh to see current usage.');throw e;}})}>Permanently delete</button>
      </div>}
    </section>
    <section className={panel}><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">Automatic Cleanup</h3><span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold">{settings.enabled?'Enabled':'Paused'}</span></div><p className="text-sm text-gray-600">Expired completed records are permanently deleted when automatic cleanup is enabled.</p><div className="flex flex-wrap gap-2"><button className={btn} disabled={busy||!settings.enabled} onClick={()=>mutate('manage_automatic_deletion',{p_action:'pause'},'Automatic cleanup paused.')}>Pause all</button><button className={primary} disabled={busy||settings.enabled||!settings.manual_cleanup_enabled} onClick={()=>{if(window.confirm("Enable automatic permanent deletion of expired records?"))mutate("manage_automatic_deletion",{p_action:"resume"},"Automatic cleanup enabled.");}}>Resume all</button><button className={btn} disabled={busy} onClick={()=>mutate('manage_automatic_deletion',{p_action:'review_overdue'},'Overdue schedules placed on hold.')}>Hold overdue schedules</button></div><p className="text-xs text-gray-500">Last cleanup: {date(settings.last_cleanup_at)}</p></section>
    <section className={panel}><h3 className="font-bold">Retention Settings</h3><div className="flex flex-wrap items-end gap-3"><label className="grid gap-1 text-sm">Full calendar months to retain<input className={input} type="number" min={1} max={120} value={months||''} disabled={busy} onChange={e=>setMonths(Number(e.target.value))}/></label><button className={primary} disabled={busy || !Number.isInteger(months) || months < 1 || months > 120 || months === settings.retention_months} onClick={()=>{if(window.confirm(`Change retention from ${settings.retention_months} to ${months} full calendar months? Existing holds remain protected.`)) mutate('update_monthly_retention_period',{p_months:months},'Retention period saved and schedules updated.');}}>Save retention period</button></div><p className="text-sm text-gray-600">Current policy: {settings.retention_months} full months after the delivery month, followed by permanent deletion. Pending packages and unresolved reports are protected.</p><p className="text-xs text-gray-500">Changing the retention period updates eligible schedules. Newly overdue schedules require manager review. Enter 1–120 whole months.</p></section>
    <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Monthly Deletion Schedule</h3><button className={primary} disabled={busy} onClick={()=>mutate('generate_monthly_deletion_schedules',{},'Monthly schedules generated. Review overdue dates.')}>Generate schedules</button></div><p className="text-sm text-gray-500">Dates are earliest automatic deletion dates. Overdue schedules require review.</p>{!schedules.length&&<p className="text-sm text-gray-500">No monthly schedules yet.</p>}{schedules.map(s=><div key={s.id} className="rounded-lg border p-4 space-y-2"><div className="flex flex-wrap justify-between gap-2"><strong>{month(s.log_month)}</strong><span className="rounded bg-gray-100 px-2 py-1 text-xs">{s.status==='scheduled'&&s.scheduled_delete_date<today()?'Overdue — review required':s.status.replace(/_/g,' ')}</span></div><p className="text-sm">Deletion date: {s.scheduled_delete_date} {s.manually_adjusted?'(adjusted)':''}</p>{s.hold_reason&&<p className="text-sm text-gray-600">{s.hold_reason}</p>}{['scheduled','on_hold','cancelled'].includes(s.status)&&<div className="flex flex-wrap gap-2">{['hold','resume','reschedule','reset','cancel'].map(a=><button key={a} className={btn} disabled={busy||(a==='hold'&&s.status!=='scheduled')||(a==='resume'&&s.status==='scheduled')||(a==='cancel'&&s.status==='cancelled')} onClick={()=>scheduleAction(s,a)}>{a[0].toUpperCase()+a.slice(1)}</button>)}</div>}</div>)}</section>
    <section className={panel}><h3 className="font-bold">Recently Deleted / Recovery</h3>{!recovery.length&&<p className="text-sm text-gray-500">No archived batches available.</p>}{recovery.map(r=><div key={r.schedule_id} className="space-y-2 rounded-lg border p-4"><div className="flex justify-between gap-2"><strong>{month(r.log_month)}</strong><span className="text-sm">{r.package_count} packages</span></div><p className="text-sm">Recovery deadline: {date(r.recoverable_until)}</p>{r.purge_hold&&<p className="text-sm font-semibold text-amber-700">Permanent deletion on hold: {r.purge_hold_reason||'Manager hold'}</p>}<div className="flex flex-wrap gap-2"><button className={primary} disabled={busy||!r.can_restore} onClick={()=>{if(window.confirm('Restore all archived packages in this batch?'))mutate('restore_monthly_deleted_packages',{p_schedule_id:r.schedule_id},'Packages restored.');}}>Restore packages</button><button className={btn} disabled={busy} onClick={()=>extend(r)}>Extend recovery</button><button className={btn} disabled={busy} onClick={()=>hold(r)}>{r.purge_hold?'Release hold':'Hold permanent deletion'}</button><button className={btn} disabled={busy} onClick={()=>void run(async()=>{setPreview(null);const p=await rpc('preview_monthly_permanent_deletion',{p_schedule_id:r.schedule_id});setPreview(p as Record<string,unknown>);})}>Preview permanent deletion</button></div></div>)}{preview&&<div className="rounded-lg bg-slate-50 p-4 text-sm"><h4 className="font-bold">Permanent deletion preview — no deletion performed</h4>{Object.entries(preview).filter(([k])=>['log_month','packages','deliveries','external_pickups','custom_field_values','media_references_to_review','preliminary_purge_eligible'].includes(k)).map(([k,v])=><p key={k}>{k.replace(/_/g,' ')}: {String(v)}</p>)}</div>}</section>
    <section className={panel}><h3 className="font-bold">Cleanup History</h3><p className="text-xs text-gray-500">Most recent 50 runs</p>{!history.length&&<p className="text-sm text-gray-500">No cleanup runs recorded.</p>}{history.map(h=><div key={h.id} className="rounded-lg border p-3 text-sm"><div className="flex justify-between gap-2"><strong>{date(h.started_at)}</strong><span>{h.status}</span></div><p className="mt-1 text-gray-600">Packages: {h.packages_deleted??0} · Deliveries: {h.deliveries_deleted??0} · Pickups: {h.external_pickups_deleted??0} · Photos: {h.photos_deleted??0} · Signatures: {h.signatures_deleted??0} · Custom files: {h.custom_media_deleted??0}</p>{h.error_message&&<p className="text-red-700">{h.error_message}</p>}</div>)}</section>
    </>}
  </div>;
}
