import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BGM_CROSSFADE_MS,
  BGM_TRACKS,
  DEFAULT_AUDIO_SETTINGS,
  REAL_BGM_FILES,
  SYNTH_SFX_PRESETS,
  computeCrossfadeGains,
  effectiveVolume,
  isLoopingBgmTrack,
  normalizeAudioSettings,
  resolveBgmTrack,
  resolveRealBgmFilename,
} from '../js/core/audio-synth.js';
import { PROFILE_SCHEMA_VERSION, migrateProfile } from '../js/core/profile.js';

test('resolveBgmTrack returns distinct musical keys for village/market/library and battle/boss tracks', () => {
  const vVillage = resolveBgmTrack('village', 'village');
  const vMarket = resolveBgmTrack('village', 'market');
  const vLibrary = resolveBgmTrack('village', 'library');
  const bVillage = resolveBgmTrack('battle', 'village');
  const bMarket = resolveBgmTrack('battle', 'market');
  const bLibrary = resolveBgmTrack('battle', 'library');
  const boss = resolveBgmTrack('boss', 'village');

  assert.ok(BGM_TRACKS && typeof BGM_TRACKS === 'object');
  // Every zone has a distinct key/tonality
  assert.notEqual(vVillage.key, vMarket.key);
  assert.notEqual(vMarket.key, vLibrary.key);
  assert.notEqual(vVillage.key, vLibrary.key);
  assert.notEqual(bVillage.key, bMarket.key);
  assert.notEqual(bMarket.key, bLibrary.key);

  for (const track of [vVillage, vMarket, vLibrary, bVillage, bMarket, bLibrary, boss]) {
    assert.ok(track.bpm > 60 && track.bpm < 200);
    assert.ok(track.stepSec > 0.08 && track.stepSec < 1);
    assert.ok(Array.isArray(track.melody) && track.melody.length >= 8);
    assert.ok(Array.isArray(track.bass) && track.bass.length >= 8);
    assert.ok(track.melody.every((f) => Number.isFinite(f) && f >= 0));
  }
});

test('SYNTH_SFX_PRESETS defines required SFX (hit, crit, dodge, levelup, runeEquip)', () => {
  for (const name of ['hit', 'crit', 'dodge', 'levelup', 'runeEquip', 'click', 'counter', 'win', 'lose']) {
    const preset = SYNTH_SFX_PRESETS[name];
    assert.ok(Array.isArray(preset) && preset.length >= 1, `Missing SFX preset "${name}"`);
    for (const note of preset) {
      assert.ok(Number.isFinite(note.freq) && note.freq > 0);
      assert.ok(Number.isFinite(note.dur) && note.dur > 0);
    }
  }
});

test('normalizeAudioSettings clamps volumes, enforces mute flag, and effectiveVolume returns 0 when muted', () => {
  assert.deepEqual(normalizeAudioSettings(null), DEFAULT_AUDIO_SETTINGS);
  assert.deepEqual(normalizeAudioSettings({ bgmVolume: 1.5, sfxVolume: -0.2, muted: 1 }), {
    bgmVolume: 1,
    sfxVolume: 0,
    muted: true,
  });

  const active = normalizeAudioSettings({ bgmVolume: 0.35, sfxVolume: 0.8, muted: false });
  assert.equal(effectiveVolume(active, 'bgm'), 0.35);
  assert.equal(effectiveVolume(active, 'sfx'), 0.8);

  const muted = { ...active, muted: true };
  assert.equal(effectiveVolume(muted, 'bgm'), 0);
  assert.equal(effectiveVolume(muted, 'sfx'), 0);
});

test('migrateProfile upgrades legacy profile to include per-profile audio settings without losing data', () => {
  assert.ok(PROFILE_SCHEMA_VERSION >= 4);
  const legacyV3 = {
    id: 'p_legacy_audio',
    name: 'Huy',
    hair: '#262b38',
    outfit: '#254a8a',
    job: 'swordsman',
    xp: 310,
    schemaVersion: 3,
    stats: { vocab: 90, grammar: 20, listening: 10, talk: 0 },
    bossesDefeated: ['boss1'],
  };

  const migrated = migrateProfile(legacyV3);
  assert.equal(migrated.schemaVersion, PROFILE_SCHEMA_VERSION);
  assert.equal(migrated.xp, 310);
  assert.deepEqual(migrated.bossesDefeated, ['boss1']);
  assert.deepEqual(migrated.audio, DEFAULT_AUDIO_SETTINGS);

  const withCustom = migrateProfile({
    ...legacyV3,
    audio: { bgmVolume: 0.2, sfxVolume: 0.9, muted: true },
  });
  assert.deepEqual(withCustom.audio, { bgmVolume: 0.2, sfxVolume: 0.9, muted: true });
});

test('real MP3 BGM mapping, one-shot victory loop flag, and 1s crossfade curve work cleanly', () => {
  assert.equal(BGM_CROSSFADE_MS, 1000);
  assert.equal(REAL_BGM_FILES.village, 'village.mp3');
  assert.equal(REAL_BGM_FILES.battle, 'battle.mp3');
  assert.equal(REAL_BGM_FILES.boss, 'boss.mp3');
  assert.equal(REAL_BGM_FILES.victory, 'victory.mp3');

  assert.equal(resolveRealBgmFilename('village', {}), 'village.mp3');
  assert.equal(resolveRealBgmFilename('battle', { battle: 'custom-battle.ogg' }), 'custom-battle.ogg');
  assert.equal(resolveRealBgmFilename('victory', {}), 'victory.mp3');
  assert.equal(resolveRealBgmFilename('unknown', {}), null);

  assert.equal(isLoopingBgmTrack('village'), true);
  assert.equal(isLoopingBgmTrack('battle'), true);
  assert.equal(isLoopingBgmTrack('boss'), true);
  assert.equal(isLoopingBgmTrack('victory'), false);

  const g0 = computeCrossfadeGains(0, 0.5);
  const gMid = computeCrossfadeGains(0.5, 0.5);
  const g1 = computeCrossfadeGains(1, 0.5);
  assert.ok(Math.abs(g0.fadeOut - 0.5) < 1e-6 && Math.abs(g0.fadeIn) < 1e-6);
  assert.ok(gMid.fadeOut > 0.2 && gMid.fadeIn > 0.2);
  assert.ok(Math.abs(g1.fadeOut) < 1e-6 && Math.abs(g1.fadeIn - 0.5) < 1e-6);
});
