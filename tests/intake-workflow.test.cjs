// Run with node --test tests/intake-workflow.test.cjs. No network or credentials required.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');

function workflow(){
  const calls=[];
  const mocks={
    '@/lib/supabase':{supabase:{rpc:async (name,args)=>{
      calls.push({name,args});
      return {data:name.includes('universal')?{success:true,record_id:'report',package_id:'pkg'}:'pkg'};
    },from:()=>({select:()=>({eq:()=>({single:async()=>({data:{internal_tracking_number:'P1'}})})})})}},
    '@/lib/directory':{saveIntakeRecipient:async()=>{}},
    './delivery':{},'./securityGuard':{},'./custom':{},'./externalPickup':{},
    './tracking':{findTrackingMatches:async()=>[],isBlockingMatch:()=>false},
  };
  function load(id){
    if(Object.hasOwn(mocks,id))return mocks[id];
    const file=path.resolve(__dirname,'../src/components/forms/workflows',id+'.ts');
    const output=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{
      module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
    }}).outputText;
    const exports={};
    new Function('require','exports',output)(load,exports);
    return exports;
  }
  return {calls,execute:load('./execute').executeWorkflow};
}
const submission={p_configuration_version:1,p_submission_id:'intake-1',p_system_values:{tracking_number:'A'},p_custom_values:{}};
for(const engine of ['legacy','universal']){
  test(engine+' routes forwarded reports once and leaves ordinary intake unchanged',async()=>{
    const {calls,execute}=workflow();
    const saved=await execute('intake',submission,{intakeRequestId:'waiting'},engine);
    assert.equal(saved.recordId,'pkg');
    assert.equal(calls.length,1);
    assert.equal(calls[0].name,engine==='legacy'?'complete_intake_request':'complete_universal_intake_request');
    assert.equal(calls[0].args.p_request,'waiting');
    assert.equal(calls[0].args.p_payload.p_submission_id,'intake-1');
    await execute('intake',submission,{},engine);
    assert.equal(calls[1].name,engine==='legacy'?'submit_package_intake_flex':'submit_universal_form');
    await assert.rejects(execute('intake',submission,{intakeRequestId:'waiting',existingPackageId:'other'},engine));
    assert.equal(calls.length,2);
  });
}
test('filter, missing value, checkbox and private display fields',async()=>{
  const {previewIntake}=await import('../src/lib/intakeRule.ts');
  const rule={filter_key:'kind',match_value:'Package',label_key:null};
  assert.deepEqual(previewIntake(rule,{kind:' package ',name:'private'}),{matches:true,label:''});
  assert.equal(previewIntake(rule,{kind:'wallet'}).matches,false);
  assert.equal(previewIntake(rule,{}).matches,false);
  assert.equal(previewIntake({...rule,match_value:'true'},{kind:true}).matches,true);
  assert.deepEqual(previewIntake({filter_key:null,label_key:'item'},{item:'Box'}),{matches:true,label:'Box'});
});
test('saved handoff takes precedence over automatic tracking',async()=>{
  const {resolvePackageRelationships}=await import('../src/lib/automaticRelationships.ts');
  const result=resolvePackageRelationships([{id:'p1',internal_tracking_number:'A'},{id:'p2',internal_tracking_number:'B'}],
    [{submission_id:'s',form_id:'f',field_values:{tracking:'B'}}],
    [{form_id:'f',source_field_key:'tracking',target_field_key:'internal_tracking_number'}],{s:'p1'});
  assert.equal(result.links.s,'p1');
});
