import assert from 'node:assert/strict';
import test from 'node:test';
import {BoxGeometry,DirectionalLight,Group,Mesh,MeshStandardMaterial,Scene,Texture} from 'three';
import {fitJoinery} from '../src/joinery.js';
import {stoneCourse,fitStone} from '../src/masonry.js';
import {installSplitShadows} from '../src/split-shadows.js';

function mock(){
  const scene=new Scene(),model=new Group();
  scene.add(model);
  const tiles=Object.fromEntries(['oak','walnut','paint','lime','sand','grey','dressed'].map(k=>[k,new Texture()]));
  const materials={};
  function part(id,material,geometry=new BoxGeometry(.15,1.55,.019)){
    let node=model.children.find(n=>n.userData.stableId===id);
    if(!node){node=new Group();node.userData.stableId=id;model.add(node);}
    const m=materials[material]??=new MeshStandardMaterial({name:'B01.'+material,map:new Texture(),normalMap:new Texture()});
    const mesh=new Mesh(geometry,m);node.add(mesh);
    return mesh;
  }
  return {model,scene,part,tiles,materials};
}

test('stock grain follows both directions of a door. Protected panels retain the original mesh and material',()=>{
  const {model,part,tiles,materials}=mock();
  const side=new BoxGeometry(.15,1.55,.019);
  const rail=new BoxGeometry(1.12,.09,.013);
  const tall=part('H07_low01','Walnut',side),wide=part('H07_low01','Walnut',rail);
  const sign=part('H07_Display01','Walnut',side);
  const exhibit=part('Timashev_D35','Walnut',side);
  const prior=side.attributes.uv.array.slice();
  const count=fitJoinery(model,tiles);
  assert.equal(count.meshes,2);
  assert.equal(sign.material,materials.Walnut);
  assert.equal(exhibit.geometry,side);
  assert.equal(sign.geometry,side);
  assert.deepEqual(side.attributes.uv.array,prior);
  for(const [mesh,axis,span] of [[tall,1,1.55],[wide,0,1.12]]){
    assert.equal(mesh.material.map,tiles.walnut);
    const {position:p,uv,normal,stock}=mesh.geometry.attributes;
    assert.equal(stock.count,p.count);
    const side=[];
    for(let i=0;i<p.count;i++)if(normal.getZ(i)>.9)side.push(i);
    assert.equal(side.length,4);
    const start=side[0],along=side.find(i=>Math.abs(p.getComponent(i,axis)-p.getComponent(start,axis))>span*.99&&p.getComponent(i,1-axis)===p.getComponent(start,1-axis));
    assert.ok(along!==undefined);
    assert.equal(uv.getX(start),uv.getX(along));
    assert.ok(Math.abs(uv.getY(start)-uv.getY(along))>.52);
  }
});

test('handle contact is limited to the stock at paired pulls and not applied to brass ornament',()=>{
  const {model,part,tiles,materials}=mock();
  const door=part('H07_low01','Pine',new BoxGeometry(.32,.5,.04).translate(0,1.25,0));
  const grip=part('H07_low01','Brass',new BoxGeometry(.32,.3,.04).translate(0,1.25,0));
  const trim=part('H07_low02','Brass',new BoxGeometry(1.12,.04,.03).translate(0,1.25,0));
  assert.equal(fitJoinery(model,tiles).doors,1);
  assert.ok(grip.material.userData.handle104);
  assert.ok(Math.abs(door.geometry.attributes.grip104.getY(0))<.055);
  assert.equal(trim.material,materials.Brass);
  assert.ok(!trim.geometry.attributes.grip104);
});

test('dressed stone is confined to the actual bases, kerbs and newly surveyed channels',()=>{
  assert.equal(stoneCourse('Cross_1_1_0_gully','Kerb'),'edging');
  assert.equal(stoneCourse('Curb_blocks_E1','Ashlar'),'dressed');
  assert.equal(stoneCourse('B01_104_Turn_W0','FootstoneC'),'lining');
  assert.equal(stoneCourse('B01_104_Turn_W0','StreetSettsFar'),'road');
  assert.equal(stoneCourse('H07_low01','Ashlar'),'plinth');
  for(const id of ['H07_Display01','H05_D12','Timashev_A1','Lyra','Carriage','B01_102_Channel0_2_Green']){
    for(const key of ['Kerb','Ashlar','Walnut'])assert.equal(stoneCourse(id,key),null);
  }
});

test('all three slab finishes, the kerb and the channel keep separate samplers and relief. Setts keep their base normals',()=>{
  const {model,scene,part,tiles,materials}=mock();
  const meshes=[part('B01_104_Flags_E1_02','Footstone'),part('B01_104_Flags_E1_02','FootstoneB'),
    part('B01_104_Flags_E1_02','FootstoneC'),part('B01_104_Curb_E','FootstoneB'),part('B01_104_Drain_W1_01','FootstoneC')];
  const road=part('Margins_W0','StreetSetts');
  const shop=part('H07_low01','Walnut');
  const sign=part('H07_Display01','FootstoneB');
  const fit=fitStone(model,tiles);
  fitJoinery(model,tiles);
  assert.equal(fit.patina,materials.Footstone.map);
  assert.equal(fit.stats.unwrapped,3);
  const names=['sand','dressed','grey','dressed','sand'];
  for(const [i,m] of meshes.entries())assert.equal(m.material.map,tiles[names[i]]);
  assert.notEqual(meshes[1].material,meshes[3].material);
  assert.equal(road.material.normalMap,materials.StreetSetts.normalMap);
  assert.equal(sign.material,materials.FootstoneB);
  const light=new DirectionalLight();
  scene.add(light);
  installSplitShadows(scene,model,light,new Set(),true);
  for(const mesh of [...meshes,road,shop]){
    assert.ok(!Object.hasOwn(mesh.material,'customProgramCacheKey'));
    assert.ok(!mesh.material.customProgramCacheKey().includes('split-sun-shadow'));
  }
});
