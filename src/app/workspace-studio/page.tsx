import WorkspaceStudio from './WorkspaceStudio';

export default async function Page({searchParams}: {searchParams: Promise<{tab?:string|string[]}>}) {
  const {tab}=await searchParams;
  return <WorkspaceStudio initial={tab==='pages'||tab==='layout'?tab:'forms'}/>;
}
