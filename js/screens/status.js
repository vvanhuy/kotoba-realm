// Adventurer Status Card (冒險者卡): rank, level, XP, 4 skill stat bars,
// pure-div 7-day activity chart (Asia/Taipei), and weak words (破損頁) with TTS & mentor tips.

import { audio } from '../core/audio.js';
import { loadCards } from '../core/data.js';
import { cardExampleTranslation, cardMeaning, formatRankAdventurer, t } from '../core/i18n.js';
import { JOBS } from '../core/profile.js';
import { levelOf, rankOf, xpForLevel } from '../core/progression.js';
import { dailyCounts, summarize, weakCards } from '../core/stats.js';
import { getAttempts } from '../core/storage.js';
import { speak, stopSpeaking } from '../core/tts.js';
import { esc } from '../core/ui.js';
import { renderChibiSvg } from './title.js';

function jobLabel(jobId) {
  const found = JOBS.find((j) => j.id === jobId || j.name === jobId);
  return found ? `${found.icon} ${t(`job.${found.id}.name`)}` : String(jobId || '');
}

function buildReviewFallback(card) {
  const posPart = card.pos ? ` (${card.pos})` : '';
  const base = t('status.reviewFallbackBase', {
    word: card.word,
    posPart,
    meaning: cardMeaning(card),
  });
  if (card.example) {
    const exTrans = cardExampleTranslation(card);
    const transPart = exTrans ? ` (${exTrans})` : '';
    return `${base}${t('status.reviewFallbackEx', { example: card.example, transPart })}`;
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
      { key: 'vocab', label: t('status.skillVocab'), value: Number(stats.vocab) || 0 },
      { key: 'grammar', label: t('status.skillGrammar'), value: Number(stats.grammar) || 0 },
      { key: 'listening', label: t('status.skillListening'), value: Number(stats.listening) || 0 },
      { key: 'talk', label: t('status.skillTalk'), value: Number(stats.talk) || 0 },
    ];
    const maxSkill = Math.max(100, ...skillRows.map((s) => s.value));
    const hasBossTitle = Array.isArray(profile.bossesDefeated) && profile.bossesDefeated.length > 0;

    container.hidden = false;
    container.innerHTML = `
      <div class="status-overlay" role="dialog" aria-modal="true" aria-label="${esc(t('status.title'))}">
        <div class="status-shell">
          <header class="status-header card">
            <h2 class="status-title">🪪 ${esc(t('status.title'))}</h2>
            <button type="button" class="btn-secondary" id="kr-status-close">${esc(t('common.backToVillage'))}</button>
          </header>

          <section class="card">
            <div class="status-hero-row">
              <span class="chibi-badge chibi-large">${renderChibiSvg(profile.hair, profile.outfit)}</span>
              <div class="status-hero-meta">
                <div class="status-name-row">
                  <h3 class="status-player-name" id="kr-status-player-name"></h3>
                  <span class="rank-badge">${esc(formatRankAdventurer(rank))}</span>
                  ${hasBossTitle ? `<span class="status-title-pill">👑 ${esc(t('monster.boss1.title'))}</span>` : ''}
                </div>
                <div class="status-sub">
                  ${esc(jobLabel(profile.job))} · ${esc(t('common.levelPrefix'))}${level} · 📜 ${esc(t('status.scrolls', { count: profile.hintScrolls ?? 0 }))}
                </div>
                <div class="status-xp-track">
                  <div class="status-xp-fill" style="width: ${xpPct}%"></div>
                </div>
                <div class="status-xp-meta">
                  <span>${profile.xp} ${esc(t('common.xp'))}</span>
                  <span>${esc(t('status.nextLevel', { xp: ceilXp }))}</span>
                </div>
              </div>
            </div>

            <div class="status-summary-grid">
              <div class="status-metric">
                <span class="status-metric-label">${esc(t('status.totalLabel'))}</span>
                <span class="status-metric-val">${summary.total}</span>
              </div>
              <div class="status-metric">
                <span class="status-metric-label">${esc(t('status.correctLabel'))}</span>
                <span class="status-metric-val">${summary.correct}</span>
              </div>
              <div class="status-metric">
                <span class="status-metric-label">${esc(t('status.accuracyLabel'))}</span>
                <span class="status-metric-val is-accent">${summary.accuracy}%</span>
              </div>
            </div>
          </section>

          <div class="status-two-col">
            <section class="card">
              <h3 class="section-title">${esc(t('status.skillsHeading'))}</h3>
              <div class="status-skill-list">
                ${skillRows
                  .map((s) => {
                    const pct = Math.min(100, Math.round((s.value / maxSkill) * 100));
                    return `
                      <div class="status-skill-row">
                        <div class="status-skill-head">
                          <span>${esc(s.label)}</span>
                          <span>${s.value} ${esc(t('common.xp'))}</span>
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
              <h3 class="section-title">${esc(t('status.chartHeading'))}</h3>
              <div class="status-chart" role="img" aria-label="${esc(t('status.chartHeading'))}">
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
            <h3 class="section-title">🩹 ${esc(t('status.weakHeading'))}</h3>
            ${
              weakList.length === 0
                ? `<div class="status-empty">${esc(t('status.weakEmpty'))}</div>`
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
                                <div class="status-weak-zh">${esc(cardMeaning(entry.card))}</div>
                                <div class="status-weak-badges">
                                  <span class="status-pill-danger">${esc(t('status.wrongCount', { count: entry.wrong }))}</span>
                                  <span class="status-pill-box">${esc(t('status.boxBadge', { box: entry.box }))}</span>
                                </div>
                              </div>
                              <div class="status-weak-actions">
                                <button type="button" class="btn-secondary" data-speak-word="${esc(entry.card.word)}">
                                  🔊 ${esc(t('status.speakBtn'))}
                                </button>
                                <button type="button" class="btn-ghost" data-toggle-mentor="${esc(entry.cardId)}">
                                  🧙 ${esc(isExpanded ? t('status.mentorCloseBtn') : t('status.mentorBtn'))}
                                </button>
                              </div>
                            </div>
                            ${
                              isExpanded
                                ? `<div class="status-mentor-panel">
                                    <div class="status-mentor-title">🧙 ${esc(t('status.mentorTitle'))}</div>
                                    <div class="status-mentor-body" data-status-mentor-slot="${esc(entry.cardId)}"></div>
                                    ${
                                      entry.card.example
                                        ? `<div>
                                            <button type="button" class="btn-ghost" data-speak-example="${esc(entry.card.example)}">
                                              🔊 ${esc(t('status.speakExampleBtn'))}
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
            prompt: cardMeaning(targetCard),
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
