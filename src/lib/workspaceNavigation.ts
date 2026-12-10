import { supabase } from '@/lib/supabase';
export const defaults = [ ['records','All Records & Edit'],['intake','+ Add / Intake Tab'],['delivery','Delivery / Release Tab'],['external-pickup','External Pickup'],['staff','Staff Management'],['guards','Security Guards'],['guard-intake','Security Guard Intake'],['unattended','Unattended Mail'],['data-retention','Data Retention'] ] as const;
export type NavigationKey = typeof defaults[number][0];
export type NavigationItem = {key:NavigationKey;label:string;visible:boolean};
export const defaultNavigation = ():NavigationItem[] => defaults.map(([key,label])=>({key,label,visible:true}));
export const protectedPage = (key:NavigationKey) => key==='records'||key==='unattended';
export async function loadNavigation():Promise<{items:NavigationItem[];revision:number}> {
 const {data,error}=await supabase.from('workspace_navigation_layout').select('layout,revision').eq('scope','manager').maybeSingle();
 if(error) throw error;
 if(!data) return {items:defaultNavigation(),revision:0};
 const items=data.layout as NavigationItem[];
 if(!Array.isArray(items)||items.length!==defaults.length||new Set(items.map(x=>x.key)).size!==defaults.length||items.some(x=>!defaults.some(([k])=>k===x.key)||typeof x.label!=='string'||typeof x.visible!=='boolean'||(protectedPage(x.key)&&!x.visible))) throw new Error('Invalid published navigation');
 return {items,revision:data.revision};
}
