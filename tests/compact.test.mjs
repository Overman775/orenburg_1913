import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readScene } from './scene.mjs';

function split(bytes){
  const length=bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.subarray(20,20+length));
  const bin=bytes.subarray(28+length);
  assert.equal(bin.length,doc.buffers[0].byteLength);
  const view=i=>{
    const v=doc.bufferViews[i];
    const ext=v.extensions?.EXT_meshopt_compression??v;
    const start=ext.byteOffset??0;
    assert.ok(start%4===0 && start+ext.byteLength<=bin.length);
    return bin.subarray(start,start+ext.byteLength);
  };
  return {doc,view,bytes:bytes.length};
}

for(const key of ['model','cast'])test('Компактная сборка сохраняет позиции, индексы, веса, иерархию и привязки · '+key,()=>{
  const a=split(readScene(key)), b=split(readScene(key,true));
  assert.ok(b.bytes<a.bytes*.76);
  for(const id of ['nodes','meshes','skins','accessors','materials','textures'])assert.deepEqual(a.doc[id],b.doc[id],id);
  const changed=new Set();
  for(const {primitives} of a.doc.meshes)for(const {attributes} of primitives)
    for(const field of ['TEXCOORD_0','NORMAL','TANGENT'])if(field in attributes)changed.add(a.doc.accessors[attributes[field]].bufferView);
  for(const image of b.doc.images){
    changed.add(image.bufferView);
    const file=b.view(image.bufferView);
    assert.ok(file.length>20);
    assert.equal(file[0],image.mimeType==='image/png'?137:255);
  }
  for(const i of b.doc.bufferViews.keys())if(!changed.has(i))assert.ok(b.view(i).equals(a.view(i)),String(i));
});

test('У семи покрытий есть цепочка mip-уровней и независимый WebP',()=>{
  for(const name of ['walnut','paint','oak','lime','sand','grey','dressed']){
    const read=ext=>readFileSync(new URL('../public/compact/finish/'+name+'.'+ext,import.meta.url));
    const tex=read('ktx2');
    assert.equal(tex.subarray(1,7).toString(),'KTX 20');
    assert.equal(tex.readUInt32LE(20),768);
    assert.equal(tex.readUInt32LE(40),10);
    assert.equal(read('webp').subarray(8,12).toString(),'WEBP');
  }
});
