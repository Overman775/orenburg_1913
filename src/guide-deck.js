import {hasAlbum,photoDate} from './photo-dates.js';
import photos from './photo-index.json' with {type:'json'};
import {shots,filmDuration} from './cinema.js';

// The route has a single clock. This deck never schedules a timer for a
// story, so pausing, scrubbing and a slow frame cannot desynchronise it.
export function guideDeck(el,inspect){
  const card=el['guide-card'],way=el['guide-way'],frame=el['guide-image'];
  const previous=el['film-prev'],next=el['film-next'];
  let current=null,letter=null,atStop=false;
  for(const shot of shots){
    const tick=document.createElement('i');
    tick.style.left=(100*shot.arrival/filmDuration).toFixed(3)+'%';
    el['film-ticks'].append(tick);
  }
  const read=(photo=false)=>{
    if(card.hidden||card.inert||!el['look-panel'].hidden||!letter)return;
    inspect(letter,photo?letter.photo:null);
  };
  el['guide-read'].addEventListener('click',()=>read());
  el['guide-photo'].addEventListener('click',()=>read(true));
  frame.addEventListener('error',()=>{el['guide-photo'].hidden=true;});
  frame.addEventListener('load',()=>{el['guide-photo'].hidden=false;});

  function caption(shot){
    letter=shot;
    card.dataset.entry=shot.id;
    el['guide-count'].textContent='Остановка '+(shot.index+1)+' из '+shots.length;
    el['guide-title'].textContent=shot.place.title;
    el['guide-copy'].textContent=shot.text;
    if(!hasAlbum){
      el['guide-photo'].hidden=true;
      el['guide-credit'].hidden=true;
      return;
    }
    const info=photos[shot.photo];
    const caption=shot.place.photos.find(([id])=>id===shot.photo)[1];
    el['guide-credit'].textContent=photoDate(shot.photo)||'У дверей «Лиры»';
    el['guide-photo'].title=caption;
    frame.alt=caption;
    frame.width=info.w;
    frame.height=info.h;
    frame.src='./album/'+shot.photo+'.jpg';
    el['guide-photo'].hidden=false;
  }
  function render(view){
    const shot=shots[view.index],pausedAtEnd=view.index===shots.length-1&&view.at>=shot.linger-.001;
    // Keep the last postcard available after the end of the film.
    const opacity=pausedAtEnd?1:view.opacity;
    const arrived=view.at>=-.62;
    if(current!==shot||arrived!==atStop){
      current=shot;
      atStop=arrived;
      const title=shot.place.title;
      el['film-section'].textContent=(shot.index+1)+' / '+shots.length+'   ·   '+title;
      way.querySelector('span').textContent=title;
      way.querySelector('i').textContent=shot.index?'Далее':'Первая остановка';
      previous.disabled=shot.index===0;
      next.disabled=arrived&&shot.index===shots.length-1;
      setLabel(previous,shots[shot.index-1],'Предыдущая остановка','Page Up');
      setLabel(next,shots[shot.index+Number(arrived)],'Следующая остановка','Page Down');
    }
    if(shot!==letter&&view.at>=-4.65)caption(shot);
    const hidden=opacity<=.001;
    if(!card.hidden&&hidden&&card.contains(document.activeElement))el.cinema.focus({preventScroll:true});
    if(card.hidden!==hidden)card.hidden=hidden;
    if(card.inert!==(opacity<.33))card.inert=opacity<.33;
    if(!hidden)fade(card,opacity);
    const show=1-Math.max(0,Math.min(1,(view.at+2.2)/1.35));
    const wayOpacity=Math.min(show,Math.max(0,(view.at+shot.travel-.65)/1.2));
    if(way.hidden!==(wayOpacity<.001))way.hidden=wayOpacity<.001;
    if(!way.hidden)fade(way,wayOpacity);
  }
  function setLabel(button,shot,label,key){
    const name=label+(shot?' · '+shot.place.title:'');
    button.title=name+' ('+key+')';
    button.ariaLabel=name;
  }
  function fade(node,value){
    const s=value.toFixed(3);
    if(node.style.getPropertyValue('--alpha')!==s)node.style.setProperty('--alpha',s);
  }
  function visit(time,direction){
    const index=shots.findIndex(s=>s.end>time);
    const n=direction<0?shots[(index<0?shots.length-1:index)-1]:shots.find(s=>s.arrival>time+.62);
    return n?n.arrival+.04:time;
  }
  return {render,read,visit};
}
