// SPA entry point: routes between Title screen and World view, and exposes ?debug=1 hooks only when requested.

import {
  JOBS,
  exportFilename,
  exportSave,
  getActive,
  listProfiles,
  saveProfile,
} from './core/profile.js';
import { levelOf, rankOf } from './core/progression.js';
import { esc, toast } from './core/ui.js';
import { mountTitle, renderChibiSvg } from './screens/title.js';

const TEXT = {
  villageTitle: '起始之村（世界載入準備中）',
  villageNote: '3D 起始之村將於後續階段接上，目前已載入你的冒險者資料與本機存檔。',
  rankUnit: '級冒險者',
  levelPrefix: 'Lv.',
  xpLabel: '總經驗值',
  scrollsLabel: '提示卷',
  vocabLabel: '詞彙',
  grammarLabel: '文法',
  listeningLabel: '聽力',
  talkLabel: '會話',
  exportBtn: '匯出存檔',
  exportDone: '已下載角色存檔',
  exportError: '匯出存檔失敗',
  backToTitle: '返回標題畫面',
};

const screenRoot = document.getElementById('screen-root');
let audioUnlocked = false;
let currentProfile = null;

function jobNameOf(jobId) {
  const found = JOBS.find((item) => item.id === jobId || item.name === jobId);
  return found ? `${found.icon} ${found.name}` : String(jobId || '');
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

function showWorldPlaceholder(profile) {
  currentProfile = profile;
  const rank = rankOf(profile.xp, profile.bossesDefeated);
  const level = levelOf(profile.xp);

  screenRoot.innerHTML = `
    <main class="world-placeholder">
      <section class="card">
        <div class="world-status-row">
          <span class="chibi-badge chibi-large">${renderChibiSvg(profile.hair, profile.outfit)}</span>
          <div>
            <div class="profile-name-row">
              <h1 class="section-title" id="kr-world-player-name"></h1>
              <span class="rank-badge">${esc(rank)}${esc(TEXT.rankUnit)}</span>
            </div>
            <p class="profile-meta" id="kr-world-player-sub"></p>
          </div>
        </div>
      </section>

      <section class="card">
        <h2 class="section-title">${esc(TEXT.villageTitle)}</h2>
        <p class="profile-meta">${esc(TEXT.villageNote)}</p>

        <div class="world-stats-grid">
          <div class="stat-tile">
            <span class="stat-label">${esc(TEXT.xpLabel)}</span>
            <span class="stat-val">${profile.xp}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">${esc(TEXT.scrollsLabel)}</span>
            <span class="stat-val">${profile.hintScrolls}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">${esc(TEXT.vocabLabel)}</span>
            <span class="stat-val">${profile.stats?.vocab ?? 0}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">${esc(TEXT.grammarLabel)}</span>
            <span class="stat-val">${profile.stats?.grammar ?? 0}</span>
          </div>
        </div>
      </section>

      <div class="world-actions">
        <button type="button" class="btn-secondary" id="kr-world-export">${esc(TEXT.exportBtn)}</button>
        <button type="button" class="btn-ghost" id="kr-world-back">${esc(TEXT.backToTitle)}</button>
      </div>
    </main>
  `;

  const nameEl = screenRoot.querySelector('#kr-world-player-name');
  const subEl = screenRoot.querySelector('#kr-world-player-sub');
  if (nameEl) nameEl.textContent = profile.name;
  if (subEl) subEl.textContent = `${jobNameOf(profile.job)} · ${TEXT.levelPrefix}${level}`;

  screenRoot.querySelector('#kr-world-export')?.addEventListener('click', () => {
    downloadSave(profile);
  });
  screenRoot.querySelector('#kr-world-back')?.addEventListener('click', () => {
    showTitle();
  });
}

function showTitle() {
  currentProfile = null;
  mountTitle(screenRoot, {
    onAudioUnlock() {
      audioUnlocked = true;
    },
    onStart(profile) {
      showWorldPlaceholder(profile);
    },
  });
}

function setupDebugHook() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('debug') !== '1') return;

  window.__kr = {
    get audioUnlocked() {
      return audioUnlocked;
    },
    getActive,
    listProfiles,
    openTitle: showTitle,
    grantXp(amount = 50) {
      const active = getActive();
      if (!active) return null;
      const next = { ...active, xp: Math.max(0, (active.xp || 0) + Number(amount || 0)) };
      saveProfile(next);
      if (currentProfile && currentProfile.id === next.id) {
        showWorldPlaceholder(next);
      }
      return next;
    },
  };
}

if (screenRoot) {
  setupDebugHook();
  showTitle();
}
