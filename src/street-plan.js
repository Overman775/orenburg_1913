import {localCoordinates} from './coordinates.js';

// Long axis towards the pharmacy. East bank below the street, west bank
// above it. The short axis is enlarged slightly so the two alleys read at
// walking size. Apply that same transform to the needle and compass rose.
const x=s=>36+s*1.16,y=t=>61+t*1.46;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const angle=(s,t)=>Math.atan2(t*1.46,s*1.16)*180/Math.PI;
const distance=(p,s,t)=>Math.round(Math.hypot(s-p.at[0],t-p.at[1]));
export function bearing(s,t,ds,dt) {
  return {x:clamp(x(s),6,358),y:clamp(y(t),6,116),a:angle(ds,dt)};
}
const shortTitles={theatre:'Театр',garden:'Сад',arcade:'Гостиный двор',palata:'Палата',church:'Церковь',
  mezzanine:'Тимашевы',estate:'Скворцов',corner:'Угол Бутома',shanin:'Шанин',pharmacy:'Аптека',hotel:'«Централь»'};
const num=v=>Number(v.toFixed(2));
function box(s0,s1,t0,t1,cls){
  return '<rect class="'+cls+'" x="'+num(x(s0))+'" y="'+num(y(t0))+'" width="'+num((s1-s0)*1.16)+'" height="'+num((t1-t0)*1.46)+'"/>';
}
function chart(records,bounds,large){
  const id=large?'plat':'sketch';
  const blocks=bounds.filter(r=>r.kind==='wall'&&/^(B01-H05|Palata_(wall|Arcade)|Theatre|Dukat|Pair|G[12]|Timashev_.+|H0[67](_ret)?|GD_(S\d_Wall|SouthAbutment|K0[56]|Crypt)|AP_(long|cross)|Central_(Street|Cross)|Volkov_Deep)$/.test(r.id));
  const lots=blocks.map(b=>box(b.s0,b.s1,b.t0,b.t1,'lot')).join('');
  const yards=blocks.map(b=>{
    if(b.id==='Palata_Arcade'||b.id==='GD_Crypt'||b.s1-b.s0<4||b.t1-b.t0<3)return '';
    return box(b.s0+.85,b.s1-.85,b.t0+.88,b.t1-.88,'etch');
  }).join('');
  const trees=[[6,9],[15,8],[8,18],[18,22],[11,31],[16,35],[3,35],[76,26],[181,29],[220,29],[253,25],
    [56,75],[78,75],[159,77],[148,78],[169,76],[204,77],[243,76],[107,45],[129,45],[179,45]];
  const green=trees.map(([a,b],i)=>'<use href="#'+id+'-tree" transform="translate('+a+' '+b+') scale('+(i<7?1.24:.72)+')"/>').join('');
  const pins=records.map((p,i)=>{
    const [s,t]=p.at;
    return '<g class="pin" data-stop-id="'+p.id+'" transform="translate('+num(x(s))+' '+num(y(t))+')">'+
        '<circle class="bezel" r="'+(large?6.3:4.5)+'"/>'+
        (large?'<text y="2.28">'+(i+1)+'</text><circle r="8" fill="transparent"/>':'<circle r="1.75" fill="#ffdf98"/>')+
        (large?'<title>'+p.title+'</title>':'')+'</g>';
  }).join('');
  return `<svg class="plan-drawing" viewBox="0 0 364 122" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <pattern id="${id}-hatch" width="3" height="3" patternUnits="userSpaceOnUse">
      <path d="M-1 1L1 -1M0 3L3 0M2 4L4 2" stroke="#82623b" stroke-opacity=".46" stroke-width=".42"/>
    </pattern>
    <g id="${id}-tree" fill="#99a36c" stroke="#60673d" stroke-width=".52">
      <path d="M-3.2 0Q-4 -2 -2 -2Q-1 -4 1 -2.6Q3 -3 2.9 -1Q4 .3 2.6 1.8Q2 3.3 .4 2.4Q-1.5 4 -2.1 2Q-4 2 -3.2 0Z"/>
      <path d="M-2 1L.5 2L2.2 .5M-1 0L.6 1" fill="none"/>
    </g>
    <radialGradient id="${id}-stock"><stop stop-color="#fdf1cf"/><stop offset="1" stop-color="#e6ce9d"/></radialGradient>
    <linearGradient id="${id}-fan" x1="0%" x2="100%"><stop stop-color="#006855" stop-opacity=".4"/><stop offset="1" stop-color="#006855" stop-opacity=".015"/></linearGradient>
  </defs>
  <rect width="364" height="122" fill="url(#${id}-stock)"/>
  <path d="M0 0H25V44H0M49 0H297V43H49M324 0H364V43H324M0 81H24V122H0M48 81H299V122H48M327 81H364V122H327Z" fill="#dbbf88" fill-opacity=".36"/>
  <path d="M0 0H24V44H0M64 3H280V22H64Z" fill="#b8b87e" fill-opacity=".45"/>
  <g fill="none" stroke="#916f45" stroke-width=".58">
    <path d="M0 48H23Q26 48 26 45V0M46 0V45Q46 48 49 48H295Q298 48 298 45V0M322 0V45Q322 48 325 48H364M0 74H23Q26 74 26 77V122M46 122V77Q46 74 49 74H295Q298 74 298 77V122M322 122V77Q322 74 325 74H364"/>
    <path d="M0 50H24M48 50H296M324 50H364M0 72H24M48 72H296M324 72H364M28 0V46M44 0V46M300 0V46M320 0V46M28 76V122M44 76V122M300 76V122M320 76V122" stroke-dasharray="1.5 1" stroke-width=".5"/>
    <path d="M101 99V122M115 98V122M129 97V122M146 97V122M179 97V122M208 99V122M253 98V122M278 98V122M0 26H24M0 14H24" stroke-width=".45"/>
  </g>
  <g fill="#cca578" stroke="#6d5436" stroke-width=".7">${lots}</g>
  <g fill="url(#${id}-hatch)" stroke="#fbe9b4" stroke-width=".55">${yards}</g>
  <path d="M163 24h6v-5h9v5h8v10h-8v7h-9v-7h-6Z" fill="#a68251" stroke="#6d5436" stroke-width=".7"/>
  <path d="M72 26V18H148M201 18H271V26" fill="none" stroke="#73613b" stroke-width=".45"/>
  ${green}
  <g fill="#61492e" text-anchor="middle" font-family="Georgia,'Times New Roman',serif">
    <text x="173" y="14" font-size="8.8" letter-spacing="1.9">ГОСТИНЫЙ ДВОРЪ</text>
    <text x="36" y="62" transform="rotate(-90 36 62)" font-size="7.2" letter-spacing="1.6">ОРСКАЯ</text>
    <text x="310" y="61" transform="rotate(-90 310 61)" font-size="7" letter-spacing=".8">ГОСТИНОДВОРСКАЯ</text>
    <text x="175" y="64.8" font-size="9.6" letter-spacing="2" fill-opacity=".82">НИКОЛАЕВСКАЯ</text>
    <text x="170" y="115" font-style="italic" font-size="7.6" letter-spacing=".8">Оренбургъ, 1913 г.</text>
  </g>
  <g transform="translate(338 102)">
    <circle r="11.7" stroke="#583c2c" fill="#efd9a9" stroke-width=".64"/>
    <g transform="rotate(${num(angle(224.76,82.72))})">
      <path d="M-13 0L-2 -1.55L0 -11L2 -1.55L13 0L2 1.6L0 11L-2 1.6Z" fill="#23534a" stroke="#69462c" stroke-width=".35"/>
      <path d="M0 0L-1.9 -2L13 0L2 2Z" fill="#993322"/>
      <circle r="1.6" fill="#fff3b4"/>
    </g>
    <text x="13" y="10" fill="#66301f" font-size="7" font-weight="700">С</text>
  </g>
  ${pins}
  <g class="traveller">
    <path d="M0 0L21 -13Q26 0 21 13Z" fill="url(#${id}-fan)"/>
    <path d="M9.8 0L-5.9 -5.5L-3.1 0L-5.9 5.5Z" fill="#00675a" stroke="#fff2c1" stroke-width="1.65" stroke-linejoin="round"/>
    <circle r="1.15" cx=".35" fill="#fff5d3"/>
  </g>
  <rect x="1.7" y="1.7" width="360.6" height="118.6" fill="none" stroke="#705633" stroke-width=".58"/>
  </svg>`;
}

export function streetPlan({records,el,camera,walker,bounds,release,sync,announce}){
  const button=el['street-map'],dlg=el['large-plan'],key=el['plan-key'],note=el['plan-note'];
  button.querySelector('.chart-paper').innerHTML=chart(records,bounds,false);
  const paper=dlg.querySelector('.chart-paper'),zoom=el['plan-zoom'];
  paper.innerHTML=chart(records,bounds,true);
  const touch=matchMedia('(pointer:coarse)');
  let playerX=0;
  function centre(){
    if(dlg.open && touch.matches)paper.scrollLeft=playerX*paper.scrollWidth-paper.clientWidth/2;
  }
  function overview(show){
    dlg.scrollTop=0;
    dlg.classList.toggle('overview',show);
    zoom.querySelector('span').textContent=show?'Крупнее':'Вся улица';
    zoom.querySelector('use').setAttribute('href',show?'#i-lens':'#i-expand');
    centre();
  }
  el['plan-locate'].addEventListener('click',()=>overview(false));
  zoom.addEventListener('click',()=>overview(!dlg.classList.contains('overview')));
  new ResizeObserver(centre).observe(paper);
  // A fling can swallow the next click even on the sticky header. Only
  // forward a completed tap. A scroll sends pointercancel instead of pointerup.
  const header=dlg.querySelector('header');
  let tapped=null;
  header.addEventListener('pointerup',e=>{
    tapped=e.isPrimary && e.pointerType==='touch' ? e.target.closest('button') : null;
  });
  header.addEventListener('touchend',e=>{
    const control=tapped;
    tapped=null;
    if(!control || e.touches.length || !e.cancelable)return;
    const {clientX,clientY}=e.changedTouches[0];
    if(!control.contains(document.elementFromPoint(clientX,clientY)))return;
    e.preventDefault();
    control.click();
  },{passive:false});
  const narrow=matchMedia('(max-width:1250px), (pointer:coarse)');
  const pins=[...button.querySelectorAll('.pin'),...dlg.querySelectorAll('.pin')];
  const needles=[button.querySelector('.traveller'),dlg.querySelector('.traveller')];
  let pinned=null,target=null,origin=null,paused=null,lastStamp='',lastAt='',hot=null;
  const choices=records.map((p,i)=>{
    const opt=document.createElement('button');
    opt.type='button';
    opt.dataset.waypoint=p.id;
    opt.innerHTML='<b>'+(i+1)+'</b><span></span><small></small>';
    opt.querySelector('span').textContent=p.title;
    key.append(opt);
    opt.addEventListener('click',()=>select(p));
    return opt;
  });
  const metres=choices.map(b=>b.querySelector('small'));
  function highlight(focus){
    const stamp=(focus??'')+'/'+(pinned?.id??'');
    if(stamp===lastStamp)return;
    lastStamp=stamp;
    for(const pin of pins){
      pin.classList.toggle('marked',pin.dataset.stopId===pinned?.id);
      pin.classList.toggle('current',pin.dataset.stopId===focus);
    }
    for(const opt of choices){
      const on=opt.dataset.waypoint===pinned?.id;
      opt.setAttribute('aria-pressed',String(on));
      opt.classList.toggle('current',opt.dataset.waypoint===focus);
    }
    el['plan-clear'].disabled=!pinned;
    button.classList.toggle('has-target',!!pinned);
  }
  function select(place){
    pinned=place&&place!==pinned?place:null;
    announce(pinned?'На плане отмечено место «'+pinned.title+'».':'Отметка снята.');
    lastStamp='';
    close();
  }
  function update(eye,selected){
    if(!records.length)return;
    if(!dlg.open)button.hidden=false;
    const {s,t}=eye;
    const m=camera.matrixWorld.elements;
    const front=localCoordinates(-m[8],m[10]);
    const pos=bearing(s,t,front.s,front.t);
    playerX=pos.x/364;
    const transform='translate('+num(pos.x)+' '+num(pos.y)+') rotate('+Math.round(pos.a*5)/5+')';
    if(transform!==lastAt){
      lastAt=transform;
      for(const n of needles)n.setAttribute('transform',transform);
    }
    let near=null,best=17;
    for(const p of records){
      const d=distance(p,s,t);
      if(d<best){near=p;best=d}
    }
    target=selected??near;
    highlight(hot??target?.id);
    const label=pinned??target;
    const metresAway=label?' · '+distance(label,s,t)+' м':'';
    const title=label?(narrow.matches?shortTitles[label.id]:label.title):'План улицы · '+records.length+' мест';
    const text=title+metresAway;
    if(note.textContent!==text){
      note.textContent=text;
      note.title=label?label.title+metresAway:'Исторические места';
    }
    if(dlg.open)for(const [i,p]of records.entries()){
      const text=distance(p,s,t)+' м';
      if(metres[i].textContent!==text)metres[i].textContent=text;
    }
  }
  function open(){
    if(button.hidden||dlg.open||!records.length)return;
    paused=walker.path;origin=camera.position.clone();
    walker.stop();release();
    if(document.pointerLockElement===el.scene)document.exitPointerLock();
    button.hidden=true;
    dlg.showModal();
    update(localCoordinates(camera.position.x,-camera.position.z),target);
    if(touch.matches)overview(false);
    else dlg.scrollTop=0;
    sync();
  }
  function close(resume=true){
    if(!dlg.open)return;
    dlg.close();hot=null;
    if(resume){
      if(paused&&camera.position.distanceToSquared(origin)<.16&&!walker.keys.size){
        walker.path=paused;walker.pathResult=null;
      }
      el.scene.focus({preventScroll:true});
    }
    paused=null;
    sync();
  }
  function reset(){close(false);button.hidden=true;}
  function press(e){
    if(dlg.open){
      if(e.code==='Escape'||e.code==='KeyN'){
        e.preventDefault();
        if(!e.repeat)close();
      }
      return true;
    }
    if(e.code==='KeyN'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!button.hidden){
      e.preventDefault();
      if(!e.repeat)open();
      return true;
    }
    return false;
  }
  function hover(e){
    const row=e.target.closest('[data-waypoint],[data-stop-id]');
    hot=row?.dataset?.waypoint??row?.dataset?.stopId;
    highlight(hot??target?.id);
  }
  dlg.addEventListener('pointerover',hover);
  dlg.addEventListener('focusin',hover);
  dlg.addEventListener('pointerleave',()=>{hot=null;highlight(target?.id)});
  dlg.addEventListener('click',e=>{
    const pin=e.target.closest('[data-stop-id]');
    if(pin)select(records.find(p=>p.id===pin.dataset.stopId));
    if(e.target===dlg){
      const r=dlg.getBoundingClientRect();
      if(e.clientX<r.x||e.clientX>r.right||e.clientY<r.y||e.clientY>r.bottom)close();
    }
  });
  dlg.addEventListener('cancel',e=>{e.preventDefault();close()});
  el['plan-clear'].addEventListener('click',()=>select(null));
  el['plan-close'].addEventListener('click',()=>close());
  button.addEventListener('click',open);
  return {update,reset,press,get opened(){return dlg.open}};
}
