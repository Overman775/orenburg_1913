import { BufferAttribute, Matrix3, Matrix4, Vector3 } from 'three';

function smooth(a, b, v) {
  const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// C1 ramp with a near-linear centre to spread the hip and shoulder motion.
function blend(a, b, v) {
  const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return (u < .18 ? u * u / .36 : u > .82 ? .82 - (1 - u) ** 2 / .36 : u - .09) / .82;
}

function envelope(x, y, z, front, weights) {
  let leg, arm, lower;
  if (front) {
    // Keep the throat and poll, and blend into the original neck envelope.
    const collar = smooth(-.479, -1.075, y - .24 * (z - 1.428));
    const rise = smooth(1.18, 1.415, z);
    const neck = rise + smooth(-.654, -.91, y) * (1 - rise);
    const low = blend(.781, .631, z);
    const side = blend(.001, .224, x);
    const socket = blend(.094, .588, -y) * smooth(.963, .648, -y);
    const shoulder = side * socket * smooth(1.393, .878, z);
    const forearm = low * smooth(.17, .50, -y) * smooth(.005, .066, x);
    leg = forearm + (1 - forearm) * shoulder;
    arm = smooth(1.18, .905, z);
    lower = smooth(.905, .659, z);
    // Up to four influences. Where the neck contributes, the radius is out of range.
    const throat = neck * collar * (1 - leg);
    const radius = leg * arm * lower;
    weights[0] = leg * (1 - arm);
    weights[1] = leg * arm * (1 - lower);
    weights[2] = Math.max(radius, throat);
    weights[3] = Number(throat > radius);
  } else {
    // The inside of the thigh separates lower down. Taper towards the groin
    // as well as the belly to keep the underside off the hock.
    const low = blend(.787, .63, z);
    const side = blend(.001, .222, x);
    const hip = blend(0, .493, y) * smooth(1.526, 1.214, z);
    const hock = low * blend(.22, .536, y) * smooth(.002, .041, x);
    leg = hock + (1 - hock) * side * hip;
    arm = smooth(1.34, .995, z);
    lower = smooth(.930, .655, z - .187 * (y - .55));
    weights[0] = leg * (1 - arm);
    weights[1] = leg * arm * (1 - lower);
    weights[2] = leg * arm * lower;
    weights[3] = 0;
  }
}

// The default skin normal follows only the weighted rotations. Around the
// shoulders the translation changes rapidly across the surface too. Store
// the spatial gradients of the three independent weights (rest coordinates).
// For f(p) = sum w_i(p) M_i p, the remaining Jacobian is
// sum ((M_i-M_0) p) outer grad(w_i), since the four weights add up to one.
function skinGradients(geometry, local) {
  const { position } = geometry.attributes;
  const gradients = ['Y','Z','W'].map(key => {
    const attr = new BufferAttribute(new Int16Array(position.count*3), 3, true);
    geometry.setAttribute('bayGrad'+key, attr);
    return attr;
  });
  const basis = new Matrix3().setFromMatrix4(local).transpose();
  const lo = new Float64Array(4), hi = new Float64Array(4);
  const g = [new Vector3(), new Vector3(), new Vector3()];
  return (i, x, y, z) => {
    const fade = smooth(.63,.704,z)*smooth(1.412,1.29,z)*smooth(-.967,-.832,y);
    if (fade === 0) return;
    const h = .014;
    for (let k=0; k<3; k++) {
      const dx = k===0?h:0, dy = k===2?-h:0, dz = k===1?h:0;
      envelope(Math.abs(x-dx), y-dy, z-dz, y<0, lo);
      envelope(Math.abs(x+dx), y+dy, z+dz, y<0, hi);
      for (let j=0; j<3; j++) g[j].setComponent(k, (hi[j]-lo[j])*fade/(24*h));
    }
    for (let j=0; j<3; j++) {
      const v = g[j].applyMatrix3(basis).clampScalar(-1,1);
      gradients[j].setXYZ(i,v.x,v.y,v.z);
    }
  };
}

function shadeHide(material) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = function(shader,renderer) {
    before.call(this,shader,renderer);
    shader.vertexShader = 'attribute vec3 bayGradY, bayGradZ, bayGradW;\n' +
      shader.vertexShader.replace('#include <skinnormal_vertex>', `
        #include <skinnormal_vertex>
        #ifdef USE_SKINNING
          vec3 change = abs(bayGradY)+abs(bayGradZ)+abs(bayGradW);
          if (dot(change,change) > 1.e-8) {
            vec4 p0 = bindMatrix * vec4(position,1.);
            mat3 D = mat3(skinMatrix) + 12. * mat3(bindMatrixInverse) * (
              outerProduct(((boneMatY-boneMatX)*p0).xyz,bayGradY) +
              outerProduct(((boneMatZ-boneMatX)*p0).xyz,bayGradZ) +
              outerProduct(((boneMatW-boneMatX)*p0).xyz,bayGradW));
            mat3 cof = mat3(cross(D[1],D[2]),cross(D[2],D[0]),cross(D[0],D[1]));
            vec3 adjusted = cof * normal;
            if (dot(adjusted,objectNormal) > .01) {
              objectNormal = normalize(mix(normalize(objectNormal),normalize(adjusted),.82));
            }
          }
        #endif`);
  };
  material.customProgramCacheKey = () => key + ':mare-light';
  material.needsUpdate = true;
}

// The v093 hide is one continuous surface (including the insides of the legs).
// A bone chosen by side alone tears the sternum in two on opposite steps.
// Compute a smooth anatomic envelope once in the original mare's rest frame.
// Shared position samples across UV seams therefore receive identical weights.
export function fitHorseSkin(meshes, motion) {
  const path = motion?.worldBindings.find(({ track }) => track.node === 'Cast_Equipage.Path');
  if (!path) return 0;
  const local = path.track.matrixAt(motion.motion.referenceFrame, new Matrix4()).invert();
  const rest = new Vector3();
  let changed = 0;
  for (const mesh of meshes) {
    if (mesh.material?.name !== 'ACT.Bay') continue;
    const { position, skinWeight, skinIndex } = mesh.geometry.attributes;
    const bone = Object.fromEntries(mesh.skeleton.bones.map((b, i) => [b.userData.name ?? b.name, i]));
    if (bone.suspension == null || bone['humerus.L'] == null || bone['femur.R'] == null) continue;
    const sides = ['.R', '.L'].map(side => ['blade', 'humerus', 'radius', 'ilium', 'femur', 'tibia'].map(k => bone[k + side]));
    const gradient = skinGradients(mesh.geometry, local);
    const weights = new Float64Array(4);
    shadeHide(mesh.material);
    for (let i = 0; i < position.count; i++) {
      rest.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(local);
      const x = Math.abs(rest.x), y = -rest.z, z = rest.y;
      if (z < .63 || y < -.97 || (y < 0 && z > 1.42)) continue;
      const limb = sides[Number(rest.x > 0)];
      const k = y < 0 ? 0 : 3;
      envelope(x,y,z,y<0,weights);
      const [a,b,c,throat] = weights;
      skinIndex.setXYZW(i, bone.suspension, limb[k], limb[k+1], throat ? bone.withers : limb[k+2]);
      skinWeight.setXYZW(i, Math.max(0,1-a-b-c), a,b,c);
      gradient(i,rest.x,y,z);
      changed++;
    }
    skinIndex.needsUpdate = skinWeight.needsUpdate = true;
  }
  return changed;
}
