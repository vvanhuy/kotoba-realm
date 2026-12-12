import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_CONFIG,
  ARENA_FX_CONFIG,
  ARENA_GROUND_PROPS,
  BOOK_CAST_LIFT_Y,
  BOW_ARROW_REST_OFFSET,
  GREATSWORD_SPEC,
  MONSTER_ANIM_NAMES,
  WEAPON_GRIPS,
  analyzeLayoutOcclusion,
  buildTurnSequence,
  computeArenaCamera,
  computeBookHandClearance,
  computeBookPageNormal,
  computeHandCloseupCamera,
  computeNormalizedModelScale,
  computeRectOverlapArea,
  computeSafeModelScale,
  evaluateArenaCheck,
  getHandGripFingerPose,
  getWeaponGrip,
  isArenaPropClear,
  isBowArrowVisible,
  ndcToContainerPx,
  resolveJobId,
  resolveMonsterClipName,
  resolveWeaponId,
  sampleBookPageFlip,
  sampleCameraShake,
  sampleDodgeRing,
  sampleFloatingBookOffset,
  sampleGolemParts,
  sampleHealParticle,
  sampleMonsterIdle,
  sampleMonsterAnim,
  sampleProjectileArc,
  sampleStraightArrow,
  sampleConvergingLetter,
  sampleSwordRuneGlow,
  createMonsterAnimController,
  createPerfMeter,
  createRenderPauseState,
} from '../js/three-d/arena-math.js';
import { sampleActionPose, sampleIdlePose } from '../js/three-d/hero-animator.js';

test('ARENA_CONFIG places hero on left facing right and monster on right facing left', () => {
  assert.ok(ARENA_CONFIG.hero.x < 0);
  assert.ok(ARENA_CONFIG.monster.x > 0);
  assert.ok(ARENA_CONFIG.hero.facingY > 0);
  assert.ok(ARENA_CONFIG.monster.facingY < 0);
  assert.ok(ARENA_CONFIG.camera.angleDeg >= 20 && ARENA_CONFIG.camera.angleDeg <= 30);
  assert.deepEqual(MONSTER_ANIM_NAMES, ['hit', 'attack', 'die', 'windup']); // B3: thêm windup
});

test('computeArenaCamera produces ~22-25 deg JRPG diagonal framing keeping both actors in view and hero face visible', () => {
  const cam = computeArenaCamera(ARENA_CONFIG);
  const dx = cam.position.x - cam.target.x;
  const dz = cam.position.z - cam.target.z;
  const angleDeg = Math.abs((Math.atan2(dx, dz) * 180) / Math.PI);

  assert.ok(dz > 4);
  assert.ok(cam.position.y > 1.2 && cam.position.y < 1.9);
  assert.ok(Math.abs(angleDeg - ARENA_CONFIG.camera.angleDeg) < 1.5);

  // VRM 1.0 forward is +Z rotated by facingY -> (sin(facingY), 0, cos(facingY))
  const heroFwdX = Math.sin(ARENA_CONFIG.hero.facingY);
  const heroFwdZ = Math.cos(ARENA_CONFIG.hero.facingY);
  const toCamX = cam.position.x - ARENA_CONFIG.hero.x;
  const toCamZ = cam.position.z - ARENA_CONFIG.hero.z;
  const toCamLen = Math.hypot(toCamX, toCamZ);
  const dot = (heroFwdX * toCamX + heroFwdZ * toCamZ) / toCamLen;
  // Hero looks right (+X) while angled ~35 deg toward camera -> face clearly visible (dot > 0.7)
  assert.ok(heroFwdX > 0.6);
  assert.ok(dot > 0.7, `Expected hero to face toward camera (dot=${dot.toFixed(2)})`);

  // Slime world height ~0.5-0.65x hero height
  const slimeHeight = ARENA_CONFIG.monster.slimeRawHeight * ARENA_CONFIG.monster.slimeScale;
  const heightRatio = slimeHeight / ARENA_CONFIG.hero.approxHeight;
  assert.ok(heightRatio >= 0.5 && heightRatio <= 0.65, `Unexpected slime/hero ratio ${heightRatio}`);

  // Fill light from camera side + side-front sun (not behind hero)
  assert.ok(ARENA_CONFIG.lights.fill.intensity >= 0.4 && ARENA_CONFIG.lights.fill.intensity <= 0.8);
  assert.ok(ARENA_CONFIG.lights.fill.position.z > 0);
  assert.ok(ARENA_CONFIG.lights.sun.position.z > 0 && ARENA_CONFIG.lights.sun.position.x > 0);
});

test('sampleMonsterIdle animates slime squish/bob and gentle float for placeholders', () => {
  const s0 = sampleMonsterIdle(0, 'slime');
  const sQuarter = sampleMonsterIdle(0.5, 'slime');
  assert.ok(Math.abs(s0.scaleY - 1) < 0.05);
  assert.notEqual(sQuarter.scaleY, s0.scaleY);
  assert.notEqual(sQuarter.scaleX, s0.scaleX);
  assert.equal(sQuarter.opacity, 1);

  const g0 = sampleMonsterIdle(0, 'golem');
  const gHalf = sampleMonsterIdle(0.6, 'golem');
  assert.notEqual(gHalf.offsetY, g0.offsetY);
  assert.equal(gHalf.opacity, 1);
});

test('sampleMonsterAnim handles hit, attack, and die with expected motion and opacity', () => {
  // hit: shakes horizontally, brief flash, returns to rest at t=1
  const hitMid = sampleMonsterAnim('hit', 0.25);
  assert.ok(hitMid.offsetX !== 0 || hitMid.flash > 0);
  assert.ok(hitMid.flash > 0.2);
  assert.equal(hitMid.opacity, 1);
  const hitEnd = sampleMonsterAnim('hit', 1);
  assert.equal(hitEnd.offsetX, 0);
  assert.equal(hitEnd.flash, 0);
  assert.equal(hitEnd.opacity, 1);

  // attack: lunges toward hero (-X) at peak, returns to 0 at t=1
  const atkPeak = sampleMonsterAnim('attack', 0.42);
  assert.ok(atkPeak.offsetX < -0.5);
  assert.equal(atkPeak.opacity, 1);
  const atkEnd = sampleMonsterAnim('attack', 1);
  assert.equal(atkEnd.offsetX, 0);

  // die: shrinks scale and fades opacity to 0
  const dieStart = sampleMonsterAnim('die', 0);
  const dieMid = sampleMonsterAnim('die', 0.5);
  const dieEnd = sampleMonsterAnim('die', 1);
  assert.equal(dieStart.opacity, 1);
  assert.ok(dieMid.scaleX < 1 && dieMid.scaleX > dieEnd.scaleX);
  assert.ok(dieMid.opacity < 1 && dieMid.opacity > 0);
  assert.equal(dieEnd.opacity, 0);
  assert.ok(dieEnd.scaleX < 0.25);
});

test('createMonsterAnimController resolves promises, supports interruption, and rejects unknown names', async () => {
  const ctrl = createMonsterAnimController();
  assert.equal(ctrl.current, 'idle');

  await assert.rejects(() => ctrl.play('dance'), RangeError);
  assert.equal(ctrl.current, 'idle');

  // Play hit -> interrupt with attack -> finish attack
  const pHit = ctrl.play('hit');
  assert.equal(ctrl.current, 'hit');
  ctrl.update(0.12);

  const pAtk = ctrl.play('attack');
  const hitRes = await pHit;
  assert.deepEqual(hitRes, { name: 'hit', interrupted: true });
  assert.equal(ctrl.current, 'attack');

  const midSample = ctrl.update(0.22);
  assert.ok(midSample.offsetX < -0.4);

  ctrl.update(0.5);
  const atkRes = await pAtk;
  assert.deepEqual(atkRes, { name: 'attack', interrupted: false });
  assert.equal(ctrl.current, 'idle');

  // Play die -> holds dead hidden state (opacity 0) after completion until reset
  const pDie = ctrl.play('die');
  const endSample = ctrl.update(1.0);
  const dieRes = await pDie;
  assert.deepEqual(dieRes, { name: 'die', interrupted: false });
  assert.equal(endSample.opacity, 0);
  assert.equal(ctrl.isDefeated, true);

  ctrl.reset();
  assert.equal(ctrl.isDefeated, false);
  assert.equal(ctrl.current, 'idle');
});

test('createRenderPauseState coordinates village pause and arena loop across battle lifecycle', () => {
  const calls = [];
  const state = createRenderPauseState({
    pauseWorld: () => calls.push('pauseWorld'),
    resumeWorld: () => calls.push('resumeWorld'),
  });

  assert.equal(state.worldPaused, false);
  assert.equal(state.arenaActive, false);

  // Entering battle pauses village loop and activates arena loop
  state.enterBattle();
  assert.equal(state.worldPaused, true);
  assert.equal(state.arenaActive, true);
  assert.deepEqual(calls, ['pauseWorld']);

  // Showing result screen stops arena loop while keeping village paused
  state.enterResult();
  assert.equal(state.worldPaused, true);
  assert.equal(state.arenaActive, false);
  assert.deepEqual(calls, ['pauseWorld']);

  // Leaving battle resumes village loop (idempotent on repeated exit)
  state.exitBattle();
  state.exitBattle();
  assert.equal(state.worldPaused, false);
  assert.equal(state.arenaActive, false);
  assert.deepEqual(calls, ['pauseWorld', 'resumeWorld']);

  // Reset clears flags without firing resumeWorld (e.g. returning to title screen)
  state.enterBattle();
  state.reset();
  assert.equal(state.worldPaused, false);
  assert.equal(state.arenaActive, false);
  assert.deepEqual(calls, ['pauseWorld', 'resumeWorld', 'pauseWorld']);
});

test('buildTurnSequence produces ordered step arrays for correct, crit, heal, win, wrong, lose, and reducedMotion', () => {
  // Normal correct answer
  assert.deepEqual(
    buildTurnSequence({ events: ['hit'], reducedMotion: false }),
    ['heroCast', 'projectile', 'monsterHit', 'damageText'],
  );

  // Correct + weak
  assert.deepEqual(
    buildTurnSequence({ events: ['hit', 'weak'], reducedMotion: false }),
    ['heroCast', 'projectile', 'monsterHit', 'damageText', 'weakText'],
  );

  // Critical hit (full motion vs reduced motion) — B5: thêm bước cutIn trước khi bắn cầu phép vàng
  assert.deepEqual(
    buildTurnSequence({ events: ['hit', 'crit'], reducedMotion: false }),
    ['cutIn', 'heroCast', 'projectileCrit', 'critFlash', 'cameraShake', 'critBanner', 'monsterHit', 'damageText'],
  );
  assert.deepEqual(
    buildTurnSequence({ events: ['hit', 'crit'], reducedMotion: true }),
    ['cutIn', 'heroCast', 'projectileCrit', 'critBanner', 'monsterHit', 'damageText'],
  );

  // Correct + MP 4/4 heal
  assert.deepEqual(
    buildTurnSequence({ events: ['hit', 'heal'], reducedMotion: false }),
    ['heroCast', 'projectile', 'monsterHit', 'damageText', 'healParticles', 'healText'],
  );

  // Winning blow
  assert.deepEqual(
    buildTurnSequence({ events: ['hit', 'win'], reducedMotion: false }),
    ['heroCast', 'projectile', 'monsterHit', 'damageText', 'monsterDie', 'heroVictory'],
  );

  // Wrong / timeout (full motion vs reduced motion)
  assert.deepEqual(
    buildTurnSequence({ events: ['counter'], reducedMotion: false }),
    ['monsterAttack', 'heroHit', 'dangerFlash', 'damageText'],
  );
  assert.deepEqual(
    buildTurnSequence({ events: ['counter'], reducedMotion: true }),
    ['monsterAttack', 'heroHit', 'damageText'],
  );

  // Losing blow appends heroDefeat
  assert.deepEqual(
    buildTurnSequence({ events: ['counter', 'lose'], reducedMotion: false }),
    ['monsterAttack', 'heroHit', 'dangerFlash', 'damageText', 'heroDefeat'],
  );
  assert.deepEqual(
    buildTurnSequence({ events: ['counter', 'lose'], reducedMotion: true }),
    ['monsterAttack', 'heroHit', 'damageText', 'heroDefeat'],
  );
});

test('pure 3D FX helpers (projectile arc, camera shake, heal particle, NDC projection) stay bounded', () => {
  assert.ok(ARENA_FX_CONFIG.projectileDurationSec <= 0.4);
  assert.ok(ARENA_FX_CONFIG.floatDurationMs >= 800 && ARENA_FX_CONFIG.floatDurationMs <= 1000);

  const start = { x: -1.1, y: 1.15, z: 0.3 };
  const end = { x: 1.5, y: 0.65, z: -0.25 };
  const p0 = sampleProjectileArc(start, end, 0);
  const pMid = sampleProjectileArc(start, end, 0.5);
  const p1 = sampleProjectileArc(start, end, 1);
  assert.deepEqual(p0, start);
  assert.deepEqual(p1, end);
  assert.ok(pMid.y > (start.y + end.y) / 2); // rises in an arc

  // Camera shake decays to exact zero
  const sMid = sampleCameraShake(0.06, 0.28, 0.14);
  const sEnd = sampleCameraShake(0.28, 0.28, 0.14);
  assert.ok(Math.hypot(sMid.x, sMid.y) > 0);
  assert.deepEqual(sEnd, { x: 0, y: 0 });

  // Heal particle rises and fades out at t=1
  const h0 = sampleHealParticle(0, 12, 0.1);
  const hMid = sampleHealParticle(0, 12, 0.5);
  const hEnd = sampleHealParticle(0, 12, 1);
  assert.ok(hMid.y > h0.y);
  assert.ok(hMid.opacity > 0.3);
  assert.equal(hEnd.opacity, 0);

  // NDC -> container pixel clamps safely inside viewport margins
  const center = ndcToContainerPx(0, 0, 780, 439);
  assert.equal(center.x, 390);
  assert.equal(center.y, 219.5);
  const clamped = ndcToContainerPx(-2.5, 2.5, 359, 214);
  assert.ok(clamped.x >= 28 && clamped.x <= 359 - 28);
  assert.ok(clamped.y >= 24 && clamped.y <= 214 - 24);
});

test('monster windup animation tenses cleanly and can be interrupted by attack', async () => {
  const start = sampleMonsterAnim('windup', 0);
  const mid = sampleMonsterAnim('windup', 0.5);
  const late = sampleMonsterAnim('windup', 0.9);
  assert.equal(start.opacity, 1);
  assert.ok(mid.offsetX > 0);
  assert.ok(mid.scaleY < 1);
  assert.ok(late.flash > 0);

  const ctrl = createMonsterAnimController('slime');
  const pWindup = ctrl.play('windup');
  assert.equal(ctrl.current, 'windup');
  const s = ctrl.update(0.6);
  assert.ok(s.offsetX > 0);

  const pAttack = ctrl.play('attack');
  const windupRes = await pWindup;
  assert.deepEqual(windupRes, { name: 'windup', interrupted: true });
  assert.equal(ctrl.current, 'attack');
  ctrl.update(1.0);
  const atkRes = await pAttack;
  assert.deepEqual(atkRes, { name: 'attack', interrupted: false });
});

test('buildTurnSequence handles dodge success, dodge fail, lose, and reducedMotion', () => {
  assert.deepEqual(
    buildTurnSequence({ events: ['counter', 'dodge'], reducedMotion: false }),
    ['dodgePrompt', 'monsterAttack', 'heroDodge', 'missText'],
  );
  assert.deepEqual(
    buildTurnSequence({ events: ['counter'], dodged: true, reducedMotion: true }),
    ['dodgePrompt', 'monsterAttack', 'heroDodge', 'missText'],
  );
  assert.deepEqual(
    buildTurnSequence({ events: ['counter'], dodged: false, reducedMotion: false }),
    ['dodgePrompt', 'monsterAttack', 'heroHit', 'dangerFlash', 'damageText'],
  );
  assert.deepEqual(
    buildTurnSequence({ events: ['counter'], dodged: false, reducedMotion: true }),
    ['dodgePrompt', 'monsterAttack', 'heroHit', 'damageText'],
  );
  assert.deepEqual(
    buildTurnSequence({ events: ['counter', 'lose'], dodged: false, reducedMotion: false }),
    ['dodgePrompt', 'monsterAttack', 'heroHit', 'dangerFlash', 'damageText', 'heroDefeat'],
  );
});

test('sampleDodgeRing shrinks over [0, 1] and stays non-flashing when reducedMotion is true', () => {
  assert.equal(ARENA_FX_CONFIG.dodgeRingColor, 0xef4444);
  assert.equal(ARENA_FX_CONFIG.dodgeRingBorderColor, 0x991b1b);

  const r0 = sampleDodgeRing(0, { reducedMotion: false });
  const rMid = sampleDodgeRing(0.5, { reducedMotion: false });
  const r1 = sampleDodgeRing(1, { reducedMotion: false });
  assert.ok(r0.outerScale > rMid.outerScale);
  assert.ok(rMid.outerScale > r1.outerScale);
  assert.ok(r1.outerScale > 0);
  assert.ok(rMid.opacity >= 0.65 && rMid.opacity <= 0.95);

  // Reduced motion: opacity stays steady (~0.8, no pulsing/flashing)
  const rmSamples = [0.1, 0.25, 0.4, 0.65, 0.85].map(
    (p) => sampleDodgeRing(p, { reducedMotion: true }).opacity,
  );
  assert.equal(new Set(rmSamples).size, 1);
  assert.equal(rmSamples[0], 0.8);
});

test('B6 resolveMonsterClipName maps boss1 and slime GLB clip names with fallbacks', () => {
  const bossClips = [
    'CharacterArmature|Death',
    'CharacterArmature|Duck',
    'CharacterArmature|HitReact',
    'CharacterArmature|Idle',
    'CharacterArmature|Punch',
    'CharacterArmature|Wave',
    'CharacterArmature|Weapon',
  ];
  assert.equal(resolveMonsterClipName(bossClips, 'idle'), 'CharacterArmature|Idle');
  assert.equal(resolveMonsterClipName(bossClips, 'attack'), 'CharacterArmature|Weapon');
  assert.equal(resolveMonsterClipName(bossClips, 'hit'), 'CharacterArmature|HitReact');
  assert.equal(resolveMonsterClipName(bossClips, 'die'), 'CharacterArmature|Death');
  assert.equal(resolveMonsterClipName(bossClips, 'windup'), 'CharacterArmature|Duck');
  assert.equal(resolveMonsterClipName(bossClips, 'wave'), 'CharacterArmature|Wave');

  // Fallback attack -> Punch when Weapon is absent
  const noWeapon = bossClips.filter((c) => !c.endsWith('Weapon'));
  assert.equal(resolveMonsterClipName(noWeapon, 'attack'), 'CharacterArmature|Punch');

  // Slime GLB clip names (note Quaternius spelling HitRecieve & Bite_Front)
  const slimeClips = [
    'CharacterArmature|Bite_Front',
    'CharacterArmature|Death',
    'CharacterArmature|HitRecieve',
    'CharacterArmature|Idle',
  ];
  assert.equal(resolveMonsterClipName(slimeClips, 'idle'), 'CharacterArmature|Idle');
  assert.equal(resolveMonsterClipName(slimeClips, 'attack'), 'CharacterArmature|Bite_Front');
  assert.equal(resolveMonsterClipName(slimeClips, 'hit'), 'CharacterArmature|HitRecieve');
  assert.equal(resolveMonsterClipName(slimeClips, 'die'), 'CharacterArmature|Death');
  assert.equal(resolveMonsterClipName(slimeClips, 'windup'), 'CharacterArmature|Idle');
});

test('B6 computeNormalizedModelScale targets ~1.2x hero height for boss1 safely', () => {
  const targetBossH = ARENA_CONFIG.hero.approxHeight * 1.2;
  const scale = computeNormalizedModelScale(3.0, targetBossH);
  assert.ok(Math.abs(scale * 3.0 - targetBossH) < 0.001);
  assert.equal(computeNormalizedModelScale(0, targetBossH), 1);
  assert.equal(computeNormalizedModelScale(-2, targetBossH), 1);
});

test('computeSafeModelScale normalizes GLB height and flags out-of-range scales for warning', () => {
  const heroH = ARENA_CONFIG.hero.approxHeight;
  // Normal slime (~1.906m -> ~0.6x hero = 1.116m)
  const slimeRes = computeSafeModelScale(1.9062, heroH * 0.6);
  assert.equal(slimeRes.clamped, false);
  assert.equal(slimeRes.reason, null);
  assert.ok(Math.abs(slimeRes.scale * 1.9062 - heroH * 0.6) < 0.001);

  // Normal boss1 (~2.941m -> ~1.2x hero = 2.232m)
  const bossRes = computeSafeModelScale(2.9411, heroH * 1.2);
  assert.equal(bossRes.clamped, false);
  assert.equal(bossRes.reason, null);
  assert.ok(Math.abs(bossRes.scale * 2.9411 - heroH * 1.2) < 0.001);

  // Un-updated SkinnedMesh bind-pose 100x bloat (e.g. rawHeight = 219.5 -> rawScale ~0.005)
  const tooSmall = computeSafeModelScale(219.5, heroH * 0.6);
  assert.equal(tooSmall.clamped, true);
  assert.equal(tooSmall.reason, 'too-small');
  assert.ok(tooSmall.scale >= 0.05);
  assert.ok(tooSmall.rawScale < 0.05);

  // Microscopic raw mesh (rawHeight = 0.02 -> rawScale > 20)
  const tooLarge = computeSafeModelScale(0.02, heroH * 1.2);
  assert.equal(tooLarge.clamped, true);
  assert.equal(tooLarge.reason, 'too-large');
  assert.ok(tooLarge.scale <= 20);
  assert.ok(tooLarge.rawScale > 20);

  // Invalid inputs fall back safely to scale 1 and flag clamped
  const invalidZero = computeSafeModelScale(0, heroH);
  assert.equal(invalidZero.scale, 1);
  assert.equal(invalidZero.clamped, true);
  assert.equal(invalidZero.reason, 'invalid');

  const invalidNan = computeSafeModelScale(Number.NaN, heroH);
  assert.equal(invalidNan.scale, 1);
  assert.equal(invalidNan.clamped, true);
  assert.equal(invalidNan.reason, 'invalid');
});

test('B6 sampleGolemParts animates idle float, hit explode/reassemble, attack arm swing, and die scatter', () => {
  // Idle floats gently
  const i0 = sampleGolemParts('idle', 0, 0);
  const i1 = sampleGolemParts('idle', 0, 0.7);
  assert.notEqual(i0.torso.y, i1.torso.y);
  assert.equal(i0.opacity, 1);

  // Hit separates blocks outward around ~0.15s (progress ~0.33 of 0.45s) and reassembles at t=1
  const hMid = sampleGolemParts('hit', 0.33, 0);
  const hEnd = sampleGolemParts('hit', 1, 0);
  assert.ok(Math.abs(hMid.leftArm.x) > 0.15 && Math.abs(hMid.rightArm.x) > 0.15);
  assert.ok(hMid.head.y > 0.12);
  assert.equal(hEnd.leftArm.x, 0);
  assert.equal(hEnd.head.y, 0);
  assert.equal(hEnd.opacity, 1);

  // Attack swings arms dramatically
  const atkPeak = sampleGolemParts('attack', 0.45, 0);
  assert.ok(Math.abs(atkPeak.rightArm.rotX) > 0.6 || Math.abs(atkPeak.leftArm.rotX) > 0.6);

  // Die scatters blocks downward/outward and fades to opacity 0
  const dieMid = sampleGolemParts('die', 0.5, 0);
  const dieEnd = sampleGolemParts('die', 1, 0);
  assert.ok(Math.hypot(dieMid.leftArm.x, dieMid.leftArm.z) > 0.2);
  assert.ok(dieEnd.head.y < 0);
  assert.ok(dieEnd.opacity === 0);
});

test('B5 crit cutIn step precedes projectileCrit and keeps total turn duration within ~1.9s', () => {
  assert.equal(ARENA_FX_CONFIG.cutInDurationMs, 600);
  assert.equal(ARENA_FX_CONFIG.cutInReducedMs, 300);

  const normal = buildTurnSequence({ events: ['hit'], reducedMotion: false });
  assert.equal(normal.includes('cutIn'), false);

  const critFull = buildTurnSequence({ events: ['hit', 'crit'], reducedMotion: false });
  assert.ok(critFull.includes('cutIn'));
  assert.ok(critFull.indexOf('cutIn') < critFull.indexOf('projectileCrit'));

  const critReduced = buildTurnSequence({ events: ['hit', 'crit'], reducedMotion: true });
  assert.ok(critReduced.includes('cutIn'));
  assert.ok(critReduced.indexOf('cutIn') < critReduced.indexOf('projectileCrit'));

  // Budget check: cutIn + castLaunchDelay + projectile + monsterHit <= 1900ms
  const totalMs =
    ARENA_FX_CONFIG.cutInDurationMs +
    ARENA_FX_CONFIG.castLaunchDelayMs +
    ARENA_FX_CONFIG.projectileDurationSec * 1000 +
    ARENA_CONFIG.monsterAnim.hitDurationSec * 1000;
  assert.ok(totalMs <= 1900, `Crit turn total ${totalMs}ms exceeds 1900ms budget`);
});

test('Task 6 arena ground props stay clear of hero, monster, dodge ring, and hero foot sightline', () => {
  assert.ok(Array.isArray(ARENA_GROUND_PROPS) && ARENA_GROUND_PROPS.length >= 16);
  for (const prop of ARENA_GROUND_PROPS) {
    assert.ok(
      isArenaPropClear(prop.x, prop.z),
      `Arena prop (${prop.kind} at ${prop.x},${prop.z}) encroaches on hero/monster/dodge zone`,
    );
  }
  // Specifically reject spots right on hero or inside dodge ring
  assert.equal(isArenaPropClear(ARENA_CONFIG.hero.x, ARENA_CONFIG.hero.z), false);
  assert.equal(isArenaPropClear(ARENA_CONFIG.hero.x + 0.8, ARENA_CONFIG.hero.z), false);
  assert.equal(isArenaPropClear(ARENA_CONFIG.monster.x, ARENA_CONFIG.monster.z), false);
});

test('Task 6 resolveJobId normalizes swordsman/mage/archer IDs and zh labels', () => {
  assert.equal(resolveJobId('swordsman'), 'swordsman');
  assert.equal(resolveJobId('劍士'), 'swordsman');
  assert.equal(resolveJobId('mage'), 'mage');
  assert.equal(resolveJobId('法師'), 'mage');
  assert.equal(resolveJobId('archer'), 'archer');
  assert.equal(resolveJobId('弓手'), 'archer');
  assert.equal(resolveJobId('unknown'), 'swordsman');
  assert.equal(resolveJobId(null), 'swordsman');
});

test('Monster framing at 1280x800 keeps full body of slime, golem, and boss clear of all HUD panels', () => {
  // Pure pinhole perspective projection matching Three.js PerspectiveCamera.lookAt
  const W = 1264;
  const H = 784;
  const cam = computeArenaCamera(ARENA_CONFIG);

  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };

  const forward = norm(sub(cam.target, cam.position));
  const right = norm(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  const f = 1 / Math.tan(((cam.fov * Math.PI) / 180) / 2);
  const aspect = W / H;

  const projectPoint = (pt) => {
    const rel = sub(pt, cam.position);
    const vx = dot(rel, right);
    const vy = dot(rel, up);
    const vz = dot(rel, forward);
    const ndcX = (vx * (f / aspect)) / vz;
    const ndcY = (vy * f) / vz;
    return { x: (ndcX * 0.5 + 0.5) * W, y: (-ndcY * 0.5 + 0.5) * H };
  };

  const projectBox = (cx, cy0, cz, w, h, d) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const dx of [-w / 2, w / 2]) {
      for (const dy of [0, h]) {
        for (const dz of [-d / 2, d / 2]) {
          const p = projectPoint({ x: cx + dx, y: cy0 + dy, z: cz + dz });
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y);
          maxY = Math.max(maxY, p.y);
        }
      }
    }
    return { minX, maxX, minY, maxY };
  };

  const enemyHud = { x0: 1008, x1: 1248, y0: 12, y1: 92 };
  const playerHud = { x0: 948, x1: 1248, y0: 660, y1: 768 };
  const cmdBox = { x0: 16, x1: 536, y0: 520, y1: 768 };
  const overlaps = (b, r) => b.minX < r.x1 && b.maxX > r.x0 && b.minY < r.y1 && b.maxY > r.y0;

  const monsters = [
    { name: 'slime', w: 1.32, h: 1.12, d: 1.29 },
    { name: 'golem', w: 1.65, h: 1.8, d: 0.7 },
    { name: 'boss1', w: 2.73, h: 2.23, d: 1.55 },
  ];

  for (const m of monsters) {
    const b = projectBox(ARENA_CONFIG.monster.x, ARENA_CONFIG.monster.y, ARENA_CONFIG.monster.z, m.w, m.h, m.d);
    assert.ok(b.minX >= 0 && b.maxX <= W && b.minY >= 0 && b.maxY <= H, `${m.name} clipped out of viewport`);
    assert.equal(overlaps(b, enemyHud), false, `${m.name} overlaps enemy HUD`);
    assert.equal(overlaps(b, playerHud), false, `${m.name} overlaps bottom-right hero HUD`);
    assert.equal(overlaps(b, cmdBox), false, `${m.name} overlaps bottom-left command box`);
  }

  // Hero must remain visible from head (y=1.86) down to knees (y=0.50) above the command box (~270px max tall -> top y=498)
  const heroHead = projectPoint({ x: ARENA_CONFIG.hero.x, y: ARENA_CONFIG.hero.approxHeight, z: ARENA_CONFIG.hero.z });
  const heroKnee = projectPoint({ x: ARENA_CONFIG.hero.x, y: 0.5, z: ARENA_CONFIG.hero.z });
  assert.ok(heroHead.y >= 60, `Hero head too close to top edge (y=${heroHead.y.toFixed(1)})`);
  assert.ok(heroKnee.y <= 490, `Hero knee obscured by command/result panel (knee y=${heroKnee.y.toFixed(1)} > 490)`);
});

test('Task 1 analyzeLayoutOcclusion & evaluateArenaCheck compute exact overlap % and pass/fail verdicts', () => {
  // Simple rectangle overlap
  assert.equal(
    computeRectOverlapArea(
      { left: 0, top: 0, right: 100, bottom: 100 },
      { left: 50, top: 50, right: 150, bottom: 150 },
    ),
    2500,
  );
  assert.equal(
    computeRectOverlapArea(
      { left: 0, top: 0, right: 50, bottom: 50 },
      { left: 60, top: 60, right: 100, bottom: 100 },
    ),
    0,
  );

  // Multiple overlapping panels should union without double-counting shared area
  const actor = { left: 100, top: 100, right: 200, bottom: 300 }; // 100 x 200 = 20,000 px^2
  const panels = [
    { name: 'HUD A', left: 100, top: 250, right: 200, bottom: 320 }, // covers 100x50 = 5,000 (25%)
    { name: 'HUD B', left: 150, top: 250, right: 220, bottom: 320 }, // overlaps HUD A on 50x50 -> union still 5,000 (25%)
    { name: 'Far HUD', left: 500, top: 0, right: 600, bottom: 50 }, // 0%
  ];
  const occ = analyzeLayoutOcclusion(actor, panels);
  assert.equal(occ.actorArea, 20000);
  assert.equal(occ.overlaps.length, 2);
  assert.equal(occ.overlaps[0].name, 'HUD A');
  assert.equal(occ.overlaps[0].overlapPct, 25);
  assert.equal(occ.overlaps[1].name, 'HUD B');
  assert.equal(occ.overlaps[1].overlapPct, 12.5);
  assert.equal(occ.totalOverlapPct, 25);

  // Verdict thresholds: height ratio in [0.5, 1.4], occlusion < 5%
  const passVerdict = evaluateArenaCheck({
    heroHeightM: 1.86,
    monsterHeightM: 2.23,
    monsterOverlapPct: 0,
  });
  assert.equal(passVerdict.pass, true);
  assert.equal(passVerdict.heightOk, true);
  assert.equal(passVerdict.occlusionOk, true);

  const failTooSmall = evaluateArenaCheck({
    heroHeightM: 1.86,
    monsterHeightM: 0.4,
    monsterOverlapPct: 0,
  });
  assert.equal(failTooSmall.pass, false);
  assert.equal(failTooSmall.heightOk, false);

  const failOccluded = evaluateArenaCheck({
    heroHeightM: 1.86,
    monsterHeightM: 1.12,
    monsterOverlapPct: 6.2,
  });
  assert.equal(failOccluded.pass, false);
  assert.equal(failOccluded.occlusionOk, false);
});

test('Task 4 portrait 375x812 camera pulls back and widens FOV so hero and all monsters stay inside viewport clear of mobile HUDs', () => {
  const W = 367;
  const H = 804;
  const aspect = W / H;
  const landscapeCam = computeArenaCamera(ARENA_CONFIG, 1264 / 784);
  const portraitCam = computeArenaCamera(ARENA_CONFIG, aspect);

  // Portrait camera widens FOV and pulls back compared to landscape
  assert.ok(portraitCam.fov > landscapeCam.fov, 'Expected portrait FOV > landscape FOV');
  const landDist = Math.hypot(
    landscapeCam.position.x - landscapeCam.target.x,
    landscapeCam.position.z - landscapeCam.target.z,
  );
  const portDist = Math.hypot(
    portraitCam.position.x - portraitCam.target.x,
    portraitCam.position.z - portraitCam.target.z,
  );
  assert.ok(portDist > landDist, 'Expected portrait camera distance > landscape distance');

  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };

  const forward = norm(sub(portraitCam.target, portraitCam.position));
  const right = norm(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  const f = 1 / Math.tan(((portraitCam.fov * Math.PI) / 180) / 2);

  const projectBox = (cx, cy0, cz, w, h, d) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const dx of [-w / 2, w / 2]) {
      for (const dy of [0, h]) {
        for (const dz of [-d / 2, d / 2]) {
          const rel = sub({ x: cx + dx, y: cy0 + dy, z: cz + dz }, portraitCam.position);
          const vx = dot(rel, right);
          const vy = dot(rel, up);
          const vz = dot(rel, forward);
          const px = (((vx * (f / aspect)) / vz) * 0.5 + 0.5) * W;
          const py = (-((vy * f) / vz) * 0.5 + 0.5) * H;
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
      }
    }
    return { minX, maxX, minY, maxY };
  };

  const actors = [
    { name: 'hero', x: ARENA_CONFIG.hero.x, z: ARENA_CONFIG.hero.z, w: 0.7, h: 1.86, d: 0.5 },
    { name: 'slime', x: ARENA_CONFIG.monster.x, z: ARENA_CONFIG.monster.z, w: 1.32, h: 1.12, d: 1.29 },
    { name: 'golem', x: ARENA_CONFIG.monster.x, z: ARENA_CONFIG.monster.z, w: 1.65, h: 1.8, d: 0.7 },
    // Include real rotated boss1.glb world bounds (width ~2.50m, depth ~1.86m, centered slightly right due to trident)
    { name: 'boss1', x: ARENA_CONFIG.monster.x + 0.25, z: ARENA_CONFIG.monster.z - 0.15, w: 2.5, h: 2.23, d: 1.86 },
  ];

  for (const a of actors) {
    const b = projectBox(a.x, 0, a.z, a.w, a.h, a.d);
    assert.ok(
      b.minX >= 10 && b.maxX <= W - 18,
      `${a.name} horizontally clipped or too close to edge on 375x812: ${b.minX.toFixed(1)}..${b.maxX.toFixed(1)} (W=${W})`,
    );
    assert.ok(b.minY >= 140, `${a.name} overlaps top mobile HUD + phase badge (minY=${b.minY.toFixed(1)})`);
    assert.ok(b.maxY <= 500, `${a.name} overlaps bottom mobile command box (maxY=${b.maxY.toFixed(1)})`);
  }
});

test('Task 5 createPerfMeter averages 10s FPS windows and triggers low-FPS fallback below 50 FPS', () => {
  const reports = [];
  const lowTriggers = [];
  const meter = createPerfMeter({
    label: 'battle(boss1)',
    windowSec: 10,
    lowFpsThreshold: 50,
    onReport: (r) => reports.push(r),
    onLowFps: (r) => lowTriggers.push(r),
  });

  // Window 1: 600 frames at 1/60s = 10s -> 60 FPS (healthy, no fallback)
  for (let i = 0; i < 600; i += 1) {
    meter.sample(1 / 60);
  }
  assert.equal(reports.length, 1);
  assert.equal(reports[0].label, 'battle(boss1)');
  assert.ok(Math.abs(reports[0].avgFps - 60) < 0.2);
  assert.equal(reports[0].isLowFps, false);
  assert.equal(lowTriggers.length, 0);

  // Window 2: 400 frames at 1/40s = 10s -> 40 FPS (< 50 -> triggers onLowFps once)
  for (let i = 0; i < 400; i += 1) {
    meter.sample(0.025);
  }
  assert.equal(reports.length, 2);
  assert.ok(Math.abs(reports[1].avgFps - 40) < 0.2);
  assert.equal(reports[1].isLowFps, true);
  assert.equal(lowTriggers.length, 1);

  // Window 3: still low FPS -> reports again, but onLowFps is idempotent (only fires once per reset)
  for (let i = 0; i < 400; i += 1) {
    meter.sample(0.025);
  }
  assert.equal(reports.length, 3);
  assert.equal(lowTriggers.length, 1);

  // Reset with new label clears counters cleanly
  meter.reset('battle(slime)');
  for (let i = 0; i < 500; i += 1) {
    meter.sample(0.02);
  }
  assert.equal(reports.length, 4);
  assert.equal(reports[3].label, 'battle(slime)');
  assert.ok(Math.abs(reports[3].avgFps - 50) < 0.2);
  assert.equal(reports[3].isLowFps, false);
});

test('WEAPON_GRIPS and getWeaponGrip define valid separate grips for sword, floating book, and vertical bow', () => {
  assert.equal(resolveWeaponId('swordsman'), 'sword');
  assert.equal(resolveWeaponId('mage'), 'book');
  assert.equal(resolveWeaponId('archer'), 'bow');
  assert.equal(resolveWeaponId('bow'), 'bow');
  assert.equal(resolveWeaponId('book'), 'book');
  assert.equal(resolveWeaponId('sword'), 'sword');

  for (const weaponId of ['sword', 'book', 'bow']) {
    const raw = WEAPON_GRIPS[weaponId];
    assert.ok(raw && raw.position && raw.rotation, `WEAPON_GRIPS.${weaponId} must define position and rotation`);
    for (const axis of ['x', 'y', 'z']) {
      assert.ok(Number.isFinite(raw.position[axis]), `${weaponId}.position.${axis} must be finite`);
      assert.ok(Number.isFinite(raw.rotation[axis]), `${weaponId}.rotation.${axis} must be finite`);
    }
  }

  // Book floats open horizontally at right hip-chest height, ~0.55-0.60m outward & slightly forward
  const book = getWeaponGrip('mage', 1);
  assert.equal(book.attachTarget, 'heroAnchor');
  assert.equal(book.gripHand, null);
  assert.ok(Math.abs(book.position.x) >= 0.48 && Math.abs(book.position.x) <= 0.68);
  assert.ok(book.position.y >= 1.05 && book.position.y <= 1.30);
  assert.ok(book.position.z >= 0.12 && book.position.z <= 0.4);

  // Bow attaches to leftHand, upright vertical compensation, grip centered in palm
  const bow = getWeaponGrip('archer', 1);
  assert.equal(bow.attachTarget, 'leftHand');
  assert.equal(bow.gripHand, 'left');
  assert.ok(bow.position.y < 0, 'Bow grip should sit in the palm (-Y)');
  assert.ok(Math.abs(bow.rotation.z) >= 1.0 && Math.abs(bow.rotation.z) <= 1.45, 'Bow must rotate to stand upright');

  // Sword attaches to rightHand, handle in palm, blade angled downward forward
  const sword = getWeaponGrip('swordsman', 1);
  assert.equal(sword.attachTarget, 'rightHand');
  assert.equal(sword.gripHand, 'right');
  assert.ok(sword.position.y < 0, 'Sword handle should sit in the palm (-Y)');
  assert.ok(Math.abs(sword.rotation.x - Math.PI / 2) < 0.35);
  assert.ok(Math.abs(sword.rotation.z) > 0.15);

  // VRM 0.x conjugation flips X and Z while preserving Y
  const bowVrm0 = getWeaponGrip('bow', -1);
  assert.equal(bowVrm0.position.x, -bow.position.x);
  assert.equal(bowVrm0.position.y, bow.position.y);
  assert.equal(bowVrm0.position.z, -bow.position.z);
  assert.equal(bowVrm0.rotation.z, -bow.rotation.z);
});

test('getHandGripFingerPose curls all 5 fingers into a fist with opposite left/right Z signs', () => {
  const left = getHandGripFingerPose('left', 1);
  const right = getHandGripFingerPose('right', 1);

  const requiredSegments = [
    'ThumbProximal',
    'ThumbIntermediate',
    'ThumbDistal',
    'IndexProximal',
    'IndexIntermediate',
    'IndexDistal',
    'MiddleProximal',
    'MiddleIntermediate',
    'MiddleDistal',
    'RingProximal',
    'RingIntermediate',
    'RingDistal',
    'LittleProximal',
    'LittleIntermediate',
    'LittleDistal',
  ];

  for (const seg of requiredSegments) {
    const lBone = left[`left${seg}`];
    const rBone = right[`right${seg}`];
    assert.ok(lBone, `Missing left${seg}`);
    assert.ok(rBone, `Missing right${seg}`);
    for (const axis of ['x', 'y', 'z']) {
      assert.ok(Number.isFinite(lBone[axis]) && Number.isFinite(rBone[axis]));
    }
  }

  // Index/Middle/Ring/Little curl into palm (-Y): right curls +Z, left curls -Z
  assert.ok(right.rightIndexProximal.z > 0.8);
  assert.ok(left.leftIndexProximal.z < -0.8);
  assert.deepEqual(getHandGripFingerPose(null, 1), {});
});

test('sampleFloatingBookOffset animates gently and freezes under prefers-reduced-motion; computeHandCloseupCamera frames weapon closely', () => {
  const still = sampleFloatingBookOffset(1.5, { reducedMotion: true });
  assert.deepEqual(still, { dx: 0, dy: 0, dz: 0, dRotY: 0, dRotZ: 0 });

  const moving = sampleFloatingBookOffset(1.1, { reducedMotion: false });
  assert.ok(Math.abs(moving.dy) <= 0.08 && (Math.abs(moving.dy) > 0.001 || Math.abs(moving.dRotY) > 0.001));

  const target = { x: -1.6, y: 0.95, z: 0.1 };
  for (const weaponId of ['sword', 'book', 'bow']) {
    const cam = computeHandCloseupCamera(target, { weaponId });
    assert.ok(cam.fov >= 28 && cam.fov <= 42);
    const dist = Math.hypot(
      cam.position.x - cam.lookAt.x,
      cam.position.y - cam.lookAt.y,
      cam.position.z - cam.lookAt.z,
    );
    assert.ok(dist >= 0.5 && dist <= 1.35, `Expected closeup distance 0.5-1.35m for ${weaponId}, got ${dist}`);
  }
});

test('sampleStraightArrow flies straight to monster and sampleConvergingLetter gathers letters into spell orb', () => {
  const start = { x: -1.0, y: 1.2, z: 0.2 };
  const end = { x: 0.8, y: 0.9, z: -2.2 };

  const a0 = sampleStraightArrow(start, end, 0);
  const aMid = sampleStraightArrow(start, end, 0.5);
  const a1 = sampleStraightArrow(start, end, 1);
  assert.deepEqual(a0, start);
  assert.deepEqual(a1, end);
  // Straight trajectory: midpoint Y stays strictly linear (no tall 0.42m spell-orb arc)
  assert.ok(Math.abs(aMid.x - (start.x + end.x) / 2) < 1e-6);
  assert.ok(Math.abs(aMid.y - (start.y + end.y) / 2) < 0.04);
  assert.ok(Math.abs(aMid.z - (start.z + end.z) / 2) < 1e-6);

  // Converging letters start spread out around book and converge to orb center at t=1
  const lStart = sampleConvergingLetter(0, 6, 0.05);
  const lMid = sampleConvergingLetter(0, 6, 0.5);
  const lEnd = sampleConvergingLetter(0, 6, 1);
  const rStart = Math.hypot(lStart.x, lStart.y, lStart.z);
  const rMid = Math.hypot(lMid.x, lMid.y, lMid.z);
  const rEnd = Math.hypot(lEnd.x, lEnd.y, lEnd.z);
  assert.ok(rStart > 0.18, `Expected spread-out letters near t=0, got r=${rStart}`);
  assert.ok(rMid < rStart && rEnd < 0.02, `Expected letters to converge into orb: ${rStart} -> ${rMid} -> ${rEnd}`);
  assert.ok(lMid.opacity > 0.5);
});

test('Task 2 Bow hides arrow at idle, shows only during cast/shoot on outer edge of hand without finger clipping', () => {
  assert.equal(isBowArrowVisible('idle'), false);
  assert.equal(isBowArrowVisible('hit'), false);
  assert.equal(isBowArrowVisible('dodge'), false);
  assert.equal(isBowArrowVisible('victory'), false);
  assert.equal(isBowArrowVisible('defeat'), false);
  assert.equal(isBowArrowVisible('cast'), true);
  assert.equal(isBowArrowVisible('shoot'), true);

  // Outer shelf offset keeps arrow outside grip shaft and above curled fingers
  assert.ok(Math.abs(BOW_ARROW_REST_OFFSET.x) >= 0.032, 'Arrow must sit on outer edge of bow/hand');
  assert.ok(BOW_ARROW_REST_OFFSET.y >= 0.04, 'Arrow must rest above hand grip without piercing fingers');
});

test('Task 2 Floating Grimoire stays >= 0.3m from rightHand in both idle and cast poses, bobs +-4cm, and flips pages fast on cast', () => {
  const bookGrip = getWeaponGrip('mage', 1);
  const idlePose = sampleIdlePose(0);

  // Check clearance across idle cycle
  for (const sec of [0, 0.5, 1.0, 2.0, 3.0]) {
    const p = sampleIdlePose(sec);
    const bob = sampleFloatingBookOffset(sec, { reducedMotion: false });
    assert.ok(Math.abs(bob.dy) <= 0.041, `Book bob should stay within +-4cm, got ${bob.dy}`);
    const bookCenter = {
      x: bookGrip.position.x + bob.dx,
      y: bookGrip.position.y + bob.dy,
      z: bookGrip.position.z + bob.dz,
    };
    const dist = computeBookHandClearance(p, bookCenter);
    assert.ok(dist >= 0.3, `Book center too close to rightHand at idle t=${sec}s: ${dist.toFixed(3)}m`);
  }

  // Check clearance across full castBook and cast animations (book lifts to shoulder height during cast)
  const castBookPos = {
    x: bookGrip.position.x,
    y: bookGrip.position.y + BOOK_CAST_LIFT_Y,
    z: bookGrip.position.z,
  };
  assert.ok(castBookPos.y >= 1.35 && castBookPos.y <= 1.55, `Cast book should lift to shoulder height, got y=${castBookPos.y}`);
  for (const animName of ['castBook', 'cast']) {
    for (let i = 0; i <= 10; i += 1) {
      const progress = i / 10;
      const { pose } = sampleActionPose(animName, progress, idlePose);
      const dist = computeBookHandClearance(pose, castBookPos);
      assert.ok(
        dist >= 0.3,
        `Book center too close to rightHand during ${animName} at t=${progress}: ${dist.toFixed(3)}m`,
      );
    }
  }

  // Horizontal open book orientation: page normal points UP (+Y) tilted gently 15-20 deg toward camera (angle with +Y <= 25 deg)
  const baseNormal = computeBookPageNormal(bookGrip.rotation);
  assert.ok(baseNormal.normal.y > 0.9, `Expected upward page normal (+Y), got ny=${baseNormal.normal.y}`);
  assert.ok(baseNormal.normal.z > 0.15, `Expected gentle tilt toward viewer (+Z), got nz=${baseNormal.normal.z}`);
  assert.ok(
    baseNormal.angleFromUpDeg >= 14 && baseNormal.angleFromUpDeg <= 22,
    `Expected 15-20 deg page tilt from vertical +Y, got ${baseNormal.angleFromUpDeg.toFixed(1)} deg`,
  );

  // Throughout full idle bob/yaw sway (+-10 deg around Y), page normal stays upward with angle <= 25 deg
  for (let i = 0; i < 20; i += 1) {
    const off = sampleFloatingBookOffset(i * 0.35, { reducedMotion: false });
    assert.ok(Math.abs(off.dRotY) <= (10.5 * Math.PI) / 180, `Yaw sway must stay within +-10 deg, got ${off.dRotY}`);
    const rot = {
      x: bookGrip.rotation.x,
      y: bookGrip.rotation.y + off.dRotY,
      z: bookGrip.rotation.z + off.dRotZ,
    };
    const sampled = computeBookPageNormal(rot);
    assert.ok(sampled.normal.y > 0, 'Page normal must always point upward');
    assert.ok(
      sampled.angleFromUpDeg <= 25,
      `Page normal angle with +Y exceeded 25 deg: ${sampled.angleFromUpDeg.toFixed(1)}`,
    );
  }

  // Letters rise upward from open page surface into spell orb above the book
  const l0 = sampleConvergingLetter(0, 6, 0.05);
  const l1 = sampleConvergingLetter(0, 6, 0.85);
  assert.ok(l1.y > l0.y, `Letters should rise upward from page surface (${l0.y} -> ${l1.y})`);

  // Page flip is faster & wider during cast than idle, and zero under reducedMotion
  assert.equal(sampleBookPageFlip(0.4, { casting: true, reducedMotion: true }), 0);
  let maxIdle = 0;
  let maxCast = 0;
  for (let i = 0; i < 40; i += 1) {
    const t = i * 0.02;
    maxIdle = Math.max(maxIdle, Math.abs(sampleBookPageFlip(t, { casting: false })));
    maxCast = Math.max(maxCast, Math.abs(sampleBookPageFlip(t, { casting: true })));
  }
  assert.ok(maxCast > maxIdle * 2, `Cast page flip (${maxCast}) should be much faster/wider than idle (${maxIdle})`);
});

test('Task 2 Kotoba Greatsword defines ~1.1m dark steel blade (#2b2f3a) and 0.4s rune glow + crit teal-gold aura', () => {
  assert.equal(GREATSWORD_SPEC.bladeColor, '#2b2f3a');
  assert.ok(GREATSWORD_SPEC.bladeLengthM >= 1.0 && GREATSWORD_SPEC.bladeLengthM <= 1.2);
  assert.equal(GREATSWORD_SPEC.glowDurationSec, 0.4);

  const idleGlow = sampleSwordRuneGlow(-1);
  const hitPeak = sampleSwordRuneGlow(0.12, { crit: false });
  const hitAfter = sampleSwordRuneGlow(0.45, { crit: false });
  const critPeak = sampleSwordRuneGlow(0.12, { crit: true });

  assert.ok(hitPeak.emissiveIntensity > idleGlow.emissiveIntensity * 2);
  assert.equal(hitPeak.auraOpacity, 0);
  assert.equal(hitAfter.emissiveIntensity, idleGlow.emissiveIntensity);

  assert.ok(critPeak.emissiveIntensity > hitPeak.emissiveIntensity);
  assert.ok(critPeak.auraOpacity > 0.5);
  assert.ok(critPeak.critBlend > 0.3);
});
