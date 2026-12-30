import {CatmullRomCurve3, MathUtils, Vector3} from 'three';
import {fromLocal} from './coordinates.js';
import {places} from './places.js';
import {EYE_HEIGHT} from './walk-camera.js';

// This still is used by the cover artwork tool only.
export const cover = {eye:[-76.2,233.4,1.72],target:[-89.2,219.1,2.96],vfov:39,time:203.52};

// Each entry owns the walk up to a place, the view and its reading beat.
// Coordinates are longitudinal, transverse, metres above the street.
// The narration uses the already documented album, including uncertainty
// about changes of tenant. No stops at conjectural intermediate façades.
const guide=[
  {
    id:'theatre', photo:'S0463', linger:17,
    approach:[[3.54,6.41],[4.88,11.48],[6.02,15.84]],pace:1.61,
    look:[-10.53,23.66,5.9],detail:[-10.53,23.45,5.14],lens:53,
    text:'Перед нами городской театр Оренбурга. Когда-то здесь был манеж. Под широким фронтоном видны три арки. Присмотритесь к средней. Её нижнюю часть закрывает козырёк над входом.',
  },
  {
    id:'garden',photo:'S0426',linger:17,
    approach:[[4.66,10.32],[1.34,4.4],[-1.52,.83],[-2.31,-7.15]],pace:1.96,
    look:[-12.83,-13.75,2.79],detail:[-11.29,-13.04,2.09],lens:47,
    text:'Здесь, на углу Николаевской и Орской, начинался Александровский сад. На старых снимках видна белая ограда. Когда именно её сменили на железную, мы точно не знаем.',
  },
  {
    id:'arcade',photo:'S0461',linger:18,
    approach:[[-.29,-6.48],[4.21,-2.88]],pace:1.52,travel:7.44,
    look:[12.25,-13.73,5.88],detail:[21.38,-12.36,4.75],lens:52,
    text:'Посмотрите вдоль торговых рядов. От Орской до Гостинодворской тянулся Гостиный двор. Наверху ровный ряд окон, а внизу каждая лавка старалась занять вывеской побольше места.',
  },
  {
    id:'palata',photo:'S0456',linger:18,
    approach:[[13.1,-4.55],[25.36,-5.35],[35.17,-4.42],[46.67,.51]],pace:2.33,
    look:[36.52,12.26,5.98],detail:[37.59,12.21,6.63],lens:56,
    text:'Здесь, в здании бывшей канцелярии, разместилась Контрольная палата. Попробуйте сосчитать колонны. Их шесть, а арок под ними пять. На капителях видны завитки ионического ордера.',
  },
  {
    id:'church',photo:'S0487',linger:19,
    approach:[[54.45,.12],[67.5,.42],[78.75,3.49],[89.13,5.46],[98.54,5.66]],pace:2.38,glances:[[.36,71,-12.1,4.05,.21],[.64,90.3,11.71,4.09,.197]],
    look:[116.32,-20,12.5],detail:[118.3,-17.43,10.6],lens:55,
    text:'Купол и шпиль принадлежат одной церкви, Вознесенской. Колокольня стоит чуть дальше, в глубине двора. Со стороны Николаевской мы видим алтарную часть. Главный вход был со двора.',
  },
  {
    id:'mezzanine',photo:'S0475',linger:17.5,
    approach:[[104.45,5.23],[112.13,1.87],[118.92,-2.38]],pace:2.03,
    look:[125.42,13.96,7.28],detail:[125.25,13.54,7.92],lens:55,
    text:'Дом Тимашевых легко узнать по четырём окнам мезонина. Ещё выше, во фронтоне, есть полукруглое окно.',
  },
  {
    id:'estate',photo:'S0125',linger:18.6,
    approach:[[127.39,2.14],[137.6,4.94],[146.32,5.77],[155.76,4.32],[170.18,.48]],
    pace:2.32,glances:[[.51,157.05,13.69,3.55,.262]],
    look:[178.26,13.66,5.68],detail:[156.85,13.48,3.46],lens:50,focus:[1.95,11.64],
    text:'Перед нами усадьба Скворцова. С ней связывают музыкальный магазин «Лира». На старой фотографии видны нарисованные музыкальные инструменты.',
  },
  {
    id:'corner',photo:'S0502',linger:17,
    approach:[[180.17,.93],[192.63,-2.62],[205.9,-4.24],[215.81,-4.86],[230.68,-4.13]],pace:2.29,turnIn:7.78,glances:[[.285,198.9,-13.5,3.36,.19],[.624,222,-13.5,4.66,.2]],
    look:[223.76,-14.23,5.09],detail:[224.28,-15.08,4.11],lens:48,
    text:'Мы подошли к углу торговых рядов. На двух фотографиях здесь читается фамилия Бутома. Одна вывеска смотрит на Николаевскую, другая встречает прохожих со стороны Гостинодворской.',
  },
  {
    id:'shanin',photo:'S0489',linger:18,
    approach:[[232.49,-8.54],[234.38,-14.12],[234.83,-21.49]],pace:1.89,
    look:[224.8,-28.85,6.07],detail:[224.8,-28.74,6.78],lens:49,focus:[2,11.7],
    text:'Над входом в лавку читается фамилия Шанина. Чуть выше видны четыре маленькие картины, а над ними реклама фотографических изделий «Кодак».',
  },
  {
    id:'pharmacy',photo:'S0499',linger:17,
    approach:[[236.82,-21.79],[239.62,-19.89],[242.59,-13.56],[242.76,-5.59]],pace:1.91,
    look:[251.43,-11.84,5.29],detail:[251.9,-11.06,4.18],lens:54,
    text:'Здесь, на углу, видна Николаевская аптека. Вывеска огибает скруглённый угол. Её можно было прочитать с двух улиц.',
  },
  {
    id:'hotel',photo:'S0494',linger:20,
    // Cross ahead of the shaft ends and let the team draw level before
    // panning up to the hotel. The narration keeps its original timing.
    approach:[[245.12,-1.42],[249.3,1.65],[256.95,.78]],pace:1.81,travel:10.4,
    glances:[[.42,250.2,-1.56,1.42,.29]],
    look:[257.52,12.26,5.63],detail:[274.49,12.29,5.84],lens:56,focus:[.28,12.72],
    text:'Завершим прогулку у гостиницы «Централь». Со стороны Николаевской можно насчитать пятнадцать окон второго этажа. Над ними видна вывеска, а внизу тянется навес гостиничного ресторана.',
  },
];

const {clamp,lerp,smoothstep,smootherstep}=MathUtils;
const pi=Math.PI;
const clamp01=x=>clamp(x,0,1);
const angle=(s,t)=>Math.atan2(t,s);
const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const mixAngle=(a,b,f)=>a+turn(a,b)*f;

let cursor=0,metres=0;
export const shots=guide.map((entry,index)=>{
  const points=(index?[guide[index-1].approach.at(-1)]:[]).concat(entry.approach);
  const curve=new CatmullRomCurve3(points.map(([s,t])=>new Vector3(s,t,0)));
  curve.arcLengthDivisions=400;
  const length=curve.getLength();
  const start=cursor;
  const ramp=Math.min(1.44,.21*length/entry.pace);
  const travel=entry.travel??(length/entry.pace+ramp);
  const arrival=start+travel,end=arrival+entry.linger;
  const place=places.find(p=>p.id===entry.id);
  if(!place||!place.photos.some(([id])=>id===entry.photo))throw new Error('Нет источника для '+entry.id);
  const shot={...entry,place,index,curve,length,base:metres,start,ramp,arrival,travel,end};
  cursor=end;
  metres+=length;
  return shot;
});
export const filmDuration=cursor;
export const formatTime=t=>Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0');
export const filmEpoch=61.25;

function gait(shot,local){
  const {travel,ramp}=shot;
  const t=clamp(local,0,travel),q=Math.min(t,travel-t);
  const d=q<ramp?.5*(q-ramp/pi*Math.sin(pi*q/ramp)):q-.5*ramp;
  const f=d/(travel-ramp);
  return {u:clamp01(t<travel*.5?f:1-f),motion:.5-.5*Math.cos(pi*Math.min(q/ramp,1))};
}
function placeAngles(shot,portion,aspect){
  const f=shot.focus?smootherstep(portion*shot.linger,...shot.focus):smootherstep(portion,0,1);
  const [s,t]=shot.approach.at(-1);
  // Interpolate sightlines so a pan keeps the same angular rhythm across
  // adjacent shop fronts, even when one is much nearer.
  const [a,b,h]=shot.look,[c,d,k]=shot.detail;
  const vfov=shot.lens+clamp((1.55-aspect)*29,0,31);
  const lens=Math.tan(vfov*pi/360);
  // Put the subject beside the postcard on a wide screen, above it on a
  // phone. Compose continuously across the switch and orientation changes.
  const side=smoothstep(aspect,.84,1.32);
  const yaw=mixAngle(angle(a-s,b-t),angle(c-s,d-t),f)+Math.atan(.238*side*lens*Math.min(aspect,1.94));
  const pitch=lerp(Math.atan2(h-1.58,Math.hypot(a-s,b-t)),Math.atan2(k-1.58,Math.hypot(c-s,d-t)),f)-Math.atan(.31*(1-side)*lens);
  return {yaw,pitch,vfov};
}

function viewAt(shot,local,u,pos,aspect){
  const last=shots[shot.index-1];
  const here=placeAngles(shot,clamp01((local-shot.travel)/shot.linger),aspect);
  if(local>=shot.travel)return here;
  const from=last?placeAngles(last,1,aspect):here;
  const toward=placeAngles(shot,0,aspect);
  const progress=clamp01(local/shot.travel),curve=shot.curve;
  const target=curve.getPointAt(Math.min(1,u+5.6/shot.length));
  const heading=angle(target.x-pos.x,target.y-pos.y);
  const ramp=Math.min(shot.turnIn??5.75,shot.travel*.46);
  if(!last)return {...here,vfov:here.vfov+6*(1-smootherstep(progress,0,1)),
    yaw:mixAngle(angle(shot.look[0]-shot.approach[0][0],shot.look[1]-shot.approach[0][1]),here.yaw,smootherstep(progress,0,1))};
  if(shot.id==='pharmacy'){
    // Turn deliberately back across the junction. Interpolating between
    // a moving tangent and an opposite sightline can switch signs at pi.
    const across=smootherstep(progress,0,.63),finish=smootherstep(progress,.58,1);
    return {yaw:mixAngle(mixAngle(from.yaw,.274,across),toward.yaw,finish),
      pitch:lerp(lerp(from.pitch,.124,across),toward.pitch,finish),
      vfov:lerp(from.vfov,toward.vfov,smootherstep(progress,0,1))+6*Math.sin(progress*pi)**2};
  }
  if(shot.travel<9.6){
    const f=smootherstep(progress,0,1);
    return {yaw:mixAngle(from.yaw,toward.yaw,f),pitch:lerp(from.pitch,toward.pitch,f),
      vfov:lerp(from.vfov,toward.vfov,f)+4*Math.sin(progress*pi)**2};
  }
  const enter=smootherstep(local,0,ramp),leave=smootherstep(local,shot.travel-ramp,shot.travel);
  let direction=heading,pitch=.081;
  for(const [at,s,t,h,breadth] of shot.glances??[]){
    const weight=smootherstep(1-Math.abs(progress-at)/breadth,0,1)*.87;
    direction=mixAngle(direction,angle(s-pos.x,t-pos.y),weight);
    pitch=lerp(pitch,Math.atan2(h-1.58,Math.hypot(s-pos.x,t-pos.y)),weight);
  }
  const vfov=57.4+clamp((1.57-aspect)*24,0,26);
  // Looking back at Lyra, the moving tangent crosses the antipode. Use
  // the street axis as a fixed reference throughout this particular turn.
  const leading=shot.turnIn&&enter<1
    ?lerp(turn(0,from.yaw),turn(0,direction),enter)
    :mixAngle(from.yaw,direction,enter);
  return {yaw:mixAngle(leading,toward.yaw,leave),
    pitch:lerp(lerp(from.pitch,pitch,enter),toward.pitch,leave),
    vfov:lerp(lerp(from.vfov,vfov,enter),toward.vfov,leave)};
}

export function filmFrame(time,aspect=16/9,steady=false){
  const t=clamp(time,0,filmDuration);
  const shot=shots.find(seg=>seg.end>t)??shots.at(-1);
  const local=t-shot.start;
  const {u,motion}=gait(shot,local);
  const pos=shot.curve.getPointAt(u);
  let {yaw,pitch,vfov}=viewAt(shot,local,u,pos,aspect);
  const distance=shot.base+u*shot.length,step=distance/.956,phase=step*pi;
  const weight=steady?0:motion;
  const side=.014*weight*Math.sin(phase);
  const s=pos.x-side*Math.sin(yaw),v=pos.y+side*Math.cos(yaw);
  const z=EYE_HEIGHT+.008-.0105*weight*Math.cos(phase*2)+(steady?0:.0032*Math.sin(t*1.72));
  const position=fromLocal(s,v,z);
  yaw+=weight*.0014*Math.sin(phase);
  pitch+=weight*.00162*Math.cos(2*phase);
  const aim=fromLocal(s+10*Math.cos(yaw),v+10*Math.sin(yaw),z+10*Math.tan(pitch));
  const at=t-shot.arrival;
  const opacity=smoothstep(at,-.62,.44)*(shot.index===shots.length-1?1:1-smoothstep(at,shot.linger-.82,shot.linger));
  return {position,aim,vfov:Math.min(87,vfov),roll:weight*.0035*Math.sin(phase),time:filmEpoch+t,
    index:shot.index,shot:shot.start,at,opacity,step:Math.floor(step),motion,distance,shade:0};
}

export function positionFilmCamera(camera,frame){
  camera.position.copy(frame.position);
  camera.lookAt(frame.aim);
  if(frame.roll)camera.rotateZ(frame.roll);
  if(frame.vfov!==camera.fov){camera.fov=frame.vfov;camera.updateProjectionMatrix()}
  camera.updateMatrixWorld();
}
