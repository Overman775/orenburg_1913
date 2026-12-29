import {
  DataArrayTexture, LinearFilter, MeshStandardMaterial, NearestFilter, NoColorSpace,
  RGBAFormat, ShaderChunk, SRGBColorSpace, TangentSpaceNormalMap, UnsignedByteType,
} from 'three';

function textureUsable(texture) {
  return texture?.image && !texture.flipY && !texture.channel && !texture.rotation
    && texture.offset.x === 0 && texture.offset.y === 0 && texture.repeat.x === 1 && texture.repeat.y === 1;
}

export function supportsSectionAtlas(material) {
  return material?.type === 'MeshStandardMaterial' && !material.transparent && !material.alphaTest
    && !material.alphaHash && !material.alphaToCoverage && !material.polygonOffset && !material.stencilWrite
    && material.depthWrite && material.depthTest && material.opacity === 1
    && !material.emissive.r && !material.emissive.g && !material.emissive.b
    && !material.emissiveMap && !material.aoMap && !material.lightMap && !material.bumpMap && !material.displacementMap
    && !material.clippingPlanes?.length && material.normalMapType === TangentSpaceNormalMap
    && material.onBeforeCompile === MeshStandardMaterial.prototype.onBeforeCompile
    && (!material.metalnessMap || material.metalnessMap === material.roughnessMap)
    && [material.map, material.normalMap, material.roughnessMap].every(textureUsable);
}

export function sectionMaterialKey(material) {
  const sampling = [material.map, material.normalMap, material.roughnessMap].flatMap((texture) =>
    [texture.wrapS, texture.wrapT, texture.minFilter, texture.magFilter, texture.anisotropy]);
  return [material.side, material.shadowSide, material.flatShading, material.dithering, material.blending,
    material.toneMapped, material.fog, material.depthFunc, material.colorWrite, ...sampling].join('/');
}

function imageReader(size) {
  const canvas = new OffscreenCanvas(size, size);
  const graphics = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  if (!graphics) throw new Error('Не удалось открыть изображения секционного атласа');
  return (image) => {
    graphics.clearRect(0, 0, size, size);
    graphics.drawImage(image, 0, 0, size, size);
    return graphics.getImageData(0, 0, size, size).data;
  };
}

function makeArray(images, size, colorSpace, read) {
  const layerBytes = size * size * 4;
  const data = new Uint8Array(images.length * layerBytes);
  images.forEach((texture, layer) => {
    const pixels = read(texture.image);
    if (pixels.length !== layerBytes) throw new Error('Неверный размер изображения секционного атласа');
    data.set(pixels, layer * layerBytes);
  });
  const array = new DataArrayTexture(data, size, size, images.length);
  array.type = UnsignedByteType;
  array.format = RGBAFormat;
  array.colorSpace = colorSpace;
  array.wrapS = images[0].wrapS;
  array.wrapT = images[0].wrapT;
  array.minFilter = images[0].minFilter;
  array.magFilter = images[0].magFilter;
  array.anisotropy = images[0].anisotropy;
  array.generateMipmaps = ![LinearFilter, NearestFilter].includes(array.minFilter);
  array.needsUpdate = true;
  return array;
}

export function makeSectionAtlas(materials, size, read = imageReader(size)) {
  const base = makeArray(materials.map(({ map }) => map), size, SRGBColorSpace, read);
  const normal = makeArray(materials.map(({ normalMap }) => normalMap), size, NoColorSpace, read);
  const orm = makeArray(materials.map(({ roughnessMap }) => roughnessMap), size, NoColorSpace, read);
  const result = materials[0].clone();
  result.name = 'B01 · секционный атлас';
  result.color.setScalar(1);
  result.metalnessMap = result.roughnessMap;
  result.onBeforeCompile = (shader) => {
    shader.uniforms.b01SectionBase = { value: base };
    shader.uniforms.b01SectionNormal = { value: normal };
    shader.uniforms.b01SectionOrm = { value: orm };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 b01SectionColor;
        attribute vec4 b01SectionSurface;
        attribute float b01SectionLayer;
        varying vec3 vB01SectionColor;
        varying vec4 vB01SectionSurface;
        varying float vB01SectionLayer;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vB01SectionColor = b01SectionColor;
        vB01SectionSurface = b01SectionSurface;
        vB01SectionLayer = b01SectionLayer;`);
    const normalShader = ShaderChunk.normal_fragment_maps
      .replaceAll('texture2D( normalMap, vNormalMapUv )', 'texture(b01SectionNormal, vec3(vNormalMapUv, vB01SectionLayer))')
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= vB01SectionSurface.zw;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler2DArray b01SectionBase;
        uniform highp sampler2DArray b01SectionNormal;
        uniform highp sampler2DArray b01SectionOrm;
        varying vec3 vB01SectionColor;
        varying vec4 vB01SectionSurface;
        varying float vB01SectionLayer;`)
      .replace('#include <map_fragment>', `
        diffuseColor *= texture(b01SectionBase, vec3(vMapUv, vB01SectionLayer));
        diffuseColor.rgb *= vB01SectionColor;`)
      .replace('#include <normal_fragment_maps>', normalShader)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = vB01SectionSurface.x * texture(b01SectionOrm, vec3(vRoughnessMapUv, vB01SectionLayer)).g;`)
      .replace('#include <metalnessmap_fragment>', `
        float metalnessFactor = vB01SectionSurface.y * texture(b01SectionOrm, vec3(vMetalnessMapUv, vB01SectionLayer)).b;`);
  };
  result.customProgramCacheKey = () => 'B01-section-atlas';
  return result;
}
