import {Vector3} from 'three';
import {fromLocal} from './coordinates.js';
import {sourceRecord} from './static-meshes.js';

// A map in street metres, with the upstairs and downstairs stored separately.
// The direction of the light is evaluated in the shader, so a passing coat,
// the spokes and the stone normals all respond to the local light.
export const field={s:-36,t:-62,length:352,width:124,resolution:3};
export const streetLamps=[
  [17.08,-6.745,6.875,1],[51.48,6.6,7.505,1.04],[83.36,-6.885,6.875,.97],
  [141.48,6.795,6.875,1.04],[187.585,-6.825,6.875,.98],[225.065,9.16,3.26,.22],
  [255.895,-6.56,8.575,1.18],
];

// The original seven lamps are surveyed independently in 096. These
// four belong to the actual opal fixtures in the editable 109 layer.
export const entryLamps=[
  [10.344,13.067,3.251,.21],[-8.147,25.422,6.696,.58],
  [268.734,10.667,3.047,.17],[270.666,10.667,3.047,.17]
];
export const nightLamps=streetLamps.concat(entryLamps);

export const luminousKind=name=>name==='B01.Opal'?1:name==='B01.Shade'?2:name==='B01.Curtain'?3:0;

const along=fromLocal(1,0,0),across=fromLocal(0,1,0);
const sat=x=>Math.max(0,Math.min(1,x));
const roll=x=>{const u=sat(x);return u*u*(3-2*u)};
const salt=value=>{const n=Math.sin(value*97.345)*4393.371;return n-Math.floor(n)};

// Find contiguous rows of real panes before draw-call batching. A handful
// of frontages contain both storeys and several bays in one glass mesh.
export function locateWindows(root){
  const point=new Vector3(),windows=[];
  let meshes=0;
  root.traverse(n=>{
    if(!n.isMesh||n.material.name!=='B01.Glass')return;
    const name=sourceRecord(n,{}).stableId??n.name;
    if(/Lantern|Opaline/.test(name))return;
    const attr=n.geometry.getAttribute('position');
    meshes++;
    const points=new Float32Array(attr.count*3);
    let s0=Infinity,t0=Infinity,s1=-Infinity,t1=-Infinity;
    for(let i=0;i<attr.count;i++){
      point.fromBufferAttribute(attr,i).applyMatrix4(n.matrixWorld);
      const s=point.dot(along),t=point.dot(across);
      s0=Math.min(s,s0);t0=Math.min(t,t0);s1=Math.max(s,s1);t1=Math.max(t,t1);
      points[i*3]=s;points[i*3+1]=t;points[i*3+2]=point.y;
    }
    const axis=(s1-s0>=t1-t0)?0:1;
    const rows=[[],[]],index=n.geometry.index?.array;
    // Project *faces*, not just vertices. A single uninterrupted pane can
    // span metres between vertices while real masonry separates the bays.
    for(let i=0;i<(index?.length??attr.count);i+=3){
      const a=(index?.[i]??i)*3,b=(index?.[i+1]??i+1)*3,c=(index?.[i+2]??i+2)*3;
      const x=points[a+axis],y=points[b+axis],z=points[c+axis];
      const lo=Math.min(points[a+2],points[b+2],points[c+2]);
      const hi=Math.max(points[a+2],points[b+2],points[c+2]);
      if(lo>9.02)continue;
      const level=lo+hi>8.9?1:0;
      rows[level].push({start:Math.min(x,y,z),end:Math.max(x,y,z),a,b,c,lo,hi});
    }
    rows.forEach((row,level)=>{
      row.sort((a,b)=>a.start-b.start);
      const groups=[];
      for(const face of row){
        let group=groups.at(-1);
        if(!group||face.start>group.hi+.24){
          group={lo:face.start,hi:face.end,base:face.lo,top:face.hi,other:0,count:0};
          groups.push(group);
        }
        group.hi=Math.max(group.hi,face.end);
        group.base=Math.min(group.base,face.lo);group.top=Math.max(group.top,face.hi);
        group.other+=points[face.a+1-axis]+points[face.b+1-axis]+points[face.c+1-axis];
        group.count+=3;
      }
      for(const g of groups){
        const k=g.other/g.count,lo=g.base,hi=g.top;
        const first=axis?[k,g.lo]:[g.lo,k],last=axis?[k,g.hi]:[g.hi,k];
        const ds=last[0]-first[0],dt=last[1]-first[1];
        const length=Math.hypot(ds,dt);
        if(length<.48||hi-lo<.64)continue;
        const u=ds/length,v=dt/length;
        const count=Math.max(1,Math.round(length/3.23));
        for(let j=0;j<count;j++){
          const s=first[0]+(j+.5)*ds/count,t=first[1]+(j+.5)*dt/count;
          if(s<field.s+3||s>field.s+field.length-3||Math.abs(t)>field.width/2-3)continue;
          const sign=axis===0?(t<0?1:-1):(s>238?-1:1);
          const ns=axis===0?-v*sign:Math.abs(v)*sign;
          const nt=axis===0?Math.abs(u)*sign:-u*sign;
          const inn=/Central/.test(name),theatre=/Theatre/.test(name);
          const prominent=/Apteka|Shanin/.test(name)||Math.abs(s-155)<7||Math.abs(s-219)<6;
          const draw=salt(Math.round(s*7)+Math.round(t*5)*.332+(theatre?0:level*281));
          const rate=theatre ? .62 : level ? (inn ? .57 : .26) : (prominent||s<20 ? .99 : inn ? .95 : .76);
          if(draw>rate)continue;
          const energy=(level ? .78 : 1)*(.49+.53*salt(s+t*.46));
          const y=level?Math.min(7.16,(lo+hi)*.5):Math.min(theatre?4:2.85,lo+.64*(hi-lo));
          windows.push({s,t,y,u,v,ns,nt,level,energy,half:Math.min(2.16,length/count*.5)});
        }
      }
    });
  });
  return {meshes,windows};
}

export function windowField(windows){
  const {s:s0,t:t0,length,width,resolution:r}=field;
  const w=length*r,h=width*r;
  const data=new Uint8Array(w*h*2*4);
  // Weighted moments give continuous light where two shopfronts meet.
  // One heap buffer is shared by both floors and discarded after upload.
  const work=new Float32Array(w*h*4);
  for(let layer=0;layer<2;layer++){
    work.fill(0);
    for(const f of windows){
      if(f.level!==layer)continue;
      const cx=(f.s-s0)*r-.5,cy=(f.t-t0)*r-.5;
      const radius=Math.ceil((layer?5:7.5)*r);
      for(let b=Math.max(0,Math.floor(cy-radius));b<=Math.min(h-1,cy+radius);b++){
        for(let a=Math.max(0,Math.floor(cx-radius));a<=Math.min(w-1,cx+radius);a++){
          const s=(a-cx)/r,t=(b-cy)/r;
          const side=s*f.u+t*f.v;
          const normal=s*f.ns+t*f.nt;
          const excess=Math.max(0,Math.abs(side)-f.half*.78);
          const d=Math.max(0,normal);
          const end=roll((normal+3.17)/1.18)*(1-roll((normal-.20)/(layer?3.56:6.63)));
          const lateral=1-roll(excess/(.95+d*.47));
          const power=end*lateral*f.energy;
          if(power<.001)continue;
          const k=(b*w+a)*4;
          // Source just inside the pane rather than in the street. The
          // apparent width limits mirror highlights on metal and varnish.
          const shift=Math.max(-f.half*.7,Math.min(f.half*.7,side*.65));
          work[k]+=power*(-s-f.ns*.42+shift*f.u);
          work[k+1]+=power*(-t-f.nt*.42+shift*f.v);
          work[k+2]+=power*f.y;
          work[k+3]+=power;
        }
      }
    }
    for(let i=0;i<work.length;i+=4){
      const wt=work[i+3];
      if(!wt)continue;
      const k=layer*w*h*4+i;
      data[k]=Math.round(128+15*work[i]/wt);
      data[k+1]=Math.round(128+15*work[i+1]/wt);
      data[k+2]=Math.round(20*work[i+2]/wt);
      data[k+3]=Math.min(255,Math.round(205*wt));
    }
  }
  return {data,width:w,height:2*h};
}
