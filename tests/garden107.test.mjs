import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {PerspectiveCamera,Texture,Group,Vector3,Matrix4} from 'three';
import {validateBytes} from 'gltf-validator';
import {fromLocal,localCoordinates} from '../src/coordinates.js';
import {gardenRev} from '../src/garden-rev.js';
import {clearOldPlanting,plantGarden,unpackGarden,gardenMatrix} from '../src/garden107.js';

const src='../resources/garden107/';
const hash=b=>createHash('sha256').update(b).digest('hex');
const raw=readFileSync('public/garden/avenues.bin');
const array=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length);
const {meta,forms}=await unpackGarden(array);
const textures=Object.fromEntries(Object.keys(meta.textures).map(key=>[key,new Texture({width:key==='groves'?1536:1024})]));

test('107 · plan, shapes, texture versions and byte count agree with saved planting',async()=>{
  const plan=JSON.parse(readFileSync(src+'garden-layout.json'));
  assert.equal(gardenRev,hash(raw).slice(0,16));
  assert.deepEqual(meta.entry,plan.entry);
  assert.deepEqual(meta.remove,plan.remove);
  assert.equal(meta.entry.length,171);
  assert.equal(new Set(meta.entry.map(e=>e.id)).size,171);
  assert.equal(Object.keys(meta.textures).length,8);
  for(const [key,rev] of Object.entries(meta.textures)){
    const map=readFileSync('public/garden/'+key+'.webp');
    assert.equal(hash(map).slice(0,12),rev);
    assert.equal(hash(map),hash(readFileSync(src+key+'.webp')));
  }
  await assert.rejects(unpackGarden(array.slice(0,-1)),/Неполные/);
  await assert.rejects(unpackGarden(new ArrayBuffer(8)),/версия/);
});

test('107 · the old green layer is replaced atomically, fences and nearby trees survive',()=>{
  const root=new Group();
  const fence=['Garden_fence0','Garden_fence1','Theatre_tree','GD_Aisle_Tree_0'];
  for(const id of [...fence,...meta.remove]){
    const o=new Group();
    o.name=id;o.userData={stableId:id,passportId:'B02-H01'};root.add(o);
  }
  assert.equal(meta.remove.length,43);
  assert.ok(meta.remove.every(id=>/^Garden_(tree_\d+|bush_\d+|earth)$/.test(id)));
  assert.throws(()=>clearOldPlanting(root,{remove:[...meta.remove,'missing']}),/Не найдена/);
  assert.equal(root.children.length,47);
  clearOldPlanting(root,meta);
  assert.deepEqual(root.children.map(o=>o.name),fence);
});

test('107 · master glTFs validate and the WebGPU full detail coordinates and connectivity match',async()=>{
  let compared=0;
  for(const file of ['garden107.glb','distance107.glb']){
    const b=readFileSync(src+file);
    const r=await validateBytes(b,{maxIssues:40});
    assert.equal(r.issues.numErrors,0);assert.equal(r.issues.numWarnings,0);
    const len=b.readUInt32LE(12),doc=JSON.parse(b.subarray(20,20+len));
    function attribute(index){
      const a=doc.accessors[index],v=doc.bufferViews[a.bufferView];
      const Type=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType];
      return new Type(b.buffer,b.byteOffset+28+len+(v.byteOffset??0)+(a.byteOffset??0),v.byteLength/Type.BYTES_PER_ELEMENT);
    }
    for(const n of doc.nodes){
      const key=n.name==='Garden_Distant107'?'groves':n.name.replace('Nursery107_','');
      for(const p of doc.meshes[n.mesh].primitives){
        const part=doc.materials[p.material].name.replace('GA107_','');
        const chain=forms.get(key).find(f=>f.type===part).lod;
        assert.equal(chain.length,['meadow','groves'].includes(key)?1:3);
        for(const [level,g] of chain.entries()){
          assert.equal(g.index.count%3,0);
          assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
          if(level){
            assert.equal(g.attributes.position,chain[0].attributes.position);
            assert.ok(g.index.count<=chain[level-1].index.count);
          }
        }
        const orig=attribute(p.attributes.POSITION),web=chain[0].attributes.position.array;
        const idx=attribute(p.indices),packed=chain[0].index.array;
        assert.equal(orig.length,web.length);assert.equal(idx.length,packed.length);
        let max=0;
        for(let i=0;i<web.length;i+=3)max=Math.max(max,Math.hypot(orig[i]-web[i],orig[i+1]-web[i+1],orig[i+2]-web[i+2]));
        // Each packed coordinate is rounded once to its nearest 16-bit grid
        // point. The whole ground plane spans much more than a single crown.
        const extent=meta.parts.find(x=>x.key===key&&x.type===part).ext.slice(0,3);
        const limit=Math.hypot(...extent)/(2*65535)+.00001;
        assert.ok(max<=limit&&max<.002,key+' error '+max+' vs '+limit);
        // Meshopt can rotate triangles cyclically, retaining their winding and face order.
        for(let i=0;i<idx.length;i+=3){
          const d=idx[i]===packed[i]?0:idx[i]===packed[i+1]?1:2;
          for(let j=0;j<3;j++)assert.equal(idx[i+j],packed[i+(j+d)%3]);
        }
        compared+=web.length/3;
      }
    }
  }
  assert.equal(compared,161542);
});

const camera=new PerspectiveCamera(47,16/9,.08,1800);
function look(garden,away=false){
  camera.position.copy(fromLocal(-2.31,-7.15,1.576));
  camera.lookAt(away?fromLocal(25,33,1.58):fromLocal(-13.3,-14,2.8));
  camera.updateMatrixWorld();garden.update(camera);
}
test('107 · culling and LOD keep planting IDs on their original transforms',()=>{
  for(const low of [false,true]){
    const plot=plantGarden({forms,meta,textures},low);
    assert.deepEqual([plot.stats.trees,plot.stats.shrubs,plot.stats.templates],[53,117,7]);
    assert.equal(plot.stats.movingShadows,low?0:33);
    const byName=new Map(meta.entry.map(e=>[e.id,gardenMatrix(e)]));
    for(const reverse of [false,true,false]){
      look(plot,reverse);
      const ids=new Set();
      for(const m of plot.root.children){
        if(!m.userData.instanceRecords)continue;
        assert.equal(m.count,m.userData.instanceRecords.length);
        assert.equal(m.visible,m.count>0);
        const unique=new Set();
        m.userData.instanceRecords.forEach((entry,i)=>{
          assert.ok(!unique.has(entry.stableId));
          unique.add(entry.stableId);
          ids.add(entry.stableId);
          const compare=byName.get(entry.stableId).elements;
          const actual=new Matrix4();m.getMatrixAt(i,actual);
          assert.ok(actual.elements.every((x,j)=>Math.abs(x-compare[j])<1e-5));
        });
      }
      assert.equal(ids.size,170-plot.stats.culled);
      assert.equal(ids.size,plot.stats.levels.reduce((n,k)=>n+k,0));
      if(reverse)assert.equal(ids.size,0);else assert.ok(ids.size>95);
      assert.equal(plot.stats.distantDraws,Number(!reverse));
    }
  }
});

test('107 · one static alpha-tested background, no shadow pass, no street intersections',()=>{
  const full=plantGarden({meta,forms,textures}),near=plantGarden({meta,forms,textures},false,false);
  look(full);look(near);
  const far=full.root.getObjectByName('Garden_Distant107');
  assert.ok(far&&far.isMesh&&!far.isInstancedMesh&&!far.matrixAutoUpdate);
  assert.ok(!far.castShadow&&!far.receiveShadow&&!far.material.transparent&&!far.material.userData.gardenLeaf);
  assert.equal(far.material.alphaTest,.345);
  assert.equal(far.userData.grade,'D');
  const records=JSON.parse(readFileSync(src+'groves.json'));
  assert.equal(records.length,75);
  assert.deepEqual(far.userData.faceRanges.map(r=>[r.record.stableId,r.end]),records.map(r=>[r.id,r.firstFace+r.count]));
  assert.equal(full.stats.draws-near.stats.draws,1);
  assert.equal(full.stats.triangles-near.stats.triangles,450);
  assert.equal(full.stats.shadowDraws,near.stats.shadowDraws);
  const v=new Vector3(),pos=far.geometry.attributes.position;
  assert.equal(pos.count,600);
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i);
    const {s,t}=localCoordinates(v.x,-v.z);
    assert.ok(s< -10.38&&t< -11.54&&s> -102&&t> -106);
    assert.ok(!(s> -25.4&&t< -70.25)&&!(s< -98.5&&t> -26.35));
  }
});
