import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three';

// Retain the 096 export and its baked coordinates. The repair runs once in
// shop coordinates, before street batching, on geometry owned by this instance.
const fence = [
  // id, old first/last post centres, new centres, number of bays
  ['D15_42.8', 10.56,13.48, 11.65,13.48,2],
  ['D15_35.13',15.72,21.15, 15.72,22.68,3],
  ['D15_25.36',22.91,30.92, 25.14,30.92,4],
  ['D15_16.7', 35.39,39.58, 35.91,39.58,2],
  ['D15_10.23',41.14,46.05, 41.14,46.05,2],
  ['D15_0.27', 47.48,56.01, 47.48,55.16,4],
];

export function repairedBounds(bounds) {
  return bounds.map(bound => {
    const run=fence.find(([id])=>id===bound.id);
    return run ? {...bound, s0:run[3]-.079, s1:run[4]+.079, t0:9.134, t1:9.286} : bound;
  });
}

function fitFence(p) {
  for (let i=0;i<p.count;i++) {
    const s=56.28-p.getX(i);
    const run=fence.find(([,a,b]) => s>=a-.08 && s<=b+.08);
    if (!run) continue;
    const [,a,b,lo,hi,count]=run;
    // Move whole posts and caps as units. The rails share their end stations.
    const f=Math.round(count*(s-a)/(b-a))/count;
    p.setX(i,p.getX(i)+(a-lo)*(1-f)+(b-hi)*f);
  }
}

// Separate solids with split normals/UV seams by shared local positions.
// Applied to a handful of small joinery objects only.
export function solids(g) {
  const p=g.attributes.position, idx=g.index;
  const parent=Array.from({length:p.count},(_,i)=>i);
  const find=i=>{
    while (parent[i]!==i) { parent[i]=parent[parent[i]]; i=parent[i]; }
    return i;
  };
  const join=(i,j)=>{parent[find(j)]=find(i);};
  const keys=new Map();
  for(let i=0;i<p.count;i++) {
    const key=p.getX(i)+'/'+p.getY(i)+'/'+p.getZ(i);
    if(keys.has(key)) join(i,keys.get(key));
    else keys.set(key,i);
  }
  for(let i=0;i<idx.count;i+=3) {
    join(idx.getX(i),idx.getX(i+1));
    join(idx.getX(i),idx.getX(i+2));
  }
  const groups=new Map();
  for(let i=0;i<p.count;i++){
    const root=find(i);
    if(!groups.has(root)) groups.set(root,{indices:[],l:Infinity,r:-Infinity,b:Infinity,t:-Infinity});
    const box=groups.get(root);
    box.indices.push(i);
    box.l=Math.min(box.l,p.getX(i)); box.r=Math.max(box.r,p.getX(i));
    box.b=Math.min(box.b,p.getY(i)); box.t=Math.max(box.t,p.getY(i));
  }
  return groups.values();
}

function gardenCorner(g) {
  // Both perpendicular runs include the very same first post, cap and finial.
  const omit=new Set();
  for(const box of solids(g)) {
    if(box.r<.14) for(const i of box.indices) omit.add(i);
    if(box.l>=0 && box.l<.001 && box.r>2) {
      const p=g.attributes.position;
      for(const i of box.indices) if(p.getX(i)<.012) p.setX(i,p.getX(i)+.046);
    }
  }
  const keep=[];
  for(let i=0;i<g.index.count;i+=3) if(!omit.has(g.index.getX(i))){
    keep.push(g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2));
  }
  g.setIndex(keep);
}

function recessWalk(p,part,side,block) {
  // The exposed cross-street kerbs were flush with three full-width
  // backing boxes. Seat each backing inside the 227 mm thick outer stones.
  const inset={WornWalk:.078,Pavement:.044,CurbStain:.058,Ashlar:.023}[part];
  const edge=side==='E'?8.86:8.61;
  const ends=[[[-8.74,-1]],[[8.84,1],[225.72,-1]],[[249.74,1]]][block];
  for (let i=0;i<p.count;i++) {
    const s=-p.getZ(i),x=p.getX(i);
    for(const [at,dir] of ends) if(Math.abs(s-at)<.001){
      p.setZ(i,-at-dir*(part==='Ashlar'&&Math.abs(x)<7.77?.013:inset));
    }
    if(part==='CurbStain' && Math.abs(Math.abs(x)-edge)<.001) p.setX(i,x+Math.sign(x)*.014);
  }
}

function lyraDoor(g,part) {
  const p=g.attributes.position;
  if(part==='Ledge'){
    // Successive reveals, centred on the same door. Keep the real timber
    // frame at 1.008 and give the stone trim a slightly wider aperture.
    for(let i=0;i<p.count;i++){
      const x=p.getX(i);
      if(Math.abs(Math.abs(x)-1.008)<.009) p.setX(i,x+Math.sign(x)*.014);
      if(p.getY(i)>3.003) p.setY(i,p.getY(i)+.009);
    }
    return;
  }
  for(const {l,r,b,t,indices} of solids(g)){
    if(b<.18 && t>4.55 && r-l<.61){
      for(const i of indices){
        const x=p.getX(i);
        if(Math.abs(x)<1.05) p.setX(i,x+Math.sign(x)*.034);
      }
    } else if(b>2.98&&t>4.6&&r-l<2.04){
      // Let the lintel bear on the jambs, behind the timber door head.
      for(const i of indices) p.setX(i,p.getX(i)*1.058);
    }
  }
}

function fitLyraBase(g,id,part) {
  const p=g.attributes.position;
  for(const {l,r,b,t,indices} of solids(g)){
    if(part==='Ashlar' && Math.abs(t-.32)<.001) {
      // Plinths project past the timber by the width of a small drip edge.
      for(const i of indices) {
        const x=p.getX(i);
        const dir=Math.sign(x-(l+r)/2);
        p.setX(i,x+dir*(Math.abs(x)>1.58?.009:.016));
      }
    } else if(part==='Ebon' && Math.abs(b-2.311)<.001 && r-l>1) {
      for(const i of indices) p.setZ(i,p.getZ(i)+.008);
    } else if(id==='B01_H05_Shop_06' && t>4.6 && r-l>3) {
      for(const i of indices) if(p.getX(i)>1.57) p.setX(i,p.getX(i)-.023);
    }
  }
}

function windowSeat(p,part,id) {
  // Three concentric trims meet in a rebate instead of sharing the same
  // inner face over the full depth of the brick reveal.
  for(let i=0;i<p.count;i++){
    const depth=p.getZ(i);
    if(part==='Ivory'){
      if(Math.abs(depth+.021)<.0001) p.setZ(i,.043);
    } else if(Math.abs(depth+.032)<.0001 || Math.abs(depth+.009)<.0001 ||
      (id==='Palata_Ionic' && Math.abs(depth+.08)<.0001)) p.setZ(i,0);
  }
}

function joinery() {
  const positions=[],uv=[],indices=[];
  // Face in the XY plane, with Z positive towards the street. The end grain
  // gets its own normal and UVs, so grazing light picks up the profile.
  function quad(a,b,c,d) {
    const i=positions.length/3;
    for (const p of [a,b,c,d]) {
      positions.push(...p);
      uv.push((p[0]+p[2]*.34)*.79, (p[1]-p[2]*.77)*.79);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function strip(x0,x1,low,high,back,front,count=1) {
    let a,b,c,d;
    for (let i=0;i<=count;i++) {
      const x=x0+(x1-x0)*i/count;
      const y=low(i/count),top=high(i/count);
      const e=[x,y,front], f=[x,top,front], g=[x,y,back], h=[x,top,back];
      if(i===0) quad(g,e,f,h);
      else {
        quad(a,e,f,b); quad(g,c,d,h);
        quad(c,g,e,a); quad(b,f,h,d);
      }
      if(i===count) quad(e,g,h,f);
      a=e;b=f;c=g;d=h;
    }
  }
  function make() {
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    g.computeVertexNormals(); g.computeTangents();
    return g;
  }
  return {strip,make};
}

function fitAgency(assembly,materials) {
  // S0475 shows shaped shop heads. The exported four vitrines are a
  // reconstruction. Respect their piers and leave the door leaves free.
  const parts={Pine:joinery(),Walnut:joinery(),WoodEdge:joinery()};
  const pitch=18.89/4;
  for(let i=0;i<4;i++){
    const x=pitch*(i+.5), half=pitch/2-.24;
    const frame=i<2?parts.Pine:parts.Walnut;
    const base=(i===1 || i===2) ? .308 : .167;
    const head=u=>2.644+1.47*u*(1-u);
    frame.strip(x-half,x+half,head,()=>3.325,-.076,.07,24);
    parts.WoodEdge.strip(x-half,x+half,u=>head(u)+.015,u=>head(u)+.047,.064,.089,24);
    for(const sign of [-1,1]){
      const c=x+sign*(half-.008);
      frame.strip(c-.067,c+.067,()=>base,()=>2.737,-.052,.087);
      parts.WoodEdge.strip(c-.019,c+.019,()=>base+.062,()=>2.65,.079,.101);
      frame.strip(c-.091,c+.091,()=>2.585,()=>2.681,-.008,.119);
      frame.strip(c-.085,c+.085,()=>base,()=>base+.213,-.02,.112);
    }
  }
  // Only the six loose legs, three thin guides and six white knobs are
  // replaced. The painted board, metal supports and zinc canopy stay put.
  for(const mesh of [...assembly.children]) {
    if(mesh.isMesh&&/^B01\.(Ledge|Ivory)$/.test(mesh.material.name)) assembly.remove(mesh);
  }
  for(const [key,builder] of Object.entries(parts)){
    const mesh=new Mesh(builder.make(),materials.get(key));
    mesh.name='Timashev_shophead_'+key;
    mesh.castShadow=mesh.receiveShadow=true;
    assembly.add(mesh);
  }
}

export function repairStreet(root) {
  if(root.userData.streetRepairs) return root.userData.streetRepairs;
  const stats={fence:0,garden:0,banks:0,lyra:0,agency:0,brackets:0,reveals:0};
  const materials=new Map();
  let agency;
  root.traverse(n=>{
    if(!n.isMesh || n.isSkinnedMesh) return;
    const id=n.parent?.userData.stableId||n.userData.stableId||'';
    const part=n.material?.name?.replace(/^B01\./,'');
    if(id==='Timashev_Pediment') materials.set(part,n.material);
    if(id==='Timashev_A128') agency=n.parent;
    const bank=/^B01_Walk_([EW])([012])$/.exec(id);
    let g;
    function edit(key) {
      stats[key]++;
      g=n.geometry=n.geometry.clone();
      return g.attributes.position;
    }
    if(id==='Palata_D15') fitFence(edit('fence'));
    else if(id==='Garden_fence1') {
      edit('garden'); gardenCorner(g);
    } else if(bank&&['WornWalk','Pavement','CurbStain','Ashlar'].includes(part)){
      recessWalk(edit('banks'),part,bank[1],Number(bank[2]));
    } else if(id==='B01_H05_Shop_05'&&['Walnut','Ledge'].includes(part)){
      edit('lyra'); lyraDoor(g,part);
    } else if(id==='B01_H05_Low'&&part==='Lime'){
      const p=edit('lyra');
      for(let i=0;i<p.count;i++) if(p.getX(i)>19.099) p.setX(i,19.082);
    } else if(id==='Lyra_D38'&&part==='BrassWorn'){
      // Long brass beads should sit on the ebonised lip, not emerge halfway
      // through it. Leave the individual painted-board screw heads in place.
      const p=edit('lyra');
      for(const {l,r,indices} of solids(g)) if(r-l>.35) {
        for(const i of indices) p.setZ(i,p.getZ(i)+.021);
      }
    } else if((/^B01_H05_Shop_0[456]$/.test(id) && part==='Ashlar') ||
      (id==='B01_H05_Shop_05' && part==='Ebon') || (id==='B01_H05_Shop_06' && part==='Walnut')){
      edit('lyra'); fitLyraBase(g,id,part);
    } else if(id==='Timashev_A128'&&part==='Iron') {
      // Land the two zinc canopy braces on the new spandrels above the glass.
      const p=edit('brackets');
      for(let i=0;i<p.count;i++) if(p.getY(i)<2.75) p.setY(i,p.getY(i)+.446);
    } else if(/^(Palata_(Ionic|Orskaya|Wing[01]_\d+)|Timashev_(Pediment|3|South_Wing|Inset))$/.test(id)
      && (part==='Ivory'||part==='Ledge')) {
      windowSeat(edit('reveals'),part,id);
    } else if (id==='B01_Surface' && part==='Dust'){
      const p=edit('banks');
      for(let i=0;i<p.count;i++) if(Math.abs(p.getY(i)+.018)<.00001) p.setY(i,-.026);
    } else if (/^Cross_[01]_-?1_[01]_gully$/.test(id) && (part==='Pavement'||part==='Kerb')){
      const p=edit('banks');
      for(let i=0;i<p.count;i++){
        if(Math.abs(p.getY(i)-.163)<.00001) p.setY(i,.169);
        if(Math.abs(p.getX(i)-13.327)<.0001) p.setX(i,13.591);
      }
    }
    if(g) { g.computeBoundingBox(); g.computeBoundingSphere(); }
  });
  if(agency && ['Pine','Walnut','WoodEdge'].every(x=>materials.has(x))){
    fitAgency(agency,materials);
    stats.agency=4;
  }
  root.updateMatrixWorld(true);
  root.userData.streetRepairs=stats;
  return stats;
}
