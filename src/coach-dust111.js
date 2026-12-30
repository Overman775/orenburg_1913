// Recreate dust from the same contact table as the shoe impacts. No
// previous-frame velocity survives a cut, backwards seek or invisible lap.
import {sampleRide,streetPeriod,coachMotion,coachLane,hoofContacts} from './ride.js';

const marks=[],phase={},life=1.65;
function road(s,t){
  const u=t+.032*Math.sin(s*.531)+.072*Math.sin(s*.193);
  const d=Math.min(Math.abs(u+2.247),Math.abs(u+.799),Math.abs(u-.783),Math.abs(u-2.211));
  return .038-.014*(t/3.211)**2+.0026*Math.sin(s*.784+u*.382)-.0081*Math.exp(-d*d/.054);
}
function mark(sec,s,t,kind,id,weight){
  const speed=coachMotion(sec).speed;
  const roll=kind==='hoof' && !speed ? .13 : Math.min(1,speed/1.5);
  const seed=marks.length*37+111;
  marks.push({sec,s,t,h:road(s,t),kind,id,seed,weight:roll*weight*(.82+.18*Math.sin(seed*6.231))});
}
for(const {id,s,t,sec} of hoofContacts){
  mark(sec,s,t,'hoof',id,id.startsWith('hoof')?1:.87);
}
// The tyres catch dry pockets rather than emitting a continuous smoke trail.
for(const [axle,offset,width]of [['front',1.888,.659],['rear',3.21,.689]]){
  for(const d of [-1,1]){
    let n=(axle==='front'?41:26)+d*9;
    for(let sec=n*.013;sec<streetPeriod;sec+=.28+.193*(1+Math.sin(++n*12.3781))){
      const {speed,s}=coachMotion(sec);
      if(speed<.055)continue;
      mark(sec,s+offset,coachLane+d*width,'wheel',axle+(d>0?'.L':'.R'),axle==='rear' ? .76:.54);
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
