import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

// Identical RGBE parser and half-float conversion to the non-worker loader.
// Transfer the decoded pixels, never clone the 100 MB group on the UI thread.
const loader = new HDRLoader();
self.onmessage = ({ data: { index, bytes } }) => {
  try {
    const image = loader.parse(bytes);
    self.postMessage({ index, image }, [image.data.buffer]);
  } catch (error) {
    self.postMessage({ index, error: String(error) });
  }
};
