function e(e,t,n,r=`rgba16float`,i=`resolve`){let a=e.createShaderModule({label:t,code:`
@vertex fn fullscreen(@builtin(vertex_index) v:u32)->@builtin(position) vec4f {
  return vec4f(f32((v<<1u)&2u)*2.-1.,f32(v&2u)*2.-1.,0.,1.);
}
`+n}),o=e.createRenderPipeline({label:t,layout:`auto`,vertex:{module:a,entryPoint:`fullscreen`},fragment:{module:a,entryPoint:i,targets:[{format:r}]}}),s=a.getCompilationInfo().then(e=>{for(let n of e.messages)if(n.type===`error`)throw Error(t+` WGSL `+n.lineNum+` `+n.message)}),c;function l(...n){return e.createBindGroup({label:t,layout:o.getBindGroupLayout(0),entries:n.map((e,t)=>({binding:t,resource:e}))})}return{ready:s,bindings:l,bind(...e){c=l(...e)},draw(e,n,r=c){let i=e.beginRenderPass({label:t,colorAttachments:[{view:n,loadOp:`clear`,storeOp:`store`,clearValue:[0,0,0,0]}]});i.setPipeline(o),i.setBindGroup(0,r),i.draw(3),i.end()}}}function t(e,t,n,r,i=`rgba16float`){let a=e.createTexture({label:t,size:[Math.ceil(n),Math.ceil(r)],format:i,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});return{view:a.createView(),dispose:()=>a.destroy()}}function n(e,t=1){return`
@group(0) @binding(${t}) var depth:texture_depth_${e?`multisampled_`:``}2d;
fn linearDepth(d:f32)->f32 {
  return p.view.x*p.view.y / (p.view.x + d*(p.view.y-p.view.x));
}
`}export{e as n,t as r,n as t};