const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {execFileSync}=require('node:child_process')
const path=require('node:path')
const {tmpdir}=require('node:os')
const {Simulation,preset,spacings}=require('../engine')
const lab=require('../project')
const config=(scene=1)=>({...preset(scene),dx:1,pml:true,wavelength:32,sigma:.5})
const sample=lab.encode(config(),616,240,0,false)

test('Double slit reference reproduces the documented time and electric field',()=>{
  const frame=lab.replay(lab.decode(sample))
  assert.equal(frame.n,616)
  assert.ok(Math.abs(frame.n*frame.dt-1.397233282)<1e-9)
  assert.ok(Math.abs(frame.value+.007960128572)<1e-10)
  assert.equal(frame.trace.length,240)
  assert.equal(frame.trace.at(-1),frame.value)
})
test('All scenes and meshes preserve custom conductor edits in physical coordinates',()=>{
  for(const scene of [0,1,2,3,4])for(const dx of spacings){
    const c={...config(scene),dx,pml:dx!==2,src:[25,27],probe:[187,106]}
    c.mask.fill(0,80*320,81*320)
    c.mask.fill(1,90*320+6,90*320+111)
    const saved=lab.encode(c,0,0,scene===4?2:1,true)
    const opened=lab.decode(saved)
    assert.deepEqual(opened.config,c)
    assert.equal(opened.view,scene===4?2:1)
    assert.ok(opened.arrows)
  }
})
test('Replay matches uninterrupted lossy fields even after a probe move',()=>{
  const c={...config(4),probe:[150,110],pml:false,wavelength:24,sigma:.1}
  c.mask.fill(1,90*320+125,90*320+138)
  const original=new Simulation({...c,probe:[65,80]})
  original.advance(273)
  original.setProbe(c.probe)
  original.advance(27)
  const saved=lab.encode(c,300,27,2,true)
  const restored=lab.replay(lab.decode(saved))
  assert.deepEqual(restored,original.frame(2,true))
  const lines=lab.csv(restored,c).trim().split('\n')
  assert.equal(lines.length,28)
  assert.equal(lines[1].split(',')[0],'274')
  assert.deepEqual(lines.at(-1).split(',').map(Number),[300,300*restored.dt,restored.value,150,110,1,24])
})
test('An empty trace stays empty after resetting the probe or the field',()=>{
  for(const step of [0,16]){
    const file=lab.decode(lab.encode(config(0),step,0,0,false))
    const f=lab.replay(file)
    assert.equal(f.trace.length,0)
    assert.equal(f.n,step)
    assert.equal(lab.csv(f,file.config).trim().split('\n').length,1)
  }
})
test('Reject malformed and incompatible projects before simulation',()=>{
  const record=JSON.parse(sample)
  for(const text of ['','{}','null','{','x'.repeat(lab.limit+1)])assert.throws(()=>lab.decode(text))
  for(const patch of [
    {format:'fieldlab/2'},{steps:20001},{steps:1.2},{steps:-1},{samples:241},{steps:2,samples:3},
    {scene:5},{scene:'1'},{sigma:.7},{pml:1},{arrows:0},{wavelength:61},{dx:.125},{view:2},
    {src:[-1,0]},{probe:[1,199]},{src:[244,101]},{probe:[145,10]},
    {pec:null},{pec:[[100,2]]},{pec:[[63999,2]]},{pec:[[16020,4],[16021,2]]},{pec:[[15000,-1]]}
  ])assert.throws(()=>lab.decode(JSON.stringify({...record,...patch})),JSON.stringify(patch))
})
test('CLI consumes a saved file and writes probe samples without UI dependencies',t=>{
  const dir=fs.mkdtempSync(path.join(tmpdir(),'fieldlab-case-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const file=path.join(dir,'test.json'),cli=require.resolve('../project')
  const c=config(3)
  const text=lab.encode(c,25,10,0,false)
  fs.writeFileSync(file,text)
  const run=(...args)=>execFileSync(process.execPath,[cli,file,...args],{encoding:'utf8'})
  assert.equal(JSON.parse(run()).samples,10)
  assert.equal(run('--csv'),lab.csv(lab.replay(lab.decode(text)),c))
})
test('Offline pages resolve their local scripts, navigation and theme',()=>{
  for(const name of ['index','fit','slab','analysis','loss','modes']){
    const html=fs.readFileSync(path.join(__dirname,'..',name+'.html'),'utf8')
    for(const [,url] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
      if(url.startsWith('https:')||url.startsWith('#'))continue
      assert.ok(fs.existsSync(path.join(__dirname,'..',url.split(/[?#]/)[0])),name+' → '+url)
    }
    assert.match(html,/FieldLab <small>v1\.0<\/small>/)
    assert.equal((html.match(/aria-current="page"/g)||[]).length,1)
  }
})
