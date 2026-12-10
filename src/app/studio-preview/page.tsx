'use client';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import type { PointerEvent } from 'react';
import { DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCenter, useDraggable, DragOverlay } from '@dnd-kit/core';
import type { DragEndEvent, CollisionDetection } from '@dnd-kit/core';
import { SortableContext, useSortable, sortableKeyboardCoordinates, rectSortingStrategy, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import styles from './studio.module.css';
import { supabase } from '@/lib/supabase';
import type { FormConfigurationRow, FormSectionRow, FormFieldRow, FormDropdownOptionRow } from '@/types/formConfig';

type Field = {id:number; label:string; type:string; width:number; required:boolean; section:number; placeholder:string; options?:string[]; dbId?:string; visible?:boolean};
type Section = {id:number; name:string; collapsed?:boolean; dbId?:string; visible?:boolean};
type Draft = {name:string; fields:Field[]; sections:Section[]};
const typeLabels: Record<string,string> = {text:'Text',number:'Number',email:'Email',phone:'Phone',dropdown:'Dropdown',textarea:'Textarea',checkbox:'Checkbox',date:'Date',signature:'Signature',photo:'Photo',barcode:'Barcode',staff_selector:'Staff selector',package_selector:'Package selector',decimal:'Decimal',multi_select:'Multi select',radio:'Radio',boolean:'Boolean',time:'Time',datetime:'Date & time',timestamp:'Timestamp',file:'File',qr_code:'QR code',security_guard_selector:'Security guard selector',instructions:'Instructions',divider:'Divider'};
const elements=Object.values(typeLabels);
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
 const dirty=JSON.stringify(draft)!==saved;
 async function saveDraft(){
 if(busy.current||loading||!formId)return;
 busy.current=true;setSaving(true);setSaveMessage('');
 const snapshot=JSON.stringify(draft);
 try {const {data,error}=await supabase.auth.getUser();if(error)throw error;if(!data.user)throw new Error('Sign in first.');
 const result=await supabase.from('form_studio_private_drafts').upsert({form_id:formId,manager_id:data.user.id,draft:JSON.parse(snapshot),updated_at:new Date().toISOString()},{onConflict:'form_id,manager_id'});if(result.error)throw result.error;
 setSaved(snapshot);setSaveMessage('Private draft saved. Not published.');
 }catch(e){setSaveMessage('Save failed: '+(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):String(e)));}finally{busy.current=false;setSaving(false);}
 }
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty&&!loading){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,loading]);
 useEffect(()=>{let live=true; async function load(){setLoading(true);setLoadError('');try{
 const session=await supabase.auth.getSession(); if(session.error)throw session.error;
 if(!session.data.session)throw new Error('Sign in to Manager Console first.');
 const manager=await supabase.rpc('is_manager');if(manager.error)throw manager.error;if(manager.data!==true)throw new Error('Manager access required.');
 const result=await supabase.from('form_configurations').select('*').order('display_order').order('form_key');if(result.error)throw result.error;
 const rows=(result.data??[]) as FormConfigurationRow[];if(!live)return;setForms(rows);const id=rows.some(f=>f.id===formId)?formId:rows[0]?.id??'';if(id!==formId){setFormId(id);if(id)return;}
 const form=rows.find(f=>f.id===id);if(!form){setDraft(initial);return;}
 const [sr,fr]=await Promise.all([supabase.from('form_sections').select('*').eq('form_id',id).order('display_order').order('id'),supabase.from('form_fields').select('*').eq('form_id',id).order('display_order').order('id')]);if(sr.error)throw sr.error;if(fr.error)throw fr.error;
 const sectionRows=(sr.data??[]) as FormSectionRow[];const fieldRows=(fr.data??[]) as FormFieldRow[];
 let options:FormDropdownOptionRow[]=[];if(fieldRows.length){const r=await supabase.from('form_dropdown_options').select('*').in('field_id',fieldRows.map(f=>f.id)).order('display_order').order('id');if(r.error)throw r.error;options=(r.data??[]) as FormDropdownOptionRow[];}
 if(!live)return;let counter=1;const sections=sectionRows.map(s=>({id:counter++,dbId:s.id,name:s.section_name,visible:s.visible}));const ids=new Map(sections.map(s=>[s.dbId,s.id]));const fields=fieldRows.map(f=>{const section=ids.get(f.section_id);if(section===undefined)throw new Error('Field has no matching section: '+f.field_label);return {id:counter++,dbId:f.id,section,label:f.field_label,type:typeLabels[f.field_type]??f.field_type,width:typeof f.settings?.studio_grid_span==='number'&&Number.isInteger(f.settings.studio_grid_span)&&f.settings.studio_grid_span>=1&&f.settings.studio_grid_span<=12?f.settings.studio_grid_span:f.settings?.layout_width==='half'?6:12,required:f.required,visible:f.visible,placeholder:f.placeholder??'',options:options.filter(o=>o.field_id===f.id&&o.active).map(o=>o.option_label)};});const base:Draft={name:form.form_name,sections,fields};
 const privateResult=await supabase.from('form_studio_private_drafts').select('draft').eq('form_id',id).eq('manager_id',session.data.session.user.id).maybeSingle();if(privateResult.error)throw privateResult.error;if(!live)return;
 const restored=(privateResult.data?.draft??base) as Draft;
 if(typeof restored.name!=='string'||!Array.isArray(restored.sections)||!Array.isArray(restored.fields))throw new Error('Invalid private draft.');
 nextId.current=Math.max(counter,...restored.sections.map(s=>s.id+1),...restored.fields.map(f=>f.id+1));setDraft(restored);setSaved(JSON.stringify(restored));setSaveMessage(privateResult.data?'Private draft restored. Not published.':'Loaded existing configuration.');setHistory([]);setFuture([]);select(null);setSelectedSection(null);
 }catch(e){if(live){setDraft(initial);setLoadError(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):String(e));}}finally{if(live)setLoading(false);}}void load();return()=>{live=false};},[formId,reload]);

 const {fields,sections,name}=draft;const sectionSelection=sections.find(s=>s.id===selectedSection);
 function selectSection(id:number){setSelectedSection(id);select(null)}
 function selectField(id:number|null){setSelectedSection(null);select(id)}
 function patchSection(id:number,patch:Partial<Section>){change({...draft,sections:sections.map(s=>s.id===id?{...s,...patch}:s)})}
 function duplicateSection(s:Section){const id=nextId.current++;const next=[...sections];next.splice(next.indexOf(s)+1,0,{...s,id,dbId:undefined,name:s.name+" copy"});change({...draft,sections:next,fields:[...fields,...fields.filter(f=>f.section===s.id).map(f=>({...f,id:nextId.current++,dbId:undefined,section:id,options:f.options?[...f.options]:undefined}))]});selectSection(id)}
 function removeSection(s:Section){if(sections.length>1&&confirm(`Delete ${s.name} and its fields?`)){change({...draft,sections:sections.filter(x=>x.id!==s.id),fields:fields.filter(f=>f.section!==s.id)});selectField(null)}}const field=fields.find(f=>f.id===selected);
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(KeyboardSensor,{coordinateGetter:keyboardCoordinates}));
 function change(next:Draft){setHistory(h=>[...h,draft]);setFuture([]);setDraft(next)}
 function patch(id:number,p:Partial<Field>){change({...draft,fields:fields.map(f=>f.id===id?{...f,...p}:f)})}
 function add(type:string,section=field?.section??sectionSelection?.id??sections[0]?.id,before?:number){if(section===undefined)return;const id=nextId.current++;const next=[...fields];const i=before===undefined?-1:next.findIndex(f=>f.id===before);next.splice(i<0?next.length:i,0,{id,label:type,type,width:12,required:false,section,placeholder:''});change({...draft,fields:next,sections:sections.map(s=>s.id===section?{...s,collapsed:false}:s)});selectField(id)}
 function end(e:DragEndEvent){setDrag(null);if(!e.over)return;const a=String(e.active.id),b=String(e.over.id);if(a===b)return;if(a.startsWith('section:')){const from=sections.findIndex(s=>`section:${s.id}`===a),to=sections.findIndex(s=>`section:${s.id}`===b);if(from>=0&&to>=0){change({...draft,sections:arrayMove(sections,from,to)});selectSection(sections[from].id)}return}const target=fields.find(f=>`field:${f.id}`===b);const section=target?.section??(b.startsWith('end:')?Number(b.slice(4)):undefined);if(section===undefined)return;if(a.startsWith('new:')){add(a.slice(4),section,target?.id);return}const f=fields.find(f=>`field:${f.id}`===a);if(!f)return;const next=fields.filter(x=>x.id!==f.id);let i=target?next.findIndex(x=>x.id===target.id):next.length;if(target&&f.section===section&&fields.indexOf(f)<fields.indexOf(target))i++;next.splice(i<0?next.length:i,0,{...f,section});change({...draft,fields:next});selectField(f.id)}
 function undo(){if(!history.length)return;setFuture([draft,...future]);setDraft(history[history.length-1]);setHistory(history.slice(0,-1))}
 function redo(){if(!future.length)return;setHistory([...history,draft]);setDraft(future[0]);setFuture(future.slice(1))}
 if(loading||loadError||!forms.length)return <div className={styles.shell}><header className={styles.top}><a href="/admin">← Mailroom</a><b>Form Studio</b></header><main className={styles.stage}><article className={styles.paper}><h2>{loading?'Loading forms…':loadError?'Unable to load forms':'No forms found'}</h2>{loadError&&<p role="alert">{loadError}</p>}<button onClick={()=>setReload(n=>n+1)}>Retry</button></article></main></div>;
 return <div className={styles.shell}><header className={styles.top}><div><a href="/admin">← Mailroom</a><span className={styles.sep}> / </span><b>Form Studio</b> <select aria-label="Select form" disabled={saving} value={formId} onChange={e=>{if(dirty&&!confirm("Discard unsaved changes?"))return;setLoading(true);setFormId(e.target.value)}}>{forms.map(f=><option key={f.id} value={f.id}>{f.form_name}{!f.enabled?" (Hidden)":""}</option>)}</select></div><div className={styles.toolbar}><button aria-label="Undo" disabled={!history.length} onClick={undo}>↶</button><button aria-label="Redo" disabled={!future.length} onClick={redo}>↷</button><button className={!mobile?styles.active:''} onClick={()=>setMobile(false)}>Desktop</button><button className={mobile?styles.active:''} onClick={()=>setMobile(true)}>Mobile</button></div><div className={styles.toolbar}><span className={styles.demo} role="status">{saving?"Saving…":dirty?"Unsaved changes":"Private draft"}</span><button disabled={saving||!dirty} onClick={()=>void saveDraft()}>Save draft</button></div></header>
 <DndContext id="form-studio-dnd" sensors={sensors} collisionDetection={collision} onDragStart={e=>setDrag(String(e.active.id))} onDragCancel={()=>setDrag(null)} onDragEnd={end}>
 <div className={styles.workspace}><aside className={styles.sidebar}><small>FORM BUILDER</small><h2>Elements</h2><p>Drag or click to add.</p>{elements.map(t=><Element key={t} type={t} add={()=>add(t)}/>)}<button className={styles.element} onClick={()=>change({...draft,sections:[...sections,{id:nextId.current++,name:'New section'}]})}>＋ Section</button></aside>
 <main className={styles.stage}>{saveMessage&&<p role="status">{saveMessage}</p>}<div className={styles.stageLabel}>DESIGN CANVAS <span>{mobile?'Mobile':'Desktop'}</span></div><article className={`${styles.paper} ${mobile?styles.mobile:''}`}><input aria-label="Form name" className={styles.heading} value={name} onChange={e=>change({...draft,name:e.target.value})}/><p>{forms.find(f=>f.id===formId)?.description??"Edit locally to preview changes."}</p><SortableContext items={sections.map(s=>`section:${s.id}`)} strategy={verticalListSortingStrategy}>{sections.map((s,index)=><SectionCard key={s.id} section={s} selected={selectedSection===s.id} select={()=>selectSection(s.id)}><div className={styles.sectionHeader}><input aria-label="Section name" className={styles.sectionTitle} value={s.name} onChange={e=>change({...draft,sections:sections.map(x=>x.id===s.id?{...x,name:e.target.value}:x)})}/>{s.visible===false&&<small>Hidden</small>}<button aria-label="Move section up" disabled={!index} onClick={()=>{const a=[...sections];[a[index-1],a[index]]=[a[index],a[index-1]];change({...draft,sections:a})}}>↑</button><button aria-label="Move section down" disabled={index===sections.length-1} onClick={()=>{const a=[...sections];[a[index+1],a[index]]=[a[index],a[index+1]];change({...draft,sections:a})}}>↓</button><button aria-label="Delete section" disabled={sections.length===1} onClick={()=>{if(confirm(`Delete ${s.name} and its fields?`))change({...draft,sections:sections.filter(x=>x.id!==s.id),fields:fields.filter(f=>f.section!==s.id)})}}>×</button></div><button className={styles.collapse} onClick={()=>patchSection(s.id,{collapsed:!s.collapsed})}>{s.collapsed?"Expand":"Collapse"}</button>{!s.collapsed&&<SortableContext items={[...fields.filter(f=>f.section===s.id).map(f=>`field:${f.id}`),`end:${s.id}`]} strategy={rectSortingStrategy}><div className={styles.grid} data-grid>{fields.filter(f=>f.section===s.id).map(f=><FieldCard key={f.id} field={f} selected={selected===f.id} mobile={mobile} select={()=>selectField(f.id)} resize={width=>patch(f.id,{width})} rename={label=>patch(f.id,{label})}/>)}</div><EndTarget id={s.id} dragging={!!drag&&!drag.startsWith("section:")}/></SortableContext>}</SectionCard>)}</SortableContext><div className={styles.submit}>Submit package</div></article></main>
 <aside className={styles.properties}><small>INSPECTOR</small><h2>{field?'Field properties':sectionSelection?'Section properties':'Select an element'}</h2>{sectionSelection&&<><label>Section name<input value={sectionSelection.name} onChange={e=>patchSection(sectionSelection.id,{name:e.target.value})}/></label><button onClick={()=>duplicateSection(sectionSelection)}>Duplicate section</button><button onClick={()=>patchSection(sectionSelection.id,{collapsed:!sectionSelection.collapsed})}>{sectionSelection.collapsed?"Expand":"Collapse"}</button><button className={styles.danger} disabled={sections.length===1} onClick={()=>removeSection(sectionSelection)}>Delete section</button></>}{field&&<><label>Label<input value={field.label} onChange={e=>patch(field.id,{label:e.target.value})}/></label><label>Type<select value={field.type} onChange={e=>patch(field.id,{type:e.target.value})}>{elements.map(t=><option key={t}>{t}</option>)}</select></label><label>Placeholder<input value={field.placeholder} onChange={e=>patch(field.id,{placeholder:e.target.value})}/></label><label>Width<select value={field.width} onChange={e=>patch(field.id,{width:Number(e.target.value)})}>{Array.from({length:12},(_,i)=>12-i).map(w=><option key={w} value={w}>{Math.round(w/12*100)}%</option>)}</select></label><label>Section<select value={field.section} onChange={e=>patch(field.id,{section:Number(e.target.value)})}>{sections.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className={styles.check}>Required<input type="checkbox" checked={field.required} onChange={e=>patch(field.id,{required:e.target.checked})}/></label>{field.type==='Dropdown'&&<label>Options (one per line)<textarea value={(field.options??[]).join('\n')} onChange={e=>patch(field.id,{options:e.target.value.split('\n')})}/></label>}<hr/><button onClick={()=>{const id=nextId.current++;const a=[...fields];a.splice(a.indexOf(field)+1,0,{...field,id,dbId:undefined});change({...draft,fields:a});selectField(id)}}>Duplicate field</button><button className={styles.danger} onClick={()=>{change({...draft,fields:fields.filter(f=>f.id!==selected)});select(null)}}>Delete field</button></>}</aside></div><DragOverlay>{drag&&<div className={styles.overlay}>{drag.startsWith('section:')?sections.find(s=>`section:${s.id}`===drag)?.name:drag.startsWith('new:')?drag.slice(4):fields.find(f=>`field:${f.id}`===drag)?.label}</div>}</DragOverlay></DndContext></div>
}
