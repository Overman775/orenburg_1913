import {hours,sequence} from './light-periods.js';

// Both modes share one clock and a separate lens panel. They live outside
// the 3D render, so lettering remains clear at any render scale.
export function installImageControls({el, state, storage, summer, hideDrawers, repaint, initialHour='day',setHour}){
  const panel=el['look-panel'], strength=el.strength;
  if(summer){
    el['summer-label'].hidden=false;
    el.summer.checked=summer.stats.enabled;
    el.summer.addEventListener('change',()=>{
      const enabled=summer.set(el.summer.checked);
      try{storage?.setItem('b01:summer',enabled?'1':'0');}catch{/* private window */}
      repaint();
    });
  }
  const normal=el['look-normal'], art=el['look-art'];
  const buttons=[el['look-button'],el['film-look']];
  const mode=()=>el.viewer.dataset.mode;
  let hour=initialHour;
  const clock=el['hour-panel'],triggers=[el['walk-hour'],el['film-hour']];
  const times=Array.from(clock.querySelectorAll('button[data-hour]'));
  const focusScene=()=>(mode()==='film'?el.cinema:el.scene).focus({preventScroll:true});
  const selected=()=>times.find(b=>b.dataset.hour===hour);
  function positionClock(){
    if(clock.hidden)return;
    const film=mode()==='film',button=triggers[film?1:0];
    const screen=el.viewer.getBoundingClientRect();
    // A touch portrait caption sits below the controls. Give it the actual
    // clock height before measuring the rail, so the first frame also fits.
    const reserve=film?parseFloat(getComputedStyle(clock).getPropertyValue('--reading-share'))||0:0;
    const right=screen.width*(1-reserve)-9;
    clock.style.maxWidth=(right-9)+'px';
    const height=clock.offsetHeight;
    if(film)el.cinema.style.setProperty('--clock-height',height+'px');
    const box=button.getBoundingClientRect();
    const top=film?Math.min(box.top,el['film-time'].getBoundingClientRect().top,el['film-clock'].getBoundingClientRect().top):box.top;
    const centre=box.left-screen.left+box.width/2;
    const w=clock.offsetWidth,left=Math.max(9,Math.min(right-w,centre-w/2));
    const bottom=Math.max(9,Math.min(screen.height-height-9,screen.bottom-top+11));
    clock.style.left=Math.round(left)+'px';
    clock.style.bottom=bottom+'px';
    if(film)el.cinema.style.setProperty('--clock-clearance',bottom+height+12+'px');
    clock.style.setProperty('--anchor',Math.max(16,Math.min(w-16,centre-left))+'px');
  }
  function closeClock(focus=false){
    if(clock.hidden)return;
    clock.hidden=true;
    for(const b of triggers)b.setAttribute('aria-expanded','false');
    if(focus)focusScene();
  }
  function displayHour(){
    for(const b of times)b.setAttribute('aria-pressed',String(b.dataset.hour===hour));
    for(const button of triggers){
      button.querySelector('.hour-icon use').setAttribute('href','#i-hour-'+hour);
      button.querySelector('span').textContent=hours[hour].title;
      button.dataset.period=hour;
      const label='Время суток, '+hours[hour].title.toLowerCase();
      button.setAttribute('aria-label',label);
      button.title='Сменить время суток (T) · '+hours[hour].title;
    }
    positionClock();
  }
  function choose(hourName){
    if(!Object.hasOwn(hours,hourName)||hourName===hour)return;
    setHour(hourName);
    hour=hourName;
    displayHour();
    repaint();
  }
  for(const button of times)button.addEventListener('click',()=>{
    choose(button.dataset.hour);
    closeClock(true);
  });
  for(const b of triggers){
    b.hidden=false;
    b.addEventListener('click',()=>{
      if(!clock.hidden)return closeClock(true);
      close();
      hideDrawers();
      clock.hidden=false;
      b.setAttribute('aria-expanded','true');
      positionClock();
      selected().focus({preventScroll:true});
    });
  }
  window.addEventListener('resize',positionClock);
  const observer=new ResizeObserver(positionClock);
  for(const b of [...triggers,clock,el.cinema.querySelector('.film-ui')])observer.observe(b);
  displayHour();
  function display(){
    const on=state.mode==='art';
    art.setAttribute('aria-pressed',String(on));
    normal.setAttribute('aria-pressed',String(!on));
    strength.value=String(state.strength);
    strength.disabled=!on;
    el['look-percent'].textContent=on?state.strength+' %':'Выкл.';
    for(const button of buttons)button.dataset.art=String(state.active);
  }
  function set(kind,amount=state.strength){
    state.set(kind,amount);
    display();
    try{storage?.setItem('b01:look',JSON.stringify({mode:state.mode,strength:state.strength}));}
    catch{ /* no storage in some local browser profiles */ }
    repaint();
  }
  function close(focus=false){
    closeClock(focus);
    if(panel.hidden)return;
    panel.hidden=true;
    for(const b of buttons)b.setAttribute('aria-expanded','false');
    if(focus)focusScene();
  }
  if(state)for(const b of buttons){
    b.hidden=false;
    b.addEventListener('click',event=>{
      if(!panel.hidden)return close(true);
      closeClock();
      hideDrawers();
      panel.hidden=false;
      b.setAttribute('aria-expanded','true');
      if(!event.detail)(state.mode==='art'?art:normal).focus({preventScroll:true});
    });
  }
  normal.addEventListener('click',()=>set('normal'));
  art.addEventListener('click',()=>set('art'));
  strength.addEventListener('input',()=>set('art',strength.valueAsNumber));
  el['look-close'].addEventListener('click',()=>close(true));
  const dismiss=e=>{
    if(!clock.hidden&&!clock.contains(e.target)&&!triggers.some(b=>b.contains(e.target)))closeClock();
    if(!panel.hidden&&!panel.contains(e.target)&&!buttons.some(b=>b.contains(e.target)))close();
  };
  document.addEventListener('pointerdown',dismiss,true);
  document.addEventListener('focusin',dismiss);
  function key(event){
    if(mode()!=='walk'&&mode()!=='film')return false;
    if((!panel.hidden||!clock.hidden)&&event.code==='Escape'){
      event.preventDefault();
      close(true);
      return true;
    }
    if(event.code==='KeyT'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.repeat){
      event.preventDefault();
      choose(sequence[(sequence.indexOf(hour)+1)%sequence.length]);
      if(!clock.hidden)selected().focus({preventScroll:true});
      return true;
    }
    if(state&&event.code==='KeyV'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.repeat){
      event.preventDefault();
      set(state.mode==='art'?'normal':'art');
      if(strength.disabled&&event.target===strength)normal.focus({preventScroll:true});
      return true;
    }
    if(!clock.hidden){
      const i=times.indexOf(event.target),count=times.length;
      const pos={ArrowLeft:(i+count-1)%count,ArrowRight:(i+1)%count,Home:0,End:count-1}[event.code];
      if(pos!==undefined){
        event.preventDefault();
        times[pos].focus({preventScroll:true});
      }
      return true;
    }
    return panel.contains(event.target);
  }
  if(state)display();
  return {key,close,choose};
}
