// Мультфильм в финале. play() показывает его и по окончании — или при ошибке — один раз
// вызывает done(). Кнопок управления нет, кадр не обрезается, полный экран не включается.
const STALL = 12;            // столько секунд без движения — считаем, что видео не загрузилось

const box = document.querySelector('#film'), video = box.querySelector('video'), start = document.querySelector('#film-play');
let done = null;             // пока не null — мультфильм идёт
let still = 0, last = -1;    // сторож зависшей загрузки

// Начать загрузку заранее, ближе к финалу: файл большой.
export function prepare() {
  if (video.error) video.load();
  if (video.preload !== 'auto') { video.preload = 'auto'; video.load(); }
}

export const setMuted = off => { video.muted = off; };

export function play(onDone) {
  prepare();
  done = onDone; still = 0; last = -1;
  start.hidden = true;
  if (video.currentTime) {                           // повторный просмотр — с начала
    if (video.seekable.length && video.seekable.start(0) === 0) video.currentTime = 0; else video.load();
  }
  box.hidden = false;
  run();
}

export function stop() {
  done = null;
  video.pause();
  box.hidden = true; start.hidden = true; box.classList.remove('wait');
}

function finish() {
  const fn = done;
  if (!fn) return;
  stop(); fn();
}

function run() {
  start.hidden = true; still = 0;
  box.classList.add('wait');
  video.play().catch(e => {
    if (!done || document.hidden) return;
    if (e.name === 'NotAllowedError') offer();       // браузер ждёт касания
    else if (e.name !== 'AbortError') finish();      // файл не найден или не читается
  });
}
function offer() { box.classList.remove('wait'); start.hidden = false; }

start.addEventListener('click', run);
video.addEventListener('playing', () => { start.hidden = true; box.classList.remove('wait'); });
video.addEventListener('waiting', () => box.classList.add('wait'));
video.addEventListener('ended', finish);
video.addEventListener('error', finish);
// Остановил не игрок, а телефон (звонок, наушники) — дать кнопку, чтобы продолжить.
video.addEventListener('pause', () => { if (done && !video.ended && !document.hidden) offer(); });

export function setHidden(hidden) {
  if (!done) return;
  if (hidden) video.pause();
  else if (start.hidden) run();
}

setInterval(() => {
  if (!done || document.hidden || !start.hidden) return;
  still = video.currentTime === last ? still + 1 : 0;
  last = video.currentTime;
  if (still >= STALL) finish();
}, 1000);
