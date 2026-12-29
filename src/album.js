import {hasAlbum,photoDate,shortCredit} from './photo-dates.js';
import photos from './photo-index.json' with {type:'json'};

// Only a deliberate visit to a place attaches image URLs to the page.
// Both the reading view and the magnifier use the same local scan.
function node(tag,css,text){
  const n=document.createElement(tag);
  if(css)n.className=css;
  if(text)n.textContent=text;
  return n;
}
const path=id=>'./album/'+id+'.jpg';

export function createAlbum(el,announce){
  const scroll=el['place-text'],body=el['place-album'];
  const dialog=el['photo-viewer'],paper=el['photo-paper'],print=el['photo-print'];
  const size=el['photo-size'];
  let story=null,current=0,zoomed=false,drag=null;

  function zoom(on,x=.5,y=.5){
    zoomed=on;
    paper.classList.toggle('magnified',on);
    size.title=on?'Уместить фотографию':'Увеличить фотографию';
    size.setAttribute('aria-label',size.title);
    size.setAttribute('aria-pressed',String(on));
    paper.scrollLeft=paper.scrollWidth*x-paper.clientWidth/2;
    paper.scrollTop=paper.scrollHeight*y-paper.clientHeight/2;
  }

  function change(index){
    if(!story)return;
    const n=story.photos.length;
    current=(index+n)%n;
    const [id,caption]=story.photos[current];
    const info=photos[id];
    print.alt=caption;
    print.width=info.w;
    print.height=info.h;
    print.src=path(id);
    el['photo-name'].textContent=story.title;
    el['photo-caption'].textContent=caption;
    el['photo-credit'].textContent=[(current+1)+' из '+n,photoDate(id)].filter(Boolean).join('  ·  ');
    el['photo-prev'].hidden=el['photo-next'].hidden=n===1;
    zoom(false);
  }
  function hideImage(){
    if(dialog.open)dialog.close();
    print.removeAttribute('src');
    drag=null;
  }
  const move=by=>change(current+by);
  el['photo-prev'].onclick=()=>move(-1);
  el['photo-next'].onclick=()=>move(1);
  el['photo-close'].onclick=hideImage;
  size.onclick=()=>zoom(!zoomed);
  dialog.addEventListener('cancel',e=>{e.preventDefault();hideImage()});
  dialog.addEventListener('click',e=>{if(e.target===dialog)hideImage()});
  print.addEventListener('click',e=>{
    if(drag?.moved){drag=null;return;}
    const rect=print.getBoundingClientRect();
    zoom(!zoomed,(e.clientX-rect.x)/rect.width,(e.clientY-rect.y)/rect.height);
  });
  // On touch screens the native scroll port provides momentum and panning.
  paper.addEventListener('pointerdown',e=>{
    drag=null;
    if(!zoomed||e.pointerType!=='mouse'||e.button!==0||e.target!==print)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,l:paper.scrollLeft,t:paper.scrollTop};
    print.setPointerCapture(e.pointerId);
  });
  paper.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id||!e.buttons)return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
    drag.moved=true;
    paper.scrollLeft=drag.l+drag.x-e.clientX;
    paper.scrollTop=drag.t+drag.y-e.clientY;
  });
  paper.addEventListener('pointercancel',()=>{drag=null});
  print.addEventListener('error',()=>{if(print.hasAttribute('src'))announce('Не удалось открыть снимок.')});

  function figure([id,caption],index){
    const info=photos[id];
    const fig=node('figure'),button=node('button','print-button');
    button.setAttribute('aria-label','Увеличить снимок. '+caption);
    const image=node('img');
    image.alt=caption;
    image.width=info.w;image.height=info.h;
    image.decoding=index?'async':'sync';
    image.style.aspectRatio=info.w+' / '+info.h;
    if(!index)image.fetchPriority='high';
    if(index)image.loading='lazy';
    image.addEventListener('error',()=>{
      button.replaceChildren(node('span','print-error','Снимок временно недоступен'));
      button.disabled=true;
    });
    image.src=path(id);
    const glass=node('span','print-lens');
    glass.setAttribute('aria-hidden','true');
    glass.append(size.querySelector('svg').cloneNode(true));
    button.append(image,glass);
    button.onclick=()=>{
      if(!story)return;
      if(!dialog.open)dialog.showModal();
      change(index);
    };
    const label=node('figcaption',null,caption);
    const when=photoDate(id);
    if(when)label.append(node('small',null,when));
    fig.append(button,label);
    return fig;
  }

  function show(place){
    story=place;
    el['place-location'].textContent=place.location;
    el['place-name'].textContent=place.title;
    body.replaceChildren(node('p','lead',place.lead),node('p',null,place.text));
    if(hasAlbum)body.prepend(figure(place.photos[0],0));
    if(hasAlbum)body.append(...place.photos.slice(1).map((photo,i)=>figure(photo,i+1)));
    body.append(node('p','afterword',place.note));
    const refs=node('details','place-sources');
    refs.open=!hasAlbum;
    refs.append(node('summary',null,hasAlbum?'Об источниках':'Архивные снимки и источники'),node('p',null,place.reading));
    const list=node('ol');
    for(const [id,caption] of place.photos){
      const info=photos[id],li=node('li');
      const credit=node(info.href?'a':'span',null,shortCredit(id));
      if(info.href){
        credit.href=info.href;
        credit.target='_blank';
        credit.rel='noopener noreferrer';
        credit.ariaLabel='Посмотреть снимок на '+shortCredit(id);
      }
      let detail=info.year.replace('По карточке ','');
      if(id==='S1003')detail='Открытка М. А. Шанина, издание 1904 года';
      if(id==='S0125')detail='Дата неизвестна';
      if(!hasAlbum){
        credit.textContent=caption;
        credit.ariaLabel=caption+(info.href?' · '+shortCredit(id)+', откроется в новой вкладке':'');
        detail=shortCredit(id)+' · '+detail;
      }
      li.append(credit,' · '+detail);
      list.append(li);
    }
    refs.append(list,node('small',null,'Дата выпуска открытки может отличаться от года съёмки.'));
    body.append(refs);
    el['place-card'].hidden=false;
    el['place-card'].dataset.entry=place.id;
    scroll.scrollTop=0;
    scroll.focus({preventScroll:true});
  }
  function clear(){
    hideImage();
    el['place-card'].hidden=true;
    delete el['place-card'].dataset.entry;
    story=null;
    body.replaceChildren();
  }
  function key(event){
    if(!dialog.open)return false;
    const code=event.code;
    if(['Escape','KeyE','ArrowLeft','ArrowRight','Equal','Minus'].includes(code)){
      event.preventDefault();
      if(!event.repeat){
        if(code==='Escape'||code==='KeyE')hideImage();
        if(code==='ArrowLeft')move(-1);
        if(code==='ArrowRight')move(1);
        if(code==='Equal'||code==='Minus')zoom(code==='Equal');
      }
    }
    return true;
  }
  return {show,clear,key};
}
