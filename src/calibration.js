import { positionCamera } from './coordinates.js';
import { levels, selectQuality } from './quality.js';

const preferences='b01:graphics:2';
const days14=14*24*60*60*1000;
const index=tier=>levels.indexOf(tier);
const constrain=(tier,limit)=>levels[Math.min(index(tier),index(limit))];

function get(storage,key){
  try{return JSON.parse(storage?.getItem(key))??{};}catch{return {};}
}
function save(storage,key,value){
  try{storage?.setItem(key,JSON.stringify(value));}catch{/* Private browsing. */}
}

export function rememberGraphics(storage,mode,fps,battery){
  save(storage,preferences,{mode,fps,battery});
}

export function devicePlan(profile,options,driver,environment,storage){
  const {memory,cores,mobile,width,height,dpr,saveData}=environment;
  const gl=driver.id==='webgl2';
  const saved=get(storage,preferences);
  const request=options.get('quality')??saved.mode;
  const choice=String(options.get('fps')??saved.fps);
  const fps=['30','60'].includes(choice)?choice:'auto';
  const battery=options.has('battery')?options.get('battery')==='1':!options.has('quality')&&saved.battery===true;
  const mode=!battery&&levels.includes(request)?request:'auto';
  const smallDevice=memory<=4||cores<=4||driver.maximumTexture<8192;
  const verySmall=memory<=2||cores<=2||driver.maximumTexture<4096;
  const target=battery?30:fps==='auto'?(mobile||smallDevice?30:60):Number(fps);
  const ceiling=verySmall||battery?'low':mobile||smallDevice||saveData?'balanced':gl?'high':'ultra';
  const backend=driver.id+'-'+driver.maximumTexture;
  // No exact GPU identifiers or telemetry. An orientation change keeps the
  // same area band. Do not reuse a phone's test on a large external display.
  const area=Math.ceil(width*height*Math.min(2,dpr||1)**2/1000000);
  const key=['b01:calibration:4',backend,area,ceiling,target,battery?1:0].join(':');
  const test=options.get('benchmark');
  const record=get(storage,key);
  const cached=mode==='auto' && test!=='1' && levels.includes(record.tier) &&
    Number.isFinite(record.cost) && record.cost>0 && Date.now()>=record.at && Date.now()-record.at<days14;
  let initial=verySmall?'minimal':smallDevice||battery||mobile||saveData?'low':gl?'balanced':'high';
  if(cached)initial=constrain(record.tier,ceiling);
  const compact=mode==='auto'&&(smallDevice||mobile||battery||saveData);
  const graphics=selectQuality(profile,mode,{smallDevice,gl,initial,compact});
  const canTest=graphics.enabled && mode==='auto' && !cached && test!=='0' &&
    !(Number(options.get('dpr'))>0) && (test==='1'||(options.get('clean')!=='1'&&options.get('qa')!=='1'));
  return Object.assign(graphics,{
    key,source:profile,initial:graphics.tier,ceiling,fps,target,battery,canTest,
    calibration:cached ? {...record,tested:levels.includes(record.tested)?constrain(record.tested,ceiling):initial,cached:true}:null,
  });
}

// The slowest of three typical views matters more than a single fast shop
// window. Leave headroom for sound, interaction and frame pacing.
export function chooseTier(cost,tier,limit,target){
  const ratio=cost*target/1000;
  const change=ratio>2.3?-3:ratio>1.46?-2:ratio>.91?-1:ratio<.36?2:ratio<.61?1:0;
  let step=Math.max(0,Math.min(levels.length-1,index(tier)+change));
  // An entry at a lower tier hasn't measured the cost of ultra effects yet.
  if(tier!=='high' && tier!=='ultra')step=Math.min(step,index('high'));
  return constrain(levels[step],limit);
}

export function storeCalibration(graphics,storage){
  if(!graphics.calibration)return;
  save(storage,graphics.key,{...graphics.calibration,tier:graphics.tier,cached:false});
}
export function forgetCalibration(graphics,storage){
  try{storage?.removeItem(graphics.key);}catch{/* optional */}
}

// Accumulate deadlines, not elapsed frames. In particular, 60 on a 144 Hz
// panel should alternate 2 and 3 refreshes without slowing the walk clock.
export function frameGate(fps) {
  let deadline=null;
  const interval=1000/fps;
  return {
    reset(){deadline=null;},
    accept(now){
      if(deadline!==null && now+.75<deadline)return false;
      if(deadline===null || now-deadline>=interval)deadline=now;
      deadline+=interval;
      return true;
    },
  };
}

const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length*.5)];
const paint=()=>new Promise(requestAnimationFrame);
export async function calibrate(world,cameras,graphics,progress) {
  if(!graphics.canTest||document.hidden)return null;
  const views=[['Lyra',64],['K05_N',16],['Hotel',200]].filter(([id])=>cameras.has(id));
  if(!views.length)return null;
  const {driver,camera}=world, pose=camera.clone();
  const time=world.animationTime, living=world.living;
  const start=performance.now(),samples=[];
  let frames=0,measured=0;
  try{
    world.living=true;
    for(const [id,at] of views){
      if(document.hidden)return null;
      progress('Проверяем графику · '+(samples.length+1)+' из '+views.length);
      positionCamera(camera,cameras.get(id));
      camera.aspect=pose.aspect;
      camera.updateProjectionMatrix();
      world.optics?.reset('benchmark');
      // Upload, shader compilation and the first material bindings can take
      // seconds on the first sight of a character. Never count these as FPS.
      for(let i=0;i<2;i++){
        world.render(0,true,at);
        await paint();
      }
      await driver.waitForFrame?.();
      if(document.hidden)return null;
      const durations=[],cpu=[],ticks=[];
      const begin=performance.now();
      let stamp=await paint();
      for(let i=1;i<=7;i++){
        // A short burst probes headroom on a vsync-limited screen. Clocks
        // are deliberately advanced between frames, including the actors.
        const burst=i>=5?2:1, a=performance.now();
        for(let f=0;f<burst;f++){
          camera.translateX(.012);
          world.render(1/60,true,at+(i+Math.max(0,i-5)+f)/60);
        }
        const submit=(performance.now()-a)/burst;
        const next=await paint();
        if(document.hidden)return null;
        const delta=next-stamp;
        if(i>1 && delta>0){
          cpu.push(submit);
          if(burst===1)ticks.push(delta);
          else durations.push(delta/burst);
        }
        frames+=burst;
        stamp=next;
        if(i>=3 && performance.now()-begin>475)break;
      }
      const wall=performance.now()-begin;
      measured+=wall;
      const typical=median(ticks)||wall/3;
      const rate=median(durations)||typical;
      const cost=Math.max(.05,median(cpu)||0,rate,typical>1000/graphics.target*1.3?typical:0);
      samples.push({id,ms:cost,frame:typical,cpu:median(cpu),burst:rate});
    }
  }finally{
    camera.copy(pose);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    world.living=living;
    world.setAnimationTime(time);
    world.optics?.reset('benchmark-end');
    world.requestDynamicShadow();
  }
  const cost=Math.max(...samples.map(view=>view.ms));
  const tier=chooseTier(cost,graphics.tier,graphics.ceiling,graphics.target);
  return {at:Date.now(),frames,cost,tier,tested:tier,samples,cached:false,measured:Math.round(measured),elapsed:Math.round(performance.now()-start)};
}
