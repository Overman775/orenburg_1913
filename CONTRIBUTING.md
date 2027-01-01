# Working on Orenburg, 1913

[Architecture (RU)](docs/architecture.md) · [Component and test map (RU)](docs/components.md) · [Changelog (RU)](CHANGELOG.md)

Use Git and Node.js 24. Run `npm ci` and `npm run dev` from the repository root. Open [127.0.0.1:4175](http://127.0.0.1:4175/). If the port is busy, use `npm run dev -- --port 5173`.

The browser needs only the application and [public assets](public/). Vite copies these assets into `dist/`. Use document-relative URLs so the same build works under `/orenburg_1913/` on GitHub Pages.

## Checks

**Fresh clone.** These commands cover the web application without the original art and audio files.

```sh
npm run lint
node --test "tests/!(garden107|narration105|relief105).test.mjs"
npm run build
node scripts/check-build.mjs
```

**Production workspace.** Three suites also compare web assets against original files outside the repository. [Garden](tests/garden107.test.mjs) reads `../resources/garden107/`, [narration](tests/narration105.test.mjs) reads `../resources/sound/B01_v105/wav/`, and [surface relief](tests/relief105.test.mjs) reads `../resources/wood104/` and `../resources/relief105/`. With those files present, `npm run check` runs lint, all Node tests, the build and the build checks. `npm run verify` also runs the browser suite.

| Command | When to use it |
| --- | --- |
| `node --test tests/cinema.test.mjs` | Run a single suite, substituting the relevant filename |
| `npm test` or `npm run test:watch` | Run all Node tests once or in watch mode with the production sources |
| `npm run test:routes` | Check the 17 pedestrian paths against street obstacles with Recast |
| `npm run preview` | Inspect the last build at [127.0.0.1:4173](http://127.0.0.1:4173/) |
| `npm run test:browser` | Test the build in Chrome on WebGPU and WebGL 2, including touch input, audio, settings and the tour |
| `npm run test:graphics` | Test automatic quality, manual overrides, position recovery and asset fallback on the last build |
| `npm run benchmark -- phone` | Measure three views on the last build. Omit `-- phone` to run all profiles |

Browser tests and benchmarks use Playwright with an installed Google Chrome. The full browser suite needs WebGPU. The phone profiles emulate touch, screen size and CPU load on the host GPU.

## Inspect the models

Run this from the repository root to unpack the base street and cast into a new `exports/` directory. The command stops if that directory already exists.

```sh
node --input-type=module -e "import {mkdirSync, writeFileSync} from 'node:fs'; import {readScene} from './tests/scene.mjs'; mkdirSync('exports'); for (const key of ['model','cast']) writeFileSync('exports/'+key+'.glb',readScene(key))"
```

[`readScene()`](tests/scene.mjs) verifies the block sizes and digest. Pass `true` as its second argument for compact models. The GLBs contain the exported meshes. The application loads façades, window displays, planting and animation tracks separately. Original Blender scenes and the production toolchain live outside this repository.

## Reproduce a view

For a still, append `?qa=1&clean=1&manualFrames=1&camera=Lyra&quality=balanced` to the local URL. Keep the viewport fixed. Repeat with `&renderer=webgl2`. After loading, check `window.b01.snapshot()` in the browser console. Its `rendererBackend`, `graphics`, `buffer` and `post` fields identify what actually ran. For a moving street use `?qa=1&liveMotion=1&mode=walk`. Test saved preferences in a normal session without QA flags.

## Research photographs

Public place cards link to historical sources. For local previews, set `ORENBURG_ALBUM` in an untracked `.env.local` to a directory containing every [catalogue](src/photo-index.json) ID as a JPEG, for example `S0463.jpg`. Restart the dev server. Only the listed images are served in development. Production builds always use source links.

## Publishing

Push source changes to `main`. Documentation-only changes are visible on GitHub immediately. A Pages deployment is only needed when the site changes.

For a site update, run `npm run deploy` from a clean, up-to-date `main` in the production workspace. It runs `npm run check` and publishes the contents of `dist/` to `gh-pages`. The [publisher](scripts/publish.mjs) skips identical builds. To inspect the tree without publishing, run `node scripts/publish.mjs --dry-run` after checking the build. Pages serves **Deploy from a branch → gh-pages → / (root)**.
