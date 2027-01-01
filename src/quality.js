const modes = new Set(['auto','high','balanced','low']);
const caps = {auto:2560*1440, high:Infinity, balanced:1920*1080, low:1440*810};

export function selectQuality(profile, requested, { smallDevice=false, gl=false } = {}) {
  const mode = modes.has(requested) ? requested : 'auto';
  const tier = mode === 'auto' ? (gl ? 'low' : smallDevice ? 'balanced' : 'high') : mode;
  if (!profile.streetBatches) return { mode:'high',tier:'high',profile,enabled:false };
  const settings = {...profile};
  if (tier === 'balanced') {
    settings.streetBudget = 152;
    settings.anisotropy = 4;
    settings.blockShadowTier = 'balanced';
    settings.occlusionTaps = 12;
  } else if (tier === 'low') {
    settings.streetBudget = 112;
    settings.anisotropy = 2;
    settings.blockShadowTier = 'low';
    settings.occlusion = 0;
    settings.samples = 0;
    settings.useGeometryLod = Boolean(settings.geometryLod && settings.cast && settings.skinBounds);
    settings.probeWorkers = 1;
  }
  return { mode,tier,profile:settings,enabled:true };
}

export function displayScale(mode,width,height,deviceDpr,scale=1) {
  const cap = caps[mode] ?? caps.auto;
  const native = Math.min(mode === 'high' ? 2 : 1.5,deviceDpr || 1);
  const dpr = Math.min(native,Math.sqrt(cap / Math.max(1,width*height))) * scale;
  return Math.max(.35,dpr);
}

// Adapt to sustained pressure, not a single camera cut, tab switch or GC pause.
// After a reduction, leave a long recovery window before trying higher detail.
export class AdaptiveScale {
  constructor() {
    this.scale=1;
    this.intervals=[];
    this.slow=0;
    this.fast=0;
    this.earliest=0;
  }
  reset(now=0) {
    this.intervals.length=0;
    this.slow=0;
    this.fast=0;
    this.earliest = now+1800;
  }
  observe(now,ms) {
    if (now<this.earliest || !(ms>0 && ms<180)) return false;
    this.intervals.push(ms);
    if (this.intervals.length<72) return false;
    this.intervals.sort((a,b)=>a-b);
    const typical = this.intervals[35], heavy = this.intervals[64];
    this.intervals.length=0;
    const struggling = typical>21 || (typical>15 && heavy>31);
    this.slow = struggling ? this.slow+1 : 0;
    this.fast = typical<17 && heavy<18 ? this.fast+1 : 0;
    const next = this.slow >= 2 ? Math.max(.625,this.scale-.125) :
      this.fast>=14 ? Math.min(1,this.scale+.125) : this.scale;
    if (next===this.scale) return false;
    this.scale=next;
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
      const {calls,drawCalls,triangles}=world.renderer.info.render;
      const stats=summarizeFrames(rolling);
      el.framerate.textContent = stats ? Math.round(stats.fps)+' FPS' : idle ? 'Пауза' : '…';
      el['frame-time'].textContent = stats ? 'p95  '+fmt.format(stats.p95)+' мс' : '';
      el['render-stats'].textContent = width+' × '+height+'  ·  '+fmt.format(drawCalls??calls)+' выз.  ·  '+fmt.format(triangles/1e6)+' млн △';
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
