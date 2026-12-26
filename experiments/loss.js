// Homogeneous plane wave. Units inside the solver are SI.
const Loss=(()=>{
  const Grid=typeof module==='undefined'?Field:require('../solver')
  const {eps0,c,impedance}=Grid
  function theory(ghz,eps,sigma){
    if(![ghz,eps,sigma].every(Number.isFinite)||ghz<3||ghz>10||
       eps<1||eps>9||sigma<0||sigma>5)throw RangeError('Unsupported frequency or material')
    const omega=2*Math.PI*ghz*1e9
    const q=sigma/(omega*eps0*eps)
    // Stable even at zero loss.
    const alpha=sigma*impedance/Math.sqrt(2*eps*(Math.hypot(1,q)+1))
    return {alpha,depth:alpha?1000/alpha:Infinity}
  }
  function measure(ghz=6,eps=4,sigma=1,resolution=136){
    const ref=theory(ghz,eps,sigma)
    if(![68,136,272].includes(resolution))throw RangeError('Invalid resolution')
    const period=resolution/68*100,steps=10*period
    const dx=c/(ghz*1e9*resolution),w=Math.ceil((steps+resolution)/2)+8
    const f=new Grid(w,5,.68,0,dx)
    f.eps.fill(eps)
    f.setConductivity(1,1,w-1,4,sigma)
    const profile=Array.from({length:resolution+1},(_,j)=>({
      mm:1000*j*dx,re:0,im:0,flux:0,energy:0,heat:0
    }))
    const count=4*period,a={}
    for(let k=0;k<steps;k++){
      // Hard line excitation with a three-period raised-cosine ramp.
      // Periodic y ghosts keep Hx zero. The end is beyond causal return.
      const phase=2*Math.PI*k/period
      const drive=Math.sin(phase)*Math.sin(Math.PI/2*Math.min(1,k/(3*period)))**2
      for(let y=1;y<=3;y++) f.ez[y*w+1]=drive
      f.ez.copyWithin(0,3*w,4*w)
      f.ez.copyWithin(4*w,w,2*w)
      f.step()
      if(k<steps-count)continue
      const co=2*Math.cos(phase)/count,si=-2*Math.sin(phase)/count
      for(let j=0;j<profile.length;j++){
        const i=2*w+2+j,r=profile[j]
        f.sample(i,f.prev[i],a)
        r.re+=co*f.prev[i]
        r.im+=si*f.prev[i]
        r.flux+=a.sx/count
        r.energy+=a.energy/count
        r.heat+=a.heat/count
      }
    }
    const first=Math.hypot(profile[0].re,profile[0].im)
    let xy=0,xx=0,absorbed=0,points=0
    profile.forEach((r,j)=>{
      r.amplitude=Math.hypot(r.re,r.im)/first
      r.exact=Math.exp(-ref.alpha*r.mm/1000)
      if(r.amplitude>=.15){
        xy+=r.mm*Math.log(r.amplitude)
        xx+=r.mm*r.mm
        points++
      }
      if(j)absorbed+=dx*(profile[j-1].heat+r.heat)/2
      r.absorbed=absorbed
      delete r.re
      delete r.im
    })
    const alpha=-1000*xy/xx
    const residual=(profile[0].flux-profile.at(-1).flux-absorbed)/profile[0].flux
    return {ghz,eps,sigma,dx,ref,alpha,depth:sigma&&alpha>0?1000/alpha:Infinity,
      residual,points,profile}
  }
  function csv(result){
    const {ghz,eps,sigma,profile}=result
    const lines=['GHz,eps_r,sigma_S_m,x_mm,relative_E,exact_E,Sx_W_m2,u_J_m3,joule_W_m3,absorbed_W_m2']
    for(const a of profile)lines.push([ghz,eps,sigma,a.mm,a.amplitude,a.exact,a.flux,a.energy,a.heat,a.absorbed].join(','))
    return lines.join('\n')+'\n'
  }
  return {measure,theory,csv}
})()
if(typeof module!=='undefined'){
  module.exports=Loss
  if(require.main===module){
    const result=Loss.measure(...process.argv.slice(2).filter(a=>a!=='--csv').map(Number))
    const {profile,...metrics}=result
    if(process.argv.includes('--csv'))process.stdout.write(Loss.csv(result))
    else console.log(metrics)
  }
}
