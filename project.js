'use strict'
// Versioned experiment files. SI conversions stay in the solver, geometry is in mm.
const LabFile=(()=>{
  const engine=typeof module==='undefined'?Engine:require('./engine')
  const limit=1024*1024,maxSteps=20000
  const integer=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b
  const keys=['scene','dx','wavelength','sigma','pml','src','probe']
  function encode(config,steps,samples,view,arrows){
    const record={format:'fieldlab/1',steps,samples,view,arrows}
    for(const k of keys)record[k]=config[k]
    // Runs are absolute, not differences from a preset that may change later.
    record.pec=[]
    for(let i=0;i<config.mask.length;){
      if(!config.mask[i]){i++;continue}
      const first=i
      while(config.mask[i])i++
      record.pec.push([first,i-first])
    }
    const text=JSON.stringify(record)
    decode(text)
    return text
  }
  function decode(text){
    if(typeof text!=='string'||text.length>limit)throw Error('实验文件上限为 1 MiB。')
    let r
    try{r=JSON.parse(text.trim())}catch{throw Error('无法读取 JSON，请检查文件是否完整。')}
    if(r?.format!=='fieldlab/1')throw Error('请选择 FieldLab 1.0 导出的实验 JSON。')
    if(!integer(r.steps,0,maxSteps)||!integer(r.samples,0,Math.min(240,r.steps)))
      throw Error('步数或探针记录长度超出范围。')
    if(!integer(r.scene,0,4)||!engine.spacings.includes(r.dx)||!integer(r.wavelength,18,60)||
       ![0,.1,.5,1,2].includes(r.sigma)||typeof r.pml!=='boolean'||typeof r.arrows!=='boolean'||
       !integer(r.view,0,r.scene===4?2:1))throw Error('场景、材料或显示参数无效。')
    const mask=new Uint8Array(64000)
    let end=0
    if(!Array.isArray(r.pec))throw Error('缺少导体几何。')
    for(const run of r.pec){
      if(!Array.isArray(run)||run.length!==2||!integer(run[0],end,63999)||!integer(run[1],1,64000-run[0]))
        throw Error('导体区间越界或重叠。')
      end=run[0]+run[1]
      for(let i=run[0];i<end;i++){
        if(i<960||i>=63040||i%320<3||i%320>=317)throw Error('导体超出画布编辑区。')
        mask[i]=1
      }
    }
    const ids=[r.src,r.probe].map(point=>{
      if(!Array.isArray(point)||point.length!==2||!integer(point[0],3,316)||!integer(point[1],3,196))
        throw Error('波源或探针坐标无效。')
      const [x,y]=point, index=(y-y%2)*320+x-x%2
      if(mask[y*320+x]||mask[index])throw Error('波源或探针与导体重叠。')
      return index
    })
    if(ids[0]===ids[1])throw Error('波源与探针距离过近。')
    const config={mask}
    for(const k of keys)config[k]=r[k]
    return {config,steps:r.steps,samples:r.samples,view:r.view,arrows:r.arrows}
  }
  function csv({n,dt,trace},config){
    const lines=['step,time_ns,Ez_relative,probe_x_mm,probe_y_mm,dx_mm,wavelength_mm']
    trace.forEach((v,i)=>{
      const step=n-trace.length+i+1
      lines.push([step,step*dt,v,...config.probe,config.dx,config.wavelength].join(','))
    })
    return lines.join('\n')+'\n'
  }
  function replay({config,steps,samples,view,arrows}){
    const sim=new engine.Simulation(config)
    sim.advance(steps-samples)
    sim.setProbe(config.probe)
    sim.advance(samples)
    return sim.frame(view,arrows)
  }
  return {limit,maxSteps,encode,decode,csv,replay}
})()
if(typeof module!=='undefined'){
  module.exports=LabFile
  if(require.main===module){
    try{
      const fs=require('node:fs'),[file,flag,...extra]=process.argv.slice(2)
      if(!file||flag&&flag!=='--csv'||extra.length)throw Error('node project.js experiment.json [--csv]')
      if(fs.statSync(file).size>LabFile.limit)throw Error('实验文件上限为 1 MiB。')
      const project=LabFile.decode(fs.readFileSync(file,'utf8'))
      const frame=LabFile.replay(project)
      if(flag)process.stdout.write(LabFile.csv(frame,project.config))
      else console.log(JSON.stringify({step:frame.n,time_ns:frame.n*frame.dt,probe_mm:project.config.probe,
        Ez_relative:frame.value,samples:frame.trace.length},null,2))
    }catch(e){console.error(e.message);process.exitCode=1}
  }
}
