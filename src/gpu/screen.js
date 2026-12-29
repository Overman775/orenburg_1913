// Native WebGPU passes consume Three's existing HDR and depth attachments on
// the same device/queue. No intermediate copies to the CPU or canvas textures.
export const vertex = /* wgsl */ `
@vertex fn fullscreen(@builtin(vertex_index) v:u32)->@builtin(position) vec4f {
  return vec4f(f32((v<<1u)&2u)*2.-1.,f32(v&2u)*2.-1.,0.,1.);
}
`;

export function screenPass(device,label,code,format='rgba16float',entryPoint='resolve'){
  const module=device.createShaderModule({label,code:vertex+code});
  const pipeline=device.createRenderPipeline({
    label,layout:'auto',vertex:{module,entryPoint:'fullscreen'},fragment:{module,entryPoint,targets:[{format}]}
  });
  const ready=module.getCompilationInfo().then(result=>{
    for(const msg of result.messages)if(msg.type==='error')throw Error(label+' WGSL '+msg.lineNum+' '+msg.message);
  });
  let group;
  function bindings(...resources){
    return device.createBindGroup({label,layout:pipeline.getBindGroupLayout(0),
      entries:resources.map((resource,binding)=>({binding,resource}))});
  }
  return {
    ready,bindings,
    bind(...resources){group=bindings(...resources)},
    draw(encoder,view,set=group){
      const pass=encoder.beginRenderPass({label,colorAttachments:[{view,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]});
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,set);
      pass.draw(3);
      pass.end();
    },
  };
}

export function target(device,label,width,height,format='rgba16float'){
  const texture=device.createTexture({label,size:[Math.ceil(width),Math.ceil(height)],format,
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
  return {view:texture.createView(),dispose:()=>texture.destroy()};
}

export function projection(samples,slot=1){
  return `
@group(0) @binding(${slot}) var depth:texture_depth_${samples?'multisampled_':''}2d;
fn linearDepth(d:f32)->f32 {
  return p.view.x*p.view.y / (p.view.x + d*(p.view.y-p.view.x));
}
`;
}
