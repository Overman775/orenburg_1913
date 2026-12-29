// New editable Blender objects replace only their 096 counterparts.
// Keep the existing material library, local glass probes and the whole cast.
import porches from './porches109.json' with {type:'json'};
import {DoubleSide,MeshStandardMaterial,SRGBColorSpace,TextureLoader} from 'three';
import {cutPaving} from './ground.js';
import {fromLocal,toBlender,localCoordinates} from './coordinates.js';
import {revision109} from './architecture-rev.js';
import fixing from './fixings109.json' with {type:'json'};
const tints={Dressed:[.188,.181,.167],Shell:[.742,.763,.724],Mask:[.377,.393,.4],Wreath:[.564,.594,.567],Keystone:[.882,.889,.831]};
export async function loadArchitecture(loader){
  const response=await fetch('./front109/architecture.bin?v='+revision109);
  if(!response.ok)throw Error('Не загружена архитектура 109');
  const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [gltf,notice]=await Promise.all([
    loader.parseAsync(bytes,''),new TextureLoader(loader.manager).loadAsync('./front109/notice.png?v='+revision109),
  ]);
  notice.flipY=false;
  notice.colorSpace=SRGBColorSpace;
  notice.name='Касса театра';
  return {model:gltf.scene,notice};
}
export function makeFront109(model,{model:additions,notice},planting){
  const materials=new Map(),retired=[],seen=new Set();
  const stats={relocated:0,gateGrass:0,replaced:0,objects:0,paving:0,faces:0,panels:0,columns:0,medallions:0,shopPorches:0,church:0,upperSashes:0};
  const nodes=new Set(additions.children.map(n=>n.userData.stableId));
  const chapelGarden=nodes.has('Garden_fence1');
  const team=nodes.has('Theatre_End');
  const hotel=nodes.has('Central_Canopy');
  model.traverse(o=>{
    const m=o.material;
    if(o.isMesh&&m?.name?.startsWith('B01.')&&!materials.has(m.name))materials.set(m.name,m);
    if(o.isMesh&&m?.userData.sail108)materials.set('109:canvas',m);
    if(o.isMesh&&m?.name==='108 · Сухая земля')materials.set('Soil',m);
    const id=o.userData.stableId;
    if(!id)return;
    if(team)for(const name of ['deck','post','gardenDeck','gardenPost']){
      if(id!==fixing.crossing[name])continue;
      const {s}=localCoordinates(o.position.x,-o.position.z);
      o.position.copy(fromLocal(s,fixing.crossing[name+'T'],o.position.y));
      o.updateMatrix();
      stats.relocated++;
    }
    if(nodes.has(id)||/^Palata_(Wing|D21_|Corpus$|Ionic$|Orskaya$)/.test(id)
        ||(team&&/^Theatre_(End|Side|Canopy)$/.test(id))
        ||(chapelGarden&&/^Garden_fence[01]$/.test(id))||(hotel&&/^Central_Canopy$/.test(id))
        ||(nodes.has('GD_S0_Porch_02')&&/^GD_S[0-3]_A\d\d$/.test(id)))retired.push(o);
    if(/^(?:B01_104_Flags_E1_0[23]_|B01_Walk_E1$|Curb_blocks_E1$)/.test(id)){
      const cuts=id.startsWith('B01_104')?fixing.cuts:fixing.cuts.filter(p=>p[0]==='Tree');
      o.traverse(mesh=>{
        if(!mesh.isMesh)return;
        const g=cutPaving(mesh.geometry,cuts);
        if(!g)return;
        g.userData.streetShape=true;
        g.computeBoundingBox();
        mesh.geometry=g;
        stats.paving++;
      });
    }
  });
  for(const ob of retired)ob.removeFromParent();
  stats.replaced=retired.length;
  if(chapelGarden){
    for(const change of fixing.garden){
      const item=planting.meta.entry.find(e=>e.id===change.id);
      item.st=change.st;
      item.scale=change.scale;
      item.pos=toBlender(fromLocal(...change.st,item.pos[2]));
    }
    const grass=planting.forms.get('meadow').find(o=>o.type==='grass').lod[0];
    const points=grass.attributes.position;
    for(let i=0;i<points.count;i++){
      const {s,t}=localCoordinates(points.getX(i),-points.getZ(i));
      if(-s<.945&&-t>3.624&&-t<5.547){
        points.setY(i,points.getY(i)-.284);
        stats.gateGrass++;
      }
    }
    grass.computeBoundingBox();
    grass.computeBoundingSphere();
  }
  const plant=fixing.plant;
  planting.meta.entry.push({...plant,pos:toBlender(fromLocal(...plant.st,plant.z))});
  const soil=materials.get('Soil').clone();
  const colorMaterials=new Map();
  soil.vertexColors=true;
  const paper=new MeshStandardMaterial({name:'109 · Бумага',color:0xd9c69d,roughness:.856});
  const bill=new MeshStandardMaterial({name:'109 · Касса',map:notice,roughness:.89});
  function bind(key){
    if(key==='Notice')return bill;
    if(key==='Linen')return materials.get('109:canvas')??materials.get('B01.Canvas');
    if(key==='Soil')return soil;
    if(key==='Paper'&&!materials.has('B01.Paper'))return paper;
    const original=materials.get('B01.'+(tints[key]?'Lime':key));
    if(!original)throw new Error('Потерян материал 109 · '+key);
    return original;
  }
  for(const ob of [...additions.children]){
    const id=ob.userData.stableId;
    if(!id||seen.has(id))throw Error('Повтор кода фасада '+id);
    seen.add(id);
    stats.objects++;
    if(ob.userData.site109.startsWith('Храм · '))stats.church++;
    if(ob.userData.site109==='Ряды · Верхние окна')stats.upperSashes++;
    if(id.startsWith('Palata_Shaft_'))stats.columns++;
    if(/^Palata_(Masque|EndMask)/.test(id))stats.medallions++;
    if(/^Palata_Sail/.test(id))stats.panels++;
    if(/^GD_S\d_Porch_/.test(id))stats.shopPorches++;
    ob.traverse(piece=>{
      if(!piece.isMesh)return;
      const key=piece.material.userData.key109;
      piece.material=bind(key);
      if(!piece.material)throw Error('Нет отделки '+key);
      piece.userData.key109=key;
      piece.geometry.userData.streetShape=true;
      piece.receiveShadow=!piece.material.transparent;
      piece.castShadow=key!=='Glass'&&!piece.material.transparent;

      if(key==='Linen')piece.material.side=DoubleSide;

      stats.faces+=piece.geometry.index.count/3;
    });
    model.add(ob);
  }
  model.updateMatrixWorld(true);
  if(stats.columns!==6||stats.medallions!==11||stats.panels!==27||stats.paving<2)throw Error('Неполный фасад палаты');
  if(!hotel||!team||!chapelGarden||stats.shopPorches!==porches.length||stats.relocated!==4||stats.gateGrass<330)throw Error('Не все элементы на месте '+JSON.stringify(stats));
  if(stats.church!==10||stats.upperSashes!==99)throw Error('Не собран восточный фасад Гостиного двора');
  return {stats,finish(){
    model.traverse(n=>{
      const key=n.userData.key109;
      if(!n.isMesh||!key||!tints[key])return;
      if(!colorMaterials.has(key)){
        const m=n.material.clone();
        m.color.setRGB(...tints[key]);
        colorMaterials.set(key,m);
      }
      n.material=colorMaterials.get(key);
    });
    return stats;
  }};
}
// The walk stops at the far end of the existing theatre canopy. No open
// extension to the next block. Reuse the actual plank crown on the gully.
export function access109(allowed){
  return (x,z)=>{
    if(allowed(x,z))return true;
    const {s,t}=localCoordinates(x,-z);
    return t>=21.15&&t<=26.67&&s>=-10.32&&s<=-4.1;
  };
}
export function bounds109(list,layout){
  const moved=new Map();
  const newBounds=list.filter(b=>!/^(?:Palata_Arcade$|Theatre_(?:side_post|post)$|HotelPost_|Garden$)/.test(b.id)).map(b=>{
    if(/^GD_CryptP[0-3]$/.test(b.id))return {...b,t0:-11.326,t1:-10.297};
    if(b.id.startsWith('GUARDCross_0_-1_016.')){
      const t=fixing.crossing.gardenPostT;
      return {...b,t0:t-.116,t1:t+.116};
    }
    if(b.id.startsWith(fixing.crossing.gardenDeck+'_')&&b.ramp){
      const dt=fixing.crossing.gardenDeckT-b.ramp.t;
      if(!moved.has(b.ramp))moved.set(b.ramp,{...b.ramp,t:fixing.crossing.gardenDeckT});
      return {...b,t0:b.t0+dt,t1:b.t1+dt,ramp:moved.get(b.ramp)};
    }
    if(['cross01','cross_drain011'].includes(b.id))return {...b,t1:26.974};
    return b;
  });
  function rect(id,s0,s1,t0,t1,z=0,kind='wall'){
    newBounds.push({id,s0,s1,t0,t1,kind,z,height:kind==='step'?z:3.2});
  }
  // Short square supports. The walk across the closed stores under the
  // portico stops at the wall, with no passage through the sanctuary.
  rect('GD_AltarPaving',113.61,125.99,-12.91,-10.736,.196,'floor');
  // S0456. Five shared courses in front of the three central arches.
  const r=.74,X=33.23;
  let low=26.191;
  for(let i=0;i<5;i++){
    const x=X+(i-2)*2.46;
    rect('Palata_pier_'+i,low,x-r,12.072,i===0?13.79:12.97);
    low=x+r;
    if(i===0||i===4)rect('Palata_rail_'+i,x-r,x+r,12.063,12.981);
    else{
      rect('Palata_inside_'+i,x-r,x+r,12.08,12.237,.844,'step');
      rect('Palata_arc_'+i,x-r,x+r,12.222,13.775,1.014,'step');
    }
  }
  for(let j=0;j<4;j++)rect('Palata_flight_'+j,X-3.305,X+3.305,11.218+.251*j,12.092,.334+.17*j,'step');
  rect('Palata_cheek_0',X-3.65,X-3.294,11.181,12.106);
  rect('Palata_cheek_1',X+3.294,X+3.65,11.181,12.106);
  rect('Palata_pier_5',low,40.27,12.072,13.79);
  rect('Palata_landing',26.71,39.75,12.938,13.79,1.014,'step');
  rect('Palata_return',9.98,10.18,19.92,23.98);
  rect('Garden_West',-106,-10.109,-70,-16.951);
  rect('Garden_Corner',-106,-10.109,-15.018,-11.368);
  rect('Garden_Path',-106,-12.52,-16.96,-15.014);
  rect('Garden_Bollard',-10.306,-10.074,-16.106,-15.877);
  rect('Garden_Gravel',-12.53,-10.45,-16.958,-15.011,.246,'floor');
  rect('Garden_Lip',-10.48,-10.157,-16.96,-15.013,.19,'floor');
  rect('Theatre_Wall',-20.76,-16.782,11.319,13.46);
  rect('Theatre_GalleryStep',-19.818,-17.738,11.078,11.322,.304,'step');
  rect('Theatre_Notice',-10.31,-10.021,14.456,15.57);
  rect('Theatre_EntryStep',-10.3,-9.649,23.768,26.37,.311,'step');
  for(const u of [8.78,10.57,12.57,14.41])rect('Theatre_post_'+u,-7.504,-7.224,36.53-u,36.81-u);
  const {postT,deckT,deck}=fixing.crossing;
  rect('Theatre_Guard',-9.198,-8.962,postT-.116,postT+.116);
  if(layout){
    const [angle,scale,,cross,d,base,length,width,count]=layout.boards[deck];
    if(!cross||d!==-1||count!==7)throw Error('Проверьте настил театра');
    const ramp={s:base,t:deckT,ds:d*Math.cos(angle),dt:-d*Math.sin(angle),
      half:width*.5,length:length*scale,
      heights:Array.from({length:count+1},(_,i)=>.097+.136*i/count+.092*(i/count)*(1-i/count))};
    newBounds.push({id:deck,kind:'step',z:.185,s0:-9.078,s1:-7.703,t0:deckT-width/2,t1:deckT+width/2,ramp});
  }
  for(const k of [-1,1]){
    const x=269.7+k*1.674;
    rect('HotelPost_'+k,x-.113,x+.113,8.96,9.186);
  }
  for(const q of porches){
    if(q.type!=='pair')continue;
    for(const k of [-1,1]){
      const x=q.s+k*1.366*q.x,y=q.t+2.677*q.y;
      rect(q.id+'_frame'+k,x-.298*q.x,x+.298*q.x,y-.111*q.y,y+.111*q.y);
    }
  }
  const [s,t]=fixing.plant.st;
  rect('Palata_D14_second',s-.21,s+.21,t-.21,t+.21);
  return newBounds;
}
