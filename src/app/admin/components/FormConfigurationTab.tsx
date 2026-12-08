'use client';
import { useState } from 'react';
import DeleteConfigButton from './DeleteConfigButton';
import { useFormConfigEditor } from '../hooks/useFormConfigEditor';
import type { FormKey, FormSectionRow, FormFieldRow, FormDropdownOptionRow, FieldType } from '@/types/formConfig';

type Item = [string, string, string?, string?];
const layouts: Record<FormKey, Item[]> = {
 intake: [['tracking_number','barcode','Scan or type tracking #'],['recipient_name','text','e.g. John Doe'],['recipient_email','text','e.g. jdoe@hawaii.edu (auto-saves for future lookups)'],['carrier','dropdown'],['building','dropdown'],['room_number','text','e.g. 102 or 204B'],['received_by','roster'],['notes','textarea','e.g. Fragile, oversized box, perishable...'],['intake_photos','photo']],
 delivery: [['delivered_by','roster'],['recipient_email','text','e.g. jdoe@hawaii.edu'],['package_ids','text','Search recipient, building, carrier or internal tracking #...'],['delivery_photos','photo'],['picked_up_by','text','Person signing'],['recipient_position','dropdown'],['delivery_notes','textarea','Any extra delivery notes or drop-off details...'],['signature','signature']],
 security_guard: [['received_by','roster'],['found_building','dropdown'],['found_location','text','e.g. Outside Room 205'],['stored_location','text','e.g. Security office'],['notes','textarea','Any additional information?'],['intake_photos','photo']],
 external_pickup: [['addressee_name','text','Addressee Name'],['department','dropdown'],['building','dropdown'],['room_number','text','e.g. 204B'],['email','text','Email'],['signature','signature']]
};
// Protect workflow bindings; optional system fields are hidden, never deleted.
const locked: Record<FormKey, string[]> = {
 intake: ['tracking_number','recipient_name','carrier','carrier_type','building','received_by'],
 delivery: ['package_ids','delivered_by','signature','picked_up_by','recipient_position'],
 security_guard: ['received_by','found_building','found_location'],
 external_pickup: ['addressee_name','signature','building','department','room_number','email'],
};
function compatibleTypes(form: FormKey, field: FormFieldRow): FieldType[] {
 const text: FieldType[] = ['text','textarea','dropdown'];
 if (!field.is_system) return ['text','textarea','number','email','phone','dropdown','checkbox','date','photo','signature','file'];
 if (form==='intake' && ['room_number','notes'].includes(field.field_key)) return text;
 if (form==='intake' && field.field_key==='recipient_email') return [...text,'email'];
 if (form==='delivery' && ['recipient_email','picked_up_by','delivery_notes'].includes(field.field_key)) return [...text,'email'];
 if (form==='security_guard' && ['found_building','found_location','stored_location','notes'].includes(field.field_key)) return text;
 if (form==='external_pickup' && field.field_key!=='signature' && field.field_key!=='package_ids') return text;
 return [field.field_type];
}
const input = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-gray-900';
const btn = 'rounded-md border border-gray-200 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50';
type Editor = ReturnType<typeof useFormConfigEditor>;
function OptionRow({option,editor}:{option:FormDropdownOptionRow;editor:Editor}) {
 const [name,setName]=useState(option.option_label);
 return <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 py-2"><input aria-label="Option name" className={`${input} flex-1 min-w-32`} value={name} onChange={e=>setName(e.target.value)} disabled={editor.saving}/><button type="button" className={btn} disabled={editor.saving||!name.trim()||name.trim()===option.option_label} onClick={()=>void editor.updateOption(option.id,{option_label:name.trim()})}>Update</button><button type="button" className={btn} disabled={editor.saving} onClick={()=>void editor.updateOption(option.id,{active:!option.active})}>{option.active?'Hide':'Restore'}</button>{!option.active&&<span className="text-xs text-gray-500">Hidden</span>}</div>;
}
function FieldCard({field,item,editor,open,onToggle}:{field:FormFieldRow;item:Item;editor:Editor;open:boolean;onToggle:()=>void}) {
 const [,,fallback]=item;
 const kind = ['staff_selector','security_guard_selector'].includes(field.field_type)?'roster':field.field_type;
 const protectedField = field.is_system && (field.required || locked[editor.selectedFormKey].includes(field.field_key));
 const types = field.is_system ? [field.field_type] : [...new Set([field.field_type,...compatibleTypes(editor.selectedFormKey,field)])];
 const [name,setName]=useState(field.field_label);
 const [hint,setHint]=useState(field.placeholder??fallback??'');
 const [helpText,setHelpText]=useState(field.help_text??'');
 const [search,setSearch]=useState('');
 const [newOption,setNewOption]=useState('');
 const options=editor.getFieldOptions(field.id);
 return <div className="space-y-2 min-w-0"><div className="flex items-center justify-between gap-2"><label className="font-bold">{field.field_label}{field.required?' *':''}</label><button type="button" className="text-sm text-blue-700 underline" aria-expanded={open} onClick={onToggle}>{open?'Close settings':'Edit'}</button></div>
 {['dropdown','radio','multi_select'].includes(kind)?<select disabled className={input}><option>Select {field.field_label.toLowerCase()}</option>{options.filter(o=>o.active).map(o=><option key={o.id}>{o.option_label}</option>)}</select>:kind==='signature'?<div className="h-40 rounded-lg border border-gray-200 bg-white p-3 text-gray-400">Sign here</div>:kind==='file'?<div className="rounded-lg border border-gray-200 border-dashed p-5 text-center text-gray-500">Choose attachment</div>:kind==='photo'?<div className="rounded-lg border border-gray-200 border-dashed p-5 text-center text-gray-500">Add photos (up to {String(field.settings.max_files ?? 4)})</div>:kind==='roster'?<div className={`${input} text-gray-500`}>Select from roster ▾</div>:kind==='textarea'?<textarea disabled className={input} placeholder={field.placeholder??fallback}/>:<div className="flex gap-2"><input disabled className={input} placeholder={field.placeholder??fallback}/>{kind==='barcode'&&<button disabled className={btn}>Scan</button>}</div>}
 {open&&<div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3"><label className="block text-sm">Field name<input className={input} value={name} onChange={e=>setName(e.target.value)}/></label>{(fallback!==undefined||!field.is_system)&&<label className="block text-sm">Placeholder<input className={input} value={hint} onChange={e=>setHint(e.target.value)}/></label>}<label className="block text-sm">Help text<textarea className={input} value={helpText} onChange={e=>setHelpText(e.target.value)}/></label>{field.is_system&&<p className="text-xs text-gray-500">Built-in field: its key and type are protected.</p>}<button type="button" className={btn} disabled={editor.saving||!name.trim()} onClick={()=>void editor.updateField(field.id,{field_label:name.trim(),help_text:helpText.trim()||null,...(fallback!==undefined||!field.is_system?{placeholder:hint}: {})})}>Update field draft</button>
 {!field.is_system&&<div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Field type<select className={input} value={field.field_type} disabled={editor.saving||types.length===1} onChange={e=>{const type=e.target.value as FieldType;if(window.confirm('Change input type in the draft? Existing records will not be converted.'))void editor.updateField(field.id,{field_type:type,keyboard_type:type==='number'?'numeric':type==='email'?'email':type==='phone'?'tel':'default',validation_type:type==='email'?'email':type==='phone'?'phone':'none',default_value:null});}}>{types.map(t=><option key={t} value={t}>{t.replaceAll('_',' ')}</option>)}</select></label><label className="text-sm">Width<select className={input} disabled={editor.saving} value={field.settings.layout_width==='half'?'half':'full'} onChange={e=>void editor.updateField(field.id,{settings:{...field.settings,layout_width:e.target.value}})}><option value="full">Full width</option><option value="half">Half width</option></select></label><label className="text-sm">Section<select className={input} disabled={editor.saving} value={field.section_id} onChange={e=>{const target=editor.sections.find(s=>s.id===e.target.value);if(!target)return;void editor.updateField(field.id,{section_id:target.id,display_order:Math.max(0,...editor.getSectionFields(target.id).map(f=>f.display_order))+10});}}>{editor.sections.filter(s=>s.visible||!field.required).map(s=><option key={s.id} value={s.id}>{s.section_name}</option>)}</select></label>{!field.is_system&&['photo','file'].includes(kind)&&<label className="text-sm">Maximum files<select className={input} disabled={editor.saving} value={String(field.settings.max_files??4)} onChange={e=>void editor.updateField(field.id,{settings:{...field.settings,max_files:Number(e.target.value)}})}>{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>}</div>}
{<div className="flex flex-wrap gap-3"><label><input type="checkbox" checked={field.visible} disabled={editor.saving||protectedField||field.required} onChange={e=>void editor.updateField(field.id,{visible:e.target.checked})}/> Visible</label><label><input type="checkbox" checked={field.required} disabled={editor.saving||field.is_system||!field.visible||!editor.sections.find(s=>s.id===field.section_id)?.visible||['instructions','divider'].includes(field.field_type)} onChange={e=>void editor.updateField(field.id,{required:e.target.checked})}/> Required</label>{field.is_system?<button type="button" className={btn} disabled={editor.saving||protectedField} onClick={()=>void editor.updateField(field.id,{visible:!field.visible})}>{field.visible?'Remove from form':'Restore field'}</button>:<button type="button" className={btn} disabled={editor.saving} onClick={()=>void editor.updateField(field.id,field.visible?{visible:false,required:false}:{visible:true})}>{field.visible?"Remove from form":"Restore field"}</button>}</div>}{kind==='roster'&&<p className="text-sm text-gray-500">Manage names in the staff or security guard roster.</p>}
 {!field.is_system&&['dropdown','radio','multi_select'].includes(kind)&&<details className="rounded-lg border border-gray-200 bg-white p-3"><summary className="cursor-pointer font-semibold">Manage dropdown options ({options.filter(o=>o.active).length} active)</summary><div className="mt-3 space-y-2"><input className={input} placeholder="Search options" value={search} onChange={e=>setSearch(e.target.value)}/><div className="max-h-56 overflow-y-auto">{options.filter(o=>o.option_label.toLowerCase().includes(search.toLowerCase())).map(o=><OptionRow key={`${o.id}-${o.option_label}`} option={o} editor={editor}/>)}</div><div className="flex gap-2"><input className={input} placeholder="New option" value={newOption} onChange={e=>setNewOption(e.target.value)}/><button type="button" className={btn} disabled={editor.saving||!newOption.trim()} onClick={async()=>{if(await editor.addOption(field.id,newOption))setNewOption('');}}>Add</button></div></div></details>}
 {!field.is_system && (
   <DeleteConfigButton
     itemName={field.field_label}
     itemType="field"
     saving={editor.saving || editor.loading}
     onDelete={async () => {
       const deleted = await editor.deleteField(field.id);
       if (deleted) onToggle();
       return deleted;
     }}
   />
 )}
 </div>}</div>;
}
function AddSimpleField({editor,sectionId}:{editor:Editor;sectionId:string}) {
 const [name,setName]=useState('');
 const [type,setType]=useState<FieldType>('text');
 const types: [FieldType,string][]=[['text','Short text'],['textarea','Long text'],['number','Number'],['email','Email'],['phone','Phone'],['dropdown','Dropdown'],['checkbox','Yes / No'],['date','Date'],['photo','Photos'],['signature','Signature'],['file','Attachment']];
 return <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold text-blue-700">+ Add field</summary><div className="mt-3 flex flex-wrap gap-2"><input className={input} placeholder="Field name" value={name} onChange={e=>setName(e.target.value)}/><select className={input} value={type} onChange={e=>setType(e.target.value as FieldType)}>{types.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><button type="button" className={btn} disabled={editor.saving||!name.trim()} onClick={async()=>{if(await editor.addField(sectionId,name,type))setName('');}}>Add field</button></div></details>;
}
function FieldPreview({field,editor}:{field:FormFieldRow;editor:Editor}) {
 const kind = ['staff_selector','security_guard_selector'].includes(field.field_type)?'roster':field.field_type;
 const fallback=layouts[editor.selectedFormKey].find(i=>i[0]===field.field_key)?.[2];
 const options=editor.getFieldOptions(field.id);
 return <div className="space-y-2"><label className="block text-sm font-semibold">{field.field_label}{field.required?' *':''}</label> {['dropdown','radio','multi_select'].includes(kind)?<select disabled className={input}><option>Select {field.field_label.toLowerCase()}</option>{options.filter(o=>o.active).map(o=><option key={o.id}>{o.option_label}</option>)}</select>:kind==='signature'?<div className="h-40 rounded-lg border border-gray-200 bg-white p-3 text-gray-400">Sign here</div>:kind==='file'?<div className="rounded-lg border border-gray-200 border-dashed p-5 text-center text-gray-500">Choose attachment</div>:kind==='photo'?<div className="rounded-lg border border-gray-200 border-dashed p-5 text-center text-gray-500">Add photos (up to {String(field.settings.max_files ?? 4)})</div>:kind==='roster'?<div className={`${input} text-gray-500`}>Select from roster ▾</div>:kind==='textarea'?<textarea disabled className={input} placeholder={field.placeholder??fallback}/>:<div className="flex gap-2"><input disabled className={input} placeholder={field.placeholder??fallback}/>{kind==='barcode'&&<button disabled className={btn}>Scan</button>}</div>}</div>;
}
export default function FormConfigurationTab(){
 const editor=useFormConfigEditor();
 const [selected,setSelected]=useState<{kind:'section'|'field';id:string}|null>(null);
 const [preview,setPreview]=useState(false);
 const [newSection,setNewSection]=useState('');
 const [drag,setDrag]=useState<{kind:'section'|'field';id:string}|null>(null);
 const [notice,setNotice]=useState('');
 const sections=[...editor.sections].sort((a,b)=>a.display_order-b.display_order);
 const protectedSection=(s:FormSectionRow)=>s.is_system||editor.getSectionFields(s.id).some(f=>f.is_system);
 const busy=editor.saving||editor.loading;
 const activeField=selected?.kind==='field'?editor.fields.find(f=>f.id===selected.id):undefined;
 const activeSection=selected?.kind==='section'?sections.find(s=>s.id===selected.id):sections.find(s=>s.id===activeField?.section_id);
 const ready=editor.selectedForm?.form_key===editor.selectedFormKey;
 function position(items:{id:string;display_order:number}[],id:string,index:number){
   const rest=items.filter(x=>x.id!==id); const i=Math.max(0,Math.min(index,rest.length));
   const lo=rest[i-1]?.display_order, hi=rest[i]?.display_order;
   const n=lo===undefined?(hi===undefined?10:Math.max(0,hi-10)):hi===undefined?lo+10:Math.floor((lo+hi)/2);
   if((lo!==undefined&&n<=lo)||(hi!==undefined&&n>=hi)){setNotice('No unused integer position at this location. This draft needs position normalization before another move here.');return null;}
   return n;
 }
 async function moveSection(id:string,index:number){
   const s=sections.find(x=>x.id===id); if(busy||!s||protectedSection(s))return;
   setNotice(''); const n=position(sections,id,index); if(n!==null)await editor.updateSection(id,{display_order:n});
 }
 async function moveField(id:string,sectionId:string,index:number){
   const f=editor.fields.find(x=>x.id===id), s=sections.find(x=>x.id===sectionId);
   if(busy||!f||f.is_system||!s||(!s.visible&&f.required))return;
   setNotice(''); const n=position(editor.getSectionFields(sectionId),id,index);
   if(n!==null)await editor.updateField(id,{section_id:sectionId,display_order:n});
 }
 function dropSection(e:React.DragEvent,index:number){e.preventDefault();e.stopPropagation();if(drag?.kind==='section')void moveSection(drag.id,index);setDrag(null);}
 function dropField(e:React.DragEvent,sectionId:string,index:number){e.preventDefault();e.stopPropagation();if(drag?.kind==='field')void moveField(drag.id,sectionId,index);setDrag(null);}
 function fieldShown(f:FormFieldRow){return !(editor.selectedFormKey==='intake'&&['carrier_type','received_by_position'].includes(f.field_key));}
 return <div className="space-y-4 text-gray-900">
 <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-bold">Form Configuration</h2><p className="text-sm text-gray-500">Changes save to draft automatically. Publish to update employee forms.</p></div><div className="flex gap-2"><button type="button" className={btn} disabled={busy} onClick={()=>setPreview(!preview)}>{preview?'Edit layout':'Preview draft'}</button><button type="button" className={`${btn} bg-blue-700 text-white hover:bg-blue-800`} disabled={busy||!ready} onClick={()=>{if(window.confirm('Publish this draft to the shared live database?'))void editor.publishConfiguration('Visual form builder changes');}}>Publish</button></div></header>
 {editor.error&&<p role="alert" className="text-red-700">{editor.error}</p>}{notice&&<p role="alert" className="text-amber-700">{notice}</p>}{editor.success&&!editor.error&&<p role="status" className="text-green-700">{editor.success}</p>}
 <div className={preview?"mx-auto max-w-4xl":"grid items-start gap-4 xl:grid-cols-[220px_minmax(0,1fr)_300px]"}>
 {!preview&&<aside className="space-y-2 rounded-xl border border-gray-200 bg-white p-4 xl:sticky xl:top-4 xl:max-h-[85vh] xl:overflow-y-auto"><h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Forms</h3>{editor.forms.map(f=><button type="button" key={f.id} disabled={busy} className={`block w-full rounded-md px-3 py-2 text-left text-sm ${f.form_key===editor.selectedFormKey?'bg-blue-50 font-semibold text-blue-700':'text-gray-600 hover:bg-gray-50'}`} onClick={()=>{setSelected(null);setNotice('');editor.clearMessages();editor.setSelectedFormKey(f.form_key);}}>{f.form_name}</button>)}{!preview&&ready&&<><hr className="my-4 border-gray-200"/><h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Add elements</h3><input className={input} placeholder="Section name" value={newSection} onChange={e=>setNewSection(e.target.value)}/><button type="button" className={btn} disabled={busy||!newSection.trim()} onClick={async()=>{if(await editor.addSection(newSection))setNewSection('');}}>+ Add section</button>{activeSection?<AddSimpleField key={activeSection.id} editor={editor} sectionId={activeSection.id}/>:<p className="text-xs text-gray-500">Select a section to add a field.</p>}</>}</aside>}
 <main className="min-w-0 space-y-3 rounded-xl border border-gray-200 bg-white p-4"><h3 className="text-xl font-bold">{editor.selectedForm?.form_name??'Loading form'}</h3><p className="text-xs text-gray-500">{preview?'Draft layout preview · no submissions':'Select a section or field to edit. Drag custom items or use arrows.'}</p>{!ready?<button className={btn} disabled={busy} onClick={()=>void editor.refresh()}>Retry loading</button>:sections.map((s,i)=>{
 if(preview&&!s.visible)return null; const fixed=protectedSection(s); const fs=editor.getSectionFields(s.id);
 return <div key={s.id}>
 {!preview&&<div className={drag?.kind==='section'?"h-3 rounded bg-blue-50 hover:bg-blue-300":"h-2"} onDragOver={e=>e.preventDefault()} onDrop={e=>dropSection(e,i-(sections.findIndex(x=>x.id===drag?.id)<i?1:0))}/>}
 <fieldset className={`min-w-0 space-y-2 rounded-lg border border-gray-200 p-3 ${!preview&&selected?.id===s.id?'border-blue-600 ring-1 ring-blue-600':''} ${!s.visible?'opacity-50':''}`}><legend className="px-2 font-semibold">{preview?s.section_name:<button type="button" className="inline-flex items-center gap-2 rounded px-1 text-left hover:bg-blue-50" onClick={()=>setSelected({kind:'section',id:s.id})}>{s.section_name}{fixed&&<svg aria-label="Protected section" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="text-gray-400"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>}</button>}</legend>
 {!preview&&(!fixed||!s.visible)&&<div className="flex flex-wrap items-center gap-2"><button type="button" className="rounded px-2 py-1 text-xs text-gray-500 hover:bg-gray-100" title={fixed?"Protected section — select to add custom fields":"Section settings"} onClick={()=>setSelected({kind:'section',id:s.id})}>{fixed?'🔒':'Settings'}</button>{!fixed&&<><span draggable={!busy} className="cursor-grab" onDragStart={e=>{setDrag({kind:'section',id:s.id});e.dataTransfer.setData('text/plain',s.id);}} onDragEnd={()=>setDrag(null)}>⠿</span><button className={btn} disabled={busy||i===0} onClick={()=>void moveSection(s.id,i-1)}>↑</button><button className={btn} disabled={busy||i===sections.length-1} onClick={()=>void moveSection(s.id,i+1)}>↓</button></>}{!s.visible&&<span className="text-xs">Hidden</span>}</div>}
 {s.description&&<p className="text-sm text-gray-500">{s.description}</p>}
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{fs.map((f,j)=>{if(!fieldShown(f)||(preview&&!f.visible))return null;return <div key={f.id} className={`min-w-0 ${f.settings?.layout_width==='half'?'':'sm:col-span-2'} ${!preview&&selected?.id===f.id?'rounded-lg ring-2 ring-blue-600 p-2':''} ${!f.visible?'opacity-50':''}`} onDragOver={e=>{if(drag?.kind==='field')e.preventDefault();}} onDrop={e=>dropField(e,s.id,j-(fs.findIndex(x=>x.id===drag?.id)>=0&&fs.findIndex(x=>x.id===drag?.id)<j?1:0))}>
 {!preview&&<div className="mb-1 flex flex-wrap items-center justify-end gap-1"><button className="rounded px-2 py-1 text-xs text-gray-500 hover:bg-gray-100" title={f.is_system?"Edit built-in field settings":"Edit field"} onClick={()=>setSelected({kind:'field',id:f.id})}>Edit</button>{!f.is_system&&<><span draggable={!busy} className="cursor-grab" onDragStart={e=>{setDrag({kind:'field',id:f.id});e.dataTransfer.setData('text/plain',f.id);}} onDragEnd={()=>setDrag(null)}>⠿</span><button className={btn} disabled={busy||j===0} onClick={()=>void moveField(f.id,s.id,j-1)}>↑</button><button className={btn} disabled={busy||j===fs.length-1} onClick={()=>void moveField(f.id,s.id,j+1)}>↓</button></>}{!f.visible&&<span className="text-xs">Hidden</span>}</div>}<FieldPreview field={f} editor={editor}/>{f.help_text&&<p className="text-xs text-gray-500">{f.help_text}</p>}</div>;})}</div>
 {!preview&&drag?.kind==='field'&&<div className="rounded border border-blue-200 border-dashed p-2 text-center text-xs text-blue-600" onDragOver={e=>{if(drag?.kind==='field')e.preventDefault();}} onDrop={e=>dropField(e,s.id,fs.length)}>Drop custom field here</div>}
 </fieldset></div>;})}
 {!preview&&drag?.kind==='section'&&<div className="rounded border border-blue-200 border-dashed p-2 text-center text-xs text-blue-600" onDragOver={e=>e.preventDefault()} onDrop={e=>dropSection(e,sections.length)}>Drop custom section here</div>}
 </main>
 {!preview&&<aside className="min-w-0 space-y-3 rounded-xl border border-gray-200 bg-white p-4 xl:sticky xl:top-4 xl:max-h-[85vh] xl:overflow-y-auto"><h3 className="font-bold">Properties</h3>{activeField?<FieldCard key={`${activeField.id}-${activeField.field_label}-${activeField.placeholder}-${activeField.help_text}`} field={activeField} item={layouts[editor.selectedFormKey].find(i=>i[0]===activeField.field_key)??[activeField.field_key,activeField.field_type,'']} editor={editor} open={true} onToggle={()=>setSelected(null)}/>:activeSection?<><p className="font-semibold">{activeSection.section_name}</p><SectionName key={`${activeSection.id}-${activeSection.section_name}`} section={activeSection} editor={editor}/>
{protectedSection(activeSection)?<p className="text-sm text-gray-500">Protected section. You can rename this section and add custom fields. Its structure is protected.</p>:<><button className={btn} disabled={busy||(activeSection.visible&&editor.getSectionFields(activeSection.id).some(f=>f.required))} onClick={()=>void editor.updateSection(activeSection.id,{visible:!activeSection.visible})}>{activeSection.visible?'Hide section':'Restore section'}</button><p className="text-xs text-gray-500">Make required fields optional before hiding a section.</p></>}</>:<p className="text-sm text-gray-500">Select a section to add fields, or any field to edit its settings.</p>}</aside>}
 </div><details className="text-sm"><summary>Version history</summary><p>Published version: {editor.selectedForm?.version}</p>{editor.history.map(h=><p key={h.version}>Version {h.version}</p>)}</details></div>;
}
function SectionName({section,editor}:{section:FormSectionRow;editor:Editor}) { const [name,setName]=useState(section.section_name); return <div className="flex gap-2"><input aria-label="Section name" className={input} value={name} onChange={e=>setName(e.target.value)}/><button type="button" className={btn} disabled={editor.saving||!name.trim()||name.trim()===section.section_name} onClick={()=>void editor.updateSection(section.id,{section_name:name.trim()})}>Rename</button></div>; }
