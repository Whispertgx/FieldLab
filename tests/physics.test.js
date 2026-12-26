const test=require('node:test'),assert=require('node:assert/strict'),Field=require('../solver')
test('reject unstable CFL',()=>assert.throws(()=>new Field(50,50,0.71),RangeError))
test('zero input stays zero',()=>{
  const f=new Field(20,20)
  for(let n=0;n<100;n++) f.step()
  assert.ok(f.ez.every(v=>v===0))
})
test('PEC wall blocks transmission',()=>{
  const f=new Field(81,81)
  for(let i=40;i<f.pec.length;i+=81) f.pec[i]=1
  for(let n=0;n<150;n++) f.step(3260,Math.sin(n/5))
  assert.ok(f.ez.every((v,i)=>i%81<40||v===0))
})
for(const eps of [1,4]) test('pulse velocity, eps='+eps,()=>{
  const f=new Field(301,251), center=125*301+125
  if(eps===4) for(let y=3;y<248;y++) f.eps.fill(4,y*301+3,y*301+298)
  const traces=[[],[]]
  for(let n=0;n<Math.round(150*Math.sqrt(eps))+40;n++){
    f.step(center,Math.exp(-(((n-25)/8)**2)))
    for(const [j,d] of [25,85].entries()) traces[j].push(f.ez[center+d])
    assert.ok(Math.abs(f.ez[center+25]-f.ez[center+301*25])<1e-10)
  }
  const [a,b]=traces.map(t=>t.indexOf(Math.max(...t)))
  const speed=60/(b-a)/f.S
  console.log({eps,a,b,speed})
  assert.ok(Math.abs(speed*Math.sqrt(eps)-1)<0.03)
})
test('PML reduces the late residual in the fixed pulse benchmark',()=>{
  const {mur,pml}=require('../experiments/reflection')()
  assert.ok(mur.ratio>.01&&mur.ratio<.02)
  assert.ok(pml.ratio<1e-5)
})
test('split fields reset and PEC stays dark under continuous excitation',()=>{
  const f=new Field(81,81,.68,12)
  const wall=40*81+45
  f.pec[wall]=1
  for(let n=0;n<3000;n++) f.step(40*81+40,Math.sin(n/5))
  assert.equal(f.ez[wall],0)
  assert.ok(f.ez.every(v=>Math.abs(v)<2))
  f.reset()
  f.step()
  assert.ok(f.ez.every(v=>v===0))
})
test('PML leaves an interior region',()=>assert.throws(()=>new Field(32,32,.68,16),RangeError))
