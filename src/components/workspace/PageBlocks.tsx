'use client';
import WorkflowForm from '@/components/forms/WorkflowForm';
import CustomRecords from '@/components/records/CustomRecords';
import type {DirectoryEntry} from '@/types/mailroom';
import type {Block} from '@/lib/workspaceLayout';
export default function PageBlocks({blocks,sources,directory,onSaved,recordRevision}:{blocks:Block[];sources:string[];directory?:DirectoryEntry[];onSaved?:()=>void|Promise<void>;recordRevision?:number}){return <div className="grid grid-cols-1 md:grid-cols-12 gap-4">{blocks.map(b=><section key={b.id} className="min-w-0 rounded-lg border bg-white p-4" style={{gridColumn:`span ${b.span} / span ${b.span}`}}>{b.title&&<h2 className="font-bold mb-2">{b.title}</h2>}{b.kind==='text'?<p className="whitespace-pre-wrap">{b.body}</p>:b.kind==='divider'?<hr/>:b.kind==='link'?<a className="underline" href={['/admin','/workspace-builder'].includes(b.body)?b.body:'/admin'}>{b.title||'Open page'}</a>:!sources.includes(b.source)?<p>Source unavailable</p>:b.kind==='form'?<WorkflowForm formKey={b.source} directory={directory} onSaved={onSaved}/>:<CustomRecords key={`${b.id}:${recordRevision??0}`} sourceKeys={[b.source]} mapped/>}</section>)}</div>}
