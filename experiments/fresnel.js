// Normal incidence on a lossless, nonmagnetic half-space.
const Fresnel=(()=>{
  const Grid=typeof module==='undefined'?Field:require('../solver')
  const S=.68
  function record(ppw,eps){
    const w=20*ppw+1, mid=10*ppw, d=ppw/2
    const f=new Grid(w,5,S)
    for(let y=1;y<=3;y++){
      const i=y*w+mid
      f.eps[i]=(1+eps)/2 // half of the electric control cell on each side
      f.eps.fill(eps,i+1,(y+1)*w)
    }
    const left=[],right=[]
    for(let n=0;n<Math.ceil(10*ppw/S);n++){
      // Transverse periodic ghosts before the H update. Uniform excitation
      // keeps Hx zero. No longitudinal boundary return can reach either probe.
      f.ez.copyWithin(0,3*w,4*w)
      f.ez.copyWithin(4*w,w,2*w)
      f.step()
      const u=Math.PI*(n*S/ppw-2)
      const pulse=(1-2*u*u)*Math.exp(-u*u)
      for(let y=1;y<=3;y++) f.ez[y*w+mid-3*ppw]+=pulse
      left.push(f.ez[2*w+mid-d])
      right.push(f.ez[2*w+mid+d])
    }
    return {left,right}
  }
  function measure(ppw,eps=4){
    if(![16,32,64,128].includes(ppw)||!Number.isFinite(eps)||eps<1||eps>9)
      throw RangeError('Expected 16/32/64/128 cells per wavelength and 1 ≤ εr ≤ 9')
    const ref=record(ppw,1),sample=record(ppw,eps)
    const omega=2*Math.PI*S/ppw, index=Math.sqrt(eps)
    const k=n=>2*Math.asin(n*Math.sin(omega/2)/S)
    function project(trace){
      let re=0,im=0
      for(let j=0;j<trace.length;j++){
        re+=trace[j]*Math.cos(j*omega)
        im-=trace[j]*Math.sin(j*omega)
      }
      return {re,im}
    }
    const a=project(ref.left)
    function ratio(trace,phase){
      const b=project(trace),den=a.re*a.re+a.im*a.im
      const x=(b.re*a.re+b.im*a.im)/den,y=(b.im*a.re-b.re*a.im)/den
      return {re:x*Math.cos(phase)-y*Math.sin(phase),im:x*Math.sin(phase)+y*Math.cos(phase)}
    }
    const reflected=sample.left.map((v,i)=>v-ref.left[i])
    const r=ratio(reflected,k(1)*ppw)
    const t=ratio(sample.right,(k(1)+k(index))*ppw/2)
    const R=r.re**2+r.im**2,T=index*(t.re**2+t.im**2)
    const theory=(1-index)/(1+index)
    return {ppw,eps,r:r.re,t:t.re,ri:r.im,ti:t.im,R,T,error:Math.hypot(r.re-theory,r.im),
      incident:ref.left,reflected,transmitted:sample.right}
  }
  function scan(eps=4){
    let previous
    return [16,32,64,128].map(n=>{
      const row=measure(n,eps)
      row.order=previous&&row.error?Math.log2(previous/row.error):null
      previous=row.error
      return row
    })
  }
  function csv(rows){
    const lines=['eps_r,ppw,step,time_periods,incident_left,reflected_left,total_right']
    for(const row of rows) row.incident.forEach((v,i)=>lines.push(
      [row.eps,row.ppw,i,i*S/row.ppw,v,row.reflected[i],row.transmitted[i]].join(',')))
    return lines.join('\n')+'\n'
  }
  return {measure,scan,csv}
})()
if(typeof module!=='undefined'){
  module.exports=Fresnel
  if(require.main===module){
    const rows=Fresnel.scan(Number(process.argv.slice(2).find(v=>v!=='--csv')??4))
    if(process.argv.includes('--csv')) process.stdout.write(Fresnel.csv(rows))
    else console.table(rows.map(({incident,reflected,transmitted,...metrics})=>metrics))
  }
}
