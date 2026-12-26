const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const slab=require('../slab')
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const near=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)
const rows=slab.scan()

test('Vacuum leaves only the propagation delay between reference planes',()=>{
  for(const q of slab.scan({eps:1,d:17})){
    const phase=-2*Math.PI*q.f*1e9*.017/299792458
    near(q.R,0); near(q.T,1)
    near(q.t[0],Math.cos(phase)); near(q.t[1],Math.sin(phase))
  }
})
test('Lossless power balance and quarter / half wave limits',()=>{
  const p=slab.defaults,quarter=299792458/(4*.02*2)/1e9
  near(slab.theory(p,quarter).R,.36)
  near(slab.theory(p,2*quarter).T,1)
  for(const q of rows)near(q.R+q.T,1)
  const peaks=rows.filter((q,i)=>q.T>rows[i-1]?.T&&q.T>rows[i+1]?.T)
  assert.deepEqual(peaks.map(q=>q.f),[3.75,7.5,11.25])
  for(const q of peaks)assert.ok(q.T>.999)
})
test('Complex reflection and transmission converge at second order',()=>{
  const errors=slab.meshes.map(dx=>Math.max(...slab.scan({dx}).map(q=>
    Math.max(distance(q.r,q.exact.r),distance(q.t,q.exact.t)))))
  for(let i=1;i<3;i++)near(errors[i-1]/errors[i],4,.05)
})
test('Lossy slab remains passive and agrees with both complex coefficients',()=>{
  for(const sigma of slab.conductivities.slice(1)){
    for(const q of slab.scan({sigma})){
      assert.ok(q.A>0&&q.A<1)
      assert.ok(distance(q.r,q.exact.r)<.006)
      assert.ok(distance(q.t,q.exact.t)<.006)
      near(q.A,q.exact.A,.002)
    }
  }
})
test('Long optical path and coarse grids expose measurable dispersion',()=>{
  for(const eps of slab.materials){
    const coarse=slab.scan({eps,d:30,dx:.5})
    const fine=slab.scan({eps,d:30,dx:.125})
    const error=r=>Math.max(...r.map(q=>Math.abs(q.T-q.exact.T)))
    if(eps>1)assert.ok(error(fine)<error(coarse)/14)
    assert.ok(error(fine)<.006)
    for(const q of fine)near(q.A,0,1e-6)
  }
})
test('CSV retains full complex results, sampling grid and analytical references',()=>{
  const lines=slab.csv({},rows).trim().split('\n')
  assert.equal(lines.length,202)
  assert.equal(new Set(lines[0].split(',')).size,19)
  for(let i=0;i<201;i++){
    const cols=lines[i+1].split(',').map(Number)
    assert.equal(cols.length,19)
    assert.ok(cols.every(Number.isFinite))
    assert.deepEqual(cols.slice(0,5),[4,20,0,.25,2+i/20])
    near(cols[9],cols[5]**2+cols[6]**2)
    near(cols[17],rows[i].exact.T)
  }
})
test('Browser worker and Node use the same spectrum',()=>{
  const self={postMessage:v=>{assert.equal(JSON.stringify(v),JSON.stringify(rows))}}
  vm.runInNewContext(fs.readFileSync(require.resolve('../slab'),'utf8'),{self,importScripts(){}})
  self.onmessage({data:{}})
})
test('Reject invalid mesh, material and nonintegral thickness before allocation',()=>{
  for(const p of [{eps:0},{d:NaN},{d:12.1},{d:31},{dx:0},{sigma:-1},{eps:'4'}])
    assert.throws(()=>slab.scan(p),RangeError)
})
test('All experiment pages link the sweep and ship valid inline scripts',()=>{
  for(const name of ['index','slab','modes','loss','analysis']){
    const html=fs.readFileSync(require.resolve('../'+name+'.html'),'utf8')
    const nav=html.match(/<nav[\s\S]*?<\/nav>/)[0]
    assert.match(nav,/href="slab.html"/)
    assert.equal(nav.match(/aria-current="page"/g).length,1)
    for(const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(script)
  }
})
