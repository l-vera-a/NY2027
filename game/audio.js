// Звук. Музыкальных файлов пока нет — здесь только места для них.
// Положите файлы в папку audio/ с этими именами, и они заиграют без правок кода.
//
//   МУЗЫКА   audio/music-loop.mp3  — тихая озорная инструментальная мелодия,
//                                     музыкальная шкатулка + мягкие щипковые; цикл.
//   ЭФФЕКТ   audio/stumble.mp3     — комическое «спотыкание» музыки при перестройке.
//   ЭФФЕКТ   audio/gate.mp3        — короткий стук калитки (перестройка 1 и ограда).
//   ЭФФЕКТ   audio/bells.mp3       — финальные колокольчики у ворот 2027.
//   ЭФФЕКТ   audio/deadend.mp3     — (необязательно) мягкий звук тупика.
//
// Без голоса и песен (план игры). Перед публикацией проверить права на файлы.

const FILES = {
  music: 'audio/music-loop.mp3',
  stumble: 'audio/stumble.mp3',
  gate: 'audio/gate.mp3',
  bells: 'audio/bells.mp3',
  deadend: 'audio/deadend.mp3',
};
const MUSIC_VOLUME = 0.35;   // тихо, чтобы не мешать читать реплики
const STORE = 'ny2027-sound';

class Sound {
  constructor() {
    this.enabled = localStorage.getItem(STORE) !== 'off';
    this.started = false;   // звук стартует только после «Пойти»
    this.hidden = false;
    this.el = {};
    this.listeners = new Set();
    for (const [name, src] of Object.entries(FILES)) {
      const a = new Audio();
      a.preload = 'auto';
      a.dataset.missing = '1';
      a.addEventListener('canplaythrough', () => { delete a.dataset.missing; }, { once: true });
      a.addEventListener('error', () => { a.dataset.missing = '1'; });
      a.src = src;
      if (name === 'music') { a.loop = true; a.volume = MUSIC_VOLUME; }
      this.el[name] = a;
    }
  }

  onChange(fn) { this.listeners.add(fn); fn(this.enabled); }

  toggle() { this.set(!this.enabled); }

  set(on) {
    this.enabled = on;
    localStorage.setItem(STORE, on ? 'on' : 'off');
    this.listeners.forEach(fn => fn(on));
    this.sync();
  }

  start() { this.started = true; this.sync(); }

  setHidden(h) { this.hidden = h; this.sync(); }

  sync() {
    const m = this.el.music;
    const play = this.enabled && this.started && !this.hidden;
    if (play) m.play().catch(() => {}); // файла нет — тишина, без ошибок
    else m.pause();
    if (!play) for (const [n, a] of Object.entries(this.el)) if (n !== 'music') a.pause();
  }

  // Эффекты: stumble | gate | bells | deadend
  fx(name) {
    if (!this.enabled || !this.started || this.hidden) return;
    const a = this.el[name];
    if (!a || a.dataset.missing) return; // место для эффекта, файла пока нет
    if (name === 'stumble') this.duck(900);
    a.currentTime = 0;
    a.play().catch(() => {});
  }

  // Музыка «спотыкается»: короткий провал громкости и темпа.
  duck(ms) {
    const m = this.el.music;
    if (m.paused) return;
    m.volume = MUSIC_VOLUME * 0.25;
    m.playbackRate = 0.85;
    setTimeout(() => { m.volume = MUSIC_VOLUME; m.playbackRate = 1; }, ms);
  }
}

export const sound = new Sound();
