import { Data3DTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three';

// The cloud deck is traced once, in a hemisphere that follows the horizon.
// The walk reads just one small texture and computes the light from the sun.
export function makeNoise() {
  const n = 64;
  const data = new Uint8Array(n ** 3);
  let v = 19130812;
  for (let i = 0; i < data.length; i++) {
    v ^= v << 13;
    v ^= v >>> 17;
    v ^= v << 5;
    data[i] = v >>> 24;
  }
  const texture = new Data3DTexture(data,n,n,n);
  texture.format = RedFormat;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapR = texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
