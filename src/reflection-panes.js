import {
  BufferGeometry, Color, Float32BufferAttribute, Matrix3, Mesh, Scene, Vector3,
} from 'three';

// The street's probe glass is intentionally transparent and has depthWrite
// disabled. Collect only those static faces into one private draw. Relying
// on the opaque scene depth alone would reflect the shop interior instead.
export class ReflectionPanes {
  constructor(model,material){
    this.scene=new Scene();
    this.clear=new Color();
    const positions=[],normals=[],indices=[];
    const v=new Vector3(),n=new Vector3(),matrix=new Matrix3();
    this.count=0;
    model.updateWorldMatrix(true,true);
    model.traverse(node=>{
      if(!node.isMesh||!node.material?.name?.startsWith('B01.Glass probe '))return;
      const {index,attributes:{position,normal}}=node.geometry;
      if(!normal||!position)return;
      const start=positions.length/3;
      matrix.getNormalMatrix(node.matrixWorld);
      for(let i=0;i<position.count;i++){
        v.fromBufferAttribute(position,i).applyMatrix4(node.matrixWorld);
        n.fromBufferAttribute(normal,i).applyNormalMatrix(matrix);
        positions.push(v.x,v.y,v.z);
        normals.push(n.x,n.y,n.z);
      }
      const len=index?.count??position.count;
      for(let i=0;i<len;i++)indices.push(start+(index?index.getX(i):i));
      this.count++;
    });
    if(!indices.length)return;
    const mesh=new BufferGeometry();
    mesh.setAttribute('position',new Float32BufferAttribute(positions,3));
    mesh.setAttribute('normal',new Float32BufferAttribute(normals,3));
    mesh.setIndex(indices);
    const proxy=new Mesh(mesh,material);
    proxy.frustumCulled=false;
    this.scene.add(proxy);
  }
  render(renderer,camera,buffer,size){
    buffer.setSize(size.x,size.y);
    renderer.getClearColor(this.clear);
    const alpha=renderer.getClearAlpha();
    try{
      renderer.setClearColor(0,0);
      renderer.setRenderTarget(buffer);
      renderer.render(this.scene,camera);
    }finally{
      renderer.setClearColor(this.clear,alpha);
    }
  }
}
