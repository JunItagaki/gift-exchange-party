/*
 * 効果音。音声ファイルは使わず、Web Audio API でその場で合成する。
 */
(function () {
  'use strict';

  let ctx = null;
  let master = null;
  let noise = null;
  let enabled = true;

  /** ブラウザの自動再生制限があるため、必ずクリック操作の中から最初に呼ぶ */
  function unlock() {
    if (!enabled) return;
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain();
        master.gain.value = 0.55;
        const comp = ctx.createDynamicsCompressor();
        master.connect(comp).connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (e) {
      ctx = null; // 音が出せない環境でも遊べるようにする
    }
  }

  const ready = () => enabled && ctx;

  function tone(freq, { at = 0, dur = 0.1, vol = 0.3, type = 'sine', to = freq } = {}) {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function hiss(freq, { at = 0, dur = 0.05, vol = 0.3, q = 3 } = {}) {
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    src.buffer = noise;
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.8, dur + 0.02);
  }

  /** オルゴールの1音 */
  function pluck(freq, at = 0, vol = 0.24) {
    tone(freq, { at, dur: 1.1, vol });
    tone(freq * 3, { at, dur: 0.35, vol: vol * 0.3 });
    tone(freq * 5.4, { at, dur: 0.09, vol: vol * 0.22 });
  }

  /** そりの鈴：シャン */
  function sleigh(at = 0, vol = 0.2) {
    for (let i = 0; i < 4; i++) hiss(6200 + i * 1100, { at: at + i * 0.012, dur: 0.11, vol, q: 9 });
  }

  const C = 523.25, D = 587.33, E = 659.25, F = 698.46, G = 783.99, A = 880;

  /** くつしたのルーレットが1つ進む音 */
  function tick(step = 0) {
    if (!ready()) return;
    pluck([C, E, G, A, G, E][step % 6], 0, 0.17);
  }

  /** 引く人が決まった音 */
  function chosen() {
    if (!ready()) return;
    [C, E, G, C * 2].forEach((f, i) => pluck(f, i * 0.09, 0.24));
    sleigh(0.27); sleigh(0.45, 0.14);
  }

  /*
   * リースが回るあいだはオルゴールの「ジングルベル」（1857年の曲・著作権消滅済み）。
   * ルーレットが1つ進むごとに1音鳴らすので、止まりかけると曲もゆっくりになり、
   * 止まった瞬間にちょうど最後の音になる。
   */
  const TUNE = [
    E, E, E, 0, E, E, E, 0, E, G, C, D, E, 0, 0, 0, F, F, F, F, F, E, E, E, E, D, D, E, D, 0, G, 0,
    E, E, E, 0, E, E, E, 0, E, G, C, D, E, 0, 0, 0, F, F, F, F, F, E, E, E, G, G, F, D, C,
  ];
  function musicBox(step, steps) {
    if (!ready()) return;
    const f = TUNE[(((TUNE.length - 1 - (steps - step)) % TUNE.length) + TUNE.length) % TUNE.length];
    if (f) pluck(f, 0, 0.26);
  }

  /** オーナメントがかごに落ちる音 */
  function knock(vol) {
    if (!ready()) return;
    tone(420, { dur: 0.12, vol: 0.5 * vol, to: 210 });
    tone(2100, { dur: 0.16, vol: 0.12 * vol });
  }

  /** 名前が書かれるときのベル */
  function chime() {
    if (!ready()) return;
    sleigh(0); sleigh(0.2, 0.14);
    [G, C * 2, E * 2, G * 2].forEach((f, i) => pluck(f, 0.95 + i * 0.13, 0.2));
    [C, E, G, C * 2].forEach((f) => pluck(f, 1.75, 0.16));
    [1.75, 1.95, 2.15].forEach((at) => sleigh(at, 0.16));
  }

  /** 全員に届いたとき */
  function jingle() {
    if (!ready()) return;
    const beat = 0.25;
    let at = 0.15;
    [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4]]
      .forEach(([f, len]) => {
        pluck(f, at, 0.24);
        pluck(f / 2, at, 0.1);
        sleigh(at, 0.15);
        at += len * beat;
      });
  }

  window.Sound = {
    unlock, tick, chosen, musicBox, knock, chime, jingle,
    get enabled() { return enabled; },
    set enabled(v) { enabled = v; if (master) master.gain.value = v ? 0.55 : 0; },
  };
})();
