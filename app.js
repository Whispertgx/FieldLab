const $=s=>document.querySelector(s),w=320,h=200,S=.68
let f,pad,previousE
const index=(x,y)=>(y+pad)*f.w+x+pad
const canvas=$('#field'),ctx=canvas.getContext('2d'),g=$('#trace').getContext('2d')
const layer=document.createElement('canvas')
layer.width=w;layer.height=h
const l=layer.getContext('2d'),img=l.createImageData(w,h)
let src,probe,running=true,tool=0,historyEz=[],last=null,period
function clearFields(){
  f.reset();previousE.fill(0);historyEz=[]
  period=Number($('#lambda').value)/S
  $('#wave').textContent=$('#lambda').value+' mm'
}
function init(){
  pad=$('#boundary').selectedIndex===0?16:0
  f=new Field(w+2*pad,h+2*pad,S,pad)
  previousE=new Float64Array(f.ez.length)
  src=index(70,100);probe=index(245,100)
  const scene=$('#scene').selectedIndex
  for(let y=3;y<h-3;y++){
    const d=Math.abs(y-100)
    if(scene===0?d>12:scene===1&&Math.abs(d-28)>7) f.pec.fill(1,index(145,y),index(149,y))
    if(scene===2||scene===4) f.eps.fill(4,index(145,y),index(197,y))
  }
  $('#conductance').hidden=scene!==4
  $('#layer-mode').options[2].disabled=scene!==4
  if(scene===4){
    updateSlab()
    probe=index(158,100)
  }
  clearFields()
  $('#guide').textContent=['波穿过窄缝后向两侧扩散。','移动探针，比较明暗条纹处的振幅。','板内 εᵣ = 4，波长约为真空中的一半。','点击画布移动波源，或绘制反射面。','板厚 52 mm，εᵣ = 4。焦耳热功率密度随电导率和局部电场的平方变化。'][scene]
}
function updateSlab(){
  f.setConductivity(pad+145,pad+3,pad+197,pad+h-3,Number($('#sigma').value))
}
function advance(){
  previousE.set(f.ez)
  const t=f.n/period
  f.step(src,Math.sin(2*Math.PI*t)*Math.min(1,t/2))
  historyEz.push(f.ez[probe]);if(historyEz.length>240) historyEz.shift()
}
function drawFlow(){
  const a={}
  ctx.save()
  ctx.lineWidth=2
  ctx.strokeStyle='#fff'
  ctx.shadowColor='#000'
  ctx.shadowBlur=3
  for(let y=10;y<h;y+=20)for(let x=10;x<w;x+=20){
    const i=index(x,y)
    f.sample(i,previousE[i],a)
    const power=Math.hypot(a.sx,a.sy)
    if(power<1e-10)continue
    const len=Math.min(28,5+15*Math.sqrt(power*1e6))
    const u=a.sx/power,v=a.sy/power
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
function draw(){
  const a=img.data,view=$('#layer-mode').selectedIndex,sample={}
  const arrows=$('#vectors').checked
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=index(x,y)
    const v=f.ez[i],m=Math.min(1,Math.abs(v)*28)**0.66,j=(y*w+x)*4
    if(view&&!f.pec[i]){
      f.sample(i,previousE[i],sample)
      const value=view===1?sample.energy/Field.eps0:sample.heat
      const level=Math.min(1,Math.sqrt(value)*(view===1?28:90))**.66
      a[j]=8+level*(view===1?96:247)
      a[j+1]=19+level*(view===1?205:154)
      a[j+2]=35+level*(view===1?171:66)
      a[j+3]=255
      continue
    }
    a[j]=f.pec[i]?194:8+(v>0?76:247)*m+(f.eps[i]>1?38:0)
    a[j+1]=f.pec[i]?206:19+(v>0?211:127)*m
    a[j+2]=f.pec[i]?221:35+(v>0?220:64)*m+(f.eps[i]>1?48:0)
    a[j+3]=255
  }
  l.putImageData(img,0,0);ctx.drawImage(layer,0,0,960,600)
  ctx.strokeStyle='#ffffff18';ctx.lineWidth=1;ctx.beginPath()
  for(let i=0;i<960;i+=60){ctx.moveTo(i,0);ctx.lineTo(i,600);ctx.moveTo(0,i);ctx.lineTo(960,i)}
  ctx.stroke()
  if(f.sigma){
    ctx.strokeStyle='#cdb4ff';ctx.setLineDash([5,5])
    ctx.strokeRect(145*3,9,52*3,(h-6)*3);ctx.setLineDash([])
  }
  if(arrows)drawFlow()
  for(const i of [src,probe]){
    const x=(i%f.w-pad+.5)*3,y=(Math.floor(i/f.w)-pad+.5)*3
    ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2)
    if(i===probe){ctx.moveTo(x-15,y);ctx.lineTo(x+15,y);ctx.moveTo(x,y-15);ctx.lineTo(x,y+15)}
    else {ctx.moveTo(x+3,y);ctx.arc(x,y,3,0,Math.PI*2)}
    ctx.strokeStyle='#071121';ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke()
  }
  const a0=f.sample(probe,previousE[probe])
  $('#probe-values').textContent='探针 · 相对量　u '+(a0.energy/Field.eps0).toExponential(2)+'　Sx '+(a0.sx*Field.impedance).toExponential(2)+'　Sy '+(a0.sy*Field.impedance).toExponential(2)+'　焦耳热功率密度 '+a0.heat.toExponential(2)
  const instant=Math.max(0,f.n-(view ? .5 : 0))
  $('#time').textContent=f.n+' 步  /  '+(instant*S/299.792458).toFixed(3)+' ns'
  $('#read').textContent=f.ez[probe].toFixed(4)
  g.clearRect(0,0,460,150);g.fillStyle='#2c3d52';g.fillRect(0,75,460,1)
  const scale=65/Math.max(.001,...historyEz.map(Math.abs))
  g.beginPath();historyEz.forEach((v,i)=>g.lineTo((240-historyEz.length+i)*460/240,75-v*scale))
  g.strokeStyle='#74ead7';g.lineWidth=3;g.stroke()
}
function toggle(on){running=on;$('#play').textContent=on?'Ⅱ 暂停':'▶ 运行'}
$('#play').onclick=()=>toggle(!running)
$('#once').onclick=()=>{toggle(false);advance();draw()}
$('#boundary').onchange=$('#scene').onchange=$('#reset').onclick=()=>{init();draw()}
$('#sigma').onchange=()=>{updateSlab();clearFields();draw()}
$('#vectors').onchange=draw
function changeLayer(){
  const mode=$('#layer-mode').selectedIndex
  const legend=$('#legend')
  legend.className='scale layer-'+mode
  legend.innerHTML=mode?'低 <i></i> 高　相对量':'− <i></i> +　相对场强'
  $('#field').setAttribute('aria-label',$('#layer-mode').value)
  draw()
}
$('#layer-mode').onchange=changeLayer
$('#scene').addEventListener('change',()=>{
  if(!f.sigma&&$('#layer-mode').selectedIndex===2)$('#layer-mode').selectedIndex=0
  changeLayer()
})
$('#lambda').oninput=()=>{clearFields();draw()}
document.querySelectorAll('.tools button').forEach((b,i)=>b.onclick=()=>{
  $('.active').classList.remove('active');b.classList.add('active');tool=i
})
function edit(ev){
  const r=canvas.getBoundingClientRect(),x=Math.floor((ev.clientX-r.left)*w/r.width),y=Math.floor((ev.clientY-r.top)*h/r.height),i=index(x,y)
  if(x<3||x>=w-3||y<3||y>=h-3)return
  if(tool<2){
    if(f.pec[i]||i===src||i===probe)return
    if(tool===0){src=i;clearFields()}else{probe=i;historyEz=[]}
  }else{
    const [u,v]=last||[x,y],steps=Math.max(1,Math.abs(x-u),Math.abs(y-v))
    for(let k=0;k<=steps;k++){
      const cx=Math.round(u+(x-u)*k/steps),cy=Math.round(v+(y-v)*k/steps)
      for(let b=cy-2;b<=cy+2;b++)for(let a=cx-2;a<=cx+2;a++){
        const j=index(a,b)
        if(a>=3&&a<w-3&&b>=3&&b<h-3&&j!==src&&j!==probe)f.pec[j]=tool===2?1:0
      }
    }
    last=[x,y];clearFields()
  }
  draw()
}
canvas.onpointerdown=e=>{last=null;canvas.setPointerCapture(e.pointerId);edit(e)}
canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)&&tool>=2)edit(e)}
init()
for(let i=0;i<420;i++)advance()
draw()
let previous=0
function frame(t){
  if(running&&t-previous>=30){for(let i=0;i<3;i++)advance();draw();previous=t}
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
