'use client';
import {useEffect,useState} from 'react';
import {useParams} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {loadNavigation,type NavigationItem} from '@/lib/workspaceNavigation';
import WorkflowForm from '@/components/forms/WorkflowForm';
import CustomRecords from '@/components/records/CustomRecords';
export default function WorkspacePage(){
 const {id}=useParams<{id:string}>();
 const [page,setPage]=useState<NavigationItem|null>(null),[message,setMessage]=useState('Loading page…');
 useEffect(()=>{let live=true;setPage(null);setMessage('Loading page…');async function load(){try{const {data,error}=await supabase.rpc('is_manager');if(error||data!==true)throw new Error('Manager access required');const {items}=await loadNavigation();const p=items.find(x=>x.key===id&&x.visible&&x.kind&&x.sources?.length);if(!p)throw new Error('Page unavailable');if(live)setPage(p);}catch(e){if(live)setMessage(e&&typeof e==='object'&&'message' in e?String(e.message):String(e));}}void load();return()=>{live=false};},[id]);
 return <main className="min-h-screen bg-slate-100 p-6 text-slate-900"><a href="/admin" className="underline">Back to Manager Console</a>{!page?<p role="status">{message}</p>:<><h1 className="text-2xl font-bold my-4">{page.label}</h1>{page.kind==='form'?<WorkflowForm key={page.sources![0]} formKey={page.sources![0]}/>:<CustomRecords key={page.key} sourceKeys={page.sources} mapped={page.kind==='dashboard'}/>}</>}</main>;
}
