import { Renderer, WebGPUBackend, StandardNodeLibrary } from 'three/webgpu';
import { float, min, shadow } from 'three/tsl';
import { WebGPUCoordinateSystem } from 'three';
import { GPUDisplay } from './display.js';
import { gpuSky } from './clouds.js';
import { streetMaterials } from './details.js';
import { hardwareAvailable } from '../renderer-policy.js';
import { setStreetLights } from './lamplight.js';
import { gpuGlass } from './window.js';

// Three r188 widens joint indices during WebGPU upload, after caching the
// vertex layout. Do it before the first draw so swapping only the LOD index
// doesn't rebuild every material on a rig. LODs share the attribute object.
export function prepareSkinIndices(meshes) {
  for (const mesh of meshes) {
    const joints=mesh.geometry.getAttribute('skinIndex');
    if (!joints || joints.normalized || joints.isInterleavedBufferAttribute) continue;
    if (joints.array instanceof Uint8Array || joints.array instanceof Uint16Array) {
      joints.array=new Uint32Array(joints.array);
    }
  }
}

export async function createGpu(canvas,report) {
  const adapter=await navigator.gpu?.requestAdapter();
  if(!hardwareAvailable(adapter))throw Error('Аппаратный WebGPU недоступен');
  const hardware=adapter.info??{};
  const maximumTexture=adapter.limits.maxTextureDimension2D;
  const device=await adapter.requestDevice({
    requiredLimits:{maxTextureDimension2D:maximumTexture},
    requiredFeatures:['float32-filterable','rg11b10ufloat-renderable','shader-f16','timestamp-query',
      'texture-compression-bc','texture-compression-etc2','texture-compression-astc']
      .filter(name=>adapter.features.has(name)),
  });
  const stats={vendor:hardware.vendor,architecture:hardware.architecture,maximumTexture,
    fallback:false,errors:[]};
  device.addEventListener('uncapturederror',event=>{
    event.preventDefault();
    if(stats.errors.length<6)stats.errors.push(event.error.message);
    report('render',event.error);
  });
  device.lost.then(info=>{if(info.reason!=='destroyed')report('lost',info)});
  // Use Three's WebGPU backend directly. WebGPURenderer would install a
  // second backend factory even when handed an explicit hardware device.
  const config={canvas,device,reversedDepthBuffer:true,alpha:false,
    antialias:false,powerPreference:'high-performance'};
  const renderer=new Renderer(new WebGPUBackend(config),config);
  renderer.library=new StandardNodeLibrary();
  renderer.isWebGPURenderer=true;
  await renderer.init();
  // Three configures the canvas lazily. Detect failures before starting any
  // of the street, texture or animation requests.
  if(!renderer.getContext())throw Error('WebGPU не может открыть холст');
  // A B01 frame can also be a timeline seek or a manual camera capture.
  // Drive Three's frame clock once per scene pose, independently of rAF.
  renderer.frameAutoUpdate=false;
  if(!renderer.backend.isWebGPUBackend || renderer.backend.device!==device) throw Error('Запрошен аппаратный WebGPU');
  renderer.toneMapping=0;
  const name=['WebGPU', [hardware.vendor,hardware.architecture].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  function prepare(world){
    if (world.geometryLod) prepareSkinIndices(world.skinnedMeshes);
    world.camera.coordinateSystem=WebGPUCoordinateSystem;
    // Use the same projection convention immediately, including the first
    // frame whose unjittered projection is saved for motion reprojection.
    world.camera._reversedDepth=renderer.reversedDepthBuffer;
    world.camera.updateProjectionMatrix();
    if(world.dynamicSun){
      world.sun.shadow.shadowNode=min(shadow(world.sun),shadow(world.dynamicSun));
      world.dynamicSun.shadow.shadowNode=float(1);
    }
    world.lanterns=setStreetLights(world);
    const mat=new Map();
    const street=streetMaterials(world,stats);
    world.driver.advance=street.advance;
    world.model.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const m=mesh.material;
      if(!mat.has(m)){
        let node;
        if(m.isShaderMaterial && m.uniforms.probeMap){
          node=gpuGlass(m,world.lanterns);
          stats.glass=(stats.glass??0)+1;
        }else node=street.prepare(mesh);
        mat.set(m,node);
      }
      mesh.material=mat.get(m);
    });
    stats.materials=mat.size;
  }
  async function warm(world){
    // WebGPU compiles pipelines lazily against the actual MRT and sample format.
    await world.tonePass?.ready;
  }
  return {
    id: 'webgpu', renderer, maximumTexture, stats, name, prepare, warm, report,
    compressedTiles: [...device.features].some(name=>name.startsWith('texture-compression-')),
    Display: GPUDisplay, sky: gpuSky, maxAnisotropy: renderer.getMaxAnisotropy(),
    waitForFrame: () => device.queue.onSubmittedWorkDone(),
  };
}
