import { MathUtils, Vector3 } from 'three';

function assertXYZ(xyz, label) {
  if (!Array.isArray(xyz) || xyz.length !== 3 || !xyz.every(Number.isFinite)) {
    throw new Error(`Ожидались три координаты ${label}`);
  }
}

// Blender uses native Z-up coordinates. glTF mesh data has been converted by the exporter.
export function fromBlender(xyz, label = '') {
  assertXYZ(xyz, label);
  const [east, north, up] = xyz;
  return new Vector3(east, up, -north);
}

export function toBlender({ x, y, z }) {
  return [x, -z, y];
}

export function solarGeometry({ azimuth, elevation }) {
  if (!Number.isFinite(azimuth) || !Number.isFinite(elevation) || elevation <= 0 || elevation >= 90) {
    throw new Error('Некорректная высота или азимут солнца');
  }
  const az = MathUtils.degToRad(azimuth);
  const el = MathUtils.degToRad(elevation);
  const east = Math.sin(az) * Math.cos(el);
  const north = Math.cos(az) * Math.cos(el);
  return {
    direction: fromBlender([east, north, Math.sin(el)]),
    shadowAzimuth: ((azimuth + 180) % 360 + 360) % 360,
    shadowLengthPerMeter: 1 / Math.tan(el),
  };
}

export function cameraSettings(input) {
  const { id, label = id, eye, target, vfov, aspect, time = 0 } = input;
  if (typeof id !== 'string' || !id.trim() || !Number.isFinite(vfov) || vfov <= 0 || vfov >= 180
      || !Number.isFinite(aspect) || aspect <= 0 || !Number.isFinite(time) || time < 0) {
    throw new Error(`Некорректные параметры контрольной камеры ${id ?? ''}`);
  }
  const position = fromBlender(eye, `eye камеры ${id}`);
  const aim = fromBlender(target, `target камеры ${id}`);
  if (position.distanceToSquared(aim) < 1e-10) throw new Error(`Камера ${id} совпадает с целью`);
  return { id, label, position, aim, vfov, aspect, time };
}

export function positionCamera(camera, settings) {
  camera.position.copy(settings.position);
  camera.fov = settings.vfov;
  camera.aspect = settings.aspect;
  camera.lookAt(settings.aim);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function projectAnchor(camera, position, width, height) {
  const view = position.clone().applyMatrix4(camera.matrixWorldInverse);
  const ndc = view.clone().applyMatrix4(camera.projectionMatrix);
  return {
    x: (ndc.x + 1) * width / 2,
    y: (1 - ndc.y) * height / 2,
    visible: view.z < 0 && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1 && Math.abs(ndc.z) <= 1,
  };
}

export function localCoordinates(east, north) {
  const length = Math.hypot(82.72, 224.76);
  const eastAlong = -82.72 / length;
  const northAlong = 224.76 / length;
  return {
    s: eastAlong * east + northAlong * north,
    t: northAlong * east - eastAlong * north,
  };
}

export function fromLocal(s, t, z) {
  const length = Math.hypot(82.72, 224.76);
  return fromBlender([(-82.72 * s + 224.76 * t) / length, (224.76 * s + 82.72 * t) / length, z]);
}
