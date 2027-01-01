/* global document, HTMLCanvasElement */
import assert from 'node:assert/strict';

export async function checkWebGL(browser,url){
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{
    if(m.type()==='error'||/INVALID_|GL_INVALID|shader error/i.test(m.text()))errors.push(m.text());
  });
  page.on('request',r=>requests.push(r.url()));
  try{
    await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const viewer=page.locator('#viewer');
    await page.locator('#viewer[data-ready]').waitFor({state:'attached',timeout:120000});
    assert.equal(await viewer.getAttribute('data-ready'),'true',errors.join('\n')+await page.locator('#loading').innerText());
    assert.equal(await viewer.getAttribute('data-renderer'),'webgl2');
    assert.ok(!requests.some(path=>path.includes('diagnostics-')||path.includes('three-gpu')||path.includes('wings.bin')));
    await page.locator('#choose-film').click();
    await page.locator('#film-home').click();
    await page.locator('#choose-walk').click();
    await page.locator('#street-map').waitFor();
    await page.locator('#help-button').click();
    await page.locator('#tab-view').click();
    assert.ok(await page.locator('#image-style').isHidden());
    assert.ok(await page.locator('#camera-bob').isVisible());
    assert.ok(await page.locator('#view-hour').isVisible());
    await page.keyboard.press('Escape');
    for(const period of ['day','evening','night','morning']){
      await page.waitForFunction(hour=>document.querySelector('#walk-hour').dataset.period===hour,period);
      await page.keyboard.press('t');
    }
    assert.equal(await viewer.getAttribute('data-ready'),'true');
    await page.keyboard.down('w');
    await page.waitForFunction(start=>document.querySelector('#street-map .traveller')
      .getAttribute('transform')!==start,await page.locator('#street-map .traveller').getAttribute('transform'));
    await page.keyboard.up('w');
    assert.deepEqual(errors,[]);
    console.log('WebGL 2 · automatic fallback, film, walk and lighting OK');
  }finally{await page.close();}

  // A browser may expose navigator.gpu while denying access to hardware.
  const denied=await browser.newPage();
  try{
    await denied.addInitScript(()=>{
      Object.defineProperty(navigator,'gpu',{value:{requestAdapter:async()=>null}});
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(kind,...args){
        return kind==='webgl2'?null:get.call(this,kind,...args);
      };
    });
    await denied.goto(url,{waitUntil:'domcontentloaded'});
    await denied.locator('#viewer[data-renderer=webgl2][data-ready=error] #retry').waitFor();
    assert.match(await denied.locator('#loading-detail').innerText(),/WebGPU.*WebGL 2/);
  }finally{await denied.close();}
}
