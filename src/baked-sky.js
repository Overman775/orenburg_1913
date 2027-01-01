import { LinearFilter, TextureLoader } from 'three';

// Blender's Cycles diffuse receivers in street metres. Rows 0..48 sample
// upwards from the street and the other two bands face the street axis.
// File rows are already in increasing local t (no Y flip). Raw linear RGB.
export async function readSkyField(manager, small) {
  const name = small ? 'sky-small' : 'sky';
  const map = await new TextureLoader(manager).loadAsync('./light116/' + name + '.webp');
  map.name = 'Cycles · B01 · ' + name;
  map.flipY = false;
  map.generateMipmaps = false;
  map.minFilter = map.magFilter = LinearFilter;
  return map;
}

export const fieldGLSL = /*glsl*/ `
  uniform sampler2D b01SkyField;
  vec3 skyVisibility(vec3 p) {
    float side = abs(p.y);
    float ground = 1. - smoothstep(.25, 1.35, p.z);
    float row = mix((p.y < 0. ? 48. : 68.) + clamp(p.z-.19, .28, 19.72),
      clamp(p.y + 24., .28, 47.72), ground);
    float fit = smoothstep(-24., -18., p.x)*(1.-smoothstep(271., 280., p.x))
      *(1. - smoothstep(18., 23., side))*(1.-smoothstep(15.,20.,p.z));
    float amount = mix(.46*smoothstep(8.,11.,side),.57,ground);
    vec3 value = texture2D(b01SkyField, vec2((p.x+24.)/304.,row/88.)).rgb;
    return mix(vec3(1.),value,fit*amount);
  }
`;
