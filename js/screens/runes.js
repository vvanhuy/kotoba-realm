// Rune Loadout Screen (言靈符文 / Rune Ngôn Linh):
// DQ-styled overlay with 4 equip slots (click or drag-and-drop), level 1-5 colored borders,
// localized meanings, topic badges, TTS playback, and cosmetic Rune Dust display upgrade.

import {
  MAX_EQUIPPED_RUNES,
  RUNE_BONUS_PER_LEVEL,
  TOPIC_META,
  equipRune,
  getUnlockedRunes,
  unequipRune,
} from '../battle/runes.js';
import { audio } from '../core/audio.js';
import { loadCards } from '../core/data.js';
import { cardMeaning, t, topicName } from '../core/i18n.js';
import { saveProfile } from '../core/profile.js';
import { getCardStats } from '../core/storage.js';
import { speak, stopSpeaking } from '../core/tts.js';
import { esc, toast } from '../core/ui.js';

export function openRunes(profile, options = {}) {
  const {
    container = typeof document !== 'undefined' ? document.getElementById('overlay-root') : null,
    onClose,
    onProfileChange,
  } = options;

  if (!container || !profile) return null;

  let workingProfile = {
    ...profile,
    equippedRunes: Array.isArray(profile.equippedRunes) ? [...profile.equippedRunes] : [],
    runeVisualBoosts: { ...(profile.runeVisualBoosts || {}) },
    runeDust: Math.max(0, Math.floor(Number(profile.runeDust) || 0)),
  };
  let topicFilter = 'all';
  let closed = false;

  function persistProfile() {
    saveProfile(workingProfile);
    if (typeof onProfileChange === 'function') {
      onProfileChange(workingProfile);
    }
  }

  function closeOverlay() {
    if (closed) return;
    closed = true;
    stopSpeaking();
    document.removeEventListener('keydown', handleKeyDown);
    container.innerHTML = '';
    container.hidden = true;
    if (typeof onClose === 'function') {
      onClose(workingProfile);
    }
  }

  function handleKeyDown(ev) {
    if (closed) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeOverlay();
    }
  }

  function toggleEquip(cardId, cardStats, cardById) {
    const isEq = workingProfile.equippedRunes.includes(cardId);
    const card = cardById.get(cardId);
    if (isEq) {
      workingProfile = {
        ...workingProfile,
        equippedRunes: unequipRune(workingProfile.equippedRunes, cardId),
      };
      persistProfile();
      audio.sfx('click');
      toast(t('runes.unequippedToast', { word: card?.word || cardId }));
      render();
      return;
    }

    if (workingProfile.equippedRunes.length >= MAX_EQUIPPED_RUNES) {
      toast(t('runes.fullToast'));
      return;
    }

    const next = equipRune(workingProfile.equippedRunes, cardId, cardStats);
    if (next.length !== workingProfile.equippedRunes.length) {
      workingProfile = { ...workingProfile, equippedRunes: next };
      persistProfile();
      audio.sfx('click');
      toast(t('runes.equippedToast', { word: card?.word || cardId }));
      render();
    }
  }

  function boostRuneVisual(cardId, cardStats, cardById) {
    if (workingProfile.runeDust <= 0) return;
    const st = cardStats[cardId];
    if (!st || (Number(st.seen) || 0) <= 0) return;
    const baseLv = Math.min(5, Math.max(1, Math.floor(Number(st.box) || 1)));
    const curBoost = Math.max(0, Math.floor(Number(workingProfile.runeVisualBoosts[cardId]) || 0));
    if (baseLv + curBoost >= 5) return;

    workingProfile = {
      ...workingProfile,
      runeDust: workingProfile.runeDust - 1,
      runeVisualBoosts: {
        ...workingProfile.runeVisualBoosts,
        [cardId]: curBoost + 1,
      },
    };
    persistProfile();
    audio.sfx('levelup');
    const card = cardById.get(cardId);
    toast(t('runes.boostToast', { word: card?.word || cardId }));
    render();
  }

  function render() {
    const allCards = loadCards(workingProfile.id);
    const cardStats = getCardStats(workingProfile.id);
    const unlocked = getUnlockedRunes(allCards, cardStats, workingProfile.runeVisualBoosts);
    const unlockedById = new Map(unlocked.map((r) => [r.cardId, r]));
    const cardById = new Map(allCards.map((c) => [c.id, c]));

    // Prune any equipped IDs that are no longer valid
    workingProfile.equippedRunes = workingProfile.equippedRunes.filter((id) => unlockedById.has(id));

    const topics = Array.from(new Set(unlocked.map((r) => r.card.topic).filter(Boolean)));
    const visibleRunes =
      topicFilter === 'all' ? unlocked : unlocked.filter((r) => r.card.topic === topicFilter);

    const slotsHtml = Array.from({ length: MAX_EQUIPPED_RUNES }, (_, slotIdx) => {
      const cardId = workingProfile.equippedRunes[slotIdx] || null;
      const rune = cardId ? unlockedById.get(cardId) : null;
      if (!rune) {
        return `
          <div class="rune-slot is-empty" data-rune-slot="${slotIdx}">
            <span class="rune-slot-num">${slotIdx + 1}</span>
            <span class="rune-slot-empty-text">${esc(t('runes.slotEmpty'))}</span>
          </div>
        `;
      }
      const meta = TOPIC_META[rune.card.topic] || TOPIC_META.custom;
      const bonusPct = Math.round(rune.level * RUNE_BONUS_PER_LEVEL * 100);
      return `
        <div class="rune-slot is-filled is-lv-${rune.displayLevel}" data-rune-slot="${slotIdx}" data-equipped-id="${esc(rune.cardId)}">
          <div class="rune-slot-top">
            <span class="rune-lv-pill is-lv-${rune.displayLevel}">${esc(t('runes.levelLabel', { level: rune.displayLevel }))}${rune.visualBoost > 0 ? ' ✨' : ''}</span>
            <span class="rune-topic-chip">${esc(meta.icon)} ${esc(topicName(rune.card.topic))}</span>
          </div>
          <div class="rune-slot-word">${esc(rune.card.word)}</div>
          <div class="rune-slot-meaning">${esc(cardMeaning(rune.card))}</div>
          <div class="rune-slot-foot">
            <span class="rune-bonus-text">${esc(t('runes.slotBonus', { pct: bonusPct }))}</span>
            <button type="button" class="btn-ghost rune-mini-btn" data-unequip-id="${esc(rune.cardId)}">${esc(t('runes.unequipBtn'))}</button>
          </div>
        </div>
      `;
    }).join('');

    const topicTabsHtml = `
      <button type="button" class="grimoire-pill-btn ${topicFilter === 'all' ? 'is-active' : ''}" data-rune-topic="all">${esc(t('runes.filterAll'))}</button>
      ${topics
        .map((tp) => {
          const meta = TOPIC_META[tp] || TOPIC_META.custom;
          return `<button type="button" class="grimoire-pill-btn ${topicFilter === tp ? 'is-active' : ''}" data-rune-topic="${esc(tp)}">${esc(meta.icon)} ${esc(topicName(tp))}</button>`;
        })
        .join('')}
    `;

    const gridHtml =
      visibleRunes.length === 0
        ? `<div class="rune-empty-box">${esc(t('runes.emptyHint'))}</div>`
        : `<div class="rune-grid">
            ${visibleRunes
              .map((r) => {
                const isEq = workingProfile.equippedRunes.includes(r.cardId);
                const meta = TOPIC_META[r.card.topic] || TOPIC_META.custom;
                const canDust = workingProfile.runeDust > 0 && r.displayLevel < 5;
                return `
                  <article class="rune-card is-lv-${r.displayLevel} ${isEq ? 'is-equipped' : ''}" draggable="true" data-rune-card="${esc(r.cardId)}">
                    <div class="rune-card-top">
                      <span class="rune-lv-pill is-lv-${r.displayLevel}">${esc(t('runes.levelLabel', { level: r.displayLevel }))}${r.visualBoost > 0 ? ' ✨' : ''}</span>
                      <span class="rune-topic-chip">${esc(meta.icon)} ${esc(topicName(r.card.topic))}</span>
                    </div>
                    <div class="rune-card-word">${esc(r.card.word)}</div>
                    <div class="rune-card-meaning">${esc(cardMeaning(r.card))}</div>
                    <div class="rune-card-actions">
                      <button type="button" class="btn-ghost rune-mini-btn" data-rune-speak="${esc(r.card.word)}" aria-label="${esc(t('runes.speakBtn'))}">🔊</button>
                      <button type="button" class="${isEq ? 'btn-secondary' : 'btn-primary'} rune-equip-btn" data-toggle-rune="${esc(r.cardId)}">
                        ${esc(isEq ? t('runes.unequipBtn') : t('runes.equipBtn'))}
                      </button>
                    </div>
                    ${
                      canDust
                        ? `<button type="button" class="btn-ghost rune-dust-btn" data-dust-rune="${esc(r.cardId)}">${esc(t('runes.boostBtn'))}</button>`
                        : ''
                    }
                  </article>
                `;
              })
              .join('')}
          </div>`;

    container.hidden = false;
    container.innerHTML = `
      <div class="kr-screen-overlay" role="dialog" aria-modal="true" aria-label="${esc(t('runes.title'))}">
        <div class="kr-screen-shell">
          <header class="kr-dq-panel kr-screen-header">
            <div class="kr-screen-title-wrap">
              <h2 class="kr-dq-title kr-screen-title">🔮 ${esc(t('runes.title'))}</h2>
              <p class="kr-screen-sub">${esc(t('runes.subtitle'))}</p>
            </div>
            <div class="kr-screen-header-right">
              <span class="rune-dust-pill">✨ ${esc(t('runes.dustLabel', { count: workingProfile.runeDust }))}</span>
              <button type="button" class="btn-secondary" id="kr-runes-close">${esc(t('common.backToVillage'))}</button>
            </div>
          </header>

          <section class="kr-dq-panel kr-screen-section">
            <h3 class="kr-dq-title kr-section-heading">${esc(t('runes.loadoutHeading', { count: workingProfile.equippedRunes.length }))}</h3>
            <div class="rune-slots-grid" id="kr-rune-slots">${slotsHtml}</div>
          </section>

          <section class="kr-dq-panel kr-screen-section">
            <div class="rune-grid-header">
              <h3 class="kr-dq-title kr-section-heading">${esc(t('runes.gridHeading', { count: visibleRunes.length }))}</h3>
              <div class="grimoire-topic-row">${topicTabsHtml}</div>
            </div>
            ${gridHtml}
          </section>
        </div>
      </div>
    `;

    container.querySelector('#kr-runes-close')?.addEventListener('click', () => {
      audio.sfx('click');
      closeOverlay();
    });

    container.querySelectorAll('[data-rune-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.sfx('click');
        topicFilter = btn.dataset.runeTopic;
        render();
      });
    });

    container.querySelectorAll('[data-rune-speak]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        speak(btn.dataset.runeSpeak);
      });
    });

    container.querySelectorAll('[data-toggle-rune]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggleEquip(btn.dataset.toggleRune, cardStats, cardById);
      });
    });

    container.querySelectorAll('[data-unequip-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggleEquip(btn.dataset.unequipId, cardStats, cardById);
      });
    });

    container.querySelectorAll('[data-dust-rune]').forEach((btn) => {
      btn.addEventListener('click', () => {
        boostRuneVisual(btn.dataset.dustRune, cardStats, cardById);
      });
    });

    // HTML5 drag-and-drop from rune cards onto loadout slots
    container.querySelectorAll('[data-rune-card]').forEach((cardEl) => {
      cardEl.addEventListener('dragstart', (ev) => {
        ev.dataTransfer?.setData('text/plain', cardEl.dataset.runeCard || '');
        cardEl.classList.add('is-dragging');
      });
      cardEl.addEventListener('dragend', () => {
        cardEl.classList.remove('is-dragging');
      });
    });

    container.querySelectorAll('[data-rune-slot]').forEach((slotEl) => {
      slotEl.addEventListener('dragover', (ev) => {
        ev.preventDefault();
        slotEl.classList.add('is-drop-hover');
      });
      slotEl.addEventListener('dragleave', () => {
        slotEl.classList.remove('is-drop-hover');
      });
      slotEl.addEventListener('drop', (ev) => {
        ev.preventDefault();
        slotEl.classList.remove('is-drop-hover');
        const draggedId = ev.dataTransfer?.getData('text/plain');
        if (!draggedId) return;
        const existingId = slotEl.dataset.equippedId || null;
        if (existingId && existingId !== draggedId) {
          workingProfile = {
            ...workingProfile,
            equippedRunes: unequipRune(workingProfile.equippedRunes, existingId),
          };
        }
        if (!workingProfile.equippedRunes.includes(draggedId)) {
          toggleEquip(draggedId, cardStats, cardById);
        } else {
          persistProfile();
          render();
        }
      });
    });
  }

  document.addEventListener('keydown', handleKeyDown);
  render();

  return {
    close: closeOverlay,
    refresh: render,
  };
}
