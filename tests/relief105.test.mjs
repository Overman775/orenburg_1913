import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import recipes from '../src/surfaces104.json' with {type:'json'};
import profiles from '../src/relief105.json' with {type:'json'};
const stats=JSON.parse(readFileSync('../resources/relief105/survey.json'));
test('Исходная фактура и физические поля совпадают по размерам',()=>{
  assert.deepEqual(new Set(Object.values(recipes).map(v=>v[0])),new Set(Object.keys(profiles)));
  for(const [name,p] of Object.entries(profiles)){
    const src=readFileSync('../resources/wood104/'+name+'.png');
    for(const field of ['height','normal','roughness']){
      const channel=readFileSync('../resources/relief105/'+name+'-'+field+'.png');
      assert.ok(src.subarray(16,24).equals(channel.subarray(16,24)));
      assert.equal(channel[24],field==='height'?16:8);
      assert.equal(channel[25],field==='normal'?2:0);
    }
    assert.ok(stats[name].mm*10<1000*p.heightRange);
    assert.equal(p.rough,recipes[p.key][2]);
    assert.equal(p.width,recipes[p.key][3]);
    assert.equal(p.height,recipes[p.key][4]);
  }
});
test('Сжатие физических полей для двух размеров',()=>{
  for(const suffix of ['','-half']){
    let bytes=0;
    for(const name of Object.keys(profiles)){
      const key=name+suffix;
      const s=stats[key];
      const len=statSync('public/finish/'+key+'105.webp').size;
      assert.equal(len,s.bytes);
      bytes+=len;
      assert.ok(s.angleRMSDegrees<(suffix?1.35:1));
      assert.ok(s.rmse[2]<(suffix?.03:.024));
      // A neutral material must stay within half an encoded step.
      const {kx,ky}=profiles[name];
      assert.ok([kx,ky,.93].every((scale,i)=>Math.abs(s.bias[i])*scale*255<.5));
      assert.equal(s.size[0],suffix?627:1254);
    }
    assert.ok(bytes<(suffix?780000:2500000));
  }
});
