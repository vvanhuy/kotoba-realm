// Adventurer Status Card (冒險者卡): rank, level, XP, 4 skill stat bars,
// pure-div 7-day activity chart (Asia/Taipei), and weak words (破損頁) with TTS & mentor tips.

import { audio } from '../core/audio.js';
import { loadCards } from '../core/data.js';
import { JOBS } from '../core/profile.js';
import { levelOf, rankOf, xpForLevel } from '../core/progression.js';
import { dailyCounts, summarize, weakCards } from '../core/stats.js';
import { getAttempts } from '../core/storage.js';
import { speak, stopSpeaking } from '../core/tts.js';
import { esc } from '../core/ui.js';
import { renderChibiSvg } from './title.js';

const TEXT = {
  title: '冒險者卡',
  backBtn: '返回村莊',
  rankUnit: '級冒險者',
  levelPrefix: 'Lv.',
  xpUnit: 'XP',
  scrollsLabel: '提示卷',
  bossTitle: '見習言靈師',
  summaryHeading: '學習總覽',
  totalLabel: '總作答題數',
  correctLabel: '答對題數',
  accuracyLabel: '整體正確率',
  skillsHeading: '言靈四項能力',
  skillVocab: '詞彙',
  skillGrammar: '文法',
  skillListening: '聽力',
  skillTalk: '會話',
  chartHeading: '近 7 日作答紀錄（台北時間）',
  weakHeading: '破損頁（常錯單字）',
  weakEmpty: '目前沒有常錯單字！去挑戰魔物累積學習紀錄吧。',
  wrongPrefix: '錯誤',
  wrongSuffix: '次',
  boxPrefix: '盒',
  speakBtn: '發音',
  mentorBtn: '導師的建議',
  mentorCloseBtn: '收起建議',
  mentorTitle: '導師的建議',
  speakExampleBtn: '朗讀例句',
};

const STYLE_ID = 'kr-status-style';

function ensureStatusStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .status-overlay {
      min-height: 100%;
      width: 100%;
      background: radial-gradient(circle at 50% 0%, rgba(28, 44, 82, 0.96), rgba(7, 11, 21, 0.98) 72%);
      padding: 16px 12px 32px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .status-shell {
      width: 100%;
      max-width: 860px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
    }
    .status-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .status-title {
      margin: 0;
      font-size: 1.35rem;
    }
    .status-hero-row {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }
    .status-hero-meta {
      flex: 1 1 200px;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .status-name-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .status-player-name {
      margin: 0;
      font-size: 1.25rem;
      word-break: break-word;
    }
    .status-sub {
      color: var(--text-muted);
      font-size: 0.9rem;
    }
    .status-title-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 10px;
      border-radius: 999px;
      background: rgba(167, 139, 250, 0.18);
      border: 1px solid var(--violet);
      color: #ede9fe;
      font-size: 0.78rem;
      font-weight: 700;
    }
    .status-xp-track {
      width: 100%;
      height: 10px;
      border-radius: 999px;
      background: rgba(11, 17, 32, 0.9);
      border: 1px solid var(--border);
      overflow: hidden;
    }
    .status-xp-fill {
      height: 100%;
      background: linear-gradient(90deg, #eab308, #f5b942);
    }
    .status-xp-meta {
      display: flex;
      justify-content: space-between;
      font-size: 0.82rem;
      color: var(--text-muted);
      gap: 8px;
      flex-wrap: wrap;
    }
    .status-summary-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-top: 10px;
    }
    .status-metric {
      padding: 12px 8px;
      border-radius: var(--radius-sm);
      background: rgba(14, 22, 41, 0.84);
      border: 1px solid var(--border);
      text-align: center;
    }
    .status-metric-label {
      display: block;
      font-size: 0.78rem;
      color: var(--text-muted);
    }
    .status-metric-val {
      display: block;
      margin-top: 4px;
      font-size: 1.25rem;
      font-weight: 800;
      color: var(--text);
    }
    .status-metric-val.is-accent {
      color: var(--accent);
    }
    .status-two-col {
      display: grid;
      grid-template-columns: 1fr;
      gap: 14px;
    }
    @media (min-width: 720px) {
      .status-two-col {
        grid-template-columns: 1fr 1fr;
      }
    }
    .status-skill-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 12px;
    }
    .status-skill-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .status-skill-head {
      display: flex;
      justify-content: space-between;
      font-size: 0.88rem;
      font-weight: 600;
    }
    .status-skill-track {
      height: 11px;
      border-radius: 999px;
      background: rgba(11, 17, 32, 0.9);
      border: 1px solid var(--border);
      overflow: hidden;
    }
    .status-skill-fill {
      height: 100%;
      border-radius: 999px;
    }
    .status-skill-fill.is-vocab { background: linear-gradient(90deg, #0284c7, #38bdf8); }
    .status-skill-fill.is-grammar { background: linear-gradient(90deg, #ca8a04, #f5b942); }
    .status-skill-fill.is-listening { background: linear-gradient(90deg, #16a34a, #4ade80); }
    .status-skill-fill.is-talk { background: linear-gradient(90deg, #7c3aed, #a78bfa); }

    /* Pure-div 7-day bar chart */
    .status-chart {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 6px;
      align-items: end;
      height: 165px;
      padding-top: 16px;
      margin-top: 10px;
    }
    .status-bar-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      height: 100%;
      gap: 6px;
      min-width: 0;
    }
    .status-bar-count {
      font-size: 0.76rem;
      font-weight: 700;
      color: var(--accent);
      font-variant-numeric: tabular-nums;
    }
    .status-bar-track {
      width: 100%;
      max-width: 34px;
      height: 100px;
      border-radius: 8px 8px 4px 4px;
      background: rgba(11, 17, 32, 0.72);
      border: 1px solid var(--border);
      display: flex;
      align-items: flex-end;
      overflow: hidden;
    }
    .status-bar-fill {
      width: 100%;
      background: linear-gradient(180deg, var(--accent), var(--accent-strong));
      border-radius: 6px 6px 0 0;
      min-height: 3px;
      transition: height 0.25s ease;
    }
    .status-bar-fill.is-zero {
      background: rgba(148, 163, 184, 0.25);
    }
    .status-bar-label {
      font-size: 0.72rem;
      color: var(--text-muted);
      white-space: nowrap;
    }

    /* Weak cards (破損頁) */
    .status-weak-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 12px;
    }
    .status-weak-item {
      padding: 12px;
      border-radius: var(--radius-sm);
      background: rgba(14, 22, 41, 0.86);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .status-weak-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .status-weak-info {
      min-width: 0;
      flex: 1 1 160px;
    }
    .status-weak-word-row {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }
    .status-weak-word {
      font-size: 1.05rem;
      font-weight: 800;
      color: var(--gold);
      word-break: break-word;
    }
    .status-weak-ipa {
      font-size: 0.84rem;
      color: var(--text-muted);
    }
    .status-weak-zh {
      font-size: 0.92rem;
      margin-top: 2px;
    }
    .status-weak-badges {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      margin-top: 4px;
    }
    .status-pill-danger {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 700;
      background: rgba(248, 113, 113, 0.16);
      border: 1px solid var(--danger);
      color: #fecaca;
    }
    .status-pill-box {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 700;
      background: rgba(56, 189, 248, 0.14);
      border: 1px solid rgba(56, 189, 248, 0.45);
      color: var(--accent);
    }
    .status-weak-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .status-mentor-panel {
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: rgba(11, 17, 32, 0.85);
      border: 1px solid rgba(167, 139, 250, 0.45);
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 0.9rem;
    }
    .status-mentor-title {
      font-weight: 700;
      color: var(--violet);
    }
    .status-mentor-body {
      line-height: 1.6;
      overflow-wrap: break-word;
    }
    .status-empty {
      padding: 18px 12px;
      border-radius: var(--radius-sm);
      border: 1px dashed var(--border-strong);
      text-align: center;
      color: var(--text-muted);
      margin-top: 10px;
    }
  `;
  document.head.appendChild(style);
}

function jobLabel(jobId) {
  const found = JOBS.find((j) => j.id === jobId || j.name === jobId);
  return found ? `${found.icon} ${found.name}` : String(jobId || '');
}

function buildReviewFallback(card) {
  const posPart = card.pos ? `（${card.pos}）` : '';
  const base = `正確詞義：${card.word}${posPart} ＝ ${card.zh}。`;
  if (card.example) {
    const zhPart = card.exampleZh ? `（${card.exampleZh}）` : '';
    return `${base} 例句：${card.example}${zhPart}`;
  }
  return base;
}

export function openStatus(profile, options = {}) {
  const {
    container = typeof document !== 'undefined' ? document.getElementById('overlay-root') : null,
    onClose,
    onExplain,
  } = options;

  if (!container || !profile) return null;
  ensureStatusStyles();

  let expandedCardId = null;
  let closed = false;

  function closeOverlay() {
    if (closed) return;
    closed = true;
    stopSpeaking();
    document.removeEventListener('keydown', handleKeyDown);
    container.innerHTML = '';
    container.hidden = true;
    if (typeof onClose === 'function') {
      onClose();
    }
  }

  function handleKeyDown(ev) {
    if (closed) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeOverlay();
    }
  }

  function render() {
    const rank = rankOf(profile.xp, profile.bossesDefeated);
    const level = levelOf(profile.xp);
    const floorXp = xpForLevel(level);
    const ceilXp = xpForLevel(level + 1);
    const xpPct = Math.min(100, Math.round(((Math.max(0, profile.xp - floorXp)) / Math.max(1, ceilXp - floorXp)) * 100));

    const attempts = getAttempts(profile.id);
    const summary = summarize(attempts);
    const days = dailyCounts(attempts, 7);
    const maxDayCount = Math.max(1, ...days.map((d) => d.count));

    const allCards = loadCards(profile.id);
    const cardById = new Map(allCards.map((c) => [c.id, c]));
    const weakList = weakCards(profile.id, 10)
      .map((entry) => ({
        ...entry,
        card: cardById.get(entry.cardId) || null,
      }))
      .filter((entry) => entry.card);

    const stats = profile.stats || { vocab: 0, grammar: 0, listening: 0, talk: 0 };
    const skillRows = [
      { key: 'vocab', label: TEXT.skillVocab, value: Number(stats.vocab) || 0 },
      { key: 'grammar', label: TEXT.skillGrammar, value: Number(stats.grammar) || 0 },
      { key: 'listening', label: TEXT.skillListening, value: Number(stats.listening) || 0 },
      { key: 'talk', label: TEXT.skillTalk, value: Number(stats.talk) || 0 },
    ];
    const maxSkill = Math.max(100, ...skillRows.map((s) => s.value));
    const hasBossTitle = Array.isArray(profile.bossesDefeated) && profile.bossesDefeated.length > 0;

    container.hidden = false;
    container.innerHTML = `
      <div class="status-overlay" role="dialog" aria-modal="true" aria-label="${esc(TEXT.title)}">
        <div class="status-shell">
          <header class="status-header card">
            <h2 class="status-title">🪪 ${esc(TEXT.title)}</h2>
            <button type="button" class="btn-secondary" id="kr-status-close">${esc(TEXT.backBtn)}</button>
          </header>

          <section class="card">
            <div class="status-hero-row">
              <span class="chibi-badge chibi-large">${renderChibiSvg(profile.hair, profile.outfit)}</span>
              <div class="status-hero-meta">
                <div class="status-name-row">
                  <h3 class="status-player-name" id="kr-status-player-name"></h3>
                  <span class="rank-badge">${esc(rank)}${esc(TEXT.rankUnit)}</span>
                  ${hasBossTitle ? `<span class="status-title-pill">👑 ${esc(TEXT.bossTitle)}</span>` : ''}
                </div>
                <div class="status-sub">
                  ${esc(jobLabel(profile.job))} · ${esc(TEXT.levelPrefix)}${level} · 📜 ${esc(TEXT.scrollsLabel)} ${profile.hintScrolls ?? 0}
                </div>
                <div class="status-xp-track">
                  <div class="status-xp-fill" style="width: ${xpPct}%"></div>
                </div>
                <div class="status-xp-meta">
                  <span>${profile.xp} ${esc(TEXT.xpUnit)}</span>
                  <span>下一級：${ceilXp} ${esc(TEXT.xpUnit)}</span>
                </div>
              </div>
            </div>

            <div class="status-summary-grid">
              <div class="status-metric">
                <span class="status-metric-label">${esc(TEXT.totalLabel)}</span>
                <span class="status-metric-val">${summary.total}</span>
              </div>
              <div class="status-metric">
                <span class="status-metric-label">${esc(TEXT.correctLabel)}</span>
                <span class="status-metric-val">${summary.correct}</span>
              </div>
              <div class="status-metric">
                <span class="status-metric-label">${esc(TEXT.accuracyLabel)}</span>
                <span class="status-metric-val is-accent">${summary.accuracy}%</span>
              </div>
            </div>
          </section>

          <div class="status-two-col">
            <section class="card">
              <h3 class="section-title">${esc(TEXT.skillsHeading)}</h3>
              <div class="status-skill-list">
                ${skillRows
                  .map((s) => {
                    const pct = Math.min(100, Math.round((s.value / maxSkill) * 100));
                    return `
                      <div class="status-skill-row">
                        <div class="status-skill-head">
                          <span>${esc(s.label)}</span>
                          <span>${s.value} ${esc(TEXT.xpUnit)}</span>
                        </div>
                        <div class="status-skill-track">
                          <div class="status-skill-fill is-${esc(s.key)}" style="width: ${pct}%"></div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>

            <section class="card">
              <h3 class="section-title">${esc(TEXT.chartHeading)}</h3>
              <div class="status-chart" role="img" aria-label="${esc(TEXT.chartHeading)}">
                ${days
                  .map((d) => {
                    const heightPct = d.count > 0 ? Math.max(8, Math.round((d.count / maxDayCount) * 100)) : 4;
                    return `
                      <div class="status-bar-col">
                        <span class="status-bar-count">${d.count}</span>
                        <div class="status-bar-track">
                          <div class="status-bar-fill ${d.count === 0 ? 'is-zero' : ''}" style="height: ${heightPct}%"></div>
                        </div>
                        <span class="status-bar-label">${esc(d.label)}</span>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>
          </div>

          <section class="card">
            <h3 class="section-title">🩹 ${esc(TEXT.weakHeading)}</h3>
            ${
              weakList.length === 0
                ? `<div class="status-empty">${esc(TEXT.weakEmpty)}</div>`
                : `<div class="status-weak-list">
                    ${weakList
                      .map((entry) => {
                        const isExpanded = expandedCardId === entry.cardId;
                        return `
                          <article class="status-weak-item" data-weak-id="${esc(entry.cardId)}">
                            <div class="status-weak-top">
                              <div class="status-weak-info">
                                <div class="status-weak-word-row">
                                  <span class="status-weak-word">${esc(entry.card.word)}</span>
                                  ${entry.card.ipa ? `<span class="status-weak-ipa">${esc(entry.card.ipa)}</span>` : ''}
                                </div>
                                <div class="status-weak-zh">${esc(entry.card.zh)}</div>
                                <div class="status-weak-badges">
                                  <span class="status-pill-danger">${esc(TEXT.wrongPrefix)} ${entry.wrong} ${esc(TEXT.wrongSuffix)}</span>
                                  <span class="status-pill-box">${esc(TEXT.boxPrefix)} ${entry.box}</span>
                                </div>
                              </div>
                              <div class="status-weak-actions">
                                <button type="button" class="btn-secondary" data-speak-word="${esc(entry.card.word)}">
                                  🔊 ${esc(TEXT.speakBtn)}
                                </button>
                                <button type="button" class="btn-ghost" data-toggle-mentor="${esc(entry.cardId)}">
                                  🧙 ${esc(isExpanded ? TEXT.mentorCloseBtn : TEXT.mentorBtn)}
                                </button>
                              </div>
                            </div>
                            ${
                              isExpanded
                                ? `<div class="status-mentor-panel">
                                    <div class="status-mentor-title">🧙 ${esc(TEXT.mentorTitle)}</div>
                                    <div class="status-mentor-body" data-status-mentor-slot="${esc(entry.cardId)}"></div>
                                    ${
                                      entry.card.example
                                        ? `<div>
                                            <button type="button" class="btn-ghost" data-speak-example="${esc(entry.card.example)}">
                                              🔊 ${esc(TEXT.speakExampleBtn)}
                                            </button>
                                          </div>`
                                        : ''
                                    }
                                  </div>`
                                : ''
                            }
                          </article>
                        `;
                      })
                      .join('')}
                  </div>`
            }
          </section>
        </div>
      </div>
    `;

    // Safe user name rendering via textContent
    const nameEl = container.querySelector('#kr-status-player-name');
    if (nameEl) nameEl.textContent = profile.name;

    // Populate expanded mentor slot safely
    if (expandedCardId) {
      const slot = Array.from(container.querySelectorAll('[data-status-mentor-slot]')).find(
        (el) => el.dataset.statusMentorSlot === expandedCardId,
      );
      const targetCard = cardById.get(expandedCardId);
      if (slot && targetCard) {
        const fallbackText = buildReviewFallback(targetCard);
        if (typeof onExplain === 'function') {
          onExplain(slot, {
            mode: 'review',
            prompt: targetCard.zh,
            expectedCard: targetCard,
            givenCard: null,
            given: '',
            fallbackText,
          });
        } else {
          slot.textContent = fallbackText;
        }
      }
    }

    container.querySelector('#kr-status-close')?.addEventListener('click', () => {
      audio.sfx('click');
      closeOverlay();
    });

    container.querySelectorAll('[data-speak-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        speak(btn.dataset.speakWord);
      });
    });

    container.querySelectorAll('[data-speak-example]').forEach((btn) => {
      btn.addEventListener('click', () => {
        speak(btn.dataset.speakExample);
      });
    });

    container.querySelectorAll('[data-toggle-mentor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.sfx('click');
        const cid = btn.dataset.toggleMentor;
        expandedCardId = expandedCardId === cid ? null : cid;
        render();
      });
    });
  }

  document.addEventListener('keydown', handleKeyDown);
  render();

  return {
    close: closeOverlay,
    refresh: () => render(),
  };
}
