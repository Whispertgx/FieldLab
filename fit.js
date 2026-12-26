// Estimate a homogeneous slab from complex, face-referenced S parameters.
if(typeof importScripts==='function')importScripts('slab.js')
const Inversion=(()=>{
  const model=typeof module==='undefined'?Slab:require('./slab')
  const columns=['frequency_GHz','s11_re','s11_im','s21_re','s21_im']
  const limit=1024*1024
  function thickness(d){
    if(!Number.isFinite(d)||d<5||d>30)throw RangeError('板厚应在 5 到 30 mm 之间。')
    return d
  }
  function check(rows){
    if(rows.length<12||rows.length>1001)throw RangeError('需要 12 到 1001 个频点。')
    let prev=0
    for(const {f,r,t} of rows){
      if(!Number.isFinite(f)||f<2||f>12||f<=prev)
        throw RangeError('频率须在 2–12 GHz 内严格递增，不能重复。')
      if(![r,t].every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&Math.hypot(...v)<=2))
        throw RangeError('S 参数应为有限复数，幅度不得超过 2。请检查单位。')
      prev=f
    }
    if(rows.at(-1).f-rows[0].f<1)throw RangeError('输入频带宽度至少为 1 GHz。')
  }
  function parse(text){
    if(text.length>limit)throw RangeError('CSV 超过 1 MiB。')
    const lines=text.trim().split(/\r?\n/),header=lines.shift().split(',').map(x=>x.trim())
    if(!columns.every(k=>header.includes(k))||new Set(header).size!==header.length)
      throw Error('请使用扫频 CSV，表头需包含 '+columns.join(', ')+' 且列名不重复。')
    const idx=columns.map(k=>header.indexOf(k)),di=header.indexOf('thickness_mm')
    let d
    const rows=lines.map((line,i)=>{
      const cells=line.split(',').map(x=>x.trim())
      function read(j){
        if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(cells[j])||!Number.isFinite(+cells[j]))
          throw Error('第 '+(i+2)+' 行的 '+header[j]+' 不是有效数字。')
        return +cells[j]
      }
      if(cells.length!==header.length)throw Error('第 '+(i+2)+' 行列数与表头不符。')
      if(di>=0){
        const mm=thickness(read(di))
        if(i&&mm!==d)throw Error('同一文件中的板厚必须一致。')
        d=mm
      }
      // Discard all other columns, including any known material and exact response.
      const [f,a,b,c,e]=idx.map(read)
      return {f,r:[a,b],t:[c,e]}
    })
    check(rows)
    return {rows,d}
  }
  function noise(rows,sd){
    if(![0,.002,.01,.03].includes(sd))throw RangeError('无效噪声档位。')
    let seed=901
    const u=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296
    const add=v=>sd?v+sd*Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u()):v
    return rows.map(({f,r,t})=>({f,r:r.map(add),t:t.map(add)}))
  }
  const dist=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2
  const error=(q,m)=>dist(q.r,m.r)+dist(q.t,m.t)
  function objective(rows,p){
    let sum=0
    for(const q of rows)sum+=error(q,model.theory(p,q.f))
    return sum
  }
  // Damped Gauss-Newton in two variables, including the physical bounds.
  function refine(rows,start){
    let p=start,cost=objective(rows,p),lambda=.001
    for(let i=0;i<35;i++){
      const h=1e-5,ep={...p,eps:p.eps+h},sp={...p,sigma:p.sigma+h}
      let a=0,b=0,c=0,x=0,y=0
      for(const q of rows){
        const m=model.theory(p,q.f),me=model.theory(ep,q.f),ms=model.theory(sp,q.f)
        for(const k of ['r','t'])for(let j=0;j<2;j++){
          const u=(me[k][j]-m[k][j])/h,v=(ms[k][j]-m[k][j])/h,w=q[k][j]-m[k][j]
          a+=u*u;b+=u*v;c+=v*v;x+=u*w;y+=v*w
        }
      }
      a+=lambda*(a+1e-12);c+=lambda*(c+1e-12)
      const det=a*c-b*b
      let de=(c*x-b*y)/det,ds=(a*y-b*x)/det
      const clampE=v=>Math.min(9,Math.max(1,v)),clampS=v=>Math.min(1,Math.max(0,v))
      if(clampE(p.eps+de)!==p.eps+de){
        de=clampE(p.eps+de)-p.eps
        ds=(y-b*de)/c
      }
      if(clampS(p.sigma+ds)!==p.sigma+ds){
        ds=clampS(p.sigma+ds)-p.sigma
        de=(x-b*ds)/a
      }
      const next={d:p.d,eps:clampE(p.eps+de),sigma:clampS(p.sigma+ds)}
      const value=objective(rows,next)
      if(value<cost){
        const change=cost-value
        p=next;cost=value;lambda=Math.max(1e-9,lambda/3)
        if(change<1e-16)break
      }else if((lambda*=10)>1e8)break
    }
    return {p,cost}
  }
  function fit(rows,d,band='low'){
    check(rows);thickness(d)
    if(!['low','high','all'].includes(band))throw Error('未知频段。')
    const cutoff=Math.round(rows.length*.7)
    const train=i=>band==='all'||(band==='low'?i<cutoff:i>=rows.length-cutoff)
    const sample=rows.filter((_,i)=>train(i))
    // Locate distinct minima before refinement. Only training data enter the search.
    const starts=[]
    for(let j=0;j<=32;j++){
      const eps=1+j*.25
      for(const sigma of [0,.05,.15,.35,.65,1]){
        const p={eps,sigma,d}
        starts.push({p,cost:objective(sample,p)})
      }
    }
    starts.sort((a,b)=>a.cost-b.cost)
    const seeds=[]
    for(const {p} of starts){
      if(seeds.every(q=>Math.abs(q.eps-p.eps)>=1))seeds.push(p)
      if(seeds.length===4)break
    }
    const {p,cost}=seeds.map(s=>refine(sample,s)).sort((a,b)=>a.cost-b.cost)[0]
    let holdout=0
    const points=rows.map(({f,r,t},i)=>{
      const m=model.theory(p,f),e=error({r,t},m)
      if(!train(i))holdout+=e
      return {f,r,t,train:train(i),predR:m.r,predT:m.t,errR:Math.sqrt(dist(r,m.r)),errT:Math.sqrt(dist(t,m.t))}
    })
    const n=sample.length,k=rows.length-n
    return {...p,band,points,n,k,rmse:Math.sqrt(cost/(2*n)),validation:k?Math.sqrt(holdout/(2*k)):null,
      boundary:p.eps===1||p.eps===9||p.sigma===0||p.sigma===1}
  }
  function csv(result){
    const {eps,sigma,d,points}=result
    const lines=[['thickness_mm','fit_eps_r','fit_sigma_S_m','subset',...columns,
      'fit_s11_re','fit_s11_im','fit_s21_re','fit_s21_im','abs_error_s11','abs_error_s21'].join(',')]
    for(const q of points)lines.push([d,eps,sigma,q.train?'fit':'validation',q.f,...q.r,...q.t,
      ...q.predR,...q.predT,q.errR,q.errT].join(','))
    return lines.join('\n')+'\n'
  }
  function solve({source,d,band,sd=0}){
    const rows=source.rows||model.scan(source.config)
    return fit(noise(rows,sd),d,band)
  }
  return {limit,parse,fit,noise,csv,solve}
})()
if(typeof module!=='undefined'){
  module.exports=Inversion
  if(require.main===module){
    try{
      const fs=require('node:fs')
      const [file,d,band,flag,...extra]=process.argv.slice(2)
      if(!file||extra.length||flag&&flag!=='--csv')throw Error('node fit.js input.csv [mm | auto] [low | high | all] [--csv]')
      if(fs.statSync(file).size>Inversion.limit)throw Error('CSV 超过 1 MiB。')
      const parsed=Inversion.parse(fs.readFileSync(file,'utf8'))
      const result=Inversion.fit(parsed.rows,!d||d==='auto'?parsed.d:Number(d),band)
      const {points,...summary}=result
      if(flag)process.stdout.write(Inversion.csv(result))
      else console.log(JSON.stringify(summary,null,2))
    }catch(e){console.error(e.message);process.exitCode=1}
  }
}else if(typeof importScripts==='function'){
  self.onmessage=({data})=>self.postMessage(Inversion.solve(data))
}
