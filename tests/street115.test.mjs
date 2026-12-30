import test from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,PerspectiveCamera,Vector3} from 'three';
import {castPoses} from './character-pose.mjs';
import {processionClocks} from '../src/procession.js';
import {sampleRide,coachLane} from '../src/ride.js';
import {filmFrame,filmDuration,positionFilmCamera,shots} from '../src/cinema.js';
import {fromLocal,localCoordinates} from '../src/coordinates.js';

const {rig,walk,ride}=await castPoses();
const clocks=processionClocks(walk.procession);

test('Стопы остаются на месте, цикл замыкается на той же позе, во время пауз шагов нет',t=>{
  const keyBones=['head','hand.L','hand.R','foot.L','foot.R','toe.L','toe.R'];
  const p=new Vector3();
  let drift=0,average=0;
  for(const id of clocks.actors){
    const {period,spans,steps}=walk.procession[id];
    const {pose,bones}=rig(id);
    const initial={},planted={};
    const last=period*walk.fps;
    for(const stamp of steps){
      const time=(stamp>>>3)/walk.fps;
      assert.ok(spans.some(([a,b])=>time>=a&&time<=b),id+' '+time);
    }
    for(const [a,b] of spans)average+=(b-a)/period;
    for(let i=0;i<=last;i++){
      pose(i+1);
      if(i===0||i===last)for(const name of keyBones){
        p.setFromMatrixPosition(bones[name].matrixWorld);
        if(!i)initial[name]=p.clone();
        else assert.ok(p.distanceTo(initial[name])<.0005,id+' '+name);
      }
      const moving=spans.some(([a,b])=>i/walk.fps>a-.41&&i/walk.fps<b+.41);
      for(const name of ['foot.L','foot.R']){
        if(moving){planted[name]=null;continue;}
        p.setFromMatrixPosition(bones[name].matrixWorld);
        planted[name]??=p.clone();
        drift=Math.max(drift,p.distanceTo(planted[name]));
      }
    }
  }
  t.diagnostic('Среднее число идущих '+average.toFixed(2)+', смещение на остановке до '+(1000*drift).toFixed(2)+' мм');
  assert.ok(average>6&&average<10);
  assert.ok(drift<.0025);
});

test('Свободный локоть сгибается в такт шагу, кисть идёт навстречу одноимённой ноге',t=>{
  // Sample the middle of each walk, away from stops and prop interactions.
  const occupied={Reader:'LR',Letter:'LR',Trade:'L',Valley:'L',Tobacco:'R',Courier:'R'};
  const point=(bones,name)=>new Vector3().setFromMatrixPosition(bones[name].matrixWorld);
  let count=0,least=Infinity;
  for(const id of clocks.actors){
    const {spans,exchange}=walk.procession[id],{pose,bones,path}=rig(id);
    const free=['L','R'].filter(s=>!occupied[id.slice(5)]?.includes(s));
    if(!free.length)continue;
    const samples={L:[],R:[]};
    for(const [a,b] of spans)for(let i=Math.ceil((a+1.3)*walk.fps);i<(b-1.3)*walk.fps;i+=2){
      if(exchange&&i/walk.fps>exchange[0]-.5&&i/walk.fps<exchange[1]+.5)continue;
      pose(i+1);
      const direction=new Vector3(0,0,1).transformDirection(path.matrixWorld);
      for(const side of free){
        const shoulder=point(bones,'upper.'+side),elbow=point(bones,'fore.'+side);
        const wrist=point(bones,'hand.'+side),foot=point(bones,'foot.'+side);
        const bend=wrist.clone().sub(elbow).angleTo(elbow.sub(shoulder))*180/Math.PI;
        if(bend>60)continue; // raised arm during a greeting
        samples[side].push({bend,arm:wrist.sub(shoulder).dot(direction),leg:foot.sub(shoulder).dot(direction)});
      }
    }
    for(const side of free){
      const rows=samples[side].sort((a,b)=>a.bend-b.bend),label=id+' '+side;
      const n=rows.length;
      assert.ok(n>24,label);
      const range=rows[Math.floor(.95*n)].bend-rows[Math.floor(.05*n)].bend;
      least=Math.min(least,range);
      assert.ok(range>9&&range<36,label+' '+range);
      const avg=key=>rows.reduce((sum,q)=>sum+q[key],0)/n;
      const arm=avg('arm'),leg=avg('leg');
      let xx=0,yy=0,xy=0;
      for(const q of rows){
        const x=q.arm-arm,y=q.leg-leg;
        xx+=x*x;yy+=y*y;xy+=x*y;
      }
      assert.ok(xy/Math.sqrt(xx*yy)<-.65,label);
      count++;
    }
  }
  t.diagnostic('Свободных рук '+count+', наименьший размах в локте '+least.toFixed(1)+'°');
});

test('В начале паузы взгляд направлен в проём, на товар или к улице',()=>{
  // Surveyed points in (s, t, z) metres. Check the exported eye tracks, including
  // the offset from the path, before a bow, a cuff adjustment or a parcel check.
  const marks=[
    ['Practice',1,[-14.5,8.4,1.58]],['Velvet',2,[16.3,8.,1.5]],
    ['Senior',1,[119.88,-13.33,2.46]],['Summer',2,[97.24,-12.63,1.39]],
    ['Silk',2,[67.,5.,1.61]],['Shade',1,[141.99,14.31,1.46]],
    ['Trade',1,[181.66,-13.08,1.57]],['Tobacco',2,[257.84,12.56,1.47]],
  ];
  for(const [name,index,target] of marks){
    const id='Cast_'+name,{pose,bones}=rig(id);
    const arrival=walk.procession[id].spans[index-1][1];
    pose(1+(arrival+.82)*walk.fps);
    for(const side of ['L','R']){
      const eye=bones['look.'+side].matrixWorld;
      const gaze=new Vector3(0,-1,0).transformDirection(eye);
      const wanted=fromLocal(...target).sub(new Vector3().setFromMatrixPosition(eye));
      assert.ok(gaze.angleTo(wanted)<.065,id+' '+side);
    }
  }
});

test('При встрече с курьером рука касается козырька только в первом проходе',()=>{
  const man=rig('Cast_Fawn'),courier=rig('Cast_Courier');
  const point=(actor,bone)=>new Vector3().setFromMatrixPosition(actor.bones[bone].matrixWorld);
  for(const [time,greeting] of [[64,true],[166,false]]){
    for(const [id,actor] of [['Cast_Fawn',man],['Cast_Courier',courier]]){
      const c=clocks.sample(time,id,{});
      assert.equal(c.moving,true);
      assert.equal(c.glance===0,greeting);
      actor.pose(1+c.seconds*walk.fps);
    }
    const head=point(man,'head');
    const distance=point(courier,'head').distanceTo(head);
    const height=point(man,'hand.R').distanceTo(head);
    assert.ok(greeting ? distance<2&&height<.26 : distance>10&&height>.55);
  }
});

test('Кисти держат газету, папку и поводья при движении и на остановках',t=>{
  const inverse=new Matrix4(),direction=new Vector3(),forearm=new Vector3(),at=new Vector3();
  const coach=rig('Cast_Equipage',ride);
  let bend=0,grip=0;
  for(const id of ['Reader','Letter','Trade','Fawn','Driver']){
    const driving=id==='Driver',name='Cast_'+id;
    const {pose,bones}=rig(name,driving?ride:walk);
    const last=driving ? ride.frameEnd : walk.procession[name].period*walk.fps+1;
    const first=new Vector3();
    let travel=0;
    for(let frame=1;frame<=last;frame++){
      pose(frame);
      if(driving)coach.pose(frame);
      for(const side of ['L','R']){
        const hand=bones['hand.'+side].matrixWorld;
        direction.set(0,0,-1).transformDirection(hand);
        forearm.setFromMatrixPosition(hand).sub(at.setFromMatrixPosition(bones['fore.'+side].matrixWorld));
        bend=Math.max(bend,forearm.angleTo(direction));
        if(driving){
          // Both ends of the leather strap pass through the original
          // palm-centred grip even as the driver turns to his passenger.
          at.setFromMatrixPosition(coach.bones['rein7.'+side].matrixWorld).applyMatrix4(inverse.copy(hand).invert());
          grip=Math.max(grip,at.sub(direction.set(side==='L'?-.024:.024,-.013,-.1)).length());
        }
      }
      if(id==='Letter'||id==='Reader'){
        at.setFromMatrixPosition(bones['hand.R'].matrixWorld).applyMatrix4(inverse.copy(bones['hand.L'].matrixWorld).invert());
        if(frame===1)first.copy(at);
        assert.ok(Math.abs(at.x-first.x)<.001);
        travel=Math.max(travel,at.distanceTo(first));
      }
    }
    if(id==='Reader')assert.ok(travel<.001);
    if(id==='Letter')assert.ok(travel>.02&&travel<.04);
  }
  t.diagnostic('Максимальный изгиб кисти '+(bend*180/Math.PI).toFixed(1)+'°, отклонение поводьев до '+(grip*1000).toFixed(2)+' мм');
  assert.ok(bend<Math.PI/4&&grip<.003);
});

test('Экскурсия проходит в стороне от брички и людей, на подходе к гостинице видны оба седока',t=>{
  const cast=clocks.actors.map(id=>({id,path:walk.tracks.find(a=>a.node===id+'.Path')}));
  function clearance(m,s,t){
    if(!m.opacity)return Infinity;
    // Swept box from the muzzle to the rear rim, including shafts and hubs.
    return Math.hypot(Math.max(0,Math.abs(s-m.s-1.04)-3.10),Math.max(0,Math.abs(t-coachLane)-.93));
  }
  let coach=Infinity,people=Infinity,bystanders=Infinity;
  const clock={};
  for(let i=0;i<filmDuration*walk.fps;i++){
    const frame=filmFrame(i/walk.fps);
    const {s,t}=localCoordinates(frame.position.x,-frame.position.z);
    const m=sampleRide(frame.time);
    coach=Math.min(coach,clearance(m,s,t));
    for(const {id,path} of cast){
      clocks.sample(frame.time,id,clock);
      const q=path.poseAt(walk.frameStart+clock.seconds*walk.fps).position;
      const p=localCoordinates(q.x,q.y);
      people=Math.min(people,Math.hypot(p.s-s,p.t-t));
      bystanders=Math.min(bystanders,clearance(m,p.s,p.t));
    }
  }
  assert.ok(coach>1&&people>.7&&bystanders>.57);
  t.diagnostic('Минимальное расстояние от камеры до габарита брички '+coach.toFixed(2)+' м');
  const actors=['Equipage','Driver','Visitor'].map(id=>rig('Cast_'+id,ride));
  const hotel=shots.find(s=>s.id==='hotel');
  for(const aspect of [360/800,390/844,844/390,16/9]){
    const camera=new PerspectiveCamera(55,aspect);
    for(const elapsed of [3.65,4.35,4.84]){
      const f=filmFrame(hotel.start+elapsed,aspect),m=sampleRide(f.time);
      assert.equal(m.opacity,1);
      assert.equal(m.moving,false);
      positionFilmCamera(camera,f);
      for(const [i,actor] of actors.entries()){
        actor.pose(1+m.seconds*ride.fps);
        const bone=actor.bones[i?'head':'lowerlip'];
        const p=new Vector3().setFromMatrixPosition(bone.matrixWorld).project(camera);
        assert.ok(Math.abs(p.x)<.87&&Math.abs(p.y)<.76&&p.z<1);
      }
    }
  }
});
