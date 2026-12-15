import type { RegistrySource } from './dataSourceRegistry';
import type { FieldBinding, DataField } from './workspaceBindings';
import { sourceTarget } from './logSourceFields';
import { PACKAGE_MATCH_FIELD } from './automaticRelationships';

// Legacy cells combine several package properties in PackageTable.
const cells: Record<string, Record<string, number>> = {
  intake: { tracking_number:1, carrier:1, notes:1, recipient_name:2, recipient_email:2, building:3, room_number:3, received_by:5 },
  security_guard: { notes:1, found_building:4, found_location:4, stored_location:4, received_by:5 },
  delivery: { delivered_by:8, picked_up_by:9 },
  external_pickup: { addressee_name:9 },
};
type Column = { id:string; target:string; label:string };
export function fieldConnections(forms: RegistrySource[], columns: Column[], bindings: FieldBinding[], dictionary: DataField[]) {
  const targets = columns.map(c => ({...c, shared:false}));
  const edges: {form:string; field:string; target:string; kind:'custom'|'built-in'|'shared'}[] = [];
  for (const form of forms) for (const field of form.fields) {
    const key = field.field_key;
    const add = (target:string, kind:typeof edges[number]['kind']) => {
      if (!edges.some(e=>e.form===form.id && e.field===key && e.target===target))
        edges.push({form:form.id, field:key, target, kind});
    };
    const cell = cells[form.key]?.[key];
    for (const column of columns) {
      if (typeof cell === 'number' && column.target === 'legacy:'+cell) add(column.id,'built-in');
      if (column.target === sourceTarget(form.id,key)) add(column.id,'custom');
    }
    for (const b of bindings.filter(b=>b.form_id===form.id && b.source_field_key===key)) {
      const name = b.target_field_key;
      const matches = columns.filter(c=>c.target===name || (form.key.startsWith('custom_') && legacyTargets[c.target]?.includes(name)));
      if (matches.length) matches.forEach(c=>add(c.id,'shared'));
      else {
        const id='shared:'+name;
        if (!targets.some(t=>t.id===id)) targets.push({id,target:name,label:dictionary.find(d=>d.field_key===name)?.label || name,shared:true});
        add(id,'shared');
      }
    }
  }
  for (const d of dictionary) {
    if (!targets.some(t=>t.target===d.field_key || legacyTargets[t.target]?.includes(d.field_key)))
      targets.push({id:'shared:'+d.field_key,target:d.field_key,label:d.label,shared:true});
  }
  return {targets,edges};
}

export const legacyTargets: Record<string,string[]> = {
  'legacy:0':[PACKAGE_MATCH_FIELD], 'legacy:1':['tracking_number'],
  'legacy:2':['recipient_name'], 'legacy:3':['building','room_number'],
};
export type Endpoint = { form:string; key:string };
export type MappingPlan = { target:DataField; changes:FieldBinding[]; summary:string[] };
export function planLink(a:Endpoint,b:Endpoint,forms:RegistrySource[],targets:Column[],dictionary:DataField[],bindings:FieldBinding[]) {
  if (a.form===b.form) return [];
  const source = (point:Endpoint) => forms.find(f=>f.id===point.form);
  const isCustom = (point:Endpoint) => source(point)?.key.startsWith('custom_');
  const inputs = [a,b].filter(isCustom);
  if (!inputs.length) return [];
  const other = inputs[0]===a ? b : a;
  let names:string[]=[];
  if (inputs.length===2) names=[PACKAGE_MATCH_FIELD];
  else if(other.form==='log') {
    const target=targets.find(t=>t.id===other.key)?.target;
    if(target) names=legacyTargets[target] ?? [target];
  } else {
    const alias:Record<string,string>={intake_photos:'package_photos', received_by:'processed_by',addressee_name:'recipient_name'};
    names=[alias[other.key] ?? other.key];
  }
  const plans:MappingPlan[]=[];
  for(const target of dictionary.filter(d=>names.includes(d.field_key))) {
    const changes:FieldBinding[]=[],summary:string[]=[];
    for(const point of inputs) {
      const form=source(point)!;
      const field=form.fields.find(f=>f.field_key===point.key);
      if(!field) break;
      const type=field.field_type;
      if(target.field_key===PACKAGE_MATCH_FIELD && !['text','barcode','qr_code'].includes(type)) break;
      if(['photo','signature','file'].includes(type)!==(target.value_kind==='media')) break;
      if(target.field_key==='signature' && type!=='signature') break;
      if(target.field_key==='package_photos' && type!=='photo') break;
      const old=bindings.find(m=>m.form_id===point.form && m.target_field_key===target.field_key);
      const same=old?.source_field_key===point.key;
      const previous=form.fields.find(f=>f.field_key===old?.source_field_key)?.field_label ?? old?.source_field_key;
      summary.push(form.label+' · '+field.field_label+(same?' (already connected)':old?' (replaces '+previous+')':''));
      if(!same) changes.push({form_id:point.form,source_field_key:point.key,target_field_key:target.field_key});
    }
    if(summary.length===inputs.length) plans.push({target,changes,summary});
  }
  return plans;
}
