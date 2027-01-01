// A single modal belongs to both the walk and the tour. Keeping the controls
// mounted preserves the mix and any unapplied graphics choices between tabs.
export function installSettings(el, dismiss) {
  const dialog=el.help, body=el['settings-body'];
  const tabs=[...dialog.querySelectorAll('[role=tab]')];
  const coarse=matchMedia('(pointer:coarse)');
  const film=()=>el.viewer.dataset.mode==='film';
  let current=el['tab-graphics'];

  function activate(tab, focus=true) {
    current=tab;
    for (const item of tabs) {
      const on=item===tab;
      item.setAttribute('aria-selected',String(on));
      item.tabIndex=on ? 0 : -1;
      el[item.getAttribute('aria-controls')].hidden=!on;
    }
    body.scrollTop=0;
    if (focus) tab.focus({preventScroll:true});
  }

  function layout(opening=false) {
    const walkMenu=coarse.matches && !film();
    el['tab-walk'].hidden=!walkMenu;
    el['tab-view'].hidden=el['view-time'].hidden &&
      (film() || el['walk-options'].hidden);
    if (opening && walkMenu) current=el['tab-walk'];
    if (current.hidden) current=el['tab-graphics'];
    activate(current,!opening);
  }

  for (const tab of tabs) {
    tab.addEventListener('click',()=>activate(tab));
    tab.addEventListener('keydown',event=>{
      const visible=tabs.filter(item=>!item.hidden);
      const n=visible.length, i=visible.indexOf(tab);
      const next={ArrowRight:(i+1)%n, ArrowLeft:(i+n-1)%n, Home:0, End:n-1}[event.key];
      if (next===undefined || event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      activate(visible[next]);
    });
  }
  coarse.addEventListener('change',()=>{ if (dialog.open) layout(); });
  dialog.addEventListener('cancel',event=>{ event.preventDefault(); dismiss(); });
  dialog.addEventListener('click',event=>{
    if (event.target!==dialog) return;
    const {left,right,top,bottom}=dialog.getBoundingClientRect();
    if (event.clientX<left || event.clientX>right || event.clientY<top || event.clientY>bottom) dismiss();
  });

  return function setOpen(open) {
    if (open===dialog.open) return;
    for (const button of [el['help-button'],el['film-settings']]) {
      button.setAttribute('aria-expanded',String(open));
    }
    if (open) {
      layout(true);
      dialog.hidden=false;
      dialog.showModal();
      current.focus({preventScroll:true});
    } else {
      dialog.close();
      dialog.hidden=true;
    }
  };
}
