# Orenburg, 1913

[Explore the street](https://overman775.github.io/orenburg_1913/) · [По-русски](README.md)

https://github.com/user-attachments/assets/c602b930-f8b9-4495-b586-e7539880ebf3

A summer day on Nikolaevskaya Street in 56 seconds. As the carriage rolls past Gostiny Dvor, look up at the shop signs. Which camera brand can you spot above Shanin’s shop?

[Download the original teaser (MP4, 720p, 19.7 MB)](https://github.com/Overman775/orenburg_1913/raw/refs/heads/main/docs/media/orenburg-1913-720p.mp4)

Explore Nikolaevskaya Street on foot or take a six-minute guided tour with 11 stops. The interface and narration are in Russian.

Linger near the theatre or pharmacy and you can hear people talking quietly. A man reads a newspaper by the kiosk. A carriage stops at the hotel. I imagined these small scenes to give a sense of everyday life on the street.

I used photographs, postcards and maps of Orenburg to reconstruct the street. Some shop signs and interiors are my interpretation of details that are hard to see in the photographs. The place cards include notes and links to historical sources.

The walk prefers WebGPU and automatically switches to WebGL 2 with simpler shadows and reflections and no cinematic post-processing if WebGPU is unavailable. Enable hardware acceleration in your browser. Append `?renderer=webgl2` to force compatibility mode. The opening screen loads the models, textures, street sounds and narration. Tap “Со звуком” before entering to start muted.

**On a phone**, use the stick on the left to walk and swipe on the right to look around. Both gestures work at once. Tap a gold marker to hear its story. Tap “Карта” for a street map or the gear next to it for settings and fullscreen mode.

**On a computer**, use `WASD` to walk and the mouse to look around. Hold `Shift` to run. Press `N` for the map, `E` near a gold marker to hear its story or `F` to toggle fullscreen mode.

## Settings

Open the gear during a walk or tour. The fullscreen button is next to the title. On touchscreens, the walk also has a quick menu for routes, history and the tour.

- **Графика** controls graphics quality, frame rate and battery saver. Auto tests three views and adapts during the walk. Applying a new preset reloads the scene at the same position. Press Play to resume a tour.
- **Вид** sets the time of day, camera bob and arrow-key walking. Artistic processing is available on WebGPU.
- **Звук** has separate levels for master volume, narration, ambience, footsteps, conversations and carriages. The speaker button or `M` mutes street sounds independently of the guide.
- **Управление** lists keys or gestures for the current mode.

The browser remembers volume and walking preferences. Press `Esc` to close settings.

## Run locally

Install Node.js 24 and open a terminal in the directory containing `package.json`.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:4175](http://127.0.0.1:4175/). Vite reloads the page when you change the source.

| Command | Purpose |
| --- | --- |
| `npm test` | Check the scene, tour, motion, audio and model files |
| `npm run lint` | Run ESLint |
| `npm run build` | Build the static site in `dist/` |
| `npm run preview` | Serve the latest build locally |
| `npm run check` | Lint, test, build and check the published files |
| `npm run verify` | Also open the build in Chrome with Playwright and exercise both modes on desktop and in touch emulation |

The models were created in Blender. This repository contains the Three.js application and optimized scene assets. See the [project layout and publishing guide](CONTRIBUTING.md).

[Alexey Zdorovykh](https://alexeyzdorovykh.ru/) · [Telegram](https://t.me/az_aiover) · [MIT license](LICENSE) · [Third-party credits](public/licenses/credits.txt)
