import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSounds} from '../src/street-sound.js';
import lengths from '../src/guide-times105.json' with {type:'json'};

test('Загрузка звука ждёт последнего декодирования и считает каждый файл один раз',async t=>{
  const clips=new Map(), ticks=[], seen=new Set();
  const last=Promise.withResolvers(), release=Promise.withResolvers();
  const final='guide/hotel.mp3';
  t.mock.method(globalThis,'fetch',async url=>{
    assert.ok(!seen.has(url));
    seen.add(url);
    return {ok:true,arrayBuffer:async()=>url};
  });
  globalThis.OfflineAudioContext=class {
    async decodeAudioData(url){
      if(url.endsWith(final)){
        last.resolve();
        await release.promise;
      }
      return {url};
    }
  };
  t.after(()=>{delete globalThis.OfflineAudioContext;});
  const loading=prepareSounds(clips,true,(n,total)=>ticks.push([n,total]));
  await last.promise;
  const count=6+Object.keys(lengths).length;
  assert.ok(ticks.at(-1)[0]<count);
  assert.equal(clips.has(final),false);
  release.resolve();
  await loading;
  assert.deepEqual(ticks,Array.from({length:count+1},(_,i)=>[i,count]));
  assert.equal(clips.size,count);
  assert.ok(clips.has('murmur115.mp3'));
  for(const [name,clip] of clips){
    const source=name==='carriage.mp3'?'carriage.mp3?v=115':name;
    assert.equal(clip.url,'./sounds/'+source);
  }
});

test('Без офлайн-декодера остаются байты. Сбой одного рассказа не блокирует вход',async t=>{
  const clips=new Map(), ticks=[];
  t.mock.method(globalThis,'fetch',async url=>({
    ok:!url.endsWith('guide/garden.mp3'),arrayBuffer:async()=>new ArrayBuffer(16),
  }));
  await prepareSounds(clips,false,(n,total)=>ticks.push(n/total));
  assert.equal(ticks.at(-1),1);
  assert.ok(!clips.has('city111.mp3') && !clips.has('guide/garden.mp3'));
  assert.equal(clips.size,5+Object.keys(lengths).length-1);
  assert.ok([...clips.values()].every(bytes=>bytes.byteLength===16));
});
