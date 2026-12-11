'use client';
import type {Block} from '@/lib/pageLayout';
import type {NavigationItem} from '@/lib/workspaceNavigation';
import WorkflowForm from '@/components/forms/WorkflowForm';
import CustomRecords from '@/components/records/CustomRecords';
export default function PageLayout({blocks,page}:{blocks:Block[];page:NavigationItem}){return <div className="grid grid-cols-12 gap-4">{blocks.map(b=><section key={b.id} className="min-w-0 rounded-lg bg-white p-3" style={{gridColumn:`span ${b.span} / span ${b.span}`}}>{b.kind==='divider'?<hr/>:b.kind==='text'?<p className="whitespace-pre-wrap">{b.title}</p>:<><h2 className="font-semibold mb-2">{b.title}</h2>{b.kind==='form'?(page.sources?.[0]?<WorkflowForm formKey={page.sources[0]}/>:<p>No connected form</p>):<CustomRecords sourceKeys={page.sources??[]} mapped={page.kind==='dashboard'}/>}</>}</section>)}</div>}
