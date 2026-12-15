'use client';

import {useState} from 'react';
import Forms from '../studio-preview/Forms';
import Pages from '../workspace-builder/Pages';
import Layout from '../workspace-designer/Layout';

const tabs = [
  ['forms','Forms','Create forms and publish the fields staff will fill in.'],
  ['pages','Pages & navigation','Add a page, choose its published forms and arrange the manager menu.'],
  ['layout','Page layout','Choose a published page and arrange its forms, records and text.'],
] as const;
type Tab = typeof tabs[number][0];

export default function WorkspaceStudio({initial}:{initial:Tab}) {
  const [active,setActive]=useState(initial);
  const [visited,setVisited]=useState<Tab[]>([initial]);
  const [published,setPublished]=useState(0);
  function select(tab:Tab){
    setActive(tab);
    if(!visited.includes(tab)) setVisited([...visited,tab]);
    window.history.replaceState(window.history.state,'','/workspace-studio?tab='+tab);
  }
  return <div className="min-h-screen bg-slate-50 text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-3 bg-[#172f49] px-5 py-3 text-white">
      <div className="flex items-center gap-4">
        <a className="text-[13px] text-sky-100 hover:underline" href="/admin">← Main Log</a>
        <h1 className="border-l border-white/25 pl-4 text-[18px] font-semibold">Workspace Studio</h1>
      </div>
      <nav aria-label="Workspace Studio" className="flex flex-wrap gap-1 rounded-lg bg-white/10 p-1">
        {tabs.map(([key,label])=><button key={key} type="button" onClick={()=>select(key)}
          aria-pressed={key===active} className={'rounded-md px-3 py-2 text-[13px] font-medium '+(active===key?'bg-white text-slate-900':'hover:bg-white/10')}>{label}</button>)}
      </nav>
    </header>
    <p className="border-b border-slate-200 bg-slate-50 px-5 py-2 text-[13px] text-slate-600">{tabs.find(([key])=>key===active)?.[2]}</p>
    {/* Keep visited editors mounted so switching tabs preserves local drafts. */}
    {visited.includes('forms') && <div hidden={active!=='forms'}><Forms/></div>}
    {visited.includes('pages') && <div hidden={active!=='pages'}><Pages active={active==='pages'} onPublished={()=>setPublished(n=>n+1)}/></div>}
    {visited.includes('layout') && <div hidden={active!=='layout'}><Layout navigationVersion={published}/></div>}
  </div>;
}
