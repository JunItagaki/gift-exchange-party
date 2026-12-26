/*
 * 抽選ロジック（画面に依存しない純粋な関数だけを置く）
 *
 * ルール
 *  - 自分が用意したプレゼントは自分では引かない
 *  - 途中でどう引いても、最後の1人が「自分のプレゼントしか残っていない」状態にならない
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Lottery = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const buf = new Uint32Array(1);

  /** 0 以上 max 未満の整数を偏りなく返す */
  function randomInt(max) {
    const limit = Math.floor(0x100000000 / max) * max;
    do {
      globalThis.crypto.getRandomValues(buf);
    } while (buf[0] >= limit);
    return buf[0] % max;
  }

  function shuffle(list, rand = randomInt) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** 次に引く人を選ぶ */
  function pickDrawer(remainingDrawers, rand = randomInt) {
    if (!remainingDrawers.length) throw new Error('引く人が残っていません');
    return remainingDrawers[rand(remainingDrawers.length)];
  }

  /**
   * drawer が引くプレゼント（＝用意した人のID）を選ぶ。
   *
   * 残り全員分の「だれがどれを受け取るか」を、だれも自分のものに当たらない組み合わせが
   * 出るまでシャッフルし、その中から drawer の分だけを採用する。
   * 成立する組み合わせが必ず1つ残るので、終盤で行き詰まらない。
   */
  function drawGift(drawer, remainingDrawers, remainingGifts, rand = randomInt) {
    if (remainingDrawers.length !== remainingGifts.length) {
      throw new Error('引く人とプレゼントの数が合っていません');
    }
    const me = remainingDrawers.indexOf(drawer);
    if (me < 0) throw new Error('この人はもう引き終わっています');
    if (remainingGifts.length === 1 && remainingGifts[0] === drawer) {
      throw new Error('自分のプレゼントしか残っていません');
    }
    for (;;) {
      const gifts = shuffle(remainingGifts, rand);
      if (remainingDrawers.every((d, i) => d !== gifts[i])) return gifts[me];
    }
  }

  /**
   * drawer が引く可能性のあるプレゼントの一覧。1つだけなら、引く前から結果が決まっている。
   *
   * 自分のものは引けない。さらに、それを引くと最後の1人に自分のものだけが残るものも引けない。
   * （残りが2人以上いれば、だれも自分のものに当たらない組み合わせは必ず作れる）
   */
  function choices(drawer, remainingDrawers, remainingGifts) {
    const others = remainingDrawers.filter((d) => d !== drawer);
    return remainingGifts.filter((gift) => {
      if (gift === drawer) return false;
      const rest = remainingGifts.filter((g) => g !== gift);
      return !(others.length === 1 && rest[0] === others[0]);
    });
  }

  return { randomInt, shuffle, pickDrawer, drawGift, choices };
});
