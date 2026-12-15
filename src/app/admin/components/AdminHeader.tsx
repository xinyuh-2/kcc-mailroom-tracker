'use client';

import { useEffect, useState } from 'react';
import { defaultNavigation, loadNavigation } from '@/lib/workspaceNavigation';
import type { AdminView, AdminPackageRow } from '../types';

interface AdminHeaderProps {
  activeView: AdminView;
  setActiveView: (view: AdminView) => void;
  packages: AdminPackageRow[];
  filteredPackages: AdminPackageRow[];
}
const labels: Record<string, string> = {records:'Main Log', intake:'Intake', delivery:'Delivery', staff:'Staff', guards:'Security Guards', 'guard-intake':'Security Guard Intake', 'external-pickup':'External Pickup', unattended:'Unattended Mail', 'data-retention':'Data Retention'};
const paths: Record<string,string> = {records:'M3 4h18v16H3z M3 9h18 M9 9v11',intake:'M12 3v12m-5-5 5 5 5-5 M4 16v5h16v-5',delivery:'M12 16V3m-5 5 5-5 5 5 M4 16v5h16v-5',staff:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 8',guards:'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11',unattended:'M3 5h18v14H3z M3 5l9 8 9-8',settings:'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6'};
function NavIcon({name}:{name:string}) {return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0"><path d={paths[name]||paths.records}/></svg>}
export default function AdminHeader({activeView,setActiveView,packages}:AdminHeaderProps) {
 const [navigation,setNavigation]=useState(defaultNavigation);
 const [open,setOpen]=useState(false);
 useEffect(()=>{let alive=true;void loadNavigation().then(r=>{if(alive)setNavigation(r.items)}).catch(()=>{});return()=>{alive=false};},[]);
 const awaiting=packages.filter(p=>(p.is_unattended===true||String(p.status)==='Unattended')&&(p.review_status||'Awaiting Review')==='Awaiting Review').length;
 const visible=navigation.filter(n=>n.visible);
 const navClass='flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors';
 function item(n:typeof visible[number]) {const selected=activeView===n.key;return <button key={n.key} type="button" aria-current={selected?'page':undefined} onClick={()=>{setActiveView(n.key as AdminView);setOpen(false)}} className={`${navClass} ${selected?'bg-blue-100 text-blue-900 font-semibold':'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'}`}><NavIcon name={n.key}/><span className="min-w-0 flex-1 break-words">{n.label===defaultNavigation().find(d=>d.key===n.key)?.label?labels[n.key]||n.label:n.label}</span>{n.key==='unattended'&&awaiting>0&&<span className="rounded bg-amber-100 px-1.5 text-xs text-amber-900">{awaiting}</span>}</button>}
 function config(key:AdminView,label:string){return <button type="button" aria-current={activeView===key?'page':undefined} onClick={()=>{setActiveView(key);setOpen(false)}} className={`${navClass} ${activeView===key?'bg-blue-100 text-blue-900':'text-slate-600 hover:bg-slate-200/70'}`}><NavIcon name="settings"/>{label}</button>}
 const section='px-3 pt-4 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500';
 return <aside className="min-w-0 border-b border-slate-200 bg-slate-50 lg:sticky lg:top-0 lg:h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:border-b-0 lg:border-r">
  <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-slate-800 lg:hidden">Navigation <span>{open?'−':'+'}</span></button>
  <nav aria-label="Manager navigation" className={`${open?'block':'hidden'} px-3 pb-5 lg:block`}>
   <p className={section}>Operations</p>{visible.filter(n=>!n.key.startsWith('page_')&&n.key!=='data-retention').map(item)}
   {visible.some(n=>n.key.startsWith('page_'))&&<><p className={section}>Custom logs & pages</p>{visible.filter(n=>n.key.startsWith('page_')).map(item)}</>}
   <p className={section}>Configuration</p>
   <a href="/workspace-studio" className={`${navClass} text-slate-600 hover:bg-slate-200/70`}><NavIcon name="settings"/>Workspace Studio</a>
   {config('data-connections','Data Connections')}
   {visible.filter(n=>n.key==='data-retention').map(item)}
   <p className="px-3 pt-3 text-xs text-slate-500">{packages.length} packages · {packages.filter(p=>p.status==='Pending').length} pending</p>
  </nav>
 </aside>;
}
