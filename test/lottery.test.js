'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pickDrawer, drawGift, randomInt } = require('../js/lottery.js');

function playAll(n) {
  let drawers = Array.from({ length: n }, (_, i) => 'p' + i);
  let gifts = drawers.slice();
  const result = [];
  while (drawers.length) {
    const drawer = pickDrawer(drawers);
    const giver = drawGift(drawer, drawers, gifts);
    result.push([drawer, giver]);
    drawers = drawers.filter((d) => d !== drawer);
    gifts = gifts.filter((g) => g !== giver);
  }
  return result;
}

test('2〜40人のどの人数でも、全員が他の人のプレゼントを1つずつ受け取る', () => {
  for (let n = 2; n <= 40; n++) {
    for (let round = 0; round < 30; round++) {
      const result = playAll(n);
      assert.equal(new Set(result.map((r) => r[0])).size, n);
      assert.equal(new Set(result.map((r) => r[1])).size, n);
      assert.ok(result.every(([drawer, giver]) => drawer !== giver));
    }
  }
});

test('残り2人のとき、最後の人が自分のプレゼントに当たる引き方をしない', () => {
  for (let i = 0; i < 500; i++) {
    // a が c を引くと b に自分の b しか残らないので、a は必ず b を引く
    assert.equal(drawGift('a', ['a', 'b'], ['b', 'c']), 'b');
  }
});

test('だれのプレゼントに当たるかに偏りがない（5人・1人目）', () => {
  const people = ['a', 'b', 'c', 'd', 'e'];
  const count = { b: 0, c: 0, d: 0, e: 0 };
  const rounds = 20000;
  for (let i = 0; i < rounds; i++) count[drawGift('a', people, people)]++;
  for (const c of Object.values(count)) {
    assert.ok(Math.abs(c / rounds - 0.25) < 0.02, JSON.stringify(count));
  }
});

test('randomInt は範囲内の整数を返す', () => {
  for (let i = 0; i < 5000; i++) {
    const v = randomInt(7);
    assert.ok(Number.isInteger(v) && v >= 0 && v < 7);
  }
});
