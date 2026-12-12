import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBattle,
  damageFor,
  answer,
  phaseOf,
} from '../js/battle/engine.js';
import { MONSTERS } from '../data/monsters.js';

test('damage base increases by Leitner box', () => {
  assert.equal(damageFor({ box: 1, streak: 0, weakness: 1, fast: false, maxHp: 300 }), 15);
  assert.equal(damageFor({ box: 2, streak: 0, weakness: 1, fast: false, maxHp: 300 }), 20);
  assert.equal(damageFor({ box: 3, streak: 0, weakness: 1, fast: false, maxHp: 300 }), 25);
  assert.equal(damageFor({ box: 5, streak: 0, weakness: 1, fast: false, maxHp: 300 }), 35);
});

test('combo table applies [1, 1, 1.5, 2, 3] and caps at x3', () => {
  // Using box=2 (base=20) so all multipliers produce exact integers
  assert.equal(damageFor({ box: 2, streak: 0, weakness: 1, fast: false, maxHp: 300 }), 20);
  assert.equal(damageFor({ box: 2, streak: 1, weakness: 1, fast: false, maxHp: 300 }), 20);
  assert.equal(damageFor({ box: 2, streak: 2, weakness: 1, fast: false, maxHp: 300 }), 30);
  assert.equal(damageFor({ box: 2, streak: 3, weakness: 1, fast: false, maxHp: 300 }), 40);
  assert.equal(damageFor({ box: 2, streak: 4, weakness: 1, fast: false, maxHp: 300 }), 60);
  assert.equal(damageFor({ box: 2, streak: 9, weakness: 1, fast: false, maxHp: 300 }), 60);
});

test('damage cap (30% of maxHp ceil) applies only to 拼字斬 (skillMult > 1) when exceeding cap', () => {
  // 拼字斬 (skillMult=2) is capped at ceil(30% maxHp)
  assert.equal(
    damageFor({ box: 5, streak: 9, weakness: 3, fast: true, maxHp: 300, skillMult: 2 }),
    90,
  );
  assert.equal(
    damageFor({ box: 5, streak: 4, weakness: 3, fast: true, maxHp: 40, skillMult: 2 }),
    12,
  );
  // Normal attacks & crits (skillMult=1) are NOT capped at 30% so crit clearly exceeds normal
  assert.equal(
    damageFor({ box: 1, streak: 0, weakness: 1, fast: false, maxHp: 40 }),
    15,
  );
  assert.equal(
    damageFor({ box: 1, streak: 0, weakness: 1, fast: true, maxHp: 40 }),
    30,
  );
});

test('wrong answer resets streak, applies counter, and can trigger lose', () => {
  const slime = MONSTERS.slime;
  let state = createBattle(slime, 100);

  // Build streak first
  let res = answer(state, {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.equal(res.state.streak, 1);
  assert.ok(res.events.includes('hit'));

  // Wrong answer resets streak and deals counter damage
  res = answer(res.state, {
    correct: false,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.equal(res.state.streak, 0);
  assert.equal(res.state.playerHp, 100 - slime.counterDamage);
  assert.ok(res.events.includes('counter'));
  assert.equal(res.state.status, 'ongoing');

  // Lethal counter triggers lose
  const lowHpState = createBattle(slime, 5);
  const loseRes = answer(lowHpState, {
    correct: false,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.equal(loseRes.state.playerHp, 0);
  assert.equal(loseRes.state.status, 'lose');
  assert.ok(loseRes.events.includes('counter'));
  assert.ok(loseRes.events.includes('lose'));
});

test('heal +15 every 4 consecutive correct answers, capped at 100', () => {
  const boss = MONSTERS.boss1;
  let state = createBattle(boss, 70);

  for (let i = 0; i < 3; i += 1) {
    const r = answer(state, {
      correct: true,
      box: 1,
      questionType: 'meaning',
      elapsedMs: 6000,
      limitMs: 8000,
      hintLevel: 0,
    });
    assert.ok(!r.events.includes('heal'));
    state = r.state;
  }

  // 4th consecutive correct triggers heal +15 (70 -> 85)
  let r4 = answer(state, {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 6000,
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.ok(r4.events.includes('heal'));
  assert.equal(r4.state.playerHp, 85);

  // Near-full HP caps at 100
  let nearFull = { ...r4.state, playerHp: 92, streak: 3 };
  const rCap = answer(nearFull, {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 6000,
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.ok(rCap.events.includes('heal'));
  assert.equal(rCap.state.playerHp, 100);
});

test('fast answer in first 40% of timeLimit triggers crit and weakness triggers weak event', () => {
  const boss = MONSTERS.boss1;
  const state = createBattle(boss, 100);

  const critRes = answer(state, {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 3200, // exactly 40% of 8000ms
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.ok(critRes.events.includes('crit'));
  assert.equal(critRes.state.lastDamage, 30);

  // Boss in phase 2 is weak to order questions (x3)
  const phase2State = { ...state, enemyHp: 170, phase: 2 };
  const weakRes = answer(phase2State, {
    correct: true,
    box: 1,
    questionType: 'order',
    elapsedMs: 5000,
    limitMs: 0,
    hintLevel: 0,
  });
  assert.ok(weakRes.events.includes('weak'));
  assert.equal(weakRes.state.lastDamage, 45);
});

test('boss phases switch at 60% and 30% HP and emit phase event', () => {
  const boss = MONSTERS.boss1;
  assert.equal(phaseOf({ monster: boss, enemyHp: 300, enemyMaxHp: 300 }), 1);
  assert.equal(phaseOf({ monster: boss, enemyHp: 181, enemyMaxHp: 300 }), 1);
  assert.equal(phaseOf({ monster: boss, enemyHp: 180, enemyMaxHp: 300 }), 2);
  assert.equal(phaseOf({ monster: boss, enemyHp: 91, enemyMaxHp: 300 }), 2);
  assert.equal(phaseOf({ monster: boss, enemyHp: 90, enemyMaxHp: 300 }), 3);
  assert.equal(phaseOf({ monster: boss, enemyHp: 1, enemyMaxHp: 300 }), 3);

  // Transition from Phase 1 to Phase 2 emits 'phase'
  const nearP2 = { ...createBattle(boss, 100), enemyHp: 190, phase: 1 };
  const toP2 = answer(nearP2, {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.equal(toP2.state.phase, 2);
  assert.ok(toP2.events.includes('phase'));

  // Transition from Phase 2 to Phase 3 emits 'phase'
  const nearP3 = { ...toP2.state, enemyHp: 100, phase: 2, streak: 0 };
  const toP3 = answer(nearP3, {
    correct: true,
    box: 1,
    questionType: 'order',
    elapsedMs: 0,
    limitMs: 0,
    hintLevel: 0,
  });
  assert.equal(toP3.state.phase, 3);
  assert.ok(toP3.events.includes('phase'));
});

test('hintLevel 2 resets combo before hit and winning emits win', () => {
  const slime = MONSTERS.slime;
  const highStreak = { ...createBattle(slime, 100), streak: 4, enemyHp: 10 };
  const res = answer(highStreak, {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
    hintLevel: 2,
  });
  assert.equal(res.state.streak, 0);
  assert.equal(res.state.enemyHp, 0);
  assert.equal(res.state.status, 'win');
  assert.ok(res.events.includes('win'));
});

test('wrong answer with dodged=true prevents counter HP loss, resets streak, and emits dodge event', () => {
  const slime = MONSTERS.slime;
  const lowHpWithStreak = { ...createBattle(slime, 5), streak: 3 };

  const dodgedRes = answer(lowHpWithStreak, {
    correct: false,
    dodged: true,
    box: 2,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.equal(dodgedRes.state.playerHp, 5);
  assert.equal(dodgedRes.state.streak, 0);
  assert.equal(dodgedRes.state.wrongCount, 1);
  assert.equal(dodgedRes.state.turn, 1);
  assert.equal(dodgedRes.state.status, 'ongoing');
  assert.deepEqual(dodgedRes.events, ['counter', 'dodge']);

  // dodged=false still applies full counter damage and can lose
  const hitRes = answer(lowHpWithStreak, {
    correct: false,
    dodged: false,
    box: 2,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
    hintLevel: 0,
  });
  assert.equal(hitRes.state.playerHp, 0);
  assert.equal(hitRes.state.status, 'lose');
  assert.deepEqual(hitRes.events, ['counter', 'lose']);
});

test('B4 spellslash skillMult=2 doubles existing damage formula and still respects 30% maxHp cap', () => {
  // Base box=1, streak=0, normal=15 -> x2 = 30 (well below 30% of 300 = 90)
  assert.equal(
    damageFor({ box: 1, streak: 0, weakness: 1, fast: false, maxHp: 300, skillMult: 2 }),
    30,
  );
  // Base box=2, streak=2 (combo 1.5 -> 30), fast=true (crit x2 -> 60), skillMult=2 -> 120 capped at 90
  assert.equal(
    damageFor({ box: 2, streak: 2, weakness: 1, fast: true, maxHp: 300, skillMult: 2 }),
    90,
  );
  // Through answer()
  const boss = MONSTERS.boss1;
  const state = createBattle(boss, 100);
  const res = answer(state, {
    correct: true,
    box: 2,
    questionType: 'spell',
    elapsedMs: 5000,
    limitMs: 0,
    hintLevel: 0,
    skillMult: 2,
  });
  // box=2 base=20 * skillMult 2 = 40
  assert.equal(res.state.lastDamage, 40);
  assert.equal(res.state.enemyHp, boss.maxHp - 40);
});

test('Low-HP 40 Slime edge case: normal < crit clearly, and 拼字斬 does not exceed 30% maxHp', () => {
  const slime = { ...MONSTERS.slime, maxHp: 40, weakTopic: null };
  assert.equal(slime.maxHp, 40);

  const normalHit = answer(createBattle(slime, 100), {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
    hintLevel: 0,
    skillMult: 1,
  });

  const critHit = answer(createBattle(slime, 100), {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 1200, // within 40% of 8000ms -> crit
    limitMs: 8000,
    hintLevel: 0,
    skillMult: 1,
  });

  const spellSlashHit = answer(createBattle(slime, 100), {
    correct: true,
    box: 1,
    questionType: 'spell',
    elapsedMs: 5000,
    limitMs: 0,
    hintLevel: 0,
    skillMult: 2,
  });

  assert.ok(critHit.events.includes('crit'));
  assert.ok(
    normalHit.state.lastDamage < critHit.state.lastDamage,
    `Expected normal (${normalHit.state.lastDamage}) < crit (${critHit.state.lastDamage}) on 40 HP slime`,
  );
  assert.equal(critHit.state.lastDamage, normalHit.state.lastDamage * 2);

  const cap30 = Math.ceil(slime.maxHp * 0.3);
  assert.ok(
    spellSlashHit.state.lastDamage <= cap30,
    `Expected 拼字斬 (${spellSlashHit.state.lastDamage}) <= 30% cap (${cap30})`,
  );
  assert.equal(spellSlashHit.state.lastDamage, cap30);
});
