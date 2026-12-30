import { MOUSE_GAIN } from './walk-camera.js';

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
  // Each thumb owns its pointer until release, even when it crosses the
  // screen centre. UI and scroll gestures never become camera gestures.
  let move, look;
  function end(id) {
    const contact = move?.id===id ? move : look?.id===id ? look : null;
    if (!contact) return;
    if (contact===move) {
      move=null;
      walker.stick(0,0);
      if (!walker.path && !walker.keys.size) walker.velocity.set(0,0,0);
      thumb.style.transform=base.style.transform='';
      base.classList.remove('held');
    } else look=null;
    if (contact.node.hasPointerCapture(id)) contact.node.releasePointerCapture(id);
    redraw();
  }
  function reset(){
    if(move)end(move.id);
    if(look)end(look.id);
  }
  function steer(e) {
    const dx=e.clientX-move.x, dy=e.clientY-move.y;
    const length=Math.hypot(dx,dy);
    const fraction=Math.min(1,length/move.radius);
    const distance=Math.max(0,(fraction-.13)/.87);
    const u=dx/(length||1), v=dy/(length||1);
    const px=move.radius*fraction;
    thumb.style.transform='translate('+(u*px)+'px,'+(v*px)+'px)';
    const auto=Boolean(walker.path);
    walker.stick(u*distance,-v*distance);
    if(auto && !walker.path)sync();
    redraw();
  }
  function begin(e) {
    if(e.pointerType!=='touch')return;
    const node=e.target;
    if(node!==scene && node!==base){reset();return;}
    if(!canMove())return;
    const x=e.clientX, y=e.clientY, id=e.pointerId;
    const left=node===base || (x<innerWidth*.46 && y>innerHeight*.54);
    if(left ? move : look)return;
    e.preventDefault();
    node.setPointerCapture(id);
    if(left){
      const box=base.getBoundingClientRect();
      const cx=box.left+box.width/2, cy=box.top+box.height/2;
      if(!box.width){node.releasePointerCapture(id);return;}
      // The visible ring works from its centre. A drag beside it starts a
      // floating stick at rest, so a touch alone cannot send you running.
      move={node,id,x:node===base?cx:x,y:node===base?cy:y,radius:box.width*.34};
      // Preserve the screen and caption margins when starting near an edge.
      const offsetX=Math.max(0,move.x-cx);
      const offsetY=Math.min(0,move.y-cy);
      base.style.transform='translate('+offsetX+'px,'+offsetY+'px)';
      base.classList.add('held');
      steer(e);
    }else{
      const short=Math.max(330,Math.min(innerWidth,innerHeight,620));
      look={node,id,x,y,gain:Math.PI*.84/(short*MOUSE_GAIN),dragging:false};
    }
  }
  function drag(e) {
    if(e.pointerId!==look?.id && e.pointerId!==move?.id)return;
    if(!canMove()){reset();return;}
    if(e.pointerId===move?.id){steer(e);return;}
    const dx=e.clientX-look.x,dy=e.clientY-look.y;
    if(!look.dragging && Math.hypot(dx,dy)<3)return;
    look.dragging=true;
    if(walker.path){walker.interrupt();sync();}
    walker.look(dx*look.gain,dy*look.gain*.7);
    look.x=e.clientX;look.y=e.clientY;
    redraw();
  }
  window.addEventListener('pointerdown',begin,{capture:true,passive:false});
  for(const node of [base,scene]){
    // A fast swipe can leave the browser suppressing the next tap as if
    // it stopped a page fling. Consume touch gestures only on game surfaces.
    for(const name of ['touchstart','touchmove'])node.addEventListener(name,e=>{
      if(e.cancelable && canMove())e.preventDefault();
    },{passive:false});
    node.addEventListener('pointermove',drag);
    node.addEventListener('lostpointercapture',e=>end(e.pointerId));
    node.addEventListener('contextmenu',e=>{if(e.pointerType==='touch')e.preventDefault();});
  }
  for(const name of ['pointerup','pointercancel'])window.addEventListener(name,e=>end(e.pointerId),true);
  for(const name of ['blur','pagehide','resize'])window.addEventListener(name,reset);
  document.addEventListener('visibilitychange',reset);
  document.addEventListener('pointerlockchange',reset);
  return reset;
}
