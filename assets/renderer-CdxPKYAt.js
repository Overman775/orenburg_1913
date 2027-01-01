import{n as e}from"./three-gl-BMlSJTc7.js";import{Ar as t,E as d,Yt as r,ar as i,gt as a,jr as o,kt as s}from"./three-bXVVCzvA.js";import{r as c}from"./coordinates-nZuflmxK.js";import{S,b,n,v,x,y}from"./index-B-k0MuzE.js";import{t as h}from"./summer-sky-B1gMbAgj.js";var g=c(1,0,0),_=e=>`
  uniform float b01Power;
  uniform sampler2D b01Windows;
  uniform vec4 b01Lamps[${e}];

  vec3 b01Street(vec3 v) {
    const vec2 axis = vec2(${g.x}, ${g.z});
    return vec3(dot(v.xz, axis), dot(v.xz, vec2(-axis.y, axis.x)), v.y);
  }

  vec3 b01Light(vec3 point, vec3 n, vec3 base, float kind) {
    vec3 light = vec3(0.);
    if (b01Power > .001) {
      vec4 lamp = vec4(0.);
      float d = 220.;
      for (int j = 0; j < ${e}; j++) {
        vec3 v = b01Lamps[j].xyz - point;
        float r = dot(v,v);
        if (r < d) {
          d = r;
          lamp = vec4(v, b01Lamps[j].w);
        }
      }
      float reach = lamp.w < .4 ? 67. : 220.;
      float fade = max(0., 1. - (d/reach)*(d/reach));
      float cosine = max(0., dot(n, lamp.xyz)) * inversesqrt(max(.0001, d));
      light = base * vec3(1., .641, .327) * (cosine * fade * fade * lamp.w * 52. / (d + .89));

      vec2 uv = (point.xy - vec2(${v.s}., ${v.t}.)) / vec2(${v.length}., ${2*v.width}.);
      uv.y += .5 * step(4.46, point.z);
      vec4 room = texture2D(b01Windows, uv);
      float power = room.a * smoothstep(0., .58, abs(point.z - 4.46)) * (1. - smoothstep(8.2, 9.9, point.z));
      vec3 delta = vec3((room.xy * 255. - 128.) / 15., room.z * 12.75 - point.z);
      float q = dot(delta, delta);
      cosine = max(0., dot(n, delta)) * inversesqrt(max(.0001, q));
      light += base * vec3(1., .533, .21) * (cosine * power * 6.6 / (q + 1.64));

      if (kind > .5 && kind < 1.5) {
        light += vec3(8.9, 5.31, 2.01) * (1. - smoothstep(.26, .32, sqrt(d)));
      } else if (kind >= 1.5) {
        float spread = mix(1., .32, smoothstep(.1, 2.75, sqrt(q)));
        light += vec3(1., .472, .153) * power * spread * (kind < 2.5 ? 1.34 : .56);
      }
    }
    return light * b01Power;
  }
`;function f(e,t,d,r){let i=e.onBeforeCompile,a=e.customProgramCacheKey(),o=t?`vB01Surface.z`:y(e.name).toFixed(1);e.onBeforeCompile=function(e,t){i.call(this,e,t),Object.assign(e.uniforms,d),e.fragmentShader=r+e.fragmentShader.replace(`#include <lights_fragment_end>`,`
      ${d.b01SkyField?`irradiance *= skyVisibility(b01Street(cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition));`:``}
      #include <lights_fragment_end>
      mat3 toWorld = transpose(mat3(viewMatrix));
      totalEmissiveRadiance += b01Light(b01Street(cameraPosition - toWorld * vViewPosition),
        b01Street(toWorld * normal), material.diffuseColor * (1. - material.metalness) * RECIPROCAL_PI, ${o});
    `)},e.customProgramCacheKey=()=>`${a}:gl-light:${o}`}var m=`
varying vec3 direction;
void main() {
  vec3 view = (inverse(projectionMatrix) * vec4(position.xy, 0.5, 1.0)).xyz;
  direction = view * mat3(viewMatrix);
  #ifdef USE_REVERSED_DEPTH_BUFFER
    gl_Position = vec4(position.xy, 0.0, 1.0);
  #else
    gl_Position = vec4(position.xy, 1.0, 1.0);
  #endif
}`,u=`
varying vec3 direction;
uniform vec3 sun;
uniform float seconds, coverage;
uniform vec4 hour;
uniform sampler3D volume;

// Sample a single sloping slice through the same seeded field as WebGPU.
// A second sample toward the light shades the leading edges of the clouds.
float field(vec3 p) {
  return .53 * texture(volume, p/64.).r
       + .30 * texture(volume, (p*2.07+5.5)/64.).r
       + .17 * texture(volume, (p*4.2+21.)/64.).r;
}
void main() {
  vec3 ray = normalize(direction);
  float up = max(0.,ray.y);
  float toward = clamp(dot(ray,sun),0.,1.);
  float rim = pow(toward,3.);
  float wash = pow(toward,13.);
  float haze = exp(-up*6.4);
  float r = length(ray-sun);
  float aa = max(.55*fwidth(r),.0001);
  float radius = mix(.00464,.0056,hour.z);
  float disc = 1.-smoothstep(max(0.,radius-aa),radius+aa,r);
  vec3 sky, shade, bright, edge;
  if (hour.z > .5) {
    sky = mix(vec3(.0035,.007,.021),vec3(.046,.066,.114),exp(-up*4.))
      + vec3(.022,.015,.011)*haze + vec3(.048,.075,.115)*wash;
    vec2 grid = ray.xz/(1.+up)*183.;
    float pixel = clamp(length(fwidth(grid))*.46,.039,.34);
    vec3 q = fract(floor(grid.xyx)*vec3(.1031,.103,.0973));
    q += dot(q,q.yzx+33.33);
    vec3 seed = fract((q.xxy+q.yzz)*q.zyx);
    float radial = length(fract(grid)-(.19+.62*seed.yz));
    float size = .011+.049*pow(seed.y,5.);
    float star = step(.957,seed.x)*(1.-smoothstep(0.,size+pixel,radial))*size/pixel;
    sky += vec3(.56,.71,.98)*star*smoothstep(.046,.32,up)*(1.-wash);
    sky += vec3(.82,.91,1.)*(3.24*disc+.131*exp(-r*36.)+.061*exp(-r*7.));
    shade = vec3(.013,.021,.046);
    bright = vec3(.061,.079,.121)+vec3(.034,.062,.10)*rim;
    edge = vec3(.034,.062,.10);
  } else {
    if (hour.x > .5) {
      sky = mix(vec3(.05,.204,.521),vec3(.67,1.035,1.42),exp(-up*2.9))
        + vec3(.74,.53,.32)*haze + vec3(1.,.66,.31)*(.32*rim+.99*wash)*(.38+.62*haze);
      shade = vec3(.46,.616,.84);
      bright = vec3(3.45,2.95,2.33);
      edge = vec3(2.2,1.38,.84);
    } else if (hour.y > .5) {
      sky = mix(vec3(.033,.087,.277),vec3(.50,.442,.654),exp(-up*3.34))
        + vec3(.42,.22,.086)*haze + vec3(1.,.35,.092)*(.84*rim+1.4*wash)*exp(-up*2.);
      shade = vec3(.215,.217,.384)+vec3(.38,.106,.028)*rim;
      bright = vec3(1.38,.843,.625)+vec3(1.02,.446,.128)*rim;
      edge = vec3(2.,.78,.275);
    } else {
      vec3 blue = mix(vec3(.13,.51,1.22),vec3(.038,.16,.56),pow(up,.58));
      sky = mix(blue,vec3(1.90,2.14,2.35),exp(-up*6.2))
        + vec3(1.,.86,.68)*(.52*pow(toward,5.)+.65*pow(toward,24.));
      shade = vec3(.64,.84,1.16);
      bright = vec3(4.32,4.22,4.06);
      edge = vec3(2.65,2.4,2.);
    }
    vec3 daylight = mix(vec3(1.,.83,.58),vec3(1.,.52,.194),hour.y+.4*hour.x);
    sky += daylight*(32.*disc+2.7*exp(-r*17.)+.65*exp(-r*4.));
  }
  vec3 drift = normalize(ray+vec3(.00068,0.,-.00036)*seconds*up);
  vec3 p = drift*vec3(2.25,3.8,2.25)*1.10/(max(0.,drift.y)+.07)+vec3(29.62,5.32,7.28);
  float shape = field(p);
  float detail = .162*texture(volume,p*(8.3/64.)).r+.092*texture(volume,p*(17.1/64.)).r;
  float density = shape+detail-.127-(.735-.225*coverage);
  float opacity = smoothstep(-.065,.125,density)*smoothstep(.014,.16,up);
  float light = clamp(.53+(shape-field(p+sun*.29))*2.9-.75*density,0.,1.);
  sky = mix(sky,mix(shade,bright,light)+edge*(1.-opacity)*wash,opacity);
  vec3 ground = mix(vec3(.39,.34,.28)*(1.-hour.y*.4),vec3(.011,.014,.026),hour.z);
  gl_FragColor = vec4(mix(sky,ground,smoothstep(.003,.09,-ray.y)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;function p(e,t,d){let a={volume:{value:h()},sun:{value:t.clone()},seconds:{value:0},hour:{value:new o(0,0,0,0)},coverage:{value:d}},c=new i({uniforms:a,vertexShader:m,fragmentShader:u,depthWrite:!1}),S=new s(new r(2,2),c);return S.name=`Летнее небо`,S.frustumCulled=!1,S.renderOrder=5e3,S.raycast=()=>{},{mesh:S,relight(e,t,d){a.sun.value.copy(e),a.hour.value.fromArray(t),a.coverage.value=d},update(e,t){a.seconds.value=e,a.sun.value.copy(t)},dispose(){a.volume.value.dispose(),S.geometry.dispose(),c.dispose()}}}async function l(r,i){let o=r.getContext(`webgl2`,{alpha:!1,antialias:!0,powerPreference:`high-performance`});if(!o||o.isContextLost())throw Error(`WebGL 2 недоступен`);let s=new e({canvas:r,context:o}),c=Math.min(s.capabilities.maxTextureSize,o.getParameter(o.MAX_RENDERBUFFER_SIZE)),v={maximumTexture:c,fallback:!0,errors:[]};return r.addEventListener(`webglcontextlost`,e=>{i(`lost`,Error(e.statusMessage||`Потерян контекст WebGL 2`))},{once:!0}),s.debug.onShaderError=(e,t,d,r)=>{let a=[e.getProgramInfoLog(t),e.getShaderInfoLog(d),e.getShaderInfoLog(r)].filter(Boolean).join(`
`)||`Ошибка шейдера WebGL 2`;v.errors.length<6&&v.errors.push(a),i(`render`,Error(a))},{id:`webgl2`,maxAnisotropy:s.capabilities.getMaxAnisotropy(),compressedTiles:[`WEBGL_compressed_texture_astc`,`WEBGL_compressed_texture_etc`,`EXT_texture_compression_bptc`,`WEBGL_compressed_texture_s3tc`].some(e=>s.extensions.has(e)),renderer:s,maximumTexture:c,stats:v,name:`WebGL 2`,report:i,sky:p,prepare(e){!o.getExtension(`EXT_color_buffer_float`)&&!o.getExtension(`EXT_color_buffer_half_float`)&&(e.scene.environment=null),function(e,r){e.profile.stablePrograms&&(r.layoutVariants=function(e){let t=new Map,d=0;return e.traverse(e=>{let r=e.material;if(!e.isMesh||e.isSkinnedMesh||!e.layers.isEnabled(0)||!r.isMeshStandardMaterial||r.transparent||!r.name.startsWith(`B01.`))return;let{tangent:i,color:a}=e.geometry.attributes,o=+!!e.isInstancedMesh|(i&&(r.normalMap||r.anisotropy>0)?2:0)|(r.vertexColors&&a?.itemSize===4?4:0),s=t.get(r);if(s||(s=new Map([[o,r]]),t.set(r,s)),!s.has(o)){let e=r.clone();e.onBeforeCompile=r.onBeforeCompile,e.customProgramCacheKey=r.customProgramCacheKey,s.set(o,e),d++}e.material=s.get(o)}),d}(e.model));let i=new t(1,1,1),{windows:o=[],meshes:s=0}=e.openings??{},c=e.front109?b:x,v=_(c.length)+(e.skyField?n:``),y={value:0},h;if(e.openings){let{data:t,width:r,height:i}=S(o),s=new d(t,r,i);s.minFilter=s.magFilter=a,s.needsUpdate=!0,h={...e.skyField&&{b01SkyField:{value:e.skyField}},b01Power:y,b01Lamps:{value:new Float32Array(c.flat())},b01Windows:{value:s}}}let g=new Set;r.glass=0,e.model.traverse(e=>{if(e.isMesh)for(let t of[].concat(e.material))g.has(t)||(g.add(t),t.uniforms?.glassTint?(t.uniforms.glassTint.value=i,r.glass++):h&&t.isMeshStandardMaterial&&f(t,e.geometry.hasAttribute(`b01Surface`),h,v))}),r.materials=g.size;let m=o.filter(e=>e.level).length;e.lanterns={stats:{fixtures:c.length,glass:s,upper:m,lower:o.length-m},set(e){y.value=e.sky[3],i.fromArray(e.glass)}}}(e,v)},warm(e){return s.compileAsync(e.scene,e.camera)}}}export{l as createGl};