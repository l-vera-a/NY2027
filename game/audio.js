// Звук игры: фоновая музыка и четыре эффекта (файлы — в audio/).
//
// Всё идёт через Web Audio, а не через <audio>: у <audio loop> между повторами mp3
// слышна пауза, а на iPhone громкость <audio> из кода не меняется.
// Ничего не звучит до start() — он вызывается нажатием «Пойти».

const DIR = 'audio/';
// Музыка: сначала чистое вступление, дальше по кругу участок длиной LOOP_LENGTH.
// Как собран файл — tools/build-music.sh.
const LOOP_START = 3.5, LOOP_LENGTH = 56.46;
const MUSIC = { file: 'music-loop.mp3', gain: 0.32 };
// gain выравнивает записи между собой: они сведены с разницей до 20 дБ.
// from, dur — какой кусок записи играть, с; duck — [до какой доли приглушить музыку, на сколько секунд].
const FX = {
  stumble: { file: 'floraphonic-cartoon-slide-whistle-down-2-176648.mp3', gain: 0.5, duck: [0.3, 1.2] },
  // В записи калитки 6,5 с: почти неслышный скрип и удар на пятой секунде. Берём удар.
  gate: { file: 'freesound_community-wooden-gate-83737.mp3', gain: 1.9, from: 4.6, dur: 1.5, duck: [0.5, 1.1] },
  bells: { file: 'humordome-sleigh-bell-chime-451411.mp3', gain: 0.9, duck: [0.5, 9] },
  deadend: { file: 'universfield-funny-fail-02-277575.mp3', gain: 0.28 },
};
const STORE = 'ny2027-sound';

class Sound {
  constructor() {
    this.enabled = localStorage.getItem(STORE) !== 'off';
    this.started = false;
    this.hidden = document.hidden;
    this.held = false;    // идёт мультфильм: музыка и эффекты ждут
    this.listeners = new Set();
    this.files = {};      // имя → обещание с байтами файла
    this.buffers = {};    // имя → готовый звук
    this.live = {};       // имя → звучащий эффект
    if (this.enabled) this.load();
  }

  onChange(fn) { this.listeners.add(fn); fn(this.enabled); }

  toggle() { this.set(!this.enabled); }

  set(on) {
    this.enabled = on;
    localStorage.setItem(STORE, on ? 'on' : 'off');
    this.listeners.forEach(fn => fn(on));
    if (!on) this.stopFx(null, true);
    this.sync();
  }

  // Только из обработчика нажатия: иначе телефон не разрешит звук.
  start() { this.started = true; this.sync(); }

  setHidden(h) { this.hidden = h; this.sync(); }

  // Уступить звук мультфильму и вернуться к музыке с того же места.
  hold(on) { this.held = on; if (on) this.stopFx(null, true); this.sync(); }

  get audible() { return this.enabled && this.started && !this.hidden && !this.held; }

  // Скачать файлы заранее; звучать они при этом не могут.
  load() {
    for (const [name, { file }] of Object.entries({ music: MUSIC, ...FX })) {
      this.files[name] ??= fetch(DIR + file).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status));
      this.files[name].catch(() => {});        // нет файла — тишина, игра идёт дальше
    }
  }

  open() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.load();
    const ctx = this.ctx = new Ctx();
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();      // страховка от перегруза, когда звуки совпали
    limiter.threshold.value = -6; limiter.knee.value = 0; limiter.ratio.value = 12;
    limiter.attack.value = .003; limiter.release.value = .15;
    this.master.connect(limiter).connect(ctx.destination);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = MUSIC.gain;
    this.musicGain.connect(this.master);
    // Звонок или другое приложение могли остановить звук: вернуть при первом касании.
    for (const type of ['pointerdown', 'pointerup']) addEventListener(type, () => this.sync());
    for (const name of Object.keys(this.files)) {
      this.files[name].then(data => ctx.decodeAudioData(data)).then(buffer => {
        this.buffers[name] = buffer;
        if (name === 'music') this.playMusic();
      }).catch(() => {});
    }
  }

  // Один источник на всю игру; пауза и продолжение — остановкой всего контекста.
  playMusic() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers.music;
    src.loop = true; src.loopStart = LOOP_START; src.loopEnd = LOOP_START + LOOP_LENGTH;
    src.connect(this.musicGain);
    src.start();
  }

  sync() {
    if (this.audible && !this.ctx) this.open();
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.audible) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); }
    else ctx.suspend().catch(() => {});
  }

  // Эффекты: stumble | gate | bells | deadend
  fx(name) {
    const buffer = this.buffers[name], { gain, from = 0, dur = buffer?.duration, duck } = FX[name];
    if (!this.audible || !buffer || this.ctx.state !== 'running') return;
    this.stopFx(name);
    const ctx = this.ctx, src = ctx.createBufferSource(), out = ctx.createGain(), t = ctx.currentTime;
    src.buffer = buffer; out.gain.value = gain;
    if (from + dur < buffer.duration) { out.gain.setValueAtTime(gain, t + dur - .3); out.gain.linearRampToValueAtTime(0, t + dur); }
    src.connect(out).connect(this.master);
    src.start(t, from, dur);
    this.live[name] = { src, out };
    src.onended = () => { if (this.live[name]?.src === src) delete this.live[name]; };
    if (duck) this.duck(...duck);
  }

  // Убрать один эффект или все: плавно, а перед выключением звука — сразу.
  stopFx(name, now) {
    for (const n of name ? [name] : Object.keys(this.live)) {
      const fx = this.live[n];
      if (!fx) continue;
      delete this.live[n];
      const t = this.ctx.currentTime;
      if (now) { fx.src.stop(); continue; }
      fx.out.gain.cancelScheduledValues(t);
      fx.out.gain.setTargetAtTime(0, t, .04);
      fx.src.stop(t + .25);
    }
    if (!name && this.ctx) this.duck(1, 0);
  }

  duck(part, seconds) {
    const g = this.musicGain.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(MUSIC.gain * part, t, .05);
    g.setTargetAtTime(MUSIC.gain, t + seconds, .35);
  }
}

export const sound = new Sound();
