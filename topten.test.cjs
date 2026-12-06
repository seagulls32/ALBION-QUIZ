const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(require.resolve('./topten.html'), 'utf8');
const inline = html.split('</section></main><script>')[1].split('function renderBoard(')[0];
const { raw, legacyV3Bank, previousBank, match, norm } = vm.runInNewContext(
  inline + '\n({raw, legacyV3Bank, previousBank, match, norm})'
);
const js = fs.readFileSync(require.resolve('./topten-together.js'), 'utf8');
const { sharedState } = vm.runInNewContext(
  js.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\n({sharedState})'
);

const hit = (question, guess) => Array.from(match(norm(guess), question[1].split('|'), question));

test('all boards, including unmodified legacy versions, have ten complete distinct slots', () => {
  for (const bank of [raw, legacyV3Bank, previousBank]) {
    assert.equal(bank.length, bank === raw ? 30 : 15);
    for (const [question, rawNames, rawValues] of bank) {
      assert.ok(question);
      const names = rawNames.split('|');
      assert.equal(names.length, 10);
      assert.equal(new Set(names.map(norm)).size, 10);
      const values = rawValues.split('|');
      assert.equal(values.length, 10);
      assert.ok(values.every(Boolean));
    }
  }
  assert.ok(raw.every(([question]) => !/all.time|biggest player sales|expensive signings|since April 1999/i.test(question)));
  assert.match(legacyV3Bank[0][0], /Biggest player sales/);
  assert.match(previousBank[8][0], /scope unverified/);
});

test('accepts accented names, installed fan aliases, and sensible typos', () => {
  for (const guess of ['Pascal Groß', 'Gross', 'Grob', 'Pascal Grob']) assert.deepEqual(hit(raw[2], guess), [1]);
  assert.deepEqual(hit(raw[2], 'Welbcek'), [0]);
  assert.deepEqual(hit(raw[2], 'Joao Pedro'), [6]);
  assert.deepEqual(hit(raw[9], 'Joël Veltman'), [9]);
  assert.deepEqual(hit(raw[9], 'JP van Hecke'), [7]);
  assert.deepEqual(hit(raw[5], 'Wolves'), [3]);
  assert.deepEqual(hit(raw[5], 'Man Utd'), [0]);
  assert.deepEqual(hit(raw[5], 'United'), []);
  assert.deepEqual(hit(raw[12], 'Brighton and Hove Albion'), [5]);
});

test('requires a valid correct season and accepts familiar season formats and keeper names', () => {
  for (const guess of ['Sánchez 21/22','Robert Sanchez 2021/22','Sanchez 2021-2022']) {
    assert.deepEqual(hit(raw[7], guess), [0]);
  }
  assert.deepEqual(hit(raw[7], 'Matt Ryan 2017/18'), [2]);
  assert.deepEqual(hit(raw[7], 'Sanchez'), []);
  assert.deepEqual(hit(raw[7], 'Sanchez 2021/25'), []);
  assert.deepEqual(hit(raw[7], 'Sanchez 2023/24'), []);
});

test('duplicate successful guesses never add points or lose lives', () => {
  const state = sharedState({ mode: 'albion-top-ten-v3', bankVersion: 4, host: 'a', deck: [0,1], players: {
    a:{results:{0:{first:{at:1,type:'guess', answer:2}, duplicate:{at:3,type:'guess', answer:2}}}},
    b:{results:{0:{correct:{at:2,type:'guess',answer:1}, miss:{at:4,type:'guess',answer:-1}}}}
  }});
  assert.equal(state.playerCount, 2);
  assert.equal(state.score, 2);
  assert.equal(state.lives, 2);
  assert.deepEqual(Array.from(state.found), [2,1]);
});

test('host advances or ends, and the same ledger produces the same score after reconnect', () => {
  const room = { mode: 'albion-top-ten-v3', bankVersion: 4, host: 'a', deck: [0,1], players: {
    a:{results:{
      0:{reveal:{at:2,type:'reveal'}, next:{at:3,type:'next'}},
      1:{end:{at:7,type:'end'}}
    }},
    b:{results:{
      0:{correct:{at:1,type:'guess',answer:7}, late:{at:4,type:'guess',answer:1}},
      1:{correct:{at:5,type:'guess',answer:7}}
    }}
  }};
  const state = sharedState(room);
  assert.equal(state.phase, 'finished');
  assert.equal(state.round, 1);
  assert.equal(state.lives, 3);
  assert.equal(state.score, 2);
  assert.deepEqual(sharedState(JSON.parse(JSON.stringify(room))), state);
});
