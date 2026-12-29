import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { shots, filmFrame, filmDuration, formatTime, positionFilmCamera } from '../src/cinema.js';
import { EYE_HEIGHT, WalkSurface } from '../src/walk.js';
import { rectangleColliders } from '../src/colliders.js';
import { fromLocal,projectAnchor } from '../src/coordinates.js';

import { places } from '../src/places.js';
import { filmEpoch } from '../src/cinema.js';
import photos from '../src/photo-index.json' with {type:'json'};

test('В кадре видны упоминаемые детали, включая края щита Шанина и «Лиру» после поворота',()=>{
  for(const [width,height] of [[390,844],[360,740],[412,915],[1366,768],[1600,900],[1920,1080],[2560,1080]]){
    const aspect=width/height,portrait=width<height;
    const camera=new PerspectiveCamera(55,aspect);
    const visible=(id,t,coords)=>{
      const shot=shots.find(s=>s.id===id);
      positionFilmCamera(camera,filmFrame(shot.arrival+t,aspect));
      for(const xyz of coords){
        const {x,y,visible}=projectAnchor(camera,fromLocal(...xyz),1,1);
        const msg=id+' '+width+'×'+height+' '+JSON.stringify([xyz,x,y]);
        assert.ok(visible&&x>.01&&x<(portrait?.99:.71),msg);
        assert.ok(y>.06&&y<(portrait?.535:.89),msg);
      }
    };
    visible('shanin',8.8,[[224.75,-25.5,10.22],[224.75,-32.46,10.22],[224.75,-25.5,4.46],[224.75,-32.46,4.46]]);
    visible('estate',1.9,[[177.3,13.46,6.7]]);
    visible('estate',11.2,[[155.7,13.4,4.18]]);
    visible('church',3.1,[[119.8,-41.27,25.5],[119.1,-16.9,20]]);
    visible('mezzanine',8.5,[[125.26,13.5,11.35]]);
    visible('hotel',14,[[273.2,12.2,7.8],[274.5,12,3.8]]);
  }
});

test('Непрерывная экскурсия показывает все подтверждённые места один раз',()=>{
  assert.equal(formatTime(filmDuration),'6:08');
  assert.equal(shots.length,11);
  assert.deepEqual(shots.map(s=>s.id).sort(),places.map(s=>s.id).sort());
  for(const s of shots){
    assert.ok(s.place.photos.some(([id])=>id===s.photo));
    assert.ok(photos[s.photo].credit);
    assert.ok(s.place.claims.length>0);
    assert.ok(s.linger>=s.text.trim().split(/\s+/).length/2.25+1);
    assert.equal(filmFrame(s.start).opacity,0);
    assert.equal(filmFrame(s.arrival+1).opacity,1);
    assert.equal(filmFrame(s.end-1).opacity,1);
    const a=filmFrame(s.arrival),b=filmFrame(s.end-.001);
    assert.ok(a.position.distanceTo(b.position)<.007);
    assert.equal(a.motion,0);
    assert.equal(b.motion,0);
    assert.ok(Math.abs(a.time-s.arrival-filmEpoch)<1e-6);
  }
  assert.equal(filmFrame(filmDuration).index,shots.length-1);
  assert.equal(filmFrame(filmDuration).opacity,1);
});

test('Без склеек, скачков камеры, времени и шага на маршруте',()=>{
  for(const aspect of [390/844,1,16/9,21/9]){
    let last=filmFrame(0,aspect);
    for(let i=1;i<=filmDuration*30;i++){
      const time=i/30,view=filmFrame(time,aspect);
      assert.equal(view.shade,0);
      const turn=view.aim.clone().sub(view.position).angleTo(last.aim.clone().sub(last.position));
      assert.ok(turn*180/Math.PI*30 < 47,'скачок направления в '+time);
      assert.ok(Math.abs(view.vfov-last.vfov)*30 < 5.5);
      assert.ok(view.position.distanceTo(last.position)*30 < 2.6);
      assert.ok(view.step===last.step||view.step===last.step+1);
      assert.ok(Math.abs(view.time-last.time-1/30)<1e-6);
      last=view;
    }
    assert.ok(last.step>327);
  }
});

test('Вход в ходьбу на месте камеры на всём пути фильма',()=>{
  const meta=JSON.parse(readFileSync(new URL('../public/scene/street.json',import.meta.url),'utf8'));
  const {graph,allowed}=rectangleColliders(meta.bounds,meta.limits);
  const surface = new WalkSurface(graph,allowed);
  const camera = new PerspectiveCamera();
  for (let i=0; i<=filmDuration*24; i++) {
    const t=i/24, frame=filmFrame(t);
    const floor=frame.position.clone();
    floor.y-=EYE_HEIGHT;
    assert.ok(surface.findSafe(floor,0),'нет опоры в '+t);
    positionFilmCamera(camera,frame);
    const aim=frame.aim.clone().sub(frame.position).normalize();
    assert.ok(camera.getWorldDirection(new Vector3()).distanceTo(aim)<1e-6);
    const mobile=filmFrame(t,390/844);
    assert.ok(mobile.vfov>frame.vfov && mobile.vfov<90);
    assert.ok(mobile.position.distanceTo(frame.position)<.015);
  }
});
