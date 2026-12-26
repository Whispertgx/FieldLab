// Normal incidence on a finite slab surrounded by vacuum. Public units: mm, GHz, S/m.
const Slab=(()=>{
  const c=299792458, eps0=8.8541878128e-12
  const materials=[1,2.25,4,6.25,9], conductivities=[0,.05,.2,.5,1], meshes=[.5,.25,.125]
  const defaults={eps:4,d:20,sigma:0,dx:.25}
  function check({eps,d,sigma,dx}){
    if(!materials.includes(eps)||!conductivities.includes(sigma)||!meshes.includes(dx)||
       !Number.isInteger(d)||d<5||d>30) throw RangeError('Invalid slab parameters')
  }
  const mul=([a,b],[x,y])=>[a*x-b*y,a*y+b*x]
  const div=([a,b],[x,y])=>[(a*x+b*y)/(x*x+y*y),(b*x-a*y)/(x*x+y*y)]
  const phase=t=>[Math.cos(t),Math.sin(t)]
  function power(r,t){
    const R=r[0]**2+r[1]**2,T=t[0]**2+t[1]**2
    return {r,t,R,T,A:1-R-T}
  }
  // e^(+i wt), passive index n = a - i b. Sum internal round trips.
  function theory({eps,d,sigma},f){
    const w=2*Math.PI*f*1e9, loss=sigma/(w*eps0)
    const a=Math.sqrt((Math.hypot(eps,loss)+eps)/2),b=loss/(2*a)
    const rho=div([1-a,b],[1+a,-b]), k=w*d*.001/c
    const p=phase(-k*a).map(v=>v*Math.exp(-k*b))
    const complement=([x,y])=>[1-x,-y]
    const r2=mul(rho,rho),p2=mul(p,p),den=complement(mul(r2,p2))
    return power(div(mul(rho,complement(p2)),den),div(mul(p,complement(r2)),den))
  }

  // One-dimensional Yee update. At S=1, vacuum waves move exactly one
  // cell per step, so delayed copies implement matched vacuum terminations.
  function record({eps,d,sigma,dx}){
    const dt=dx*.001/c, gap=5/dx, front=2*gap, back=front+d/dx, end=back+2*gap
    const E=new Float64Array(end+1), H=new Float64Array(end)
    const decay=new Float64Array(end).fill(1),gain=new Float64Array(end).fill(1)
    for(let j=front;j<=back;j++){
      const fill=j===front||j===back ? .5 : 1
      const er=1+fill*(eps-1),q=fill*sigma*dt/(2*eps0)
      decay[j]=(er-q)/(er+q)
      gain[j]=1/(er+q)
    }
    const count=Math.ceil(8e-9/dt)
    const left=new Float64Array(count),right=new Float64Array(count)
    function pulse(n){
      const u=Math.PI*(7e9*n*dt-2.5)
      return (1-2*u*u)*Math.exp(-u*u)
    }
    for(let n=1;n<=count;n++){
      // Subtract the incoming part of the delayed left neighbor before
      // adding the new incident sample. Reflections leave through this port.
      const input=E[1]+pulse(n)-pulse(n-2),output=E[end-1]
      for(let j=0;j<end;j++)H[j]+=E[j+1]-E[j]
      for(let j=1;j<end;j++)E[j]=decay[j]*E[j]+gain[j]*(H[j]-H[j-1])
      E[0]=input
      E[end]=output
      left[n-1]=E[front-gap]
      right[n-1]=E[back+gap]
    }
    return {left,right,gap,dt}
  }
  function scan(config={}){
    const p={...defaults,...config}
    check(p)
    const {left,right,gap,dt}=record(p)
    const ref=record({...p,eps:1,sigma:0}).left
    return Array.from({length:201},(_,i)=>{
      const f=2+i/20, w=2*Math.PI*f*1e9*dt
      const [cos,sin]=phase(-w)
      let x=1,y=0,ar=0,ai=0,rr=0,ri=0,tr=0,ti=0
      for(let n=0;n<left.length;n++){
        const v=left[n]-ref[n]
        ar+=ref[n]*x; ai+=ref[n]*y
        rr+=v*x; ri+=v*y
        tr+=right[n]*x; ti+=right[n]*y
        const next=x*cos-y*sin
        y=x*sin+y*cos
        x=next
      }
      // Both paths contain two 5 mm vacuum gaps. Move reference planes
      // to the physical faces. Transmission includes the phase in the slab.
      const scale=div(phase(2*gap*w),[ar,ai])
      return {f,...power(mul([rr,ri],scale),mul([tr,ti],scale)),exact:theory(p,f)}
    })
  }
  function csv(config,rows){
    const {eps,d,sigma,dx}={...defaults,...config}
    const keys='s11_re,s11_im,s21_re,s21_im,R,T,A'.split(',')
    const lines=[['eps_r','thickness_mm','sigma_S_m','dx_mm','frequency_GHz',...keys,...keys.map(k=>k+'_theory')].join(',')]
    const values=o=>[...o.r,...o.t,o.R,o.T,o.A]
    for(const row of rows)lines.push([eps,d,sigma,dx,row.f,...values(row),...values(row.exact)].join(','))
    return lines.join('\n')+'\n'
  }
  return {scan,csv,theory,defaults,materials,conductivities,meshes,check}
})()
if(typeof module!=='undefined'){
  module.exports=Slab
  if(require.main===module){
    const args=process.argv.slice(2).filter(x=>x!=='--csv').map(Number)
    const [eps=4,d=20,sigma=0,dx=.25]=args,config={eps,d,sigma,dx}
    const rows=Slab.scan(config)
    if(process.argv.includes('--csv'))process.stdout.write(Slab.csv(config,rows))
    else console.table(rows.filter((_,i)=>i%20===0).map(({f,R,T,A,exact})=>
      ({GHz:f,R,T,A,error_T:Math.abs(T-exact.T)})))
  }
}else if(typeof importScripts==='function'){
  self.onmessage=e=>self.postMessage(Slab.scan(e.data))
}
