// The keyboard and touch controls share one walker, including the route
// handoff. Camera cuts and loss of focus cancel a captured touch.
export function bindWalkOptions(el, walker, sync, redraw, canMove) {
  const view = walker.view;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const options = el['walk-options'];
  options.hidden = false;
  function preference(id, fallback) {
    const box = el[id];
    let saved;
    try { saved = localStorage.getItem('b01:' + id); } catch { /* browser policy */ }
    box.checked = saved === null || saved === undefined ? fallback : saved === 'true';
    box.addEventListener('change', () => {
      try { localStorage.setItem('b01:'+id, String(box.checked)); } catch { /* transient setting */ }
      setOptions();
    });
  }
  function setOptions() {
    view.bob = el['camera-bob'].checked;
    walker.arrowWalk = el['arrow-walk'].checked;
    el['arrow-action'].textContent = walker.arrowWalk ? 'Ходьба' : 'Осмотреться';
    redraw();
  }
  preference('camera-bob', !reduced.matches);
  preference('arrow-walk', false);
  reduced.addEventListener('change', e => {
    if (e.matches) { el['camera-bob'].checked = false; setOptions(); }
  });
  setOptions();
  if (!matchMedia('(any-pointer:coarse)').matches && !navigator.maxTouchPoints) return;

  const scene = el.scene, base = el['walk-stick'], thumb = base.querySelector('span');
  let finger, look, x, y;
  function release() {
    finger = undefined;
    walker.stick(0,0);
    thumb.style.transform = '';
  }
  function point(e) {
    const bounds = base.getBoundingClientRect();
    const radius = bounds.width * .34;
    if (!radius) { release(); return; }
    const dx = e.clientX - bounds.x - bounds.width * .5;
    const dy = e.clientY - bounds.y - bounds.height * .5;
    const length = Math.hypot(dx,dy);
    const fraction = Math.min(length/radius,1);
    const amount = Math.max(0,(fraction-.08)/.92);
    const u = dx/(length||1), v = dy/(length||1);
    thumb.style.transform = 'translate('+(u*radius*fraction)+'px,'+(v*radius*fraction)+'px)';
    walker.stick(u*amount,-v*amount);
    sync();
    redraw();
  }
  base.addEventListener('pointerdown',e=>{
    if (finger !== undefined || !canMove()) return;
    e.preventDefault();
    finger = e.pointerId;
    base.setPointerCapture(finger);
    point(e);
  });
  base.addEventListener('pointermove',e=>{ if(e.pointerId===finger) point(e); });
  scene.addEventListener('pointerdown',e=>{
    if (look !== undefined || e.pointerType !== 'touch' || !canMove() || !el.history.hidden) return;
    e.preventDefault();
    look = e.pointerId;
    x=e.clientX; y=e.clientY;
    scene.setPointerCapture(look);
  });
  scene.addEventListener('pointermove',e=>{
    if (look!==e.pointerId) return;
    walker.interrupt();
    walker.look((e.clientX-x)*1.45,(e.clientY-y)*1.45);
    x=e.clientX; y=e.clientY;
    sync();
    redraw();
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']){
    base.addEventListener(event,e=>{ if(e.pointerId===finger) release(); });
    scene.addEventListener(event,e=>{ if(e.pointerId===look) look=undefined; });
  }
  el['touch-crouch'].addEventListener('click',()=>{
    walker.key('KeyC',!walker.keys.has('KeyC'));
    sync();
    redraw();
  });
  function reset(){ release(); look=undefined; }
  window.addEventListener('blur',reset);
  document.addEventListener('visibilitychange',()=>{ if(document.hidden)reset(); });
  window.addEventListener('resize',reset);
  return reset;
}
