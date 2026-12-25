/*
 * 見た目の演出（ガーランド・雪・紙吹雪・ルーレット・リース）。抽選結果には関わらない。
 */
(function () {
  'use strict';

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /** duration ミリ秒のあいだ毎フレーム step(0〜1) を呼ぶ。step が true を返したら終わる */
  function animate(duration, step) {
    return new Promise((resolve) => {
      const start = performance.now();
      requestAnimationFrame(function frame(now) {
        const t = Math.min(1, Math.max(0, (now - start) / duration));
        if (step(t) === true || t >= 1) resolve();
        else requestAnimationFrame(frame);
      });
    });
  }

  /* ---- キャンバス ---- */
  function fit(canvas) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    return { g, w, h };
  }

  /** 窓の外に降る雪 */
  function startSnow(canvas) {
    const flakes = Array.from({ length: 44 }, () => ({
      x: Math.random(), y: Math.random(), r: rnd(1.4, 4.4), v: rnd(0.03, 0.08), p: rnd(0, 7),
    }));
    let last = performance.now();
    requestAnimationFrame(function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { g, w, h } = fit(canvas);
      g.fillStyle = 'rgba(255,255,255,.88)';
      for (const f of flakes) {
        f.y += f.v * dt * (1 + f.r / 4);
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        g.beginPath();
        g.arc(f.x * w + Math.sin(now / 1400 + f.p) * 14, f.y * h, f.r, 0, 6.3);
        g.fill();
      }
      if (!calm.matches) requestAnimationFrame(frame);
    });
  }

  const COLORS = ['#C8373B', '#FFFBF2', '#4F9168', '#F2B544', '#7FA9D8', '#EE9A8B'];
  let bits = [];
  let raining = false;

  function confetti(canvas, amount = 170) {
    if (calm.matches) return;
    const w = window.innerWidth, h = window.innerHeight;
    const size = Math.max(9, Math.min(w, h) / 62);
    for (let i = 0; i < amount; i++) {
      const left = i % 2 === 0;
      bits.push({
        x: left ? -10 : w + 10, y: h * rnd(0.45, 0.8),
        vx: (left ? 1 : -1) * rnd(0.15, 0.95) * w, vy: -rnd(0.55, 1.35) * h,
        s: size * rnd(0.7, 1.5), a: rnd(0, 6), va: rnd(-8, 8), f: rnd(0, 6), vf: rnd(5, 12),
        c: COLORS[i % COLORS.length], round: i % 5 === 0,
      });
    }
    if (raining) return;
    raining = true;
    let last = performance.now();
    requestAnimationFrame(function frame(now) {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      const { g, w, h } = fit(canvas);
      const drag = Math.exp(-1.9 * dt);
      for (const b of bits) {
        b.vx *= drag; b.vy = b.vy * drag + h * 0.75 * dt;
        b.x += b.vx * dt + Math.sin(b.f) * 0.8; b.y += b.vy * dt;
        b.a += b.va * dt; b.f += b.vf * dt;
        g.save();
        g.translate(b.x, b.y); g.rotate(b.a); g.scale(1, Math.cos(b.f));
        g.fillStyle = b.c;
        if (b.round) { g.beginPath(); g.arc(0, 0, b.s / 2, 0, 6.3); g.fill(); }
        else g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * 0.66);
        g.restore();
      }
      bits = bits.filter((b) => b.y < h + 30);
      if (bits.length) requestAnimationFrame(frame);
      else { raining = false; fit(canvas); }
    });
  }

  function clearConfetti() { bits = []; }

  /* ---- 名前のルーレット ---- */
  /**
   * els を順に光らせ、だんだん遅くなって target で止まる。
   * 戻り値の landing は止まる時刻（ミリ秒）。リースの回転をこれに合わせる。
   */
  function roulette(els, target, { duration, minSteps, onTick }) {
    const len = els.length;
    const goal = els.indexOf(target);
    const slow = 2.4;
    const steps = len === 1 ? 6 : Math.ceil(minSteps / len) * len + goal;
    const span = steps + 0.62;
    const landing = duration * (1 - Math.pow(1 - steps / span, 1 / slow));
    if (calm.matches) {
      target.classList.add('is-lit');
      return { landing: 300, finished: wait(300) };
    }
    let current = -1;
    const finished = animate(duration, (t) => {
      const step = Math.min(steps, Math.floor(span * (1 - Math.pow(1 - t, slow))));
      if (step !== current) {
        els.forEach((el, i) => el.classList.toggle('is-lit', len === 1 ? step % 2 === 0 : i === step % len));
        current = step;
        onTick(step, steps);
      }
      return step >= steps;
    });
    return { landing, finished };
  }

  /* ---- もみの木の飾り ---- */
  const GREENS = ['#2C5E40', '#33694A', '#3F7D57', '#4F9168', '#649F74'];
  /** 描くたびに同じ形になる乱数 */
  function seeded(seed) {
    let v = seed;
    return (a, b) => { v = (v * 16807) % 2147483647; return a + (v / 2147483647) * (b - a); };
  }

  /** 画面上端のガーランド。幅240の1区画を作り、必要な数だけ並べる */
  function buildGarland(symbol, box) {
    const r = seeded(11);
    const sag = (x) => 8 + 30 * Math.sin((Math.PI * x) / 240);
    let s = '';
    for (let layer = 0; layer < 3; layer++) {
      for (let x = 0; x < 240; x += 5) {
        const a = r(-1.1, 1.1) + (layer % 2 ? Math.PI / 2 : -Math.PI / 2) * 0.75, len = r(15, 25);
        const y = sag(x) - 6 + layer * 5;
        s += `<path d="M${x} ${y.toFixed(1)}l${(Math.cos(a) * len).toFixed(1)} ${(Math.sin(a) * len).toFixed(1)}" stroke="${GREENS[Math.floor(r(0, 2.99)) + layer]}"/>`;
      }
    }
    s = `<g fill="none" stroke-width="6.5" stroke-linecap="round">${s}</g>`;
    [[24, '#F2B544'], [72, '#EE8068'], [120, '#FFE9A8'], [168, '#F2B544'], [216, '#EE8068']].forEach(([x, c]) => {
      const y = sag(x) + 24;
      s += `<circle class="bulb-glow" cx="${x}" cy="${y.toFixed(1)}" r="17" fill="#FFE08A" fill-opacity=".55"/>`
        + `<path d="M${x - 4} ${(y - 14).toFixed(1)}h8v8h-8z" fill="#4B2E24"/><ellipse cx="${x}" cy="${y.toFixed(1)}" rx="7" ry="9.5" fill="${c}"/><ellipse cx="${x - 2}" cy="${(y - 3).toFixed(1)}" rx="2" ry="3" fill="#fff" fill-opacity=".8"/>`;
    });
    [[46, 0], [98, 4], [146, -2], [194, 2]].forEach(([x, d]) => {
      const y = sag(x) + d;
      s += `<g fill="#C8373B"><circle cx="${x}" cy="${y.toFixed(1)}" r="5.5"/><circle cx="${x + 10}" cy="${(y + 3).toFixed(1)}" r="5.5"/><circle cx="${x + 4}" cy="${(y + 10).toFixed(1)}" r="5.5"/></g>`;
    });
    symbol.innerHTML = s;
    const lay = () => {
      const unit = parseFloat(getComputedStyle(box).getPropertyValue('height')) / 0.3;
      const n = Math.ceil(window.innerWidth / unit) + 1;
      if (box.childElementCount !== n) box.innerHTML = '<svg><use href="#i-swag"/></svg>'.repeat(n);
    };
    lay();
    window.addEventListener('resize', lay);
  }

  /* ---- リース ---- */
  const CX = 220, CY = 196, R = 112;
  const TURN = 360 * 7 + 180; // 真上にあったオーナメントが、止まると真下に来る

  function buildWreath(node) {
    const r = seeded(5);
    const at = (deg, rad = R) => {
      const a = (deg * Math.PI) / 180;
      return [CX + rad * Math.cos(a), CY + rad * Math.sin(a)].map((v) => v.toFixed(1));
    };
    let s = `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="#2C5E40" stroke-width="50"/>`;
    [[R + 20, 38, 26, 0], [R - 20, 30, -26, 1], [R + 5, 34, 14, 2]].forEach(([rad, n, lean, tone]) => {
      for (let i = 0; i < n; i++) {
        const deg = (i / n) * 360 + r(-3, 3), [x, y] = at(deg, rad + r(-5, 5));
        s += `<ellipse cx="${x}" cy="${y}" rx="${r(21, 27).toFixed(1)}" ry="8.5" fill="${GREENS[tone + Math.floor(r(0, 2.99))]}" transform="rotate(${(deg + 90 - lean + r(-16, 16)).toFixed(1)} ${x} ${y})"/>`;
      }
    });
    const put = (deg, art, rad = R, spin = 0) => { const [x, y] = at(deg, rad); s += `<g transform="translate(${x} ${y}) rotate(${deg + 90 + spin})">${art}</g>`; };
    const bauble = (c, z = 19) => `<path d="M-6-${z + 6}h12v9H-6z" fill="#DB9A2B"/><circle r="${z}" fill="${c}"/><circle cx="-6" cy="-7" r="${z / 4}" fill="#fff" fill-opacity=".55"/>`;
    const berries = '<g fill="#C8373B"><circle cx="-8" r="8"/><circle cx="8" cy="-3" r="8"/><circle cx="1" cy="11" r="8"/></g><g fill="#fff" fill-opacity=".5"><circle cx="-10" cy="-3" r="2"/><circle cx="6" cy="-6" r="2"/><circle cx="-1" cy="8" r="2"/></g>';
    const star = '<path d="M0-24l7 15 16 2-12 11 3 17-14-8-14 8 3-17-12-11 16-2Z" fill="#D9964B" stroke="#D9964B" stroke-width="7" stroke-linejoin="round"/><path d="M0-19l5 12 13 2-9 9 2 13-11-6-11 6 2-13-9-9 13-2Z" fill="none" stroke="#FFFBF2" stroke-width="3" stroke-linejoin="round"/>';
    const man = '<g fill="#C4803C" stroke="#C4803C" stroke-linecap="round"><circle cy="-17" r="13"/><path d="M0-4V8M-17-2h34M0 8l-10 17M0 8l10 17" stroke-width="13" fill="none"/></g><g stroke="#FFFBF2" stroke-width="3" stroke-linecap="round" fill="none"><path d="M-5-14c3 4 7 4 10 0M-5-20h.1M5-20h.1M0-2v.1M0 7v.1M-20-6v9M20-6v9"/></g>';
    const cane = '<path d="M-8-14c0-18 22-18 22 0v36" fill="none" stroke="#FFFBF2" stroke-width="11" stroke-linecap="round"/><path d="M-8-14c0-18 22-18 22 0v36" fill="none" stroke="#C8373B" stroke-width="11" stroke-dasharray="8 9"/>';
    put(-50, berries); put(-22, bauble('#F2B544')); put(12, star); put(42, berries, R - 6); put(66, bauble('#C8373B'));
    put(98, man, R, 180); put(130, berries); put(156, bauble('#7FA9D8')); put(188, cane, R, 10); put(218, star, R, 20); put(243, berries, R + 4);
    node.innerHTML = s;
    const drop = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    drop.setAttribute('transform', `translate(${CX} ${CY - R}) rotate(180)`);
    drop.innerHTML = '<path d="M-7-28h14v10H-7z" fill="#DB9A2B"/><circle r="21" fill="var(--c)"/><path d="M-21 0a21 21 0 0 0 42 0c-10 7-32 7-42 0Z" fill="var(--a)"/><circle cx="-7" cy="-9" r="5" fill="#fff" fill-opacity=".6"/>';
    node.append(drop);
    return drop;
  }

  function setAngle(m, deg) {
    m.wreath.setAttribute('transform', `rotate(${deg.toFixed(2)} ${CX} ${CY})`);
  }

  /** landing ミリ秒かけて回り、当たりのオーナメントが真下に来たところで止まる */
  async function turn(m, landing) {
    if (calm.matches) { setAngle(m, TURN); return; }
    await animate(landing, (t) => {
      const p = 1 - Math.pow(1 - t, 2.3);
      setAngle(m, TURN * (p - 0.02 * Math.sin(Math.PI * t))); // 出だしに少しためを作る
    });
    await animate(620, (t) => setAngle(m, TURN + Math.sin(t * Math.PI * 3) * 6 * (1 - t)));
  }

  /** オーナメントが外れて、毛糸のかごに落ちる */
  async function dropBall(m, onHit) {
    const floor = 374, top = CY + R;
    const place = (y, spin = 0) => m.ball.setAttribute('transform', `translate(${CX} ${y.toFixed(1)}) rotate(${spin.toFixed(1)})`);
    m.drop.setAttribute('visibility', 'hidden');
    m.ball.setAttribute('visibility', 'visible');
    place(top);
    if (calm.matches) { place(floor); return; }
    let y = top, v = -120, hits = 0, last = performance.now();
    await animate(1150, () => {
      const now = performance.now();
      const dt = Math.min(0.03, (now - last) / 1000);
      last = now;
      v += 820 * dt; y += v * dt;
      if (y > floor) {
        y = floor;
        if (v > 60) onHit(Math.pow(0.55, hits++));
        v = v > 60 ? -v * 0.5 : 0;
      }
      place(y, (y - top) * 0.4);
    });
  }

  function restMachine(m) {
    m.ball.setAttribute('visibility', 'hidden');
    m.drop.setAttribute('visibility', 'visible');
    setAngle(m, 0);
  }

  window.Effects = {
    calm, wait, animate, startSnow, confetti, clearConfetti,
    roulette, buildGarland, buildWreath, turn, dropBall, restMachine,
  };
})();
