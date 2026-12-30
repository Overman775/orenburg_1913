// Reuse the original controls and their state on tablets and hybrid devices.
export function setupWalkMenu(el) {
  const touch=matchMedia('(pointer:coarse)');
  const menu=el['walk-menu'], hud=el['hud-switch'];
  const actions=['sound-button','fullscreen','walk-hour','look-button',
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
