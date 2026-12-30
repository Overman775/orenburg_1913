import{Kn as e,Kt as t,ct as n,or as r,zn as i}from"./three-gpu-C01KXStG.js";import{t as a}from"./HDRLoader-DRyoWnrR.js";import{b,p,y}from"./index-DYHCKldb.js";import{n as l,t as u}from"./pane-edges-CG4cIJAu.js";var d=y(1,0,0),f=y(0,1,0),s=`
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
    gl_FragColor = vec4((reflection * fresnel + veiling * scatter) / max(alpha, 0.001), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;function h(e,n){let i=e.geometry.getAttribute(`normal`);if(!i)return!1;let a=new t().getNormalMatrix(e.matrixWorld),b=new r,p=!1,y=!1;for(let e=0;e<i.count;e++){b.fromBufferAttribute(i,e).applyNormalMatrix(a);let t=b.dot(n);if(p||=t>.55,y||=t<-.55,p&&y)return!0}return!1}function g(e){let t=Number.isFinite(e.facadeS),n=Number.isFinite(e.facadeT);return[t?e.facadeS:n?e.facadeT:0,e.facadeTop??15,e.groundZ??0,t?1:n?0:2]}function _(t,n,r,i,a,b,p,l){let[u,h,_]=t.stz,v=i?{...t,...t.tuned}:t,c=a?i?{...a,...a.tuned}:a:v,o=new e({name:`B01.Glass probe ${t.id}`,defines:p?{HAND_GLASS:1}:{},transparent:!0,depthWrite:!1,toneMapped:!0,side:r,vertexShader:s,fragmentShader:m,uniforms:{...p&&{grain:{value:p},surfaceWear:{value:l}},probeMap:{value:n},probePosition:{value:y(u,h,_)},streetAlong:{value:d},streetAcross:{value:f},probePlane:{value:g(v)},gain:{value:v.gain??1},haze:{value:v.haze??.015},reflectanceGain:{value:v.reflectanceGain??1},absorption:{value:v.absorption??0},hasAlternate:{value:!!a},splitS:{value:t.splitS??0},alternateMap:{value:b??n},alternatePosition:{value:y(...a?.stz??t.stz)},alternatePlane:{value:g(c)},alternateOptical:{value:[c.gain??1,c.haze??.015,c.reflectanceGain??1,c.absorption??0]}}});return o.forceSinglePass=!0,o}async function v(e,t,r,a){let b=[],p=new Map,y=new Map,l,u=e=>{l=e;for(let t of y.values())t.reject(e);y.clear()};try{for(let e=0;e<a;e++){let e=new Worker(new URL(new URL(`reflections.worker-ozIyYFjm.js`,import.meta.url).href,``+import.meta.url),{type:`module`});b.push(e),e.onerror=e=>u(Error(e.message||`Не запустился декодер HDR`)),e.onmessage=({data:{index:e,image:t,error:n}})=>{let r=y.get(e);if(r){if(y.delete(e),n)return r.reject(Error(n));r.resolve(t)}}}return await Promise.all(r.map(async(t,r)=>{let u=e.resolveURL(new URL(t.file,document.baseURI).href),d=await fetch(u,{credentials:`same-origin`});if(!d.ok)throw Error(`${t.file} — HTTP ${d.status}`);let f=await d.arrayBuffer();if(l)throw l;let{width:s,height:m,data:h,type:g,colorSpace:_,minFilter:v,magFilter:c,generateMipmaps:o,flipY:x}=await new Promise((e,t)=>{y.set(r,{resolve:e,reject:t}),b[r%a].postMessage({index:r,bytes:f},[f])}),S=new n(h,s,m);Object.assign(S,{type:g,colorSpace:_,minFilter:v,magFilter:c,generateMipmaps:o,flipY:x,wrapS:i}),S.needsUpdate=!0,p.set(t.id,S)})),p}catch(e){throw u(e),e}finally{for(let e of b)e.terminate()}}async function c(e,t,n,r=0){if(r&&typeof Worker==`function`&&n.length>1)try{return await v(e,t,n,Math.max(1,Math.min(3,r,navigator.hardwareConcurrency-1||1)))}catch(e){console.warn(`Загружаю отражения в основном потоке`,e)}let b=new a(e),p=new Map;return await Promise.all(n.map(async e=>{let t=await b.loadAsync(new URL(e.file,document.baseURI).href);t.wrapS=i,p.set(e.id,t)})),p}async function o(e,t,n,i,a,y,s,m=0){if(a.schema!==1||a.axes!==`b01-stz-equirect`||!Array.isArray(a.probes))throw Error(`Некорректный файл проб стекла`);let g=new Map,v=new Map(a.probes.map(e=>[e.id,e])),o=[],x=new Set,S=Object.fromEntries(a.probes.map(({id:e})=>[e,0]));e.updateWorldMatrix(!0,!0),e.traverseVisible(e=>{if(!e.isMesh||e.isInstancedMesh||e.isSkinnedMesh||e.material?.name!==`B01.Glass`)return;e.geometry.computeBoundingBox();let n=e.geometry.boundingBox.getCenter(new r).applyMatrix4(e.matrixWorld),i=function(e,t,n){let{s:r,t:i}=b(t.x,-t.z),a=null,p=1/0;for(let b of e){let[e,y]=b.stz;if(b.passports&&!b.passports.includes(n.passportId)||b.nodes&&!b.nodes.includes(n.stableId)||Math.abs(r-e)>b.radiusS||Math.abs(i-y)>b.radiusT||t.y>b.maxHeight)continue;let l=Math.hypot(r-e,i-y);l<p&&(a=b,p=l)}return a}(a.probes,n,p(e,t.byNode??{}));i&&(o.push({node:e,probe:i}),S[i.id]++,x.add(i.id),v.has(i.alternate)&&(x.add(i.alternate),S[i.alternate]++))});let C=s||await c(n,i,[...x].map(e=>v.get(e))),w=m>0?l():null;for(let{node:e,probe:t}of o){w&&!e.geometry.hasAttribute(`edgeMetres`)&&e.geometry.setAttribute(`edgeMetres`,u(e.geometry));let n=h(e,Number.isFinite(t.facadeS)?d:f)?0:2,r=`${t.id}:${n}`;g.has(r)||g.set(r,_(t,C.get(t.id),n,y,v.get(t.alternate),C.get(t.alternate),w,m)),e.material=g.get(r)}return S}export{o as applyGlassProbes,c as loadGlassTextures};