export class ScenePlayback {
  constructor(settings, duration, { continuous = false } = {}) {
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Не задана длительность прогулки с актёрами');
    this.duration = duration;
    this.continuous = continuous;
    this.stopStarts = new Map(Object.entries(settings.stopStarts ?? {}));
    this.cameraStarts = new Map(Object.entries({...settings.cameraStarts, ...(continuous && settings.walkCameras)}));
    this.routeStarts = new Map(Object.entries(settings.routeStarts ?? {}));
    this.loop = settings.loop;
    this.entry = (continuous ? settings.walkStart : null) ?? settings.startSeconds ?? 0;
    this.time = this.entry;

    const times = [this.time, ...this.stopStarts.values(), ...this.cameraStarts.values()];
    for (const { forward, reverse } of this.routeStarts.values()) {
      times.push(forward);
      if (reverse !== undefined) times.push(reverse);
    }
    if (this.loop) times.push(this.loop.start, this.loop.end);
    if (times.some((time) => !Number.isFinite(time) || time < 0 || time > duration)
      || (this.loop && this.loop.end <= this.loop.start)) throw new Error('Некорректное время эпизода прогулки');
  }

  routeTime(id, reverse) {
    return this.routeStarts.get(id)?.[reverse ? 'reverse' : 'forward'];
  }

  seek(time) {
    if (!Number.isFinite(time) || time < 0 || (!this.continuous && time > this.duration)) throw new Error('Время вне эпизода прогулки');
    this.time = time;
  }

  advance(seconds) {
    if (!(seconds > 0)) return this.time;
    const next = this.time + seconds;
    if (this.continuous) this.time = next;
    else if (this.loop && this.time <= this.loop.end && next >= this.loop.end) {
      const { start, end } = this.loop;
      this.time = start + (next - end) % (end - start);
    } else this.time = Math.min(this.duration, next);
    return this.time;
  }
}
