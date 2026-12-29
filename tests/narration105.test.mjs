import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {shots,filmDuration} from '../src/cinema.js';
import {places} from '../src/places.js';
import lengths from '../src/guide-times105.json' with {type:'json'};

test('Один готовый рассказ на место. Продолжительность соответствует паузе и монтажу',()=>{
  const ids=shots.map(s=>s.id);
  assert.equal(new Set(ids).size,11);
  assert.deepEqual(ids,Object.keys(lengths));
  assert.deepEqual(new Set(ids),new Set(places.map(p=>p.id)));
  assert.deepEqual(readdirSync('public/sounds/guide').sort(),ids.map(id=>id+'.mp3').sort());
  assert.ok(filmDuration>368&&filmDuration<369);
  let bytes=0;
  for(const {id,arrival,end} of shots){
    const wav=readFileSync('../resources/sound/B01_v105/wav/'+id+'.wav');
    const web=readFileSync('public/sounds/guide/'+id+'.mp3');
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.toString('ascii',8,12),'WAVE');
    const fmt=wav.indexOf('fmt ')+8;
    assert.equal(wav.readUInt16LE(fmt),1);
    assert.equal(wav.readUInt16LE(fmt+2),1);
    assert.equal(wav.readUInt32LE(fmt+4),48000);
    const secs=wav.readUInt32LE(wav.indexOf('data')+4)/wav.readUInt32LE(fmt+8);
    assert.ok(Math.abs(secs-lengths[id])<.002,id+' '+secs);
    assert.ok(end-arrival-secs>1,id);
    assert.ok(web.indexOf('Xing')>0&&web.length>85000&&web.length<260000);
    bytes+=web.length;
  }
  assert.ok(bytes<2100000);
});

test('Текст рассказа, карточка и подписи не содержат служебных номеров, ссылок и технических пометок',()=>{
  for(const {text,place:p} of shots){
    for(const copy of [text,p.title,p.lead,p.text,p.note,...p.photos.map(row=>row[1])]){
      assert.equal(typeof copy,'string');
      assert.doesNotMatch(copy,/(?:https?:|www\.|[SE]\d{4}|\.jpg|\.webp|\.png|\.glb|источник:|файл:|WebGPU|Blender|профиль B01)/iu);
    }
  }
});
