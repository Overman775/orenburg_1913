# Orenburg, 1913

[Explore the street](https://overman775.github.io/orenburg_1913/) · [Changelog in Russian](CHANGELOG.md) · [По-русски](README.md)

Walk both sides of Nikolaevskaya Street along Gostiny Dvor or take a six-minute guided tour with 11 stops. The block lies between today’s Pushkinskaya and Kirova streets. The interface and narration are in Russian.

https://github.com/user-attachments/assets/c602b930-f8b9-4495-b586-e7539880ebf3

As the carriage rolls past Gostiny Dvor, look up at the shop signs. Which camera brand can you spot above Shanin’s shop?

[Download the teaser (56 seconds, MP4, 720p, 19.7 MB)](https://github.com/Overman775/orenburg_1913/raw/refs/heads/main/docs/media/orenburg-1913-720p.mp4)

I reconstructed the street from photographs, postcards and maps of Orenburg. I imagined the encounters between passers-by, some shop signs and details of the interiors. The place cards link to sources and explain what the photographs show.

## Getting around

| Device | Walk | Look around | Hear a story | Map |
| --- | --- | --- | --- | --- |
| Computer | `WASD`, hold `Shift` to run | Mouse | `E` near a gold marker | `N` |
| Phone | Left stick | Swipe on the right | Tap a marker | “Карта” |

Select the gear to adjust graphics, view and audio, see the controls or enter fullscreen. To hear just the guide, mute the street with the speaker button or `M`.

Start with “Авто” to let the browser choose a graphics preset. The walk uses WebGPU when available and falls back to WebGL 2. If the street fails to load, enable hardware acceleration or [open the WebGL 2 version](https://overman775.github.io/orenburg_1913/?renderer=webgl2).

<a id="merchant"></a>

## The merchant in 3D

<a href="https://overman775.github.io/orenburg_1913/merchant/"><img src="public/merchant/refs/portrait.webp" width="248" alt="Portrait of a fictional Orenburg merchant created in ImageGen"></a>

What might an Orenburg merchant have looked like in 1913? Eight ImageGen studies guided the design of this fictional character, modeled and animated in Blender. Rotate the figure, inspect the suit and compare his face with the original portrait.

[Explore the 3D model and reference images](https://overman775.github.io/orenburg_1913/merchant/)

## Run locally

With Node.js 24 installed, run these commands in the project directory.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:4175](http://127.0.0.1:4175/). This repository contains the Three.js application and browser assets. The Blender files and archival scans are stored separately.

[Development and publishing](CONTRIBUTING.md) · [Architecture (RU)](docs/architecture.md) · [Components and tests (RU)](docs/components.md)

[Alexey Zdorovykh](https://alexeyzdorovykh.ru/) · [Telegram](https://t.me/az_aiover) · [MIT license](LICENSE) · [Third-party credits](public/licenses/credits.txt)
