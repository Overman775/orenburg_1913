import {readScene} from './scene.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BoxGeometry,BufferAttribute,Mesh,MeshBasicMaterial,Object3D,PerspectiveCamera} from 'three';
import {GeometryLod,readGeometryLod} from '../src/geometry-lod.js';
import {installSkinCulling} from '../src/skin-culling.js';

test('Все 94 пары индексов подходят к текущим фигурам без замены экипажа',async()=>{
  const url=async ext=>URL.createObjectURL(new Blob([await readFile('public/life/people113.'+ext)]));
  const manifest=await url('json'),binary=await url('bin');
  try{
    const models=await readGeometryLod({manifest,binary,gzip:true},'B01_v096');
    const glb=await readScene('cast');
    const json=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
    const parts=models.get('cast');
    assert.equal(parts.size,94);
    const ids=new Set();
    for(const entry of parts.values()){
      ids.add(entry.node);
      const prim=json.meshes[entry.mesh].primitives[entry.primitive];
      assert.equal(json.materials[prim.material].name,entry.material);
      assert.equal(json.accessors[prim.indices].count,entry.originalIndexCount);
      assert.equal(json.accessors[prim.attributes.POSITION].count,entry.vertexCount);
      assert.deepEqual(entry.levels.map(level=>level.minDistance),[28,55]);
    }
    assert.ok(!ids.has('Cast_Equipage'));
    assert.equal(ids.size,19);
  }finally{
    URL.revokeObjectURL(manifest);
    URL.revokeObjectURL(binary);
  }
});

test('Фигура и тень меняют один индекс, глаза остаются видимыми, луч всегда использует оригинал',()=>{
  const actor='Cast_Birch',anchor=new Object3D();
  anchor.userData.actor=actor;
  const full=new BoxGeometry();
  full.clearGroups();
  const figure=new Mesh(full,new MeshBasicMaterial());
  figure.userData.stableId=actor;
  figure.castShadow=true;
  const eye=new Mesh(new BoxGeometry(),new MeshBasicMaterial({name:'ACT.IrisEarth'}));
  eye.userData.stableId=actor;
  let hit;
  figure.raycast=function(){hit=this.geometry};
  const bounds=installSkinCulling([figure,eye],{worldBindings:[{node:anchor,track:{node:actor}}]},
    {[actor]:{center:[0,0,0],radius:1}},true);
  const groups=new Map([[actor,bounds[0]]]);
  const lod=new GeometryLod();
  const level=(minDistance,n)=>({index:new BufferAttribute(full.index.array.slice(0,n),1),minDistance,maxError:.001});
  assert.ok(lod.add(figure,{originalIndexCount:full.index.count,vertexCount:full.attributes.position.count,
    levels:[level(28,18),level(55,9)]},actor,true));
  lod.preserveShadows();
  assert.ok(figure.castShadow&&!lod.shadowMeshes.has(figure));
  const camera=new PerspectiveCamera(54,16/9,.1,600);
  const visible={intersectsSphere:()=>true};
  const at=(distance,expected,changed,height=1080)=>{
    camera.position.z=distance+1;
    assert.equal(lod.apply(camera,height,groups),changed);
    assert.equal(figure.geometry.index.count,expected);
    assert.equal(eye.intersectsFrustum(visible),true);
    assert.equal(figure.intersectsFrustum(visible),true);
    assert.equal(figure.intersectsFrustum({intersectsSphere:()=>false}),false);
    const shown=figure.geometry;
    figure.raycast();
    assert.equal(hit,full);
    assert.equal(figure.geometry,shown);
    assert.equal(shown.attributes.position,full.attributes.position);
  };
  at(12,36,false);
  at(29,18,true);
  at(27,18,false);
  at(24,36,true);
  at(56,9,true);
  at(53,9,false);
  at(48,18,true);
  at(57,9,true);
  camera.zoom=3;
  at(57,36,true);
  camera.zoom=1;
  at(57,18,true,2160);
  at(5,36,true);
});
