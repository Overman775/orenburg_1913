import{Ar as e,Dt as t,E as n,Yn as s,ar as i}from"./three-bXVVCzvA.js";import{t as a}from"./HDRLoader-D6ga0oFl.js";import{i as o,r}from"./coordinates-nZuflmxK.js";import{C}from"./index-iGRfS1YO.js";import{n as l,t as u}from"./pane-edges-j-_mAhaT.js";var d=r(1,0,0),f=r(0,1,0),p=`
  #ifdef HAND_GLASS
    attribute vec4 edgeMetres;
    varying vec4 paneEdges;
  #endif
  varying vec3 panePosition;
  varying vec3 paneViewNormal;
  void main() {
    panePosition = (modelMatrix * vec4(position, 1.0)).xyz;
    paneViewNormal = normalize(normalMatrix * normal);
    #ifdef HAND_GLASS
      paneEdges = edgeMetres;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,m=`
  #ifdef HAND_GLASS
    uniform sampler2D grain;
    uniform float surfaceWear;
    varying vec4 paneEdges;
  #endif
  uniform sampler2D probeMap;
  uniform vec3 glassTint;
  uniform sampler2D alternateMap;
  uniform vec3 probePosition;
  uniform vec3 alternatePosition;
  uniform vec3 streetAlong;
  uniform vec3 streetAcross;
  uniform vec4 probePlane;
  uniform float gain;
  uniform float haze;
  uniform float reflectanceGain;
  uniform float absorption;
  uniform float splitS;
  uniform bool hasAlternate;
  uniform vec4 alternatePlane;
  uniform vec4 alternateOptical;
  varying vec3 panePosition;
  varying vec3 paneViewNormal;

  vec3 parallaxDirection(vec3 point, vec3 ray, vec3 origin, vec4 plane) {
    float distanceToHit = 150.0;
    bool valid = false;
    vec3 facadeNormal = plane.w == 1.0 ? streetAlong : streetAcross;
    float component = dot(ray, facadeNormal);
    if (plane.w < 2.0 && abs(component) > 0.0001) {
      float d = (plane.x - dot(point, facadeNormal)) / component;
      float height = point.y + d * ray.y;
      if (d > 0.01 && d < distanceToHit && height >= plane.z && height <= plane.y) {
        distanceToHit = d;
        valid = true;
      }
    }
    if (ray.y < -0.0001) {
      float d = (plane.z - point.y) / ray.y;
      if (d > 0.01 && d < distanceToHit) {
        distanceToHit = d;
        valid = true;
      }
    }
    return valid ? normalize(point + ray * distanceToHit - origin) : ray;
  }

  float paneFresnel(float cosine) {
    const float ior = 1.52;
    float transmitted = sqrt(max(0.0, 1.0 - (1.0 - cosine * cosine) / (ior * ior)));
    float s = (cosine - ior * transmitted) / (cosine + ior * transmitted);
    float p = (ior * cosine - transmitted) / (ior * cosine + transmitted);
    float interfaceReflection = 0.5 * (s * s + p * p);
    return 2.0 * interfaceReflection / (1.0 + interfaceReflection);
  }

  void main() {
    vec3 eye = normalize(cameraPosition - panePosition);
    vec3 normal = normalize(transpose(mat3(viewMatrix)) * paneViewNormal);
    if (dot(normal, eye) < 0.0) normal = -normal;
    bool useAlternate = hasAlternate && dot(panePosition, streetAlong) < splitS;
    vec3 origin = useAlternate ? alternatePosition : probePosition;
    vec4 plane = useAlternate ? alternatePlane : probePlane;
    vec4 optical = useAlternate ? alternateOptical : vec4(gain, haze, reflectanceGain, absorption);
    #ifdef HAND_GLASS
      vec3 axis = plane.w == 1.0 ? streetAcross : streetAlong;
      vec2 wall = vec2(dot(panePosition,axis),panePosition.y);
      float detail = (1.-smoothstep(6.,20.,length(cameraPosition-panePosition)))*surfaceWear;
      // Slightly irregular plate glass, fixed to each facade in metre space.
      vec2 ripple = vec2(
        texture2D(grain,wall*vec2(3.7,1.2)/128.).r,
        texture2D(grain,wall*vec2(1.1,3.8)/128.+.5).r
      )-.5;
      normal = normalize(normal + (axis*ripple.x + vec3(0.,ripple.y,0.))*.009*detail);
      float fibres = texture2D(grain,wall*vec2(1.51,.13)).r;
      float stain = texture2D(grain,wall*vec2(.127,.081)).r;
      float lowerEdge = exp(-paneEdges.z*20.);
      float frame = exp(-min(min(paneEdges.x,paneEdges.y),min(paneEdges.z,paneEdges.w))*36.);
      float dust = detail * ((lowerEdge*.066+frame*.117)*(.13+stain*.68+fibres*.42)
        + .019*smoothstep(.4,.94,stain)*(.32+fibres));
      // Dust settles in the corners below the reach of a wiping cloth.
      float sideEdge = exp(-min(paneEdges.x,paneEdges.y)*12.);
      float corner = sideEdge*exp(-paneEdges.z*6.);
      dust += detail * (corner*.115 + sideEdge*.031) * (.2+stain*.8+fibres*.44);
    #endif
    vec3 ray = parallaxDirection(panePosition, reflect(-eye, normal), origin, plane);
    float u = 0.5 + atan(dot(ray, streetAcross), dot(ray, streetAlong)) / 6.28318530718;
    float v = 0.5 + asin(clamp(ray.y, -1.0, 1.0)) / 3.14159265359;
    vec3 reflection = (useAlternate ? texture2D(alternateMap, vec2(u, v)).rgb : texture2D(probeMap, vec2(u, v)).rgb) * optical.x;
    float fresnel = min(0.98, paneFresnel(clamp(dot(normal, eye), 0.0, 1.0)) * optical.z);
    float scatter = optical.y * (1.0 - fresnel);
    #ifdef HAND_GLASS
      scatter += dust * (1.0-fresnel);
      reflection *= 1.0-dust*.74;
    #endif
    float alpha = min(0.99, fresnel + scatter + optical.w * (1.0 - fresnel));
    vec3 veiling = vec3(0.12, 0.15, 0.15);
    #ifdef HAND_GLASS
      veiling = mix(veiling,vec3(.27,.236,.175),smoothstep(.0,.064,dust));
    #endif
    gl_FragColor = vec4(glassTint * (reflection * fresnel + veiling * scatter) / max(alpha, 0.001), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;function h(n,s){let i=n.geometry.getAttribute(`normal`);if(!i)return!1;let a=new t().getNormalMatrix(n.matrixWorld),o=new e,r=!1,C=!1;for(let e=0;e<i.count;e++){o.fromBufferAttribute(i,e).applyNormalMatrix(a);let t=o.dot(s);if(r||=t>.55,C||=t<-.55,r&&C)return!0}return!1}function g(e){let t=Number.isFinite(e.facadeS),n=Number.isFinite(e.facadeT);return[t?e.facadeS:n?e.facadeT:0,e.facadeTop??15,e.groundZ??0,t?1:n?0:2]}function _(t,n,s,a,o,C,l,u){let[h,_,v]=t.stz,y=a?{...t,...t.tuned}:t,b=o?a?{...o,...o.tuned}:o:y,x=new i({name:`B01.Glass probe ${t.id}`,defines:l?{HAND_GLASS:1}:{},transparent:!0,depthWrite:!1,toneMapped:!0,side:s,vertexShader:p,fragmentShader:m,uniforms:{...l&&{grain:{value:l},surfaceWear:{value:u}},probeMap:{value:n},probePosition:{value:r(h,_,v)},glassTint:{value:new e(1,1,1)},streetAlong:{value:d},streetAcross:{value:f},probePlane:{value:g(y)},gain:{value:y.gain??1},haze:{value:y.haze??.015},reflectanceGain:{value:y.reflectanceGain??1},absorption:{value:y.absorption??0},hasAlternate:{value:!!o},splitS:{value:t.splitS??0},alternateMap:{value:C??n},alternatePosition:{value:r(...o?.stz??t.stz)},alternatePlane:{value:g(b)},alternateOptical:{value:[b.gain??1,b.haze??.015,b.reflectanceGain??1,b.absorption??0]}}});return x.forceSinglePass=!0,x}async function v(e,t,i,a){let o=[],r=new Map,C=new Map,l,u=e=>{l=e;for(let t of C.values())t.reject(e);C.clear()};try{for(let e=0;e<a;e++){let e=new Worker(new URL(new URL(`reflections.worker-ozIyYFjm.js`,import.meta.url).href,``+import.meta.url),{type:`module`});o.push(e),e.onerror=e=>u(Error(e.message||`Не запустился декодер HDR`)),e.onmessage=({data:{index:e,image:t,error:n}})=>{let s=C.get(e);if(s){if(C.delete(e),n)return s.reject(Error(n));s.resolve(t)}}}return await Promise.all(i.map(async(t,i)=>{let u=e.resolveURL(new URL(t.file,document.baseURI).href),d=await fetch(u,{credentials:`same-origin`});if(!d.ok)throw Error(`${t.file} — HTTP ${d.status}`);let f=await d.arrayBuffer();if(l)throw l;let{width:p,height:m,data:h,type:g,colorSpace:_,minFilter:v,magFilter:y,generateMipmaps:b,flipY:x}=await new Promise((e,t)=>{C.set(i,{resolve:e,reject:t}),o[i%a].postMessage({index:i,bytes:f},[f])}),S=new n(h,p,m);Object.assign(S,{type:g,colorSpace:_,minFilter:v,magFilter:y,generateMipmaps:b,flipY:x,wrapS:s}),S.needsUpdate=!0,r.set(t.id,S)})),r}catch(e){throw u(e),e}finally{for(let e of o)e.terminate()}}async function y(e,t,n,i=0){if(i&&typeof Worker==`function`&&n.length>1)try{return await v(e,t,n,Math.max(1,Math.min(3,i,navigator.hardwareConcurrency-1||1)))}catch(e){console.warn(`Загружаю отражения в основном потоке`,e)}let o=new a(e),r=new Map;return await Promise.all(n.map(async e=>{let t=await o.loadAsync(new URL(e.file,document.baseURI).href);t.wrapS=s,r.set(e.id,t)})),r}async function b(t,n,s,i,a,r,p,m=0){if(a.schema!==1||a.axes!==`b01-stz-equirect`||!Array.isArray(a.probes))throw Error(`Некорректный файл проб стекла`);let g=new Map,v=new Map(a.probes.map(e=>[e.id,e])),b=[],x=new Set,S=Object.fromEntries(a.probes.map(({id:e})=>[e,0]));t.updateWorldMatrix(!0,!0),t.traverseVisible(t=>{if(!t.isMesh||t.isInstancedMesh||t.isSkinnedMesh||t.material?.name!==`B01.Glass`)return;t.geometry.computeBoundingBox();let s=t.geometry.boundingBox.getCenter(new e).applyMatrix4(t.matrixWorld),i=function(e,t,n){let{s,t:i}=o(t.x,-t.z),a=null,r=1/0;for(let o of e){let[e,C]=o.stz;if(o.passports&&!o.passports.includes(n.passportId)||o.nodes&&!o.nodes.includes(n.stableId)||Math.abs(s-e)>o.radiusS||Math.abs(i-C)>o.radiusT||t.y>o.maxHeight)continue;let l=Math.hypot(s-e,i-C);l<r&&(a=o,r=l)}return a}(a.probes,s,C(t,n.byNode??{}));i&&(b.push({node:t,probe:i}),S[i.id]++,x.add(i.id),v.has(i.alternate)&&(x.add(i.alternate),S[i.alternate]++))});let c=p||await y(s,i,[...x].map(e=>v.get(e))),w=m>0?l():null;for(let{node:e,probe:t}of b){w&&!e.geometry.hasAttribute(`edgeMetres`)&&e.geometry.setAttribute(`edgeMetres`,u(e.geometry));let n=h(e,Number.isFinite(t.facadeS)?d:f)?0:2,s=`${t.id}:${n}`;g.has(s)||g.set(s,_(t,c.get(t.id),n,r,v.get(t.alternate),c.get(t.alternate),w,m)),e.material=g.get(s)}return S}export{b as applyGlassProbes,y as loadGlassTextures};