const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const {Simulation,preset,spacings,benchmark}=require('../engine')

test('mesh changes keep physical lengths, source period and material thickness',()=>{
  const layout=preset(4)
  for(const dx of spacings){
    const a=new Simulation({dx,...layout})
    assert.equal(a.w*dx,320)
    assert.equal(a.h*dx,200)
    assert.equal(a.pad*dx,16)
    assert.equal(a.field.dx,dx/1000)
    assert.ok(Math.abs(a.period*a.dt-32/299.792458)<1e-12)
    const row=a.index(0,a.h/2)
    assert.equal(a.field.eps.slice(row,row+a.w).filter(v=>v===4).length*dx,52)
    assert.equal(a.field.sigma[a.probe],.5)
    assert.equal(a.field.sigma[a.source],0)
  }
  assert.throws(()=>new Simulation({dx:0}),RangeError)
})

test('probe movement clears history only and custom geometry persists',()=>{
  const layout=preset(3)
  layout.mask[100*320+120]=1
  for(const dx of spacings){
    const a=new Simulation({dx,pml:false,...layout})
    assert.equal(a.field.pec[a.locate([120,100])],1)
    a.advance(10)
    a.setProbe([73,100])
    assert.equal(a.field.n,10)
    assert.equal(a.trace.length,0)
    a.advance(1)
    assert.equal(a.trace.length,1)
  }
})

test('worker messages match synchronous pixels, readings, flow and traces',()=>{
  const scope=vm.createContext({self:{postMessage:r=>{scope.reply=r}}})
  scope.importScripts=file=>vm.runInContext(fs.readFileSync(require.resolve('../'+file),'utf8'),scope)
  scope.importScripts('engine.js')
  for(const dx of spacings){
    const config={dx,...preset(4),probe:[72,100]}
    const sim=new Simulation(config)
    for(let view=0;view<3;view++){
      const data={steps:12,view,arrows:true}
      if(view===0)data.config=config
      scope.self.onmessage({data})
      sim.advance(data.steps)
      const direct=sim.frame(view,true)
      assert.deepEqual(structuredClone(scope.reply),direct)
      assert.equal(direct.n,12*(view+1))
      assert.ok(direct.trace.some(v=>v!==0))
    }
  }
  scope.self.onmessage({data:{task:'fresnel',eps:4}})
  assert.equal(scope.reply.length,4)
  assert.ok(scope.reply.at(-1).error<.00041)
})

test('benchmark uses padded cell counts and estimates equal physical time',()=>{
  for(const pml of [true,false]){
    const r=benchmark(2,pml,12)
    assert.equal(r.w,pml?176:160)
    assert.equal(r.times.length,5)
    assert.ok(r.ms>0)
    assert.equal(r.ms,[...r.times].sort((a,b)=>a-b)[2])
    assert.equal(r.mcells,r.w*r.h/r.ms/1000)
    assert.ok(Math.abs(r.msPerNs/r.ms-299.792458/1.36)<1e-9)
  }
})
