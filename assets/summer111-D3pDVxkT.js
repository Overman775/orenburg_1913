import{$,D,Gt as e,Jt as y,Q as i,W as a,Z as o,or as s,pt as c,qt as l,t as u}from"./three-gpu-C01KXStG.js";import{d as t,h as f,m,s as n}from"./index-DQ7iGhH4.js";import{t as h}from"./screen-cSZ1sXEr.js";var g=`605658099a1f727c`,{sin:_,cos:v,PI:r}=Math,b=2*r,{clamp:x,smoothstep:S}=e,C=new s(0,1,0),w=f(0,1,0),T=f(1,0,0),E=new s,ee=[[[-8,-1,17],[-3,-8.3,15],[13,-6.2,12.3],[34,-1.7,7.1],[54,2.8,8.9],[72,7.9,14],[82,4,17],[81,-5.8,15],[66,-8,13.6],[45,-1.3,17.2],[28,4,17.5],[7,7.9,14.2]],[[86,2,16],[95,-7,15.4],[117,-8,15.2],[136,-1,17],[156,5,15],[170,3,18.3],[173,-6,19.8],[155,-8.4,15.2],[136,-3.1,10.1],[113,2.8,10.9],[98,7,14.3]],[[178,-2.2,18],[187,7.7,15.8],[211,3,10.3],[233,-2.7,6.9],[249,-3.5,9.6],[266,2,14.3],[271,7.2,18.2],[259,8.5,20],[235,3.2,15.2],[215,-5.2,13.8],[194,-8.4,15]]].map(function(e){let t=new $(e.map(e=>f(...e)),!0);t.arcLengthDivisions=420;let n=t.getLength(),r=new Float64Array(361);for(let e=1;e<r.length;e++){let i=t.getPointAt((e-.5)/360,E).y;r[e]=r[e-1]+n/360/Math.sqrt(141+7.3*(14-i))}let i=r[360];return(e,n)=>{let a=e-Math.floor(e/i)*i,o=0,s=360;for(;s-o>1;){let e=o+s>>1;a<r[e]?s=e:o=e}return t.getPointAt((o+(a-r[o])/(r[s]-r[o]))/360,n)}}),d=[[0,2.82,1,.09,.18,1.03],[0,2.48,1,-.48,1.16,.94],[0,12.62,1,.83,1.63,.97],[1,13.19,.984,.08,.14,1],[1,12.72,.984,.71,-.62,.946],[2,4.46,1.028,.11,.23,1],[2,3.91,1.028,-.56,1.12,.974],[2,12.22,1.028,.52,1.96,1.031]],O=d.length,k=[...t,...n].map(e=>f(...e)),A=new s,j=new s,M=new s,N=new s,P=new s,F=new s,I=new s;function L(){return{center:new s,matrix:new l,up:0,down:0,bank:0,speed:0}}function R(e,t,n,r,i,a){M.subVectors(j,A).multiplyScalar(.5/t),e.speed=M.length(),M.normalize();let o=M.x,s=M.z;return N.set(-s,0,o).normalize(),F.addVectors(j,A).addScaledVector(e.center,-2).multiplyScalar(1/(t*t)),e.bank=i*x(Math.atan2(F.dot(N),9.81),-1.08,1.08)+a,N.applyAxisAngle(M,e.bank),P.crossVectors(N,M),I.copy(M).negate(),e.matrix.makeBasis(N.multiplyScalar(n),P.multiplyScalar(n),I.multiplyScalar(n)).setPosition(e.center),e.up=Math.max(0,r),e.down=Math.max(0,-r),e}function z(e,t,n){let[r,i,a,o,s]=d[e],c=e*1.837;return ee[r](t*a+i+.175*_(t*.754+c),n),n.addScaledVector(w,o+.46*_(t*1.57+c)+.26*_(t*.73+1.45*c)).addScaledVector(C,s+.31*_(t*1.63+2.33*c)+.12*_(t*2.18+c))}function te(e,t,n=L()){let r=2.11*e;z(e,t,n.center),z(e,t-.067,A),z(e,t+.067,j);let i=(j.y-A.y)/.8,a=S(_(t*3.34+r)+.54*v(t*2.19-r)+i,-.15,.8),o=.098+.055*_(3.41*t+r)+(.07+.74*a)*_(b*(6.96+e*.106)*t+r+.5*v(t*2.29));return R(n,.067,d[e][5],o,.96,.045*_(2.44*t+r))}function B(e,t,n,r){let i=2.35*e+3.33*t,a=e<5||e===6,o=n*(2.74+.299*t)+i+1.27*_(n*1.43+i),s=.478+.122*v(n*3.683+i)+.119*_(1.62*n-i)+t*.052,c=.19+.241*v(n*2.035+i)+.104*v(n*4.768-i),l=_(o)*s,u;if(a)u=(e===1||e===3?-1:1)*(.628+.32*v(o)+.024*_(4.31*n));else if(u=-(.625+.265*v(o)),e===8){let e=l;l=-u,u=-e}return r.copy(k[e]).addScaledVector(T,l).addScaledVector(w,u),r.y-=.155+c+t*.831,r}function ne(e,t,n,r=L()){let i=e*1.274+t*7.258;B(e,t,n,r.center),B(e,t,n-.023,A),B(e,t,n+.023,j);let a=.16+.758*_(b*(8.93-.18*t+.047*e)*n+.67*_(n*6.69+i)+i);return R(r,.023,.84+.17*_(i)+.09*t,a,.59,.133*_(n*7.1+i))}var V=289.426,H=1.452,U=183.92-183,W=195.3073248492967,G=V/Math.round(V/1.601),K=[],re={},ie=1.65,ae=e=>Math.max(0,Math.min(1,e));function q(e){let t=Math.min(W,Math.max(0,e-U)),n=Math.min(t,W-t),r=1.493*(n<H?.5*(n-H/Math.PI*Math.sin(Math.PI*n/H)):n-H*.5);return t<W*.5?r:V-r}function J(e,t,n,r,i,a){let o=Math.min(e-U,W+U-e),s=.5-.5*Math.cos(Math.PI*ae(o/H)),c=K.length*37+111;K.push({sec:e,s:t,t:n,h:function(e,t){let n=t+.032*Math.sin(e*.531)+.072*Math.sin(e*.193),r=Math.min(Math.abs(n+2.247),Math.abs(n+.799),Math.abs(n-.783),Math.abs(n-2.211));return .038-.014*(t/3.211)**2+.0026*Math.sin(e*.784+n*.382)-.0081*Math.exp(-r*r/.054)}(t,n),kind:r,id:i,seed:c,weight:s*a*(.82+.18*Math.sin(c*6.231))})}for(let e=0;e<4;e++){let t=e%2==1,n=e<2?1:-1,r=(t?`hoof`:`foot`)+(n>0?`.L`:`.R`),i=[];for(let t=(.261+e*.25)*G;t<V-.027*G;t+=G)i.push(t);i.push(V);let a=0;for(let[o,s]of i.entries()){let i=o===0?[.209,.352,.527,.749][e]*G:s-.292*G;for(s===V&&(i=V-[.15,.094,.049,.022][e]*G);q(a/24)<i;)a++;J(a/24,269.626-s+(t?-.654:.756),-1.56+n*(t?.171:.17),`hoof`,r,t?1:.87)}}for(let[e,t,n]of[[`front`,1.888,.659],[`rear`,3.21,.689]])for(let r of[-1,1]){let i=(e===`front`?41:26)+r*9;for(let a=U+i*.013;a<U+W;a+=.28+.193*(1+Math.sin(++i*12.3781)))J(a,269.626-q(a)+t,-1.56+r*n,`wheel`,e+(r>0?`.L`:`.R`),e===`rear`?.76:.54)}K.sort((e,t)=>e.sec-t.sec);function oe(e,t=[]){let{seconds:n,opacity:r}=m(e,re);if(!r||n>201)return t.length=0,t;let i=0,a=K.length,o=0;for(;i<a;){let e=i+a>>>1;K[e].sec<n-ie?i=e+1:a=e}for(let e=i;e<K.length&&K[e].sec<=n;e++){let i=K[e],a=t[o]??(t[o]={});a.age=n-i.sec,a.seed=i.seed,a.s=i.s,a.t=i.t,a.h=i.h,a.kind=i.kind,a.id=i.id,a.weight=i.weight*r,o++}return t.length=o,t}var Y=64,X=12,Z=24,se=e=>`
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
${h(e)}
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
`,ce={morning:[.88,.544,.26],day:[.82,.614,.399],evening:[.427,.242,.116],night:[.047,.04,.043]},{smoothstep:Q}=e,le=f(1,0,0),ue=f(0,1,0);async function de(e){let t=await fetch(`./air111/wings.bin?v=`+g);if(!t.ok)throw Error(`Не загрузились летние модели`);let n=await new Response(t.body.pipeThrough(new DecompressionStream(`gzip`))).arrayBuffer(),{scene:r}=await e.parseAsync(n,``),i={};if(r.traverse(e=>{e.isMesh&&(i[e.userData.air111]=e.geometry)}),!i.moth||!i.swift)throw Error(`Неполный набор летних моделей`);return i}function p(e,t,n,r){let{position:s,color:l,normal:f}=n.attributes,[m,$]=n.morphAttributes.position,h=s.count,g=h*r,_=new i,v=new Uint16Array(n.index.count*r),b=n.index.count;for(let e=0;e<r;e++)for(let t=0;t<b;t++)v[e*b+t]=n.index.getX(t)+e*h;_.setIndex(new o(v,1));let x=new o(new Float32Array(3*g),3).setUsage(c),S=new o(new Float32Array(3*g),3).setUsage(c);_.setAttribute(`position`,x),_.setAttribute(`color`,S);let C=new u({vertexColors:!0,side:2});C.outputNode=a(D.rgb,2);let w=new y(_,C);w.name=t,w.frustumCulled=!1,w.visible=!1,e.add(w);let T=new Float32Array(h*15);for(let e=0;e<h;e++){let t=e*15;for(let n of[s,m,$,l,f])T[t++]=n.getX(e),T[t++]=n.getY(e),T[t++]=n.getZ(e)}let E=0;return{push:function(e,t,n,r,i){let a=e.matrix.elements,o=x.array,s=S.array,c=3*h*E++,l=t.x*a[0]+t.y*a[1]+t.z*a[2],u=t.x*a[4]+t.y*a[5]+t.z*a[6],D=t.x*a[8]+t.y*a[9]+t.z*a[10];for(let t=0;t<T.length;t+=15){let f=T[t]+e.up*T[t+3]+e.down*T[t+6],m=T[t+1]+e.up*T[t+4]+e.down*T[t+7],$=T[t+2]+e.up*T[t+5]+e.down*T[t+8];o[c]=a[0]*f+a[4]*m+a[8]*$+a[12],o[c+1]=a[1]*f+a[5]*m+a[9]*$+a[13],o[c+2]=a[2]*f+a[6]*m+a[10]*$+a[14];let h=.55+1.28*Math.max(0,l*T[t+12]+u*T[t+13]+D*T[t+14]);s[c]=n*h*T[t+9],s[c+1]=r*h*T[t+10],s[c+2]=i*h*T[t+11],c+=3}},finish:function(){let e=E;if(E=0,w.visible=e>0,e){_.setDrawRange(0,b*e);for(let t of[x,S])t.clearUpdateRanges(),t.addUpdateRange(0,3*h*e),t.needsUpdate=!0}return e}}}function et(e,t,n,r){let i=p(e.scene,`111 · Стрижи`,t.swift,O),a=p(e.scene,`111 · Мотыльки`,t.moth,17),o=L(),c=new s,l=new s,u=function(e,t){let n=e.renderer.backend.device,r=e.tonePass.settings.samples,i=`111 · Road dust and lantern air`,a=n.createShaderModule({label:i,code:se(r)}),o={operation:`add`,srcFactor:`one`,dstFactor:`one-minus-src-alpha`},c=n.createRenderPipeline({label:i,layout:`auto`,vertex:{module:a,entryPoint:`bounds`},fragment:{module:a,entryPoint:`scatter`,targets:[{format:`rgba16float`,writeMask:7,blend:{color:o,alpha:o}}]}}),l=new Float32Array(792),u=n.createBuffer({label:i,size:l.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),D=n.createSampler({addressModeU:`repeat`,addressModeV:`repeat`,addressModeW:`repeat`,magFilter:`linear`,minFilter:`linear`}),f=function(e){let t=new Uint8Array(32768),n=1913;for(let e=0;e<t.length;e++)n=Math.imul(n,1664525)+0x3c6ef35f>>>0,t[e]=n>>>24;let r=[32,32,32],i=e.createTexture({label:`111 · dust grain`,size:r,dimension:`3d`,format:`r8unorm`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});return e.queue.writeTexture({texture:i},t,{bytesPerRow:32,rowsPerImage:32},r),i.createView()}(n),m=new s,$=new s,h=[],g={dust:0,lights:0,hooves:0,wheels:0},_=0,v,y;function b(e,t,n,r,i,a,o,s,c,u){if(_>=Y||u<1e-4)return!1;$.copy(m).applyMatrix4(e.matrixWorldInverse);let D=e.projectionMatrix.elements,f=Math.max(t,n,r);if($.z>-e.near||Math.abs($.x)*D[0]>-$.z+f*(1+D[0])||Math.abs($.y)*D[5]>-$.z+f*(1+D[5]))return!1;let h=Z+X*_++;return l[h]=$.x,l[h+1]=$.y,l[h+2]=$.z,l[h+3]=a,l[h+4]=t,l[h+5]=n,l[h+6]=r,l[h+7]=i,l[h+8]=o,l[h+9]=s,l[h+10]=c,l[h+11]=u,!0}return{render:function(e,t,r,a,o,s){if(!_)return;r!==y&&(v=n.createBindGroup({label:i,layout:c.getBindGroupLayout(0),entries:[{buffer:u},r,f,D].map((e,t)=>({binding:t,resource:e}))}),y=r);let m=a.projectionMatrix.elements;l[0]=a.near,l[1]=a.far,l[2]=1/m[0],l[3]=1/m[5],l[4]=s?2*s.x/o.x:0,l[5]=s?2*s.y/o.y:0,l[6]=1/o.x,l[7]=1/o.y,a.matrixWorld.toArray(l,8),n.queue.writeBuffer(u,0,l,0,Z+_*X);let $=e.beginRenderPass({label:i,colorAttachments:[{view:t,loadOp:`load`,storeOp:`store`}]});$.setPipeline(c),$.setBindGroup(0,v),$.draw(6,_),$.end()},update:function(n,r,i,a){if(_=g.dust=g.lights=g.hooves=g.wheels=0,!n)return;let o=ce[a];if(e.streetLife?.active){oe(i,h);for(let e of h){let t=e.age,n=e.kind===`hoof`,i=e.seed,a=.93+.16*Math.sin(i*2.734);m.copy(le).multiplyScalar(e.s-.256*t).addScaledVector(ue,e.t+.157*t),m.y=e.h+.024+t*(n?.165:.1)*a;let s=r.position.distanceToSquared(m);if(s>1296)continue;let c=(n?.113:.079)+t*(n?.313:.214),l=(n?.065:.05)+t*(n?.181:.132),u=(n?.325:.214)*e.weight*Q(t,0,.055)*(1-Q(t,.095,1.62))/(1+.86*t)*(1-Q(s,324,1296))*Q(s,.04,.55);b(r,c*a,l,c*1.19,t,i%137,...o,u)&&(g.dust++,n?g.hooves++:g.wheels++)}}let s=a===`night`;if(s||a===`evening`)for(let e=0;e<t.length;e++){m.copy(t[e]);let n=r.position.distanceToSquared(m);if(n>2304)continue;let i=e<7&&e!==5?1.32:.87,a=(s?.066:.037)*(1-Q(n,625,2304))*Q(n,.36,2.25);b(r,i,i*1.09,i,-1,0,1,.562,.221,a)&&g.lights++}},stats:g}}(e,k),D=n.get(`summer`);if(D==null)try{D=r?.getItem(`b01:summer`)}catch{}let f={enabled:D==null?!matchMedia(`(prefers-reduced-motion: reduce)`).matches:D!==`0`,swifts:0,moths:0,air:u.stats};function m(e,t,n,r){c.copy(e).applyMatrix4(t.matrixWorldInverse);let i=t.projectionMatrix.elements;return c.z<n&&c.z>-r&&Math.abs(c.x)*i[0]<-c.z+n*i[0]*2&&Math.abs(c.y)*i[5]<-c.z+n*i[5]*2}return{stats:f,set:function(t){return f.enabled=!!t,e.optics?.reset(`summer`),f.enabled},update:function(e,t,n,r,s){let c=f.enabled&&s,D=n===`evening`||n===`night`;if(e.updateMatrixWorld(),c&&n!==`night`){let a=n===`day`?0:n===`morning`?.4:1;for(let n=0;n<O;n++)te(n,t,o),m(o.center,e,.27,109)&&i.push(o,r,1.22-.26*a,1.24-.49*a,1.3-.7*a)}if(c&&D)for(let r=0;r<k.length;r++){let i=k[r];if(!m(i,e,1.95,25))continue;let s=r<5||r===6?2:1;for(let c=0;c<s;c++){if(ne(r,c,t,o),!m(o.center,e,.05,23))continue;let s=l.subVectors(i,o.center).length(),u=(n===`night`?1.28:1.78)/(.61+s*s);a.push(o,l.normalize(),u,u*.745,u*.413)}}f.swifts=i.finish(),f.moths=a.finish(),u.update(c,e,t,n)},scatter:u.render}}export{de as loadWings111,et as makeSummer111};