// Summer aerial paths, in street metres. This same sampler is used for
// the editable Blender take. No previous frames needed after a cut or seek.
import {CatmullRomCurve3, Vector3, Matrix4, MathUtils} from 'three';
import {fromLocal} from './coordinates.js';
import {streetLamps,entryLamps} from './window-field.js';
const {sin,cos,PI}=Math, tau=2*PI;
const {clamp,smoothstep}=MathUtils;
const up=new Vector3(0,1,0),across=fromLocal(0,1,0),along=fromLocal(1,0,0);
const scratch=new Vector3();
const lanes=[
  // The swifts cross the telegraph lines only above the insulators,
  // dipping between the parallel lines in the centre of the road.
  [[-8,-1,17],[-3,-8.3,15],[13,-6.2,12.3],[34,-1.7,7.1],[54,2.8,8.9],
   [72,7.9,14],[82,4,17],[81,-5.8,15],[66,-8,13.6],[45,-1.3,17.2],[28,4,17.5],[7,7.9,14.2]],
  [[86,2,16],[95,-7,15.4],[117,-8,15.2],[136,-1,17],[156,5,15],[170,3,18.3],
   [173,-6,19.8],[155,-8.4,15.2],[136,-3.1,10.1],[113,2.8,10.9],[98,7,14.3]],
  [[178,-2.2,18],[187,7.7,15.8],[211,3,10.3],[233,-2.7,6.9],[249,-3.5,9.6],
   [266,2,14.3],[271,7.2,18.2],[259,8.5,20],[235,3.2,15.2],[215,-5.2,13.8],[194,-8.4,15]],
];
function path(points){
  const curve=new CatmullRomCurve3(points.map(p=>fromLocal(...p)),true);
  curve.arcLengthDivisions=420;
  const length=curve.getLength();
  // A dive gains speed. Integrate dt=ds/v once, then invert the monotone
  // lookup rather than driving the spline with a constant segment fraction.
  const times=new Float64Array(361);
  for(let i=1;i<times.length;i++){
    const h=curve.getPointAt((i-.5)/360,scratch).y;
    times[i]=times[i-1]+length/360/Math.sqrt(141+7.3*(14-h));
  }
  const total=times[360];
  return (sec,out)=>{
    const t=sec-Math.floor(sec/total)*total;
    let a=0,b=360;
    while(b-a>1){const mid=(a+b)>>1;if(t<times[mid])b=mid;else a=mid;}
    return curve.getPointAt((a+(t-times[a])/(times[b]-times[a]))/360,out);
  };
}
const circuits=lanes.map(path);
// Two chases and independent gliders. The smaller groups are intentionally
// asymmetric. Each has its own intervals of active flight and rest.
const sorties=[
  [0, 2.82,1.000,.09,.18,1.03],[0, 2.48,1.000,-.48,1.16,.94],
  [0,12.62,1.000,.83,1.63,.97],[1,13.19,.984,.08,.14,1],
  [1,12.72,.984,.71,-.62,.946],[2,4.46,1.028,.11,.23,1],
  [2,3.91,1.028,-.56,1.12,.974],[2,12.22,1.028,.52,1.96,1.031]
];
export const swiftCount=sorties.length;
export const lanterns111=[...streetLamps,...entryLamps].map(p=>fromLocal(...p));
const before=new Vector3(),after=new Vector3(),vel=new Vector3(),side=new Vector3(),top=new Vector3(),turn=new Vector3(),back=new Vector3();

export function pose111(){
  return {center:new Vector3(),matrix:new Matrix4(),up:0,down:0,bank:0,speed:0};
}
function orient(p,dt,scale,stroke,steer,tilt){
  vel.subVectors(after,before).multiplyScalar(.5/dt);
  p.speed=vel.length();vel.normalize();
  const fx=vel.x,fz=vel.z;
  side.set(-fz,0,fx).normalize();
  // Lean into the turn. The right wing drops under rightward acceleration.
  turn.addVectors(after,before).addScaledVector(p.center,-2).multiplyScalar(1/(dt*dt));
  p.bank=steer*clamp(Math.atan2(turn.dot(side),9.81),-1.08,1.08)+tilt;
  side.applyAxisAngle(vel,p.bank);
  top.crossVectors(side,vel);
  back.copy(vel).negate();
  p.matrix.makeBasis(side.multiplyScalar(scale),top.multiplyScalar(scale),back.multiplyScalar(scale)).setPosition(p.center);
  p.up=Math.max(0,stroke);p.down=Math.max(0,-stroke);
  return p;
}
function positionSwift(i,sec,out){
  const [kind,phase,rate,offset,rise]=sorties[i];
  const k=i*1.837;
  circuits[kind](sec*rate+phase+.175*sin(sec*.754+k),out);
  return out.addScaledVector(across,offset+.46*sin(sec*1.57+k)+.26*sin(sec*.73+1.45*k))
      .addScaledVector(up,rise+.31*sin(sec*1.63+2.33*k)+.12*sin(sec*2.18+k));
}
export function swift111(i,t,p=pose111()){
  const dt=.067,k=2.11*i;
  positionSwift(i,t,p.center);positionSwift(i,t-dt,before);positionSwift(i,t+dt,after);
  const rising=(after.y-before.y)/(.8);
  const beats=smoothstep(sin(t*3.34+k)+.54*cos(t*2.19-k)+rising,-.15,.8);
  const wing=.098+.055*sin(3.41*t+k)+(.07+.74*beats)*sin(tau*(6.96+i*.106)*t+k+.5*cos(t*2.29));
  return orient(p,dt,sorties[i][5],wing,.96,.045*sin(2.44*t+k));
}

function flutter(anchor,j,t,dest){
  // Stay on the street side of a wall fixture. Curved orientation preserves
  // a clear corridor to the shade and the two arms below the lamp.
  const k=2.35*anchor+3.33*j, free=anchor<5||anchor===6;
  const a=t*(2.74+.299*j)+k+1.27*sin(t*1.43+k);
  const radius=.478+.122*cos(t*3.683+k)+.119*sin(1.62*t-k)+j*.052;
  const v=.19+.241*cos(t*2.035+k)+.104*cos(t*4.768-k);
  let x=sin(a)*radius,y;
  if(free){
    const edge=anchor===1||anchor===3?-1:1;
    y=edge*(.628+.32*cos(a)+.024*sin(4.31*t));
  }else{
    // The two hotel lights and the corner of the Palata stand on the
    // eastern side. The kiosk lamp and theatre turn face the cross street.
    y=-(.625+.265*cos(a));
    if(anchor===8){const s=x;x=-y;y=-s;}
  }
  dest.copy(lanterns111[anchor]).addScaledVector(along,x).addScaledVector(across,y);
  dest.y-=.155+v+j*.831;
  return dest;
}
export function moth111(anchor,j,t,p=pose111()){
  const d=.023,k=anchor*1.274+j*7.258;
  flutter(anchor,j,t,p.center);flutter(anchor,j,t-d,before);flutter(anchor,j,t+d,after);
  // The small moths show an open resting phase, a quick close, and jitter
  // rather than an electronic strobe at the film's 24 frames per second.
  const phase=tau*(8.93-.18*j+.047*anchor)*t+.67*sin(t*6.69+k)+k;
  const stroke=.16+.758*sin(phase);
  return orient(p,d,.84+.17*sin(k)+.09*j,stroke,.59,.133*sin(t*7.1+k));
}
