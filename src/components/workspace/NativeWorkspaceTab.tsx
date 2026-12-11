'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {loadNavigation,type NavigationItem} from '@/lib/workspaceNavigation';
import {readLayout,type Block} from '@/lib/workspaceLayout';
import type {DirectoryEntry} from '@/types/mailroom';
import PageBlocks from './PageBlocks';

export default function NativeWorkspaceTab({pageKey,directory,onSaved}:{pageKey:string;directory:DirectoryEntry[];onSaved:()=>void|Promise<void>}) {
 const [page,setPage]=useState<NavigationItem|null>(null);
 const [blocks,setBlocks]=useState<Block[]>([]);
 const [message,setMessage]=useState('Loading tab…');
 const [revision,setRevision]=useState(0);
 const [recordRevision,setRecordRevision]=useState(0);
 useEffect(()=>{let live=true;setPage(null);setMessage('Loading tab…');
 async function load(){try{
  const auth=await supabase.rpc('is_manager');if(auth.error||auth.data!==true)throw new Error('Manager access required');
  const {items}=await loadNavigation();const p=items.find(x=>x.key===pageKey&&x.visible&&x.kind&&x.sources?.length);
  if(!p)throw new Error('Tab is unavailable or unpublished.');
  const layout=await readLayout(p);if(live){setBlocks(layout.blocks);setPage(p);}
 }catch(e){if(live)setMessage(e&&typeof e==='object'&&'message' in e?String(e.message):String(e));}}
 void load();return()=>{live=false};},[pageKey,revision]);
 return <section className="space-y-4"><div className="flex items-center justify-between"><h2 className="text-xl font-bold">{page?.label??'Custom tab'}</h2><button type="button" className="underline" onClick={()=>setRevision(v=>v+1)}>Reload configuration</button></div>{page?<PageBlocks recordRevision={recordRevision} blocks={blocks} sources={page.sources??[]} directory={directory} onSaved={async()=>{setRecordRevision(v=>v+1);await onSaved();}}/>:<p role="status">{message}</p>}</section>;
}
