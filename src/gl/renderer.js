import { WebGLRenderer } from 'three';
import { prepareGl } from './materials.js';
import { glSky } from './sky.js';

export async function createGl(canvas, report) {
  // Draw directly to the canvas. The browser can supply MSAA without a
  // separate HDR render target or the WebGPU temporal pass.
  const context = canvas.getContext('webgl2', {
    alpha: false, antialias: true, powerPreference: 'high-performance',
  });
  if (!context || context.isContextLost()) throw new Error('WebGL 2 недоступен');
  const renderer = new WebGLRenderer({ canvas, context });
  const maximumTexture = Math.min(renderer.capabilities.maxTextureSize,
    context.getParameter(context.MAX_RENDERBUFFER_SIZE));
  const stats = { maximumTexture, fallback: true, errors: [] };

  canvas.addEventListener('webglcontextlost', event => {
    report('lost', new Error(event.statusMessage || 'Потерян контекст WebGL 2'));
  }, { once: true });
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    const message = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex),
      gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n') || 'Ошибка шейдера WebGL 2';
    if (stats.errors.length < 6) stats.errors.push(message);
    report('render', new Error(message));
  };

  return {
    id: 'webgl2', maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    compressedTiles: ['WEBGL_compressed_texture_astc','WEBGL_compressed_texture_etc',
      'EXT_texture_compression_bptc','WEBGL_compressed_texture_s3tc'].some(ext=>renderer.extensions.has(ext)),
    renderer, maximumTexture, stats, name: 'WebGL 2', report, sky: glSky,
    prepare(world) {
      // Three's environment prefilter renders into a half-float target.
      if (!context.getExtension('EXT_color_buffer_float') && !context.getExtension('EXT_color_buffer_half_float')) {
        world.scene.environment = null;
      }
      prepareGl(world, stats);
    },
    warm(world) { return renderer.compileAsync(world.scene, world.camera); },
  };
}
