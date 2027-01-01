import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone, Box3, BufferAttribute, Float32BufferAttribute, Frustum, Group, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from 'three';
import { assembleDistantPeople } from '../src/people-distance.js';
import { GeometryLod } from '../src/geometry-lod.js';
import { streetParts, installStreetDetail } from '../src/street-detail.js';
import { batchWindowGlass } from '../src/window-batches.js';
import { SECTION_SELECTION_LAYER } from '../src/split-shadows.js';

test('Дальний силуэт сохраняет скелет, исчезает в паузе маршрута и уступает место полному костюму вблизи',()=>{
  const group=new Group();
  const bone=new Bone();
  const skel=new Skeleton([bone]);
  const lod=new GeometryLod();
  const actor='Cast_Bronze';
  const meshes=[];
  for(const name of ['ACT.Slate','ACT.Moss','ACT.Button']){
    const g=new PlaneGeometry();
    const n=g.attributes.position.count;
    g.setAttribute('skinIndex',new Uint16BufferAttribute(new Uint16Array(n*4),4));
    g.setAttribute('skinWeight',new Float32BufferAttribute(Array(n).fill([1,0,0,0]).flat(),4));
    const mesh=new SkinnedMesh(g,new MeshStandardMaterial({name}));
    group.add(mesh);
    mesh.bind(skel);
    meshes.push(mesh);
    lod.add(mesh,{originalIndexCount:g.index.count,vertexCount:n,levels:[
      {minDistance:28,maxError:.002,index:new BufferAttribute(new Uint16Array([0,2,1]),1)},
    ]},actor,true);
  }
  const update=assembleDistantPeople(lod,meshes);
  const last=meshes.at(-1);
  const camera=new PerspectiveCamera(55,1,.1,400);
  const row={visible:true};
  const life={actors:new Map([[actor,row]])};
  const show=d=>{lod.distances.set(actor,d);return update(720,camera,life,'low');};
  assert.equal(lod.stats.combined,1);
  assert.equal(last.skeleton,skel);
  assert.equal(last.geometry.index.count,6);
  assert.ok(show(35));
  assert.deepEqual(meshes.map(m=>m.visible),[false,false,false,true]);
  assert.ok(!show(18));
  row.visible=false;
  show(35);
  assert.ok(meshes.every(m=>!m.visible));
  row.visible=true;
  show(35);
  show(2);
  assert.deepEqual(meshes.map(m=>m.visible),[true,true,true,false]);
  assert.equal(lod.stats.distant,0);
});

test('Стекло сохраняет исходную геометрию для выбора, зеркальная вставка не разворачивает нормаль',()=>{
  const root=new Group();
  const glass=new MeshStandardMaterial({name:'B01.Glass',transparent:true});
  const panes=[1,-1].map(scale=>{
    const m=new Mesh(new PlaneGeometry(),glass);
    m.scale.x=scale;
    root.add(m);
    return m;
  });
  const probe=new Mesh(new PlaneGeometry(),new MeshStandardMaterial({name:'Shop.Probe'}));
  root.add(probe);
  root.updateMatrixWorld(true);
  assert.deepEqual(batchWindowGlass(root),{draws:1,panes:2,triangles:4});
  assert.ok(panes.every(m=>m.layers.isEnabled(SECTION_SELECTION_LAYER)&&!m.layers.isEnabled(0)));
  assert.ok(probe.layers.isEnabled(0));
  const {attributes,index}=root.children.at(-1).geometry;
  for(let i=0;i<index.count;i+=3){
    const [a,b,c]=[0,1,2].map(d=>new Vector3().fromBufferAttribute(attributes.position,index.getX(i+d)));
    assert.ok(b.sub(a).cross(c.sub(a)).z>0);
  }
});

test('Дальняя секция меняет лишь цветовой индекс и отвергает чужой порядок граней',()=>{
  const root=new Group();
  const mesh=new Mesh(new PlaneGeometry(2,3,24,24));
  mesh.userData.layer='Architecture';
  const original=mesh.geometry.index;
  const bound=new Box3().setFromObject(mesh);
  const stream={mesh,bound,cells:[{start:0,end:original.count,box:bound,section:0}]};
  const batch={streams:[stream]};
  const [{key}]=[...streetParts(batch,root)];
  const entry={indices:new Uint32Array([0,25,1]),error:.04};
  const mismatch=new Map([[key,[{...entry,indices:new Uint32Array([0,25,99999])}]]]);
  assert.equal(installStreetDetail(batch,root,mismatch).stats.segments,0);
  assert.equal(mesh.geometry.index,original);
  const detail=installStreetDetail(batch,root,new Map([[key,[entry]]]));
  const camera=new PerspectiveCamera(55,1,.1,300);
  function range(z,height=720){
    camera.position.z=z;
    detail.update(camera,height,'low');
    return stream.range(new Frustum(),detail.eye,detail.threshold);
  }
  assert.equal(range(4),original.count);
  assert.deepEqual(mesh.geometry.index.array,original.array);
  assert.equal(range(52),3);
  assert.equal(range(52,3000),original.count);
  assert.deepEqual(mesh.geometry.index.array,original.array);
  assert.notEqual(mesh.geometry.index,original);
  assert.equal(original.version,0);
  mesh.geometry.index.array[0]++;
  assert.notEqual([...streetParts(batch,root)][0].key,key);
});
