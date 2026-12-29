import test from 'node:test';
import assert from 'node:assert/strict';
import { MathUtils, PerspectiveCamera } from 'three';
import { rectangleColliders } from '../src/colliders.js';
import { fromLocal, localCoordinates } from '../src/coordinates.js';
import { Walker, WalkSurface, WALK_SPEED, RUN_SPEED, EYE_HEIGHT, walkFov } from '../src/walk.js';
import { walkingSurfaces, carriageLevel } from '../src/street-sound.js';

const near=(v,goal,error=1e-5)=>assert.ok(Math.abs(v-goal)<error, v+' ≠ '+goal+' ± '+error);
const flat={s0:-6,s1:50,t0:-5,t1:8,z:0,kind:'floor',id:'cartway'};
function subject(extra=[]) {
  const {graph,allowed}=rectangleColliders([flat,...extra],flat);
  const surface=new WalkSurface(graph,allowed);
  const w=new Walker(new PerspectiveCamera(61,16/9),surface);
  assert.ok(w.spawn(fromLocal(0,0,0),fromLocal(12,0,EYE_HEIGHT)));
  return w;
}
function frames(w,n,rate=60){for(let i=0;i<n;i++)w.update(1/rate);}
const station=w=>localCoordinates(w.feet().x,-w.feet().z);

test('Поле зрения пешехода зависит от экрана',()=>{
  near(walkFov(16/9),61);
  near(walkFov(4/3),65);
  near(walkFov(390/844),83.0616,.001);
  near(walkFov(.22),84);
  near(walkFov(4),52);
});

test('При 144 Гц каждое нажатие ведёт к плавному ускорению без дублей координат',()=>{
  const w=subject();
  w.key('KeyW',true);
  const steps=[];
  for(let i=0;i<288;i++){
    const old=w.feet();
    w.update(1/144);
    steps.push(w.feet().distanceTo(old));
  }
  assert.ok(steps.every(v=>v>0));
  assert.ok(steps[3]<steps[20]&&steps[20]<steps[70]);
  near(steps.at(-1)*144,WALK_SPEED);
  near(station(w).t,0);
  assert.ok(steps.slice(170).every(v=>Math.abs(v*144-WALK_SPEED)<.00002));
  w.key('KeyW',false);frames(w,145,144);
  assert.ok(w.view.speed<.00001);
});

test('Длина диагонального шага, разгон до бега и торможение',()=>{
  const w=subject();
  w.key('KeyW',true);w.key('KeyD',true);
  frames(w,80);near(w.view.speed,2.24);
  w.key('ShiftRight',true);frames(w,90);
  near(w.view.speed,3.68);near(w.view.stride,1.19,.001);
  near(Math.abs(station(w).t),station(w).s);
  w.key('KeyW',false);w.key('KeyD',false);
  const moving=w.feet();
  frames(w,90);
  const coast=moving.distanceTo(w.feet());
  assert.ok(coast>.16 && coast<.24);
  near(w.view.speed,0);
  w.stop();
  assert.equal(w.keys.size,0);
});

test('Приседание меняет рост и длину шага, не перемещая стопы по вертикали',()=>{
  const w=subject();
  w.key('KeyC',true);w.key('KeyW',true);
  frames(w,120);
  near(w.feet().y,0);
  near(w.view.speed,.42*WALK_SPEED);
  near(w.view.stride,.92*.62);
  near(w.view.height,.96,.02);
  w.key('KeyC',false);w.key('KeyW',false);
  frames(w,120);
  near(w.view.height,EYE_HEIGHT,.004);
});

test('Отключение движения головы не влияет на след ног, поворот и ритм шагов',()=>{
  const a=subject(), b=subject();
  b.view.bob=false;
  const emitted=[[],[]];
  for(const [i,w] of [a,b].entries()){
    w.onStep=(p,side)=>emitted[i].push([p.toArray(),side]);
    w.key('KeyW',true);
  }
  let sway=0,lift=0,roll=0;
  for(let j=0;j<360;j++){
    if(j===120)for(const w of [a,b])w.look(80,90);
    if(j===200)for(const w of [a,b])w.key('ShiftLeft',true);
    for(const w of [a,b])w.update(1/90);
    assert.deepEqual(a.feet(),b.feet());
    sway=Math.max(sway,Math.abs(a.view.sway));
    lift=Math.max(lift,Math.abs(a.view.height-EYE_HEIGHT));
    roll=Math.max(roll,Math.abs(a.camera.rotation.z));
  }
  assert.ok(sway>.05 && sway<.058 && lift>.03 && lift<.045 && roll>.009 && roll<.05);
  assert.deepEqual(emitted[0],emitted[1]);
  assert.ok(emitted[0].length>=9);
  assert.ok(emitted[0].slice(1).every((e,i)=>e[1]===-emitted[0][i][1]));
  near(b.view.sway,0);near(b.view.height,EYE_HEIGHT);near(b.camera.rotation.z,0);
});

test('В упоре о стену шаги и раскачка затихают. Сброс не даёт ложного шага',()=>{
  const w=subject([{id:'shop',s0:3,s1:3.1,t0:-4,t1:4,z:0,kind:'wall'}]);
  let count=0;w.onStep=()=>count++;
  w.key('ShiftLeft',true);w.key('KeyW',true); frames(w,180);
  const before=count,feet=w.feet();
  assert.ok(before>=2);near(station(w).s,2.75,.012);
  frames(w,110);near(w.view.weight,0);
  near(w.feet().distanceTo(feet),0,.002);near(w.view.speed,0,.002);
  assert.equal(count,before);
  w.reset();frames(w,40);near(station(w).s,0);
  assert.equal(count,before);
});

test('Стрелки управляют обзором, по выбору снова двигают пешехода',()=>{
  const w=subject();
  const initial=w.view.angle,p=w.feet();
  w.key('ArrowRight',true);frames(w,30);w.key('ArrowRight',false);frames(w,60);
  near(w.view.angle-initial,-.00192*857*.5);
  near(w.feet().distanceTo(p),0);
  w.look(100000,5000);frames(w,70);
  near(w.view.angle-initial,-.00192*(857*.5+350));
  near(w.view.pitch,-350*.00192);
  w.reset(); w.arrowWalk=true;
  w.key('ArrowUp',true);frames(w,65);
  assert.ok(station(w).s>1.5);
});

test('Бег на редких и нерегулярных кадрах проходит поворот и тормозит у финиша',()=>{
  for(const step of [[1/15],[1/30],[1/144],[.011,.023,.069,.038,.008]]){
    const w=subject();
    const points=[fromLocal(4.043,0,0),fromLocal(4.043,3.196,0),fromLocal(12,3.196,0)];
    w.follow(points);w.autoFast=true;
    let largestTurn=0;
    for(let i=0;i<2200&&w.path;i++){
      const prev=w.view.angle;
      w.update(step[i%step.length]);
      largestTurn=Math.max(largestTurn,MathUtils.radToDeg(Math.abs(w.view.angle-prev)));
    }
    assert.equal(w.pathResult,'completed');
    assert.ok(largestTurn<13);
    assert.ok(w.feet().distanceTo(points.at(-1))<.052);
  }
});

test('Shift и C не прерывают автопрогулку. Клавиша ходьбы передаёт управление на месте',()=>{
  const w=subject();w.follow([fromLocal(25,0,0)]);
  w.key('ShiftLeft',true);frames(w,90);
  near(w.view.speed,RUN_SPEED,.0001);
  w.key('KeyC',true);frames(w,100);
  assert.ok(w.path);
  near(w.view.speed,.42*RUN_SPEED,.0001);
  const p=w.feet();w.key('KeyA',true);
  near(w.feet().distanceTo(p),0);assert.equal(w.pathResult,'interrupted');
  w.stop();frames(w,40);near(w.feet().distanceTo(p),0);
});

test('Подошва различает центр колеи, камень, продольный и поперечный деревянный настил',()=>{
  const underfoot=walkingSurfaces([flat,
    {kind:'step',s0:1,s1:2,t0:-1,t1:1,z:.15,id:'B01_Bridge_W03_1'},
    {kind:'step',s0:3,s1:4,t0:-1,t1:1,z:.19,id:'Cross_0_1_1_bridge_1_3'},
    {kind:'floor',s0:55,s1:69,t0:8,t1:19,id:'cross01',z:0},
  ]);
  assert.equal(underfoot(fromLocal(0,0,0)),'earth');
  assert.equal(underfoot(fromLocal(1.2,0,0)),'earth');
  assert.equal(underfoot(fromLocal(1.2,0,.15)),'wood');
  assert.equal(underfoot(fromLocal(3.2,0,.19)),'wood');
  assert.equal(underfoot(fromLocal(2.86,0,.19)),'wood'); // toe on the first plank
  assert.equal(underfoot(fromLocal(4.18,0,.19)),'wood'); // heel on the last plank
  assert.equal(underfoot(fromLocal(4.18,0,0)),'earth');
  assert.equal(underfoot(fromLocal(0,5,.002)),'stone');
  assert.equal(underfoot(fromLocal(56,12,0)),'stone');
  assert.equal(underfoot(fromLocal(62,12,0)),'earth');
  near(carriageLevel(50,1.5),0);near(carriageLevel(5,0),0);
  assert.ok(carriageLevel(6,1.5)>carriageLevel(20,1.5));
});
