# Компоненты и проверки

[Архитектура](architecture.md) · [Команды проверки](../CONTRIBUTING.md#checks) · [История изменений](../CHANGELOG.md)

Пути в таблицах указаны от [`src/`](../src/), тесты — от [`tests/`](../tests/). Запуск отдельного теста — `node --test tests/cinema.test.mjs`. Сценарии интерфейса запускает `npm run test:browser` после сборки.

## Улица и движение

| Задача | Что менять вместе | Проверка |
| --- | --- | --- |
| Фасад или крыльцо | [`architecture109.js`](../src/architecture109.js) устанавливает фасады. Геометрия ступеней и проходы связаны с `porches109.json`, `bounds109()` и `access109()`. | `architecture109.test.mjs`, `front110.test.mjs`, `npm run test:routes` |
| Витрина | [`showcases114.js`](../src/showcases114.js) связывает модель и текстуры из [`stock-assets114.json`](../src/stock-assets114.json). У окон общие сетки. Для изменения одного задника создайте отдельный вариант геометрии. | `shop114.test.mjs`, вид днём и ночью |
| Мостовая и сад | [`ground.js`](../src/ground.js) читает план покрытия, `paving-instances.js` группирует плиты. [`garden107.js`](../src/garden107.js) заменяет старые посадки и меняет детализацию деревьев. | `paving.test.mjs`, `gutter-crossing.test.mjs`, `garden107.test.mjs` с оригиналами |
| Ходьба и камера | [`walk-input.js`](../src/walk-input.js) обрабатывает касания и настройки, `main.js` — клавиши и мышь. [`walk.js`](../src/walk.js) проверяет опору, `walk-camera.js` задаёт шаг и взгляд. | `walk-camera.test.mjs`, `mobile.mjs` |
| Пешеход | [`procession.js`](../src/procession.js) читает записанный маршрут, [`street-life.js`](../src/street-life.js) связывает его с моделью по `stableId`. Занятие и партнёр задаются в `actor-activity.js`. Для изменения самого пути нужна новая дорожка `walk`. | `actor-activity.test.mjs`, `street115.test.mjs`, `npm run test:routes` |
| Бричка | [`ride.js`](../src/ride.js) связывает `ride115.json` и `public/life/ride099.bin`. От движения и моментов касания копыт зависят звук в `encounters.js` и пыль в `coach-dust111.js`. | `encounters.test.mjs`, `coach-dust111.test.mjs` |

**Координаты в метрах.** [`fromBlender()`](../src/coordinates.js) переводит `[восток, север, высота]` в `[x, y, z] = [восток, высота, −север]`. Вершины GLB уже преобразованы при экспорте. Для точек на улице `[s, t, z]` используйте `fromLocal()`, где `s` идёт вдоль улицы, `t` поперёк, `z` вверх.

## Карточки, экскурсия и звук

**Пример с театром.** Идентификатор `theatre` связывает место, остановку и запись. При изменении рассказа проверьте всю цепочку.

1. [`places.js`](../src/places.js) хранит текст карточки, координаты, дом, узел и ссылки на снимки. `confirmedPlaces()` сверяет `house` и `node` с [метаданными улицы](../public/scene/street.json). При несовпадении метка пропадёт и с улицы, и с плана. Подтверждённые сведения и реконструкцию разделяйте в тексте.
2. [`photo-index.json`](../src/photo-index.json) описывает источники. За метки и план отвечают `place-marks.js` и `street-plan.js`. Для выбора объектов через «Историю» смотрите `history.js`.
3. [`cinema.js`](../src/cinema.js) задаёт путь камеры, текст экскурсии и длительность остановки. `guide-deck.js` выводит подписи. Текст экскурсии и текст карточки редактируются отдельно.
4. [`narration.js`](../src/narration.js) воспроизводит [`theatre.mp3`](../public/sounds/guide/theatre.mp3). Обновите длительность в [`guide-times105.json`](../src/guide-times105.json) и оставьте после речи больше секунды до конца остановки. Ключи идут в порядке экскурсии.

Проверьте `release.test.mjs`, `cinema.test.mjs` и с оригиналами `narration105.test.mjs`. При добавлении остановки обновите проверки количества мест и общей длительности экскурсии.

## Графика и интерфейс

| Задача | Точка входа и ограничение | Проверка |
| --- | --- | --- |
| Запуск графики | [`renderer-start.js`](../src/renderer-start.js) загружает `gpu/renderer.js` или `gl/renderer.js`. Общий код работает через `world.driver`. | `renderer-start.test.mjs`, `webgl.mjs` |
| Рывки при подходе к людям | В Three.js r188 WebGPU меняет формат `skinIndex` при загрузке на видеокарту. [`prepareSkinIndices()`](../src/gpu/renderer.js) делает это до первого кадра, чтобы при смене детализации сохранялся кеш материалов. На полных моделях WebGPU [`warmFilmFrame()`](../src/main.js) один раз показывает мелкие детали костюмов и экипажа под заставкой. | `cast-warmup.test.mjs`, `people113.test.mjs`. Замеряйте интервалы кадров при первом проходе после загрузки. |
| Новый эффект или материал | [`gpu/display.js`](../src/gpu/display.js) и `optics-state.js` управляют обработкой кадра. Для материалов предусмотрите вариант в `gl/materials.js`. Периоды освещения задаёт `light-periods.js`. | `optics.test.mjs`, `split-shadows.test.mjs`, оба движка |
| Автоподбор | [`calibration.js`](../src/calibration.js) выбирает начальный режим, `quality.js` задаёт лимиты, `scene-loader.js` применяет уровень к уже загруженной сцене. Экономия заряда включает компактные ресурсы и предел 30 кадров/с. | `calibration.test.mjs`, `quality.test.mjs`, `npm run test:graphics` |
| Настройки и жесты | [`index.html`](../index.html) задаёт идентификаторы элементов. [`settings.js`](../src/settings.js) переключает вкладки и управляет фокусом, `controls.js` переносит быстрые действия, `quality-controls.js` и `image-controls.js` применяют выбор. | `settings.mjs`, `mobile.mjs` |
| Новый регулятор звука | [`sound-mixer.js`](../src/sound-mixer.js) берёт имя канала из `id` ползунка без окончания `-level`. Подключите источник к этому каналу в `street-sound.js`. Проверьте вход без звука и отключение улицы при включённом голосе. | `sound-bank.test.mjs`, `settings.mjs` |

## Как заменить ресурсы сцены

- В [`project.json`](../public/project.json) поля `model` и `cast` указывают на базовые GLB улицы и персонажей, `walk` — на дорожки пешеходов. `compact` переопределяет пути к облегчённым моделям. Цифры в именах файлов связывают совместимые слои одной сцены.
- Для каждого пути в `streams` заданы размер блока `span`, полная длина `size` и `sha256` распакованных данных. Блоки `00.bin`, `01.bin` и далее сжаты gzip по отдельности. При замене данных обновите блоки и запись манифеста вместе. [Загрузчик](../src/transfer.js) проверяет длину блока, [тесты](../tests/scene.mjs) сверяют хеш всего потока.
- [`world-assets.js`](../src/world-assets.js) собирает дополнительные слои по именам. В массивах `models` и `results` должен совпадать порядок. Для нового слоя проверьте полную и компактную сцену.
- В [`world.js`](../src/world.js) загрузчик `GLTFLoader` использует `MeshoptDecoder` из Three.js. Для компактных покрытий `KTX2Loader` загружает декодер из [`public/basis/`](../public/basis/). При сбое KTX2 [загрузчик покрытий](../src/joinery.js) берёт WebP. Без дополнительных индексов улицы остаётся полная сетка.

Проверки ресурсов — `world-assets.test.mjs`, `compact.test.mjs` и `release.test.mjs`. [Как извлечь GLB из репозитория](../CONTRIBUTING.md#inspect-the-models).
