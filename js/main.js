// SPA entry point: routes Title -> 3D Starting Village -> Battle / NPC Dialogue overlays,
// manages HUD + audio unlock, and exposes ?debug=1 hooks only when explicitly requested.

import { getStatus as getAiStatus, onStatusChange as onAiStatusChange } from './ai/ai-client.js';
import { openBattle } from './battle/battle-ui.js';
import {
  DAILY_DUNGEON_STAGES,
  applyDailyDungeonClear,
  buildDailyDungeonPool,
  canClaimDailyReward,
  summarizeDailyDungeonRun,
} from './battle/daily-dungeon.js';
import {
  computeAnalyticsSummary,
  loadAnalytics,
  recordVisitAndSession,
  recordVisitDay,
} from './core/analytics.js';
import { audio } from './core/audio.js';
import { loadCards } from './core/data.js';
import { formatRank, getLang, initLang, setLang, t } from './core/i18n.js';
import { createGuestProfile, createPlaytestTracker } from './core/playtest.js';
import {
  JOBS,
  exportFilename,
  exportSave,
  getActive,
  listProfiles,
  saveProfile,
} from './core/profile.js';
import { levelOf, rankOf, xpForLevel } from './core/progression.js';
import { getAttempts, getCardStats, recordAttempt } from './core/storage.js';
import { speak } from './core/tts.js';
import { esc, toast } from './core/ui.js';
import { getZoneById } from './core/zones.js';
import { openBestiary } from './screens/bestiary.js';
import { openGrimoire } from './screens/grimoire.js';
import { showLoadingDemo, showLoadingOverlay } from './screens/loading.js';
import { openWorldMap } from './screens/map.js';
import { openPlaytestFeedbackModal } from './screens/playtest-feedback.js';
import { openRunes } from './screens/runes.js';
import { openStatus } from './screens/status.js';
import { formatIntroPageCounter, mountTitle, renderChibiSvg } from './screens/title.js';
import {
  areBattleModelsSettled,
  getPreloadedHeroVrm,
  preloadBattleModels,
  preloadHeroVrm,
  subscribeModelLoadProgress,
} from './three-d/arena.js';
import { createRenderPauseState } from './three-d/arena-math.js';
import {
  disposeWorld,
  getVillagePerfStats,
  initWorld,
  isWorldPaused,
  onInteract,
  onSignHover,
  pauseWorld,
  refreshWorldLabels,
  resumeWorld,
  setVillageZoom,
  setWorldZoneTheme,
  updateWorldProfile,
} from './world/scene.js';
import {
  GUILD_QUEST_OPTIONS,
  evaluateGuildChoice,
  getSignTranslation,
} from './world/world-english.js';

const RANK_ORDER = { F: 0, E: 1, D: 2, C: 3, B: 4 };

const worldCanvas = document.getElementById('world-canvas');
const hudRoot = document.getElementById('hud-root');
const screenRoot = document.getElementById('screen-root');
const overlayRoot = document.getElementById('overlay-root');

let currentProfile = null;
let worldInitialized = false;
let unsubscribeInteract = null;
let unsubscribeSignHover = null;
let unsubscribeAi = null;
let activeDialogueTimer = null;
let signTooltipTimer = null;
let playtestTracker = null;
const sessionStartedAt = Date.now();
let analyticsFlushed = false;
const battleRenderPause = createRenderPauseState({ pauseWorld, resumeWorld });

function isDebugMode() {
  try {
    return new URLSearchParams(window.location.search).get('debug') === '1';
  } catch {
    return false;
  }
}

function flushAnalyticsSession() {
  if (analyticsFlushed) return;
  analyticsFlushed = true;
  recordVisitAndSession({ startedAtMs: sessionStartedAt, endedAtMs: Date.now() });
}

function jobNameOf(jobId) {
  const found = JOBS.find((item) => item.id === jobId || item.name === jobId);
  return found ? t(`job.${found.id}.name`) : String(jobId || t('job.default'));
}

function aiStatusLabel(status) {
  if (status === 'loading') return t('hud.aiLoading');
  if (status === 'ready') return t('hud.aiReady');
  if (status === 'error') return t('hud.aiError');
  return t('hud.aiIdle');
}

function downloadSave(profile) {
  try {
    const json = exportSave(profile.id);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = exportFilename(profile);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(t('settings.exportDone'));
  } catch (err) {
    toast(err?.message || t('settings.exportError'));
  }
}

function clearDialogueTimer() {
  if (activeDialogueTimer) {
    clearInterval(activeDialogueTimer);
    activeDialogueTimer = null;
  }
}

function renderHud() {
  if (!hudRoot || !currentProfile) return;

  const rank = rankOf(currentProfile.xp, currentProfile.bossesDefeated);
  const level = levelOf(currentProfile.xp);
  const floorXp = xpForLevel(level);
  const ceilXp = xpForLevel(level + 1);
  const span = Math.max(1, ceilXp - floorXp);
  const progressXp = Math.max(0, currentProfile.xp - floorXp);
  const xpPct = Math.min(100, Math.round((progressXp / span) * 100));
  const aiStatus = getAiStatus();

  hudRoot.innerHTML = `
    <div class="hud-bar">
      <div class="hud-player-card">
        <span class="chibi-badge hud-avatar">${renderChibiSvg(currentProfile.hair, currentProfile.outfit)}</span>
        <div class="hud-player-info">
          <div class="hud-name-row">
            <span class="hud-name" id="kr-hud-name"></span>
            <span class="rank-badge hud-rank">${esc(formatRank(rank))}</span>
            <span class="hud-lv">${esc(t('common.levelPrefix'))}${level}</span>
          </div>
          <div class="hud-meters">
            <div class="hud-meter-row">
              <span class="hud-meter-label">${esc(t('common.hp'))}</span>
              <div class="hud-meter-track">
                <div class="hud-meter-fill is-hp" style="width: 100%"></div>
              </div>
              <span class="hud-meter-val">100/100</span>
            </div>
            <div class="hud-meter-row">
              <span class="hud-meter-label">${esc(t('common.xp'))}</span>
              <div class="hud-meter-track">
                <div class="hud-meter-fill is-xp" style="width: ${xpPct}%"></div>
              </div>
              <span class="hud-meter-val">${currentProfile.xp}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="hud-right">
        <div class="hud-actions">
          <button type="button" class="hud-icon-btn" id="kr-hud-map" aria-label="${esc(t('hud.map'))}" title="${esc(t('hud.map'))}">
            <span aria-hidden="true">🗺️</span>
            <span class="hud-btn-label">${esc(t('hud.map'))}</span>
          </button>
          <button type="button" class="hud-icon-btn" id="kr-hud-runes" aria-label="${esc(t('hud.runes'))}" title="${esc(t('hud.runes'))}">
            <span aria-hidden="true">🔮</span>
            <span class="hud-btn-label">${esc(t('hud.runes'))}</span>
          </button>
          <button type="button" class="hud-icon-btn" id="kr-hud-bestiary" aria-label="${esc(t('hud.bestiary'))}" title="${esc(t('hud.bestiary'))}">
            <span aria-hidden="true">📘</span>
            <span class="hud-btn-label">${esc(t('hud.bestiary'))}</span>
          </button>
          <button type="button" class="hud-icon-btn" id="kr-hud-grimoire" aria-label="${esc(t('hud.grimoire'))}" title="${esc(t('hud.grimoire'))}">
            <span aria-hidden="true">📖</span>
            <span class="hud-btn-label">${esc(t('hud.grimoire'))}</span>
          </button>
          <button type="button" class="hud-icon-btn" id="kr-hud-status" aria-label="${esc(t('hud.status'))}" title="${esc(t('hud.status'))}">
            <span aria-hidden="true">🪪</span>
            <span class="hud-btn-label">${esc(t('hud.status'))}</span>
          </button>
          <button type="button" class="hud-icon-btn" id="kr-hud-settings" aria-label="${esc(t('hud.settings'))}" title="${esc(t('hud.settings'))}">
            <span aria-hidden="true">⚙️</span>
            <span class="hud-btn-label">${esc(t('hud.settings'))}</span>
          </button>
        </div>

        <div class="hud-ai-pill" id="kr-hud-ai-pill">
          <span class="hud-ai-dot is-${esc(aiStatus)}" id="kr-hud-ai-dot"></span>
          <span id="kr-hud-ai-label">${esc(aiStatusLabel(aiStatus))}</span>
        </div>
      </div>
    </div>

    <div class="hud-sign-tooltip kr-dq-panel" id="kr-sign-tooltip" hidden></div>
    <div class="hud-bottom-tip">${esc(t('hud.worldTip'))}</div>
  `;

  const nameEl = hudRoot.querySelector('#kr-hud-name');
  if (nameEl) nameEl.textContent = currentProfile.name;

  hudRoot.querySelector('#kr-hud-map')?.addEventListener('click', () => {
    audio.sfx('click');
    openMapFlow();
  });
  hudRoot.querySelector('#kr-hud-runes')?.addEventListener('click', () => {
    audio.sfx('click');
    openRunesFlow();
  });
  hudRoot.querySelector('#kr-hud-bestiary')?.addEventListener('click', () => {
    audio.sfx('click');
    openBestiaryFlow();
  });
  hudRoot.querySelector('#kr-hud-grimoire')?.addEventListener('click', () => {
    audio.sfx('click');
    if (!currentProfile) return;
    clearDialogueTimer();
    pauseWorld();
    const handle = openGrimoire(currentProfile, {
      container: overlayRoot,
      onClose() {
        resumeWorld();
      },
    });
    if (!handle) {
      resumeWorld();
    }
  });
  hudRoot.querySelector('#kr-hud-status')?.addEventListener('click', () => {
    audio.sfx('click');
    if (!currentProfile) return;
    clearDialogueTimer();
    pauseWorld();
    const handle = openStatus(currentProfile, {
      container: overlayRoot,
      onClose() {
        resumeWorld();
      },
    });
    if (!handle) {
      resumeWorld();
    }
  });
  hudRoot.querySelector('#kr-hud-settings')?.addEventListener('click', () => {
    audio.sfx('click');
    openQuickSettings();
  });
}

function openMapFlow() {
  if (!currentProfile) return null;
  clearDialogueTimer();
  pauseWorld();
  const handle = openWorldMap(currentProfile, {
    container: overlayRoot,
    onSelectZone(zoneId, updated) {
      currentProfile = updated;
      setWorldZoneTheme(getZoneById(zoneId));
      audio.setZone(zoneId);
      renderHud();
    },
    onStartBattle(monsterId, updated) {
      if (updated) {
        currentProfile = updated;
        saveProfile(currentProfile);
      }
      startBattleFlow(monsterId);
    },
    onClose(updated) {
      if (updated) {
        currentProfile = updated;
        renderHud();
      }
      resumeWorld();
    },
  });
  if (!handle) {
    resumeWorld();
  }
  return handle;
}

function openRunesFlow() {
  if (!currentProfile) return null;
  clearDialogueTimer();
  pauseWorld();
  const handle = openRunes(currentProfile, {
    container: overlayRoot,
    onProfileChange(updated) {
      currentProfile = updated;
      renderHud();
    },
    onClose(updated) {
      if (updated) {
        currentProfile = updated;
        renderHud();
      }
      resumeWorld();
    },
  });
  if (!handle) {
    resumeWorld();
  }
  return handle;
}

function openBestiaryFlow() {
  if (!currentProfile) return null;
  clearDialogueTimer();
  pauseWorld();
  const handle = openBestiary(currentProfile, {
    container: overlayRoot,
    onClose() {
      resumeWorld();
    },
  });
  if (!handle) {
    resumeWorld();
  }
  return handle;
}

function openVisualNovelDialogue({ speaker, icon, lines, confirmLabel = null, onConfirm = null }) {
  if (!overlayRoot) return;
  pauseWorld();
  clearDialogueTimer();

  const safeLines = Array.isArray(lines) && lines.length > 0 ? lines : [''];
  let pageIndex = 0;
  let typingDone = false;

  const closeDialogue = () => {
    clearDialogueTimer();
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
    resumeWorld();
  };

  function drawLine() {
    clearDialogueTimer();
    const safeIdx = Math.min(safeLines.length - 1, Math.max(0, pageIndex));
    const fullText = safeLines[safeIdx] || '';
    const isLast = safeIdx >= safeLines.length - 1;
    typingDone = false;

    overlayRoot.hidden = false;
    overlayRoot.innerHTML = `
      <div class="vn-backdrop" role="dialog" aria-modal="true" aria-label="${esc(speaker)}">
        <section class="card vn-box">
          <div class="vn-header">
            <div class="vn-speaker-wrap">
              <span class="vn-avatar" aria-hidden="true">${esc(icon)}</span>
              <span class="vn-speaker">${esc(speaker)}</span>
            </div>
            <span class="vn-page">${esc(formatIntroPageCounter(safeIdx, safeLines.length))}</span>
          </div>
          <p class="vn-text" id="kr-vn-text"></p>
          <div class="vn-actions">
            ${
              isLast && confirmLabel
                ? `<button type="button" class="btn-ghost" id="kr-vn-close">${esc(t('world.vnNotYet'))}</button>
                   <button type="button" class="btn-primary" id="kr-vn-confirm">${esc(confirmLabel)}</button>`
                : `<button type="button" class="btn-ghost" id="kr-vn-close">${esc(t('world.vnClose'))}</button>
                   <button type="button" class="btn-primary" id="kr-vn-next">${esc(isLast ? t('world.vnClose') : t('common.next'))}</button>`
            }
          </div>
        </section>
      </div>
    `;

    const textEl = overlayRoot.querySelector('#kr-vn-text');
    let charIdx = 0;
    const chars = Array.from(fullText);

    const revealAll = () => {
      clearDialogueTimer();
      typingDone = true;
      if (textEl) textEl.textContent = fullText;
    };

    activeDialogueTimer = setInterval(() => {
      charIdx += 2;
      if (charIdx >= chars.length) {
        revealAll();
      } else if (textEl) {
        textEl.textContent = chars.slice(0, charIdx).join('');
      }
    }, 24);

    textEl?.addEventListener('click', () => {
      if (!typingDone) {
        revealAll();
      } else if (!isLast) {
        audio.sfx('click');
        pageIndex += 1;
        drawLine();
      }
    });

    overlayRoot.querySelector('#kr-vn-close')?.addEventListener('click', () => {
      audio.sfx('click');
      closeDialogue();
    });

    overlayRoot.querySelector('#kr-vn-next')?.addEventListener('click', () => {
      audio.sfx('click');
      if (!typingDone) {
        revealAll();
        return;
      }
      if (isLast) {
        closeDialogue();
      } else {
        pageIndex += 1;
        drawLine();
      }
    });

    overlayRoot.querySelector('#kr-vn-confirm')?.addEventListener('click', () => {
      audio.sfx('click');
      clearDialogueTimer();
      overlayRoot.innerHTML = '';
      overlayRoot.hidden = true;
      if (typeof onConfirm === 'function') {
        onConfirm();
      } else {
        resumeWorld();
      }
    });
  }

  drawLine();
}

function openQuickSettings() {
  if (!overlayRoot || !currentProfile) return;
  pauseWorld();

  const bgmPct = Math.round(audio.getVolume('bgm') * 100);
  const sfxPct = Math.round(audio.getVolume('sfx') * 100);
  const muted = audio.isMuted();
  const curLang = getLang();

  overlayRoot.hidden = false;
  overlayRoot.innerHTML = `
    <div class="quick-modal-backdrop" role="dialog" aria-modal="true" aria-label="${esc(t('settings.title'))}">
      <section class="card quick-modal-card">
        <h2 class="section-title">${esc(t('settings.title'))}</h2>

        <div class="quick-slider-row">
          <label class="quick-slider-label" for="kr-bgm-vol">
            <span>${esc(t('settings.bgmVolume'))}</span>
            <span id="kr-bgm-val">${muted ? '0%' : `${bgmPct}%`}</span>
          </label>
          <input id="kr-bgm-vol" class="quick-slider" type="range" min="0" max="100" value="${bgmPct}" />
        </div>

        <div class="quick-slider-row">
          <label class="quick-slider-label" for="kr-sfx-vol">
            <span>${esc(t('settings.sfxVolume'))}</span>
            <span id="kr-sfx-val">${muted ? '0%' : `${sfxPct}%`}</span>
          </label>
          <input id="kr-sfx-vol" class="quick-slider" type="range" min="0" max="100" value="${sfxPct}" />
        </div>

        <div class="quick-slider-row">
          <button type="button" class="btn-secondary ${muted ? 'is-active' : ''}" id="kr-mute-all-btn" aria-pressed="${muted ? 'true' : 'false'}">
            ${esc(muted ? t('settings.unmuteAll') : t('settings.muteAll'))}
          </button>
          <span class="muted" id="kr-mute-hint" style="font-size:0.8rem;"${muted ? '' : ' hidden'}>${esc(t('settings.mutedHint'))}</span>
        </div>

        <div class="quick-slider-row">
          <span class="quick-slider-label">
            <span>${esc(t('settings.language'))}</span>
          </span>
          <div class="quick-lang-row" role="group" aria-label="${esc(t('settings.language'))}">
            <button type="button" class="btn-ghost lang-switch-btn ${curLang === 'zh-TW' ? 'is-active' : ''}" data-quick-lang="zh-TW" aria-pressed="${curLang === 'zh-TW' ? 'true' : 'false'}">
              ${esc(t('lang.zhTW'))}
            </button>
            <button type="button" class="btn-ghost lang-switch-btn ${curLang === 'vi' ? 'is-active' : ''}" data-quick-lang="vi" aria-pressed="${curLang === 'vi' ? 'true' : 'false'}">
              ${esc(t('lang.vi'))}
            </button>
          </div>
        </div>

        <div class="quick-modal-actions">
          ${isDebugMode() ? `<button type="button" class="btn-secondary" id="kr-quick-analytics">${esc(t('analytics.btn'))}</button>` : ''}
          <button type="button" class="btn-secondary" id="kr-quick-export">${esc(t('settings.exportBtn'))}</button>
          <button type="button" class="btn-ghost" id="kr-quick-title">${esc(t('settings.backToTitle'))}</button>
          <button type="button" class="btn-primary" id="kr-quick-close">${esc(t('common.close'))}</button>
        </div>
      </section>
    </div>
  `;

  const closeModal = () => {
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
    resumeWorld();
  };

  overlayRoot.querySelectorAll('[data-quick-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.sfx('click');
      const nextLang = setLang(btn.dataset.quickLang);
      if (currentProfile) {
        currentProfile = { ...currentProfile, lang: nextLang };
        saveProfile(currentProfile);
      }
      renderHud();
      refreshWorldLabels();
      toast(t('lang.switchToast'));
      openQuickSettings();
    });
  });

  const persistAudioToProfile = () => {
    if (!currentProfile) return;
    currentProfile = { ...currentProfile, audio: audio.getSettings() };
    saveProfile(currentProfile);
  };

  const bgmInput = overlayRoot.querySelector('#kr-bgm-vol');
  const bgmVal = overlayRoot.querySelector('#kr-bgm-val');
  const sfxInput = overlayRoot.querySelector('#kr-sfx-vol');
  const sfxVal = overlayRoot.querySelector('#kr-sfx-val');
  const muteBtn = overlayRoot.querySelector('#kr-mute-all-btn');
  const muteHint = overlayRoot.querySelector('#kr-mute-hint');

  const syncAudioControlsUi = () => {
    const isMutedNow = audio.isMuted();
    if (bgmVal) bgmVal.textContent = isMutedNow ? '0%' : `${Math.round(audio.getVolume('bgm') * 100)}%`;
    if (sfxVal) sfxVal.textContent = isMutedNow ? '0%' : `${Math.round(audio.getVolume('sfx') * 100)}%`;
    if (muteBtn) {
      muteBtn.textContent = isMutedNow ? t('settings.unmuteAll') : t('settings.muteAll');
      muteBtn.setAttribute('aria-pressed', isMutedNow ? 'true' : 'false');
      muteBtn.classList.toggle('is-active', isMutedNow);
    }
    if (muteHint) muteHint.hidden = !isMutedNow;
  };

  bgmInput?.addEventListener('input', () => {
    const val = Number(bgmInput.value) || 0;
    audio.setVolume('bgm', val / 100);
    persistAudioToProfile();
    syncAudioControlsUi();
  });

  sfxInput?.addEventListener('input', () => {
    const val = Number(sfxInput.value) || 0;
    audio.setVolume('sfx', val / 100);
    persistAudioToProfile();
    syncAudioControlsUi();
  });
  sfxInput?.addEventListener('change', () => {
    audio.sfx('click');
  });

  muteBtn?.addEventListener('click', () => {
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    persistAudioToProfile();
    syncAudioControlsUi();
    if (!nextMuted) audio.sfx('click');
  });

  overlayRoot.querySelector('#kr-quick-analytics')?.addEventListener('click', () => {
    audio.sfx('click');
    openDebugAnalyticsModal();
  });
  overlayRoot.querySelector('#kr-quick-export')?.addEventListener('click', () => {
    audio.sfx('click');
    downloadSave(currentProfile);
  });
  overlayRoot.querySelector('#kr-quick-title')?.addEventListener('click', () => {
    audio.sfx('click');
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
    showTitle();
  });
  overlayRoot.querySelector('#kr-quick-close')?.addEventListener('click', () => {
    audio.sfx('click');
    closeModal();
  });
}

function openDebugAnalyticsModal() {
  if (!overlayRoot) return;
  pauseWorld();
  const active = currentProfile || getActive();
  const attempts = active ? getAttempts(active.id) : [];
  const summary = computeAnalyticsSummary(loadAnalytics(), attempts);
  const recentDaysStr = summary.visitDays.slice(-7).join(', ') || '—';

  overlayRoot.hidden = false;
  overlayRoot.innerHTML = `
    <div class="quick-modal-backdrop" role="dialog" aria-modal="true" aria-label="${esc(t('analytics.title'))}">
      <section class="card quick-modal-card kr-dq-panel">
        <h2 class="section-title">📊 ${esc(t('analytics.title'))}</h2>
        <p class="muted" style="font-size:0.84rem;margin:0 0 12px;">${esc(t('analytics.privacyNote'))}</p>
        <div class="stats-grid" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px;">
          <div class="card" style="padding:10px;">
            <div class="muted" style="font-size:0.78rem;">${esc(t('analytics.returnDays'))}</div>
            <div style="font-size:1.15rem;font-weight:800;">${summary.returnDays}</div>
          </div>
          <div class="card" style="padding:10px;">
            <div class="muted" style="font-size:0.78rem;">${esc(t('analytics.sessions'))}</div>
            <div style="font-size:1.15rem;font-weight:800;">${summary.totalSessions}</div>
          </div>
          <div class="card" style="padding:10px;">
            <div class="muted" style="font-size:0.78rem;">${esc(t('analytics.avgSession'))}</div>
            <div style="font-size:1.15rem;font-weight:800;">${summary.avgSessionSec} ${esc(t('analytics.secUnit'))}</div>
          </div>
          <div class="card" style="padding:10px;">
            <div class="muted" style="font-size:0.78rem;">${esc(t('analytics.overallAcc'))}</div>
            <div style="font-size:1.15rem;font-weight:800;">${summary.overallAccuracy}% (${summary.correctQuestions}/${summary.totalQuestions})</div>
          </div>
        </div>
        <div class="card" style="padding:10px;margin-bottom:12px;">
          <div class="muted" style="font-size:0.78rem;">${esc(t('analytics.recentAcc'))}</div>
          <div style="font-size:1.05rem;font-weight:800;">${summary.recentAccuracy}%</div>
          <div class="muted" style="font-size:0.76rem;margin-top:6px;">${esc(t('analytics.recentDays'))}: ${esc(recentDaysStr)}</div>
        </div>
        <div class="quick-modal-actions">
          <button type="button" class="btn-primary" id="kr-analytics-close">${esc(t('common.close'))}</button>
        </div>
      </section>
    </div>
  `;

  overlayRoot.querySelector('#kr-analytics-close')?.addEventListener('click', () => {
    audio.sfx('click');
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
    resumeWorld();
  });
}

function startBattleFlow(monsterId, battleOpts = {}) {
  if (!currentProfile) return;
  battleRenderPause.enterBattle();
  const handle = openBattle(monsterId, currentProfile, {
    container: overlayRoot,
    heroVrm: getPreloadedHeroVrm(),
    heroVrmPromise: preloadHeroVrm(),
    ...battleOpts,
    onResultScreen() {
      battleRenderPause.enterResult();
    },
    onEnd(result) {
      if (result?.profile) {
        currentProfile = result.profile;
        saveProfile(currentProfile);
      }
      renderHud();
      updateWorldProfile(currentProfile);
      battleRenderPause.exitBattle();
      if (typeof battleOpts.onFlowComplete === 'function') {
        battleOpts.onFlowComplete(result);
        return;
      }
      if (currentProfile?.isGuest && playtestTracker) {
        playtestTracker.recordBattleEnd({
          monsterId: result?.monsterId || monsterId,
          won: Boolean(result?.won),
        });
        if (playtestTracker.shouldShowFeedback()) {
          playtestTracker.markFeedbackShown();
          pauseWorld();
          openPlaytestFeedbackModal({
            container: overlayRoot,
            battlesCompleted: playtestTracker.battlesCompleted,
            onClose() {
              resumeWorld();
              audio.bgm('village');
            },
          });
          return;
        }
      }
      if (result?.rematch) {
        startBattleFlow(result.monsterId || monsterId);
        return;
      }
      audio.bgm('village');
    },
  });
  if (!handle) {
    battleRenderPause.exitBattle();
  }
}

function openDailyDungeonSummaryModal(summary) {
  if (!overlayRoot || !summary) return;
  pauseWorld();
  overlayRoot.hidden = false;

  const dustLine = summary.rewardClaimed
    ? t('daily.summaryDustGained', { gained: summary.dustGained, total: summary.totalDust })
    : t('daily.summaryDustAlready', { total: summary.totalDust });

  const wordsHtml =
    summary.reviewedWords.length > 0
      ? summary.reviewedWords
          .map(
            (w) => `
              <div class="daily-summary-word-row">
                <div class="daily-summary-word-main">
                  <span class="daily-summary-word-en">${esc(w.word)}</span>
                  <span class="daily-summary-word-tr">${esc(w.zh || w.vi || '')}</span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span class="daily-summary-word-score">✓${w.correct}${w.wrong ? ` · ✗${w.wrong}` : ''}</span>
                  <button type="button" class="btn-ghost" data-daily-speak="${esc(w.word)}" style="padding:3px 7px;min-height:28px;" aria-label="${esc(w.word)}">🔊</button>
                </div>
              </div>
            `,
          )
          .join('')
      : `<p class="muted" style="margin:6px 0;">${esc(t('daily.summaryNoWords'))}</p>`;

  overlayRoot.innerHTML = `
    <div class="quick-modal-backdrop" role="dialog" aria-modal="true" aria-label="${esc(t('daily.summaryTitle'))}">
      <section class="card quick-modal-card kr-dq-panel">
        <h2 class="section-title">🌀 ${esc(t('daily.summaryTitle'))}</h2>
        <p class="muted" style="font-size:0.86rem;margin:0 0 10px;">
          ${esc(t('daily.summarySub', { cleared: summary.stagesCleared, total: summary.totalStages }))}
        </p>
        <div class="card" style="padding:10px 12px;margin-bottom:10px;border-color:#2ec4b6;background:rgba(16,42,56,0.75);">
          <div style="font-weight:800;color:#e0fbf8;">${esc(dustLine)}</div>
          <div class="muted" style="font-size:0.84rem;margin-top:4px;">${esc(t('daily.summaryXp', { xp: summary.totalXp }))}</div>
        </div>
        <div style="font-weight:700;font-size:0.88rem;margin-bottom:6px;">
          ${esc(t('daily.summaryWordsTitle', { count: summary.reviewedWords.length }))}
        </div>
        <div class="daily-summary-words">${wordsHtml}</div>
        <div class="quick-modal-actions">
          <button type="button" class="btn-secondary" id="kr-daily-summary-runes">${esc(t('daily.summaryOpenRunes'))}</button>
          <button type="button" class="btn-primary" id="kr-daily-summary-close">${esc(t('daily.summaryBackVillage'))}</button>
        </div>
      </section>
    </div>
  `;

  overlayRoot.querySelectorAll('[data-daily-speak]').forEach((btn) => {
    btn.addEventListener('click', () => {
      speak(btn.dataset.dailySpeak);
    });
  });

  overlayRoot.querySelector('#kr-daily-summary-runes')?.addEventListener('click', () => {
    audio.sfx('click');
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
    openRunesFlow();
  });

  overlayRoot.querySelector('#kr-daily-summary-close')?.addEventListener('click', () => {
    audio.sfx('click');
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
    resumeWorld();
    audio.bgm('village');
  });
}

function startDailyDungeonFlow(stageIndex = 0, lockedPool = null, stageResults = []) {
  if (!currentProfile) return;
  const poolObj =
    lockedPool ||
    buildDailyDungeonPool(
      loadCards(currentProfile.id),
      getCardStats(currentProfile.id),
      getAttempts(currentProfile.id),
      { minSize: 8 },
    );

  const stageMonster = DAILY_DUNGEON_STAGES[stageIndex] || 'slime';
  const totalStages = DAILY_DUNGEON_STAGES.length;
  toast(t('daily.stageToast', { stage: stageIndex + 1 }));

  startBattleFlow(stageMonster, {
    customPool: poolObj.pool,
    dueOnly: true,
    skipTutorial: true,
    bannerText: t('daily.banner', { stage: stageIndex + 1, total: totalStages }),
    onFlowComplete(result) {
      if (result?.outcome === 'win') {
        const nextResults = [
          ...stageResults,
          {
            gainedXp: result.gainedXp || 0,
            reviewedWords: Array.isArray(result.reviewedWords) ? result.reviewedWords : [],
          },
        ];
        if (stageIndex + 1 < totalStages) {
          startDailyDungeonFlow(stageIndex + 1, poolObj, nextResults);
          return;
        }
        const clearRes = applyDailyDungeonClear(currentProfile);
        currentProfile = clearRes.profile;
        saveProfile(currentProfile);
        renderHud();
        const summary = summarizeDailyDungeonRun({
          stageResults: nextResults,
          rewardClaimed: clearRes.rewardClaimed,
          dustGained: clearRes.dustGained,
          totalDust: currentProfile.runeDust || 0,
        });
        openDailyDungeonSummaryModal(summary);
        return;
      }
      audio.bgm('village');
    },
  });
}

function showSignTooltip(sign, { x = null, y = null, autoHideMs = 0, speakWord = false } = {}) {
  const tip = hudRoot?.querySelector('#kr-sign-tooltip');
  if (!tip) return;
  if (signTooltipTimer) {
    clearTimeout(signTooltipTimer);
    signTooltipTimer = null;
  }
  if (!sign) {
    tip.hidden = true;
    tip.textContent = '';
    return;
  }

  const trans = getSignTranslation(sign, getLang());
  tip.textContent = '';
  const enEl = document.createElement('div');
  enEl.className = 'hud-sign-en';
  enEl.textContent = `🪧 ${sign.en}`;
  const trEl = document.createElement('div');
  trEl.className = 'hud-sign-tr';
  trEl.textContent = trans;
  tip.append(enEl, trEl);

  if (typeof x === 'number' && typeof y === 'number' && x > 0 && y > 0) {
    const safeX = Math.max(12, Math.min(window.innerWidth - 230, x + 14));
    const safeY = Math.max(70, Math.min(window.innerHeight - 100, y - 58));
    tip.style.left = `${Math.round(safeX)}px`;
    tip.style.top = `${Math.round(safeY)}px`;
    tip.style.bottom = 'auto';
    tip.style.transform = 'none';
  } else {
    tip.style.left = '50%';
    tip.style.top = 'auto';
    tip.style.bottom = '54px';
    tip.style.transform = 'translateX(-50%)';
  }

  tip.hidden = false;
  if (speakWord) {
    speak(sign.en);
  }
  if (autoHideMs > 0) {
    signTooltipTimer = setTimeout(() => {
      signTooltipTimer = null;
      if (tip) tip.hidden = true;
    }, autoHideMs);
  }
}

function openGuildDialogueFlow() {
  if (!currentProfile || !overlayRoot) return;
  const rank = rankOf(currentProfile.xp, currentProfile.bossesDefeated);
  const rankTip =
    rank === 'F'
      ? t('world.receptionistTipF')
      : rank === 'E'
        ? t('world.receptionistTipE')
        : t('world.receptionistTipD');

  if (currentProfile.guildRegistered) {
    openVisualNovelDialogue({
      speaker: t('world.receptionistSpeaker'),
      icon: '🏛️',
      lines: [
        t('world.receptionistWelcome', {
          name: currentProfile.name,
          rank,
          job: jobNameOf(currentProfile.job),
        }),
        rankTip,
        t('guild.alreadyDoneLine'),
      ],
    });
    return;
  }

  pauseWorld();
  clearDialogueTimer();
  let feedbackHint = '';
  let resolvedOk = false;

  const closeGuild = () => {
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
    resumeWorld();
  };

  function drawGuildChoice() {
    overlayRoot.hidden = false;
    overlayRoot.innerHTML = `
      <div class="vn-backdrop" role="dialog" aria-modal="true" aria-label="${esc(t('world.receptionistSpeaker'))}">
        <section class="card vn-box kr-dq-panel">
          <div class="vn-header">
            <div class="vn-speaker-wrap">
              <span class="vn-avatar" aria-hidden="true">🏛️</span>
              <span class="vn-speaker">${esc(t('world.receptionistSpeaker'))}</span>
            </div>
          </div>
          <p class="vn-text">${esc(resolvedOk ? t('guild.successLine') : t('guild.promptLine'))}</p>
          ${feedbackHint ? `<div class="vn-guild-hint">${esc(feedbackHint)}</div>` : ''}
          ${
            resolvedOk
              ? `<div class="vn-actions">
                   <button type="button" class="btn-primary" id="kr-guild-done">${esc(t('world.vnClose'))}</button>
                 </div>`
              : `<div class="vn-choice-stack">
                   ${GUILD_QUEST_OPTIONS.map(
                     (opt) => `
                       <button type="button" class="btn-secondary vn-choice-btn" data-guild-opt="${esc(opt.id)}">
                         💬 ${esc(opt.text)}
                       </button>
                     `,
                   ).join('')}
                 </div>
                 <div class="vn-actions">
                   <button type="button" class="btn-ghost" id="kr-guild-close">${esc(t('world.vnClose'))}</button>
                 </div>`
          }
        </section>
      </div>
    `;

    overlayRoot.querySelector('#kr-guild-close')?.addEventListener('click', () => {
      audio.sfx('click');
      closeGuild();
    });
    overlayRoot.querySelector('#kr-guild-done')?.addEventListener('click', () => {
      audio.sfx('click');
      closeGuild();
    });
    overlayRoot.querySelectorAll('[data-guild-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.sfx('click');
        const res = evaluateGuildChoice(btn.dataset.guildOpt);
        if (res.correct) {
          audio.sfx('levelup');
          resolvedOk = true;
          feedbackHint = '';
          currentProfile = {
            ...currentProfile,
            guildRegistered: true,
            hintScrolls: (Number(currentProfile.hintScrolls) || 0) + (res.scrollReward || 1),
          };
          saveProfile(currentProfile);
          renderHud();
          drawGuildChoice();
        } else {
          feedbackHint = t(res.hintKey);
          drawGuildChoice();
        }
      });
    });
  }

  openVisualNovelDialogue({
    speaker: t('world.receptionistSpeaker'),
    icon: '🏛️',
    lines: [
      t('world.receptionistWelcome', {
        name: currentProfile.name,
        rank,
        job: jobNameOf(currentProfile.job),
      }),
      rankTip,
    ],
    confirmLabel: t('common.next'),
    onConfirm: drawGuildChoice,
  });
}

function handleWorldInteract(event) {
  if (!currentProfile || !event) return;
  audio.sfx('click');

  const rank = rankOf(currentProfile.xp, currentProfile.bossesDefeated);
  const rankIdx = RANK_ORDER[rank] ?? 0;

  if (event.kind === 'sign' && event.sign) {
    showSignTooltip(event.sign, { autoHideMs: 4000, speakWord: true });
    return;
  }

  if (event.kind === 'monster') {
    startBattleFlow(event.id);
    return;
  }

  if (event.kind === 'dailyGate') {
    const poolInfo = buildDailyDungeonPool(
      loadCards(currentProfile.id),
      getCardStats(currentProfile.id),
      getAttempts(currentProfile.id),
      { minSize: 8 },
    );
    const eligible = canClaimDailyReward(currentProfile);
    openVisualNovelDialogue({
      speaker: t('daily.speaker'),
      icon: '🌀',
      lines: [
        t('daily.intro1'),
        eligible
          ? t('daily.introAvailable', { due: poolInfo.dueCount })
          : t('daily.introClaimed'),
      ],
      confirmLabel: t('daily.enterBtn'),
      onConfirm: () => startDailyDungeonFlow(0, poolInfo),
    });
    return;
  }

  if (event.kind === 'gate') {
    if (rankIdx < RANK_ORDER.D) {
      openVisualNovelDialogue({
        speaker: t('world.gateSpeaker'),
        icon: '🔒',
        lines: [
          t('world.gateLockedLine1'),
          t('world.gateLockedLine2', { rank, xp: currentProfile.xp }),
        ],
      });
    } else {
      openVisualNovelDialogue({
        speaker: t('world.gateSpeaker'),
        icon: '⛩️',
        lines: [t('world.gateOpenLine1'), t('world.gateOpenLine2')],
        confirmLabel: t('world.vnEnterBoss'),
        onConfirm: () => startBattleFlow('boss1'),
      });
    }
    return;
  }

  if (event.kind === 'npc' && event.id === 'receptionist') {
    openGuildDialogueFlow();
    return;
  }

  if (event.kind === 'npc' && event.id === 'mentor') {
    openVisualNovelDialogue({
      speaker: t('world.mentorSpeaker'),
      icon: '🧙',
      lines: [
        t('world.mentorLine1', { name: currentProfile.name }),
        t('world.mentorLine2'),
        t('world.mentorLine3'),
      ],
    });
  }
}

function enterWorld(profile, { immediateBattleMonsterId = null, skipLoadingOverlay = false } = {}) {
  currentProfile = profile;
  if (!profile?.isGuest) {
    playtestTracker = null;
  }
  if (profile?.lang) {
    setLang(profile.lang);
  }

  if (screenRoot) {
    screenRoot.innerHTML = '';
    screenRoot.hidden = true;
  }
  if (overlayRoot) {
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
  }
  if (worldCanvas) {
    worldCanvas.hidden = false;
  }
  if (hudRoot) {
    hudRoot.hidden = false;
  }

  if (!worldInitialized && worldCanvas) {
    initWorld(worldCanvas, currentProfile);
    worldInitialized = true;
  } else {
    updateWorldProfile(currentProfile);
    resumeWorld();
  }
  setWorldZoneTheme(getZoneById(currentProfile.currentZone || 'village'));
  audio.applyProfileSettings(currentProfile.audio);
  audio.setZone(currentProfile.currentZone || 'village');

  // Preload & warm-compile hero VRM and battle monster GLBs with real progress overlay (non-blocking on error)
  if (!skipLoadingOverlay && !areBattleModelsSettled()) {
    showLoadingOverlay({ subscribeProgress: subscribeModelLoadProgress });
  }
  preloadBattleModels();

  if (!unsubscribeInteract) {
    unsubscribeInteract = onInteract(handleWorldInteract);
  }
  if (!unsubscribeSignHover) {
    unsubscribeSignHover = onSignHover((sign, x, y) => {
      if (!sign) {
        if (!signTooltipTimer) showSignTooltip(null);
      } else {
        showSignTooltip(sign, { x, y });
      }
    });
  }
  if (!unsubscribeAi) {
    unsubscribeAi = onAiStatusChange((nextStatus) => {
      const dot = document.getElementById('kr-hud-ai-dot');
      const label = document.getElementById('kr-hud-ai-label');
      if (dot) dot.className = `hud-ai-dot is-${nextStatus}`;
      if (label) label.textContent = aiStatusLabel(nextStatus);
    });
  }

  audio.bgm('village');
  renderHud();

  if (immediateBattleMonsterId) {
    startBattleFlow(immediateBattleMonsterId, { skipTutorial: false });
  }
}

function startQuickPlaytestFlow({ job = 'swordsman' } = {}) {
  const guest = createGuestProfile({ lang: getLang(), job });
  playtestTracker = createPlaytestTracker();
  toast(t('playtest.startedToast'));
  enterWorld(guest, { immediateBattleMonsterId: 'slime', skipLoadingOverlay: true });
}

function showTitle() {
  currentProfile = null;
  playtestTracker = null;
  clearDialogueTimer();
  battleRenderPause.reset();
  audio.bgm(null);

  if (worldInitialized) {
    disposeWorld();
    worldInitialized = false;
  }
  if (unsubscribeInteract) {
    unsubscribeInteract();
    unsubscribeInteract = null;
  }
  if (unsubscribeSignHover) {
    unsubscribeSignHover();
    unsubscribeSignHover = null;
  }
  if (worldCanvas) {
    worldCanvas.hidden = true;
  }
  if (hudRoot) {
    hudRoot.innerHTML = '';
    hudRoot.hidden = true;
  }
  if (overlayRoot) {
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
  }
  if (screenRoot) {
    screenRoot.hidden = false;
  }

  mountTitle(screenRoot, {
    onAudioUnlock() {
      audio.unlock();
    },
    onStart(profile) {
      enterWorld(profile);
    },
    onQuickPlaytest({ job } = {}) {
      startQuickPlaytestFlow({ job });
    },
  });
}

function setupDebugHook() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('debug') !== '1') return;

  window.__kr = {
    get audioUnlocked() {
      return audio.isUnlocked();
    },
    getActive,
    listProfiles,
    openTitle: showTitle,
    pauseWorld,
    resumeWorld,
    isWorldPaused,
    openBattle(monsterId = 'slime') {
      if (!currentProfile) {
        const active = getActive();
        if (!active) return null;
        enterWorld(active);
      }
      startBattleFlow(monsterId);
      return true;
    },
    openRunes() {
      if (!currentProfile) {
        const active = getActive();
        if (!active) return null;
        enterWorld(active);
      }
      return Boolean(openRunesFlow());
    },
    openBestiary() {
      if (!currentProfile) {
        const active = getActive();
        if (!active) return null;
        enterWorld(active);
      }
      return Boolean(openBestiaryFlow());
    },
    openMap() {
      if (!currentProfile) {
        const active = getActive();
        if (!active) return null;
        enterWorld(active);
      }
      return Boolean(openMapFlow());
    },
    unlockAllZones() {
      const active = currentProfile || getActive();
      if (!active) return null;
      const defeated = Array.from(new Set([...(active.bossesDefeated || []), 'boss1', 'boss_market']));
      const next = { ...active, bossesDefeated: defeated };
      saveProfile(next);
      if (currentProfile && currentProfile.id === next.id) {
        currentProfile = next;
        renderHud();
        updateWorldProfile(next);
      }
      return next;
    },
    startDailyDungeon() {
      if (!currentProfile) {
        const active = getActive();
        if (!active) return null;
        enterWorld(active);
      }
      startDailyDungeonFlow(0);
      return true;
    },
    openDailySummary() {
      if (!currentProfile) {
        const active = getActive();
        if (!active) return null;
        enterWorld(active);
      }
      const cards = loadCards(currentProfile.id).slice(0, 4);
      const demo = summarizeDailyDungeonRun({
        stageResults: [
          {
            gainedXp: 40,
            reviewedWords: cards.map((c) => ({
              id: c.id,
              word: c.word,
              zh: getLang() === 'vi' ? c.vi || c.zh : c.zh,
              correct: 2,
              wrong: 0,
            })),
          },
          { gainedXp: 40, reviewedWords: [] },
          { gainedXp: 45, reviewedWords: [] },
        ],
        rewardClaimed: true,
        dustGained: 1,
        totalDust: Math.max(1, currentProfile.runeDust || 1),
      });
      openDailyDungeonSummaryModal(demo);
      return true;
    },
    grantRuneDust(amount = 2) {
      const active = currentProfile || getActive();
      if (!active) return null;
      const next = {
        ...active,
        runeDust: Math.max(0, (active.runeDust || 0) + Math.floor(Number(amount) || 1)),
      };
      saveProfile(next);
      if (currentProfile && currentProfile.id === next.id) {
        currentProfile = next;
      }
      return next;
    },
    openGuildDialogue() {
      if (!currentProfile) {
        const active = getActive();
        if (!active) return null;
        enterWorld(active);
      }
      openGuildDialogueFlow();
      return true;
    },
    grantXp(amount = 50) {
      const active = getActive();
      if (!active) return null;
      const next = { ...active, xp: Math.max(0, (active.xp || 0) + Number(amount || 0)) };
      saveProfile(next);
      if (currentProfile && currentProfile.id === next.id) {
        currentProfile = next;
        renderHud();
        updateWorldProfile(next);
      }
      return next;
    },
    forceCrit(opts = {}) {
      if (window.__kr.battle && typeof window.__kr.battle.forceCrit === 'function') {
        return window.__kr.battle.forceCrit(opts);
      }
      window.__kr._pendingForceCrit = true;
      return { triggered: false, armed: true };
    },
    useSkill(n) {
      if (window.__kr.battle && typeof window.__kr.battle.useSkill === 'function') {
        return window.__kr.battle.useSkill(n);
      }
      return null;
    },
    setLang(nextLang) {
      const resolved = setLang(nextLang);
      if (currentProfile) {
        currentProfile = { ...currentProfile, lang: resolved };
        saveProfile(currentProfile);
        renderHud();
        refreshWorldLabels();
      }
      return resolved;
    },
    getLang,
    resetTutorial() {
      const active = currentProfile || getActive();
      if (!active) return null;
      const next = { ...active, tutorialSeen: false };
      saveProfile(next);
      if (currentProfile && currentProfile.id === next.id) {
        currentProfile = next;
      }
      return next;
    },
    unlockSampleRunes() {
      const active = currentProfile || getActive();
      if (!active) return null;
      const cards = loadCards(active.id);
      const sampleTopics = ['battle', 'town', 'magic', 'adventure', 'nature', 'feelings'];
      const unlocked = [];
      for (const topic of sampleTopics) {
        const card = cards.find((c) => c.topic === topic);
        if (card) {
          recordAttempt(active.id, { cardId: card.id, type: 'fireball', correct: true, ms: 1800 });
          unlocked.push(card.id);
        }
      }
      return unlocked;
    },
    openAnalytics() {
      openDebugAnalyticsModal();
      return true;
    },
    getAnalytics() {
      const active = currentProfile || getActive();
      return computeAnalyticsSummary(loadAnalytics(), active ? getAttempts(active.id) : []);
    },
    showLoadingDemo() {
      showLoadingDemo();
      return true;
    },
    testSfx(name = 'runeEquip') {
      audio.unlock();
      audio.sfx(name);
      return name;
    },
    playZoneBgm(zoneId = 'village', mode = 'village') {
      audio.unlock();
      audio.setZone(zoneId);
      audio.bgm(mode);
      return { zoneId, mode };
    },
    getBgmState() {
      return audio.getBgmState();
    },
    triggerBossPhase2() {
      if (window.__kr.battle && typeof window.__kr.battle.triggerBossPhase2 === 'function') {
        return window.__kr.battle.triggerBossPhase2();
      }
      return null;
    },
    startQuickPlaytest(job = 'swordsman') {
      audio.unlock();
      startQuickPlaytestFlow({ job });
      return true;
    },
    openPlaytestFeedback() {
      if (!overlayRoot) return false;
      if (worldInitialized) pauseWorld();
      openPlaytestFeedbackModal({
        container: overlayRoot,
        battlesCompleted: playtestTracker?.battlesCompleted || 3,
        onClose() {
          if (worldInitialized) resumeWorld();
        },
      });
      return true;
    },
    getVillagePerf() {
      return getVillagePerfStats();
    },
    setVillageZoom(zoom = 1) {
      return setVillageZoom(zoom);
    },
  };
}

if (screenRoot) {
  initLang({ profileLang: getActive()?.lang || null });
  recordVisitDay(sessionStartedAt);
  window.addEventListener('pagehide', flushAnalyticsSession);
  window.addEventListener('beforeunload', flushAnalyticsSession);
  setupDebugHook();
  showTitle();
}
