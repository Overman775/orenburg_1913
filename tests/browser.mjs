/* global window, document, OfflineAudioContext, AudioContext, AudioBufferSourceNode, MutationObserver */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {checkWebGL} from './webgl.mjs';
import {checkSettings} from './settings.mjs';
import {checkMobile} from './mobile.mjs';
import lengths from '../src/guide-times105.json' with {type:'json'};

// Exercise the built site under the same subdirectory as GitHub Pages.
const external = process.env.ORENBURG_TEST_URL;
const server = external ? null : await preview({
  configFile: false, base: '/orenburg_1913/',
  preview: {host: '127.0.0.1', port: 4183, strictPort: false},
});
const url = external || server.resolvedUrls.local[0];
const errors = [];
const paths = new Set();
let browser;

async function observeAudio(page){
  // Observe the native Web Audio calls without changing autoplay policy.
  await page.addInitScript(()=>{
    const stats=window.audioCheck={decoded:0,live:0,starts:0,whenReady:0};
    const decode=OfflineAudioContext.prototype.decodeAudioData;
    OfflineAudioContext.prototype.decodeAudioData=async function(...args){
      const clip=await decode.apply(this,args);
      if(clip.duration>0)stats.decoded++;
      return clip;
    };
    window.liveGains=[];
    window.AudioContext=class extends AudioContext{
      constructor(...args){super(...args);stats.live++;}
      createGain(){
        const gain=super.createGain();
        window.liveGains.push(gain);
        return gain;
      }
    };
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      stats.starts++;
      return start.apply(this,args);
    };
    document.addEventListener('DOMContentLoaded',()=>{
      const progress=document.querySelector('#load-progress');
      new MutationObserver(()=>{
        if(progress.value===1)stats.whenReady=stats.decoded;
      }).observe(progress,{attributes:true,attributeFilter:['value']});
    });
  });
}

try {
  browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome', headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:900},locale:'ru-RU'});
  page.setDefaultTimeout(20000);
  const el = id => page.locator('#' + id);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type()==='error') errors.push(m.text().slice(0,240)); });
  page.on('response', r => { if (r.status()>=400) errors.push(r.status()+' '+r.url()); });
  page.on('request', r => {
    if (/^(blob|data):/.test(r.url())) return;
    if (!r.url().startsWith(url)) errors.push('Outside site: '+r.url());
    else {
      const path=r.url().slice(url.length);
      paths.add(path.startsWith('project.json?') ? path : path.split('?')[0]);
    }
  });
  const requests=[];
  page.on('request', r=>{if(r.url().startsWith(url+'sounds/'))requests.push(r.url().slice(url.length));});
  await observeAudio(page);
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  assert.ok(await page.evaluate(()=>Boolean(navigator.gpu)), 'WebGPU unavailable in Chrome');
  await page.locator('#viewer[data-ready]').waitFor({state:'attached',timeout:180000});
  assert.equal(await el('viewer').getAttribute('data-ready'),'true', (await page.locator('body').innerText()).slice(0,500));
  assert.equal(await el('viewer').getAttribute('data-renderer'),'webgpu');
  assert.equal(await el('project-github').getAttribute('href'),'https://github.com/Overman775/orenburg_1913');
  assert.equal(await el('author-site').getAttribute('href'),'https://alexeyzdorovykh.ru/');
  const repo=await el('project-github').boundingBox(),foot=await page.locator('.cover-foot').boundingBox();
  assert.ok(Math.abs(repo.x+repo.width-foot.x-foot.width)<1 && Math.abs(repo.y+repo.height-foot.y-foot.height)<1,
    'GitHub should be in the bottom right corner of the cover');
  assert.ok(![...paths].some(path=>path.includes('diagnostics-')), 'QA bundle loaded on public entry');
  const manifest=readFileSync(new URL('../public/project.json',import.meta.url));
  const project=JSON.parse(manifest);
  const rev=createHash('sha256').update(manifest).digest('hex').slice(0,16);
  for (const file of ['project.json?rev='+rev,'life/ride099.bin','front109/architecture.bin','shop114/display.bin']) {
    assert.ok(paths.has(file), file);
  }
  const profile=project.profiles[project.defaultProfile];
  for (const folder of [profile.cast,profile.walk]) {
    const {span,size}=profile.streams[folder];
    for (let i=0; i*span<size; i++) {
      const file=folder.slice(2)+String(i).padStart(2,'0')+'.bin';
      assert.ok(paths.has(file), file);
    }
  }
  const clips=['steps.wav','street.mp3','people.wav','carriage.mp3?v=115','murmur115.mp3','city111.mp3',
    ...Object.keys(lengths).map(id=>'guide/'+id+'.mp3')].map(f=>'sounds/'+f).sort();
  assert.deepEqual(requests.slice().sort(),clips);
  assert.deepEqual(await page.evaluate(()=>window.audioCheck),{decoded:clips.length,live:0,starts:0,whenReady:clips.length});
  assert.equal(await el('load-percent').innerText(),'100%');
  await page.evaluate(()=>{Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true});});
  await el('intro-fullscreen').click();
  await el('screen-message').waitFor();
  assert.equal(await el('intro-fullscreen').getAttribute('aria-pressed'),'false');
  await page.evaluate(()=>delete document.fullscreenEnabled);
  await el('intro-fullscreen').click();
  await page.waitForFunction(()=>document.fullscreenElement?.id==='viewer');
  await el('intro-fullscreen').click();
  await page.waitForFunction(()=>!document.fullscreenElement);
  await el('choose-film').click();
  await page.waitForFunction(()=>window.audioCheck.live===1 && window.audioCheck.starts>0);
  await el('guide-read').click();
  await el('place-card').waitFor();
  assert.ok((await el('place-name').innerText()).trim());
  if (process.env.ORENBURG_TEST_ALBUM==='1') {
    const image = page.locator('#place-album img').first();
    await image.waitFor();
    await image.evaluate(img => img.decode());
    assert.ok(await image.evaluate(img => img.naturalWidth > 0));
    assert.ok([...paths].some(p=>p.startsWith('album/')));
  } else {
    assert.ok(await page.locator('#place-album a[href^="https://"]').count()>0);
    assert.ok(![...paths].some(p=>p.startsWith('album/')));
  }
  assert.ok([...paths].some(p=>p.startsWith('sounds/guide/')), 'No guide audio loaded');
  await el('place-close').click();
  await el('film-settings').click();
  await el('tab-controls').click();
  assert.ok(await page.locator('#settings-controls .film-keys.keys').isVisible());
  assert.ok(await page.locator('#settings-controls .walk-keys.keys').isHidden());
  await el('tab-view').click();
  assert.ok(await el('camera-bob').isHidden());
  await page.keyboard.press('Escape');
  assert.equal(await el('viewer').getAttribute('data-mode'),'film');
  assert.ok(await el('help').isHidden());
  await el('film-home').click();
  await el('choose-walk').click();
  await el('street-map').waitFor();
  assert.ok(await el('navigation-hint').isVisible());
  assert.equal(await el('walk-stick').isVisible(),false);
  const needle=()=>page.locator('#street-map .traveller').getAttribute('transform');
  const initial=await needle();
  await page.keyboard.down('w');
  await page.waitForFunction(start=>document.querySelector('#street-map .traveller').getAttribute('transform').split(' rotate')[0]!==start.split(' rotate')[0],initial);
  await page.keyboard.up('w');
  await page.keyboard.press('f');
  await page.waitForFunction(()=>document.fullscreenElement?.id==='viewer');
  await el('help-button').click();
  await el('fullscreen').click();
  await page.waitForFunction(()=>!document.fullscreenElement);
  await checkSettings(page);
  await page.keyboard.press('n');
  await el('large-plan').waitFor();
  assert.equal(await page.locator('#large-plan [data-waypoint]').count(),11);
  await page.keyboard.press('Escape');
  await el('walk-hour').click();
  await page.locator('#hour-panel [data-hour=evening]').click();
  assert.equal(await el('walk-hour').getAttribute('data-period'),'evening');
  assert.deepEqual(requests.sort(),clips,'Prepared clips must not be fetched again');
  assert.deepEqual(errors,[]);
  console.log('WebGPU · 17 silent preloads, sound, film, sources, walk, fullscreen, 11 stops and lighting OK · '+url);
  await page.close();
  await checkMobile(browser,url,observeAudio);
  await checkWebGL(browser,url);
} catch(error) {
  if(errors.length) console.error(errors.slice(0,8));
  throw error;
} finally {
  await browser?.close();
  await server?.close();
}
