import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {BoxGeometry,Group,Mesh,MeshStandardMaterial,Texture} from 'three';
import {installShowcases114} from '../src/showcases114.js';
import assets from '../src/stock-assets114.json' with {type:'json'};

const hash=b=>createHash('sha256').update(b).digest('hex').slice(0,14);

test('114 · 137 исходных витрин имеют по одному дополнению, а карты и модель соответствуют манифесту',async()=>{
  const data=await readFile('public/shop114/display.bin');
  const raw=gunzipSync(data);
  assert.equal(createHash('sha256').update(raw).digest('hex'),'33aaf228de292543c278305b1683aa596a92901c888795b1963ec56b09ec13d6');
  assert.equal(assets.model,'display.bin?v='+hash(data));
  const glb=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
  const cases=glb.nodes.filter(n=>n.extras.goods114);
  const ids=new Set(cases.map(n=>n.extras.stableId));
  const slots=JSON.parse(await readFile('tests/fixtures/showcases.json'));
  assert.equal(cases.length,137);
  assert.deepEqual(ids,new Set(slots));
  assert.equal(cases.filter(n=>n.extras.flank114).length,68);
  assert.equal(cases.filter(n=>n.extras.lift114).length,30);
  assert.equal(glb.nodes.filter(n=>n.extras.entry114).length,46);
  assert.equal(glb.nodes.filter(n=>n.extras.room114&&!n.extras.entry114).length,283);
  assert.ok(glb.nodes.every(n=>n.extras.grade==='D'));
  const records=glb.nodes.map(n=>n.extras);
  const upstairs=records.filter(e=>e.upstairs114);
  assert.equal(upstairs.length,204);
  assert.equal(new Set(upstairs.map(e=>e.upstairs114)).size,8);
  assert.ok(upstairs.every(e=>e.bottom114>4.3&&/Room[EF]/.test(e.finish114)&&!e.finish114.includes('Shade')));
  assert.ok(records.some(e=>e.stableId==='GD_Return_L00_01'&&e.entry114&&e.finish114.includes('RoomH')));
  assert.deepEqual(records.filter(e=>e.church114).map(e=>e.church114).sort(),[5,5,5,8]);
  const mounts=records.filter(e=>e.mounts114);
  assert.equal(mounts.reduce((a,e)=>a+JSON.parse(e.joints114).length,0),61);
  assert.equal(mounts.reduce((a,e)=>a+JSON.parse(e.fix114)[1].length,0),10);
  assert.equal(records.find(e=>e.stableId==='GD_Kiosk').news114,29);
  const atlases=glb.materials.map(m=>m.extras.slot114).filter(k=>/^(Wall|Goods|Room|Press)/.test(k));
  assert.deepEqual(new Set(atlases),new Set(Object.keys(assets.textures)));
  let total=data.length;
  for(const file of Object.values(assets.textures)){
    const [name,rev]=file.split('?v=');
    const webp=await readFile('public/shop114/'+name);
    assert.equal(hash(webp),rev);
    total+=webp.length;
  }
  assert.equal(total,assets.bytes);
});

test('114 · верхние комнаты не загнуты на откосы, фойе и храм сквозные',async()=>{
  const data=gunzipSync(await readFile('public/shop114/display.bin'));
  const len=data.readUInt32LE(12);
  const {nodes,meshes,materials,accessors}=JSON.parse(data.toString('utf8',20,20+len));
  const upper=nodes.filter(n=>n.extras.upstairs114);
  assert.equal(upper.length,204);
  for(const n of upper){
    const walls=meshes[n.mesh].primitives.filter(p=>/^Room[EF]$/.test(materials[p.material].extras.slot114));
    assert.equal(walls.length,1,n.name);
    const p=walls[0];
    assert.equal(accessors[p.indices].count,6,n.name);
    // glTF depth is -Z in each facade basis. A single flat print uses
    // exactly four vertices at one depth, including the hotel corner.
    const xyz=accessors[p.attributes.POSITION];
    assert.equal(xyz.count,4,n.name);
    assert.ok(Math.abs(xyz.max[2]-xyz.min[2])<1e-6,n.name);
    assert.ok(n.extras.singleWall114&&n.extras.depth114<.47,n.name);
  }
  const sections=nodes.map(n=>n.extras);
  assert.deepEqual(new Set(sections.filter(e=>e.church114).map(e=>e.vault114)),new Set(['Lateral_0','Lateral_1','Sanctuary','Drum']));
  assert.equal(sections.filter(e=>e.foyer114==='entrance').length,3);
  assert.equal(sections.filter(e=>e.foyer114==='end').length,3);
  assert.equal(sections.filter(e=>e.foyer114==='gallery').length,11);
  assert.ok(sections.filter(e=>e.foyer114||e.vault114).every(e=>!e.finish114.includes('RoomA')));
  const front=gunzipSync(await readFile('public/front109/architecture.bin'));
  const shell=JSON.parse(front.toString('utf8',20,20+front.readUInt32LE(12)));
  assert.equal(shell.nodes.filter(n=>n.extras.openTemple114).length,5);
  assert.equal(shell.nodes.filter(n=>n.extras.openFoyer114).length,13);
  const windows=shell.nodes.filter(n=>n.extras.openFoyer114&&/^Theatre_Gallery_/.test(n.extras.stableId));
  assert.equal(windows.length,11);
  assert.equal(new Set(windows.map(n=>n.mesh)).size,2);
});

test('114 · на газетных листах, пачках и рулонах есть текстуры изданий',async()=>{
  const raw=gunzipSync(await readFile('public/shop114/display.bin'));
  const doc=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
  const kiosk=doc.nodes.find(n=>n.extras.stableId==='GD_Kiosk');
  const k=kiosk.extras;
  assert.deepEqual([k.news114,k.imprints114,k.stacks114,k.rolls114],[29,8,12,4]);
  const count={};
  for(const p of doc.meshes[kiosk.mesh].primitives){
    const key=doc.materials[p.material].extras.slot114;
    if(!key.startsWith('Press'))continue;
    count[key]=doc.accessors[p.indices].count/3;
    assert.ok(p.attributes.TEXCOORD_0!=null);
  }
  assert.equal(count.PressA,8); // Four fascia signs only.
  assert.ok(count.PressB>150&&count.PressC>150);
});

function original114(root,stableId,shared){
  const base=new Group();
  base.userData.stableId=stableId;
  root.add(base);
  const mesh=new Mesh(shared,new MeshStandardMaterial());
  base.add(mesh);
  return mesh;
}
function piece114(parent,key,data){
  const mat=new MeshStandardMaterial();
  mat.userData.slot114=key;
  const m=new Mesh(new BoxGeometry(),mat);
  m.userData={draft114:true,...data};
  parent.add(m);
  return m;
}
test('114 · общие исходные доски и товары не двигаются вместе с изменённым задником',()=>{
  const root=new Group(),scene=new Group();
  const initial=new BoxGeometry(.48,.8,.6).translate(0,.57,-.45);
  const copy=initial.attributes.position.clone();
  const a=original114(root,'wide',initial),b=original114(root,'side',initial);
  a.raycast=function(){assert.equal(this.geometry,initial);throw new Error('pick interrupted');};
  piece114(scene,'Wood',{stableId:'wide',move114:.782,goods114:'books',lift114:0,outer114:0});
  piece114(scene,'Wood',{stableId:'side',goods114:'books',flank114:1});
  const tour=installShowcases114(root,{scene,maps:new Map()});
  assert.equal(tour.stats.moved,1);
  assert.equal(b.geometry,initial);
  assert.notEqual(a.geometry,initial);
  const shown=a.geometry;
  assert.throws(()=>a.raycast(),/pick interrupted/);
  assert.equal(shown,a.geometry);
  assert.deepEqual(initial.attributes.position.array,copy.array);
  for(let i=0;i<copy.count;i++){
    const p=a.geometry.attributes.position;
    assert.equal(copy.getX(i),p.getX(i));
    assert.equal(copy.getY(i),p.getY(i));
    assert.ok(Math.abs(copy.getZ(i)-(copy.getZ(i)<-.637?.782:0)-p.getZ(i))<1e-6);
  }
});

test('114 · ночью кабинеты на одном атласе освещены по-разному, переключение обратимо',()=>{
  const root=new Group(),scene=new Group(),maps=new Map([['RoomA',new Texture()]]);
  const a=piece114(scene,'RoomA',{lit114:true,room114:'office'});
  const b=piece114(scene,'RoomA',{lit114:false,room114:'office'});
  const tour=installShowcases114(root,{scene,maps});
  const day=a.material.emissive.clone();
  assert.equal(a.material.map,b.material.map);
  assert.notEqual(a.material,b.material);
  tour.set('night');
  assert.ok(a.material.emissive.r>b.material.emissive.r*5);
  tour.set('morning');tour.set('evening');tour.set('day');
  assert.ok(a.material.emissive.equals(day)&&b.material.emissive.equals(day));
});
