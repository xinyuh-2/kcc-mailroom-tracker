import {supabase} from '@/lib/supabase';
import type {NavigationItem} from '@/lib/workspaceNavigation';
export type ComponentKind='form'|'records'|'text'|'divider'|'link';
export type Block={id:string;kind:ComponentKind;span:number;title:string;body:string;source:string};
export function defaultBlocks(p:NavigationItem):Block[]{return (p.sources??[]).map((source,i)=>({id:`default-${i}`,kind:p.kind==='form'?'form':'records',span:12,title:'',body:'',source}));}
export async function readLayout(p:NavigationItem,draft=false){const {data,error}=await supabase.from('workspace_page_layouts').select('layout,revision').eq('page_key',p.key).maybeSingle();if(error)throw error;const published={blocks:(data?.layout??defaultBlocks(p)) as Block[],revision:Number(data?.revision??0)};if(!draft)return published;const d=await supabase.from('workspace_page_drafts').select('layout,base_revision').eq('page_key',p.key).maybeSingle();if(d.error)throw d.error;return d.data?{blocks:d.data.layout as Block[],revision:Number(d.data.base_revision)}:published;}
