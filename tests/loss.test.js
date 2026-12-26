const test=require('node:test')
const assert=require('node:assert/strict')
const Field=require('../solver')
const {measure,theory,csv}=require('../experiments/loss')

test('conductivity cannot be negative, non-finite, or inside the PML',()=>{
  const f=new Field(50,50,.68,8)
  for(const s of [-1,NaN,Infinity]) assert.throws(()=>f.setConductivity(10,10,40,40,s),RangeError)
  assert.throws(()=>f.setConductivity(7,8,41,40,2),RangeError)
  assert.throws(()=>measure(6,4,-1),RangeError)
  assert.throws(()=>measure(6,4,1,137),RangeError)
})

for(const depth of [0,8]) test('centered conductive update, depth '+depth,()=>{
  const f=new Field(51,51,.68,depth)
  f.eps.fill(4)
  f.setConductivity(12,12,39,39,1)
  const i=25*f.w+25
  f.ez.fill(1)
  if(depth)f.exPart.fill(1)
  const q=.68*.001/(2*299792458*8.8541878128e-12)
  for(let n=1;n<=10;n++){
    f.step()
    assert.ok(Math.abs(f.ez[i]-((4-q)/(4+q))**n)<1e-12)
  }
  f.reset()
  assert.equal(f.sigma[i],1)
  assert.ok(f.ez.every(v=>v===0))
})

test('collocation, signs, electric and magnetic energy, Joule heating',()=>{
  const f=new Field(11,11),i=60
  f.setConductivity(4,4,7,7,.5)
  f.ez[i]=3
  f.hx[i]=6;f.hx[i-11]=2
  f.hy[i]=-3;f.hy[i-1]=-1
  const a=f.sample(i,1)
  assert.equal(a.heat,2)
  assert.ok(Math.abs(a.energy/Field.eps0-12)<1e-12)
  assert.ok(Math.abs(a.sx*Field.impedance-4)<1e-12)
  assert.ok(Math.abs(a.sy*Field.impedance-8)<1e-12)
})

test('vacuum wave carries power without heat or attenuation',()=>{
  const {profile,ref,residual}=measure(6,1,0)
  assert.equal(ref.depth,Infinity)
  assert.ok(Math.abs(residual)<1e-8)
  for(const a of profile){
    assert.equal(a.heat,0)
    assert.ok(Math.abs(a.amplitude-1)<1e-8)
    assert.ok(Math.abs(2*Field.impedance*a.flux-1)<.001)
    assert.ok(Math.abs(a.flux/(Field.c*a.energy)-1)<1e-6)
  }
})

for(const params of [[3,1,5],[6,4,1],[10,9,.1],[10,9,5]]){
  test('skin depth and power balance for '+params,()=>{
    const [ghz,eps,sigma]=params
    const omega=2*Math.PI*ghz*1e9,mu=4e-7*Math.PI
    const k2=omega**2*mu*eps*8.8541878128e-12
    const alpha=Math.sqrt((Math.hypot(k2,omega*mu*sigma)-k2)/2)
    const a=measure(...params)
    assert.ok(Math.abs(theory(...params).alpha/alpha-1)<1e-7)
    assert.ok(Math.abs(a.depth*alpha/1000-1)<.005)
    assert.ok(Math.abs(a.residual)<.0002)
    assert.ok(a.points>=10)
    assert.ok(a.profile.every(r=>r.flux>0&&r.heat>0&&r.energy>0))
  })
}

test('refining the grid reduces depth error and preserves the physical interval',()=>{
  const rows=[68,136,272].map(n=>measure(6,4,1,n))
  const errors=rows.map(a=>Math.abs(a.depth-a.ref.depth))
  assert.ok(errors[0]>3.8*errors[1]&&errors[1]>3.8*errors[2])
  for(const a of rows){
    const lines=csv(a).trim().split('\n')
    assert.equal(lines.length,a.profile.length+1)
    assert.equal(a.profile.at(-1).mm,rows[0].profile.at(-1).mm)
    assert.ok(lines.slice(1).every(r=>r.split(',').length===10&&r.split(',').map(Number).every(Number.isFinite)))
  }
})

test('all 72 browser settings: depth error, lossless limit and flux closure',()=>{
  for(const ghz of [3,6,10])for(const eps of [1,2.25,4,9]){
    for(const sigma of [0,.1,.5,1,2,5]){
      const a=measure(ghz,eps,sigma)
      const tag=JSON.stringify({ghz,eps,sigma})
      if(sigma)assert.ok(Math.abs(a.depth/a.ref.depth-1)<.0043,tag)
      else{
        assert.equal(a.depth,Infinity)
        assert.ok(Math.abs(a.alpha)<1e-5,tag)
      }
      assert.ok(Math.abs(a.residual)<.00012,tag)
    }
  }
})
