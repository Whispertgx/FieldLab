// The browser worker, offline UI and Node benchmark use the same stepping code.
if(typeof importScripts==='function')importScripts('solver.js')
const Engine=(()=>{
  const Grid=typeof module==='undefined'?Field:require('./solver')
  const spacings=[2,1,.5],S=.68
  // Store the layout in millimetres so that changes of mesh are reversible.
  function preset(scene){
    const mask=new Uint8Array(320*200)
    for(let y=3;y<197;y++){
      const d=Math.abs(y-100)
      if(scene===0?d>12:scene===1&&Math.abs(d-28)>7)mask.fill(1,y*320+145,y*320+149)
    }
    return {mask,scene,src:[70,100],probe:[scene===4?158:245,100]}
  }
  class Simulation{
    constructor({dx=1,pml=true,wavelength=32,sigma=.5,...layout}={}){
      if(!spacings.includes(dx)||!Number.isFinite(wavelength)||wavelength<=0)throw RangeError('Invalid mesh or wavelength')
      const {scene,mask,src,probe}={...preset(0),...layout}
      this.dx=dx
      this.w=320/dx;this.h=200/dx
      const pad=this.pad=pml?16/dx:0
      const f=this.field=new Grid(this.w+2*pad,this.h+2*pad,S,pad,dx/1000)
      this.period=wavelength/(S*dx)
      this.dt=S*dx/299.792458 // ns
      this.before=new Float64Array(f.ez.length)
      const edge=Math.ceil(3/dx)
      for(let y=0;y<this.h;y++){
        const start=this.index(0,y)
        const row=Math.floor(y*dx)*320
        for(let x=0;x<this.w;x++)f.pec[start+x]=mask[row+Math.floor(x*dx)]
        if((scene===2||scene===4)&&y>=edge&&y<this.h-edge)
          f.eps.fill(4,start+Math.ceil(145/dx),start+Math.ceil(197/dx))
      }
      if(scene===4)f.setConductivity(pad+Math.ceil(145/dx),pad+edge,pad+Math.ceil(197/dx),pad+this.h-edge,sigma)
      this.source=this.locate(src)
      f.pec[this.source]=0
      this.setProbe(probe)
    }
    index(x,y){return (y+this.pad)*this.field.w+x+this.pad}
    locate([x,y]){return this.index(Math.floor(x/this.dx),Math.floor(y/this.dx))}
    setProbe(point){
      this.probe=this.locate(point)
      this.trace=[]
    }
    advance(steps){
      const f=this.field
      for(let i=0;i<steps;i++){
        if(i===steps-1)this.before.set(f.ez)
        const t=f.n/this.period
        f.step(this.source,Math.sin(2*Math.PI*t)*Math.min(1,t/2))
        this.trace.push(f.ez[this.probe])
        if(this.trace.length>240)this.trace.shift()
      }
    }
    frame(view=0,arrows=false){
      const {field:f,before,w,h,probe}=this
      const pixels=new Uint8ClampedArray(w*h*4),flow=[],sample={}
      for(let y=0;y<h;y++){
        for(let i=this.index(0,y),x=0;x<w;x++,i++){
          const j=(y*w+x)*4
          pixels[j+3]=255
          if(f.pec[i]){
            pixels[j]=194;pixels[j+1]=206;pixels[j+2]=221
          }else if(view){
            f.sample(i,before[i],sample)
            const value=view===1?sample.energy/Grid.eps0:sample.heat
            const m=Math.min(1,Math.sqrt(value)*(view===1?28:90))**.66
            pixels[j]=8+m*(view===1?96:247)
            pixels[j+1]=19+m*(view===1?205:154)
            pixels[j+2]=35+m*(view===1?171:66)
          }else{
            const v=f.ez[i],m=Math.min(1,Math.abs(v)*28)**.66
            pixels[j]=8+(v>0?76:247)*m+(f.eps[i]>1?38:0)
            pixels[j+1]=19+(v>0?211:127)*m
            pixels[j+2]=35+(v>0?220:64)*m+(f.eps[i]>1?48:0)
          }
        }
      }
      if(arrows)for(let y=10;y<200;y+=20)for(let x=10;x<320;x+=20){
        const i=this.locate([x,y])
        f.sample(i,before[i],sample)
        flow.push([x,y,sample.sx,sample.sy])
      }
      return {w,h,pixels,flow,n:f.n,dt:this.dt,value:f.ez[probe],
        trace:this.trace.slice(),reading:f.sample(probe,before[probe])}
    }
  }
  function benchmark(dx,pml,steps=60){
    const sim=new Simulation({dx,pml,...preset(0)})
    sim.advance(24)
    const times=[]
    for(let i=0;i<5;i++){
      const start=performance.now()
      sim.advance(steps)
      times.push((performance.now()-start)/steps)
    }
    const ms=[...times].sort((a,b)=>a-b)[2]
    const {w,h}=sim.field
    return {dx,boundary:pml?'PML':'Mur',w,h,steps,ms,mcells:w*h/ms/1000,msPerNs:ms/sim.dt,times}
  }
  return {Simulation,preset,spacings,benchmark}
})()
if(typeof module!=='undefined'){
  module.exports=Engine
  if(require.main===module){
    const rows=Engine.spacings.flatMap(dx=>[false,true].map(pml=>Engine.benchmark(dx,pml)))
    if(process.argv.includes('--json'))console.log(JSON.stringify(rows,null,2))
    else console.table(rows.map(({times,...row})=>row))
  }
}
if(typeof importScripts==='function'){
  let sim
  self.onmessage=({data})=>{
    if(data.task==='benchmark'){
      self.postMessage(Engine.benchmark(data.dx,data.pml))
    }else if(data.task==='fresnel'){
      importScripts('experiments/fresnel.js')
      self.postMessage(Fresnel.scan(data.eps))
    }else{
      if(data.config)sim=new Engine.Simulation(data.config)
      if(data.probe)sim.setProbe(data.probe)
      sim.advance(data.steps)
      const frame=sim.frame(data.view,data.arrows)
      self.postMessage(frame,[frame.pixels.buffer])
    }
  }
}
