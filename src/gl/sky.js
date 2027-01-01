import { Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import { makeNoise } from '../summer-sky.js';

// Reconstruct the viewing ray at the four corners. The sky follows rotation
// only, and runs after opaque geometry so covered pixels can fail depth early.
const vertexShader = `
varying vec3 direction;
void main() {
  vec3 view = (inverse(projectionMatrix) * vec4(position.xy, 0.5, 1.0)).xyz;
  direction = view * mat3(viewMatrix);
  #ifdef USE_REVERSED_DEPTH_BUFFER
    gl_Position = vec4(position.xy, 0.0, 1.0);
  #else
    gl_Position = vec4(position.xy, 1.0, 1.0);
  #endif
}`;

const fragmentShader = `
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
}`;

export function glSky(_renderer, direction, coverage) {
  const uniforms = {
    volume: { value: makeNoise() },
    sun: { value: direction.clone() },
    seconds: { value: 0 },
    hour: { value: new Vector4(0, 0, 0, 0) },
    coverage: { value: coverage },
  };
  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthWrite: false });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.name = 'Летнее небо';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5000;
  mesh.raycast = () => {};
  return {
    mesh,
    relight(sun, look, cover) {
      uniforms.sun.value.copy(sun);
      uniforms.hour.value.fromArray(look);
      uniforms.coverage.value = cover;
    },
    update(time, sun) {
      uniforms.seconds.value = time;
      uniforms.sun.value.copy(sun);
    },
    dispose() {
      uniforms.volume.value.dispose();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
