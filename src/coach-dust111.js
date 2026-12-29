// Deterministic contact times from the same walk as scripts/coach_motion.py.
// Bake the marks once from the four stance schedules. No hidden particles or
// previous-frame velocity survive a cut, backwards seek or an invisible lap.
import {sampleRide,streetPeriod,rideEpoch} from './ride.js';

const begin=269.626,length=begin+19.8,speed=1.493,ramp=1.452,on=183.92-rideEpoch;
const duration=length/speed+ramp,step=length/Math.round(length/1.601),lane=-1.56;
const marks=[],phase={},life=1.65;
const clamp=v=>Math.max(0,Math.min(1,v));
function travel(sec){
  const t=Math.min(duration,Math.max(0,sec-on)),h=Math.min(t,duration-t);
  const distance=speed*(h<ramp ? .5*(h-ramp/Math.PI*Math.sin(Math.PI*h/ramp)):h-ramp*.5);
  return t<duration*.5?distance:length-distance;
}
function road(s,t){
  const u=t+.032*Math.sin(s*.531)+.072*Math.sin(s*.193);
  const d=Math.min(Math.abs(u+2.247),Math.abs(u+.799),Math.abs(u-.783),Math.abs(u-2.211));
  return .038-.014*(t/3.211)**2+.0026*Math.sin(s*.784+u*.382)-.0081*Math.exp(-d*d/.054);
}
function mark(sec,s,t,kind,id,weight){
  const v=Math.min(sec-on,duration+on-sec);
  const roll=.5-.5*Math.cos(Math.PI*clamp(v/ramp));
  const seed=marks.length*37+111;
  marks.push({sec,s,t,h:road(s,t),kind,id,seed,weight:roll*weight*(.82+.18*Math.sin(seed*6.231))});
}
for(let j=0;j<4;j++){
  const fore=j%2===1,d=j<2?1:-1;
  const id=(fore?'hoof':'foot')+(d>0?'.L':'.R');
  const stations=[];
  for(let at=(.261+j*.25)*step;at<length-.027*step;at+=step)stations.push(at);
  stations.push(length);
  let frame=0;
  for(const [i,at]of stations.entries()){
    let land=i===0?[.209,.352,.527,.749][j]*step:at-.292*step;
    if(at===length)land=length-[.15,.094,.049,.022][j]*step;
    while(travel(frame/24)<land)frame++;
    mark(frame/24,begin-at+(fore?-.654:.756),lane+d*(fore ? .171:.17),'hoof',id,fore?1:.87);
  }
}
// The tyres catch dry pockets rather than emitting a continuous smoke trail.
for(const [axle,offset,width]of [['front',1.888,.659],['rear',3.21,.689]]){
  for(const d of [-1,1]){
    let n=(axle==='front'?41:26)+d*9;
    for(let sec=on+n*.013;sec<on+duration;sec+=.28+.193*(1+Math.sin(++n*12.3781))){
      mark(sec,begin-travel(sec)+offset,lane+d*width,'wheel',axle+(d>0?'.L':'.R'),axle==='rear' ? .76:.54);
    }
  }
}
marks.sort((a,b)=>a.sec-b.sec);
export function sampleDust111(time,out=[]){
  const {seconds,opacity}=sampleRide(time,phase);
  if(!opacity||seconds>streetPeriod-3){out.length=0;return out;}
  let lo=0,hi=marks.length,n=0;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(marks[mid].sec<seconds-life)lo=mid+1;else hi=mid;
  }
  for(let i=lo;i<marks.length&&marks[i].sec<=seconds;i++){
    const e=marks[i],p=out[n]??(out[n]={});
    p.age=seconds-e.sec;p.seed=e.seed;p.s=e.s;p.t=e.t;p.h=e.h;p.kind=e.kind;p.id=e.id;
    p.weight=e.weight*opacity;n++;
  }
  out.length=n;return out;
}
