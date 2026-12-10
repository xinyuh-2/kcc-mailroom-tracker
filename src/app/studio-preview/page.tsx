'use client';
import BindingEditor from '@/components/records/BindingEditor';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import type { PointerEvent } from 'react';
import { DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCenter, useDraggable, DragOverlay } from '@dnd-kit/core';
import type { DragEndEvent, CollisionDetection } from '@dnd-kit/core';
import { SortableContext, useSortable, sortableKeyboardCoordinates, rectSortingStrategy, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import styles from './studio.module.css';
import { supabase } from '@/lib/supabase';
import type { FormConfigurationRow, FormSectionRow, FormFieldRow, FormDropdownOptionRow, FormField, FormSection, FormDropdownOption } from '@/types/formConfig';

type Field = {stableKey?:string;id:number; label:string; type:string; width:number; required:boolean; section:number; placeholder:string; options?:string[]; metadata?:Omit<FormField, "options">; optionData?:FormDropdownOption[]; dbId?:string; visible?:boolean};
type Section = {stableKey?:string;id:number; name:string; collapsed?:boolean; metadata?:Omit<FormSection, "fields">; dbId?:string; visible?:boolean};
type Draft = {name:string; description?:string|null; enabled?:boolean; fields:Field[]; sections:Section[]};
const typeLabels: Record<string,string> = {text:'Text',number:'Number',email:'Email',phone:'Phone',dropdown:'Dropdown',textarea:'Textarea',checkbox:'Checkbox',date:'Date',signature:'Signature',photo:'Photo',barcode:'Barcode',staff_selector:'Staff selector',package_selector:'Package selector',decimal:'Decimal',multi_select:'Multi select',radio:'Radio',boolean:'Boolean',time:'Time',datetime:'Date & time',timestamp:'Timestamp',file:'File',qr_code:'QR code',security_guard_selector:'Security guard selector',instructions:'Instructions',divider:'Divider'};
const elements=Object.values(typeLabels);
const newKey=()=>`custom_${crypto.randomUUID().replaceAll('-','')}`;
type Baseline={form:FormConfigurationRow;sections:FormSectionRow[];fields:FormFieldRow[];options:FormDropdownOptionRow[]};
function ensureKeys(d:Draft):Draft{return {...d,sections:d.sections.map(x=>x.metadata?.section_key||x.stableKey?x:{...x,stableKey:newKey()}),fields:d.fields.map(x=>x.metadata?.field_key||x.stableKey?x:{...x,stableKey:newKey()})};}
function copyField(f:Field):Field{return {...f,dbId:undefined,stableKey:newKey(),metadata:f.metadata?{...f.metadata,field_key:newKey(),is_system:false}:undefined,optionData:f.optionData?.map(o=>({...o})),options:f.options?.slice()};}
function copySection(s:Section):Section{return {...s,dbId:undefined,stableKey:newKey(),metadata:s.metadata?{...s.metadata,section_key:newKey(),is_system:false}:undefined};}

type Catalog = {order:string[]; hidden:Record<string,boolean>; deleted:string[]; local:Record<string,Draft>};
const emptyCatalog:Catalog={order:[],hidden:{},deleted:[],local:{}};
const initial:Draft={name:'',sections:[],fields:[]};
function Element({type,add}:{type:string;add:()=>void}){const d=useDraggable({id:`new:${type}`});return <button ref={d.setNodeRef} {...d.attributes} {...d.listeners} className={styles.element} onClick={add}><span>⠿</span>{type}<span>+</span></button>}
function FieldCard({field:f,selected,mobile,select,resize,rename}:{field:Field;selected:boolean;mobile:boolean;select:()=>void;resize:(width:number)=>void;rename:(label:string)=>void}){
 const d=useSortable({id:`field:${f.id}`}); const [temporary,setTemporary]=useState<number|null>(null); const start=useRef<{x:number;width:number;unit:number;next:number}|null>(null);
 function begin(e:PointerEvent<HTMLButtonElement>){e.stopPropagation();const grid=e.currentTarget.closest('[data-grid]');if(!grid)return;const unit=(grid.getBoundingClientRect().width+8)/12;start.current={x:e.clientX,width:f.width,unit,next:f.width};e.currentTarget.setPointerCapture(e.pointerId);select()}
 function move(e:PointerEvent<HTMLButtonElement>){const s=start.current;if(!s)return;s.next=Math.max(1,Math.min(12,s.width+Math.round((e.clientX-s.x)/s.unit)));setTemporary(s.next)}
 function finish(){const s=start.current;start.current=null;setTemporary(null);if(s&&s.next!==s.width)resize(s.next)}
 return <div ref={d.setNodeRef} className={`${styles.field} ${selected?styles.selected:''} ${d.isOver?styles.over:''}`} style={{gridColumn:`span ${mobile?12:temporary??f.width}`,transform:CSS.Transform.toString(d.transform),transition:d.transition,opacity:d.isDragging ? 0.3 : 1}} onClick={select}>
 <button ref={d.setActivatorNodeRef} {...d.attributes} {...d.listeners} className={styles.handle} aria-label={`Move ${f.label}`} onClick={e=>{e.stopPropagation();select()}}>⠿</button>
 <input aria-label="Field label" className={styles.inlineLabel} value={f.label} onFocus={select} onChange={e=>rename(e.target.value)}/>{f.visible===false&&<small>Hidden</small>}{f.required&&<span className={styles.required}>*</span>}
 <div className={`${styles.control} ${['Signature','Photo','Textarea'].includes(f.type)?styles.tall:''}`}>{f.type==='Checkbox'?'□  ':''}{f.placeholder||f.type}{f.type==='Dropdown'?'  ⌄':''}</div>
 {!mobile&&selected&&<button aria-label="Resize field with left or right arrow" className={styles.resize} onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={()=>{start.current=null;setTemporary(null)}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();resize(Math.max(1,Math.min(12,f.width+(e.key==='ArrowRight'?1:-1))))}}}>⋮</button>}
 </div>
}
function EndTarget({id,dragging}:{id:number;dragging:boolean}){const d=useSortable({id:`end:${id}`,disabled:{draggable:true,droppable:false}});return <div ref={d.setNodeRef} className={`${styles.endTarget} ${dragging?styles.endVisible:''} ${d.isOver?styles.over:''}`}>{dragging?'Drop at end of section':''}</div>}
// Keep section and field drop targets separate, including keyboard navigation.
const collision: CollisionDetection = args => closestCenter({...args, droppableContainers: args.droppableContainers.filter(c => String(c.id).startsWith('section:') === String(args.active.id).startsWith('section:'))});
const keyboardCoordinates: typeof sortableKeyboardCoordinates = (event, args) => {
 const active = args.context.active;
 if (!active) return undefined;
 const sectionDrag = String(active.id).startsWith('section:');
 const containers = args.context.droppableContainers;
 const filtered = new (containers.constructor as new () => typeof containers)();
 containers.forEach((c,id)=>{if(String(id).startsWith('section:')===sectionDrag) filtered.set(id,c)});
 return sortableKeyboardCoordinates(event, {...args, context:{...args.context, droppableContainers:filtered}});
};
function SectionCard({section,selected,select,children}:{section:Section;selected:boolean;select:()=>void;children:ReactNode}) {
 const d=useSortable({id:`section:${section.id}`});
 return <section ref={d.setNodeRef} className={`${styles.section} ${selected?styles.sectionSelected:''}`} style={{transform:CSS.Transform.toString(d.transform),transition:d.transition,opacity:d.isDragging ? 0.35 : 1}}>
 <div className={styles.sectionGripRow}><button ref={d.setActivatorNodeRef} {...d.attributes} {...d.listeners} className={styles.sectionGrip} aria-label={`Move section ${section.name}`} onClick={select}>⠿</button><button className={styles.sectionSelect} onClick={select}>Section settings</button></div>{children}</section>;
}
function StudioModal({title,close,children,busy=false}:{title:string;close:()=>void;children:ReactNode;busy?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();};},[]);
 return <dialog ref={ref} className={styles.modal} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close();}}><div className={styles.modalHeader}><h2>{title}</h2><button disabled={busy} onClick={close} aria-label="Close dialog">×</button></div><div className={styles.modalBody}>{children}</div></dialog>;
}

export default function StudioPreview(){
 const [draft,setDraft]=useState(initial);const [history,setHistory]=useState<Draft[]>([]);const [future,setFuture]=useState<Draft[]>([]);const [selected,select]=useState<number|null>(2);const [mobile,setMobile]=useState(false);const [drag,setDrag]=useState<string|null>(null);const nextId=useRef(100);
 const [selectedSection,setSelectedSection]=useState<number|null>(null);
 const [forms,setForms]=useState<FormConfigurationRow[]>([]);
 const [formId,setFormId]=useState('');
 const [loading,setLoading]=useState(true);
 const [loadError,setLoadError]=useState('');
 const [reload,setReload]=useState(0);
 const [saved,setSaved]=useState('');
 const [saving,setSaving]=useState(false);
 const [saveMessage,setSaveMessage]=useState('');
 const busy=useRef(false);
 const [catalog,setCatalog]=useState<Catalog>(emptyCatalog);
 const [managerId,setManagerId]=useState('');
 const [manage,setManage]=useState(false);
 const [moving,setMoving]=useState<string|null>(null);
 const [baseline,setBaseline]=useState<{form:FormConfigurationRow;sections:FormSectionRow[];fields:FormFieldRow[];options:FormDropdownOptionRow[]}|null>(null);
 const [versions,setVersions]=useState<{version:number;configuration_snapshot:import('@/types/formConfig').FormConfiguration;change_summary:string|null}[]>([]);
 const [showVersions,setShowVersions]=useState(false);
 const [legacyDraft,setLegacyDraft]=useState(false);
 const [publishPreview,setPublishPreview]=useState<{config:unknown;validation:unknown;workflow:unknown;draftSnapshot:string;formId:string}|null>(null);
 const publishEnabled=process.env.NEXT_PUBLIC_STUDIO_ENABLE_PUBLISH==='true';
 function cleanCheck(value:unknown){
  if(!value||typeof value!=='object')return false;
  const result=value as {valid?:boolean;errors?:unknown[];warnings?:unknown[]};
  return result.valid===true&&Array.isArray(result.errors)&&result.errors.length===0&&(!result.warnings||result.warnings.length===0);
 }
 async function publishReviewed(){
  if(!publishEnabled||!baseline||!publishPreview||legacyDraft||busy.current||loading||baseline.form.id!==formId||publishPreview.formId!==formId||publishPreview.draftSnapshot!==JSON.stringify(draft)||!cleanCheck(publishPreview.validation)||!cleanCheck(publishPreview.workflow))return;
  if(!confirm('Publish this reviewed configuration to the connected database? Employees using that database will see the changes.'))return;
  busy.current=true;setSaving(true);setSaveMessage('');
  let committed=false;
  try{
   const r=await supabase.rpc('studio_publish_configuration',{p_form_id:formId,p_expected_version:baseline.form.version,p_base:baseline,p_config:publishPreview.config,p_change_summary:'Visual Studio publication'});
   if(r.error)throw r.error;
   committed=true;setPublishPreview(null);setLegacyDraft(true);setBaseline(null);
   const snapshot=JSON.stringify(draft);
   const savedResult=await supabase.from('form_studio_private_drafts').upsert({form_id:formId,manager_id:managerId,draft:{schemaVersion:2,draft:JSON.parse(snapshot),baseline:null},updated_at:new Date().toISOString()},{onConflict:'form_id,manager_id'});
   if(savedResult.error)throw savedResult.error;
   setSaved(snapshot);setSaveMessage('Published. Reopen the form to review the new baseline before another publication.');
  }catch(e){setSaveMessage((committed?'Published, but private draft refresh failed. Reload and review before publishing again: ':'Publish failed: ')+(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):String(e)));}finally{busy.current=false;setSaving(false);}
 }
 async function reconcileBaseline(){
  if(!legacyDraft||!baseline||!managerId||busy.current||loading||!publishPreview)return;
  if(!confirm('Confirm you reviewed the current database configuration and proposed draft. Adopt the displayed database baseline for this private draft? This does not publish.'))return;
  busy.current=true;setSaving(true);
  try{
   const snapshot=JSON.stringify(draft);
   const r=await supabase.from('form_studio_private_drafts').upsert({form_id:formId,manager_id:managerId,draft:{schemaVersion:2,draft:JSON.parse(snapshot),baseline},updated_at:new Date().toISOString()},{onConflict:'form_id,manager_id'});
   if(r.error)throw r.error;
   setLegacyDraft(false);setSaved(snapshot);setPublishPreview(null);setSaveMessage('Baseline reconciled. Private draft saved; not published.');
  }catch(e){setSaveMessage('Reconciliation failed: '+(e instanceof Error?e.message:JSON.stringify(e)));}finally{busy.current=false;setSaving(false);}
 }
 async function previewPublish(){
  if(!baseline||busy.current||loading)return;
  busy.current=true;setSaving(true);setPublishPreview(null);setSaveMessage('');
  try {
   const config={form_key:baseline.form.form_key,form_name:draft.name,description:draft.description??null,enabled:draft.enabled??false,sections:draft.sections.map((section,si)=>({...section.metadata,section_key:section.metadata?.section_key??section.stableKey,section_name:section.name,visible:section.visible??true,is_system:section.metadata?.is_system??false,display_order:(si+1)*10,fields:draft.fields.filter(f=>f.section===section.id).map((f,fi)=>{
    const type=Object.keys(typeLabels).find(k=>typeLabels[k]===f.type)??f.type;
    const original=f.optionData??[];const labels=f.options??[];
    const active=original.filter(o=>o.active);
    if(new Set(labels).size!==labels.length)throw new Error('Duplicate option labels: '+f.label);
    const options=labels.map((label,i)=>{const matches=active.filter(o=>o.label===label);if(matches.length>1)throw new Error('Ambiguous option label: '+label);return {...(matches[0]??{value:label}),label,active:true,display_order:(i+1)*10};});
    const inactive=original.filter(o=>!o.active);
    return {...f.metadata,field_key:f.metadata?.field_key??f.stableKey,field_label:f.label,field_type:type,placeholder:f.placeholder,required:f.required,visible:f.visible??true,is_system:f.metadata?.is_system??false,display_order:(fi+1)*10,keyboard_type:f.metadata?.keyboard_type??'default',validation_type:f.metadata?.validation_type??'none',settings:{...f.metadata?.settings,studio_grid_span:f.width,layout_width:f.width<=6?'half':'full'},options:[...options,...inactive]};
   })}))};
   const a=await supabase.rpc('studio_validate_configuration',{p_form_key:config.form_key,p_config:config});if(a.error)throw a.error;
   const b=await supabase.rpc('studio_check_workflow',{p_form_key:config.form_key,p_config:config});if(b.error)throw b.error;
   setPublishPreview({config,validation:a.data,workflow:b.data,draftSnapshot:JSON.stringify(draft),formId});
  }catch(e){setSaveMessage('Preview failed: '+(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):String(e)));}finally{busy.current=false;setSaving(false);}
 }

 const [catalogMessage,setCatalogMessage]=useState('');
 const visibleIds=[...new Set([...catalog.order,...forms.map(f=>f.id),...Object.keys(catalog.local)])].filter(id=>!catalog.deleted.includes(id)&&(forms.some(f=>f.id===id&&!f.archived_at)||id in catalog.local));
 const formLabel=(id:string)=>id===formId?draft.name:catalog.local[id]?.name??forms.find(f=>f.id===id)?.form_name??id;
 const hidden=(id:string)=>id===formId&&draft.enabled!==undefined?!draft.enabled:((forms.find(f=>f.id===id)?.published_config?.enabled??forms.find(f=>f.id===id)?.enabled??false)===false);
 async function persistCatalog(next:Catalog){
  const r=await supabase.from('form_studio_catalogs').upsert({manager_id:managerId,catalog:next},{onConflict:'manager_id'});if(r.error)throw r.error;setCatalog(next);
 }
 async function catalogAction(next:Catalog,selectId?:string){
  if(busy.current||loading||!managerId)return;
  if(dirty){setCatalogMessage('Save your current draft before managing forms.');return;}
  busy.current=true;setSaving(true);setCatalogMessage('');
  try{await persistCatalog(next);if(selectId!==undefined){setLoading(true);setFormId(selectId);setReload(n=>n+1);}setCatalogMessage('Workspace saved. Not published.');}catch(e){setCatalogMessage('Unable to save workspace: '+(e instanceof Error?e.message:JSON.stringify(e)));}finally{busy.current=false;setSaving(false);}
 }
 async function registerDraft(id:string){
  if(!publishEnabled||busy.current||loading||dirty||!managerId||!catalog.local[id])return;
  if(!confirm('Register this private form as a disabled database draft? It will not appear on the employee page.'))return;
  busy.current=true;setSaving(true);setCatalogMessage('');let createdId:string|null=null;
  try{
   const value=ensureKeys({...catalog.local[id],enabled:true});
   const r=await supabase.rpc('studio_create_form',{p_form_name:value.name,p_description:value.description??null});if(r.error)throw r.error;
   if(typeof r.data!=='string')throw new Error('Unexpected form ID');createdId=r.data;
   const f=await supabase.from('form_configurations').select('*').eq('id',createdId).single();if(f.error)throw f.error;
   const base:Baseline={form:f.data as FormConfigurationRow,sections:[],fields:[],options:[]};
   const d=await supabase.from('form_studio_private_drafts').upsert({form_id:createdId,manager_id:managerId,draft:{schemaVersion:2,draft:value,baseline:base},updated_at:new Date().toISOString()},{onConflict:'form_id,manager_id'});if(d.error)throw d.error;
   const local={...catalog.local};delete local[id];const hiddenNext={...catalog.hidden};delete hiddenNext[id];
   await persistCatalog({...catalog,local,hidden:hiddenNext,order:visibleIds.map(x=>x===id?createdId!:x)});
   setLoading(true);setFormId(createdId);setReload(n=>n+1);setCatalogMessage('Registered as disabled database draft. Not published.');
  }catch(e){setCatalogMessage((createdId?'Database draft created ('+createdId+'). Private draft retained; review before retrying. ':'Registration failed: ')+(e instanceof Error?e.message:JSON.stringify(e)));}finally{busy.current=false;setSaving(false);}
 }
 async function publishOrder(){
  if(!publishEnabled||busy.current||loading||dirty||!managerId)return;
  const ids=[...visibleIds.filter(id=>forms.some(f=>f.id===id)),...forms.filter(f=>!visibleIds.includes(f.id)).map(f=>f.id)];
  if(ids.length!==forms.length||Object.keys(catalog.local).length){setCatalogMessage('Resolve local drafts and pending removals before publishing order.');return;}
  if(!confirm('Publish this form order to the connected database? Employee navigation order will change.'))return;
  busy.current=true;setSaving(true);setCatalogMessage('');
  try{const r=await supabase.rpc('studio_publish_catalog',{p_form_ids:ids});if(r.error)throw r.error;setCatalogMessage('Form order published. Reload before publishing any configuration because baselines may have changed.');setBaseline(null);setPublishPreview(null);setReload(n=>n+1);}catch(e){setCatalogMessage('Order publication failed: '+(e instanceof Error?e.message:JSON.stringify(e)));}finally{busy.current=false;setSaving(false);}
 }
 function createForm(copy:boolean){const name=prompt(copy?'Name of copied form':'New form name',copy?draft.name+' copy':'Untitled form')?.trim();if(!name)return;const id='local:'+crypto.randomUUID();const value:Draft=copy?{name,enabled:true,sections:draft.sections.map(copySection),fields:draft.fields.map(copyField)}:{name,enabled:true,sections:[{id:1,name:'General information'}],fields:[]};void catalogAction({...catalog,order:[...visibleIds,id],local:{...catalog.local,[id]:value}},id);}
 async function archiveForm(id:string){
  if(!publishEnabled||busy.current||loading||dirty)return;
  if(!confirm('Archive this custom form? Employee access will be disabled; historical records are retained.'))return;
  busy.current=true;setSaving(true);try{const r=await supabase.rpc('studio_archive_custom_form',{p_form_id:id});if(r.error)throw r.error;setCatalogMessage('Form archived. Historical records retained.');setReload(n=>n+1);}catch(e){setCatalogMessage('Archive failed: '+(e instanceof Error?e.message:JSON.stringify(e)));}finally{busy.current=false;setSaving(false);}
 }
 function deleteForm(id:string){if(!id.startsWith('local:')){void archiveForm(id);return;}if(!confirm(id.startsWith('local:')?'Permanently delete this private draft?':'Remove this form from your workspace? Production and historical records will remain unchanged.'))return;const local={...catalog.local};delete local[id];const order=visibleIds.filter(x=>x!==id);void catalogAction({...catalog,local,order,deleted:id.startsWith('local:')?catalog.deleted:[...catalog.deleted,id]},id===formId?order[0]??'':undefined);}
 function reorderForm(from:string,to:string){const a=visibleIds.indexOf(from),b=visibleIds.indexOf(to);if(a>=0&&b>=0&&a!==b)void catalogAction({...catalog,order:arrayMove(visibleIds,a,b)});}

 const dirty=JSON.stringify(draft)!==saved;
 async function loadVersions(){if(!baseline||busy.current)return;const r=await supabase.from('form_configuration_history').select('version,configuration_snapshot,change_summary').eq('form_id',formId).order('version',{ascending:false});if(r.error){setSaveMessage(r.error.message);return;}setVersions(r.data??[]);setShowVersions(true);}
 function restoreVersion(v:typeof versions[number]){if(!baseline||!confirm('Replace the current private canvas with this historical version? Save draft to keep it.'))return;let id=1;const sections:Section[]=[];const fields:Field[]=[];for(const s of v.configuration_snapshot.sections){const sid=id++;sections.push({id:sid,dbId:baseline.sections.find(x=>x.section_key===s.section_key)?.id,name:s.section_name,visible:s.visible,metadata:{section_key:s.section_key,section_name:s.section_name,description:s.description,display_order:s.display_order,visible:s.visible,is_system:s.is_system}});for(const f of s.fields){fields.push({id:id++,dbId:baseline.fields.find(x=>x.field_key===f.field_key)?.id,section:sid,label:f.field_label,type:typeLabels[f.field_type]??f.field_type,width:typeof f.settings.studio_grid_span==='number'?f.settings.studio_grid_span:f.settings.layout_width==='half'?6:12,required:f.required,visible:f.visible,placeholder:f.placeholder??'',metadata:{...f},optionData:f.options.map(o=>({...o})),options:f.options.filter(o=>o.active).map(o=>o.label)});}}nextId.current=Math.max(100,id);change({name:v.configuration_snapshot.form_name,description:v.configuration_snapshot.description,enabled:v.configuration_snapshot.enabled,sections,fields});setShowVersions(false);setSaveMessage('Historical configuration loaded into private canvas; not published.');}

 async function saveDraft(){
 if(busy.current||loading||!formId)return;
 busy.current=true;setSaving(true);setSaveMessage('');
 const snapshot=JSON.stringify(draft);
 try {const {data,error}=await supabase.auth.getUser();if(error)throw error;if(!data.user)throw new Error('Sign in first.');
 if(formId.startsWith('local:')){await persistCatalog({...catalog,local:{...catalog.local,[formId]:JSON.parse(snapshot)}});}else{
 const result=await supabase.from('form_studio_private_drafts').upsert({form_id:formId,manager_id:data.user.id,draft:{schemaVersion:2,draft:JSON.parse(snapshot),baseline:legacyDraft?null:baseline},updated_at:new Date().toISOString()},{onConflict:'form_id,manager_id'});if(result.error)throw result.error;}
 setSaved(snapshot);setSaveMessage('Private draft saved. Not published.');
 }catch(e){setSaveMessage('Save failed: '+(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):String(e)));}finally{busy.current=false;setSaving(false);}
 }
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty&&!loading){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,loading]);
 useEffect(()=>{let live=true; async function load(){setLoading(true);setLoadError('');setBaseline(null);setLegacyDraft(false);setPublishPreview(null);setShowVersions(false);setVersions([]);try{
 const session=await supabase.auth.getSession(); if(session.error)throw session.error;
 if(!session.data.session)throw new Error('Sign in to Manager Console first.');
 const manager=await supabase.rpc('is_manager');if(manager.error)throw manager.error;if(manager.data!==true)throw new Error('Manager access required.');
 const result=await supabase.from('form_configurations').select('*').order('display_order').order('form_key');if(result.error)throw result.error;
 const rows=(result.data??[]) as FormConfigurationRow[];
 const uid=session.data.session.user.id;const cr=await supabase.from('form_studio_catalogs').select('catalog').eq('manager_id',uid).maybeSingle();if(cr.error)throw cr.error;if(!live)return;
 const c=(cr.data?.catalog??emptyCatalog) as Catalog;setCatalog(c);setManagerId(uid);setForms(rows);
 const idsAvailable=[...new Set([...c.order,...rows.map(f=>f.id),...Object.keys(c.local)])].filter(x=>!c.deleted.includes(x)&&(rows.some(f=>f.id===x&&!f.archived_at)||x in c.local));
 const id=idsAvailable.includes(formId)?formId:idsAvailable[0]??'';if(id!==formId){setFormId(id);if(id)return;}
 if(!id||id in c.local){const restored=ensureKeys(c.local[id]??initial);nextId.current=Math.max(100,...restored.sections.map(x=>x.id+1),...restored.fields.map(x=>x.id+1));setDraft(restored);setSaved(JSON.stringify(restored));setHistory([]);setFuture([]);select(null);setSelectedSection(null);setSaveMessage('Private workspace. Not published.');return;}
 const form=rows.find(f=>f.id===id);if(!form)throw new Error('Form not found.');
 const [sr,fr]=await Promise.all([supabase.from('form_sections').select('*').eq('form_id',id).order('display_order').order('id'),supabase.from('form_fields').select('*').eq('form_id',id).order('display_order').order('id')]);if(sr.error)throw sr.error;if(fr.error)throw fr.error;
 const sectionRows=(sr.data??[]) as FormSectionRow[];const fieldRows=(fr.data??[]) as FormFieldRow[];
 let options:FormDropdownOptionRow[]=[];if(fieldRows.length){const r=await supabase.from('form_dropdown_options').select('*').in('field_id',fieldRows.map(f=>f.id)).order('display_order').order('id');if(r.error)throw r.error;options=(r.data??[]) as FormDropdownOptionRow[];}
 if(!live)return;const byId=<T extends {id:string},>(a:T[])=>[...a].sort((a,b)=>a.id.localeCompare(b.id));setBaseline({form,sections:byId(sectionRows),fields:byId(fieldRows),options:byId(options)});let counter=1;const sections=sectionRows.map(s=>({id:counter++,dbId:s.id,name:s.section_name,visible:s.visible,metadata:{section_key:s.section_key,section_name:s.section_name,description:s.description,display_order:s.display_order,visible:s.visible,is_system:s.is_system}}));const ids=new Map(sections.map(s=>[s.dbId,s.id]));const fields=fieldRows.map(f=>{const section=ids.get(f.section_id);if(section===undefined)throw new Error('Field has no matching section: '+f.field_label);return {id:counter++,dbId:f.id,section,label:f.field_label,type:typeLabels[f.field_type]??f.field_type,width:typeof f.settings?.studio_grid_span==='number'&&Number.isInteger(f.settings.studio_grid_span)&&f.settings.studio_grid_span>=1&&f.settings.studio_grid_span<=12?f.settings.studio_grid_span:f.settings?.layout_width==='half'?6:12,required:f.required,visible:f.visible,placeholder:f.placeholder??'',metadata:{field_key:f.field_key,field_label:f.field_label,placeholder:f.placeholder,help_text:f.help_text,field_type:f.field_type,keyboard_type:f.keyboard_type,validation_type:f.validation_type,required:f.required,visible:f.visible,is_system:f.is_system,display_order:f.display_order,default_value:f.default_value,settings:f.settings},optionData:options.filter(o=>o.field_id===f.id).map(o=>({label:o.option_label,value:o.option_value,active:o.active,display_order:o.display_order})),options:options.filter(o=>o.field_id===f.id&&o.active).map(o=>o.option_label)};});const base:Draft={name:form.form_name,description:form.description,enabled:form.published_config?.enabled??form.enabled,sections,fields};
 const privateResult=await supabase.from('form_studio_private_drafts').select('draft').eq('form_id',id).eq('manager_id',session.data.session.user.id).maybeSingle();if(privateResult.error)throw privateResult.error;if(!live)return;
 const stored=privateResult.data?.draft;
 const envelope=stored?.schemaVersion===2?stored:null;
 const previous=(envelope?.draft??stored??base) as Draft;
 if(stored){if(envelope?.baseline?.form?.id===id){setBaseline(envelope.baseline as Baseline);}else{setLegacyDraft(true);}}

 const restored:Draft=ensureKeys({...previous,description:previous.description??base.description,enabled:previous.enabled??base.enabled,sections:previous.sections.map(s=>({...s,metadata:s.metadata??base.sections.find(x=>x.dbId===s.dbId&&s.dbId)?.metadata})),fields:previous.fields.map(f=>{const original=base.fields.find(x=>x.dbId===f.dbId&&f.dbId);return {...f,metadata:f.metadata??original?.metadata,optionData:f.optionData??original?.optionData};})});
 if(typeof restored.name!=='string'||!Array.isArray(restored.sections)||!Array.isArray(restored.fields))throw new Error('Invalid private draft.');
 nextId.current=Math.max(counter,...restored.sections.map(s=>s.id+1),...restored.fields.map(f=>f.id+1));setDraft(restored);setSaved(JSON.stringify(restored));setSaveMessage(privateResult.data?'Private draft restored. Not published.':'Loaded existing configuration.');setHistory([]);setFuture([]);select(null);setSelectedSection(null);
 }catch(e){if(live){setDraft(initial);setLoadError(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):String(e));}}finally{if(live)setLoading(false);}}void load();return()=>{live=false};},[formId,reload]);

 const {fields,sections,name}=draft;const sectionSelection=sections.find(s=>s.id===selectedSection);
 function selectSection(id:number){setSelectedSection(id);select(null)}
 function selectField(id:number|null){setSelectedSection(null);select(id)}
 function patchSection(id:number,patch:Partial<Section>){change({...draft,sections:sections.map(s=>s.id===id?{...s,...patch}:s)})}
 function duplicateSection(s:Section){const id=nextId.current++;const next=[...sections];next.splice(next.indexOf(s)+1,0,{...copySection(s),id,name:s.name+" copy"});change({...draft,sections:next,fields:[...fields,...fields.filter(f=>f.section===s.id).map(f=>({...copyField(f),id:nextId.current++,section:id}))]});selectSection(id)}
 function removeSection(s:Section){if(sections.length>1&&confirm(`Delete ${s.name} and its fields?`)){change({...draft,sections:sections.filter(x=>x.id!==s.id),fields:fields.filter(f=>f.section!==s.id)});selectField(null)}}const field=fields.find(f=>f.id===selected);
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(KeyboardSensor,{coordinateGetter:keyboardCoordinates}));
 function change(next:Draft){next=ensureKeys(next);setPublishPreview(null);setHistory(h=>[...h,draft]);setFuture([]);setDraft(next)}
 function patch(id:number,p:Partial<Field>){change({...draft,fields:fields.map(f=>f.id===id?{...f,...p}:f)})}
 function add(type:string,section=field?.section??sectionSelection?.id??sections[0]?.id,before?:number){if(section===undefined)return;const id=nextId.current++;const next=[...fields];const i=before===undefined?-1:next.findIndex(f=>f.id===before);next.splice(i<0?next.length:i,0,{id,label:type,type,width:12,required:false,section,placeholder:''});change({...draft,fields:next,sections:sections.map(s=>s.id===section?{...s,collapsed:false}:s)});selectField(id)}
 function end(e:DragEndEvent){setDrag(null);if(!e.over)return;const a=String(e.active.id),b=String(e.over.id);if(a===b)return;if(a.startsWith('section:')){const from=sections.findIndex(s=>`section:${s.id}`===a),to=sections.findIndex(s=>`section:${s.id}`===b);if(from>=0&&to>=0){change({...draft,sections:arrayMove(sections,from,to)});selectSection(sections[from].id)}return}const target=fields.find(f=>`field:${f.id}`===b);const section=target?.section??(b.startsWith('end:')?Number(b.slice(4)):undefined);if(section===undefined)return;if(a.startsWith('new:')){add(a.slice(4),section,target?.id);return}const f=fields.find(f=>`field:${f.id}`===a);if(!f)return;const next=fields.filter(x=>x.id!==f.id);let i=target?next.findIndex(x=>x.id===target.id):next.length;if(target&&f.section===section&&fields.indexOf(f)<fields.indexOf(target))i++;next.splice(i<0?next.length:i,0,{...f,section});change({...draft,fields:next});selectField(f.id)}
 function undo(){setPublishPreview(null);if(!history.length)return;setFuture([draft,...future]);setDraft(history[history.length-1]);setHistory(history.slice(0,-1))}
 function redo(){setPublishPreview(null);if(!future.length)return;setHistory([...history,draft]);setDraft(future[0]);setFuture(future.slice(1))}
 if(loading||loadError)return <div className={styles.shell}><header className={styles.top}><a href="/admin">← Mailroom</a><b>Form Studio</b></header><main className={styles.stage}><article className={styles.paper}><h2>{loading?'Loading forms…':loadError?'Unable to load forms':'No forms found'}</h2>{loadError&&<p role="alert">{loadError}</p>}<button onClick={()=>setReload(n=>n+1)}>Retry</button></article></main></div>;
 return <div className={styles.shell}><header className={styles.top}><div><a href="/admin">← Mailroom</a><span className={styles.sep}> / </span><b>Form Studio</b> <select aria-label="Select form" disabled={saving} value={formId} onChange={e=>{if(dirty&&!confirm("Discard unsaved changes?"))return;setLoading(true);setFormId(e.target.value)}}>{visibleIds.map(id=><option key={id} value={id}>{formLabel(id)}{hidden(id)?" (Hidden)":""}</option>)}</select> <button onClick={()=>{setPublishPreview(null);setShowVersions(false);setManage(true)}}>Manage forms</button></div><div className={styles.toolbar}><button aria-label="Undo" disabled={!history.length} onClick={undo}>↶</button><button aria-label="Redo" disabled={!future.length} onClick={redo}>↷</button><button className={!mobile?styles.active:''} onClick={()=>setMobile(false)}>Desktop</button><button className={mobile?styles.active:''} onClick={()=>setMobile(true)}>Mobile</button></div><div className={styles.toolbar}><span className={styles.demo} role="status">{saving?"Saving…":dirty?"Unsaved changes":"Private draft"}</span><button disabled={saving||!dirty||!formId} onClick={()=>void saveDraft()}>Save draft</button><button disabled={saving||!baseline} onClick={()=>{setManage(false);setPublishPreview(null);void loadVersions()}}>History</button><button disabled={saving||!baseline} onClick={()=>{setManage(false);setShowVersions(false);void previewPublish()}}>Publish preview</button></div></header>
 {publishPreview&&<StudioModal title="Publish form" close={()=>setPublishPreview(null)} busy={saving}>
 <p>Review your changes before publishing to the employee workspace.</p><h3>{draft.name}</h3><p>{sections.length} sections · {fields.length} fields · Next version {(baseline?.form.version??0)+1}</p>
 {legacyDraft&&<div className={styles.notice}><p>Original baseline unavailable. Review the current database configuration before adopting it.</p><details><summary>Current database baseline</summary><pre>{JSON.stringify(baseline,null,2)}</pre></details><button disabled={saving||!baseline} onClick={()=>void reconcileBaseline()}>Confirm reviewed baseline and save private draft</button></div>}
 <div className={styles.checkResult}>{cleanCheck(publishPreview.validation)?'✓ Configuration validation passed':'! Configuration requires review'}</div><div className={styles.checkResult}>{cleanCheck(publishPreview.workflow)?'✓ Workflow compatibility passed':'! Workflow requires review'}</div>
 {draft.enabled===false&&<p className={styles.notice}>This form is hidden. Publishing will not make it visible to employees.</p>}
 {!publishEnabled&&<p className={styles.notice}>Publishing is disabled.</p>}
 <details open={!cleanCheck(publishPreview.validation)||!cleanCheck(publishPreview.workflow)}><summary>Advanced configuration details</summary><h3>Configuration validation</h3><pre>{JSON.stringify(publishPreview.validation,null,2)}</pre><h3>Workflow compatibility</h3><pre>{JSON.stringify(publishPreview.workflow,null,2)}</pre><h3>Full proposed configuration</h3><pre>{JSON.stringify(publishPreview.config,null,2)}</pre></details>
 {saveMessage&&<p className={styles.notice} role="status">{saveMessage}</p>}
 <div className={styles.modalActions}><button disabled={saving} onClick={()=>setPublishPreview(null)}>Cancel</button><button className={styles.primary} disabled={!publishEnabled||saving||legacyDraft||!baseline||!cleanCheck(publishPreview.validation)||!cleanCheck(publishPreview.workflow)||publishPreview.draftSnapshot!==JSON.stringify(draft)} onClick={()=>void publishReviewed()}>{saving?'Publishing…':'Publish form'}</button></div></StudioModal>}
 {showVersions&&<StudioModal title="Version history" close={()=>setShowVersions(false)} busy={saving}>{!versions.length&&<p>No published versions yet.</p>}{versions.map(v=><div className={styles.formRow} key={v.version}><span>Version {v.version} — {v.change_summary??"Published configuration"}</span><button disabled={saving} onClick={()=>restoreVersion(v)}>Restore to draft</button></div>)}</StudioModal>}
 {manage&&<StudioModal title="Manage forms" close={()=>setManage(false)} busy={saving}><div style={{display:'flex',gap:12,alignItems:'center'}}><button disabled={saving||dirty} onClick={()=>createForm(false)}>＋ New form</button><button disabled={saving||dirty||!formId} onClick={()=>createForm(true)}>Duplicate selected</button></div><p>Private workspace · Save draft before managing forms. Visibility changes require configuration publication.</p>{baseline && !formId.startsWith("local:") && <details><summary>Data connections — selected form</summary><BindingEditor key={formId} formId={formId}/></details>}<button disabled={!publishEnabled||saving||dirty||loading} onClick={()=>void publishOrder()}>Publish form order</button>{catalogMessage&&<p role="status">{catalogMessage}</p>}{visibleIds.map((id,i)=><div key={id} draggable={!saving&&!dirty} onDragStart={e=>{setMoving(id);e.dataTransfer.setData('text/plain',id)}} onDragEnd={()=>setMoving(null)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(moving)reorderForm(moving,id);setMoving(null)}} className={styles.formRow}><span>⠿</span><button disabled={saving||dirty} onClick={()=>{setManage(false);setLoading(true);setFormId(id);setReload(n=>n+1)}}>{formLabel(id)} {id.startsWith('local:')?'(New draft)':''}</button>{id.startsWith('local:')&&<button disabled={!publishEnabled||saving||dirty||loading} onClick={()=>void registerDraft(id)}>Register database draft</button>}<span style={{flex:1}}/><button disabled={saving||dirty||i===0} onClick={()=>reorderForm(id,visibleIds[i-1])}>↑</button><button disabled={saving||dirty||i===visibleIds.length-1} onClick={()=>reorderForm(id,visibleIds[i+1])}>↓</button><button disabled={saving||dirty} onClick={()=>{if(id!==formId){setCatalogMessage("Select this form first, then change visibility and publish its configuration.");return;}change({...draft,enabled:hidden(id)});setCatalogMessage("Visibility changed in draft. Review and publish to apply.");}}>{hidden(id)?'Show':'Hide'}</button><button disabled={saving||dirty||(!id.startsWith("local:")&&(!publishEnabled||!forms.find(f=>f.id===id)?.form_key.startsWith("custom_")))} onClick={()=>deleteForm(id)} style={{color:'#b42318'}}>{id.startsWith("local:")?"Delete":"Archive"}</button></div>)}{catalog.deleted.map(id=><div key={id}>Pending removal: {formLabel(id)} <button disabled={saving||dirty} onClick={()=>void catalogAction({...catalog,deleted:catalog.deleted.filter(x=>x!==id)})}>Restore</button></div>)}</StudioModal>}
 {formId&& <DndContext id="form-studio-dnd" sensors={sensors} collisionDetection={collision} onDragStart={e=>setDrag(String(e.active.id))} onDragCancel={()=>setDrag(null)} onDragEnd={end}>
 <div className={styles.workspace}><aside className={styles.sidebar}><small>FORM BUILDER</small><h2>Elements</h2><p>Drag or click to add.</p>{elements.map(t=><Element key={t} type={t} add={()=>add(t)}/>)}<button className={styles.element} onClick={()=>change({...draft,sections:[...sections,{id:nextId.current++,name:'New section'}]})}>＋ Section</button></aside>
 <main className={styles.stage}>{saveMessage&&!publishPreview&&!manage&&!showVersions&&<div className={styles.toast} role="status"><span>{saveMessage}</span><button aria-label="Dismiss notification" onClick={()=>setSaveMessage('')}>×</button></div>}<div className={styles.stageLabel}>DESIGN CANVAS <span>{mobile?'Mobile':'Desktop'}</span></div><article className={`${styles.paper} ${mobile?styles.mobile:''}`}><input aria-label="Form name" className={styles.heading} value={name} onChange={e=>change({...draft,name:e.target.value})}/><p>{forms.find(f=>f.id===formId)?.description??"Edit locally to preview changes."}</p><SortableContext items={sections.map(s=>`section:${s.id}`)} strategy={verticalListSortingStrategy}>{sections.map((s,index)=><SectionCard key={s.id} section={s} selected={selectedSection===s.id} select={()=>selectSection(s.id)}><div className={styles.sectionHeader}><input aria-label="Section name" className={styles.sectionTitle} value={s.name} onChange={e=>change({...draft,sections:sections.map(x=>x.id===s.id?{...x,name:e.target.value}:x)})}/>{s.visible===false&&<small>Hidden</small>}<button aria-label="Move section up" disabled={!index} onClick={()=>{const a=[...sections];[a[index-1],a[index]]=[a[index],a[index-1]];change({...draft,sections:a})}}>↑</button><button aria-label="Move section down" disabled={index===sections.length-1} onClick={()=>{const a=[...sections];[a[index+1],a[index]]=[a[index],a[index+1]];change({...draft,sections:a})}}>↓</button><button aria-label="Delete section" disabled={sections.length===1} onClick={()=>{if(confirm(`Delete ${s.name} and its fields?`))change({...draft,sections:sections.filter(x=>x.id!==s.id),fields:fields.filter(f=>f.section!==s.id)})}}>×</button></div><button className={styles.collapse} onClick={()=>patchSection(s.id,{collapsed:!s.collapsed})}>{s.collapsed?"Expand":"Collapse"}</button>{!s.collapsed&&<SortableContext items={[...fields.filter(f=>f.section===s.id).map(f=>`field:${f.id}`),`end:${s.id}`]} strategy={rectSortingStrategy}><div className={styles.grid} data-grid>{fields.filter(f=>f.section===s.id).map(f=><FieldCard key={f.id} field={f} selected={selected===f.id} mobile={mobile} select={()=>selectField(f.id)} resize={width=>patch(f.id,{width})} rename={label=>patch(f.id,{label})}/>)}</div><EndTarget id={s.id} dragging={!!drag&&!drag.startsWith("section:")}/></SortableContext>}</SectionCard>)}</SortableContext><div className={styles.submit}>Submit package</div></article></main>
 <aside className={styles.properties}><small>INSPECTOR</small><h2>{field?'Field properties':sectionSelection?'Section properties':'Select an element'}</h2>{sectionSelection&&<><label>Section name<input value={sectionSelection.name} onChange={e=>patchSection(sectionSelection.id,{name:e.target.value})}/></label><label className={styles.check}>Visible<input type="checkbox" checked={sectionSelection.visible!==false} onChange={e=>patchSection(sectionSelection.id,{visible:e.target.checked})}/></label><button onClick={()=>duplicateSection(sectionSelection)}>Duplicate section</button><button onClick={()=>patchSection(sectionSelection.id,{collapsed:!sectionSelection.collapsed})}>{sectionSelection.collapsed?"Expand":"Collapse"}</button><button className={styles.danger} disabled={sections.length===1} onClick={()=>removeSection(sectionSelection)}>Delete section</button></>}{field&&<><label>Label<input value={field.label} onChange={e=>patch(field.id,{label:e.target.value})}/></label><label>Type<select value={field.type} onChange={e=>patch(field.id,{type:e.target.value})}>{elements.map(t=><option key={t}>{t}</option>)}</select></label><label>Placeholder<input value={field.placeholder} onChange={e=>patch(field.id,{placeholder:e.target.value})}/></label><label>Width<select value={field.width} onChange={e=>patch(field.id,{width:Number(e.target.value)})}>{Array.from({length:12},(_,i)=>12-i).map(w=><option key={w} value={w}>{Math.round(w/12*100)}%</option>)}</select></label><label>Section<select value={field.section} onChange={e=>patch(field.id,{section:Number(e.target.value)})}>{sections.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className={styles.check}>Visible<input type="checkbox" checked={field.visible!==false} onChange={e=>patch(field.id,{visible:e.target.checked})}/></label><label className={styles.check}>Required<input type="checkbox" checked={field.required} onChange={e=>patch(field.id,{required:e.target.checked})}/></label>{['Dropdown','Radio','Multi select'].includes(field.type)&&<div><label>Options</label>{(field.options??[]).map((label,i)=><div key={i}><input value={label} onChange={e=>{const labels=[...(field.options??[])];const next=e.target.value;labels[i]=next;const data=(field.optionData??[]).map(o=>o.active&&o.label===label?{...o,label:next}:o);patch(field.id,{options:labels,optionData:data});}}/><button onClick={()=>patch(field.id,{options:(field.options??[]).filter((_,j)=>j!==i),optionData:field.optionData?.filter(o=>!o.active||o.label!==label)})}>Remove</button></div>)}<button onClick={()=>{const label='Option '+newKey().slice(-8);patch(field.id,{options:[...(field.options??[]),label],optionData:[...(field.optionData??[]),{label,value:newKey(),active:true,display_order:((field.options??[]).length+1)*10}]});}}>Add option</button></div>}<hr/><button onClick={()=>{const id=nextId.current++;const a=[...fields];a.splice(a.indexOf(field)+1,0,{...copyField(field),id});change({...draft,fields:a});selectField(id)}}>Duplicate field</button><button className={styles.danger} onClick={()=>{change({...draft,fields:fields.filter(f=>f.id!==selected)});select(null)}}>Delete field</button></>}</aside></div><DragOverlay>{drag&&<div className={styles.overlay}>{drag.startsWith('section:')?sections.find(s=>`section:${s.id}`===drag)?.name:drag.startsWith('new:')?drag.slice(4):fields.find(f=>`field:${f.id}`===drag)?.label}</div>}</DragOverlay></DndContext>}</div>
}
