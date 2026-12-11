import {supabase} from '@/lib/supabase';
import type {NavigationItem} from './workspaceNavigation';
export type Block={id:string;kind:'text'|'form'|'records'|'divider';title:string;span:number};
export function defaultBlocks(page:NavigationItem):Block[]{return [{id:crypto.randomUUID(),kind:page.kind==='form'?'form':'records',title:page.label,span:12}];}
export async function readLayout(key:string){const {data,error}=await supabase.from('workspace_page_layouts').select('layout,revision').eq('page_key',key).maybeSingle();if(error)throw error;return data as {layout:Block[];revision:number}|null;}
