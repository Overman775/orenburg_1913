import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, Frustum, Group, InstancedMesh, Sphere,
  Matrix4, Mesh, MeshStandardMaterial, Quaternion, SRGBColorSpace, RepeatWrapping,
  TextureLoader, Vector3,
} from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {gardenRev} from './garden-rev.js';
import {fromBlender} from './coordinates.js';

const base='./garden/';
export function gardenMatrix({angles,pos,scale}){
  // Blender's XYZ setting applies X first about fixed axes. The matching
  // Three.js intrinsic order multiplies qz · qy · qx.
  const q=new Quaternion().setFromEuler(new Euler(...angles,'ZYX'));
  return new Matrix4().compose(fromBlender(pos),new Quaternion(q.x,q.z,-q.y,q.w),
    new Vector3(scale[0],scale[2],scale[1]));
}

export async function unpackGarden(bytes){
  await MeshoptDecoder.ready;
  const src=new Uint8Array(bytes),view=new DataView(bytes);
  if(view.getUint32(0)!==0x47313037)throw new Error('Неизвестная версия сада');
  const end=8+view.getUint32(4,true);
  const meta=JSON.parse(new TextDecoder().decode(src.subarray(8,end)));
  if(meta.version!==107||meta.bytes!==bytes.byteLength-end)throw new Error('Неполные данные Александровского сада');
  const slice=([offset,length])=>src.subarray(end+offset,end+offset+length);
  const forms=new Map();
  for(const {key,type,count,lo,ext,vertices,levels} of meta.parts){
    const v=new Uint8Array(16*count),data=new DataView(v.buffer);
    MeshoptDecoder.decodeVertexBuffer(v,count,16,slice(vertices));
    const p=new Float32Array(count*3),n=new Float32Array(count*3),uv=new Float32Array(count*2),rgb=new Float32Array(count*3);
    for(let i=0;i<count;i++){
      for(let a=0;a<3;a++){
        p[3*i+a]=lo[a]+ext[a]*data.getUint16(i*16+2*a,true)/65535;
        n[3*i+a]=data.getInt8(i*16+10+a)/127;
        rgb[3*i+a]=v[i*16+13+a]/255;
      }
      for(let a=0;a<2;a++)uv[2*i+a]=lo[a+3]+ext[a+3]*data.getUint16(i*16+6+a*2,true)/65535;
    }
    const attrs={position:new BufferAttribute(p,3),normal:new BufferAttribute(n,3),
      uv:new BufferAttribute(uv,2),color:new BufferAttribute(rgb,3)};
    const lod=levels.map(({count,data})=>{
      const idx=new Uint16Array(count);
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer),count,2,slice(data));
      const g=new BufferGeometry();
      for(const [name,b] of Object.entries(attrs))g.setAttribute(name,b);
      g.setIndex(new BufferAttribute(idx,1));
      g.computeBoundingBox();g.computeBoundingSphere();
      return g;
    });
    if(!forms.has(key))forms.set(key,[]);
    forms.get(key).push({type,lod});
  }
  return {meta,forms};
}
export async function loadGarden(manager,low=false){
  const loader=new TextureLoader(manager);
  const res=await fetch(base+'avenues.bin?v='+gardenRev);
  if(!res.ok)throw new Error('Не удалось открыть Александровский сад');
  const data=await unpackGarden(await res.arrayBuffer());
  const textures={};
  await Promise.all(Object.entries(data.meta.textures).map(async([name,version])=>{
    if(low&&name==='turf-n')return;
    const t=await loader.loadAsync(base+name+'.webp?v='+version);
    t.anisotropy=low?1:name==='sprays'?2:4;
    // All maps use the glTF convention, v=0 at the top.
    t.flipY=false;
    if(!name.endsWith('-n'))t.colorSpace=SRGBColorSpace;
    if(name!=='sprays'&&name!=='groves')t.wrapS=t.wrapT=RepeatWrapping;
    t.name='Garden107 '+name;
    textures[name]=t;
  }));
  return {...data,textures};
}
export function clearOldPlanting(root,meta){
  const obsolete=meta.remove.map(id=>{
    const o=root.getObjectByName(id);
    if(!id.startsWith('Garden_')||o?.userData.stableId!==id||o.userData.passportId!=='B02-H01')
      throw new Error('Не найдена старая посадка '+id);
    return o;
  });
  for(const o of obsolete)o.removeFromParent();
}
export function plantGarden({meta,forms,textures},low=false,showGroves=true){
  const root=new Group();
  root.name='AlexanderGarden107';
  root.userData={passportId:'B02-H01',grade:'C',refs:'V306 V319',label:'Александровский сад',layer:'Trees'};
  const mats={};
  for(const [name,file] of [['wood','bark'],['youngBark','fork'],['turf','turf']]){
    if(!textures[file])continue;
    const m=new MeshStandardMaterial({map:textures[file],normalMap:textures[file+'-n']??null,roughness:.91,vertexColors:true});
    m.name='B01.Garden107.'+name;
    m.normalScale.set(.71,.71);
    m.userData.gardenBough=name!=='turf';
    mats[name]=m;
  }
  const grass=mats.grass=new MeshStandardMaterial({vertexColors:true,roughness:.94,side:DoubleSide});
  grass.name='B01.Garden107.grass';
  const leaves=mats.leaves=new MeshStandardMaterial({map:textures.sprays,vertexColors:true,alphaTest:.365,
    side:DoubleSide,roughness:.81});
  leaves.name='B01.Garden107.leaves';
  leaves.color.setRGB(1.22,1.21,.82);
  leaves.userData.gardenLeaf=true;
  const sets=[],bed=[],stats={phase:meta.phase,trees:0,shrubs:0,removed:meta.remove.length,
    distantGroups:0,distantTriangles:0,distantDraws:0,
    templates:0,vertices:0,triangles:0,draws:0,levels:[0,0,0],textureSizes:{},
    culled:0,shadowDraws:0,movingShadows:0,staticShadows:0};
  for(const [name,texture] of Object.entries(textures))stats.textureSizes[name]=texture.image.width;
  // One static surface for all the distant clumps. No motion node, facing
  // updates, blend sorting, raycast proxy, or additional light depth pass.
  let backdrop;
  if(showGroves&&forms.has('groves')){
    const surface=new MeshStandardMaterial({map:textures.groves,vertexColors:true,alphaTest:.345,
      roughness:.995,side:DoubleSide});
    surface.name='B01.Garden107.distance';
    const g=forms.get('groves')[0].lod[0];
    backdrop=new Mesh(g,surface);
    backdrop.name='Garden_Distant107';
    const info={...root.userData,grade:'D',label:'Дальняя часть сада. Расположение условно.'};
    backdrop.userData={...info,stableId:backdrop.name,
      faceRanges:meta.groves.map(({id,end})=>({end,record:{...info,stableId:id,nodeName:backdrop.name}}))};
    backdrop.matrixAutoUpdate=false;
    backdrop.castShadow=backdrop.receiveShadow=false;
    stats.distantGroups=meta.groves.length;
    stats.distantTriangles=g.index.count/3;
    stats.vertices+=g.attributes.position.count;
    root.add(backdrop);
  }
  for(const [key,parts] of forms){
    const entries=meta.entry.filter(p=>p.form===key);
    if(!entries.length)continue;
    if(key==='meadow'){
      for(const {type,lod} of parts){
        const mesh=new Mesh(lod[0],mats[type]);
        mesh.name='107_ground_'+type;
        mesh.applyMatrix4(gardenMatrix(entries[0]));
        mesh.userData.stableId=entries[0].id;
        mesh.receiveShadow=true;
        stats.vertices+=mesh.geometry.attributes.position.count;
        root.add(mesh);bed.push(mesh);
      }
      continue;
    }
    stats.templates++;
    const small=key.startsWith('bush');
    if(small)stats.shrubs+=entries.length;else stats.trees+=entries.length;
    const envelope=new Sphere();
    for(const {lod} of parts)envelope.union(lod[0].boundingSphere);
    envelope.radius+=.27;
    const plants=entries.map(e=>{
      const matrix=gardenMatrix(e);
      const record={...root.userData,stableId:e.id,nodeName:'Plot107_'+e.id};
      if(e.street108)Object.assign(record,{nodeName:'Avenue108_'+e.id,passportId:e.passportId,refs:e.refs,
        label:small?'Куст у ограды':'Дерево у тротуара'});
      return {matrix,record,color:new Color(...e.rgb),anchor:fromBlender(e.pos),level:-2,
        near:e.street108||(e.st[0]>-23.5&&e.st[1]>-23.5),
        sphere:envelope.clone().applyMatrix4(matrix)};
    });
    // Stationary shadow-only groups stay independent of camera culling.
    // Only the moving leaves by the corner enter the actor depth pass.
    for(const {type,lod} of parts){
      const moving=type==='leaves'&&!low;
      for(const dynamic of [false,true]){
        const list=plants.filter(p=>(moving&&p.near)===dynamic);
        if(!list.length)continue;
        const depth=new InstancedMesh(lod[type==='leaves'||!low?1:2],mats[type],list.length);
        depth.name='107_depth_'+key+'_'+type+(dynamic?'_wind':'_fixed');
        depth.layers.disable(0);
        depth.castShadow=true;
        depth.userData.dynamicShadow=dynamic;
        depth.raycast=()=>{};
        list.forEach((p,i)=>depth.setMatrixAt(i,p.matrix));
        depth.computeBoundingSphere();depth.boundingSphere.radius+=.16;
        root.add(depth);
        stats.shadowDraws++;
        stats[dynamic?'movingShadows':'staticShadows']+=list.length;
      }
    }
    const groups=[0,1,2].map(level=>parts.map(({type,lod})=>{
      const mesh=new InstancedMesh(lod[level],mats[type],plants.length);
      mesh.name='107_'+key+'_'+type+'_'+level;
      mesh.receiveShadow=true;
      mesh.userData.instanceRecords=[];
      mesh.setColorAt(0,plants[0].color);
      mesh.visible=false;mesh.count=0;
      if(!level)stats.vertices+=mesh.geometry.attributes.position.count;
      root.add(mesh);
      return mesh;
    }));
    sets.push({plants,groups,ranges:small?[9.2,23]:[19,43]});
  }
  const projection=new Matrix4(),frustum=new Frustum();
  // Repack only when a plant crosses a distance band or the view edge.
  // Keep the edit stable if the pedestrian is walking round a threshold.
  function update(camera){
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projection,camera.coordinateSystem,camera.reversedDepth);
    let dirty=false;
    if(backdrop){
      const show=frustum.intersectsBox(backdrop.geometry.boundingBox);
      dirty=show!==backdrop.visible;
      backdrop.visible=show;
      stats.distantDraws=Number(show);
    }
    const lens=(low?.69:1)*Math.min(1.75,Math.max(.70,Math.tan(26*Math.PI/180)/Math.tan(camera.fov*Math.PI/360)));
    for(const {plants,groups,ranges} of sets){
      let changed=false;
      for(const p of plants){
        const d=p.anchor.distanceTo(camera.position)/lens;
        const level=!frustum.intersectsSphere(p.sphere)?-1:d<ranges[0]*(p.level===0?1.11:1)?0:d<ranges[1]*(p.level===1?1.10:1)?1:2;
        if(p.level===level)continue;
        p.level=level;changed=true;
      }
      if(!changed)continue;
      dirty=true;
      const counts=[0,0,0];
      for(const p of plants){
        if(p.level<0)continue;
        const i=counts[p.level]++;
        for(const mesh of groups[p.level]){
          mesh.setMatrixAt(i,p.matrix);
          mesh.setColorAt(i,p.color);
          mesh.userData.instanceRecords[i]=p.record;
        }
      }
      groups.forEach((meshes,k)=>{
        for(const mesh of meshes){
          mesh.count=counts[k];mesh.visible=mesh.count>0;
          mesh.userData.instanceRecords.length=mesh.count;
          if(!mesh.visible)continue;
          mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
          mesh.computeBoundingSphere();mesh.boundingSphere.radius+=.17;
          mesh.computeBoundingBox();
        }
      });
    }
    if(dirty){
      stats.levels.fill(0);stats.culled=0;stats.draws=bed.length+stats.distantDraws;
      stats.triangles=bed.reduce((n,m)=>n+m.geometry.index.count/3,0)+stats.distantDraws*stats.distantTriangles;
      for(const {plants,groups} of sets){
        for(const p of plants)if(p.level<0)stats.culled++;else stats.levels[p.level]++;
        for(const g of groups)for(const mesh of g)if(mesh.visible){
          stats.draws++;stats.triangles+=mesh.geometry.index.count/3*mesh.count;
        }
      }
    }
  }
  return {root,update,stats};
}
