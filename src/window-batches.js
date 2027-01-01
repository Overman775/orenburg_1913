import { BufferGeometry, Float32BufferAttribute, Matrix3, Matrix4, Mesh, Vector3 } from 'three';
import { localCoordinates } from './coordinates.js';
import { SECTION_SELECTION_LAYER } from './split-shadows.js';

// Flat, untextured upper-storey panes can share one submission. Never merge
// shop probes (they have parallax, wear and their own rendering order).
export function batchWindowGlass(root){
  const groups=new Map(), inverse=root.matrixWorld.clone().invert(), point=new Vector3();
  const matrix=new Matrix4(),normal=new Matrix3();
  const stats={draws:0,panes:0,triangles:0};
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh||mesh.isSkinnedMesh||mesh.isInstancedMesh||mesh.children.length||mesh.castShadow ||
       !mesh.layers.isEnabled(0)||mesh.material.name!=='B01.Glass'||mesh.material.map||
       mesh.userData.dynamicShadow||mesh.material.vertexColors||mesh.material.alphaMap||mesh.material.normalMap)return;
    const g=mesh.geometry;
    if(!g.attributes.normal||g.groups.length||Number.isFinite(g.drawRange.count))return;
    if(!g.boundingSphere)g.computeBoundingSphere();
    point.copy(g.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
    const {s,t}=localCoordinates(point.x,-point.z);
    const key=[mesh.material.id,mesh.renderOrder,Math.floor(s/16),t<0,mesh.receiveShadow].join('/');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(mesh);
  });
  for(const group of groups.values()){
    if(group.length<2)continue;
    const position=[],normals=[],indices=[];
    for(const mesh of group){
      const {attributes,index}=mesh.geometry, offset=position.length/3;
      matrix.multiplyMatrices(inverse,mesh.matrixWorld);
      normal.getNormalMatrix(matrix);
      for(let i=0;i<attributes.position.count;i++){
        point.fromBufferAttribute(attributes.position,i).applyMatrix4(matrix);
        position.push(point.x,point.y,point.z);
        point.fromBufferAttribute(attributes.normal,i).applyNormalMatrix(normal);
        normals.push(point.x,point.y,point.z);
      }
      const reverse=matrix.determinant()<0;
      const vertex=i=>offset+(index?index.getX(i):i);
      for(let i=0;i<(index?.count??attributes.position.count);i+=3){
        indices.push(vertex(i),vertex(i+(reverse?2:1)),vertex(i+(reverse?1:2)));
      }
      mesh.layers.disable(0);
      mesh.layers.enable(SECTION_SELECTION_LAYER);
    }
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(position,3));
    geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const proxy=new Mesh(geometry,group[0].material);
    proxy.name='Верхние окна · '+(stats.draws+1);
    proxy.material.forceSinglePass=true;
    proxy.raycast=()=>{};
    proxy.renderOrder=group[0].renderOrder;
    proxy.receiveShadow=group[0].receiveShadow;
    root.add(proxy);
    stats.draws++;
    stats.panes+=group.length;
    stats.triangles+=indices.length/3;
  }
  return stats;
}
