// Bestiary Screen (魔物圖鑑 / Sổ Tay Quái Vật):
// Shows discovered monsters with name, weakTopic badge, win count; undiscovered monsters as dark silhouettes "???".

import { MONSTER_LIST } from '../../data/monsters.js';
import { TOPIC_META } from '../battle/runes.js';
import { audio } from '../core/audio.js';
import { buildBestiaryEntries } from '../core/bestiary.js';
import { monsterName, t, topicName } from '../core/i18n.js';
import { esc } from '../core/ui.js';

function renderBestiaryIcon(monsterId) {
  const id = String(monsterId || '');
  if (id.includes('boss')) {
    return `
      <svg class="bestiary-svg" viewBox="0 0 96 96" aria-hidden="true">
        <path d="M20 84 L28 34 Q48 10 68 34 L76 84 Z" fill="#4c1d95" stroke="#0b1120" stroke-width="3.5" stroke-linejoin="round" />
        <path d="M32 42 Q48 22 64 42 Q48 56 32 42 Z" fill="#120b24" stroke="#f5b942" stroke-width="2.2" />
        <circle cx="41" cy="41" r="3.5" fill="#f87171" />
        <circle cx="55" cy="41" r="3.5" fill="#f87171" />
        <polygon points="48,57 53,64 48,71 43,64" fill="#f5b942" />
      </svg>
    `;
  }
  if (id.includes('golem')) {
    return `
      <svg class="bestiary-svg" viewBox="0 0 96 96" aria-hidden="true">
        <polygon points="24,78 16,42 32,20 64,20 80,42 72,78" fill="#5b677d" stroke="#0b1120" stroke-width="3.5" stroke-linejoin="round" />
        <circle cx="48" cy="48" r="10" fill="#2ec4b6" stroke="#0b1120" stroke-width="2.5" />
        <rect x="33" y="34" width="9" height="4" rx="2" fill="#f5b942" />
        <rect x="54" y="34" width="9" height="4" rx="2" fill="#f5b942" />
      </svg>
    `;
  }
  return `
    <svg class="bestiary-svg" viewBox="0 0 96 96" aria-hidden="true">
      <path d="M16 66 C16 34, 32 22, 48 22 C64 22, 80 34, 80 66 C80 78, 66 82, 48 82 C30 82, 16 78, 16 66 Z" fill="#38bdf8" stroke="#0b1120" stroke-width="3.5" />
      <circle cx="38" cy="54" r="4.2" fill="#0f172a" />
      <circle cx="58" cy="54" r="4.2" fill="#0f172a" />
      <path d="M43 64 Q48 69 53 64" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round" />
    </svg>
  `;
}

export function openBestiary(profile, options = {}) {
  const {
    container = typeof document !== 'undefined' ? document.getElementById('overlay-root') : null,
    onClose,
  } = options;

  if (!container || !profile) return null;

  let closed = false;

  function closeOverlay() {
    if (closed) return;
    closed = true;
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
    const entries = buildBestiaryEntries(MONSTER_LIST, profile.bestiary || {});
    const foundCount = entries.filter((e) => e.discovered).length;

    const cardsHtml = entries
      .map((entry) => {
        const m = entry.monster;
        if (!entry.discovered) {
          return `
            <article class="bestiary-card is-unknown">
              <div class="bestiary-art is-silhouette">${renderBestiaryIcon(m.id)}</div>
              <div class="bestiary-info">
                <div class="bestiary-name-row">
                  <span class="bestiary-name">${esc(t('bestiary.unknownName'))}</span>
                  ${m.isBoss ? `<span class="bestiary-boss-pill">${esc(t('bestiary.bossBadge'))}</span>` : ''}
                </div>
                <div class="bestiary-sub">${esc(t('bestiary.unknownHint'))}</div>
              </div>
            </article>
          `;
        }

        const weakMeta = m.weakTopic ? TOPIC_META[m.weakTopic] || TOPIC_META.custom : null;
        return `
          <article class="bestiary-card is-discovered">
            <div class="bestiary-art">${renderBestiaryIcon(m.id)}</div>
            <div class="bestiary-info">
              <div class="bestiary-name-row">
                <span class="bestiary-name">${esc(monsterName(m))}</span>
                ${m.isBoss ? `<span class="bestiary-boss-pill">${esc(t('bestiary.bossBadge'))}</span>` : ''}
              </div>
              <div class="bestiary-sub">${esc(m.nameEn)} · ${esc(t('bestiary.hpLabel', { hp: m.maxHp }))}</div>
              ${
                m.weakTopic
                  ? `<div class="bestiary-weak-row">
                      <span class="bestiary-weak-pill">${esc(t('bestiary.weaknessLabel'))}: ${esc(weakMeta?.icon || '')} ${esc(topicName(m.weakTopic))} (×1.5)</span>
                    </div>`
                  : ''
              }
              <div class="bestiary-stats-row">
                <span>${esc(t('bestiary.seenLabel', { count: entry.seen }))}</span>
                <span class="bestiary-wins">${esc(t('bestiary.winsLabel', { count: entry.wins }))}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    container.hidden = false;
    container.innerHTML = `
      <div class="kr-screen-overlay" role="dialog" aria-modal="true" aria-label="${esc(t('bestiary.title'))}">
        <div class="kr-screen-shell">
          <header class="kr-dq-panel kr-screen-header">
            <div class="kr-screen-title-wrap">
              <h2 class="kr-dq-title kr-screen-title">📘 ${esc(t('bestiary.title'))}</h2>
              <p class="kr-screen-sub">${esc(t('bestiary.subtitle'))}</p>
            </div>
            <div class="kr-screen-header-right">
              <span class="rune-dust-pill">${esc(t('bestiary.progress', { found: foundCount, total: entries.length }))}</span>
              <button type="button" class="btn-secondary" id="kr-bestiary-close">${esc(t('common.backToVillage'))}</button>
            </div>
          </header>

          <section class="kr-dq-panel kr-screen-section">
            <div class="bestiary-grid">${cardsHtml}</div>
          </section>
        </div>
      </div>
    `;

    container.querySelector('#kr-bestiary-close')?.addEventListener('click', () => {
      audio.sfx('click');
      closeOverlay();
    });
  }

  document.addEventListener('keydown', handleKeyDown);
  render();

  return {
    close: closeOverlay,
    refresh: render,
  };
}
