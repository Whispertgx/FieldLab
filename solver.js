// 2-D TMz Yee grid. H is scaled by vacuum impedance. dx = dy.
class Field {
  constructor(w=320,h=200,S=0.68,depth=0){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<5||h<5||!(S>0&&S<=Math.SQRT1_2)) throw RangeError('Invalid grid or CFL number')
    Object.assign(this,{w,h,S})
    for(const key of ['ez','hx','hy','eps','prev']) this[key]=new Float64Array(w*h)
    this.eps.fill(1)
    this.pec=new Uint8Array(w*h)
    this.n=0
    if(!Number.isInteger(depth)||depth<0||2*depth+4>=Math.min(w,h)) throw RangeError('Invalid PML depth')
    this.depth=depth
    if(depth){
      // Split Ez into x and y curl contributions. Magnetic loss is
      // sampled half a cell away, with the same normalized damping.
      this.exPart=new Float64Array(w*h)
      this.eyPart=new Float64Array(w*h)
      const profile=(size,offset)=>{
        const decay=new Float64Array(size),gain=new Float64Array(size)
        for(let i=0;i<size;i++){
          const distance=Math.min(i+offset,size-1-i-offset)
          const u=Math.max(0,1-distance/depth)
          const loss=-S*Math.log(1e-6)*u**3/depth
          decay[i]=(1-loss)/(1+loss)
          gain[i]=S/(1+loss)
        }
        return [decay,gain]
      }
      this.coeff=[profile(w,0),profile(h,0),profile(w,.5),profile(h,.5)]
    }
  }
  reset(){
    for(const a of [this.ez,this.hx,this.hy,this.prev]) a.fill(0)
    this.exPart?.fill(0)
    this.eyPart?.fill(0)
    this.n=0
  }
  stepPML(source,value){
    const {w,h,ez:e,hx,hy,eps,pec,exPart:a,eyPart:b}=this
    const [[ax,bx],[ay,by],[cx,dx],[cy,dy]]=this.coeff
    for(let y=0;y<h-1;y++){
      for(let x=0,i=y*w;x<w-1;x++,i++){
        hx[i]=cy[y]*hx[i]-dy[y]*(e[i+w]-e[i])
        hy[i]=cx[x]*hy[i]+dx[x]*(e[i+1]-e[i])
      }
    }
    for(let y=1;y<h-1;y++){
      for(let x=1,i=y*w+1;x<w-1;x++,i++){
        if(pec[i]){e[i]=a[i]=b[i]=0;continue}
        a[i]=ax[x]*a[i]+bx[x]*(hy[i]-hy[i-1])/eps[i]
        b[i]=ay[y]*b[i]-by[y]*(hx[i]-hx[i-w])/eps[i]
        e[i]=a[i]+b[i]
      }
    }
    if(source>=0&&!pec[source]){
      a[source]+=value/2
      b[source]+=value/2
      e[source]=a[source]+b[source]
    }
    this.n++
  }
  step(source=-1,value=0){
    if(this.depth) return this.stepPML(source,value)
    const {w,h,S,ez:e,hx,hy,eps,pec,prev:p}=this, end=w*(h-1)
    p.set(e)
    for(let i=0;i<end;i++) hx[i]-=S*(e[i+w]-e[i])
    for(let y=0;y<h;y++){
      const stop=(y+1)*w-1
      for(let i=y*w;i<stop;i++) hy[i]+=S*(e[i+1]-e[i])
    }
    for(let y=1;y<h-1;y++){
      const stop=(y+1)*w-1
      for(let i=y*w+1;i<stop;i++)
        e[i]=pec[i]?0:e[i]+S/eps[i]*(hy[i]-hy[i-1]-hx[i]+hx[i-w])
    }
    if(source>=0&&!pec[source]) e[source]+=value
    // First-order Mur, with a vacuum collar. Corners stay zero.
    const k=(S-1)/(S+1)
    for(let x=1;x<w-1;x++){
      e[x]=p[x+w]+k*(e[x+w]-p[x])
      e[end+x]=p[end+x-w]+k*(e[end+x-w]-p[end+x])
    }
    for(let i=w;i<end;i+=w){
      e[i]=p[i+1]+k*(e[i+1]-p[i])
      const j=i+w-1
      e[j]=p[j-1]+k*(e[j-1]-p[j])
    }
    this.n++
  }
}
if(typeof module!=='undefined') module.exports=Field
