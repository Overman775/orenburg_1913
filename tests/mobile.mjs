/* global window, document */
import assert from 'node:assert/strict';

// Chromium touch emulation against the production entry, with no QA camera
// overrides. The arrow on the live street plan reports position and heading.
export async function checkMobile(browser,url,observeAudio) {
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,
    hasTouch:true,isMobile:true,locale:'ru-RU'});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  const id=name=>page.locator('#'+name);
  const tap=name=>id(name).tap();
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints});
  const pose=()=>page.locator('#street-map .traveller').evaluate(node=>
    node.getAttribute('transform').match(/-?[\d.]+/g).map(Number));
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const inside=async(name)=>{
    await id(name).waitFor({state:'visible'});
    const box=await id(name).boundingBox();
    const {width,height}=page.viewportSize();
    const [top,right,bottom,left]=width<height?[44,0,32,0]:[0,44,21,44];
    assert.ok(box && box.x>=left && box.y>=top && box.x+box.width<=width-right+.1 &&
      box.y+box.height<=height-bottom+.1,name+' overlaps a safe area '+JSON.stringify(box));
    return box;
  };
  async function swipe(x,y,dx,dy) {
    const finger={x,y,id:7};
    await touch('Start',finger);
    for(let i=1;i<=9;i++)await touch('Move',{...finger,x:x+dx*i/9,y:y+dy*i/9});
    await touch('End');
  }
  async function twoThumbs(cancel) {
    const stick=await inside('walk-stick');
    const {width,height}=page.viewportSize();
    const a={x:stick.x+stick.width/2,y:stick.y+stick.height/2,id:1};
    const b={x:width*.72,y:height*.65,id:2};
    const forward={...a,y:a.y-44};
    const start=await pose();
    await touch('Start',a);
    await touch('Start',a,b);
    for(let j=1;j<=5;j++)await touch('Move',forward,{...b,x:b.x-19*j,y:b.y+2*j});
    await page.waitForTimeout(370);
    const moving=await pose();
    assert.ok(distance(start,moving)>.22,'No movement with two fingers');
    assert.ok(Math.abs(start[2]-moving[2])>10,'No simultaneous turn');
    await touch(cancel?'Cancel':'End');
    await page.waitForTimeout(380);
    const end=await pose();
    await page.waitForTimeout(260);
    assert.ok(distance(end,await pose())<.045,'Movement stuck after touch');
    assert.equal(await id('walk-stick').evaluate(n=>n.classList.contains('held')),false);
    assert.equal(await page.evaluate(()=>document.pointerLockElement),null);
  }
  // Use a deterministic sentinel here. OS power policy varies across CI hosts.
  await page.addInitScript(()=>{
    window.screenLocks=0;
    Object.defineProperty(navigator,'wakeLock',{value:{async request(type){
      if(type!=='screen')throw new Error(type);
      const lock=new EventTarget();
      window.screenLocks++;
      lock.release=async()=>{
        if(lock.released)return;
        lock.released=true;
        window.screenLocks--;
        lock.dispatchEvent(new Event('release'));
      };
      return lock;
    }}});
  });
  const locks=async count=>page.waitForFunction(n=>window.screenLocks===n,count);
  await observeAudio(page);
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('#viewer[data-ready]').waitFor({state:'attached',timeout:180000});
  assert.equal(await id('viewer').getAttribute('data-ready'),'true');
  await page.addStyleTag({content:`
    @media(orientation:portrait){:root {--safe-t:44px;--safe-b:32px;}}
    @media(orientation:landscape){:root {--safe-l:44px;--safe-r:44px;--safe-b:21px;}}`});
  await locks(0);
  for(const [width,height] of [[320,568],[844,390],[390,844]]){
    await page.setViewportSize({width,height});
    const site=await inside('author-site'),repo=await inside('project-github');
    assert.ok(repo.width>=44&&repo.height>=44&&site.x+site.width<repo.x);
    assert.equal(width-repo.x-repo.width,width>height?56:12);
    assert.equal(height-repo.y-repo.height,width>height?31:42);
    const choices=await inside('choices');
    assert.ok(choices.y+choices.height<repo.y);
  }
  await inside('intro-fullscreen');
  await tap('intro-sound');
  await tap('choose-walk');
  await id('street-map').waitFor();
  assert.equal(await page.evaluate(()=>window.audioCheck.live),0,'Muted entry must stay silent');
  assert.equal(await id('navigation-hint').isVisible(),false);
  assert.equal(await id('touch-crouch').count(),0);
  await locks(0);
  const map=await inside('street-map'), gear=await inside('help-button');
  assert.ok(map.x+map.width<gear.x && Math.abs(map.y-gear.y)<2 && map.height<=50);
  assert.equal(await page.locator('#street-map .chart-paper').isVisible(),false);
  const hint=await inside('touch-tip'), base=await inside('walk-stick');
  assert.ok(hint.y>base.y+base.height && 844-hint.y-hint.height<=50);
  await swipe(201,459,171,0);
  await id('place-prompt').waitFor();
  const tip=await inside('place-prompt');
  assert.ok(tip.y>base.y+base.height && 844-tip.y-tip.height<=50);
  assert.equal(await id('touch-tip').isVisible(),false);
  await tap('place-prompt');
  await inside('place-card');
  assert.equal(await page.evaluate(()=>window.audioCheck.starts),0);
  await tap('place-close');
  // The very first tap after a fast pan must activate the control.
  await swipe(340,459,-171,0);
  await inside('sound-button');
  await tap('sound-button');
  await page.waitForFunction(()=>window.audioCheck.starts>0);
  await tap('help-button');
  await inside('help');
  await inside('settings-walk');
  assert.equal(await id('walk-stick').isVisible(),false);
  await tap('tab-controls');
  assert.equal(await page.locator('#settings-controls .keys:visible').count(),0);
  assert.ok(await page.locator('#settings-controls .walk-keys.gestures').isVisible());
  await tap('tab-audio');
  assert.ok(await id('street-enabled').isChecked());
  await tap('street-enabled');
  assert.equal(await id('sound-button').getAttribute('aria-pressed'),'false');
  await tap('street-enabled');
  for(const [width,height] of [[320,568],[360,640],[390,844]]) {
    await page.setViewportSize({width,height});
    for(const name of ['graphics','view','audio','controls','walk']) {
      await tap('tab-'+name);
      await inside('help');
      await inside('tab-controls');
      assert.ok(await id('settings-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
  }
  await tap('fullscreen');
  await page.waitForFunction(()=>document.fullscreenElement?.id==='viewer');
  await tap('fullscreen');
  await page.waitForFunction(()=>!document.fullscreenElement);
  await tap('walk-hour');
  await inside('hour-panel');
  await page.locator('#hour-panel [data-hour=morning]').tap();
  await id('street-map').waitFor();
  await tap('street-map');
  await inside('large-plan');
  const chart=page.locator('#large-plan .chart-paper');
  const marker=page.locator('#large-plan .traveller');
  const chartBox=await chart.boundingBox(),arrow=await marker.boundingBox();
  assert.ok(arrow.x>=chartBox.x && arrow.x+arrow.width<=chartBox.x+chartBox.width);
  assert.equal(await marker.getAttribute('transform'),await page.locator('#street-map .traveller').getAttribute('transform'));
  const before=await pose();
  await swipe(296,235,-198,0);
  await page.waitForFunction(()=>document.querySelector('#large-plan .chart-paper').scrollLeft>50);
  await tap('plan-zoom');
  assert.equal(await chart.evaluate(n=>n.scrollWidth),await chart.evaluate(n=>n.clientWidth));
  await swipe(245,635,0,-233);
  await page.waitForFunction(()=>document.querySelector('#large-plan').scrollTop>0);
  await tap('plan-locate');
  assert.equal(await id('large-plan').evaluate(n=>n.scrollTop),0);
  assert.ok(await chart.evaluate(n=>n.scrollWidth>n.clientWidth && n.scrollLeft===0));
  assert.deepEqual(await pose(),before,'Map gestures must not move the camera');
  await tap('plan-close');
  await id('street-map').waitFor();
  await twoThumbs(true);
  await page.setViewportSize({width:844,height:390});
  await id('walk-stick').waitFor();
  await locks(1);
  const wide=await inside('touch-tip'), ring=await inside('walk-stick');
  assert.ok(ring.x+ring.width<wide.x);
  await twoThumbs(false);
  await tap('street-map');
  await inside('large-plan');
  await inside('plan-close');
  await page.locator('[data-waypoint="garden"]').tap();
  await id('street-map').waitFor();
  await inside('plan-note');
  assert.match(await id('plan-note').textContent(),/Сад · \d+ м/);
  await tap('help-button');
  await inside('help');
  // A tap during inertial scrolling stops the scroll instead of opening the tour.
  await tap('tab-audio');
  await id('settings-body').evaluate(menu=>{
    menu.addEventListener('scrollend',()=>{ window.menuSettled = true; },{once:true});
  });
  await swipe(626,280,0,-165);
  await page.waitForFunction(()=>window.menuSettled && document.getElementById('settings-body').scrollTop>0);
  await tap('tab-walk');
  assert.equal(await id('settings-body').evaluate(menu=>menu.scrollTop),0);
  assert.equal((await id('movie-button').innerText()).trim(),'Экскурсия');
  assert.equal(await id('movie-button').getAttribute('aria-label'),'Экскурсия');
  await tap('movie-button');
  await inside('film-settings');
  await tap('film-settings');
  await inside('fullscreen');
  await tap('tab-view');
  assert.ok(await id('walk-options').isHidden());
  await page.locator('[data-close=help]').tap();
  if(await id('film-narration').getAttribute('aria-pressed')!=='true')await tap('film-narration');
  await tap('film-next');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#cinema.idle #guide-card:not([hidden])').waitFor();
  await locks(1);
  for(const [width,height] of [[390,844],[430,932],[360,640],[320,568]]){
    await page.setViewportSize({width,height});
    const card=await inside('guide-card');
    assert.equal(card.x,12);
    assert.equal(width-card.x-card.width,12);
    assert.ok(Math.abs(height-32-card.y-card.height-12)<.1,'Tour caption above safe bottom');
    await inside('guide-read');
  }
  await page.touchscreen.tap(155,140);
  await tap('film-play');
  await locks(0);
  const button=await inside('take-over'),card=await inside('guide-card');
  assert.ok(button.y+button.height<card.y);
  await tap('film-hour');
  const clock=await inside('hour-panel'),time=await inside('film-clock'),home=await inside('film-home');
  assert.ok(home.y+home.height<clock.y && clock.y+clock.height<time.y);
  await tap('film-hour');
  await tap('film-play');
  await locks(1);
  await page.setViewportSize({width:844,height:390});
  await id('guide-read').waitFor();
  await tap('guide-read');
  await inside('place-card');
  await locks(0);
  await tap('place-close');
  await locks(1);
  await tap('take-over');
  await id('walk-stick').waitFor();
  await locks(1);
  await page.setViewportSize({width:390,height:844});
  await locks(0);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Chrome touch emulation · portrait, landscape, safe areas, simultaneous gestures, cancel, map, menu, silent entry, fullscreen, tour captions and wake lock lifecycle OK');
}
