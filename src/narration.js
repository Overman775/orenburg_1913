import lengths from './guide-times105.json' with {type:'json'};
import {formatTime} from './cinema.js';

// A single active recording follows the listener from a film stop into the
// album. Reading and listening there never advance the camera or the crowd.
export function installNarrator({el,bus,decode,duck,announce}){
  const toggle=el['film-narration'],panel=el['story-audio'],play=el['story-speak'];
  const replay=el['story-replay'],meter=play.querySelector('time'),label=play.querySelector('span'),icon=play.querySelector('use');
  const clips=new Map();
  let clip=null,book=null,film=null,enabled=false,awake=!document.hidden,choice=null;
  let finished=null,lastError='',plays=0,currentLabel='',progress=-1;
  toggle.hidden=false;

  function updateToggle(){
    toggle.setAttribute('aria-pressed',String(enabled));
    toggle.title=(enabled?'Выключить':'Включить')+' голос экскурсовода (G)';
  }
  function warm(id){
    if(clips.has(id))return clips.get(id);
    if(!Object.hasOwn(lengths,id))return null;
    const item={buffer:null,failed:false};
    clips.set(id,item);
    if(clips.size>3)clips.delete(clips.keys().next().value);
    decode('guide/'+id+'.mp3').then(buffer=>{
      item.buffer=buffer;
      if(book?.id===id){sync();refresh();}
    }).catch(()=>{
      item.failed=true;
      if(!awake||(book?.id!==id&&film?.id!==id))return;
      if(lastError!==id)announce('Запись недоступна. Историю можно прочесть в карточке.');
      lastError=id;
      if(book?.id===id){book.playing=false;refresh();}
    });
    return item;
  }
  function offset(){
    if(!clip)return 0;
    return Math.min(clip.source.buffer.duration,clip.at+Math.max(0,clip.source.context.currentTime-clip.start));
  }
  function stop(){
    if(!clip)return;
    const {source,gain}=clip;
    const now=source.context.currentTime;
    clip=null;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0,now,.006);
    source.stop(now+.034);
    duck(false);
  }
  function begin(id,buffer,at,owner){
    if(at>=lengths[id]-.025||at>=buffer.duration-.025)return;
    const {context,output}=bus();
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=buffer;
    const now=context.currentTime;
    gain.gain.value=0;
    gain.gain.setTargetAtTime(1,now,.006);
    source.connect(gain).connect(output);
    clip={source,gain,at,start:now,id,owner};
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(clip?.source!==source)return;
      const lastOwner=clip.owner;
      clip=null;
      duck(false);
      if(lastOwner==='film')finished=id;
      if(lastOwner==='album'&&book?.id===id){
        book.at=lengths[id];book.playing=false;refresh();
      }
    };
    if(owner==='album')book.touched=true;
    plays++;
    duck(true);
    source.start(now,Math.max(0,at));
  }
  function sync(){
    if(!awake){stop();return;}
    const inBook=!!book;
    const state=book??film;
    if(!state||!state.playing||(!inBook&&!enabled)){stop();return;}
    const {id}=state;
    // The device audio clock can finish a few milliseconds before the
    // last film frame. Never start the end of a word a second time.
    if(!inBook&&finished===id&&state.at>=lengths[id]-.45)return;
    if(!inBook)finished=null;
    if(clip&&(clip.id!==id||clip.owner!==(inBook?'album':'film')))stop();
    if(!lengths[id]||state.at< -3.35||state.at>=lengths[id]){stop();return;}
    const item=warm(id);
    if(state.at<0||!item?.buffer)return;
    if(clip&&!inBook&&Math.abs(offset()-state.at)>.38)stop();
    if(!clip)begin(id,item.buffer,state.at,inBook?'album':'film');
  }
  function refresh(){
    if(!book)return;
    const {id,at,playing}=book;
    const total=lengths[id],row=clips.get(id);
    const caption=row?.failed?'Ещё раз':playing?(row?.buffer?'Пауза':'Загрузка…'):
      at>=total-.06?'Повторить':at>.1?'Продолжить':'Послушать';
    if(currentLabel!==caption){
      currentLabel=caption;
      label.textContent=caption;
      play.ariaLabel=caption+' · '+book.title;
      play.title=caption+' (G)';
      icon.setAttribute('href',playing?'#i-pause':at>.1?'#i-film':'#i-guide');
      play.dataset.playing=String(playing);
      replay.disabled=at<.1&&!playing;
    }
    const tick=Math.round(1000*at/total);
    if(tick!==progress){
      progress=tick;
      play.style.setProperty('--read',tick/10+'%');
      meter.textContent=formatTime(at>=total-.06?Math.ceil(total):at)+' / '+formatTime(Math.ceil(total));
      replay.disabled=at<.1&&!playing;
    }
  }
  function listen(restart){
    if(!book)return;
    if(book.playing&&!restart){
      if(clip)book.at=offset();
      book.playing=false;
      stop();
    }else{
      if(restart||book.at>=lengths[book.id]-.06)book.at=0;
      if(clips.get(book.id)?.failed)clips.delete(book.id);
      book.playing=true;
      bus(true);
      stop();sync();
    }
    refresh();
  }
  play.addEventListener('click',()=>listen(false));
  replay.addEventListener('click',()=>listen(true));
  toggle.addEventListener('click',()=>{
    enabled=!enabled;choice=enabled;
    if(enabled)bus(true);
    updateToggle();sync();
  });
  return {
    prefer(audible){choice=audible;},
    enter(audible){
      enabled=choice??audible;
      if(enabled)bus(true);
      updateToggle();
    },
    frame(shot,at,running){
      if(book)return;
      film={id:shot.id,at,playing:running};
      sync();
    },
    leave(){film=null;finished=null;if(!book)stop();},
    hold(){if(film)film.playing=false;if(!book)stop();},
    toggleBook(){if(book)listen(false);},
    open(place,fromFilm=false){
      const {id,title}=place;
      if(!Object.hasOwn(lengths,id))return;
      const automatic=choice!==false;
      const shared=fromFilm&&enabled&&film?.id===id;
      const carrying=automatic&&shared&&clip?.owner==='film'&&clip.id===id;
      const at=shared?Math.max(0,Math.min(lengths[id],carrying?offset():film.at)):0;
      const followFilm=shared&&(carrying||at<lengths[id]-.06);
      if(clips.get(id)?.failed)clips.delete(id);
      if(carrying)clip.owner='album';else stop();
      if(film)film.playing=false;
      book={id,title,at:automatic&&!followFilm?0:at,playing:automatic,touched:carrying,followFilm};
      panel.hidden=false;
      currentLabel='';progress=-1;
      if(automatic&&!carrying){bus(true);sync();}
      refresh();
    },
    close(){
      if(!book)return null;
      const at=book.touched&&book.followFilm?(clip?offset():book.at):null;
      stop();panel.hidden=true;book=null;
      return at;
    },
    tick(){
      if(!book?.playing)return;
      sync();
      if(clip)book.at=offset();
      refresh();
    },
    focus(value){
      awake=value;
      if(!awake&&book&&clip)book.at=offset();
      if(!awake)stop();else if(book)sync();
    },
    stats:()=>({id:clip?.id??book?.id??null,at:clip?offset():book?.at??0,plays,
      owner:clip?.owner??null,enabled,playing:!!clip,active:awake,cached:clips.size,failed:lastError}),
  };
}
