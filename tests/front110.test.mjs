import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {MeshoptDecoder} from 'meshoptimizer';

const raw=gunzipSync(readFileSync(new URL('../public/front109/architecture.bin',import.meta.url)));
const size=raw.readUInt32LE(12);
const {nodes,meshes,materials,accessors,bufferViews}=JSON.parse(raw.toString('utf8',20,20+size));
const byId=new Map(nodes.map(n=>[n.extras.stableId,n]));
const data=raw.subarray(28+size);
await MeshoptDecoder.ready;
const positions=new Map();
// glTF local coordinates here are (across shop, height, outward).
function points(name,mat){
  const node=byId.get(name);
  const p=meshes[node.mesh].primitives.find(q=>materials[q.material].extras.key109===mat);
  assert.ok(p,name+' has '+mat);
  const slot=p.attributes.POSITION;
  if(!positions.has(slot)){
    const a=accessors[slot];
    const view=bufferViews[a.bufferView],b=view.extensions?.EXT_meshopt_compression;
    assert.ok(a.componentType===5126&&a.type==='VEC3');
    const arr=new Float32Array(3*a.count);
    if(b){
      assert.ok(b.byteStride===12&&b.count===a.count);
      MeshoptDecoder.decodeGltfBuffer(new Uint8Array(arr.buffer),b.count,12,data.subarray(b.byteOffset,b.byteOffset+b.byteLength),b.mode,b.filter);
    }else{
      // Tiny four-vertex panels are smaller before compression.
      const offset=(view.byteOffset||0)+(a.byteOffset||0);
      assert.ok(view.buffer===0&&view.byteLength===arr.byteLength);
      new Uint8Array(arr.buffer).set(data.subarray(offset,offset+arr.byteLength));
    }
    positions.set(slot,Array.from({length:a.count},(_,i)=>[arr[3*i],arr[3*i+1],arr[3*i+2]]));
  }
  return positions.get(slot);
}
const near=(a,b,t=.00007)=>Math.abs(a-b)<t;
const band=site=>nodes.filter(n=>n.extras.site109===site);
const unique=a=>[...new Set(a.map(x=>+x.toFixed(4)))];
test('110 opens the apothecary corner and puts the dispensary behind it',()=>{
  assert.equal(nodes.length,399);assert.equal(meshes.length,199);
  assert.equal(byId.size,nodes.length);
  const walls=points('Apteka_shell','Civic').filter(([,h,d])=>near(h,-.08)&&near(d,-2.5));
  assert.ok(walls.length>0&&near(Math.min(...walls.map(v=>v[0])),4.187));
  const room=byId.get('Apteka_Room');
  assert.equal(room.extras.grade,'D');
  for(const material of ['BottleJade','Cobalt','Walnut','BrassWorn','Porcelain','Label']){
    assert.ok(points('Apteka_Room',material).length>20);
  }
});

test('110 separates the shop heads, retaining only complete jambs at the piers',()=>{
  const shops=band('Ряды · Витрины');
  assert.equal(shops.length,65);
  assert.equal(shops.reduce((sum,n)=>sum+n.extras.abut110.length,0),52);
  assert.equal(shops.reduce((sum,n)=>sum+n.extras.removed110,0),259);
  for(const {extras:{stableId:name}} of shops){
    const head=points(name,'Buff').filter(([,,d])=>near(d,.021));
    assert.ok(head.length>=4,name);
    assert.ok(near(Math.min(...head.map(p=>p[1])),3.670)&&near(Math.max(...head.map(p=>p[1])),4.350),name);
    assert.equal(points(name,'Buff').filter(([,h,d])=>near(d,0)&&h>3.674).length,0,name);
  }
});

test('110 keeps the painted faces ahead of the ironwork and tilts the upper signs outward',()=>{
  const boards=band('Ряды · Доски');
  assert.equal(boards.length,29);assert.equal(band('Ряды · Крепления').length,boards.length);
  for(const n of boards){
    const name=n.extras.stableId,back=byId.get('Iron110_'+name);
    assert.ok(back,name);
    for(const k of ['translation','rotation']){
      assert.ok(n[k].every((q,i)=>near(q,back[k][i],.0002)),name);
    }
    const key=n.extras.stock109.split('|').find(k=>k.startsWith('Plate_'));
    const face=points(name,key);
    const rising=face.slice().sort((a,b)=>a[1]-b[1]);
    const low=rising[0],high=rising.at(-1);
    const slope=(high[2]-low[2])/(high[1]-low[1]);
    if(n.extras.lean110){
      const kodak=name==='GD_Kodak',corner=name.startsWith('GD_Butom_');
      const expected=kodak?9.5:corner?6.2:4.85;
      assert.ok(near(Math.atan(slope)*180/Math.PI,expected,.008),name);
      assert.ok(high[1]<(kodak?9.90:corner?9.01:9.7),name);
    }
    for(const [x,h,d] of points('Iron110_'+name,'Iron')){
      if(h<low[1]||h>high[1])continue;
      assert.ok(d<low[2]+(h-low[1])*slope-.01,[name,x,h,d].join(' '));
    }
  }
  assert.ok(points('GD_Kodak','Plate_PiersOil').every(([,h,d])=>near(d,.442)&&h<7.86));
});

test('110 seats all four metal brackets on the sides of their own doorways',()=>{
  for(const i of ['00','06']){
    const name='GD_Return_A'+i,door='GD_Return_L'+i+'_01';
    const a=byId.get(name),b=byId.get(door);
    assert.ok(a.translation.every((x,j)=>near(x,b.translation[j])));
    const clear=Math.max(...points(door,'Glass').map(p=>Math.abs(p[0])));
    const bolts=points(name,'BrassWorn');
    assert.deepEqual(new Set(bolts.map(v=>Math.sign(v[0]))),new Set([-1,1]));
    assert.ok(bolts.every(([x])=>Math.abs(x)>clear+.07&&Math.abs(x)<clear+.14));
  }
});

test('110 drain outlets and lips align with the cast iron retaining straps on six walls',()=>{
  const walls=['GD_K05_Blind','GD_K06_End',...Array.from({length:4},(_,i)=>'GD_S'+i+'_Envelope')];
  let pipes=0;
  for(const [i,wall] of walls.entries()){
    const sheet=points(wall,'Flashing'),iron=points(wall,'Iron');
    const depth=i===0?.354:i===1?.359:.357;
    const axes=unique(sheet.filter(([,y,z])=>near(z,depth+.069)&&y>.5&&y<.6).map(v=>v[0]));
    assert.equal(axes.length,[1,4,3,3,3,3][i],wall);
    pipes+=axes.length;
    for(const x of axes){
      assert.ok(sheet.some(([u,y,z])=>near(u,x,.0002)&&y<.4&&z>depth+.41),wall);
      assert.ok(sheet.some(([u,y,z])=>near(u,x,.0002)&&y>8.8&&z>.787),wall);
      for(const h of [1.3,3.6,6.1,8.223])assert.ok(iron.some(([u,y,z])=>near(x,u,.0002)&&near(y,h)&&near(z,depth+.084)),wall);
    }
  }
  assert.equal(pipes,17);
});
