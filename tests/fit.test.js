const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const slab=require('../slab'),fit=require('../fit')
const config={eps:4,sigma:.2,d:20,dx:.25}
const rows=slab.scan(config),csv=slab.csv(config,rows)
const near=(v,target,tol)=>assert.ok(Math.abs(v-target)<tol,`${v} vs ${target}`)

test('Recover an off-grid material from complex coefficients alone',()=>{
  const p={eps:3.617,d:22.2,sigma:.132}
  const input=Array.from({length:51},(_,i)=>{
    const f=2+i*.2
    return {f,...slab.theory(p,f)}
  })
  for(const band of ['low','high','all']){
    const r=fit.fit(input,p.d,band)
    near(r.eps,p.eps,1e-7)
    near(r.sigma,p.sigma,1e-7)
    assert.ok(r.rmse<1e-8)
    if(band==='all')assert.equal(r.validation,null)
    else assert.ok(r.validation<1e-8)
  }
})
test('FDTD spectrum predicts the held-out high band without material metadata',()=>{
  const poisoned=csv.trim().split('\n').map((line,i)=>{
    if(!i)return line
    const c=line.split(',')
    for(const j of [0,2,3,9,10,11,12,13,14,15,16,17,18])c[j]='ignore'
    return c.join(',')
  }).join('\r\n')
  const input=fit.parse('\ufeff'+poisoned)
  assert.deepEqual(input,fit.parse(csv))
  assert.deepEqual(Object.keys(input.rows[0]),['f','r','t'])
  const r=fit.fit(input.rows,input.d)
  assert.equal(r.n,141);assert.equal(r.k,60)
  near(r.eps,4,.002);near(r.sigma,.2,.0001)
  near(r.rmse,.0002293,1e-6);near(r.validation,.001217,1e-6)
  assert.equal(r.points[141].train,false)
})
test('Changing only validation data cannot change the fitted material',()=>{
  for(const band of ['low','high']){
    const a=fit.fit(rows,20,band)
    const perturbed=rows.map((q,i)=>a.points[i].train?q:{...q,t:[0,0]})
    const b=fit.fit(perturbed,20,band)
    for(const k of ['rmse','eps','sigma'])assert.equal(a[k],b[k])
    assert.ok(b.validation>a.validation*20)
  }
})
test('A thickness error changes both the estimate and validation residual',()=>{
  const r=fit.fit(rows,19)
  near(r.eps,4.4257,.001)
  assert.ok(r.validation>.018)
})
test('Reproducible component noise does not mutate the input spectrum',()=>{
  const a=fit.noise(rows,.01)
  assert.deepEqual(a,fit.noise(rows,.01))
  assert.notDeepEqual(a[0].r,rows[0].r)
  const r=fit.fit(a,20)
  near(r.eps,4,.02);near(r.sigma,.2,.005)
  assert.ok(r.validation>.01&&r.validation<.02)
  assert.equal(slab.csv(config,rows),csv)
})
test('Optima on the search box stay physical',()=>{
  for(const p of [{eps:1,sigma:0,d:10},{eps:9,sigma:1,d:30}]){
    const r=fit.fit(slab.scan(p),p.d)
    near(r.eps,p.eps,.001);near(r.sigma,p.sigma,.001)
    assert.ok(r.boundary)
  }
})
test('Round-trip CSV includes the observations and both frequency groups',()=>{
  const out=fit.csv(fit.fit(rows,20))
  assert.deepEqual(fit.parse(out),fit.parse(csv))
  const lines=out.trim().split('\n')
  assert.equal(lines.length,202)
  assert.equal(lines.filter(l=>l.includes(',validation,')).length,60)
  for(const l of lines.slice(1)){
    const c=l.split(',')
    assert.equal(c.length,15)
    near(+c[13],Math.hypot(c[5]-c[9],c[6]-c[10]),1e-12)
  }
})
test('Accept five reordered columns and require a supplied thickness',()=>{
  const text=['s21_im,s11_im,frequency_GHz,s21_re,s11_re',...rows.map(q=>[q.t[1],q.r[1],q.f,q.t[0],q.r[0]].join(','))].join('\n')
  const data=fit.parse(text)
  assert.equal(data.d,undefined)
  assert.throws(()=>fit.fit(data.rows,data.d),/板厚/)
  assert.deepEqual(data.rows,fit.parse(csv).rows)
})
test('Reject malformed spectra, multiple thicknesses and incorrect units',()=>{
  const lines=csv.split('\n')
  const invalid=(j,v)=>{
    const row=lines[2].split(',')
    row[j]=v
    return [lines[0],lines[1],row.join(','),...lines.slice(3)].join('\n')
  }
  for(const bad of ['','x'.repeat(fit.limit+1),lines.slice(0,6).join('\n'),invalid(1,19),invalid(4,2),
    invalid(5,'NaN'),invalid(6,' '),invalid(7,100),invalid(8,'1e309'),csv.replace('s21_re','s11_re')])
    assert.throws(()=>fit.parse(bad))
  assert.throws(()=>fit.fit(rows,20,'middle'))
  assert.throws(()=>fit.fit(rows,31))
  assert.throws(()=>fit.fit(rows.slice(0,15),20))
})
test('Worker loads the forward model and returns the same solution',()=>{
  let received
  const context=vm.createContext({self:{postMessage:x=>{received=x}},importScripts:()=>run('slab')})
  function run(name){vm.runInContext(fs.readFileSync(require.resolve('../'+name),'utf8'),context)}
  run('fit')
  const data={source:{config},d:20,band:'low',sd:0}
  context.self.onmessage({data})
  assert.equal(JSON.stringify(received),JSON.stringify(fit.solve(data)))
})
test('Each page links inversion and the sweep can pass the current settings',()=>{
  for(const name of ['fit','slab','index','analysis','modes','loss']){
    const html=fs.readFileSync(require.resolve('../'+name+'.html'),'utf8')
    assert.match(html,/<nav[\s\S]*?href="fit.html"[\s\S]*?<\/nav>/)
    if(name==='slab')assert.match(html,/fit\.html\?['"]\+new URLSearchParams\(config\)/)
    if(name==='fit')new vm.Script(html.split('<script>')[1].split('</script>')[0])
  }
})
