# Working on the street

Use Node.js 24 and Git. Run `npm ci`, then `npm run dev`. The development server listens on the loopback interface at port 4175. Use `npm run dev -- --port 5173` if that port is busy.

## Layout

| Path | Contents |
| --- | --- |
| `src/` | WebGPU and WebGL 2 rendering, navigation, UI, stories and audio logic |
| `public/project.json` | The active scene and asset paths |
| `public/scene/` | Street and character data, reflection maps and detail levels |
| `public/life/`, `public/sounds/` | Animation tracks, street sounds and Russian narration |
| `public/shop114/`, `public/front109/`, `public/garden/` | Window displays, façades and vegetation |
| `tests/` | Node.js tests, fixtures and a Playwright smoke test |
| `scripts/` | Static build checks and manual GitHub Pages publishing |

Numbers in asset names identify compatible parts of the same scene. The street, character models and pedestrian tracks are stored as independently compressed gzip blocks. The manifest records the block size, total length and SHA-256 digest of each uncompressed stream. See [the test reader](tests/scene.mjs) for an example of reassembling and checking a stream.

Keep all runtime paths relative to the document. Check changes with `npm run check`. For interactive debugging, `npm run test:watch` reruns affected tests. For a full check, `npm run verify` also opens the built site under `/orenburg_1913/` using an installed WebGPU-capable Google Chrome. The browser test covers the tour and the walk on desktop and in Chromium touch emulation. It checks silent audio preparation, simultaneous movement and turning, cancellation, the map, settings and fullscreen in both orientations. It also checks WebGL 2 fallback and the retry screen when both APIs are unavailable. It saves no screenshots or video.

## Research photographs

The public edition links to source pages. The original scans and Blender work files are outside this repository. When working with a local collection, set `ORENBURG_ALBUM` in an untracked `.env.local` to its directory. The filenames must match the IDs in [the catalogue](src/photo-index.json), for example `S0463.jpg`. Restart the dev server to use it. Only the listed images are served in development. Production builds always use source links.

## Publishing

For maintainers with push access, update `main` on the remote, then run `npm run deploy` from a clean checkout. It checks the site and publishes only the contents of `dist/` to the root of `gh-pages`. It keeps the previous deployment in Git history. Use GitHub Pages with **Deploy from a branch**, **gh-pages**, **/ (root)**. To inspect the deployment tree locally, run `npm run check` followed by `node scripts/publish.mjs --dry-run`.
