// Split shared base materials by use, before merging nearby sections of
// the street. Do not change shop displays, carriage parts or marble signs.
import courses from './stone104.json' with {type:'json'};
const paving={Footstone:'pale',FootstoneB:'speckle',FootstoneC:'split'};
export const elevations={Footstone:2.384,FootstoneB:2.649,FootstoneC:1.963,
  Kerb:2.855,Ashlar:2,WornWalk:2.131,Pavement:2.3};
const sides=/^(?:Cross_[01]_-?1_[01]_gully|Curb_blocks_[EW][012]|B01_Walk_[EW][012])$/;
const buildings=/^(?:B01_)?(?:GD|H0[567]|Timashev|Palata|Apteka|Dukat|Central|Theatre|Volkov|Garden)(?:_|$)/;
export function stoneCourse(id,name){
  if(name==='StreetSetts'||name==='StreetSettsFar')return 'road';
  if(!Object.hasOwn(elevations,name))return null;
  if(id.startsWith('B01_104_')){
    if(/^B01_104_(Turn|Drain|Branch)_/.test(id))return 'lining';
    if(id.includes('Curb_E'))return 'edging';
    return paving[name]??null;
  }
  if(sides.test(id)){
    if(name==='Kerb')return 'edging';
    if(name==='Ashlar')return 'dressed';
    if(name==='Pavement'||name==='WornWalk')return 'apron';
  }
  if(name==='Ashlar'&&buildings.test(id)&&!/_Display|_D\d|_A\d/.test(id))return 'plinth';
  return null;
}

export function fitStone(scene,tiles){
  const mats=new Map(),parts={},stats={parts,materials:0,tiles:3,unwrapped:0};
  let patina;
  scene.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isSkinnedMesh||!mesh.geometry.attributes.uv)return;
    const src=mesh.material;
    if(!src?.name?.startsWith('B01.'))return;
    const name=src.name.slice(4);
    const id=mesh.userData.stableId??mesh.parent?.userData.stableId??'';
    const course=stoneCourse(id,name);
    if(!course)return;
    if(name==='Footstone')patina=src.map;
    if(!mats.has(src))mats.set(src,new Map());
    const variants=mats.get(src);
    if(!variants.has(course)){
      const copy=src.clone();
      copy.userData.stone104=course;
      if(course!=='road'){
        const [map,rgb,rough]=courses[course];
        copy.map=tiles[map];
        copy.color.setRGB(...rgb);
        copy.roughness=rough;
        copy.metalness=0;
        copy.normalMap=copy.roughnessMap=copy.metalnessMap=null;
      }
      variants.set(course,copy);
      stats.materials++;
    }
    mesh.material=variants.get(course);
    if(course==='pale'||course==='speckle'||course==='split')stats.unwrapped++;
    parts[course]=(parts[course]??0)+1;
  });
  if(!patina)throw Error('Не найден исходный материал тротуара');
  return {stats,tiles,patina};
}
