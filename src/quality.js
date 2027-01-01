export const levels = ['minimal','low','balanced','high','ultra'];
export const tierNames = {minimal:'Минимальное',low:'Низкое',balanced:'Среднее',high:'Высокое',ultra:'Ультра'};
const modes = new Set(['auto',...levels]);
const caps = {auto:2560*1440, ultra:3840*2160, high:3840*2160, balanced:1920*1080, low:1440*810, minimal:960*540};

export function selectQuality(profile, requested, { smallDevice=false, gl=false, initial, compact=false } = {}) {
  const mode = modes.has(requested) ? requested : 'auto';
  const seed = levels.includes(initial) ? initial : gl ? 'low' : smallDevice ? 'balanced' : 'high';
  const tier = mode === 'auto' ? seed : mode;
  if (!profile.streetBatches) return { mode:'high',tier:'high',profile,enabled:false };
  const settings = {...profile};
  const lite=tier==='low'||tier==='minimal';
  if ((lite || compact) && profile.compact) {
    Object.assign(settings,profile.compact,{lightAssets:true,ktx2:true});
  }
  if (tier==='ultra'){
    settings.anisotropy=16;
    settings.occlusionTaps=28;
  } else if (tier === 'balanced') {
    settings.streetBudget = 152;
    settings.anisotropy = 4;
    settings.blockShadowTier = 'balanced';
    settings.occlusionTaps = 12;
    settings.samples = 0;
  } else if (lite) {
    settings.streetBudget = 112;
    settings.anisotropy = tier==='minimal' ? 1 : 2;
    settings.blockShadowTier = 'low';
    settings.occlusion = 0;
    settings.samples = 0;
    settings.probeWorkers = 1;
  }
  if(lite||compact||mode==='auto'){
    settings.useGeometryLod = Boolean(settings.geometryLod && settings.cast && settings.skinBounds);
    settings.useDistanceDetail = lite||compact;
  }
  return { mode,tier,profile:settings,enabled:true };
}

export function displayScale(mode,width,height,deviceDpr,scale=1) {
  const cap = caps[mode] ?? caps.auto;
  const native = Math.min(mode === 'high' || mode==='ultra' ? 2 : mode==='minimal'?1:1.5,deviceDpr || 1);
  const dpr = Math.min(native,Math.sqrt(cap / Math.max(1,width*height))) * scale;
  return Math.max(.125,dpr);
}

// Keep temporal history at presentation resolution when an adaptive step
// shrinks the actual 3D buffer. Limit the extra memory on very large screens.
export function rasterPlan(mode,width,height,deviceDpr,scale=1,temporal=false){
  const work=displayScale(mode,width,height,deviceDpr,scale);
  const cap=displayScale('auto',width,height,deviceDpr);
  const output=temporal&&scale<1?
    Math.max(work,Math.min(displayScale(mode,width,height,deviceDpr),cap,work*1.5)):work;
  return {dpr:output,renderScale:work/output};
}

// Budget by delivered frame time. Count sustained pressure in windows.
// ignoring startup, seeks and tab switches. Recovery is intentionally slow.
export class AdaptiveScale {
  constructor(target=60,tier=null,ceiling='ultra') {
    this.target=target;
    this.tier=tier;
    this.ceiling=ceiling;
    this.scale=1;
    this.intervals=[];
    this.changes=0;
    this.lastUpgrade=-Infinity;
    this.nextUpgrade=0;
    this.backoff=30000;
    this.reset(-1800);
  }
  reset(now=0) {
    this.intervals.length=0;
    this.slow=0;
    this.fast=0;
    this.earliest = now+1800;
  }
  observe(now,ms) {
    if (now<this.earliest || !(ms>0 && ms<300)) return false;
    this.intervals.push(ms);
    const n=this.target===30 ? 36:72;
    if (this.intervals.length<n) return false;
    this.intervals.sort((a,b)=>a-b);
    // A 90, 120 or 144 Hz display need not divide evenly into the cap.
    const trim=Math.floor(n*.08);
    const typical=this.intervals.slice(trim,n-trim).reduce((a,b)=>a+b,0)/(n-2*trim);
    const heavy = this.intervals[Math.floor(n*.89)], goal=1000/this.target;
    this.intervals.length=0;
    const struggling=typical>goal*1.2 || (typical>goal*.93 && heavy>goal*1.82);
    this.slow = struggling ? this.slow+1 : 0;
    this.fast = typical<goal*1.035 && heavy<goal*1.32 ? this.fast+1 : 0;
    const level=levels.indexOf(this.tier);
    if (this.slow>=2) {
      if (level>0 && (this.scale<=.75 || typical>goal*1.86)) {
        if(now-this.lastUpgrade<45000){
          this.backoff=Math.min(300000,this.backoff*2);
          this.nextUpgrade=now+this.backoff;
        }
        this.tier=levels[level-1];
        // Do not trade a cheaper pass for a sudden jump in pixel count.
        this.scale=Math.min(1,this.scale+.125);
      } else if (this.scale>.625) this.scale-=.125;
      else return false;
    } else if (this.fast>=14 && this.scale<1) {
      this.scale+=.125;
    } else if (this.fast>=22 && now>=this.nextUpgrade && level>=0 && level<levels.indexOf(this.ceiling)) {
      this.lastUpgrade=now;
      this.tier=levels[level+1];
      this.scale=.875;
    } else return false;
    this.changes++;
    this.reset(now);
    return true;
  }
}

export function summarizeFrames(frames) {
  if (!frames.length) return null;
  const sorted=[...frames].sort((a,b)=>a-b);
  const total=sorted.reduce((a,b)=>a+b,0);
  return {fps:1000*sorted.length/total,p95:sorted[Math.ceil(.95*sorted.length)-1]};
}

export function performancePanel(el,world,show=false) {
  const panel=el['performance-panel'];
  const button=el['performance-switch'];
  const canvas=el['frame-graph'];
  const ctx=canvas.getContext('2d');
  const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  const rolling=[];
  let updated=0, previous=0;
  function toggle(visible) {
    panel.hidden=!visible;
    button.setAttribute('aria-pressed',String(visible));
    button.textContent = visible ? 'Скрыть статистику' : 'Показать статистику';
    rolling.length=0;
    previous=updated=0;
  }
  function change(){toggle(panel.hidden);}
  button.addEventListener('click',change);
  toggle(show);
  return {
    toggle:change,
    sample(now,drawn) {
      if (panel.hidden) return;
      if (drawn) {
        if (previous && now-previous<450) rolling.push(now-previous);
        if (rolling.length>144) rolling.shift();
        previous=now;
      }
      if (now-updated<450) return;
      updated=now;
      const idle=!drawn && now-previous>450;
      if(idle) { rolling.length=0; previous=0; }
      const {width,height}=world.canvas;
      const scale=world.tonePass?.settings?.renderScale??1;
      const pixels=scale<1?Math.round(width*scale)+' × '+Math.round(height*scale)+' → '+width+' × '+height:width+' × '+height;
      const {calls,drawCalls,triangles}=world.renderer.info.render;
      const stats=summarizeFrames(rolling);
      el.framerate.textContent = stats ? Math.round(stats.fps)+' FPS' : idle ? 'Пауза' : '…';
      el['frame-time'].textContent = stats ? 'p95  '+fmt.format(stats.p95)+' мс' : '';
      el['render-stats'].textContent = pixels+'  ·  '+fmt.format(drawCalls??calls)+' выз.  ·  '+fmt.format(triangles/1e6)+' млн △';
      ctx.clearRect(0,0,canvas.width,canvas.height);
      const bar=canvas.width/144;
      for (let i=0;i<rolling.length;i++){
        const ms=rolling[i];
        const h=Math.min(canvas.height,Math.round(ms*canvas.height/42));
        ctx.fillStyle = ms<=18 ? '#abd0b5' : ms<=34 ? '#e2c791' : '#dc8c72';
        ctx.fillRect((144-rolling.length+i)*bar,canvas.height-h,bar-.5,h);
      }
      ctx.fillStyle='#fff6';
      ctx.fillRect(0,canvas.height-Math.round(16.67*canvas.height/42),canvas.width,1);
    },
  };
}
