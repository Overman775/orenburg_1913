import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';

// Some GLB meshes contain an entire elevation. Locate the individual, connected
// flat panels instead of assigning one dusty rectangle to the whole building.
export function paneDistances(geometry) {
  const p = geometry.getAttribute('position');
  const data = new Float32Array(p.count*4).fill(2);
  const edge = new BufferAttribute(data,4);
  const idx = geometry.index;
  if (!idx) return edge;
  const parents = Array.from({length:p.count},(_,i)=>i);
  function find(i) {
    while (parents[i]!==i) { parents[i]=parents[parents[i]]; i=parents[i]; }
    return i;
  }
  for (let t=0;t<idx.count;t+=3) {
    const root=find(idx.getX(t));
    parents[find(idx.getX(t+1))]=root;
    parents[find(idx.getX(t+2))]=root;
  }
  const faces = new Map();
  for(let i=0;i<p.count;i++) {
    const root=find(i);
    let face = faces.get(root);
    if (!face) { face=[]; faces.set(root,face); }
    face.push(i);
  }
  for (const face of faces.values()) {
    if(face.length<4) continue;
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,z0=Infinity,z1=-Infinity;
    for(const i of face) {
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      x0=Math.min(x0,x); x1=Math.max(x1,x);
      y0=Math.min(y0,y); y1=Math.max(y1,y);
      z0=Math.min(z0,z); z1=Math.max(z1,z);
    }
    const useX=x1-x0>=z1-z0;
    const lo=useX?x0:z0, hi=useX?x1:z1;
    if(hi-lo<.09 || y1-y0<.09 || Math.min(x1-x0,z1-z0)>.045) continue;
    const get=(i)=>useX?p.getX(i):p.getZ(i);
    // Arched glazing has no top corner. Never draw false diagonal seams.
    if(![lo,hi].every(x=>[y0,y1].every(y=>face.some(i=>Math.abs(get(i)-x)<.002 && Math.abs(p.getY(i)-y)<.002)))) continue;
    for(const i of face) edge.setXYZW(i,get(i)-lo,hi-get(i),p.getY(i)-y0,y1-p.getY(i));
  }
  return edge;
}

// One shared 16 KiB texture, filtered for a steady image as the eye moves.
export function paneGrain() {
  const pixels=new Uint8Array(128*128);
  let seed=1913;
  for(let i=0;i<pixels.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    pixels[i]=seed>>>24;
  }
  const texture=new DataTexture(pixels,128,128,RedFormat);
  texture.magFilter=LinearFilter;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.wrapT=texture.wrapS=RepeatWrapping;
  texture.needsUpdate=true;
  return texture;
}
