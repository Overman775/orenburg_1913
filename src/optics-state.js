import { Matrix4, Quaternion, Vector2, Vector3, MathUtils } from 'three';

// All offsets are measured in pixels. Centre the eight Halton(2,3) samples
// so a paused film and a moving camera converge to the same centre of view.
function radical(n,b){
  let a=0;
  for(let step=1/b;n>0;n=Math.floor(n/b),step/=b)a+=(n%b)*step;
  return a;
}
export const offsets=Array.from({length:8},(_,i)=>new Vector2(radical(i+1,2),radical(i+1,3)));
const centre=offsets.reduce((a,v)=>a.add(v),new Vector2()).divideScalar(offsets.length);
for(const offset of offsets)offset.sub(centre);

export const maxMovers=24;
export const motionBase=32;
export const defaultStrength=72;

export function readLook(options,storage,defaultMode='art'){
  let saved;
  try{saved=JSON.parse(storage?.getItem('b01:look')??'null');}catch{ /* optional browser settings */ }
  const mode=options.get('look')??saved?.mode;
  const strength=Number(options.get('strength')??saved?.strength??defaultStrength);
  return {mode:['normal','art'].includes(mode)?mode:defaultMode,
    strength:Number.isFinite(strength)?MathUtils.clamp(Math.round(strength),0,100):defaultStrength};
}

export class OpticsState {
  constructor({mode='normal',strength=defaultStrength,tier='high',omit=[],inspect='' }={}){
    this.mode=mode;
    this.strength=strength;
    this.inspect=inspect;
    this.omit=omit;
    this.configure(tier);
    this.size=new Vector2();
    this.position=new Vector3();
    this.orientation=new Quaternion();
    this.prevClip=new Matrix4();
    this.clip=new Matrix4();
    this.eye=new Matrix4();
    this.unshifted=new Matrix4();
    this.inverse=new Matrix4();
    this.jitter=new Vector2();
    this.movements=new Float32Array(16*maxMovers);
    this.paths=[];
    this.memory=[];
    this.resets=0;
    this.frames=0;
    this.turn=0;
    this.age=0;
    this.maxTurn=0;
    this.parallax=0;
    this.moving=false;
    this.settle=0;
    this.pending='start';
    this.restart='start';
  }
  configure(tier){
    this.tier=tier;
    const allow=key=>!this.omit.includes(key);
    this.full=tier!=='low'&&tier!=='minimal';
    this.taa=this.full&&allow('taa');
    this.upscale=this.taa&&allow('taau');
    this.ssr=(tier==='high'||tier==='ultra')&&allow('ssr');
    this.sun=this.full&&allow('rays');
    this.bloom=this.full&&allow('bloom');
    this.grade=allow('grade');
    this.grain=tier!=='minimal'&&allow('grain');
    this.blur=this.full&&allow('blur');
  }
  get active(){return this.mode==='art'&&this.strength>0;}
  get weight(){return this.active?this.strength/100:0;}
  set(mode,strength){
    if(!['normal','art'].includes(mode)||!Number.isFinite(strength))return;
    const value=MathUtils.clamp(Math.round(strength),0,100);
    if(mode===this.mode&&value===this.strength)return;
    const before=this.active;
    this.mode=mode;
    this.strength=value;
    // The history is linear HDR, before the display treatment.
    if(this.active!==before)this.reset('look');
  }
  reset(reason='cut'){
    this.age=0;
    this.pending=reason;
    this.settle=0;
  }
  get needsRender(){return this.active&&this.taa&&this.settle>0;}
  bindActors(life){
    for(const actor of life?.actors.values()??[]){
      const i=actor.clock.motionIndex;
      if(i>=maxMovers||i==null)continue;
      if(!this.paths[i]||actor.id==='Cast_Equipage'){
        this.paths[i]=actor.path;
        this.memory[i]=new Matrix4();
      }
    }
  }
  // Save a temporary subpixel projection just for the colour and depth draws.
  // Culling, sun fitting, navigation, picking and UI always see the true camera.
  begin(world,camera,size){
    this.turn=0;
    if(!this.active||!this.full)return false;
    if(!this.paths.length&&world.streetLife)this.bindActors(world.streetLife);
    camera.updateMatrixWorld();
    const time=world.animationTime;
    const angle=this.orientation.angleTo(camera.quaternion);
    const dt=time-this.time;
    if(this.age>0){
      if(!size.equals(this.size))this.reset('resolution');
      else if(this.living!==world.living)this.reset('mode');
      else if(dt<-.00001||dt>.24)this.reset('time');
      else if(Math.abs(camera.fov-this.fov)>.8||camera.near!==this.near||camera.far!==this.far)this.reset('optics');
      else if(this.position.distanceToSquared(camera.position)>.9||angle>.38)this.reset('jump');
    }
    if(!this.age){
      this.restart=this.pending;
      this.resets++;
      this.settle=8;
    }else if(this.blur&&dt>.0001&&dt<.12){
      this.turn=MathUtils.smoothstep(angle/dt,1.2,3.8);
      this.maxTurn=Math.max(this.maxTurn,this.turn);
    }
    this.parallax=this.age?this.position.distanceTo(camera.position)*.5*size.y*camera.projectionMatrix.elements[5]:0;
    this.moving=!!this.age&&Math.abs(dt)>.00001;
    this.time=time;
    this.living=world.living;
    this.fov=camera.fov;
    this.near=camera.near;
    this.far=camera.far;
    this.position.copy(camera.position);
    this.orientation.copy(camera.quaternion);
    this.size.copy(size);
    this.eye.copy(camera.matrixWorld);
    this.unshifted.copy(camera.projectionMatrix);
    this.clip.multiplyMatrices(this.unshifted,camera.matrixWorldInverse);
    if(!this.age)this.prevClip.copy(this.clip);
    if(this.taa){
      this.jitter.copy(offsets[this.age%offsets.length]).multiplyScalar(world.renderScale<1?1:.56);
      const p=camera.projectionMatrix.elements;
      p[8]-=2*this.jitter.x/size.x;
      p[9]-=2*this.jitter.y/size.y;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    return true;
  }
  restore(camera){
    if(!this.taa)return;
    camera.projectionMatrix.copy(this.unshifted);
    camera.projectionMatrixInverse.copy(this.unshifted).invert();
  }
  // Compute the previous rigid root for each performer after the animated
  // matrices were updated. Hands, fabric, wheels and coverage are independently
  // rejected by depth, local colour bounds and a smaller actor history weight.
  motion(){
    for(let i=0;i<this.paths.length;i++){
      const path=this.paths[i];
      if(!path)continue;
      const m=path.matrixWorld, prev=this.memory[i];
      if(this.age)this.inverse.copy(m).invert().premultiply(prev);
      else this.inverse.identity();
      this.inverse.toArray(this.movements,16*i);
      prev.copy(m);
    }
  }
  end(){
    this.prevClip.copy(this.clip);
    this.age++;
    this.frames++;
    this.settle=Math.max(0,this.settle-1);
  }
  metrics(){
    const on=this.active;
    return {mode:this.mode,strength:this.strength,tier:this.tier,taa:on&&this.taa,ssr:on&&this.ssr,
      rays:on&&this.sun,bloom:on&&this.bloom,grade:on&&this.grade,grain:on&&this.grain,blur:on&&this.blur,
      samples:on&&this.taa?Math.min(this.age,8):0,movers:this.paths.length,age:this.age,frames:this.frames,
      resets:this.resets,lastReset:this.restart,turn:this.turn,maxTurn:this.maxTurn};
  }
}
