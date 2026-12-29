import {BufferAttribute,DoubleSide,MeshStandardMaterial,SRGBColorSpace,TextureLoader} from 'three';
import assets from './stock-assets114.json' with {type:'json'};

export async function loadShowcases114(loader){
  const root='./shop114/';
  const maps=new Map(),images=new TextureLoader(loader.manager);
  const model=async()=>{
    const res=await fetch(root+assets.model);
    if(!res.ok)throw new Error('Нет модели витрин 114');
    const data=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return (await loader.parseAsync(data,'')).scene;
  };
  const [scene]=await Promise.all([model(),...Object.entries(assets.textures).map(async ([key,file])=>{
    const t=await images.loadAsync(root+file);
    t.name='114.'+key;
    t.flipY=false;
    t.colorSpace=SRGBColorSpace;
    maps.set(key,t);
  })]);
  return {scene,maps};
}

// In Blender local Y points inwards. In glTF that axis is -Z. Change
// just the rear panels or draw back the curtains. Shelves and goods stay put.
// The original GLB instantiates multiple windows from the same meshes.
function setBack(source,{move114,outer114,lift114},cache){
  const variant=[move114,outer114,lift114].join('/');
  if(!cache.has(variant))cache.set(variant,new Map());
  const pieces=cache.get(variant);
  let moved=0;
  source.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry;
    const p=g.attributes.position;
    if(!g.boundingBox)g.computeBoundingBox();
    if(g.boundingBox.min.z>=-.637)return;
    if(!pieces.has(g)){
      const copy=g.clone(),attr=copy.attributes.position;
      for(let i=0;i<p.count;i++){
        if(p.getZ(i)>=-.637)continue;
        attr.setZ(i,p.getZ(i)-move114);
        if(lift114){
          const x=p.getX(i);
          if(Math.abs(x)<outer114)attr.setX(i,Math.sign(x)*(outer114+(Math.abs(x)-outer114)*.203));
          attr.setY(i,p.getY(i)*lift114);
        }
      }
      // Leave the custom normals on the original goods alone. Only the
      // gathered folds undergo a non-uniform scale.
      if(lift114){
        const n=copy.attributes.normal;
        for(let i=0;i<p.count;i++)if(p.getZ(i)<-.637){
          const x=n.getX(i)/.203,y=n.getY(i)/lift114,z=n.getZ(i),k=Math.hypot(x,y,z)||1;
          n.setXYZ(i,x/k,y/k,z/k);
        }
      }
      copy.computeBoundingBox();
      copy.computeBoundingSphere();
      copy.userData.streetShape=true;
      pieces.set(g,copy);
    }
    // History describes the original display as one catalogued region.
    // Preserve that region for picking, including the pre-existing curtain
    // opening, just as the street's LOD keeps the full-size selection mesh.
    const originalRaycast=mesh.raycast;
    mesh.raycast=function(ray,hits){
      const shown=this.geometry;
      this.geometry=g;
      try{return originalRaycast.call(this,ray,hits);}
      finally{this.geometry=shown;}
    };
    mesh.geometry=pieces.get(g);
    moved++;
  });
  if(!moved)throw new Error('Не найдена задняя стенка '+source.name);
}

// Small, opaque case pieces share two finishes. Retain Blender's linear
// colour per vertex so that the street batches can join different woods,
// cloth and paper. Polished lenses and the opaline globes stay separate.
function inlay114(obj,base,polished,finishes){
  const id=polished?'Metal':'Furniture';
  if(!finishes.has(id)){
    const m=new MeshStandardMaterial(polished?
      {roughness:.32,metalness:.646,vertexColors:true,side:DoubleSide}:
      {roughness:.626,metalness:0,vertexColors:true});
    m.name='114.'+id;
    finishes.set(id,m);
  }
  const g=obj.geometry;
  const count=g.attributes.position.count;
  if(!g.hasAttribute('color')){
    const color=new Float32Array(count*3);
    for(let i=0;i<count;i++)base.color.toArray(color,i*3);
    g.setAttribute('color',new BufferAttribute(color,3));
    g.deleteAttribute('uv');
  }
  obj.material=finishes.get(id);
}
// The two closing panels of the Butom corner meet at the inner pier.
// Only shorten those two panels, preserving the original shop glass and trim.
function fitButom114(nodes){
  for(const [id,face,edge,stop] of [['GD_S3_L11',2.37,1.7745,.142],['GD_Return_L00_00',1.87,-1.7027,.417]]){
    let moved=0;
    nodes.get(id)?.traverse(m=>{
      if(!m.isMesh)return;
      const g=m.geometry,p=g.attributes.position;
      if(p.count!==24)return;
      if(!g.boundingBox)g.computeBoundingBox();
      const b=g.boundingBox;
      if(Math.abs(b.max.z+face)>.001||Math.abs(b.min.z+face+.11)>.001)return;
      const copy=g.clone(),pos=copy.attributes.position;
      for(let i=0;i<pos.count;i++)if(Math.abs(pos.getX(i)-edge)<.002){
        pos.setX(i,stop);moved++;
      }
      copy.computeBoundingBox();
      copy.computeBoundingSphere();
      m.geometry=copy;
    });
    if(moved!==12)throw Error('Проверить угол Бутома '+id+' / '+moved);
  }
}
// Restore the edited ironwork on the existing street. Coordinates in the
// payload are Blender-local at 10 µm resolution. glTF duplicates positions
// at UV/normal seams, so all copies of a matching point have to move.
function fitFixtures114(source,payload){
  const [changes,spans]=JSON.parse(payload);
  const lut=new Map();
  let missed=0,panels=0;
  for(const [dx,dy,dz,xyz] of changes){
    for(let j=0;j<xyz.length;j+=3){
      const x=xyz[j],y=xyz[j+2],z=-xyz[j+1];
      const k=Math.round(x/100);
      if(!lut.has(k))lut.set(k,[]);
      lut.get(k).push({x,y,z,dx:dx/1e5,dy:dz/1e5,dz:-dy/1e5,seen:false});
    }
  }
  source.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry,p=g.attributes.position;
    const sail=spans.length&&mesh.material?.userData.sail108;
    let copy;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const edit=(a,b,c)=>{
        if(!copy)copy=g.clone();
        copy.attributes.position.setXYZ(i,a,b,c);
      };
      if(sail){
        const span=spans.find(([l,r])=>x>=l-.006&&x<=r+.006);
        if(!span)throw Error('Кромка вне каркаса '+source.name);
        const [l,r,a,b]=span;
        edit(a+(x-l)*(b-a)/(r-l),y,z);
        continue;
      }
      const k=Math.round(x*1000);
      let chosen;
      for(let h=k-1;h<=k+1;h++){
        const bucket=lut.get(h);
        if(!bucket)continue;
        for(const v of bucket){
          if(Math.abs(x*1e5-v.x)>9||Math.abs(y*1e5-v.y)>9||Math.abs(z*1e5-v.z)>9)continue;
          chosen=v;v.seen=true;
        }
      }
      if(chosen)edit(x+chosen.dx,y+chosen.dy,z+chosen.dz);
    }
    if(copy){
      if(sail)panels+=spans.length;
      copy.userData.streetShape=true;
      copy.computeBoundingBox();copy.computeBoundingSphere();
      mesh.geometry=copy;
    }
  });
  for(const bucket of lut.values())for(const v of bucket)if(!v.seen)missed++;
  if(missed||panels!==spans.length)console.warn('114 hardware',source.name,missed,panels,spans.length);
  return {panels,missed};
}
// The original booth had opaque blank paper cards, a solid central
// prism and eight closed panes. Open only the street-side sales hatch.
// The same four tests in news114.py select complete Blender islands.
function newsstand114(source){
  const original=source.userData;
  original.label='Павильон у Бутома. Газетный киоск по предположению автора';
  const remove=(x,z,negY)=>{
    const a=Math.max(Math.abs(x),Math.abs(negY),(Math.abs(x)+Math.abs(negY))*Math.SQRT1_2);
    const core=Math.abs(Math.hypot(x,negY)-.842)<.0003&&(Math.abs(z-.818)<.0003||Math.abs(z-2.583)<.0003);
    const blank=.904<z&&z<2.317&&.824<a&&a<.872;
    const pane=Math.abs(x)<.40&&Math.min(Math.abs(negY-.9),Math.abs(negY-.885))<.0003&&.901<z&&z<2.333;
    const bar=Math.abs(x)<.43&&[1.019,.876,1.029,1.001].some(v=>Math.abs(negY-v)<.0003)&&1.396<z&&z<1.466;
    return core||blank||pane||bar;
  };
  let triangles=0;
  const retired=[];
  source.traverse(m=>{
    if(!m.isMesh)return;
    const g=m.geometry,p=g.attributes.position,idx=g.index.array;
    const old=Uint8Array.from({length:p.count},(_,i)=>Number(remove(p.getX(i),p.getY(i),p.getZ(i))));
    const keep=[];
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2];
      if(!old[a]&&!old[b]&&!old[c])keep.push(a,b,c);
    }
    if(!keep.length)retired.push(m);
    else if(keep.length!==idx.length){
      const copy=g.clone();
      copy.setIndex(keep);
      copy.userData.streetShape=true;
      copy.computeBoundingBox();copy.computeBoundingSphere();
      m.geometry=copy;
    }
    triangles+=keep.length/3;
  });
  for(const m of retired)m.removeFromParent();
  return triangles;
}
export function installShowcases114(root,{scene,maps}){
  const old=new Map(),cache=new Map(),finishes=new Map();
  const stats={cases:0,sidelights:0,rooms:0,entries:0,litRooms:0,litEntries:0,topics:{},moved:0,triangles:0,atlases:maps.size,bytes:assets.bytes};
  const signs=new Set();
  root.traverse(n=>{
    if(n.userData.stableId)old.set(n.userData.stableId,n);
    if(n.material?.name==='B01.Plate_window94' && n.material.map && n.material.emissive){
      n.material.emissiveMap=n.material.map;
      signs.add(n.material);
    }
  });
  if(old.has('GD_S3_L11')||old.has('GD_Return_L00_00'))fitButom114(old);
  stats.glassScript=signs.size;
  stats.church=0;stats.upstairs=0;
  stats.foyer=0;stats.foyerEntrances=0;stats.singleWall=0;
  stats.mounts=0;stats.canopies=0;stats.missing=0;
  scene.traverse(obj=>{
    const spec=obj.userData;
    if(spec.draft114){
      if(spec.foyer114){if(spec.entry114)stats.foyerEntrances++;else stats.foyer++;}
      if(spec.singleWall114)stats.singleWall++;
      if(spec.news114){
        stats.printTypes=spec.imprints114;
        stats.stacks=spec.stacks114;
        stats.rolls=spec.rolls114;
        stats.newspapers=spec.news114;
        stats.kioskShell=newsstand114(old.get(spec.stableId));
      }else if(spec.mounts114){
        const source=old.get(spec.stableId);
        if(!source)throw Error('Не найден фасад '+spec.stableId);
        const result=fitFixtures114(source,spec.fix114);
        stats.mounts+=spec.mounts114;
        stats.canopies+=result.panels;
        stats.missing+=result.missed;
        delete spec.fix114;
      }else if(spec.goods114){
        const source=old.get(spec.stableId);
        if(!source)throw new Error('Нет исходной витрины '+spec.stableId);
        if(spec.move114){setBack(source,spec,cache);stats.moved++;}
        if(spec.flank114)stats.sidelights++;else stats.cases++;
        stats.topics[spec.goods114]=(stats.topics[spec.goods114]??0)+1;
      }else if(spec.entry114){
        stats.entries++;
        if(spec.lit114)stats.litEntries++;
      }else{
        if(spec.church114){stats.church+=spec.church114;}
        else stats.rooms++;
        if(spec.upstairs114)stats.upstairs++;
        if(spec.lit114&&!spec.church114)stats.litRooms++;
      }
    }
    if(!obj.isMesh)return;
    const original=obj.material;
    const key=original.userData.slot114;
    if(!key)throw new Error('Материал вне каталога '+original.name);
    const map=maps.get(key);
    obj.castShadow=!map;
    obj.receiveShadow=true;
    stats.triangles+=obj.geometry.index.count/3;
    if(!map && !['Glass','Opal','Wax','Ochre','Pale','Gilt','Candle','Lapis','Velvet','Stucco','Copper','Crystal'].includes(key)){
      inlay114(obj,original,key==='Brass'||key==='Gold',finishes);
      return;
    }
    const illuminated=key.startsWith('Room')&&(spec.lit114||obj.parent.userData.lit114);
    const id=illuminated?key+'Lit':key;
    if(!finishes.has(id)){
      const m=map?new MeshStandardMaterial({
        map,emissiveMap:map,emissive:0xffffff,roughness:.96,
        alphaTest:key.startsWith('Goods')?.44:0,
      }):original;
      if(['RoomK','RoomD','Pale','Lapis','Gilt','Velvet'].includes(key))m.side=DoubleSide;
      // Inside the church very little direct skylight reaches the plaster.
      // Set once here, never accumulate this factor with time-of-day changes.
      const shade={Gilt:.623,Pale:.422,Ochre:.469,Wax:.714,Lapis:.638,Stucco:.597,Velvet:.662,Copper:.826}[key];
      if(shade)m.color.multiplyScalar(shade);
      m.name='114.'+id;
      finishes.set(id,m);
    }
    obj.material=finishes.get(id);
  });
  root.add(scene);
  root.updateMatrixWorld(true);
  function set(period){
    // Retain the exact painted lettering. Add a little bounced shop light
    // on its white enamel so the inscription survives the night exposure.
    const bounce={morning:.019,day:0,evening:.083,night:.294}[period];
    for(const m of signs)m.emissive.setRGB(bounce,bounce*.794,bounce*.526);
    const [r,g,b]={
      day:[.34,.32,.29],morning:[.33,.262,.19],
      evening:[.46,.275,.127],night:[.115,.062,.021],
    }[period];
    for(const [key,m] of finishes){
      if(key==='Opal'){
        const k={morning:.13,day:.07,evening:1.03,night:1.28}[period];
        m.emissive.setRGB(k,k*.62,k*.27);
      }
      if(key==='Crystal'){
        const k={morning:.474,day:.61,evening:1.68,night:1.39}[period];
        m.emissive.setRGB(k,k*.702,k*.419);
      }
      if(['Velvet','Stucco','Copper'].includes(key)){
        const k={morning:.82,day:.89,evening:1.22,night:.58}[period];
        m.emissive.setRGB(...{Velvet:[.038,.003,.004],Stucco:[.069,.047,.026],Copper:[.105,.049,.017]}[key]).multiplyScalar(k);
      }
      if(key==='Candle'){
        const q={morning:3.6,day:4.9,evening:3.,night:1.95}[period];
        m.emissive.setRGB(q,q*.538,q*.173);
      }
      if(['Gilt','Wax','Ochre','Pale','Lapis'].includes(key)){
        const scale={morning:.91,day:1,evening:.71,night:.38}[period];
        const glow={Gilt:[.126,.057,.013],Wax:[.332,.205,.085],Pale:[.042,.027,.016],Ochre:[.041,.024,.013],Lapis:[.007,.01,.021]}[key];
        m.emissive.setRGB(...glow).multiplyScalar(scale);
      }
      if(!m.map)continue;
      if(key.startsWith('Room')){
        // A small number of rooms remain in use after dark. Match the
        // other rooms to the ambient sky instead of lighting every floor.
        const lit=key.endsWith('Lit');
        m.color.setRGB(.35,.34,.33);
        const light={
          morning:[.14,.11,.09],day:[.165,.145,.131],
          evening:lit?[.52,.32,.151]:[.094,.064,.042],
          night:lit?[.51,.271,.092]:[.012,.014,.023]
        }[period];
        if(key.startsWith('RoomH')){
          m.color.setRGB(.41,.381,.352);
          m.emissive.setRGB(...{
            day:[.353,.304,.26],morning:[.32,.256,.179],
            evening:[.61,.385,.192],night:[.50,.291,.126]
          }[period]);
        }else if(key.startsWith('RoomG')){
          m.color.setRGB(.47,.432,.409);
          m.emissive.setRGB(...{
            day:[.345,.307,.249],morning:[.302,.241,.176],
            evening:[.585,.351,.179],night:[.452,.253,.099]
          }[period]);
        }else if(key.startsWith('RoomL')){
          m.color.setRGB(.272,.255,.231);
          m.emissive.setRGB(...{
            day:[.214,.19,.166],morning:[.184,.145,.112],
            evening:[.453,.277,.156],night:[.251,.154,.076]
          }[period]);
        }else if(/^Room[JK]/.test(key)){
          m.color.setRGB(.218,.206,.201);
          m.emissive.setRGB(...{
            day:[.185,.161,.132],morning:[.172,.134,.105],
            evening:[.30,.194,.122],night:[.139,.073,.033]
          }[period]);
        }else if(key.startsWith('RoomD')){
          // Blue vaults stay in shadow while the sanctuary has lamplight.
          m.color.setRGB(.31,.31,.32);
          m.emissive.setRGB(...{
            morning:[.244,.216,.184],day:[.265,.23,.184],
            evening:lit?[.8,.54,.279]:[.229,.171,.133],
            night:lit?[.54,.273,.087]:[.041,.04,.063]
          }[period]);
        }else if(/^Room[EF]/.test(key)){
          // Upper floors get light from the sky above the shop awnings.
          m.color.setRGB(.295,.286,.271);
          m.emissive.setRGB(...{
            morning:[.30,.248,.185],day:[.33,.31,.282],
            evening:lit?[.51,.307,.155]:[.113,.086,.057],
            night:lit?[.46,.236,.072]:[.012,.016,.022]
          }[period]);
        }else m.emissive.setRGB(...light);
      }else if(key.startsWith('Press')){
        m.color.setRGB(.741,.721,.69);
        const n={day:.212,morning:.233,evening:.29,night:.12}[period];
        m.emissive.setRGB(n,n*.876,n*.71);
      }else{
        const scale=key.startsWith('Goods')?1.22:1;
        m.color.setRGB(.54,.515,.50);
        m.emissive.setRGB(r*scale,g*scale,b*scale);
      }
    }
  }
  set('day');
  return {stats,set};
}
