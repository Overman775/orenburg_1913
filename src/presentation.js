import { shots, filmDuration, filmFrame, formatTime, positionFilmCamera } from './cinema.js';

import { guideDeck } from './guide-deck.js';
import { Vector3 } from 'three';

// Changing this preference never starts playback. Only entering a mode
// connects the preloaded clips to the speakers.
export function prepareIntroSound(button) {
  let audible = Boolean(window.AudioContext), chosen = false;
  function display() {
    button.setAttribute('aria-pressed',String(audible));
    button.querySelector('span').textContent = audible ? 'Со звуком' : 'Без звука';
    button.title = audible ? 'Выключить звук' : 'Включить звук';
  }
  button.hidden = !audible;
  display();
  button.addEventListener('click',()=>{
    audible = !audible;
    chosen = true;
    display();
  });
  return {
    sync(sound,started) {
      button.hidden = !sound;
      if (started) audible = Boolean(sound?.enabled);
      display();
    },
    enter(sound) {
      if (chosen) sound?.guide?.prefer(audible);
      chosen = false;
      if (sound && audible !== sound.enabled) sound.toggle();
    },
  };
}

export function installPresentation({el, camera, playback, sound, introSound, marks, stopWalk, startWalk, repaint, fullscreen, resetImage}) {
  const { viewer, welcome, cinema } = el;
  const play = el['film-play'], seek = el['film-time'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const focus = node => node.focus({preventScroll:true});
  const isFilm = () => viewer.dataset.mode === 'film';
  let elapsed = 0, playing = false, hideTimer = 0, dragging = false;
  let started = false, lastStep = -1;
  const guide=sound?.guide;
  const feet = new Vector3();
  const deck = guideDeck(el,inspect);
  function inspect(shot,photo) {
    if (!isFilm() || marks?.reading || !marks) return;
    const running = playing;
    const back = (resume,offset)=>{
      cinema.inert = false;
      if (isFilm()) {
        if(Number.isFinite(offset))jump(shot.arrival+offset);
        focus(cinema);
        setPlaying(resume && running && !document.hidden);
      }
    };
    if (marks.filmStory(shot.place,back,photo)) {
      setPlaying(false);
      cinema.inert = true;
    }
  }
  seek.max = String(filmDuration);
  cinema.tabIndex = -1;
  el['home-button'].disabled = false;
  el['movie-button'].hidden = false;
  el['film-sound'].hidden = !sound;

  function mode(name) {
    resetImage?.('mode');
    if(name!=='film')guide?.leave();
    viewer.dataset.mode = name;
    el.scene.inert = name !== 'walk';
    welcome.hidden = name !== 'intro';
    cinema.hidden = name !== 'film';
    clearTimeout(hideTimer);
    dragging = false;
    repaint();
  }
  function home() {
    if (!stopWalk()) return;
    playing = false;
    sound?.setPaused(true);
    mode('intro');
    el.choices.hidden = false;
    introSound.sync(sound,started);
    if (started) focus(el['choose-walk']);
    if (!reduced.matches) el.choices.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:340});
  }
  function enter(name) {
    const fromIntro = !welcome.hidden;
    mode(name);
    started = true;
    if (fromIntro) introSound.enter(sound);
    sound?.setPaused(false);
    if (!reduced.matches) {
      el.stage.animate([{opacity:fromIntro ? .3 : 0},{opacity:1}],{duration:350,easing:'ease-out'});
    }
  }
  function walk(fromFilm) {
    const here = fromFilm ? filmFrame(elapsed,camera.aspect,reduced.matches) : null;
    if (!startWalk(here)) return;
    playback.seek(here?.time ?? playback.entry);
    playing = false;
    enter('walk');
    focus(el.scene);
  }
  function reveal() {
    if (!isFilm()) return;
    cinema.classList.remove('idle');
    clearTimeout(hideTimer);
    if (playing) hideTimer = setTimeout(() => {
      if (!dragging && !el.help.open && el['hour-panel']?.hidden!==false
          && !cinema.querySelector('button:focus-visible,input:focus-visible')) {
        cinema.classList.add('idle');
      }
    }, 2300);
  }
  function showTime() {
    const text = formatTime(elapsed) + ' / ' + formatTime(filmDuration);
    if (el['film-clock'].textContent !== text) {
      el['film-clock'].textContent = text;
      seek.setAttribute('aria-valuetext',text);
    }
    if (!dragging) seek.value = String(elapsed);
    seek.style.setProperty('--played', String(elapsed*100/filmDuration)+'%');
  }
  function setPlaying(value) {
    playing = value;
    sound?.setPaused(!value || dragging);
    if(!value||dragging)guide?.hold();
    const ended = elapsed >= filmDuration;
    play.dataset.state = value ? 'playing' : ended ? 'ended' : 'paused';
    play.ariaLabel = play.title = value ? 'Пауза' : ended ? 'Смотреть сначала' : 'Продолжить';
    reveal();
    repaint();
  }
  function film(resumeAt) {
    if (!stopWalk()) return;
    enter('film');
    lastStep = -1;
    // A quality reload cannot resume Web Audio without a fresh gesture.
    const restoring=Number.isFinite(resumeAt);
    guide?.enter(!!sound?.enabled,restoring);
    elapsed=restoring ? Math.max(0,Math.min(filmDuration,resumeAt)) : 0;
    frame(0);
    showTime();
    focus(cinema);
    setPlaying(!restoring);
  }
  function togglePlay() {
    if (elapsed >= filmDuration) jump(0);
    setPlaying(!playing);
    showTime();
  }
  function jump(seconds) {
    lastStep = -1;
    guide?.hold();
    resetImage?.('seek');
    elapsed = Math.min(filmDuration,Math.max(0,seconds));
    showTime();
    setPlaying(playing && elapsed < filmDuration);
  }
  function frame(delta) {
    if (playing && !dragging) {
      elapsed = Math.min(filmDuration,elapsed+delta);
      if (elapsed >= filmDuration) setPlaying(false);
      showTime();
    }
    const next = filmFrame(elapsed,camera.aspect,reduced.matches);
    deck.render(next);
    guide?.frame(shots[next.index],next.at,playing&&!dragging);
    if (playing && !dragging && lastStep >= 0 && lastStep+1 === next.step && next.motion>.12) {
      feet.copy(next.position);
      feet.y = 0;
      sound?.step(feet,next.step%2 ? 1 : -1,.45*next.motion);
    }
    lastStep = next.step;
    positionFilmCamera(camera,next);
    playback.seek(next.time);
    const shade = (playing && !dragging) ? next.shade : 0;
    if (el['film-shade'].style.opacity !== String(shade)) el['film-shade'].style.opacity = String(shade);
  }
  function key(event) {
    if (!isFilm()) return;
    reveal();
    switch (event.code) {
      case 'Escape': walk(true); break;
      case 'Space':
        if (event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible')) return;
        togglePlay(); break;
      case 'ArrowLeft': jump(elapsed-5); break;
      case 'ArrowRight': jump(elapsed+5); break;
      case 'PageUp': jump(deck.visit(elapsed,-1)); break;
      case 'PageDown': jump(deck.visit(elapsed,1)); break;
      case 'KeyE': deck.read(); break;
      case 'KeyG': el['film-narration'].click(); break;
      case 'KeyM': sound?.toggle(); break;
      case 'KeyF': fullscreen(); break;
      default: return;
    }
    event.preventDefault();
  }

  el['choose-walk'].addEventListener('click',()=>walk(false));
  el['choose-film'].addEventListener('click',()=>film());
  el['home-button'].addEventListener('click',home);
  el['movie-button'].addEventListener('click',()=>film());
  el['film-home'].addEventListener('click',home);
  el['take-over'].addEventListener('click',()=>walk(true));
  el['film-prev'].addEventListener('click',()=>jump(deck.visit(elapsed,-1)));
  el['film-next'].addEventListener('click',()=>jump(deck.visit(elapsed,1)));
  play.addEventListener('click',togglePlay);
  seek.addEventListener('input',()=>jump(Number(seek.value)));
  seek.addEventListener('pointerdown',event=>{
    dragging = true;
    guide?.hold();
    seek.setPointerCapture(event.pointerId);
    sound?.setPaused(true);
    reveal();
  });
  seek.addEventListener('lostpointercapture',event=>{
    dragging = false;
    if (event.pointerType && isFilm()) focus(cinema);
    sound?.setPaused(!playing);
    reveal();
  });
  cinema.addEventListener('pointermove',reveal);
  cinema.addEventListener('focusin',reveal);
  cinema.addEventListener('pointerdown',event=>{
    if (event.target === cinema || event.target.id === 'film-shade') focus(cinema);
    reveal();
  });
  return {
    home, key, frame, isFilm, get running() { return playing && !dragging; },
    skip() { mode('walk'); started=true; },
    get elapsed() { return elapsed; },
    beginFilm(resumeAt) { started=true; welcome.hidden=true; film(resumeAt); },
  };
}
