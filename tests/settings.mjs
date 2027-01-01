/* global document, window */
import assert from 'node:assert/strict';

export async function checkSettings(page) {
  const id=name=>page.locator('#'+name);
  const selected=async name=>{
    assert.equal(await id('tab-'+name).getAttribute('aria-selected'),'true');
    assert.ok(await id('settings-'+name).isVisible());
    assert.equal(await page.locator('#help [role=tabpanel]:visible').count(),1);
    assert.equal(await page.locator('#help [role=tab][tabindex="0"]').count(),1);
  };
  assert.ok(await id('help').isVisible());
  assert.equal(await page.locator('#look-button,#look-panel,#film-fullscreen,#film-look').count(),0);
  assert.equal(await page.locator('.toolbar [data-fullscreen]').count(),0);
  assert.equal(await page.locator('#help [role=tab]:visible').count(),4);
  await id('tab-graphics').click();
  await selected('graphics');
  await page.keyboard.press('ArrowRight');
  await selected('view');
  await id('view-hour').selectOption('morning');
  assert.equal(await id('walk-hour').getAttribute('data-period'),'morning');
  await id('view-hour').selectOption('day');
  await id('look-normal').click();
  assert.ok(await id('strength').isDisabled());
  await id('look-art').click();
  assert.ok(await id('strength').isEnabled());
  await id('arrow-walk').check();
  await id('tab-view').click();
  await page.keyboard.press('End');
  await selected('controls');
  assert.equal(await id('arrow-action').textContent(),'Ходьба');
  assert.equal(await page.locator('#settings-controls :is(input,select,button)').count(),0);
  await page.keyboard.press('ArrowLeft');
  await selected('audio');

  const channels={sound:53,guide:67,ambience:71,steps:37,voices:42,carriages:29};
  for(const [key,value] of Object.entries(channels)){
    const input=id(key+'-level');
    await input.fill(String(value));
    assert.equal(await input.getAttribute('aria-valuetext'),value+'%');
    assert.equal(await page.locator('output[for="'+key+'-level"]').textContent(),value+'%');
  }
  // Inspect real AudioParams after the ramps. Changing labels alone must fail.
  await page.waitForFunction(levels=>levels.every(level=>window.liveGains.some(node=>
    Math.abs(node.gain.value-level/100)<.001)),Object.values(channels));
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('b01:volumes'))),channels);
  await id('street-enabled').uncheck();
  assert.equal(await id('sound-button').getAttribute('aria-pressed'),'false');
  await page.keyboard.press('m');
  assert.ok(await id('street-enabled').isChecked());
  await id('reset-levels').click();
  assert.equal(await id('sound-level').inputValue(),'68');
  for(const name of Object.keys(channels).slice(1))assert.equal(await id(name+'-level').inputValue(),'100');
  await id('tab-audio').click();
  await page.keyboard.press('Home');
  await selected('graphics');
  await page.keyboard.press('Escape');
  assert.ok(await id('help').isHidden());
  assert.equal(await page.evaluate(()=>document.activeElement.id),'scene');
  await id('help-button').click();
  await page.mouse.click(10,300);
  assert.ok(await id('help').isHidden());
  assert.equal(await page.evaluate(()=>document.pointerLockElement),null);
  console.log('Settings · tabs, look, camera, guide and street mix, live gains, shortcuts and focus OK');
}
