// Walk the real capsule on both sides of the post, up the flights and
// along a straight approach to each entrance. Separately push into solids.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {readGround,landscapeBounds} from '../src/ground.js';
import {repairedBounds} from '../src/street-repairs.js';
import {bounds109,access109} from '../src/architecture109.js';
import {fromLocal,localCoordinates} from '../src/coordinates.js';
import {rectangleColliders} from '../src/colliders.js';
import {WalkSurface} from '../src/walk.js';
import porches from '../src/porches109.json' with {type:'json'};

export function exercise(onSurvey){
  const file=path=>readFileSync(new URL(path,import.meta.url));
  const meta=JSON.parse(file('../public/scene/street.json'));
  const bytes=file('../public/ground/summer104.bin');
  const {plan}=readGround(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const b=bounds109(landscapeBounds(repairedBounds(meta.bounds),plan),plan);
  if(onSurvey || process.argv.includes('--survey')){
    const beds=plan.beds.concat([['Flight',29.6,36.86,11.182,12.114],['NorthTree',49.08,50.48,9.365,10.534]]);
    if(onSurvey)onSurvey({bounds:b,beds});
  }
  const {graph,allowed}=rectangleColliders(b,meta.limits);
  const surface=new WalkSurface(graph,access109(allowed));
  graph.traverse(node=>node.geometry?.dispose());
  const results=[];
  function route(id,start,end,z=.162,stop=false,expect=null){
    const p=fromLocal(...start,z),q=fromLocal(...end,z);
    let capsule=surface.stand(p,.226,.277);
    if(!capsule){results.push({id,ok:false,why:'start',start});return}
    const steps=Math.ceil(q.distanceTo(p)/.012);
    const delta=q.clone().sub(p).multiplyScalar(1/steps);
    let low=z,high=0,rise=0;
    const levels=new Set();
    for(let i=0;i<steps;i++){
      const prev=surface.feet(capsule).y;
      capsule=surface.advance(capsule,delta);
      const y=surface.feet(capsule).y;
      if(y>high)high=y;
      if(y<low)low=y;
      rise=Math.max(rise,Math.abs(prev-y));
      levels.add(Math.round(y*1000));
    }
    const last=surface.feet(capsule);
    const {s,t}=localCoordinates(last.x,-last.z);
    const remaining=Math.hypot(s-end[0],t-end[1]);
    const progressed=Math.hypot(s-start[0],t-start[1]);
    const reached=stop?remaining>.21&&progressed>.18:remaining<.087;
    const ok=reached&&rise<=.231&&(expect==null||Math.abs(last.y-expect)<.023);
    const mm=x=>+x.toFixed(3);
    results.push({id,ok,stop,start,end,actual:[mm(s),mm(t),mm(last.y)],missing:mm(remaining),rise:mm(rise),low:mm(low),high:mm(high),levels:levels.size<11?[...levels]:levels.size});
  }
  for(const [i,s]of [30.77,33.23,35.69].entries()){
    route('arc'+i,[s,10.643],[s,13.293],.16,false,1.014);
    route('down'+i,[s,13.293],[s,10.643],1.014,false,.16);
  }
  route('loggia',[30.706,13.356],[35.815,13.356],1.014,false,1.014);
  route('palataWalk',[25.993,10.607],[40.843,10.607]);
  route('pier',[31.999,10.635],[31.999,13.283],.163,true);
  route('gateWest',[-8.142,-16.545],[-12.03,-16.545],.02,false,.246);
  route('gateEast',[-8.142,-15.451],[-12.03,-15.451],.02,false,.246);
  route('bollard',[-9.402,-15.984],[-11.07,-15.984],.16,true);
  route('fence',[-9.574,-17.336],[-11.132,-17.336],.16,true);
  route('theatreWalk',[-6.19,20.861],[-6.19,25.086],.015,false,0);
  route('deck',[-6.19,25.086],[-9.917,25.086],.015,false,.311);
  route('deckExit',[-9.917,25.086],[-6.057,25.086],.311,false,0);
  route('theatrePost',[-6.342,24.1],[-8.617,24.1],.015,true);
  route('theatreDoorstep',[-9.632,20.835],[-9.303,24.486]);
  route('galleryWall',[-17.493,9.675],[-17.493,12.47],.163,true);
  route('altarAisle',[112.95,-11.999],[126.48,-11.999],.16,false,.16);
  route('altarPier',[117.925,-9.568],[117.925,-11.82],.16,true);
  route('altarClosed',[119.8,-9.38],[119.8,-14.1],.16,true,.196);
  route('altarExit',[119.8,-12.17],[119.8,-9.37],.196,false,.16);
  route('hotel',[269.696,9.074],[269.696,12.147],.16,false,.628);
  route('hotelPost',[269.613,9.081],[267.508,9.081],.16,true);
  for(const p of porches){
    route(p.id,[p.s,p.t+2.85],[p.s,p.t+.32],.166,false,.305);
    if(p.type==='pair'){
      const y=p.t+2.677*p.y;
      route('left_'+p.id,[p.s,y],[p.s-2.177,y],.16,true);
      route('right_'+p.id,[p.s,y],[p.s+2.177,y],.16,true);
      route('walk_'+p.id,[p.s-2.778,y-.91],[p.s+2.778,y-.91],.163,false,.16);
    }
  }
  const end=fromLocal(-6,27,0);
  assert(!surface.allowed(end.x,end.z));
  return results;
}
