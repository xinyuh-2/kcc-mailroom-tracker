import { supabase } from '@/lib/supabase';
export const defaults = [ ['records','All Records & Edit'],['intake','+ Add / Intake Tab'],['delivery','Delivery / Release Tab'],['external-pickup','External Pickup'],['staff','Staff Management'],['guards','Security Guards'],['guard-intake','Security Guard Intake'],['unattended','Unattended Mail'],['data-retention','Data Retention'] ] as const;
export type NavigationKey = typeof defaults[number][0];
export type NavigationItem = {key:NavigationKey | `page_${string}`;label:string;visible:boolean;kind?:'form'|'records'|'dashboard'|'log';sources?:string[]};
export const defaultNavigation = ():NavigationItem[] => defaults.map(([key,label])=>({key,label,visible:true}));
export const protectedPage = (key:NavigationItem['key']) => key==='records'||key==='unattended';
export async function loadNavigation():Promise<{items:NavigationItem[];revision:number}> {
 const {data,error}=await supabase.from('workspace_navigation_layout').select('layout,revision').eq('scope','manager').maybeSingle();
 if(error) throw error;
 if(!data) return {items:defaultNavigation(),revision:0};
 const items=data.layout as NavigationItem[];
 if(!Array.isArray(items)||items.length>30||new Set(items.map(x=>x.key)).size!==items.length||defaults.some(([k])=>!items.some(x=>x.key===k))||items.some(x=>typeof x.label!=='string'||typeof x.visible!=='boolean'||(protectedPage(x.key)&&!x.visible)||(!defaults.some(([k])=>k===x.key)&&(!/^page_[a-f0-9-]{36}$/.test(x.key)||!['form','records','dashboard','log'].includes(x.kind??'')||!Array.isArray(x.sources))))) throw new Error('Invalid published navigation');
 return {items,revision:data.revision};
}
