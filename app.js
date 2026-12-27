'use strict'
const $=s=>document.querySelector(s)
const canvas=$('#field'),ctx=canvas.getContext('2d'),g=$('#trace').getContext('2d')
const layer=document.createElement('canvas'),l=layer.getContext('2d')
const mm=()=>Number($('#mesh').value)
const options=()=>({...layout,dx:mm(),pml:!$('#boundary').selectedIndex,
  wavelength:Number($('#lambda').value),sigma:Number($('#sigma').value)})
const guides=['波穿过窄缝后向两侧扩散。','移动探针，比较不同位置的振幅。','板内 εᵣ = 4，波长约为真空中的一半。','点击画布移动波源，或绘制反射面。','板厚 52 mm，εᵣ = 4。焦耳热功率密度随电导率和局部电场的平方变化。']
let layout=Engine.preset(0),running=true,tool=0,last=null,displayed=0

function background(){
  if(location.protocol==='file:'||!window.Worker)return null
  try{return new Worker('engine.js')}catch{return null}
}
let worker=background(),local=null,busy=false,generation=0,dirty=true
let latestFrame=null,replayPlan=null
let rebuild=true,moveProbe=false,pending=420,previous=0

// Allow one frame in flight. Geometry edits invalidate old pixels, even
// when their message arrives after the control has changed.
function restart(){
  generation++
  rebuild=true
  moveProbe=false
  pending=0
  dirty=true
  frameReady(false)
  describe()
}
function describe(){
  const dx=mm(),{scene}=layout
  const n=Number($('#lambda').value)/dx/([2,4].includes(scene)?2:1)
  $('#conductance').hidden=scene!==4
  $('#layer-mode').options[2].disabled=scene!==4
  if(scene!==4&&$('#layer-mode').selectedIndex===2)$('#layer-mode').selectedIndex=0
  $('#boundary').options[0].textContent='PML · 外加 '+16/dx+' 层'
  $('#wave').textContent=$('#lambda').value+' mm'
  $('#engine').textContent=worker?'Web Worker':'主线程'
  $('#grid-info').textContent=(320/dx)+' × '+(200/dx)+' 格　·　Δx '+dx+' mm　·　Δt '+(.68*dx/299.792458*1000).toFixed(3)+' ps'
  $('#guide').textContent=guides[scene]
  showPositions()
  $('#resolution').textContent='每波长约 '+Number(n.toFixed(1))+' 格'+(n<10?'，建议加密网格':'')
  $('#resolution').classList.toggle('warning',n<10)
  const mode=$('#layer-mode').selectedIndex
  const legend=$('#legend')
  legend.className='scale layer-'+mode
  legend.innerHTML=mode?'低 <i></i> 高　相对量':'− <i></i> +　相对场强'
  canvas.setAttribute('aria-label',$('#layer-mode').value)
}
function sendFrame(steps){
  const version=generation
  const job={steps,view:$('#layer-mode').selectedIndex,arrows:$('#vectors').checked}
  if(rebuild)job.config=options()
  else if(moveProbe)job.probe=layout.probe
  rebuild=moveProbe=dirty=false
  const deliver=frame=>{
    busy=false
    if(version!==generation)return
    latestFrame=frame
    draw(frame,job.view)
    if(replayPlan)continueReplay(frame)
    else frameReady(true)
  }
  if(worker){
    busy=true
    worker.onmessage=e=>deliver(e.data)
    worker.onerror=e=>{
      e.preventDefault()
      worker.terminate()
      worker=null
      busy=false
      restart()
      if(replayPlan)beginReplay(replayPlan)
      else pending=steps
      $('#engine').textContent='主线程 · 后台计算不可用'
    }
    worker.postMessage(job)
  }else{
    if(job.config)local=new Engine.Simulation(job.config)
    if(job.probe)local.setProbe(job.probe)
    local.advance(steps)
    deliver(local.frame(job.view,job.arrows))
  }
}
function animate(t){
  if(!busy&&(dirty||pending||running&&t-previous>=30)){
    const steps=pending||(dirty?0:3)
    pending=0
    previous=t
    sendFrame(steps)
  }
  requestAnimationFrame(animate)
}

function drawFlow(flow){
  ctx.save()
  ctx.lineWidth=2
  ctx.strokeStyle='#fff'
  ctx.shadowColor='#000'
  ctx.shadowBlur=3
  for(const [x,y,sx,sy] of flow){
    const power=Math.hypot(sx,sy)
    if(power<1e-10)continue
    const len=Math.min(28,5+15*Math.sqrt(power*1e6))
    const u=sx/power,v=sy/power
    const X=(x+.5)*3+len*u/2,Y=(y+.5)*3+len*v/2
    ctx.globalAlpha=Math.min(.94,Math.sqrt(power*2e7))
    ctx.beginPath()
    ctx.moveTo(X-len*u,Y-len*v);ctx.lineTo(X,Y)
    ctx.lineTo(X-5*u-3*v,Y-5*v+3*u)
    ctx.moveTo(X,Y);ctx.lineTo(X-5*u+3*v,Y-5*v-3*u)
    ctx.stroke()
  }
  ctx.restore()
}
function draw({pixels,w,h,flow,n,dt,trace,value,reading},view){
  displayed=n
  if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
  l.putImageData(new ImageData(pixels,w,h),0,0)
  ctx.drawImage(layer,0,0,960,600)
  ctx.strokeStyle='#ffffff18';ctx.lineWidth=1;ctx.beginPath()
  for(let i=0;i<960;i+=60){ctx.moveTo(i,0);ctx.lineTo(i,600);ctx.moveTo(0,i);ctx.lineTo(960,i)}
  ctx.stroke()
  if(layout.scene===4){
    ctx.strokeStyle='#cdb4ff';ctx.setLineDash([5,5])
    ctx.strokeRect(145*3,9,52*3,(200-6)*3);ctx.setLineDash([])
  }
  if(flow.length)drawFlow(flow)
  for(const point of [layout.src,layout.probe]){
    const [x,y]=point.map(v=>(Math.floor(v/mm())+.5)*mm()*3)
    ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2)
    if(point===layout.probe){ctx.moveTo(x-15,y);ctx.lineTo(x+15,y);ctx.moveTo(x,y-15);ctx.lineTo(x,y+15)}
    else {ctx.moveTo(x+3,y);ctx.arc(x,y,3,0,Math.PI*2)}
    ctx.strokeStyle='#071121';ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke()
  }
  const {energy,sx,sy,heat}=reading
  const fields=[['能量 u',energy/Field.eps0],['能流 Sx',sx*Field.impedance],['能流 Sy',sy*Field.impedance],['热损耗 σE²',heat]]
  const values=$('#probe-values')
  if(!values.children.length){
    values.setAttribute('aria-label','探针读数（相对量）')
    for(const [label] of fields){
      const item=document.createElement('span')
      item.append(label,document.createElement('b'))
      values.append(item)
    }
  }
  fields.forEach(([,v],i)=>values.children[i].lastChild.textContent=v.toExponential(2))
  $('#time').textContent=n+' 步  /  '+(Math.max(0,n-(view ? .5 : 0))*dt).toFixed(3)+' ns'
  $('#read').textContent=value.toFixed(4)
  g.clearRect(0,0,460,150);g.fillStyle='#2c3d52';g.fillRect(0,75,460,1)
  const scale=65/Math.max(.001,...trace.map(Math.abs))
  g.beginPath();trace.forEach((v,i)=>g.lineTo((240-trace.length+i)*460/240,75-v*scale))
  g.strokeStyle='#74ead7';g.lineWidth=3;g.stroke()
}
function toggle(on){running=on;$('#play').textContent=on?'Ⅱ 暂停':'▶ 运行'}
$('#play').onclick=()=>toggle(!running)
$('#once').onclick=()=>{toggle(false);pending++}
$('#scene').onchange=$('#reset').onclick=()=>{
  layout=Engine.preset($('#scene').selectedIndex)
  restart()
}
$('#mesh').onchange=$('#boundary').onchange=$('#sigma').onchange=$('#lambda').oninput=restart
$('#vectors').onchange=$('#layer-mode').onchange=()=>{describe();dirty=true;generation++;frameReady(false)}
document.querySelectorAll('.tools button').forEach((b,i)=>b.onclick=()=>{
  $('.tools .active').classList.remove('active');b.classList.add('active');tool=i
})
function edit(ev){
  const r=canvas.getBoundingClientRect()
  const x=Math.floor((ev.clientX-r.left)*320/r.width),y=Math.floor((ev.clientY-r.top)*200/r.height)
  if(x<3||x>=317||y<3||y>=197)return
  const {mask,src,probe}=layout
  const same=([a,b],u,v)=>Math.floor(a/2)===Math.floor(u/2)&&Math.floor(b/2)===Math.floor(v/2)
  if(tool<2){
    if(mask[y*320+x]||mask[(y-y%2)*320+x-x%2]||same(tool?src:probe,x,y))return
    if(tool===0){layout.src=[x,y];restart()}
    else {layout.probe=[x,y];showPositions();moveProbe=dirty=true;generation++;frameReady(false)}
  }else{
    const [u,v]=last||[x,y],steps=Math.max(1,Math.abs(x-u),Math.abs(y-v))
    for(let k=0;k<=steps;k++){
      const cx=Math.round(u+(x-u)*k/steps),cy=Math.round(v+(y-v)*k/steps)
      for(let b=cy-2;b<=cy+2;b++)for(let a=cx-2;a<=cx+2;a++){
        if(a>=3&&a<317&&b>=3&&b<197&&!same(src,a,b)&&!same(probe,a,b))
          mask[b*320+a]=tool===2?1:0
      }
    }
    last=[x,y];restart()
  }
}
canvas.onpointerdown=e=>{last=null;canvas.setPointerCapture(e.pointerId);edit(e)}
canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)&&tool>=2)edit(e)}
describe()
requestAnimationFrame(animate)

// Independent jobs never modify the live simulation.
async function scanInterface(eps){
  const w=background()
  if(!w)return Fresnel.scan(eps)
  try{
    return await new Promise((resolve,reject)=>{
      w.onmessage=e=>resolve(e.data)
      w.onerror=reject
      w.postMessage({task:'fresnel',eps})
    })
  }catch{return Fresnel.scan(eps)}
  finally{w.terminate()}
}
let benchmarkWorker=null,benchmarkId=0,results=[]
const bench=$('#benchmark'),download=$('#bench-csv'),progress=$('#progress')
function endBench(){
  benchmarkWorker?.terminate();benchmarkWorker=null
  bench.textContent='开始测试'
  download.disabled=results.length!==6
}
bench.onclick=async()=>{
  const id=++benchmarkId
  if(bench.dataset.active){
    delete bench.dataset.active
    progress.textContent='已停止'
    endBench();return
  }
  bench.dataset.active='yes'
  bench.textContent='停止测试'
  results=[];download.disabled=true
  $('#timings').replaceChildren()
  benchmarkWorker=background()
  if(running){toggle(false);syncState()}
  try{
    for(const dx of Engine.spacings)for(const pml of [false,true]){
      progress.textContent='测试中 '+(results.length+1)+' / 6'
      await new Promise(resolve=>setTimeout(resolve,30))
      if(id!==benchmarkId)return
      let row
      if(benchmarkWorker){
        row=await new Promise((resolve,reject)=>{
          benchmarkWorker.onmessage=e=>resolve(e.data)
          benchmarkWorker.onerror=e=>{
            e.preventDefault()
            if(id!==benchmarkId)return resolve(null)
            benchmarkWorker.terminate()
            benchmarkWorker=null
            try{resolve(Engine.benchmark(dx,pml))}catch(error){reject(error)}
          }
          benchmarkWorker.postMessage({task:'benchmark',dx,pml})
        })
      }else row=Engine.benchmark(dx,pml)
      if(id!==benchmarkId)return
      results.push(row)
      const tr=$('#timings').insertRow()
      for(const v of [320/dx+' × '+200/dx,row.boundary,row.ms.toFixed(3),row.mcells.toFixed(1),row.msPerNs.toFixed(1)])
        tr.insertCell().textContent=v
    }
    progress.textContent='已完成 · '+(benchmarkWorker?'Web Worker':'主线程')
  }catch{progress.textContent='计算失败，请重新加载页面'}
  finally{if(id===benchmarkId){delete bench.dataset.active;endBench()}}
}
download.onclick=()=>{
  const lines=['dx_mm,boundary,total_width,total_height,steps_per_round,median_ms_per_step,Mcell_per_s,ms_per_ns,round1_ms_step,round2_ms_step,round3_ms_step,round4_ms_step,round5_ms_step']
  for(const r of results)lines.push([r.dx,r.boundary,r.w,r.h,r.steps,r.ms,r.mcells,r.msPerNs,...r.times].join(','))
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/csv'}))
  link.download='fieldlab-benchmark.csv';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

// A file describes the last displayed frame, never a request still in flight.
function frameReady(ready){
  $('#snapshot').disabled=!ready
  if(!$('#files'))return
  $('#files').disabled=!ready
  $('#probe-csv').disabled=!ready||!latestFrame?.trace.length
}
function showPositions(){
  if($('#positions'))$('#positions').textContent='源 ('+layout.src.join(', ')+')　探针 ('+layout.probe.join(', ')+') mm'
}
function projectDownload(name,type,text){
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(new Blob([text],{type}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function replayLock(on){
  for(const selector of ['.workbench','.page-head .actions','#performance'])$(selector).inert=on
  $('#replay-bar').hidden=!on
  $('#state').textContent=on?'回放中':'已暂停'
}
function beginReplay(plan){
  if(bench.dataset.active)bench.click()
  toggle(false);syncState()
  const {scene,src,probe,mask,dx,pml,wavelength,sigma}=plan.config
  layout={scene,src,probe,mask}
  $('#scene').selectedIndex=scene
  $('#mesh').selectedIndex=Engine.spacings.indexOf(dx)
  $('#boundary').selectedIndex=pml?0:1
  $('#lambda').value=wavelength
  $('#sigma').selectedIndex=[0,.1,.5,1,2].indexOf(sigma)
  $('#layer-mode').selectedIndex=plan.view
  $('#vectors').checked=plan.arrows
  $('.tools button').click()
  updateSlabLink()
  restart()
  replayPlan={...plan,resetAt:plan.steps-plan.samples}
  replayLock(true)
  $('#meter').max=Math.max(1,plan.steps)
  $('#meter').value=0
  $('#step').value=plan.steps
  $('#replay-text').textContent='从零场重算至第 '+plan.steps+' 步'
  // First display the zero field. Each subsequent batch yields to input.
}
function continueReplay(frame){
  const plan=replayPlan
  $('#meter').value=frame.n
  $('#replay-text').textContent='回放　'+frame.n+' / '+plan.steps+' 步'
  if(plan.stopping){endReplay();return}
  // A moved probe records only the steps after its last placement.
  if(frame.n===plan.resetAt&&frame.n>0){
    plan.resetAt=-1
    moveProbe=dirty=true
  }
  const stop=plan.resetAt>frame.n?plan.resetAt:plan.steps
  if(frame.n<stop){
    pending=Math.min(stop-frame.n,Math.round((worker?64:24)*mm()))
  }else if(!moveProbe)endReplay()
}
function endReplay(){
  replayPlan=null
  pending=0
  replayLock(false)
  frameReady(true)
}
function setupArchive(){
  const dialog=$('#archive'),status=$('#file-status'),input=$('#input-lab')
  const pause=()=>{toggle(false);syncState()}
  const summarize=()=>{
    $('#file-meta').textContent=$('#scene').value+' · '+displayed+' 步 · Δx '+mm()+' mm'
    const long=displayed>LabFile.maxSteps
    $('#save-lab').textContent=long?'保存零场配置':'保存 JSON'
    status.textContent=long?'超过 20000 步，保存时将步数和探针记录归零。':'支持 0–20000 步，文件上限 1 MiB。'
  }
  $('#files').onclick=()=>{
    pause()
    summarize()
    dialog.showModal()
    // A final in-flight frame can arrive after pausing.
    if(busy){
      const refresh=()=>{
        if(!dialog.open)return
        if(busy)return requestAnimationFrame(refresh)
        summarize()
      }
      requestAnimationFrame(refresh)
    }
  }
  $('#close-files').onclick=()=>dialog.close()
  $('#save-lab').onclick=()=>{
    const n=displayed>LabFile.maxSteps?0:displayed
    const text=LabFile.encode(options(),n,n?latestFrame.trace.length:0,$('#layer-mode').selectedIndex,$('#vectors').checked)
    projectDownload('fieldlab-step-'+n+'.json','application/json',text+'\n')
    status.textContent='已生成第 '+n+' 步的实验文件。'
  }
  $('#probe-csv').onclick=()=>projectDownload('probe-step-'+displayed+'.csv','text/csv',LabFile.csv(latestFrame,options()))
  $('#seek').onsubmit=e=>{
    e.preventDefault()
    const steps=$('#step').valueAsNumber
    if(!Number.isInteger(steps)||steps<0||steps>LabFile.maxSteps)return
    beginReplay({config:options(),steps,samples:Math.min(240,steps),view:$('#layer-mode').selectedIndex,arrows:$('#vectors').checked})
  }
  $('#stop-replay').onclick=()=>{
    if(!replayPlan)return
    replayPlan.stopping=true
    if(!busy&&!rebuild&&!moveProbe)endReplay()
  }
  let request=0
  dialog.onclose=()=>{request++}
  $('#open-lab').onclick=()=>input.click()
  input.onchange=async()=>{
    const file=input.files[0],id=++request
    input.value=''
    if(!file)return
    try{
      if(file.size>LabFile.limit)throw Error('实验文件上限为 1 MiB。')
      const record=LabFile.decode(await file.text())
      if(id!==request||!dialog.open)return
      dialog.close()
      beginReplay(record)
    }catch(e){if(id===request)status.textContent=e.message}
  }
  function example(){
    dialog.close()
    beginReplay({config:{...Engine.preset(1),dx:1,wavelength:32,sigma:.5,pml:true},
      steps:616,samples:240,view:0,arrows:false})
  }
  $('#sample').onclick=example
  if(new URLSearchParams(location.search).get('example')==='double')example()
}
