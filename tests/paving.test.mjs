import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,PlaneGeometry,PerspectiveCamera,MeshStandardMaterial,
  BufferAttribute,Texture,Vector3} from 'three';
import {GeometryLod} from '../src/geometry-lod.js';
import {collectPaving} from '../src/paving-instances.js';
import {splitLayouts} from '../src/gl/materials.js';
import {SECTION_SELECTION_LAYER} from '../src/split-shadows.js';
import {buildStreetBatches} from '../src/street-batches.js';

test('Одновременно видны ближняя и дальняя мостовая, точный выбор и неподвижная тень остаются на месте',()=>{
  const root=new Group(),lod=new GeometryLod();
  root.position.x=2;
  const source=new PlaneGeometry(),m=new MeshStandardMaterial({name:'B01.StreetSetts'});
  const copies=[-4,-30,-40,6].map((z,i)=>{
    const mesh=new Mesh(source,m);
    mesh.castShadow=true;
    mesh.name='Setts_E_0'+i;
    mesh.position.z=z;
    root.add(mesh);
    return mesh;
  });
  root.updateMatrixWorld();
  for(const mesh of copies){
    assert.ok(lod.add(mesh,{vertexCount:4,originalIndexCount:6,levels:[
      {index:new BufferAttribute(new Uint16Array([0,2,1]),1),minDistance:20,maxError:.002},
    ]}));
  }
  lod.preserveShadows();
  const paving=collectPaving(root,lod);
  const camera=new PerspectiveCamera(60,1,.1,300);
  const update=()=>{
    camera.updateMatrixWorld();
    lod.apply(camera,540,new Map(),'minimal');
    paving.update(camera);
  };
  update();
  assert.deepEqual(paving.stats,{tiles:4,visible:3,draws:2});
  const visible=()=>root.children.filter(x=>x.isInstancedMesh&&x.visible).map(x=>[x.geometry.index.count,x.count]);
  assert.deepEqual(visible(),[[6,1],[3,2]]);
  for(const object of copies){
    assert.ok(!object.layers.isEnabled(0)&&object.layers.isEnabled(SECTION_SELECTION_LAYER));
    assert.equal(lod.shadowMeshes.get(object).geometry,source);
  }
  camera.position.z=-23;
  update();
  assert.deepEqual(visible(),[[6,2]]);
  camera.position.z=-50;
  update();
  assert.deepEqual(visible(),[]);
});

test('Материалы WebGL с разными атрибутами сохраняют общую текстуру и настройку теней',()=>{
  const material=new MeshStandardMaterial({name:'B01.Iron',normalMap:new Texture()});
  material.onBeforeCompile=shader=>{shader.custom=true;};
  material.customProgramCacheKey=()=>'custom';
  const root=new Group(),a=new Mesh(new PlaneGeometry(),material),b=new Mesh(new PlaneGeometry(),material);
  b.geometry.computeTangents();
  const c=b.clone();
  root.add(a,b,c);
  assert.equal(splitLayouts(root),1);
  assert.notEqual(b.material,a.material);
  assert.equal(b.material,c.material);
  assert.equal(b.material.normalMap,a.material.normalMap);
  assert.equal(b.material.onBeforeCompile,a.material.onBeforeCompile);
  assert.equal(b.material.customProgramCacheKey(),'custom');
  assert.equal(splitLayouts(root),0);
});

test('Упаковка направлений в WebGL сохраняет координаты, знаки касательных и бюджет',async()=>{
  const root=new Group(),material=new MeshStandardMaterial();
  for(let i=0;i<3;i++){
    const geometry=new PlaneGeometry();
    geometry.computeTangents();
    const mesh=new Mesh(geometry,material);
    mesh.rotation.y=.65;
    mesh.position.z=i;
    root.add(mesh);
  }
  const bytes=12*(12+6+8+8);
  const original=await buildStreetBatches(root,{},{maxAttributeBytes:bytes});
  assert.equal(original.stats.groups,0);
  const packed=await buildStreetBatches(root,{},{maxAttributeBytes:bytes,packedDirections:true});
  assert.equal(packed.stats.attributeBytes,bytes);
  const g=packed.streams[0].mesh.geometry.attributes;
  assert.ok(g.position.array instanceof Float32Array);
  assert.ok(g.normal.array instanceof Int16Array && g.normal.normalized);
  assert.ok(g.tangent.array instanceof Int16Array && g.tangent.normalized);
  const normal=new Vector3().fromBufferAttribute(g.normal,0);
  assert.ok(normal.distanceTo(new Vector3(Math.sin(.65),0,Math.cos(.65)))<.00004);
  assert.equal(g.tangent.getW(0),1);
});
