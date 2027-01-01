// Surface assignment in authoring space before instancing, LOD or batching.
// The old UVs often turned the grain 90° at every joint, or ran it across
// the stile. Fit every individual face of a piece of stock in its own units.
import { BufferAttribute,BufferGeometry,MirroredRepeatWrapping,SRGBColorSpace,TextureLoader } from 'three';
import recipes from './surfaces104.json' with {type:'json'};

const buildings=/^(?:B01_)?(?:H0[567]|GD|Apteka|Central|Dukat|Palata|Theatre|Timashev|Volkov|Garden|G1|G2|F01|Pole|Lyra)(?:_|$)/;
const round=new Set(['Post','Pitch']);
const sizes={Lime:3.836,Buff:3.411,Ivory:2.388,Ledge:2.623};
const edgeUnit=16;

export async function loadFinish(manager,half=false,compact=false,ktx2){
  const loader=new TextureLoader(manager);
  const relief=Promise.all(['walnut','paint','oak','lime'].map(async name=>{
    const map=await loader.loadAsync('./finish/'+name+(half?'-half':'')+'105.webp');
    // This is a vector field, with no transfer function.
    map.name='105 '+name+(half?' ½':'');
    map.wrapS=map.wrapT=MirroredRepeatWrapping;
    return [name,map];
  })).then(Object.fromEntries);
  const colour=Promise.all(['walnut','paint','oak','lime','sand','grey','dressed'].map(async name=>{
    const file='./compact/finish/'+name;
    const tile=compact && ktx2 ? await ktx2.loadAsync(file+'.ktx2').catch(()=>loader.loadAsync(file+'.webp'))
      : await loader.loadAsync(compact?file+'.webp':'./finish/'+name+'104.webp');
    tile.name='104 '+name;
    tile.colorSpace=SRGBColorSpace;
    tile.wrapS=tile.wrapT=MirroredRepeatWrapping;
    return [name,tile];
  })).then(Object.fromEntries);
  const [tiles,vectors]=await Promise.all([colour,relief]);
  return {...tiles,relief:vectors};
}

function phase(id){
  let n=1913;
  for(let i=0;i<id.length;i++)n=(Math.imul(31,n)+id.charCodeAt(i))|0;
  return n;
}
function fraction(n){
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function shell(src){
  const g=new BufferGeometry();
  g.name=src.name;
  g.setIndex(src.index);
  // Tangents of the old generic texture are invalid in the new frame.
  // Material relief is now differentiated from the real surface.
  for(const [name,attr] of Object.entries(src.attributes))if(name!=='tangent'&&name!=='uv')g.setAttribute(name,attr);
  g.groups=src.groups.slice();
  g.boundingBox=src.boundingBox;g.boundingSphere=src.boundingSphere;
  g.userData={...src.userData};
  return g;
}
function handleLevel(parent){
  const parts=parent.children.find(o=>o.material?.name==='B01.Brass');
  if(!parts)return 0;
  const g=parts.geometry;
  if(!g.boundingBox)g.computeBoundingBox();
  const {min:l,max:h}=g.boundingBox;
  if(l.x<-.29||h.x>.29||l.x>-.09||h.x<.09||l.y<1||l.y>1.90||h.y-l.y<.23)return 0;
  return l.y+.123;
}
function contact(p,height){
  const hand=new Int16Array(p.count*2);
  for(let i=0;i<p.count;i++){
    hand[i*2]=height?Math.round(Math.max(-1,Math.min(1,p.getX(i)/8))*32767):32767;
    hand[i*2+1]=height?Math.round(Math.max(-1,Math.min(1,(p.getY(i)-height)/8))*32767):32767;
  }
  return new BufferAttribute(hand,2,true);
}
function unwrap(source,mat,seed,stats,height){
  const g=shell(source),p=g.attributes.position;
  const [, , ,tw,th]=recipes[mat];
  const tex=new Float32Array(2*p.count),uv=source.attributes.uv;
  g.setAttribute('uv',new BufferAttribute(tex,2));
  if(sizes[mat]||round.has(mat)){
    const size=sizes[mat]??(mat==='Post'?2.61:1.836);
    // Keep the authored projection on cylindrical posts, plaster and capitals.
    const sx=fraction(seed),sy=fraction(seed+1107);
    for(let i=0;i<p.count;i++){
      tex[2*i]=uv.getX(i)*size/tw+sx;
      tex[2*i+1]=(1-uv.getY(i))*size/th+sy;
    }
    return g;
  }
  // Split normals and glazing seams already separate the stock's flat faces.
  const parent=new Int32Array(p.count),tri=g.index.array;
  for(let i=0;i<p.count;i++)parent[i]=i;
  const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i};
  for(let i=0;i<tri.length;i+=3){
    const a=root(tri[i]);parent[root(tri[i+1])]=a;parent[root(tri[i+2])]=a;
  }
  const boxes=new Float32Array(6*p.count),seen=new Uint8Array(p.count);
  for(let i=0;i<p.count;i++){
    const r=root(i),k=r*6;
    parent[i]=r;
    for(let j=0;j<3;j++){
      const x=p.getComponent(i,j);
      if(!seen[r]||x<boxes[k+j])boxes[k+j]=x;
      if(!seen[r]||x>boxes[k+3+j])boxes[k+3+j]=x;
    }
    seen[r]=1;
  }
  const cuts=new Uint16Array(p.count*4);
  const step=65535/edgeUnit;
  for(let i=0;i<p.count;i++){
    const r=parent[i],k=6*r;
    const dx=boxes[k+3]-boxes[k],dy=boxes[k+4]-boxes[k+1],dz=boxes[k+5]-boxes[k+2];
    const across=dx>=dz?0:2;
    // Stiles and tall door inserts are cut vertically. Horizontal stock
    // (including the outside face of a sill) follows its longest dimension.
    const v=dy>=Math.max(dx,dz)*.84?1:across;
    const u=v===1?across:dy>=Math.min(dx,dz)?1:2-across;
    const width=boxes[k+3+u]-boxes[k+u],length=boxes[k+3+v]-boxes[k+v];
    const c=p.getComponent(i,u)-boxes[k+u],l=p.getComponent(i,v)-boxes[k+v];
    const a=seed+Math.imul(Math.round(boxes[k]*100),141)+Math.imul(Math.round(boxes[k+1]*100),293)
      +Math.imul(Math.round(boxes[k+2]*100),353)+Math.imul(Math.round(length*100),183);
    tex[2*i]=fraction(a)*2+c/tw;
    tex[2*i+1]=fraction(a-731)*2+l/(th*(.89+fraction(a+413)*.22));
    const flat=Math.min(dx,dy,dz)<.014&&width>.014&&length>.032;
    // Interior stock boundaries in metres, interpolated on the face. Never
    // create false joins on shaped, arched, turned or sub-centimetre trim.
    cuts[4*i]=Math.round(Math.min(flat?c:1,edgeUnit)*step);
    cuts[4*i+1]=Math.round(Math.min(flat?l:1,edgeUnit)*step);
    cuts[4*i+2]=Math.round(Math.min(flat?width:0,edgeUnit)*step);
    cuts[4*i+3]=Math.round(Math.min(flat?length:0,edgeUnit)*step);
    if(i===r&&flat){
      stats.faces++;
      if(v===1)stats.stiles++;else stats.rails++;
      if(width>.30&&length>.43)stats.panels++;
    }
  }
  g.setAttribute('stock',new BufferAttribute(cuts,4,true));
  g.setAttribute('grip104',contact(p,height));
  return g;
}

export function fitJoinery(model,tiles){
  const finishes=new Map(),models=new Map();
  const stats={meshes:0,vertices:0,faces:0,panels:0,rails:0,stiles:0,stock:{},tiles:new Set(Object.values(recipes).map(v=>v[0])).size,doors:0};
  model.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isSkinnedMesh||!mesh.geometry.index||mesh.material?.isMaterial!==true)return;
    const src=mesh.material,mat=src.name.slice(4);
    if(!src.name.startsWith('B01.')||!(Object.hasOwn(recipes,mat)||mat==='Brass'))return;
    let parent=mesh;
    while(parent&&!parent.userData.stableId)parent=parent.parent;
    const id=parent?.userData.stableId;
    if(!buildings.test(id)||id==='Timashev_D35'||/_Display|_D\d|_A\d/.test(id))return;
    const height=handleLevel(parent);
    if(mat==='Brass'){
      if(!height)return;
      if(!finishes.has(src)){
        const m=src.clone();
        m.normalScale.multiplyScalar(.38);
        m.userData.handle104=true;
        finishes.set(src,m);
      }
      const g=shell(mesh.geometry);
      for(const key of ['uv','tangent'])if(mesh.geometry.hasAttribute(key))g.setAttribute(key,mesh.geometry.getAttribute(key));
      g.setAttribute('grip104',contact(g.attributes.position,height));
      mesh.geometry=g;
      mesh.material=finishes.get(src);
      stats.doors++;
      return;
    }
    if(!finishes.has(src)){
      const [name,rgb,rough]=recipes[mat];
      const m=src.clone();
      m.map=tiles[name];
      m.color.setRGB(...rgb);
      m.roughness=rough;
      m.metalness=0;
      m.normalMap=m.roughnessMap=m.metalnessMap=null;
      m.userData.finish104=mat;
      finishes.set(src,m);
    }
    // Reuse a bounded selection of phases for repeated upper-storey units.
    const seed=phase(id);
    const g=mesh.geometry,key=g.uuid+':'+mat+':'+(seed&3)+':'+height;
    if(!models.has(key))models.set(key,unwrap(g,mat,seed,stats,height));
    mesh.material=finishes.get(src);
    mesh.geometry=models.get(key);
    stats.meshes++;
    stats.vertices+=mesh.geometry.attributes.position.count;
    stats.stock[mat]=(stats.stock[mat]??0)+1;
  });
  stats.unique=models.size;
  return stats;
}
