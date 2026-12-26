// Keep the same physical interior. Add absorbing cells outside it.
const Field=require('../solver')
function record(padding,steps=340){
  const size=161+2*padding,c=(size-1)/2
  const field=new Field(size,size,.68,padding===16?16:0)
  const trace=[]
  for(let n=0;n<steps;n++){
    const t=(n-36)/10
    field.step(c*size+c,(1-2*t*t)*Math.exp(-t*t))
    trace.push(field.ez[(c+30)*size+c+40])
  }
  return trace
}
function measure(){
  const reference=record(170),mur=record(0),pml=record(16)
  const peak=a=>Math.max(...a.map(Math.abs))
  const incident=peak(reference.slice(0,160))
  function residual(trace){
    const ratio=peak(trace.map((v,i)=>v-reference[i]).slice(160))/incident
    return {ratio,dB:20*Math.log10(ratio)}
  }
  return {mur:residual(mur),pml:residual(pml)}
}
if(require.main===module) console.table(measure())
module.exports=measure
