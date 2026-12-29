import { BoxGeometry, Mesh, Vector3 } from 'three';
import spec from './dukat106.json' with { type:'json' };

// The front pediment belongs to Dukat_Sign. In the original 096 shell the
// ridge ran parallel to the street. Keep the rolled seams and their UVs,
// seat the two pitches behind the existing rake and return the cornice.
// Local Blender coordinates below are (x, y, z), glTF uses (x, z, -y).
const {original,roof,chimney,lining,bands}=spec;
const sx=roof.radius/original.radius, sy=(roof.back-roof.front)/(2*original.radius);
const sz=roof.rise/original.rise, c=original.centre;
const topParts=new Set(['Zinc','Shadow','Lime','Flashing']);
const stackParts=new Set(['Lime','Ledge','Flashing','Shade']);
function repair(mesh,body,stats){
  const part=mesh.material.name.slice(4);
  if(body?!topParts.has(part)&&!stackParts.has(part):part!=='Shadow')return;
  // shop1 and shop3 are instances of the same bay. Recess only the lining
  // behind the exposed end wall, without moving the neighbouring window.
  const g=mesh.geometry.clone(),{position:p,normal,tangent}=g.attributes;
  const unit=new Vector3();
  let changed=false;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=-p.getZ(i),z=p.getY(i);
    if(!body){
      if(x>1.99 && y>.61 && z>3.5){p.setX(i,lining);stats.lining++;changed=true}
    }else if(stackParts.has(part)&&x>4.7&&x<6.2&&y>6.25&&y<7.5&&z>9.8){
      p.setXYZ(i,x+chimney[0],z+chimney[2],-y-chimney[1]);
      stats.stack++;changed=true;
    }else if(topParts.has(part)&&z>9.205&&z<11.2&&y>-.183&&(y<-.055||y>.063||z>9.31)){
      p.setXYZ(i,c-(y-c)*sx,roof.eaves+(z-original.eaves)*sz,-roof.front-(x-c+original.radius)*sy);
      // Inverse transpose for normals, linear part for tangents. Preserve
      // the split normals of the flashing and the handedness of every UV.
      unit.set(normal.getZ(i)/sx,normal.getY(i)/sz,-normal.getX(i)/sy).normalize();
      normal.setXYZ(i,unit.x,unit.y,unit.z);
      if(tangent){
        unit.set(tangent.getZ(i)*sx,tangent.getY(i)*sz,-tangent.getX(i)*sy).normalize();
        tangent.setXYZ(i,unit.x,unit.y,unit.z);
      }
      stats.roof++;changed=true;
    }
  }
  if(changed){
    g.userData.streetShape=true;
    g.computeBoundingBox();g.computeBoundingSphere();
    mesh.geometry=g;
  }
}

function sealPediment(group){
  // Back the underside of both rakes with the existing plaster triangle.
  // The painted plate, metal edging and supporting brackets are separate.
  const face=group.children.find(m=>m.material?.name==='B01.Ochre');
  const g=face.geometry.clone(),p=g.attributes.position;
  const [radius,base,apex]=spec.pediment;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getY(i);
    if(z<9)continue;
    if(z>11.4)p.setY(i,apex);
    else {p.setX(i,c+Math.sign(x-c)*radius);p.setY(i,base)}
  }
  g.computeVertexNormals();g.computeTangents();
  g.computeBoundingBox();g.computeBoundingSphere();
  g.userData.streetShape=true;
  face.geometry=g;
}

function cornice(group){
  // A thin coat of plaster unifies the three returns: the shop pier, the
  // front architrave and the blank end wall above the one-storey neighbour.
  for(const [i,[part,l,r,f,b,low,high]] of [...bands,spec.render].entries()){
    const source=group.children.find(child=>child.material?.name==='B01.'+part);
    const g=new BoxGeometry(r-l,high-low,b-f);
    g.translate((l+r)/2,(low+high)/2,-(f+b)/2);
    const {position:p,normal:n,uv}=g.attributes;
    for(let j=0;j<p.count;j++){
      const vertical=Math.abs(n.getY(j))>.5;
      const u=Math.abs(n.getX(j))>.5?p.getZ(j):p.getX(j);
      const tile=part==='Ochre'?3.95:1.65;
      uv.setXY(j,u/tile,(vertical?p.getZ(j):-p.getY(j))/tile);
    }
    g.computeTangents();
    g.userData.streetShape=true;
    const band=new Mesh(g,source.material);
    band.name=part==='Ochre'?'Dukat_plaster':'Dukat_cornice_'+i;
    band.castShadow=source.castShadow;band.receiveShadow=source.receiveShadow;
    group.add(band);
  }
}
export function fitDukat(root){
  if(root.userData.dukat106)return root.userData.dukat106;
  let shell,bay,sign;
  root.traverse(n=>{
    if(n.userData.stableId==='Dukat_Body')shell=n;
    if(n.userData.stableId==='Dukat_shop3')bay=n;
    if(n.userData.stableId==='Dukat_Sign')sign=n;
  });
  if(!shell||!bay||!sign)return null; // Some diagnostic profiles load only one street section.
  const stats={roof:0,stack:0,lining:0,bands:bands.length};
  for(const m of shell.children)if(m.isMesh)repair(m,true,stats);
  for(const m of bay.children)if(m.isMesh)repair(m,false,stats);
  if(!stats.roof||!stats.stack||!stats.lining)throw Error('Не совпала исходная геометрия «Дуката»');
  sealPediment(sign);
  cornice(shell);
  shell.updateMatrixWorld(true);
  return root.userData.dukat106=stats;
}
