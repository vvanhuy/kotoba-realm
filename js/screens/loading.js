// Non-blocking 3D model loading overlay with real loader progress % and bilingual English tips.

import { getLang, t } from '../core/i18n.js';
import { pickLoadingTip } from '../core/loader-progress.js';
import { esc } from '../core/ui.js';

function formatAssetDetail(snapshot) {
  if (!snapshot || !snapshot.assets) return '';
  if (snapshot.isComplete) {
    return snapshot.hasFailures ? t('loading.fallback2d') : t('loading.ready');
  }
  const hero = snapshot.assets.hero;
  if (hero && !hero.done) {
    return `${t('loading.assetHero')} (${hero.percent}%)`;
  }
  return `${t('loading.assetMonsters')} (${snapshot.doneCount}/${snapshot.totalCount})`;
}

export function showLoadingOverlay({
  subscribeProgress = null,
  onClose = null,
  autoCloseMs = 260,
} = {}) {
  if (typeof document === 'undefined' || !document.body) {
    return { update() {}, close() {} };
  }

  const existing = document.getElementById('kr-loading-overlay');
  if (existing) existing.remove();

  const lang = getLang();
  let currentTip = pickLoadingTip(lang);
  let closed = false;
  let unsubscribe = null;
  let autoCloseTimer = null;

  const root = document.createElement('div');
  root.id = 'kr-loading-overlay';
  root.className = 'kr-loading-overlay';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');

  root.innerHTML = `
    <section class="kr-dq-panel kr-loading-card">
      <div class="kr-loading-head">
        <h2 class="kr-loading-title">${esc(t('loading.title'))}</h2>
        <span class="kr-loading-pct" id="kr-loading-pct">0%</span>
      </div>
      <div class="kr-loading-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="kr-loading-bar-track">
        <div class="kr-loading-fill" id="kr-loading-fill" style="width:0%"></div>
      </div>
      <div class="kr-loading-status" id="kr-loading-status">${esc(t('loading.subtitle'))}</div>
      <div class="kr-loading-tip-box">
        <div class="kr-loading-tip-label">💡 ${esc(t('loading.tipLabel'))}</div>
        <p class="kr-loading-tip-text" id="kr-loading-tip-text">${esc(currentTip.text)}</p>
      </div>
      <div class="kr-loading-actions">
        <button type="button" class="btn-secondary kr-loading-tip-btn" id="kr-loading-next-tip">${esc(t('loading.nextTip'))}</button>
        <button type="button" class="btn-secondary kr-loading-skip-btn" id="kr-loading-skip">${esc(t('loading.skip'))}</button>
      </div>
    </section>
  `;

  document.body.appendChild(root);

  const pctEl = root.querySelector('#kr-loading-pct');
  const fillEl = root.querySelector('#kr-loading-fill');
  const trackEl = root.querySelector('#kr-loading-bar-track');
  const statusEl = root.querySelector('#kr-loading-status');
  const tipTextEl = root.querySelector('#kr-loading-tip-text');

  const rotateTip = () => {
    if (closed) return;
    currentTip = pickLoadingTip(getLang(), Math.random, currentTip.id);
    if (tipTextEl) tipTextEl.textContent = currentTip.text;
  };

  const tipTimer = window.setInterval(rotateTip, 4500);

  function close() {
    if (closed) return;
    closed = true;
    window.clearInterval(tipTimer);
    if (autoCloseTimer) {
      window.clearTimeout(autoCloseTimer);
      autoCloseTimer = null;
    }
    if (typeof unsubscribe === 'function') {
      unsubscribe();
      unsubscribe = null;
    }
    root.remove();
    if (typeof onClose === 'function') onClose();
  }

  function update(snapshot) {
    if (closed || !snapshot) return;
    const pct = Math.max(0, Math.min(100, Math.round(Number(snapshot.percent) || 0)));
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (trackEl) trackEl.setAttribute('aria-valuenow', String(pct));
    if (statusEl) statusEl.textContent = formatAssetDetail(snapshot);

    if (snapshot.isComplete && !autoCloseTimer) {
      const delay = snapshot.hasFailures ? Math.max(autoCloseMs, 600) : autoCloseMs;
      autoCloseTimer = window.setTimeout(close, delay);
    }
  }

  root.querySelector('#kr-loading-next-tip')?.addEventListener('click', rotateTip);
  root.querySelector('#kr-loading-skip')?.addEventListener('click', close);

  if (typeof subscribeProgress === 'function') {
    unsubscribe = subscribeProgress(update);
  }

  return { update, close };
}

export function showLoadingDemo() {
  let pct = 0;
  let demoTimer = null;
  const handle = showLoadingOverlay({
    autoCloseMs: 650,
    onClose() {
      if (demoTimer) {
        window.clearInterval(demoTimer);
        demoTimer = null;
      }
    },
  });
  demoTimer = window.setInterval(() => {
    pct = Math.min(100, pct + 12);
    const done = pct >= 100;
    handle.update({
      percent: pct,
      doneCount: done ? 3 : pct > 80 ? 2 : pct > 65 ? 1 : 0,
      totalCount: 3,
      isComplete: done,
      hasFailures: false,
      assets: {
        hero: { done: pct >= 70, percent: Math.min(100, Math.round((pct / 70) * 100)) },
      },
    });
    if (done && demoTimer) {
      window.clearInterval(demoTimer);
      demoTimer = null;
    }
  }, 220);
  return handle;
}
