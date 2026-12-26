const test=require('node:test')
const assert=require('node:assert/strict')
const {measure,scan,csv}=require('../experiments/fresnel')
const rows=scan()
test('matched media give zero reflection and unit transmission',()=>{
  const a=measure(64,1)
  assert.equal(a.R,0)
  assert.ok(Math.hypot(a.t-1,a.ti)<1e-9)
})
for(const [eps,r,t] of [[2.25,-.2,.8],[4,-1/3,2/3],[9,-.5,.5]]){
  test('normal incidence at 128 cells per wavelength, eps='+eps,()=>{
    const a=eps===4?rows.at(-1):measure(128,eps)
    assert.ok(Math.hypot(a.r-r,a.ri)<.001)
    assert.ok(Math.hypot(a.t-t,a.ti)<.001)
    assert.ok(Math.abs(a.R+a.T-1)<.002)
  })
}
test('reflection converges at approximately second order for eps=4',()=>{
  for(const a of rows.slice(1)) assert.ok(a.order>1.9&&a.order<2.2)
  assert.ok(rows.at(-1).error<.00041)
})
test('CSV preserves every probe sample and time coordinate',()=>{
  const lines=csv(rows).trim().split('\n')
  assert.equal(lines.length,1+rows.reduce((s,a)=>s+a.incident.length,0))
  assert.ok(lines.slice(1).every(s=>s.split(',').length===7&&s.split(',').map(Number).every(Number.isFinite)))
  assert.equal(Number(lines[2].split(',')[3]),.68/16)
})
test('reject unsupported grids and materials',()=>{
  for(const args of [[15,4],[32,NaN],[64,10]])assert.throws(()=>measure(...args),RangeError)
})
