// Reuse the original controls and their state on tablets and hybrid devices.
export function setupWalkMenu(el) {
  const touch=matchMedia('(pointer:coarse)');
  const menu=el['walk-menu'], hud=el['hud-switch'];
  const actions=['walk-hour',
    'route-button','history-button','movie-button','home-button','hud-switch','walk-button'];
  const anchors=actions.map(id=>{
    const node=el[id], anchor=document.createComment(id);
    node.before(anchor);
    return {node,anchor};
  });
  function placeHud(){
    if(touch.matches){
      if(el.viewer.classList.contains('hud-off')) el['walk-bar'].append(hud);
      else menu.insertBefore(hud,el['walk-button']);
    }
  }
  function layout(){
    for(const {node,anchor} of anchors){
      if(touch.matches)menu.append(node);
      else anchor.after(node);
    }
    placeHud();
  }
  layout();
  touch.addEventListener('change',layout);
  return placeHud;
}

// The tour can run unattended in either orientation. Walking needs the
// screen held only on a landscape touch display.
export function setupScreenWakeLock(el) {
  const locks=navigator.wakeLock;
  if(!locks?.request)return;
  const wide=matchMedia('(pointer:coarse) and (orientation:landscape)');
  const play=el['film-play'];
  let current=null, away=false;
  function needed(){
    if(away || document.visibilityState!=='visible')return false;
    const mode=el.viewer.dataset.mode;
    return mode==='film' ? play.dataset.state==='playing' : mode==='walk' && wide.matches;
  }
  async function sync(){
    if(!needed()){
      const lock=current?.lock;
      current=null;
      if(lock)await lock.release().catch(()=>{});
      return;
    }
    if(current)return;
    // A late response from an earlier session must not replace a newer lock.
    const session={};
    current=session;
    const clear=()=>{if(current===session)current=null;};
    try{
      const lock=await locks.request('screen');
      if(current!==session || !needed() || lock.released){
        clear();
        await lock.release();
        return;
      }
      session.lock=lock;
      lock.addEventListener('release',clear,{once:true});
    }catch{
      // A refusal (for example, in battery saver mode) must not interrupt playback.
      clear();
    }
  }
  const changes=new MutationObserver(sync);
  changes.observe(el.viewer,{attributes:true,attributeFilter:['data-mode']});
  changes.observe(play,{attributes:true,attributeFilter:['data-state']});
  wide.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',()=>{away=true;sync();});
  window.addEventListener('pageshow',()=>{away=false;sync();});
  sync();
}

export function setupFullscreen(el,release) {
  const root=el.viewer, notice=el['screen-message'];
  const buttons=[...root.querySelectorAll('[data-fullscreen]')];
  const current=()=>document.fullscreenElement || document.webkitFullscreenElement;
  let hide;
  function sync(){
    release();
    const active=Boolean(current());
    const label=active?'Выйти из полноэкранного режима':'Во весь экран';
    for(const button of buttons){
      button.title=label;
      button.setAttribute('aria-label',label);
      button.setAttribute('aria-pressed',String(active));
      button.querySelector('use').setAttribute('href',active?'#i-shrink':'#i-expand');
      const caption=button.querySelector('span');
      if(caption)caption.textContent=active?'Свернуть':label;
    }
    notice.hidden=true;
  }
  function unavailable(){
    sync();
    notice.textContent=current()?'Для выхода используйте команду браузера.':
      'Браузер не разрешил полный экран. Прогулка доступна в этом окне.';
    // A modal and its backdrop sit above notices in the viewer.
    (el.help.open ? el.help : root).append(notice);
    notice.hidden=false;
    clearTimeout(hide);
    hide=setTimeout(()=>{notice.hidden=true;},4500);
  }
  async function toggle(){
    const active=current();
    const request=root.requestFullscreen || root.webkitRequestFullscreen;
    const exit=document.exitFullscreen || document.webkitExitFullscreen;
    const enabled=document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
    if(active ? !exit : !request || enabled===false)return unavailable();
    try{
      if(active) await exit.call(document);
      else await request.call(root);
      sync();
    }catch{unavailable();}
  }
  root.addEventListener('pointerdown',()=>{notice.hidden=true;});
  for(const button of buttons)button.addEventListener('click',toggle);
  for(const name of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(name,sync);
  for(const name of ['fullscreenerror','webkitfullscreenerror'])document.addEventListener(name,unavailable);
  sync();
  return toggle;
}
