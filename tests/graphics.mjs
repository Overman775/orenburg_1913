/* global document */
// Real, non-QA entry. Verify that the preference and the timing record
// survive an actual reload, and do not lose the walking position.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const service=await preview({configFile:false,base:'/orenburg_1913/',preview:{host:'127.0.0.1',port:4188}});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
const output=process.env.B01_CAPTURE;
if(output)mkdirSync(output,{recursive:true});

async function exercise(mobile){
  const options=mobile?{viewport:{width:390,height:844},deviceScaleFactor:2.5,isMobile:true,hasTouch:true}:
    {viewport:{width:1280,height:720}};
  const page=await browser.newPage({...options,locale:'ru-RU'});
  const id=name=>page.locator('#'+name),errors=[];
  const pose=()=>page.locator('#street-map .traveller').evaluate(node=>node.getAttribute('transform').match(/-?[\d.]+/g).map(Number));
  const records=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('b01:calibration:'))
    .map(k=>JSON.parse(localStorage.getItem(k))).sort((a,b)=>b.at-a.at));
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error'||/INVALID_|validation error/i.test(msg.text()))errors.push(msg.text().slice(0,400));});
  page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url());});
  const capture=async name=>{
    if(output)await page.screenshot({path:join(output,(mobile?'touch':'pc')+'-'+name+'.jpg'),quality:94,scale:'css'});
  };
  async function ready(label){
    await page.locator('#viewer[data-ready]').waitFor({state:'attached',timeout:150000});
    assert.equal(await id('viewer').getAttribute('data-ready'),'true',errors.join('\n'));
    await id('street-map').waitFor();
    const text=await id('quality-status').textContent();
    const canvas=await id('scene').evaluate(c=>[c.width,c.height]);
    console.log(label,text,canvas.join('×'));
    return text;
  }
  async function panel(){
    await id('help-button').click();
    await id('tab-graphics').click();
    await id('graphics').scrollIntoViewIfNeeded();
    assert.equal(await id('quality').locator('option').count(),6);
    assert.ok(await id('help').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  }
  async function change(button,label){
    await Promise.all([page.waitForEvent('domcontentloaded',{timeout:150000}),id(button).click()]);
    return ready(label);
  }
  try{
    if(mobile){
      await page.addInitScript(()=>{
        Object.defineProperty(navigator,'deviceMemory',{value:2,configurable:true});
        Object.defineProperty(navigator,'hardwareConcurrency',{value:4,configurable:true});
      });
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    }
    const url=service.resolvedUrls.local[0]+'?mode=walk'+(mobile?'&renderer=webgl2':'');
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const status=await ready(mobile?'touch 4× CPU':'pc');
    const [initial]=await records();
    assert.ok(initial?.samples.length===3 && initial.cost>0 && initial.frames>=9);
    assert.ok(status.includes('Авто')&&status.includes('мс'));
    if(mobile){
      assert.ok(['minimal','low'].includes(initial.tier));
      assert.ok(status.includes('30 кадров'));
      assert.equal(await id('viewer').getAttribute('data-renderer'),'webgl2');
      assert.ok(await page.evaluate(()=>performance.getEntriesByType('resource').some(x=>x.name.includes('/compact/people/'))));
    }
    await panel();
    await capture('graphics');
    if(mobile){
      // Even a narrow screen must keep the last action reachable.
      await id('power-save').check();
      await id('apply-quality').scrollIntoViewIfNeeded();
      const box=await id('apply-quality').boundingBox();
      assert.ok(box.x>=0 && box.x+box.width<=390 && box.y+box.height<=844);
      assert.ok(await id('frame-limit').isDisabled() && await id('quality').isDisabled());
      await capture('power');
      return;
    }
    await id('tab-audio').click();
    await id('guide-level').fill('41');
    await id('steps-level').fill('18');
    await id('tab-view').click();
    await id('camera-bob').uncheck();
    await id('arrow-walk').check();
    await page.reload({waitUntil:'domcontentloaded'});
    await ready('cached');
    assert.equal((await records())[0].at,initial.at);
    assert.equal(await id('guide-level').inputValue(),'41');
    assert.equal(await id('steps-level').inputValue(),'18');
    assert.ok(!await id('camera-bob').isChecked() && await id('arrow-walk').isChecked());
    await page.keyboard.down('w');
    await page.waitForTimeout(550);
    await page.keyboard.up('w');
    await page.waitForTimeout(300);
    const before=await pose();
    await panel();
    await id('quality').selectOption('minimal');
    await id('frame-limit').selectOption('30');
    assert.ok((await change('apply-quality','manual')).includes('Минимальное'));
    const after=await pose();
    assert.ok(Math.hypot(before[0]-after[0],before[1]-after[1])<.3,'position changed');
    assert.ok(await id('scene').evaluate(c=>c.width*c.height<=960*540+960));
    await panel();
    await id('power-save').check();
    const power=await change('apply-quality','battery');
    assert.ok(power.includes('30 кадров')&&/Низкое|Минимальное/.test(power));
    await panel();
    assert.ok(await id('power-save').isChecked());
    await id('power-save').uncheck();
    await id('frame-limit').selectOption('auto');
    const tested=await change('retest-quality','new test');
    assert.ok(tested.includes('Авто'));
    assert.equal(new URL(page.url()).searchParams.has('benchmark'),false);
    const [last]=await records();
    assert.ok(last.at>initial.at && last.samples.length===3);
    await panel();
    await id('performance-switch').click();
    await page.keyboard.press('Escape');
    await id('performance-panel').waitFor();
    await page.waitForFunction(()=>document.querySelector('#framerate').textContent.includes('FPS'));
    await capture('retest');
    // Changing a graphics preset in the tour should restore the same stop,
    // wait for Play and retain the independent street and guide switches.
    await id('sound-button').click();
    await id('movie-button').click();
    await id('film-play').click();
    await id('film-next').click();
    const stop=Number(await id('film-time').inputValue());
    assert.ok(stop>0);
    await id('film-settings').click();
    await id('tab-graphics').click();
    await id('quality').selectOption('balanced');
    await Promise.all([page.waitForEvent('domcontentloaded',{timeout:150000}),id('apply-quality').click()]);
    await page.locator('#viewer[data-ready=true][data-mode=film]').waitFor({timeout:150000});
    assert.equal(await id('film-play').getAttribute('data-state'),'paused');
    assert.ok(Math.abs(Number(await id('film-time').inputValue())-stop)<.1);
    for(const button of ['film-sound','film-narration'])assert.equal(await id(button).getAttribute('aria-pressed'),'true');
    await id('film-play').click();
    await page.waitForFunction(t=>document.querySelector('#film-time').valueAsNumber>t+.2,stop);
    console.log('Volume, walk preferences and tour position restored');
  }catch(e){
    await capture('error');
    throw e;
  }finally{
    await page.close();
    assert.deepEqual(errors,[]);
  }
}
// Simulate a partial deployment of optional maps. Renderer and movement
// must remain usable, including on machines without compressed formats.
async function fallback(){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const blocked=[],recovered=[],errors=[];
  const optional=/\.(ktx2)($|\?)|\/compact\/sections\.bin|\/light116\/sky-small\.webp/;
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',res=>{
    if(/\/compact\/finish\/.*\.webp/.test(res.url())&&res.ok())recovered.push(res.url());
    if(!res.ok()&&!optional.test(res.url())&&res.status()>=400)errors.push(res.url());
  });
  await page.route(optional,route=>{
    blocked.push(route.request().url());
    return route.fulfill({status:503,body:''});
  });
  try{
    const params='?qa=1&clean=1&manualFrames=1&skinCull=1&splitShadow=1&renderer=webgl2&quality=minimal';
    await page.goto(service.resolvedUrls.local[0]+params);
    const viewer=page.locator('#viewer[data-ready]');
    await viewer.waitFor({state:'attached',timeout:120000});
    assert.equal(await viewer.getAttribute('data-ready'),'true',errors.join('\n'));
    const stats=await page.evaluate(()=>{
      const api=globalThis.b01;
      api.streetAt(39);
      const {buffer,render,streetBatches}=api.snapshot();
      return {buffer,triangles:render.triangles,segments:streetBatches.detail?.segments??0};
    });
    assert.equal(stats.buffer.width,390);
    assert.equal(stats.buffer.height,844);
    assert.ok(stats.triangles>0);
    assert.equal(stats.segments,0);
    assert.ok(blocked.some(url=>url.includes('sections.bin')) && blocked.some(url=>url.includes('sky-small')));
    assert.equal(new Set(recovered).size,7);
    assert.deepEqual(errors,[]);
    console.log('WebGL 2 · 7 WebP, standard light and full street geometry OK');
  }finally{await page.close();}
}
try{
  const only=process.argv.slice(2);
  if(!only.length||only.includes('--desktop'))await exercise(false);
  if(!only.length||only.includes('--touch'))await exercise(true);
  if(!only.length||only.includes('--fallback'))await fallback();
}finally{await browser.close();await service.close();}
