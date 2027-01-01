import{Ar as C,F,Ot as v,Tt as e,f as i,kt as a,l as o,u as s}from"./three-bXVVCzvA.js";import{D as c,W,t as u}from"./three-gpu-CzM80Obd.js";import{r as d}from"./coordinates-nZuflmxK.js";import{_ as t,d as p,f,m,p as g,u as _,x as n}from"./index-B-k0MuzE.js";import{t as y}from"./screen-cSZ1sXEr.js";var b=`605658099a1f727c`,{sin:x,cos:S,PI:r}=Math,w=2*r,{clamp:T,smoothstep:E}=e,D=new C(0,1,0),O=d(0,1,0),k=d(1,0,0),A=new C,j=[[[-8,-1,17],[-3,-8.3,15],[13,-6.2,12.3],[34,-1.7,7.1],[54,2.8,8.9],[72,7.9,14],[82,4,17],[81,-5.8,15],[66,-8,13.6],[45,-1.3,17.2],[28,4,17.5],[7,7.9,14.2]],[[86,2,16],[95,-7,15.4],[117,-8,15.2],[136,-1,17],[156,5,15],[170,3,18.3],[173,-6,19.8],[155,-8.4,15.2],[136,-3.1,10.1],[113,2.8,10.9],[98,7,14.3]],[[178,-2.2,18],[187,7.7,15.8],[211,3,10.3],[233,-2.7,6.9],[249,-3.5,9.6],[266,2,14.3],[271,7.2,18.2],[259,8.5,20],[235,3.2,15.2],[215,-5.2,13.8],[194,-8.4,15]]].map(function(e){let t=new i(e.map(e=>d(...e)),!0);t.arcLengthDivisions=420;let n=t.getLength(),r=new Float64Array(361);for(let e=1;e<r.length;e++){let i=t.getPointAt((e-.5)/360,A).y;r[e]=r[e-1]+n/360/Math.sqrt(141+7.3*(14-i))}let a=r[360];return(e,n)=>{let i=e-Math.floor(e/a)*a,o=0,s=360;for(;s-o>1;){let e=o+s>>1;i<r[e]?s=e:o=e}return t.getPointAt((o+(i-r[o])/(r[s]-r[o]))/360,n)}}),M=[[0,2.82,1,.09,.18,1.03],[0,2.48,1,-.48,1.16,.94],[0,12.62,1,.83,1.63,.97],[1,13.19,.984,.08,.14,1],[1,12.72,.984,.71,-.62,.946],[2,4.46,1.028,.11,.23,1],[2,3.91,1.028,-.56,1.12,.974],[2,12.22,1.028,.52,1.96,1.031]],N=M.length,P=[...n,...t].map(e=>d(...e)),h=new C,I=new C,L=new C,R=new C,z=new C,B=new C,V=new C;function H(){return{center:new C,matrix:new v,up:0,down:0,bank:0,speed:0}}function U(e,t,n,r,i,a){L.subVectors(I,h).multiplyScalar(.5/t),e.speed=L.length(),L.normalize();let o=L.x,s=L.z;return R.set(-s,0,o).normalize(),B.addVectors(I,h).addScaledVector(e.center,-2).multiplyScalar(1/(t*t)),e.bank=i*T(Math.atan2(B.dot(R),9.81),-1.08,1.08)+a,R.applyAxisAngle(L,e.bank),z.crossVectors(R,L),V.copy(L).negate(),e.matrix.makeBasis(R.multiplyScalar(n),z.multiplyScalar(n),V.multiplyScalar(n)).setPosition(e.center),e.up=Math.max(0,r),e.down=Math.max(0,-r),e}function l(e,t,n){let[r,i,a,o,s]=M[e],c=e*1.837;return j[r](t*a+i+.175*x(t*.754+c),n),n.addScaledVector(O,o+.46*x(t*1.57+c)+.26*x(t*.73+1.45*c)).addScaledVector(D,s+.31*x(t*1.63+2.33*c)+.12*x(t*2.18+c))}function G(e,t,n=H()){let r=2.11*e;l(e,t,n.center),l(e,t-.067,h),l(e,t+.067,I);let i=(I.y-h.y)/.8,a=E(x(t*3.34+r)+.54*S(t*2.19-r)+i,-.15,.8),o=.098+.055*x(3.41*t+r)+(.07+.74*a)*x(w*(6.96+e*.106)*t+r+.5*S(t*2.29));return U(n,.067,M[e][5],o,.96,.045*x(2.44*t+r))}function K(e,t,n,r){let i=2.35*e+3.33*t,a=e<5||e===6,o=n*(2.74+.299*t)+i+1.27*x(n*1.43+i),s=.478+.122*S(n*3.683+i)+.119*x(1.62*n-i)+t*.052,c=.19+.241*S(n*2.035+i)+.104*S(n*4.768-i),W=x(o)*s,u;if(a)u=(e===1||e===3?-1:1)*(.628+.32*S(o)+.024*x(4.31*n));else if(u=-(.625+.265*S(o)),e===8){let e=W;W=-u,u=-e}return r.copy(P[e]).addScaledVector(k,W).addScaledVector(O,u),r.y-=.155+c+t*.831,r}function ee(e,t,n,r=H()){let i=e*1.274+t*7.258;K(e,t,n,r.center),K(e,t,n-.023,h),K(e,t,n+.023,I);let a=.16+.758*x(w*(8.93-.18*t+.047*e)*n+.67*x(n*6.69+i)+i);return U(r,.023,.84+.17*x(i)+.09*t,a,.59,.133*x(n*7.1+i))}var q=[],te={},ne=1.65;function J(e,t,n,r,i,a){let o=p(e).speed,s=r===`hoof`&&!o?.13:Math.min(1,o/1.5),c=q.length*37+111;q.push({sec:e,s:t,t:n,h:function(e,t){let n=t+.032*Math.sin(e*.531)+.072*Math.sin(e*.193),r=Math.min(Math.abs(n+2.247),Math.abs(n+.799),Math.abs(n-.783),Math.abs(n-2.211));return .038-.014*(t/3.211)**2+.0026*Math.sin(e*.784+n*.382)-.0081*Math.exp(-r*r/.054)}(t,n),kind:r,id:i,seed:c,weight:s*a*(.82+.18*Math.sin(c*6.231))})}for(let{id:e,s:t,t:n,sec:r}of f)J(r,t,n,`hoof`,e,e.startsWith(`hoof`)?1:.87);for(let[e,t,n]of[[`front`,1.888,.659],[`rear`,3.21,.689]])for(let r of[-1,1]){let i=(e===`front`?41:26)+r*9;for(let a=i*.013;a<m;a+=.28+.193*(1+Math.sin(++i*12.3781))){let{speed:i,s:o}=p(a);i<.055||J(a,o+t,_+r*n,`wheel`,e+(r>0?`.L`:`.R`),e===`rear`?.76:.54)}}q.sort((e,t)=>e.sec-t.sec);function re(e,t=[]){let{seconds:n,opacity:r}=g(e,te);if(!r||n>m-3)return t.length=0,t;let i=0,a=q.length,o=0;for(;i<a;){let e=i+a>>>1;q[e].sec<n-ne?i=e+1:a=e}for(let e=i;e<q.length&&q[e].sec<=n;e++){let i=q[e],a=t[o]??(t[o]={});a.age=n-i.sec,a.seed=i.seed,a.s=i.s,a.t=i.t,a.h=i.h,a.kind=i.kind,a.id=i.id,a.weight=i.weight*r,o++}return t.length=o,t}var Y=64,X=12,Z=24,ie=e=>`
struct Cloud {
  center:vec4f,
  size:vec4f,
  tint:vec4f,
}
struct Field {
  view:vec4f,
  shift:vec4f,
  eye:mat4x4f,
  clouds:array<Cloud,${Y}>,
}
@group(0) @binding(0) var<uniform> p:Field;
${y(e)}
@group(0) @binding(2) var grain:texture_3d<f32>;
@group(0) @binding(3) var linear:sampler;
struct Out {
  @builtin(position) position:vec4f,
  @location(0) @interpolate(flat) id:u32,
}
@vertex fn bounds(@builtin(vertex_index) vert:u32,@builtin(instance_index) i:u32)->Out{
  let c=p.clouds[i];
  let q=array<vec2f,6>(vec2f(-1.,-1.),vec2f(1.,-1.),vec2f(-1.,1.),
        vec2f(-1.,1.),vec2f(1.,-1.),vec2f(1.,1.));
  let depthZ=max(.02,-c.center.z);
  let r=max(c.size.x,max(c.size.y,c.size.z));
  let mid=c.center.xy/depthZ;
  let extent=r*(1.+abs(mid))/max(.018,depthZ-r);
  let ndc=(mid+q[vert]*extent)/p.view.zw+p.shift.xy;
  return Out(vec4f(ndc,0.,1.),i);
}
fn density(uvw:vec3f)->f32{
  let drift=textureSampleLevel(grain,linear,uvw*.140,0.).r;
  let grains=textureSampleLevel(grain,linear,uvw*.357+drift*.036,0.).r;
  return max(.03,drift*1.92+grains*.91-.45);
}
@fragment fn scatter(o:Out)->@location(0) vec4f{
  let c=p.clouds[o.id];
  let screen=(o.position.xy*p.shift.zw*2.-1.)*vec2f(1.,-1.)-p.shift.xy;
  let ray=vec3f(screen*p.view.zw,-1.);
  let dir=(p.eye*vec4f(ray,0.)).xyz/c.size.xyz;
  let start=(p.eye*vec4f(-c.center.xyz,0.)).xyz/c.size.xyz;
  let inv=inverseSqrt(dot(dir,dir));
  let u=dir*inv;
  let plane=-dot(start,u);
  let axis=start+u*plane;
  let radius2=dot(axis,axis);
  if(radius2>=1.){discard;}
  let delta=sqrt(1.-radius2);
  let surface=linearDepth(textureLoad(depth,vec2i(o.position.xy),0));
  let lo=max(-delta,p.view.x/inv-plane);
  let hi=min(delta,surface/inv-plane);
  if(hi<=lo){discard;}
  let mid=(lo+hi)*.5;
  let span=(hi-lo)*.5;
  let falloff=span*exp(-3.25*(radius2+mid*mid))*pow(1.-radius2,1.26);
  if(c.size.w<0.){
    // Local light scatter, additive so it never dims the opal glass.
    return vec4f(c.tint.rgb*falloff*c.tint.a,0.);
  }
  let q=axis+u*mid+vec3f(c.center.w,.21*c.center.w-c.size.w*.47,.7*c.center.w);
  let a=density(q-u*span*.36);
  let b=density(q+u*span*.36);
  let amount=clamp(c.tint.a*falloff*(.5*a+.5*b),0.,.45);
  return vec4f(c.tint.rgb*amount,amount);
}
`,ae={morning:[.88,.544,.26],day:[.82,.614,.399],evening:[.427,.242,.116],night:[.047,.04,.043]},{smoothstep:Q}=e,oe=d(1,0,0),se=d(0,1,0);async function ce(e){let t=await fetch(`./air111/wings.bin?v=`+b);if(!t.ok)throw Error(`Не загрузились летние модели`);let n=await new Response(t.body.pipeThrough(new DecompressionStream(`gzip`))).arrayBuffer(),{scene:r}=await e.parseAsync(n,``),i={};if(r.traverse(e=>{e.isMesh&&(i[e.userData.air111]=e.geometry)}),!i.moth||!i.swift)throw Error(`Неполный набор летних моделей`);return i}function $(e,t,n,r){let{position:i,color:d,normal:p}=n.attributes,[f,m]=n.morphAttributes.position,g=i.count,_=g*r,v=new s,y=new Uint16Array(n.index.count*r),b=n.index.count;for(let e=0;e<r;e++)for(let t=0;t<b;t++)y[e*b+t]=n.index.getX(t)+e*g;v.setIndex(new o(y,1));let x=new o(new Float32Array(3*_),3).setUsage(F),S=new o(new Float32Array(3*_),3).setUsage(F);v.setAttribute(`position`,x),v.setAttribute(`color`,S);let C=new u({vertexColors:!0,side:2});C.outputNode=W(c.rgb,2);let w=new a(v,C);w.name=t,w.frustumCulled=!1,w.visible=!1,e.add(w);let T=new Float32Array(g*15);for(let e=0;e<g;e++){let t=e*15;for(let n of[i,f,m,d,p])T[t++]=n.getX(e),T[t++]=n.getY(e),T[t++]=n.getZ(e)}let E=0;return{push:function(e,t,n,r,i){let a=e.matrix.elements,o=x.array,s=S.array,c=3*g*E++,W=t.x*a[0]+t.y*a[1]+t.z*a[2],u=t.x*a[4]+t.y*a[5]+t.z*a[6],d=t.x*a[8]+t.y*a[9]+t.z*a[10];for(let t=0;t<T.length;t+=15){let F=T[t]+e.up*T[t+3]+e.down*T[t+6],p=T[t+1]+e.up*T[t+4]+e.down*T[t+7],f=T[t+2]+e.up*T[t+5]+e.down*T[t+8];o[c]=a[0]*F+a[4]*p+a[8]*f+a[12],o[c+1]=a[1]*F+a[5]*p+a[9]*f+a[13],o[c+2]=a[2]*F+a[6]*p+a[10]*f+a[14];let m=.55+1.28*Math.max(0,W*T[t+12]+u*T[t+13]+d*T[t+14]);s[c]=n*m*T[t+9],s[c+1]=r*m*T[t+10],s[c+2]=i*m*T[t+11],c+=3}},finish:function(){let e=E;if(E=0,w.visible=e>0,e){v.setDrawRange(0,b*e);for(let t of[x,S])t.clearUpdateRanges(),t.addUpdateRange(0,3*g*e),t.needsUpdate=!0}return e}}}function le(e,t,n,r){let i=$(e.scene,`111 · Стрижи`,t.swift,N),a=$(e.scene,`111 · Мотыльки`,t.moth,17),o=H(),s=new C,c=new C,W=function(e,t){let n=e.renderer.backend.device,r=`111 · Road dust and lantern air`,i={operation:`add`,srcFactor:`one`,dstFactor:`one-minus-src-alpha`},a=new Map,o=new Float32Array(792),s=n.createBuffer({label:r,size:o.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),c=n.createSampler({addressModeU:`repeat`,addressModeV:`repeat`,addressModeW:`repeat`,magFilter:`linear`,minFilter:`linear`}),W=function(e){let t=new Uint8Array(32768),n=1913;for(let e=0;e<t.length;e++)n=Math.imul(n,1664525)+0x3c6ef35f>>>0,t[e]=n>>>24;let r=[32,32,32],i=e.createTexture({label:`111 · dust grain`,size:r,dimension:`3d`,format:`r8unorm`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});return e.queue.writeTexture({texture:i},t,{bytesPerRow:32,rowsPerImage:32},r),i.createView()}(n),u=new C,d=new C,F=[],p={dust:0,lights:0,hooves:0,wheels:0},f=0,m,g;function _(e,t,n,r,i,a,s,c,W,F){if(f>=Y||F<1e-4)return!1;d.copy(u).applyMatrix4(e.matrixWorldInverse);let p=e.projectionMatrix.elements,m=Math.max(t,n,r);if(d.z>-e.near||Math.abs(d.x)*p[0]>-d.z+m*(1+p[0])||Math.abs(d.y)*p[5]>-d.z+m*(1+p[5]))return!1;let g=Z+X*f++;return o[g]=d.x,o[g+1]=d.y,o[g+2]=d.z,o[g+3]=a,o[g+4]=t,o[g+5]=n,o[g+6]=r,o[g+7]=i,o[g+8]=s,o[g+9]=c,o[g+10]=W,o[g+11]=F,!0}return{render:function(t,u,d,F,p,_){if(!f)return;let v=function(e){if(!a.has(e)){let t=n.createShaderModule({label:r,code:ie(e)});a.set(e,n.createRenderPipeline({label:r,layout:`auto`,vertex:{module:t,entryPoint:`bounds`},fragment:{module:t,entryPoint:`scatter`,targets:[{format:`rgba16float`,writeMask:7,blend:{color:i,alpha:i}}]}}))}return a.get(e)}(e.tonePass.settings.samples);d!==g&&(m=n.createBindGroup({label:r,layout:v.getBindGroupLayout(0),entries:[{buffer:s},d,W,c].map((e,t)=>({binding:t,resource:e}))}),g=d);let y=F.projectionMatrix.elements;o[0]=F.near,o[1]=F.far,o[2]=1/y[0],o[3]=1/y[5],o[4]=_?2*_.x/p.x:0,o[5]=_?2*_.y/p.y:0,o[6]=1/p.x,o[7]=1/p.y,F.matrixWorld.toArray(o,8),n.queue.writeBuffer(s,0,o,0,Z+f*X);let b=t.beginRenderPass({label:r,colorAttachments:[{view:u,loadOp:`load`,storeOp:`store`}]});b.setPipeline(v),b.setBindGroup(0,m),b.draw(6,f),b.end()},update:function(n,r,i,a){if(f=p.dust=p.lights=p.hooves=p.wheels=0,!n)return;let o=ae[a];if(e.streetLife?.active){re(i,F);for(let e of F){let t=e.age,n=e.kind===`hoof`,i=e.seed,a=.93+.16*Math.sin(i*2.734);u.copy(oe).multiplyScalar(e.s-.256*t).addScaledVector(se,e.t+.157*t),u.y=e.h+.024+t*(n?.165:.1)*a;let s=r.position.distanceToSquared(u);if(s>1296)continue;let c=(n?.113:.079)+t*(n?.313:.214),W=(n?.065:.05)+t*(n?.181:.132),d=(n?.325:.214)*e.weight*Q(t,0,.055)*(1-Q(t,.095,1.62))/(1+.86*t)*(1-Q(s,324,1296))*Q(s,.04,.55);_(r,c*a,W,c*1.19,t,i%137,...o,d)&&(p.dust++,n?p.hooves++:p.wheels++)}}let s=a===`night`;if(s||a===`evening`)for(let e=0;e<t.length;e++){u.copy(t[e]);let n=r.position.distanceToSquared(u);if(n>2304)continue;let i=e<7&&e!==5?1.32:.87,a=(s?.066:.037)*(1-Q(n,625,2304))*Q(n,.36,2.25);_(r,i,i*1.09,i,-1,0,1,.562,.221,a)&&p.lights++}},stats:p}}(e,P),u=n.get(`summer`);if(u==null)try{u=r?.getItem(`b01:summer`)}catch{}let d={enabled:u==null?!matchMedia(`(prefers-reduced-motion: reduce)`).matches:u!==`0`,swifts:0,moths:0,air:W.stats};function F(e,t,n,r){s.copy(e).applyMatrix4(t.matrixWorldInverse);let i=t.projectionMatrix.elements;return s.z<n&&s.z>-r&&Math.abs(s.x)*i[0]<-s.z+n*i[0]*2&&Math.abs(s.y)*i[5]<-s.z+n*i[5]*2}return{stats:d,set:function(t){return d.enabled=!!t,e.optics?.reset(`summer`),d.enabled},update:function(e,t,n,r,s){let u=d.enabled&&s,p=n===`evening`||n===`night`;if(e.updateMatrixWorld(),u&&n!==`night`){let a=n===`day`?0:n===`morning`?.4:1;for(let n=0;n<N;n++)G(n,t,o),F(o.center,e,.27,109)&&i.push(o,r,1.22-.26*a,1.24-.49*a,1.3-.7*a)}if(u&&p)for(let r=0;r<P.length;r++){let i=P[r];if(!F(i,e,1.95,25))continue;let s=r<5||r===6?2:1;for(let W=0;W<s;W++){if(ee(r,W,t,o),!F(o.center,e,.05,23))continue;let s=c.subVectors(i,o.center).length(),u=(n===`night`?1.28:1.78)/(.61+s*s);a.push(o,c.normalize(),u,u*.745,u*.413)}}d.swifts=i.finish(),d.moths=a.finish(),W.update(u,e,t,n)},scatter:W.render}}export{ce as loadWings111,le as makeSummer111};