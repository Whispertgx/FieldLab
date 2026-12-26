// Distances in mm, times in ns, frequencies in GHz. One cell = 1 mm.
const Modes=(()=>{
  const Grid=typeof module==='undefined'?Field:require('../solver')
  const c=299.792458,S=.68,dt=S/c,pi=Math.PI
  const sinMode=(i,m,width)=>Math.sin(pi*m*i/width)
  function frequency(samples){
    const crossings=[]
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i]
      if(a<=0&&b>0) crossings.push(i-1-a/(b-a))
    }
    if(crossings.length<3) throw Error('Insufficient rising zero crossings')
    return (crossings.length-1)/((crossings.at(-1)-crossings[0])*dt)
  }

  // At cutoff the longitudinal wave number is zero. Periodic x ghosts
  // maintain a uniform longitudinal field without a finite cavity length.
  function eigen(m,n){
    const guide=m===0
    const a=guide?4:48,b=guide?24:32
    const f=new Grid(a+3,b+3,S),{w,ez,pec}=f
    const at=(x,y)=>(y+1)*w+x+1
    for(let y=0;y<=b;y++) for(let x=0;x<=a;x++){
      const i=at(x,y)
      if(!y||y===b||(!guide&&(!x||x===a))) pec[i]=1
      else ez[i]=(guide?1:sinMode(x,m,a))*sinMode(y,n,b)
    }
    const probe=at(guide?2:Math.round(a/(2*m)),Math.round(b/(2*n)))
    const trace=[]
    let snapshot
    for(let step=0;step<1800;step++){
      if(guide) for(let y=1;y<b;y++){
        ez[at(-1,y)]=ez[at(a,y)]
        ez[at(a+1,y)]=ez[at(0,y)]
      }
      f.step()
      trace.push(ez[probe])
      if(step>300&&!snapshot&&ez[probe]>.95){
        snapshot=Array.from({length:b+1},(_,j)=>ez.slice(at(0,j),at(a,j)+1))
      }
    }
    const measured=frequency(trace),theory=c/2*Math.hypot(m/a,n/b)
    return {m,n,theory,measured,error:100*(measured/theory-1),trace,snapshot}
  }

  function cavity(m=1,n=1){
    if(![1,2].includes(m)||![1,2].includes(n)) throw RangeError('Choose m,n = 1 or 2')
    return eigen(m,n)
  }

  // Launch a pure transverse mode. Demodulate the last part of the
  // run with a Hann window to reject switch-on transients.
  function guide(n=1,ratio=1.25){
    if(![1,2].includes(n)||![.8,1.25].includes(ratio)) throw RangeError('Unsupported guide case')
    const cutoff=eigen(0,n),drive=ratio*cutoff.theory
    const p=12,b=24,L=144,source=16
    const f=new Grid(L+2*p+1,b+2*p+3,S,p)
    const at=(x,y)=>(y+p+1)*f.w+x+p
    for(const y of [0,b]) f.pec.fill(1,at(-p,y),at(L+p,y)+1)
    const profile=Array.from({length:b+1},(_,y)=>sinMode(y,n,b))
    const re=new Float64Array((L+1)*(b+1)),im=re.slice()
    const omega=2*pi*drive*dt
    for(let step=0;step<1600;step++){
      f.step()
      const amplitude=Math.sin(omega*step)*Math.sin(pi/2*Math.min(1,step/400))**2
      for(let y=1;y<b;y++){
        const i=at(source,y),v=amplitude*profile[y]
        f.exPart[i]+=v/2
        f.eyPart[i]+=v/2
        f.ez[i]+=v
      }
      if(step<1000) continue
      const window=Math.sin(pi*(step-1000)/599)**2
      const u=window*Math.cos(step*omega),v=-window*Math.sin(step*omega)
      for(let y=1;y<b;y++) for(let x=0;x<=L;x++){
        const j=y*(L+1)+x,e=f.ez[at(x,y)]
        re[j]+=e*u
        im[j]+=e*v
      }
    }
    const y=Math.round(b/(2*n))
    const probe=x=>y*(L+1)+source+x
    const amplitude=i=>Math.hypot(re[i],im[i])
    const i=probe(12),j=probe(36)
    const gain=amplitude(j)/amplitude(i)
    const expected=ratio<1?Math.exp(-pi*n*Math.sqrt(1-ratio**2)):1
    const phase=Math.atan2(im[i],re[i])
    const snapshot=Array.from({length:b+1},(_,y)=>Array.from({length:L+1},(_,x)=>{
      const k=y*(L+1)+x
      return (re[k]*Math.cos(phase)+im[k]*Math.sin(phase))/amplitude(i)
    }))
    return {n,drive,cutoff,gain,expected,snapshot}
  }
  return {guide,cavity}
})()
if(typeof module!=='undefined'){
  module.exports=Modes
  if(require.main===module){
    const guides=[],cavities=[]
    for(const n of [1,2]){
      for(const ratio of [.8,1.25]){
        const {drive,cutoff,gain,expected}=Modes.guide(n,ratio)
        guides.push({n,drive,fc:cutoff.theory,measured:cutoff.measured,gain,expected})
      }
      for(const m of [1,2]){
        const {theory,measured,error}=Modes.cavity(m,n)
        cavities.push({m,n,theory,measured,errorPercent:error})
      }
    }
    console.table(guides)
    console.table(cavities)
  }
}
