import { BufferAttribute, MathUtils } from 'three';

// The export is still in shop coordinates here. After batching the original
// +Z (outward) and the two bands of high/low awnings are no longer available.
function canvasWeights(geometry) {
  const pos = geometry.attributes.position;
  const ranges = [0,1].map(() => ({minY:Infinity,minZ:Infinity,maxZ:-Infinity}));
  for (let i=0; i<pos.count; i++) {
    const zone = ranges[+(pos.getY(i) > 5)];
    zone.minY = Math.min(zone.minY, pos.getY(i));
    zone.minZ = Math.min(zone.minZ, pos.getZ(i));
    zone.maxZ = Math.max(zone.maxZ, pos.getZ(i));
  }
  const mask = new Uint8Array(pos.count * 2);
  for (let i=0; i<pos.count; i++) {
    const {minY,minZ,maxZ} = ranges[+(pos.getY(i) > 5)];
    const v = (pos.getZ(i) - minZ) / (maxZ - minZ);
    // Small background blocks and the two attachment rails stay rigid.
    if (maxZ - minZ < 1.15) continue;
    mask[2*i] = Math.round(255 * MathUtils.smoothstep(1 - Math.abs(2*v-1),.10,.88));
    if (v > .96) mask[2*i+1] = Math.round(255 * (1 - MathUtils.smoothstep(pos.getY(i)-minY,0,.105)));
  }
  geometry.setAttribute('sail', new BufferAttribute(mask, 2, true));
}

// Timashev_D35 is a combined mesh. Use the dimensions from shops.hanging_clock,
// including the two thin planes of real hands, not the shop or painted lettering.
function dialMask(geometry, material) {
  const pos = geometry.attributes.position;
  const coord = new Float32Array(pos.count*4);
  let marked = 0;
  for (let i=0; i<pos.count; i++) {
    const x = pos.getX(i)-11.982, y = pos.getY(i)-3.675, t = .976-pos.getZ(i);
    const d = Math.abs(x);
    if (d > .206) continue;
    const rim = Math.hypot(y,t) < .615;
    const stem = Math.abs(t)<.112 && y>-.71 && y<.881 && d<.111;
    const brace = y>.51 && y<.88 && Math.abs(t)<.70 && d<.019 && material==='B01.Iron';
    if (!rim && !stem && !brace) continue;
    let part = 1;
    if (material === 'B01.Iron' && d>.174) part = d<.183 ? 2 : 3;
    coord.set([x,y,t,part],i*4);
    marked++;
  }
  if (marked) geometry.setAttribute('dial',new BufferAttribute(coord,4));
  return marked;
}

export function prepareStreetWind(model) {
  const cloth = new Set();
  const stats = {awnings:0,dialParts:0,dialVertices:0};
  model.traverse(node => {
    if (!node.isMesh || !node.material?.isMeshStandardMaterial) return;
    const {geometry,material} = node;
    if (material.name === 'B01.Canvas') {
      if (!cloth.has(geometry)) {
        cloth.add(geometry);
        canvasWeights(geometry);
      }
      if (geometry.attributes.position.count>48) stats.awnings++;
    } else if (node.parent?.userData.stableId === 'Timashev_D35'
        && /^B01\.(Walnut|Bronze|Brass|BrassWorn|Plate_dials|Iron)$/.test(material.name)) {
      const marked = dialMask(geometry, material.name);
      if (!marked) return;
      stats.dialParts++;
      stats.dialVertices += marked;
      const copy = material.clone();
      copy.onBeforeCompile = material.onBeforeCompile;
      copy.customProgramCacheKey = material.customProgramCacheKey;
      copy.userData.shopClock = true;
      node.material = copy;
    }
  });
  return stats;
}
