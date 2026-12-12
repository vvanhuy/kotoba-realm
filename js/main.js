// SPA entry point: routes Title -> 3D Starting Village -> Battle / NPC Dialogue overlays,
// manages HUD + audio unlock, and exposes ?debug=1 hooks only when explicitly requested.

import { getStatus as getAiStatus, onStatusChange as onAiStatusChange } from './ai/ai-client.js';
import { openBattle } from './battle/battle-ui.js';
import { audio } from './core/audio.js';
import {
  JOBS,
  exportFilename,
  exportSave,
  getActive,
  listProfiles,
  saveProfile,
} from './core/profile.js';
import { levelOf, rankOf, xpForLevel } from './core/progression.js';
import { esc, toast } from './core/ui.js';
import { openGrimoire } from './screens/grimoire.js';
import { openStatus } from './screens/status.js';
import { mountTitle, renderChibiSvg } from './screens/title.js';
import { getPreloadedHeroVrm, preloadBattleModels, preloadHeroVrm } from './three-d/arena.js';
import { createRenderPauseState } from './three-d/arena-math.js';
import {
  disposeWorld,
  initWorld,
  isWorldPaused,
  onInteract,
  pauseWorld,
  resumeWorld,
  updateWorldProfile,
} from './world/scene.js';

const TEXT = {
  rankUnit: '級',
  levelPrefix: 'Lv.',
  hpLabel: 'HP',
  xpLabel: 'XP',
  grimoireBtn: '魔導書',
  statusBtn: '冒險者卡',
  settingsBtn: '設定',
  worldTip: '點擊地面移動・點擊 NPC、魔物或高塔大門互動',
  aiIdle: '基本模式',
  aiLoading: 'AI 載入中',
  aiReady: 'AI 就緒',
  aiError: '基本模式',
  vnNext: '繼續',
  vnClose: '結束對話',
  vnEnterBoss: '進入語序之塔 1F（挑戰 Boss）',
  vnNotYet: '先回村莊準備',
  receptionistName: '公會櫃檯・艾莉絲',
  mentorName: '言靈導師・奧利安',
  gateName: '語序之塔 1F・封印之門',
  quickSettingsTitle: '快速設定',
  bgmVolumeLabel: '背景音樂音量',
  sfxVolumeLabel: '音效音量',
  exportBtn: '匯出角色存檔',
  exportDone: '已下載角色存檔',
  exportError: '匯出存檔失敗',
  backToTitle: '返回標題畫面',
  closeBtn: '關閉',
};

const RANK_ORDER = { F: 0, E: 1, D: 2, C: 3, B: 4 };

const worldCanvas = document.getElementById('world-canvas');
const hudRoot = document.getElementById('hud-root');
const screenRoot = document.getElementById('screen-root');
const overlayRoot = document.getElementById('overlay-root');

let currentProfile = null;
let worldInitialized = false;
let unsubscribeInteract = null;
let unsubscribeAi = null;
let activeDialogueTimer = null;
const battleRenderPause = createRenderPauseState({ pauseWorld, resumeWorld });

function jobNameOf(jobId) {
  const found = JOBS.find((item) => item.id === jobId || item.name === jobId);
  return found ? found.name : String(jobId || '冒險者');
}

function aiStatusLabel(status) {
  if (status === 'loading') return TEXT.aiLoading;
  if (status === 'ready') return TEXT.aiReady;
  if (status === 'error') return TEXT.aiError;
  return TEXT.aiIdle;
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
    toast(TEXT.exportDone);
  } catch (err) {
    toast(err?.message || TEXT.exportError);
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
            <span class="rank-badge hud-rank">${esc(rank)}${esc(TEXT.rankUnit)}</span>
            <span class="hud-lv">${esc(TEXT.levelPrefix)}${level}</span>
          </div>
          <div class="hud-meters">
            <div class="hud-meter-row">
              <span class="hud-meter-label">${esc(TEXT.hpLabel)}</span>
              <div class="hud-meter-track">
                <div class="hud-meter-fill is-hp" style="width: 100%"></div>
              </div>
              <span class="hud-meter-val">100/100</span>
            </div>
            <div class="hud-meter-row">
              <span class="hud-meter-label">${esc(TEXT.xpLabel)}</span>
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
          <button type="button" class="hud-icon-btn" id="kr-hud-grimoire" aria-label="${esc(TEXT.grimoireBtn)}" title="${esc(TEXT.grimoireBtn)}">
            <span aria-hidden="true">📖</span>
            <span class="hud-btn-label">${esc(TEXT.grimoireBtn)}</span>
          </button>
          <button type="button" class="hud-icon-btn" id="kr-hud-status" aria-label="${esc(TEXT.statusBtn)}" title="${esc(TEXT.statusBtn)}">
            <span aria-hidden="true">🪪</span>
            <span class="hud-btn-label">${esc(TEXT.statusBtn)}</span>
          </button>
          <button type="button" class="hud-icon-btn" id="kr-hud-settings" aria-label="${esc(TEXT.settingsBtn)}" title="${esc(TEXT.settingsBtn)}">
            <span aria-hidden="true">⚙️</span>
            <span class="hud-btn-label">${esc(TEXT.settingsBtn)}</span>
          </button>
        </div>

        <div class="hud-ai-pill" id="kr-hud-ai-pill">
          <span class="hud-ai-dot is-${esc(aiStatus)}" id="kr-hud-ai-dot"></span>
          <span id="kr-hud-ai-label">${esc(aiStatusLabel(aiStatus))}</span>
        </div>
      </div>
    </div>

    <div class="hud-bottom-tip">${esc(TEXT.worldTip)}</div>
  `;

  const nameEl = hudRoot.querySelector('#kr-hud-name');
  if (nameEl) nameEl.textContent = currentProfile.name;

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

function openVisualNovelDialogue({ speaker, icon, lines, confirmLabel = null, onConfirm = null }) {
  if (!overlayRoot) return;
  pauseWorld();
  clearDialogueTimer();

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
    const fullText = lines[pageIndex] || '';
    const isLast = pageIndex >= lines.length - 1;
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
            <span class="vn-page">${pageIndex + 1} / ${lines.length}</span>
          </div>
          <p class="vn-text" id="kr-vn-text"></p>
          <div class="vn-actions">
            ${
              isLast && confirmLabel
                ? `<button type="button" class="btn-ghost" id="kr-vn-close">${esc(TEXT.vnNotYet)}</button>
                   <button type="button" class="btn-primary" id="kr-vn-confirm">${esc(confirmLabel)}</button>`
                : `<button type="button" class="btn-ghost" id="kr-vn-close">${esc(TEXT.vnClose)}</button>
                   <button type="button" class="btn-primary" id="kr-vn-next">${esc(isLast ? TEXT.vnClose : TEXT.vnNext)}</button>`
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

  overlayRoot.hidden = false;
  overlayRoot.innerHTML = `
    <div class="quick-modal-backdrop" role="dialog" aria-modal="true" aria-label="${esc(TEXT.quickSettingsTitle)}">
      <section class="card quick-modal-card">
        <h2 class="section-title">${esc(TEXT.quickSettingsTitle)}</h2>

        <div class="quick-slider-row">
          <label class="quick-slider-label" for="kr-bgm-vol">
            <span>${esc(TEXT.bgmVolumeLabel)}</span>
            <span id="kr-bgm-val">${bgmPct}%</span>
          </label>
          <input id="kr-bgm-vol" class="quick-slider" type="range" min="0" max="100" value="${bgmPct}" />
        </div>

        <div class="quick-slider-row">
          <label class="quick-slider-label" for="kr-sfx-vol">
            <span>${esc(TEXT.sfxVolumeLabel)}</span>
            <span id="kr-sfx-val">${sfxPct}%</span>
          </label>
          <input id="kr-sfx-vol" class="quick-slider" type="range" min="0" max="100" value="${sfxPct}" />
        </div>

        <div class="quick-modal-actions">
          <button type="button" class="btn-secondary" id="kr-quick-export">${esc(TEXT.exportBtn)}</button>
          <button type="button" class="btn-ghost" id="kr-quick-title">${esc(TEXT.backToTitle)}</button>
          <button type="button" class="btn-primary" id="kr-quick-close">${esc(TEXT.closeBtn)}</button>
        </div>
      </section>
    </div>
  `;

  const closeModal = () => {
    overlayRoot.innerHTML = '';
    overlayRoot.hidden = true;
    resumeWorld();
  };

  const bgmInput = overlayRoot.querySelector('#kr-bgm-vol');
  const bgmVal = overlayRoot.querySelector('#kr-bgm-val');
  bgmInput?.addEventListener('input', () => {
    const val = Number(bgmInput.value) || 0;
    if (bgmVal) bgmVal.textContent = `${val}%`;
    audio.setVolume('bgm', val / 100);
  });

  const sfxInput = overlayRoot.querySelector('#kr-sfx-vol');
  const sfxVal = overlayRoot.querySelector('#kr-sfx-val');
  sfxInput?.addEventListener('input', () => {
    const val = Number(sfxInput.value) || 0;
    if (sfxVal) sfxVal.textContent = `${val}%`;
    audio.setVolume('sfx', val / 100);
  });
  sfxInput?.addEventListener('change', () => {
    audio.sfx('click');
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

function startBattleFlow(monsterId) {
  if (!currentProfile) return;
  battleRenderPause.enterBattle();
  const handle = openBattle(monsterId, currentProfile, {
    container: overlayRoot,
    heroVrm: getPreloadedHeroVrm(),
    heroVrmPromise: preloadHeroVrm(),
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

function handleWorldInteract(event) {
  if (!currentProfile || !event) return;
  audio.sfx('click');

  const rank = rankOf(currentProfile.xp, currentProfile.bossesDefeated);
  const rankIdx = RANK_ORDER[rank] ?? 0;

  if (event.kind === 'monster') {
    startBattleFlow(event.id);
    return;
  }

  if (event.kind === 'gate') {
    if (rankIdx < RANK_ORDER.D) {
      openVisualNovelDialogue({
        speaker: TEXT.gateName,
        icon: '🔒',
        lines: [
          `語序之塔 1F 的結界正在閃耀，目前需要達到 D 級冒險者（400 XP）才能解除封印。`,
          `你目前的階級是 ${rank} 級（${currentProfile.xp} XP）。先在村莊周圍擊敗魔物累積經驗值吧！`,
        ],
      });
    } else {
      openVisualNovelDialogue({
        speaker: TEXT.gateName,
        icon: '⛩️',
        lines: [
          `語序之塔 1F 的封印已開啟！門後沉睡著「沉默魔王的使徒」。`,
          `準備好迎接詞彙、文法語序與會話三階段的言靈試煉了嗎？`,
        ],
        confirmLabel: TEXT.vnEnterBoss,
        onConfirm: () => startBattleFlow('boss1'),
      });
    }
    return;
  }

  if (event.kind === 'npc' && event.id === 'receptionist') {
    const rankTip =
      rank === 'F'
        ? '累積到 150 XP 晉升 E 級後，東側林間就會出現「亂序石像」喔！'
        : rank === 'E'
          ? '太棒了！累積到 400 XP 晉升 D 級，北方「語序之塔 1F」的大門就會為你開啟！'
          : '你的言靈之力已經足以挑戰「語序之塔 1F」的沉默使徒，加油！';

    openVisualNovelDialogue({
      speaker: TEXT.receptionistName,
      icon: '🏛️',
      lines: [
        `歡迎來到冒險者公會，${currentProfile.name}！身為 ${rank} 級${jobNameOf(currentProfile.job)}，今天的狀態如何？`,
        rankTip,
        '公會的每日委託看板正在籌備中，先去挑戰廣場旁的詞彙史萊姆暖身吧！',
      ],
    });
    return;
  }

  if (event.kind === 'npc' && event.id === 'mentor') {
    openVisualNovelDialogue({
      speaker: TEXT.mentorName,
      icon: '🧙',
      lines: [
        `${currentProfile.name}，記住言靈之境的法則：越不熟練的單字（熟練度盒 1），答對時能轉化為雙倍經驗值！`,
        '詞彙題在前 40% 時間內迅速作答會觸發「暴擊 ×2」，連續答對 4 題還會自動詠唱補血咒語。',
        '就算不小心答錯也沒關係，我會在戰鬥中為你解析正確答案與例句。',
      ],
    });
  }
}

function enterWorld(profile) {
  currentProfile = profile;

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

  // Preload & warm-compile hero VRM and battle monster GLBs once in the background
  preloadBattleModels();

  if (!unsubscribeInteract) {
    unsubscribeInteract = onInteract(handleWorldInteract);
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
}

function showTitle() {
  currentProfile = null;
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
  };
}

if (screenRoot) {
  setupDebugHook();
  showTitle();
}
