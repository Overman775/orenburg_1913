import {Vector3} from 'three';
import {fromLocal,localCoordinates} from './coordinates.js';
import {confirmedPlaces,clearSight} from './places.js';
import {streetPlan} from './street-plan.js';
import {createAlbum} from './album.js';

// Keep the labels in screen space, outside the optics and anti-aliasing passes.
// The projection uses the stable (unjittered) camera axes for very small dots.
const reach=16;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const movement=/^(Key[WASDC]|ShiftLeft|ShiftRight|Arrow(Left|Right|Up|Down))$/;

export function installPlaces({el,metadata,world,walker,guide,allowed,release,sync,announce}){
  const camera=world.camera;
  const group=el['place-marks'],prompt=el['place-prompt'];
  const album=createAlbum(el,announce);
  const card=el['place-card'],scroll=el['place-text'];
  const direction=new Vector3(),origin=new Vector3();
  let selected=null,active=null,hover=null,paused=null;
  let resumeFilm=null;
  let hintX=-1,hintY=-1;
  const records=confirmedPlaces(metadata).filter(p=>world.placeNodes.has(p.node));
  const chart=streetPlan({records,el,walker,camera,bounds:world.walkBounds,release,sync,announce});
  const walls=world.walkBounds.filter(b=>b.kind==='wall'&&b.height>1.1);
  const focus=()=>el.scene.focus({preventScroll:true});
  const markers=records.map(place=>{
    const button=document.createElement('button');
    button.className='pearl';
    button.dataset.place=place.id;
    button.setAttribute('aria-label','История места. '+place.title);
    button.setAttribute('aria-controls','place-card');
    button.setAttribute('aria-keyshortcuts','E');
    button.hidden=true;
    group.append(button);
    const [s,t]=place.at;
    const entry={button,place,point:fromLocal(...place.at),
      walls:walls.filter(b=>b.s0<s+reach&&b.s1>s-reach&&b.t0<t+reach&&b.t1>t-reach)};
    button.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&!document.pointerLockElement)hover=entry;});
    button.addEventListener('pointerleave',()=>{if(hover===entry)hover=null;});
    button.addEventListener('focus',()=>{if(button.matches(':focus-visible'))hover=entry;});
    button.addEventListener('blur',()=>{if(hover===entry)hover=null;});
    button.addEventListener('click',()=>open(entry));
    return entry;
  });
  function choose(entry){
    if(selected===entry)return;
    selected?.button.classList.remove('near');
    selected=entry;
    prompt.hidden=!entry;
    if(!entry)return;
    entry.button.classList.add('near');
    prompt.querySelector('span').textContent=entry.place.title;
  }
  function conceal(){
    if(group.hidden)return;
    group.hidden=true;
    hover=null;
    choose(null);
    for(const m of markers)m.button.hidden=true;
  }
  function open(m){
    if(!m||active||m.button.hidden||group.hidden||!allowed())return;
    chart.reset();
    active=m;
    paused=walker.path;
    walker.stop();
    release();
    origin.copy(camera.position);
    if(document.pointerLockElement===el.scene)document.exitPointerLock();
    conceal();
    el.viewer.classList.add('reading');
    album.show(m.place);
    guide?.open(m.place);
    announce(m.place.title+'. История места. Нажмите Escape, чтобы закрыть.');
    sync();
  }
  function filmStory(place,resume,photo){
    if(!records.some(p=>p.id===place.id)||active||resumeFilm)return false;
    resumeFilm=resume;
    el.viewer.classList.add('film-reading');
    el.viewer.querySelector('#place-card footer span').textContent='Вернуться к экскурсии';
    album.show(place);
    guide?.open(place,true);
    if(photo){
      const index=place.photos.findIndex(p=>p[0]===photo);
      card.querySelectorAll('.print-button')[index]?.click();
    }
    return true;
  }
  function close(refocus=true,resume=true){
    if(resumeFilm){
      const back=resumeFilm;
      resumeFilm=null;
      album.clear();
      el.viewer.classList.remove('film-reading');
      el.viewer.querySelector('#place-card footer span').textContent='Вернуться к прогулке';
      back(resume,guide?.close());
      return;
    }
    if(!active)return;
    guide?.close();
    album.clear();
    active=null;
    el.viewer.classList.remove('reading');
    if(resume&&paused&&camera.position.distanceToSquared(origin)<.16&&!walker.keys.size){
      walker.path=paused;
      walker.pathResult=null;
    }
    paused=null;
    if(refocus)focus();
    sync();
  }
  function reset(){
    chart.reset();
    close(false,false);
    conceal();
  }
  function key(event){
    if(album.key(event))return true;
    if((active||resumeFilm)&&guide&&event.code==='KeyG'&&!event.altKey&&!event.ctrlKey&&!event.metaKey){
      event.preventDefault();
      if(!event.repeat)guide.toggleBook();
      return true;
    }
    if(resumeFilm){
      if(event.code==='KeyE'||event.code==='Escape'){
        event.preventDefault();
        if(!event.repeat)close();
      }
      return true;
    }
    if(chart.press(event))return true;
    if(event.altKey||event.ctrlKey||event.metaKey)return false;
    if(active){
      if(event.code==='Escape'||event.code==='KeyE'){
        event.preventDefault();
        if(!event.repeat)close();
        return true;
      }
      if(movement.test(event.code)&&!event.repeat){
        // A reader can simply walk away. Mouse wheel / PageDown remain
        // available for the text while the user controls the camera.
        if(event.code.startsWith('Arrow')&&card.contains(document.activeElement))return true;
        paused=null;
        focus();
      }
      if(event.code==='KeyR')close(true,false);
      if((event.code==='PageDown'||event.code==='PageUp')&&document.activeElement===el.scene){
        scroll.scrollBy({top:scroll.clientHeight*(event.code==='PageUp'?-.8:.8)});
        event.preventDefault();
        return true;
      }
    }
    if(event.code==='KeyE'&&selected&&allowed()){
      event.preventDefault();
      if(!event.repeat)open(selected);
      return true;
    }
    return false;
  }

  function update(){
    if(resumeFilm)return;
    if(!allowed()){reset();return;}
    if(active){
      const pos=camera.position;
      if(Math.hypot(pos.x-origin.x,pos.z-origin.z)>4.8||pos.distanceToSquared(active.point)>18**2)close(true,false);
      return;
    }
    if(chart.opened){conceal();return;}
    const width=window.innerWidth,height=window.innerHeight;
    const focal=height*.5/Math.tan(camera.fov*Math.PI/360)*camera.zoom;
    const eye=localCoordinates(camera.position.x,-camera.position.z);
    eye.z=camera.position.y;
    const locked=document.pointerLockElement===el.scene;
    if(locked)hover=null;
    const on=[];
    for(const m of markers){
      const {button,point,place}=m;
      const d=point.distanceToSquared(camera.position);
      let show=false;
      if(d<=reach*reach){
        direction.copy(point).applyMatrix4(camera.matrixWorldInverse);
        if(direction.z<-.15){
          const scale=-focal/direction.z;
          const dx=direction.x*scale,dy=-direction.y*scale;
          const x=width/2+dx,y=height/2+dy;
          const distance=Math.sqrt(d);
          if(x>22&&x<width-22&&y>65&&y<height-58&&clearSight(m.walls,eye,place.at,distance)){
            m.x=x;m.y=y;m.distance=distance;
            m.error=Math.hypot(dx,dy);
            on.push(m);
            show=true;
          }
        }
      }
      if(!show&&!button.hidden){
        button.hidden=true;
        if(hover===m)hover=null;
      }
    }
    if(!on.length){conceal();chart.update(eye,null);return;}
    if(group.hidden)group.hidden=false;
    on.sort((a,b)=>a.distance-b.distance);
    let best=null;
    const visible=[];
    for(const m of on){
      // Only the closest badge occupies a given patch of screen.
      if(visible.length>=3||visible.some(q=>(q.x-m.x)**2+(q.y-m.y)**2<54**2)){
        if(!m.button.hidden)m.button.hidden=true;
        if(hover===m)hover=null;
        continue;
      }
      visible.push(m);
      if(m.button.hidden)m.button.hidden=false;
      const x=Math.round(m.x),y=Math.round(m.y);
      if(m.left!==x||m.top!==y){
        m.left=x;m.top=y;
        m.button.style.transform='translate3d('+(x-23)+'px,'+(y-23)+'px,0)';
      }
      const strength=Math.round(100*clamp((reach-m.distance)/3,.34,1));
      if(m.alpha!==strength){
        m.alpha=strength;
        m.button.style.opacity=String(strength/100);
      }
      const radius=clamp(Math.min(width,height)*.108,43,125)*(m===selected?1.14:1);
      if(m.error<=radius&&(!best||m.error<best.error))best=m;
    }
    choose(hover??best);
    chart.update(eye,selected?.place);
    if(selected){
      const offset=Math.min(156,width*.46);
      const px=Math.round(clamp(selected.x,offset,width-offset));
      const py=Math.round(selected.y>height-153?selected.y-67:selected.y+24);
      if(px!==hintX||py!==hintY){
        hintX=px;hintY=py;
        prompt.style.transform='translate3d('+px+'px,'+py+'px,0) translateX(-50%)';
      }
    }
  }
  el['place-close'].addEventListener('click',()=>close());
  prompt.addEventListener('click',()=>open(selected));
  el.scene.addEventListener('wheel',event=>{
    if(!active||el['photo-viewer'].open||event.ctrlKey)return;
    event.preventDefault();
    scroll.scrollTop+=event.deltaY*(event.deltaMode===1?22:event.deltaMode===2?scroll.clientHeight:1);
  },{passive:false});
  return {key,update,close,reset,filmStory,get reading(){return Boolean(active||resumeFilm);},get focused(){return selected;}};
}
