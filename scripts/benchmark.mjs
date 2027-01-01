/* global window,requestAnimationFrame */
// Isolate rendering from audio, UI and the visitor's 30/60 FPS limiter.
// The browser still schedules frames at its own refresh rate. A mobile
// profile changes touch, viewport and CPU cost, never the physical GPU.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {preview} from 'vite';

const profiles={
  high:   {backend:'webgpu',tier:'high',width:1280,height:720},
  ultra:  {backend:'webgpu',tier:'ultra',width:1920,height:1080},
  low:    {backend:'webgl2',tier:'low',width:1280,height:720},
  phone:  {backend:'webgl2',tier:'minimal',width:390,height:844,cpu:4},
  touch:  {backend:'webgl2',tier:'low',width:390,height:844,cpu:4},
};
const queue=process.argv.slice(2);
if(!queue.length)queue.push(...Object.keys(profiles));
for(const key of queue)assert.ok(Object.hasOwn(profiles,key),'Choose high, ultra, low, phone or touch');
const frames=Number(process.env.B01_FRAMES??180);
assert.ok(Number.isInteger(frames)&&frames>=60&&frames<=3600);
const {cameras}=JSON.parse(readFileSync('dist/scene/street.json'));
const views=[['Lyra',64],['K05_N',16],['Hotel',200]].map(([id,time])=>{
  const cam=cameras.find(c=>c.id===id);
  assert.ok(cam,id);
  return {...cam,time};
});

async function measure(browser,url,{backend,tier,width,height,cpu}){
  const page=await browser.newPage({
    viewport:{width,height},locale:'ru-RU',
    ...(cpu?{deviceScaleFactor:2.5,isMobile:true,hasTouch:true}:{}),
  });
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{
    if(m.type()==='error'||/validation error|INVALID_/.test(m.text()))errors.push(m.text().slice(0,480));
  });
  try{
    if(cpu){
      const session=await page.context().newCDPSession(page);
      await session.send('Emulation.setCPUThrottlingRate',{rate:cpu});
      await page.addInitScript(()=>{
        Object.defineProperty(navigator,'deviceMemory',{value:2});
        Object.defineProperty(navigator,'hardwareConcurrency',{value:4});
      });
    }
    const params=new URLSearchParams({
      qa:1,clean:1,manualFrames:1,cache:0,skinCull:1,splitShadow:1,
      light:'block-day',actorOptics:'fresnel',look:'art',
      // A named 16:9 camera letterboxes portrait screens in review mode.
      ...(cpu ? {} : {camera:'Lyra'}),
      renderer:backend,quality:tier,
    });
    await page.goto(url+'?'+params,{waitUntil:'domcontentloaded'});
    await page.locator('#viewer[data-ready]').waitFor({state:'attached',timeout:180000});
    const meta=await page.evaluate(()=>{
      const {rendererBackend,buffer,graphics,resources,readyMilliseconds}=window.b01.snapshot();
      return {rendererBackend,buffer,graphics,readyMilliseconds,
        resources:resources.length,bytes:resources.reduce((n,r)=>n+r.encodedBodySize,0)};
    });
    assert.equal(meta.rendererBackend,backend);
    assert.equal(meta.graphics.tier,tier);
    const ratio=meta.buffer.dpr;
    assert.ok(Math.abs(width*ratio-meta.buffer.width)<1 && Math.abs(height*ratio-meta.buffer.height)<1,
      'The entire viewport must be rendered, got '+JSON.stringify(meta.buffer));
    const {stats,cold}=await page.evaluate(async ({views,frames})=>{
      const result=[];
      const percentile=(values,f)=>+[...values].sort((a,b)=>a-b)[Math.ceil(values.length*f)-1].toFixed(2);
      const paint=()=>new Promise(requestAnimationFrame);
      // Keep first-use shader/texture stalls distinct from a repeat pass.
      // Exercise all three vistas once, in the same order on each backend.
      const cold=[];
      for(const cam of views){
        const t=performance.now();
        for(let i=0;i<12;i++){
          window.b01.streetView({...cam,aspect:window.innerWidth/window.innerHeight,
            time:cam.time+i/60,pixels:true,resetHistory:i===0});
          await paint();
        }
        cold.push({id:cam.id,firstTwelveMs:+(performance.now()-t).toFixed(1)});
      }
      for(const cam of views){
        const draw=i=>window.b01.streetView({...cam,aspect:window.innerWidth/window.innerHeight,
          eye:cam.eye.map((x,j)=>j?x:x+.8*i/frames),
          time:cam.time+2.5*i/frames,pixels:true,resetHistory:i===-24});
        for(let i=-24;i<0;i++){await paint();draw(i);}
        await paint();
        const elapsed=[],submission=[];
        let start=performance.now();
        for(let i=0;i<frames;i++){
          draw(i);
          submission.push(performance.now()-start);
          await paint();
          const end=performance.now();
          elapsed.push(end-start);
          start=end;
        }
        const {render,memory,post}=window.b01.snapshot();
        const total=elapsed.reduce((a,b)=>a+b);
        result.push({id:cam.id,fps:+(1000*frames/total).toFixed(1),
          p50:percentile(elapsed,.5),p95:percentile(elapsed,.95),p99:percentile(elapsed,.99),
          cpuMedianMs:percentile(submission,.5),calls:render.drawCalls??render.calls,triangles:render.triangles,
          memory,post});
      }
      return {stats:result,cold};
    },{views,frames});
    assert.deepEqual(errors,[]);
    assert.ok(stats.every(row=>row.fps>0&&row.calls>0&&row.triangles>0));
    console.table(stats.map(({memory:_memory,post:_post,...row})=>row));
    return {...meta,cold,stats};
  }finally{await page.close();}
}

const server=await preview({configFile:false,base:'/orenburg_1913/',preview:{host:'127.0.0.1',port:4194}});
let browser;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
  const report={browser:browser.version(),frames,profiles:{}};
  for(const key of queue){
    const profile=profiles[key];
    console.log(key,profile);
    report.profiles[key]={...profile,...await measure(browser,server.resolvedUrls.local[0],profile)};
    if(process.env.B01_REPORT)writeFileSync(process.env.B01_REPORT,JSON.stringify(report,null,2)+'\n');
  }
}finally{await browser?.close();await server.close();}
