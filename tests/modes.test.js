const test=require('node:test')
const assert=require('node:assert/strict')
const {guide,cavity}=require('../experiments/modes')
for(const n of [1,2]){
  test('guide mode '+n+': cutoff, decay, propagation and transverse symmetry',()=>{
    const low=guide(n,.8),high=guide(n,1.25)
    const fc=299.792458*n/48
    assert.ok(Math.abs(low.cutoff.measured/fc-1)<.002)
    assert.ok(Math.abs(low.gain/Math.exp(-.6*Math.PI*n)-1)<.04)
    assert.ok(Math.abs(high.gain-1)<.005)
    for(const a of [low,high]){
      assert.ok(Math.abs(a.snapshot[12/n][28]-1)<1e-9)
      for(let y=0;y<=24;y++) for(let x=0;x<=144;x++)
        assert.ok(Math.abs(a.snapshot[y][x]-(-1)**(n+1)*a.snapshot[24-y][x])<1e-9)
    }
  })
  for(const m of [1,2])test('cavity '+m+','+n+': frequency, PEC walls and standing wave',()=>{
    const a=cavity(m,n)
    const expected=299.792458/2*Math.hypot(m/48,n/32)
    assert.ok(Math.abs(a.measured/expected-1)<.001)
    assert.equal(a.trace.length,1800)
    assert.ok(a.trace.every(v=>Number.isFinite(v)&&Math.abs(v)<1.01))
    const peak=a.snapshot[16/n][24/m]
    assert.ok(peak>.95)
    for(let y=0;y<=32;y++) for(let x=0;x<=48;x++){
      const shape=Math.sin(m*Math.PI*x/48)*Math.sin(n*Math.PI*y/32)
      assert.ok(Math.abs(a.snapshot[y][x]/peak-shape)<1e-9)
    }
  })
}
test('unsupported excitation rejected',()=>{
  assert.throws(()=>guide(0),RangeError)
  assert.throws(()=>guide(1,1),RangeError)
  assert.throws(()=>cavity(3,1),RangeError)
})
