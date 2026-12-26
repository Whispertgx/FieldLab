const $=s=>document.querySelector(s),w=320,h=200,S=.68
let f,pad
const index=(x,y)=>(y+pad)*f.w+x+pad
const canvas=$('#field'),ctx=canvas.getContext('2d'),g=$('#trace').getContext('2d')
const layer=document.createElement('canvas')
layer.width=w;layer.height=h
const l=layer.getContext('2d'),img=l.createImageData(w,h)
let src,probe,running=true,tool=0,historyEz=[],last=null,period
function clearFields(){
  f.reset();historyEz=[]
  period=Number($('#lambda').value)/S
  $('#wave').textContent=$('#lambda').value+' mm'
}
function init(){
  pad=$('#boundary').selectedIndex===0?16:0
  f=new Field(w+2*pad,h+2*pad,S,pad)
  src=index(70,100);probe=index(245,100)
  const scene=$('#scene').selectedIndex
  for(let y=3;y<h-3;y++){
    const d=Math.abs(y-100)
    if(scene===0?d>12:scene===1&&Math.abs(d-28)>7) f.pec.fill(1,index(145,y),index(149,y))
    if(scene===2) f.eps.fill(4,index(145,y),index(197,y))
  }
  clearFields()
  $('#guide').textContent=['观察波穿过窄缝后向两侧扩散。','移动探针，比较明暗条纹处的振幅。','紫色区域 εᵣ = 4，观察板内波长变化。','点击画布移动波源，或绘制反射面。'][scene]
}
function advance(){
  const t=f.n/period
  f.step(src,Math.sin(2*Math.PI*t)*Math.min(1,t/2))
  historyEz.push(f.ez[probe]);if(historyEz.length>240) historyEz.shift()
}
function draw(){
  const a=img.data
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=index(x,y)
    const v=f.ez[i],m=Math.min(1,Math.abs(v)*28)**0.66,j=(y*w+x)*4
    a[j]=f.pec[i]?194:8+(v>0?76:247)*m+(f.eps[i]>1?38:0)
    a[j+1]=f.pec[i]?206:19+(v>0?211:127)*m
    a[j+2]=f.pec[i]?221:35+(v>0?220:64)*m+(f.eps[i]>1?48:0)
    a[j+3]=255
  }
  l.putImageData(img,0,0);ctx.drawImage(layer,0,0,960,600)
  ctx.strokeStyle='#ffffff18';ctx.lineWidth=1;ctx.beginPath()
  for(let i=0;i<960;i+=60){ctx.moveTo(i,0);ctx.lineTo(i,600);ctx.moveTo(0,i);ctx.lineTo(960,i)}
  ctx.stroke()
  for(const i of [src,probe]){
    const x=(i%f.w-pad+.5)*3,y=(Math.floor(i/f.w)-pad+.5)*3
    ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2)
    if(i===probe){ctx.moveTo(x-15,y);ctx.lineTo(x+15,y);ctx.moveTo(x,y-15);ctx.lineTo(x,y+15)}
    else {ctx.moveTo(x+3,y);ctx.arc(x,y,3,0,Math.PI*2)}
    ctx.strokeStyle='#071121';ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke()
  }
  $('#time').textContent=f.n+' 步  /  '+(f.n*S/299.792458).toFixed(3)+' ns'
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
