type Package = {id:string; received_at?:string|null; delivered_at?:string|null};
type Submission = {row:{submission_id:string;submitted_at:string}};

export function mainLogRows<P extends Package,F extends Submission>(
  packages:P[], forms:F[], dateField:string, oldest:boolean
) {
  const rows = [
    ...packages.map(pkg=>({pkg, time:Date.parse((dateField==='delivered_at'?pkg.delivered_at:pkg.received_at) || '')})),
    ...forms.map(form=>({form,time:Date.parse(form.row.submitted_at)})),
  ];
  return rows.sort((a,b)=>{
    if(!Number.isFinite(a.time)) return Number.isFinite(b.time)?1:0;
    if(!Number.isFinite(b.time)) return -1;
    return oldest?a.time-b.time:b.time-a.time;
  });
}

export function reportRows<P extends Package,F extends Submission>(
  rows:({pkg:P}|{form:F})[],links:Record<string,string>
) {
  const packages=rows.flatMap(r=>'pkg' in r?[r.pkg]:[]);
  const ids=new Set(packages.map(p=>p.id));
  const forms=rows.flatMap(r=>'form' in r && !ids.has(links[r.form.row.submission_id])?[r.form]:[]);
  return {packages,forms};
}
