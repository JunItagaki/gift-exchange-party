/*
 * 進行役。状態を1つ持ち、場面（phase）に合わせて画面を描き直す。
 *
 *   setup  名前の入力
 *   pick   引く人を決める
 *   ready  選ばれた人がリースを回す（当たるプレゼントが決まっている回は、回さずに受け取る）
 *   reveal だれのプレゼントかを発表
 *   done   全員分の結果
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const FX = window.Effects;
  const STORE = 'gift-exchange-party/v1';
  const MAX_PEOPLE = 40;
  const MAX_NAME = 12;

  /* 1人1つの色と柄。くつした・プレゼント・発表画面で同じものを使う */
  const COLORS = [ // 地の色, 差し色, 紙の上の文字色, 地の色の上の文字色
    ['#C8373B', '#FFF3DF', '#B02D32', '#FFFBF2'], ['#3F7D57', '#F6C768', '#2F6A46', '#FFFBF2'],
    ['#3D6CA6', '#FFF3DF', '#2C5C97', '#FFFBF2'], ['#EDB14A', '#C8373B', '#9A5B0A', '#4B2E24'],
    ['#D56F86', '#FFF3DF', '#B34563', '#FFFBF2'], ['#77569A', '#F6C768', '#664488', '#FFFBF2'],
    ['#FBEBD0', '#C8373B', '#B02D32', '#4B2E24'], ['#2E8585', '#FFE3B8', '#1F6C6C', '#FFFBF2'],
  ];
  const PATTERNS = [
    '<circle cx="10" cy="10" r="4"/><circle cx="30" cy="30" r="4"/>',
    '<path d="M-5 25 25-5M-5 45 45-5M15 45l30-30" stroke="X" stroke-width="5"/>',
    '<path d="M10 3v14M4 6.5l12 7M4 13.5l12-7M30 23v14M24 26.5l12 7M24 33.5l12-7" stroke="X" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M0 0h20v40H0zM0 0h40v20H0z" opacity=".5"/>',
    '<path d="M10 2l6 9h-3l5 7H2l5-7H4ZM30 22l6 9h-3l5 7H22l5-7h-3Z"/>',
    '<path d="M10 3l2 5 5 .5-4 3.5 1.5 5L10 14l-4.5 3L7 12 3 8.5 8 8ZM30 23l2 5 5 .5-4 3.5 1.5 5L30 34l-4.5 3 1.5-5-4-3.5 5-.5Z"/>',
  ];

  const empty = () => ({ phase: 'setup', people: [], draws: [], current: null, nextId: 1 });
  let state = load();
  let busy = false;
  let newcomer = null;
  const machine = { wreath: $('wreath'), ball: $('ball'), drop: null };

  /* ---------- 保存 ---------- */
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && Array.isArray(s.people) && Array.isArray(s.draws)) return Object.assign(empty(), s);
    } catch (e) { /* 保存が使えない環境では毎回まっさらで始める */ }
    return empty();
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* 同上 */ }
  }

  /* ---------- 状態の読み取り ---------- */
  const person = (id) => state.people.find((p) => p.id === id);
  const drawersLeft = () => state.people.map((p) => p.id).filter((id) => !state.draws.some((d) => d.drawer === id));
  const giftsLeft = () => state.people.map((p) => p.id).filter((id) => !state.draws.some((d) => d.giver === id));
  /** 引く前から当たるプレゼントが1つに決まっている回なら、その用意した人のID */
  function fixedGift() {
    if (state.phase !== 'ready') return null;
    const list = Lottery.choices(state.current, drawersLeft(), giftsLeft());
    return list.length === 1 ? list[0] : null;
  }
  const san = (name) => (/(さん|サン|くん|クン|君|ちゃん|チャン|様|さま|先生|先輩|部長|課長|社長)$/.test(name) ? name : name + 'さん');
  const width = (s) => [...s].reduce((n, c) => n + (c.codePointAt(0) < 0x2000 ? 0.66 : 1), 0);

  /* ---------- 描画 ---------- */
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  function icon(id, cls = '') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + id);
    svg.setAttribute('aria-hidden', 'true');
    if (cls) svg.setAttribute('class', cls);
    svg.append(use);
    return svg;
  }
  /** その人の色と柄を CSS 変数として渡す */
  function dress(node, id) {
    const i = Math.max(0, state.people.findIndex((p) => p.id === id));
    const [c, a, deep, on] = COLORS[i % COLORS.length];
    const art = PATTERNS[(i + Math.floor(i / COLORS.length)) % PATTERNS.length].replaceAll('"X"', `"${a}"`);
    const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><g fill="${a}" opacity=".42">${art}</g></svg>`;
    const vars = { '--c': c, '--a': a, '--deep': deep, '--on': on, '--pat': `url("data:image/svg+xml,${encodeURIComponent(tile)}")` };
    for (const [k, v] of Object.entries(vars)) node.style.setProperty(k, v);
    return node;
  }
  const giftIcon = (id, cls) => dress(icon('i-gift', cls), id);

  function stocking(name, i, id) {
    const w = width(name);
    const latin = /^[\x20-\x7e]+$/.test(name); // 英字の名前は単語の途中で折り返さない
    const cols = w > (latin ? 6 : 4.5) ? 2 : 1;
    const text = el('span', { textContent: name });
    const li = dress(el('li', { className: 'stocking' }, icon('i-stocking', 'sock'), el('div', { className: 'stocking-name' }, text)), id);
    if (cols === 1) text.style.whiteSpace = 'nowrap';
    li.style.setProperty('--fs', cols === 2 ? 0.27 : 0.42);
    li.style.setProperty('--rows', cols === 2 ? Math.ceil(w / 2 + 0.5) : Math.max(2, latin ? w * 0.88 : w));
    li.style.setProperty('--i', i);
    return li;
  }

  function renderStockings() {
    const box = $('stockings');
    const list = state.people;
    // 21人以上は2段に分けてつるす
    const many = list.length > 20;
    box.toggleAttribute('data-many', many);
    box.style.setProperty('--count', Math.max(5, many ? Math.ceil(list.length / 2) : list.length));
    if (!list.length) {
      box.replaceChildren(...['よ', 'う', 'こ', 'そ'].map((c, i) => {
        const li = stocking(c, i);
        const [base, accent, , on] = COLORS[i];
        li.style.setProperty('--c', base); li.style.setProperty('--a', accent); li.style.setProperty('--on', on);
        return li;
      }));
      return;
    }
    box.replaceChildren(...list.map((p, i) => {
      const li = stocking(p.name, i, p.id);
      li.dataset.id = p.id;
      const got = state.draws.find((d) => d.drawer === p.id);
      if (got) li.prepend(giftIcon(got.giver, 'stuffed'));
      li.classList.toggle('is-done', !!got && state.phase !== 'done');
      li.classList.toggle('is-now', p.id === state.current && state.phase === 'ready');
      li.classList.toggle('is-new', p.id === newcomer);
      if (state.phase === 'setup') {
        const x = el('button', { type: 'button', className: 'stocking-x' });
        x.setAttribute('aria-label', san(p.name) + 'を外す');
        x.onclick = () => removePerson(p.id);
        li.append(x);
      }
      return li;
    }));
    $('under-tree').replaceChildren(...list.slice(0, 13).map((p) => giftIcon(p.id, p.id === newcomer ? 'is-new' : '')));
    newcomer = null;
  }

  function renderGifts() {
    const left = giftsLeft();
    $('left').textContent = 'あと' + left.length + '個';
    document.querySelector('.board').dataset.size = state.people.length > 24 ? 'l' : state.people.length > 12 ? 'm' : 's';
    $('gifts').replaceChildren(...state.people.map((p) => {
      const name = el('b', { textContent: p.name });
      const li = dress(el('li', { className: 'gift' }), p.id);
      li.dataset.id = p.id;
      const draw = state.draws.find((d) => d.giver === p.id);
      if (draw) {
        const to = person(draw.drawer).name;
        li.classList.add('is-gone');
        li.style.setProperty('--n', Math.max(4, width(p.name) + width(to)));
        li.style.setProperty('--n1', Math.max(3, width(p.name)));
        li.append(name, icon('i-arrow'), el('b', { textContent: to }));
        li.setAttribute('aria-label', `${san(p.name)}のプレゼントは${san(to)}へ`);
      } else {
        li.style.setProperty('--n', Math.max(3, width(p.name)));
        li.classList.toggle('is-mine', state.phase === 'ready' && p.id === state.current);
        li.append(icon('i-bow'), name);
      }
      return li;
    }));
  }

  function renderResults() {
    $('pairs').replaceChildren(...state.draws.map((d) => {
      const from = person(d.giver).name, to = person(d.drawer).name;
      const li = el('li', {}, el('b', { textContent: from }), giftIcon(d.giver), icon('i-arrow', 'arrow'), el('b', { textContent: to }));
      li.style.setProperty('--n', Math.max(width(from), width(to)));
      li.setAttribute('aria-label', `${san(from)}から${san(to)}へ`);
      return li;
    }));
  }

  function line() {
    const n = state.people.length, left = drawersLeft().length;
    switch (state.phase) {
      case 'setup':
        if (!n) return 'いらっしゃい！今日はだれが来ているかな？';
        if (n === 1) return `${san(state.people[0].name)}、ようこそ！あと1人いれば始められるよ`;
        return `${n}人そろったよ。みんないるかな？`;
      case 'pick':
        if (left === n) return 'さあ、はじめはだれの番かな？';
        if (left === 1) return 'いよいよ最後のひとり！';
        return '次は、だれの番かな？';
      case 'ready':
        if (!fixedGift()) return `${san(person(state.current).name)}、どうぞ！リースを回してね`;
        if (left === 1) return `最後は${san(person(state.current).name)}！残りものには福があるよ`;
        return `${san(person(state.current).name)}のプレゼントは、もう決まっているよ`;
      case 'done': return 'みんな、メリークリスマス！';
      default: return 'メリークリスマス！';
    }
  }
  function say(text) { if ($('bubble').textContent !== text) $('bubble').textContent = text; }

  function render({ focus = true } = {}) {
    const n = state.people.length;
    document.body.dataset.phase = state.phase;
    document.body.toggleAttribute('data-people', n > 0);
    renderStockings();
    renderGifts();
    renderResults();
    say(line());

    $('progress').textContent = state.phase === 'setup' ? (n ? `参加する人 ${n}人` : '')
      : state.phase === 'done' ? `${n}人みんなに届きました` : `${state.draws.length + (state.phase === 'reveal' ? 0 : 1)}人目 / 全${n}人`;
    $('primary').textContent = {
      setup: '交換会をはじめる', pick: 'だれの番か決める', ready: fixedGift() ? 'プレゼントを受け取る' : 'リースを回す', reveal: '発表中', done: '同じメンバーでもう一度',
    }[state.phase];
    $('primary').disabled = state.phase === 'setup' && n < 2;
    $('undo').disabled = state.phase === 'pick' && !state.draws.length;
    showReveal();
    if (focus && state.phase !== 'setup') (state.phase === 'reveal' ? $('next') : $('primary')).focus({ preventScroll: true });
  }

  function showReveal() {
    const on = state.phase === 'reveal';
    $('app').inert = on;
    $('reveal').hidden = !on;
    if (!on) { $('reveal').classList.remove('is-entering'); return; }
    const { drawer, giver } = state.draws[state.draws.length - 1];
    const from = san(person(giver).name), to = san(person(drawer).name);
    $('giver').textContent = from;
    dress($('reveal'), giver);
    $('giver').style.setProperty('--n', Math.max(3.2, width(from) + 0.3));
    $('from').textContent = from;
    $('to').textContent = to;
    document.querySelector('.handover').style.setProperty('--n', width(from) + width(to));
    $('handover-text').textContent = `${from}は、${to}にプレゼントを渡してください。`;
    $('next').textContent = drawersLeft().length ? '渡しました！次の人へ' : '渡しました！みんなの結果へ';
  }

  /** 状態を変えて保存し、描き直す */
  function go(patch) {
    Object.assign(state, patch);
    save();
    render();
  }

  function setBusy(on) {
    busy = on;
    document.body.toggleAttribute('data-busy', on);
    ['primary', 'undo', 'reset'].forEach((id) => { $(id).disabled = on; });
  }

  /* ---------- 名前の入力 ---------- */
  /** まとめて追加する。追加できなかった名前を返す */
  function addNames(text) {
    const names = text.split(/[、，,\n\r\t]+/).map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
    const errors = [], failed = [];
    const reject = (name, why) => { failed.push(name); errors.push(why); };
    for (const name of names) {
      if (state.people.length >= MAX_PEOPLE) { reject(name, errors.length ? '' : `参加できるのは${MAX_PEOPLE}人までです。`); continue; }
      if ([...name].length > MAX_NAME) { reject(name, `「${name}」は長すぎます。${MAX_NAME}文字以内にしてください。`); continue; }
      if (state.people.some((p) => p.name === name)) { reject(name, `「${name}」はもう参加しています。同じ名前の人は、区別できる呼び方にしてください。`); continue; }
      newcomer = 'p' + state.nextId++;
      state.people.push({ id: newcomer, name });
    }
    $('entry-error').textContent = errors.join('');
    if (names.length > failed.length) { save(); Sound.unlock(); Sound.tick(state.people.length); }
    render();
    return failed;
  }
  function removePerson(id) {
    state.people = state.people.filter((p) => p.id !== id);
    $('entry-error').textContent = '';
    save();
    render();
    $('name').focus({ preventScroll: true });
  }

  /* ---------- 進行 ---------- */
  async function pick() {
    const left = drawersLeft();
    const winner = Lottery.pickDrawer(left);
    if (left.length === 1) { Sound.chosen(); return go({ phase: 'ready', current: winner }); } // 1人だけなら選ぶまでもない
    setBusy(true);
    say('だれかな、だれかな？');
    document.body.toggleAttribute('data-picking', true);
    const els = [...$('stockings').children].filter((li) => left.includes(li.dataset.id));
    const { finished } = FX.roulette(els, els.find((li) => li.dataset.id === winner), {
      duration: 4200, minSteps: 22, onTick: Sound.tick,
    });
    await finished;
    await FX.wait(450);
    document.body.removeAttribute('data-picking');
    Sound.chosen();
    setBusy(false);
    go({ phase: 'ready', current: winner });
  }

  async function spin() {
    const drawer = state.current;
    const giver = Lottery.drawGift(drawer, drawersLeft(), giftsLeft());
    if (fixedGift()) return handOver(drawer, giver);
    setBusy(true);
    say('くるくるくる…');
    dress(document.querySelector('.machine'), giver); // 当たりのオーナメントを、用意した人の色にする
    const els = [...$('gifts').children].filter((li) => !li.classList.contains('is-gone') && li.dataset.id !== drawer);
    const target = els.find((li) => li.dataset.id === giver);
    // プレゼントの山が画面の外にはみ出しているときは、見える位置まで送る
    document.querySelector('.board').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const { landing, finished } = FX.roulette(els, target, {
      duration: els.length === 1 ? 3600 : 6400, minSteps: 30, onTick: Sound.musicBox,
    });
    await Promise.all([finished, FX.turn(machine, landing)]);
    target.classList.add('is-lit');
    target.scrollIntoView({ block: 'nearest' });
    say('ころん！');
    await FX.dropBall(machine, (vol) => Sound.knock(vol));

    const from = machine.ball.getBoundingClientRect();
    const shown = reveal(drawer, giver, from); // 発表画面がかぶさってから、かげでリースを元に戻す
    FX.restMachine(machine);
    await shown;
  }

  /**
   * 当たるプレゼントが決まっている回。リースは回さず、サンタが鈴を鳴らして
   * そのプレゼントをひょいと持ち上げ、そこから発表画面を広げる。
   */
  async function handOver(drawer, giver) {
    setBusy(true);
    say('はい、どうぞ！');
    const target = [...$('gifts').children].find((li) => li.dataset.id === giver);
    document.querySelector('.board').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    target.scrollIntoView({ block: 'nearest' });
    document.body.toggleAttribute('data-giving', true);
    document.body.toggleAttribute('data-ringing', true);
    target.classList.add('is-lit', 'is-given');
    Sound.chosen();
    await FX.wait(FX.calm.matches ? 500 : 1250);
    const from = target.getBoundingClientRect();
    document.body.removeAttribute('data-giving');
    document.body.removeAttribute('data-ringing');
    await reveal(drawer, giver, from);
  }

  /** 発表画面を、from（オーナメントやプレゼントの位置）から丸く広げて出す */
  async function reveal(drawer, giver, from) {
    const x = from.left + from.width / 2, y = from.top + from.height / 2;
    setBusy(false);
    $('reveal').classList.add('is-entering');
    go({ phase: 'reveal', current: null, draws: state.draws.concat({ drawer, giver }) });
    Sound.chime();
    if (!FX.calm.matches && $('reveal').animate) {
      $('reveal').animate(
        [{ clipPath: `circle(${Math.min(from.width, from.height) / 2}px at ${x}px ${y}px)` }, { clipPath: `circle(150vmax at ${x}px ${y}px)` }],
        { duration: 650, easing: 'cubic-bezier(.6,0,.6,1)' },
      );
      await FX.wait(2700);
      if (state.phase === 'reveal') FX.confetti($('confetti'));
    }
  }

  function next() {
    FX.clearConfetti();
    const left = drawersLeft();
    if (left.length === 1) { Sound.chosen(); return go({ phase: 'ready', current: left[0] }); } // 最後の1人は選ぶまでもない
    if (left.length) return go({ phase: 'pick' });
    go({ phase: 'done' });
    celebrate();
  }

  function celebrate() {
    Sound.jingle();
    FX.confetti($('confetti'), 260);
    document.body.toggleAttribute('data-ringing', true);
    setTimeout(() => document.body.removeAttribute('data-ringing'), 4600);
  }

  /** ひとつ前の操作の手前まで戻す */
  function undo() {
    if (state.phase === 'ready') return go({ phase: 'pick', current: null });
    const last = state.draws[state.draws.length - 1];
    if (last) go({ phase: 'ready', current: last.drawer, draws: state.draws.slice(0, -1) });
  }

  function ask(text, yes, action) {
    $('confirm-text').textContent = text;
    $('confirm-yes').textContent = yes;
    $('confirm-yes').onclick = () => { $('confirm').close(); action(); };
    $('confirm').showModal();
  }
  function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { $('toast').hidden = true; }, 2400);
  }
  async function copyResults() {
    const text = ['クリスマス プレゼント交換会の結果', ...state.draws.map((d) => `${person(d.giver).name} → ${person(d.drawer).name}`)].join('\n');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const area = el('textarea', { value: text });
      document.body.append(area);
      area.select();
      ok = document.execCommand('copy');
      area.remove();
    }
    toast(ok ? '結果をコピーしました' : 'コピーできませんでした。画面を撮影して残してください');
  }

  /* ---------- 操作 ---------- */
  $('entry').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('name');
    if (input.value.trim()) input.value = addNames(input.value).join('、');
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: 'nearest' });
  });
  $('name').addEventListener('keydown', (e) => {
    // 日本語変換を確定する Enter では追加しない
    if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault();
  });
  $('name').addEventListener('paste', (e) => {
    const text = e.clipboardData.getData('text');
    if (/[\n\t]/.test(text.trim())) { e.preventDefault(); e.target.value = addNames(text).join('、'); }
  });

  $('primary').addEventListener('click', () => {
    if (busy) return;
    Sound.unlock();
    if (state.phase === 'setup') go({ phase: 'pick', draws: [], current: null });
    else if (state.phase === 'pick') pick();
    else if (state.phase === 'ready') spin();
    else if (state.phase === 'done') {
      ask('同じメンバーで、はじめから引き直します。いまの結果は消えます。', 'もう一度はじめる', () => go({ phase: 'pick', draws: [], current: null }));
    }
  });
  $('machine').addEventListener('click', () => { if (!busy && state.phase === 'ready') { Sound.unlock(); spin(); } });
  $('next').addEventListener('click', () => { Sound.unlock(); next(); });
  $('redraw').addEventListener('click', () => { FX.clearConfetti(); undo(); });
  $('undo').addEventListener('click', undo);
  $('copy').addEventListener('click', copyResults);
  const backToSetup = () => ask('名前の入力に戻ります。メンバーは残りますが、ここまでの結果は消えます。', '入力に戻る', () => go({ phase: 'setup', draws: [], current: null }));
  $('reset').addEventListener('click', backToSetup);
  $('edit').addEventListener('click', backToSetup);
  $('confirm-no').addEventListener('click', () => $('confirm').close());

  $('sound').addEventListener('click', () => {
    Sound.enabled = !Sound.enabled;
    $('sound').setAttribute('aria-pressed', Sound.enabled);
    Sound.unlock();
    Sound.tick();
  });
  $('full').hidden = !document.fullscreenEnabled;
  $('full').addEventListener('click', () => {
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (p) p.catch(() => toast('このブラウザでは全画面にできません'));
  });

  /* ---------- 開始 ---------- */
  // 題字の旗。まん中がゆるくたれるように下げ幅と傾きを付ける
  const letters = [...'プレゼント交換会'];
  $('bunting').innerHTML = letters.map((c, i) => {
    const t = (i / (letters.length - 1)) * 2 - 1;
    const [base, , , on] = COLORS[[0, 3, 1, 4, 2, 0, 3, 1][i]];
    return `<svg viewBox="0 0 100 122" style="--sag:${((1 - t * t) * 12).toFixed(1)}%;--tilt:${(-t * 5).toFixed(1)}deg"><path d="M-6 6h112" stroke="#8A5A3C" stroke-width="4"/><path d="M4 6h92v112L50 96 4 118Z" fill="${base}"/><path d="M12 14h76v90L50 86l-38 18Z" fill="none" stroke="${on}" stroke-opacity=".55" stroke-width="2.5" stroke-dasharray="7 5"/><text x="50" y="69" fill="${on}">${c}</text></svg>${i === 4 ? '<i></i>' : ''}`;
  }).join('');
  FX.buildGarland($('i-swag'), $('garland'));
  machine.drop = FX.buildWreath(machine.wreath);
  FX.startSnow($('snow'));
  render({ focus: false });
})();
