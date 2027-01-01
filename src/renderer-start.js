import { startGpu } from './renderer-policy.js';

async function loadGpu(canvas, report) {
  const { createGpu } = await import('./gpu/renderer.js');
  return createGpu(canvas, report);
}

async function loadGl(canvas, report) {
  const { createGl } = await import('./gl/renderer.js');
  return createGl(canvas, report);
}

// WebGPU and WebGL cannot share a canvas. The caller installs its input
// handlers only after the final canvas and renderer have been selected.
export async function startRenderer({
  canvas, preferGpu, onAttempt, report, replaceCanvas,
  gpu = loadGpu, gl = loadGl, timeout,
}) {
  if (preferGpu) {
    onAttempt('webgpu', 'WebGPU');
    let abandoned = false;
    let driver, earlyError;
    function onError(code, error) {
      if (abandoned) return;
      if (driver) report(code, error);
      else earlyError = error ?? new Error(code);
    }
    const original = canvas;
    try {
      driver = await startGpu(async () => {
        const result = await gpu(original, onError);
        // An adapter request may resolve after the timeout and GL startup.
        if (abandoned) result.renderer.dispose();
        return result;
      }, timeout);
      if (earlyError) throw earlyError;
      return driver;
    } catch (error) {
      abandoned = true;
      driver?.renderer.dispose();
      canvas = replaceCanvas(original, error);
    }
  }
  onAttempt('webgl2', 'WebGL 2');
  return gl(canvas, report);
}
