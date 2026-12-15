'use client';

import { useEffect, useRef, useState } from 'react';
import { loadDataSourceRegistry, type RegistrySource } from '@/lib/dataSourceRegistry';
import { PACKAGE_MATCH_FIELD } from '@/lib/automaticRelationships';
import { readSourceTarget } from '@/lib/logSourceFields';
import { LinkReview } from './LinkReview';
import { fieldConnections, planLink, type Endpoint, type MappingPlan } from '@/lib/connectionMap';
import { loadColumns } from './RecordColumns';
import BindingEditor from './BindingEditor';
import {loadRoutes,IntakeRoute} from './IntakeRoute';
import FormLogColumns from './FormLogColumns';

type Point = { x: number; y: number };
type Layout = { positions: Record<string, Point>; added: string[] };
const storage = 'kcc.connection-map.v1';
const hub = 'log';
const width = 188, rowHeight = 24, header = 88;
const custom = (s: RegistrySource) => s.key.startsWith('custom_');
const button = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50';
async function loadMap() {
  const [registry, columns, routes] = await Promise.all([loadDataSourceRegistry(), loadColumns(),loadRoutes()]);
  return { ...registry, ...routes, columns: columns.filter(c => c.visible) };
}
function initialLayout(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) || 'null');
    if (saved?.positions && Array.isArray(saved.added)) return saved;
  } catch { /* The map also works without browser storage. */ }
  return { positions: {}, added: [] };
}

export default function DataSourceRegistry() {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadMap>>>();
  const [layout, setLayout] = useState(initialLayout);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [workflow,setWorkflow]=useState(false);
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState('');
  const [selection, setSelection] = useState<string[]>([]);
  const [review,setReview] = useState<MappingPlan[]>();
  const [wire,setWire] = useState<{start:Point;end:Point;target?:Endpoint}>();
  const origin = useRef<{point:Endpoint;start:Point;pointer:number;drawing:boolean} | null>(null);
  const suppressClick = useRef(false);
  const [focus, setFocus] = useState('');
  const [cursor, setCursor] = useState<Point>();

  const drag = useRef<{id:string; start:Point; at:Point} | null>(null);
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    let live = true;
    loadMap().then(result => {
      if (live) { setData(result); setError(''); }
    }).catch(e => { if (live) setError(e.message || 'Could not load connections.'); });
    return () => { live = false; };
  }, [revision]);
  function remember(next: Layout) {
    setLayout(next);
    try { localStorage.setItem(storage, JSON.stringify(next)); }
    catch { setError('This browser could not save box positions.'); }
  }
  if (!data) return error ? <p role="alert">{error} <button className={button} onClick={refresh}>Retry</button></p> : <p>Loading connections…</p>;

  const forms = data.sources.filter(s => s.fields.length);
  const nodes = forms.map(s => {
    const bindings = data.bindings.filter(b => b.form_id === s.id);
    const tracking = bindings.find(b => b.target_field_key === PACKAGE_MATCH_FIELD);
    const count = data.columns.filter(c => readSourceTarget(c.target)?.formId === s.id ||
      bindings.some(b => b.target_field_key === c.target)).length;
    const route=data.routes.find(r=>r.form_id===s.id);
    return { ...s, route, tracking, count, connected: !!route || !custom(s) || bindings.length > 0 || count > 0 };
  });
  const visible = nodes.filter(n => n.connected || layout.added.includes(n.id));
  const available = nodes.filter(n => !visible.includes(n));
  const {targets,edges} = fieldConnections(visible,data.columns,data.bindings,data.dictionary);
  const cards = [...visible.map(n => ({id:n.id,label:n.label,
    status:n.route?'Forwards to intake':!custom(n) ? 'Built-in' : n.tracking ? 'Tracking linked' : n.connected ? 'Mapped' : 'Unconnected',
    info:n.fields.length+' fields',
    fields:n.fields.map(f=>({id:f.field_key,label:f.field_label,shared:false}))})),
    {id:hub,label:'Main Log',status:'Records',info:data.columns.length+' columns',fields:targets}];
  const heights: Record<string,number> = {};
  const positions: Record<string,Point> = {};
  const lanes = [20,20];
  for (const [i,card] of cards.entries()) {
    heights[card.id] = header + rowHeight * card.fields.length + 9;
    if (card.id===hub) continue;
    const lane = i%2;
    positions[card.id] = { x:lane ? 520 : 12, y:lanes[lane] };
    lanes[lane] += heights[card.id]+24;
  }
  const canvasHeight = Math.max(...lanes, heights[hub]+80);
  positions[hub] = {x:266,y:Math.min(155,(canvasHeight-heights[hub])/2)};
  for (const card of cards) {
    const saved = layout.positions[card.id];
    if(saved) positions[card.id]={x:Math.min(saved.x,528),y:Math.min(saved.y,canvasHeight-heights[card.id]-4)};
  }
  const paths = edges.map(edge=>{
    const source=cards.find(c=>c.id===edge.form)!;
    const start=source.fields.findIndex(f=>f.id===edge.field);
    const end=targets.findIndex(t=>t.id===edge.target);
    const a=positions[edge.form], b=positions[hub];
    return {...edge,sourceKey:edge.form+':'+edge.field,targetKey:hub+':'+edge.target,
      label:source.label+' · '+source.fields[start].label+' → '+targets[end].label,
      path:line({...a,y:a.y+header+rowHeight*(start+.5)}, {...b,y:b.y+header+rowHeight*(end+.5)})};
  });
  const matches = paths.filter(p=>p.sourceKey===focus || p.targetKey===focus);
  const highlighted = new Set(matches.flatMap(p=>[p.sourceKey,p.targetKey]));
  const active = selection.map(id => visible.find(n => n.id === id)).filter(n => !!n);
  function choose(id: string) {
    setFocus('');
    setAdding(false);
    setCursor(undefined);
    if (from && from !== id) {
      setSelection([from,id].filter(key => key !== hub));
    } else setSelection([id]);
    setFrom('');
  }
  function line(a: Point, b: Point) {
    const sign = b.x >= a.x ? 1 : -1;
    const x = a.x + (sign > 0 ? width : 0), y = a.y;
    const end = b.x + (sign > 0 ? 0 : width), bottom = b.y;
    const bend = Math.max(22, Math.abs(end-x)*.55)*sign;
    return `M${x} ${y} C${x+bend} ${y} ${end-bend} ${bottom} ${end} ${bottom}`;
  }
  return <section className="space-y-4">
    <div className="flex gap-1 rounded-lg bg-slate-100 p-1 w-fit">
      {['Field connections','Package workflow'].map((label,i)=><button key={label}
        aria-pressed={workflow===!!i} onClick={()=>setWorkflow(!!i)}
        className={'rounded-md px-4 py-2 text-sm font-semibold '+(workflow===!!i?'bg-white text-blue-800 shadow-sm':'text-slate-600')}>{label}</button>)}
    </div>
    {workflow ? <div className="space-y-5">
      <p className="text-sm text-slate-600">Staff can start at Package Intake or continue a report. Both release options use the same pending package.</p>
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center text-sm">
        <div className="flex flex-wrap justify-center gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><b>Security Guard Intake</b><p>Unattended mail</p></div>
          {nodes.filter(n=>n.route).map(n=><div key={n.id} className="rounded-xl border border-teal-300 bg-white p-4"><b>{n.label}</b><p>{n.route?.match_value || 'Every submission'}</p></div>)}
        </div>
        <p className="py-3 text-slate-600">↓ Select a waiting report</p>
        <div className="mx-auto max-w-sm rounded-xl bg-[#243b53] p-4 text-white"><b>Package Intake</b><p>Complete intake · Pending</p></div>
        <svg viewBox="0 0 400 36" className="mx-auto h-10 w-full max-w-xl" preserveAspectRatio="none" aria-hidden="true">
          <path d="M200 0V14H100V33m-5-6 5 6 5-6M200 14H300V33m-5-6 5 6 5-6" fill="none" stroke="#52718b" strokeWidth="1.6"/>
        </svg>
        <div className="mx-auto grid max-w-xl grid-cols-2 gap-3">
          {['Package Delivery','External Package Pickup'].map(label=><div className="rounded-xl border border-teal-200 bg-white p-4" key={label}><b>{label}</b><p className="text-teal-700">Delivered</p></div>)}
        </div>
        <p className="mt-4 text-slate-600">Main Log keeps the package history and linked reports together.</p>
      </div>
      <h3 className="font-semibold">Forward a custom form to Package Intake</h3>
      {nodes.filter(custom).map(n=><details key={n.id} className="rounded-xl border border-slate-200 p-3">
        <summary className="cursor-pointer font-semibold">{n.label} · {n.route?'Active':'Set up'}</summary>
        <IntakeRoute key={JSON.stringify(n.route)} source={n} route={n.route} error={data.routeError} refresh={refresh}/>
      </details>)}
      {!nodes.some(custom) && <a className="text-blue-700 underline" href="/workspace-studio">Publish a custom form in Workspace Studio</a>}
    </div> : <>
    {review && <LinkReview plans={review} close={()=>setReview(undefined)} refresh={refresh}/>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-600">Drag a field to another box to link it. Move boxes by ⠿.</p>
      <div className="flex gap-2">
        <button className={button} onClick={()=>remember({...layout, positions:{}})}>Auto arrange</button>
        <button className={button} onClick={refresh}>Refresh</button>
        <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          aria-expanded={adding} onClick={()=>{setAdding(!adding);setCursor(undefined);setFrom('');setSelection([]);}}>+ Add box</button>
      </div>
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {adding && <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold">Add a published form</h3>
      {available.map(n=><button key={n.id} className={button+' mr-2'} onClick={()=>{
        remember({...layout,added:[...layout.added,n.id]}); setAdding(false); setFrom(n.id);
      }}>+ {n.label}</button>)}
      {!available.length && <p className="text-sm">All published forms are already on the map.</p>}
      <p className="text-sm">Need a new form? <a className="font-medium text-blue-700 underline" href="/workspace-studio">Create and publish in Workspace Studio</a>, then refresh here.</p>
    </div>}
    {!from && active.length>0 && <a className="block text-sm font-medium text-blue-700" href="#connection-options">Edit {active.map(n=>n.label).join(' ↔ ')} below the map ↓</a>}
    {from && <div role="status" className="flex justify-between rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
      Choose Main Log or another form for {nodes.find(n=>n.id===from)?.label}.
      <button className="font-semibold" onClick={()=>{setFrom('');setCursor(undefined);}}>Cancel</button>
    </div>}
    <div className="flex items-start justify-between gap-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
      {focus ? <><div>{matches.length ? matches.map(p=><p key={p.sourceKey+p.targetKey}>{p.label}</p>) : 'No mapped field on this diagram.'}</div>
        <button className="shrink-0 text-blue-700" onClick={()=>setFocus('')}>Show all lines</button></>
        : 'Select a field to trace its connections. Shared rows are mappings outside the visible log columns.'}
    </div>
    <div className="overflow-hidden rounded-2xl border border-slate-200">
      <div className="overflow-auto bg-slate-50" style={{backgroundImage:'radial-gradient(#cbd5e1 0.8px, transparent 1px)', backgroundSize:'18px 18px'}}>
        <div data-board className="relative mx-auto" style={{width:720,height:canvasHeight}}
          onPointerMove={e=>{
            const anchor = origin.current;
            if(anchor && anchor.pointer===e.pointerId) {
              const rect=e.currentTarget.getBoundingClientRect();
              const end={x:e.clientX-rect.left,y:e.clientY-rect.top};
              if(!anchor.drawing && Math.hypot(anchor.start.x-end.x,anchor.start.y-end.y)<5) return;
              anchor.drawing=true;
              const el=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-port]');
              const target=el?.dataset.port && el.dataset.node ? {form:el.dataset.node,key:el.dataset.port}:undefined;
              setWire({start:anchor.start,end,target});
              return;
            }
            const moving = drag.current;
            if (moving) {
              const x = Math.min(720-width-4, Math.max(4,moving.at.x+e.clientX-moving.start.x));
              const y = Math.min(canvasHeight-heights[moving.id]-4, Math.max(4,moving.at.y+e.clientY-moving.start.y));
              setLayout(old=>({...old,positions:{...old.positions,[moving.id]:{x,y}}}));
            } else if (from) {
              const rect=e.currentTarget.getBoundingClientRect();
              setCursor({x:e.clientX-rect.left,y:e.clientY-rect.top});
            }
          }}
          onPointerUp={e=>{
            if(drag.current){remember(layout);drag.current=null;}
            const anchor=origin.current;
            if(!anchor || anchor.pointer!==e.pointerId) return;
            origin.current=null;
            setWire(undefined);
            if(!anchor.drawing) return;
            suppressClick.current=true;
            const el=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-port]');
            if(!el?.dataset.port || !el.dataset.node || el.dataset.node===anchor.point.form) return;
            setFrom('');setSelection([]);setFocus('');
            setReview(planLink(anchor.point,{form:el.dataset.node,key:el.dataset.port},visible,targets,data.dictionary,data.bindings));
          }}
          onPointerCancel={()=>{drag.current=null;origin.current=null;setWire(undefined);}}>
          <svg className="absolute inset-0" width="720" height={canvasHeight} aria-hidden="true">
            {paths.map(p=>{
              const lit = matches.includes(p);
              return <path key={p.sourceKey+p.targetKey} d={p.path}
                stroke={lit?'#2563eb':p.kind==='built-in'?'#8296ae':'#0d9488'} fill="none"
                strokeWidth={lit?3:1.8} opacity={focus && !lit ? 0.14 : 1}
                className="cursor-pointer hover:stroke-blue-600"
                onClick={()=>setFocus(p.sourceKey)}><title>{p.label}</title></path>;
            })}
            {from && positions[from] && cursor && <path d={`M${positions[from].x+94} ${positions[from].y+38} L${cursor.x} ${cursor.y}`} stroke="#2563eb" strokeDasharray="6 4" strokeWidth="2"/>}
            {active.length>0 && (active.length===2 || !active[0].connected) &&
              <path d={line({...positions[active[0].id],y:positions[active[0].id].y+38},
                {...positions[active[1]?.id||hub],y:positions[active[1]?.id||hub].y+38})}
                fill="none" stroke="#2563eb" strokeWidth="2" strokeDasharray="6 4"/>}
          </svg>
          {wire && <svg width="720" height={canvasHeight} className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
            <line x1={wire.start.x} y1={wire.start.y} x2={wire.end.x} y2={wire.end.y} stroke="#2563eb" strokeWidth="2.5" strokeDasharray="6 3"/>
            <circle cx={wire.end.x} cy={wire.end.y} r="5" fill="#2563eb"/>
          </svg>}
          {cards.map(card=>{
            const pos = positions[card.id], main = card.id===hub;
            const selected = selection.includes(card.id)||from===card.id;
            return <div key={card.id} style={{left:pos.x,top:pos.y,width,height:heights[card.id]}}
              className={`absolute rounded-xl border shadow-sm ${main?'bg-[#243b53] text-white border-[#243b53]':'bg-white border-slate-300'} ${selected?'ring-2 ring-blue-500 ring-offset-2':''}`}>
              <div className="flex h-[24px] cursor-grab touch-none select-none items-center justify-between px-3 pt-2 text-xs font-medium active:cursor-grabbing"
                onPointerDown={e=>{
                  if(e.button!==0)return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current={id:card.id,start:{x:e.clientX,y:e.clientY},at:pos};
                }}>
                <span className={main?'text-sky-200':card.status==='Built-in'?'text-slate-500':'text-teal-700'}>{card.status}</span>
                <span aria-hidden="true" className="tracking-widest opacity-60">⠿</span>
              </div>
              <button title={card.label} className="block h-[40px] w-full px-3 text-left text-sm font-semibold leading-tight hover:underline" onClick={()=>choose(card.id)}>
                <span className="line-clamp-2">{card.label}</span>
              </button>
              <div className="flex h-[22px] items-center justify-between px-3 text-xs">
                <span className={main?'text-slate-200':'text-slate-500'}>{card.info}</span>
                <button className={main?'font-semibold text-sky-200':'font-semibold text-blue-700'} onClick={()=>{
                  if (from === card.id) { setFrom(''); setCursor(undefined); }
                  else if(from || main) choose(card.id);
                  else {setFrom(card.id);setSelection([]);setAdding(false);setCursor(undefined);}
                }}>{from ? from===card.id?'Cancel':'Link here' : main?'View':'Connect'}</button>
              </div>
              {card.fields.map(field=>{
                const key=card.id+':'+field.id;
                const related=paths.filter(p=>p.sourceKey===key || p.targetKey===key);
                const lit=highlighted.has(key)||focus===key||(wire?.target?.form===card.id && wire.target.key===field.id);
                const sides=new Set(related.map(p=>(main?positions[p.form]:positions[hub]).x<pos.x?'left':'right'));
                return <button key={field.id} type="button" aria-pressed={focus===key}
                  data-port={field.id} data-node={card.id}
                  onPointerDown={e=>{
                    if(!e.isPrimary || e.button!==0)return;
                    suppressClick.current=false;
                    const rect=e.currentTarget.closest('[data-board]')!.getBoundingClientRect();
                    origin.current={point:{form:card.id,key:field.id},pointer:e.pointerId,drawing:false,
                      start:{x:e.clientX-rect.left,y:e.clientY-rect.top}};
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onClick={e=>{if(suppressClick.current && e.detail){suppressClick.current=false;return;}if(from) choose(card.id); else setFocus(focus===key?'':key);}}
                  title={[field.label,...related.map(p=>p.label)].join('\n')}
                  className={`relative block w-full cursor-crosshair touch-none select-none border-t px-3 text-left text-xs ${main?'border-white/10':'border-slate-100'} ${lit?'bg-blue-100 font-semibold text-blue-900':field.shared?'bg-teal-800 text-white hover:bg-teal-700':main?'text-slate-100 hover:bg-white/10':'text-slate-700 hover:bg-blue-50'}`}
                  style={{height:rowHeight}}>
                  <span className="block truncate text-[12px]">{field.shared?'Shared · ':''}{field.label}</span>
                  {[...sides].map(side=><span key={side} style={{[side]:-5}}
                    className={`absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ring-1 ring-white ${lit?'bg-blue-600':related.some(p=>p.kind!=='built-in')?'bg-teal-600':'bg-slate-400'}`}/>)}
                </button>;
              })}
            </div>;
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-4 border-t border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <span>● Built-in package flow</span><span className="text-teal-700">● Custom or shared mapping</span>
        <span className="text-blue-700">┄ Connection preview</span>
        <span className="ml-auto">Positions saved on this browser</span>
      </div>
    </div>
    {selection[0]===hub && <div className="rounded-xl border border-slate-200 p-4">
      <h3 className="mb-3 font-semibold">Visible Main Log columns</h3>
      <div className="flex flex-wrap gap-2">{data.columns.map(c=><span className="rounded bg-slate-100 px-2 py-1 text-sm" key={c.id}>{c.label}</span>)}</div>
      <p className="mt-3 text-sm">Use Main Log → Columns to rename or reorder these columns.</p>
    </div>}
    {active.length>0 && <div id="connection-options" className="space-y-4 rounded-xl border border-slate-200 p-4">
      <div className="flex justify-between gap-3"><h3 className="font-semibold">{active.map(n=>n.label).join(' ↔ ')}{active.length===1?' → Main Log':''}</h3>
        <button className="text-sm underline" onClick={()=>setSelection([])}>Close</button></div>
      {active.length===1 && !active[0].connected && <button className="text-sm text-slate-600 underline" onClick={()=>{
        remember({...layout, added:layout.added.filter(id=>id!==active[0].id)});
        setSelection([]);
      }}>Remove unconnected box from this browser</button>}
      {active.some(n=>n.key==='intake') && active.some(custom) && <button className={button} onClick={()=>setWorkflow(true)}>Set up a handoff to Package Intake</button>}
      {active.length===2 && <p className="text-sm">Forms share records through the same internal tracking number. Each mapping saves separately and applies to all forms using that number.</p>}
      {active.map(n=><div key={n.id} className="space-y-4">
        {active.length===2 && <h4 className="font-medium">{n.label}</h4>}
        {!custom(n) && <p className="text-sm">This built-in form already uses package records. Its connection is fixed.</p>}
        {custom(n) && !n.connected && <p className="text-sm">Choose a tracking field or publish a column below to save the connection.</p>}
        {(custom(n)||active.length===1) && <BindingEditor formId={n.id} showTracking={custom(n)} trackingOnly={active.length===2} onSaved={refresh}/>}
        {custom(n) && active.length===1 && <FormLogColumns source={n} onSaved={refresh}/>}
        <details><summary className="cursor-pointer text-sm font-medium">View {n.fields.length} published fields</summary>
          {n.fields.map(f=><div className="mt-2 flex justify-between border-t border-slate-100 pt-2 text-sm" key={f.field_key}><span>{f.field_label}</span><span>{f.section} · {f.field_type}</span></div>)}
        </details>
      </div>)}
    </div>}
    </>}
  </section>;
}
