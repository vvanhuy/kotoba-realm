// Grimoire (魔導書) flashcard overlay: 3D CSS card flip + Spacebar, TTS pronunciation,
// topic/status filters, search, and custom user card creation.

import { audio } from '../core/audio.js';
import { ALLOWED_POS } from '../core/config.js';
import { addUserCard, loadCards, loadUserCards } from '../core/data.js';
import { cardExampleTranslation, cardMeaning, t, topicName } from '../core/i18n.js';
import { getCardStat } from '../core/storage.js';
import { speak, stopSpeaking } from '../core/tts.js';
import { esc, toast } from '../core/ui.js';

function topicLabel(topicKey) {
  return topicName(topicKey);
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function openGrimoire(profile, options = {}) {
  const {
    container = typeof document !== 'undefined' ? document.getElementById('overlay-root') : null,
    onClose,
    onCardAdded,
  } = options;

  if (!container || !profile) return null;

  let statusFilter = 'all'; // 'all' | 'collected' | 'broken' | 'custom'
  let topicFilter = 'all';
  let searchQuery = '';
  let currentIndex = 0;
  let isFlipped = false;
  let showAddForm = false;
  let formError = '';
  let formDraft = { word: '', zh: '', pos: 'n.', example: '' };
  let isComposing = false;
  let closed = false;

  function getFilteredData() {
    const allCards = loadCards(profile.id);
    const customIds = new Set(loadUserCards(profile.id).map((c) => c.id));
    const statsById = new Map();
    const presentTopics = [];

    for (const card of allCards) {
      const stat = getCardStat(profile.id, card.id);
      statsById.set(card.id, stat);
      if (card.topic && !presentTopics.includes(card.topic)) {
        presentTopics.push(card.topic);
      }
    }

    const q = searchQuery.trim().toLowerCase();

    const filtered = allCards.filter((card) => {
      const stat = statsById.get(card.id) || { box: 1, seen: 0, correct: 0, wrong: 0 };
      const isCustom = Boolean(card.isCustom) || customIds.has(card.id);

      if (statusFilter === 'collected' && stat.seen <= 0) return false;
      if (statusFilter === 'broken' && !(stat.seen > 0 && stat.box <= 2)) return false;
      if (statusFilter === 'custom' && !isCustom) return false;

      if (topicFilter !== 'all' && card.topic !== topicFilter) return false;

      if (q) {
        const hay = `${card.word || ''} ${card.zh || ''} ${card.vi || ''} ${card.example || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return { filtered, statsById, customIds, presentTopics };
  }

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

  function flipCard() {
    const cardEl = container.querySelector('#kr-grimoire-flip-card');
    if (!cardEl) return;
    isFlipped = !isFlipped;
    audio.sfx('click');
    cardEl.classList.toggle('is-flipped', isFlipped);
    cardEl.setAttribute('aria-pressed', isFlipped ? 'true' : 'false');
  }

  function handleKeyDown(ev) {
    if (closed) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      if (showAddForm) {
        showAddForm = false;
        formError = '';
        renderForm();
      } else {
        closeOverlay();
      }
      return;
    }

    if (isTypingTarget(document.activeElement)) return;

    if (ev.code === 'Space' || ev.key === ' ') {
      if (
        document.activeElement?.tagName === 'BUTTON' ||
        document.activeElement?.id === 'kr-grimoire-flip-card'
      ) {
        return;
      }
      ev.preventDefault();
      flipCard();
    } else if (ev.key === 'ArrowLeft') {
      const data = getFilteredData();
      if (data.filtered.length > 1) {
        ev.preventDefault();
        currentIndex = (currentIndex - 1 + data.filtered.length) % data.filtered.length;
        isFlipped = false;
        audio.sfx('click');
        renderResults(data);
      }
    } else if (ev.key === 'ArrowRight') {
      const data = getFilteredData();
      if (data.filtered.length > 1) {
        ev.preventDefault();
        currentIndex = (currentIndex + 1) % data.filtered.length;
        isFlipped = false;
        audio.sfx('click');
        renderResults(data);
      }
    }
  }

  function renderForm() {
    const formSlot = container.querySelector('#kr-grimoire-form-slot');
    const toggleBtn = container.querySelector('#kr-grimoire-toggle-add');
    if (toggleBtn) {
      toggleBtn.textContent = showAddForm ? t('grimoire.cancelAddBtn') : `＋ ${t('grimoire.addBtn')}`;
    }
    if (!formSlot) return;

    if (!showAddForm) {
      formSlot.innerHTML = '';
      return;
    }

    formSlot.innerHTML = `
      <section class="card grimoire-form-card" aria-labelledby="kr-add-card-heading">
        <h3 class="section-title" id="kr-add-card-heading">✨ ${esc(t('grimoire.formTitle'))}</h3>
        <form id="kr-add-card-form" novalidate>
          <div class="grimoire-form-grid">
            <div class="grimoire-form-field">
              <label class="form-label" for="kr-card-word">${esc(t('grimoire.wordLabel'))}</label>
              <input id="kr-card-word" class="text-input" type="text" autocomplete="off" placeholder="${esc(t('grimoire.wordPlaceholder'))}" value="${esc(formDraft.word)}" />
            </div>
            <div class="grimoire-form-field">
              <label class="form-label" for="kr-card-zh">${esc(t('grimoire.zhLabel'))}</label>
              <input id="kr-card-zh" class="text-input" type="text" autocomplete="off" placeholder="${esc(t('grimoire.zhPlaceholder'))}" value="${esc(formDraft.zh)}" />
            </div>
            <div class="grimoire-form-field">
              <label class="form-label" for="kr-card-pos">${esc(t('grimoire.posLabel'))}</label>
              <select id="kr-card-pos" class="text-input">
                ${ALLOWED_POS.map(
                  (p) => `<option value="${esc(p)}" ${formDraft.pos === p ? 'selected' : ''}>${esc(p)}</option>`,
                ).join('')}
              </select>
            </div>
            <div class="grimoire-form-field">
              <label class="form-label" for="kr-card-example">${esc(t('grimoire.exampleLabel'))}</label>
              <input id="kr-card-example" class="text-input" type="text" autocomplete="off" placeholder="${esc(t('grimoire.examplePlaceholder'))}" value="${esc(formDraft.example)}" />
            </div>
          </div>
          ${formError ? `<p class="grimoire-form-error" id="kr-add-card-error">${esc(formError)}</p>` : ''}
          <div class="grimoire-form-actions">
            <button type="button" class="btn-ghost" id="kr-add-card-cancel">${esc(t('grimoire.cancelAddBtn'))}</button>
            <button type="submit" class="btn-primary">${esc(t('grimoire.submitCard'))}</button>
          </div>
        </form>
      </section>
    `;

    const wordInput = formSlot.querySelector('#kr-card-word');
    const zhInput = formSlot.querySelector('#kr-card-zh');
    const posSelect = formSlot.querySelector('#kr-card-pos');
    const exampleInput = formSlot.querySelector('#kr-card-example');

    wordInput?.addEventListener('input', () => {
      formDraft.word = wordInput.value;
    });
    zhInput?.addEventListener('input', () => {
      formDraft.zh = zhInput.value;
    });
    posSelect?.addEventListener('change', () => {
      formDraft.pos = posSelect.value;
    });
    exampleInput?.addEventListener('input', () => {
      formDraft.example = exampleInput.value;
    });

    formSlot.querySelector('#kr-add-card-cancel')?.addEventListener('click', () => {
      audio.sfx('click');
      showAddForm = false;
      formError = '';
      renderForm();
    });

    formSlot.querySelector('#kr-add-card-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      try {
        const added = addUserCard(profile.id, {
          word: formDraft.word,
          zh: formDraft.zh,
          pos: formDraft.pos,
          example: formDraft.example,
        });
        audio.sfx('levelup');
        toast(t('grimoire.cardAddedToast'));
        formDraft = { word: '', zh: '', pos: 'n.', example: '' };
        formError = '';
        showAddForm = false;
        statusFilter = 'custom';
        topicFilter = 'all';
        searchQuery = '';
        const updatedList = getFilteredData().filtered;
        const idx = updatedList.findIndex((c) => c.id === added.id);
        currentIndex = idx >= 0 ? idx : Math.max(0, updatedList.length - 1);
        isFlipped = false;
        onCardAdded?.(added);
        render();
      } catch (err) {
        formError = err?.message || t('grimoire.addError');
        toast(formError);
        renderForm();
      }
    });
  }

  function renderFilters(presentTopics) {
    const statusRow = container.querySelector('#kr-grimoire-status-row');
    const topicRow = container.querySelector('#kr-grimoire-topic-row');

    const filterButtons = [
      { id: 'all', label: t('grimoire.filterAll') },
      { id: 'collected', label: t('grimoire.filterCollected') },
      { id: 'broken', label: t('grimoire.filterBroken') },
      { id: 'custom', label: t('grimoire.filterCustom') },
    ];

    if (statusRow) {
      statusRow.innerHTML = filterButtons
        .map(
          (f) => `
            <button
              type="button"
              class="grimoire-pill-btn ${statusFilter === f.id ? 'is-active' : ''}"
              data-status-filter="${esc(f.id)}"
              aria-pressed="${statusFilter === f.id ? 'true' : 'false'}"
            >
              ${esc(f.label)}
            </button>
          `,
        )
        .join('');

      statusRow.querySelectorAll('[data-status-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          audio.sfx('click');
          statusFilter = btn.dataset.statusFilter;
          currentIndex = 0;
          isFlipped = false;
          render();
        });
      });
    }

    if (topicRow) {
      topicRow.innerHTML = `
        <button
          type="button"
          class="grimoire-pill-btn is-topic ${topicFilter === 'all' ? 'is-active' : ''}"
          data-topic-filter="all"
          aria-pressed="${topicFilter === 'all' ? 'true' : 'false'}"
        >
          ${esc(t('grimoire.topicAll'))}
        </button>
        ${presentTopics
          .map(
            (t) => `
              <button
                type="button"
                class="grimoire-pill-btn is-topic ${topicFilter === t ? 'is-active' : ''}"
                data-topic-filter="${esc(t)}"
                aria-pressed="${topicFilter === t ? 'true' : 'false'}"
              >
                ${esc(topicLabel(t))}
              </button>
            `,
          )
          .join('')}
      `;

      topicRow.querySelectorAll('[data-topic-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          audio.sfx('click');
          topicFilter = btn.dataset.topicFilter;
          currentIndex = 0;
          isFlipped = false;
          render();
        });
      });
    }
  }

  function renderResults(precomputedData = null) {
    const { filtered, statsById, customIds } = precomputedData || getFilteredData();
    if (filtered.length === 0) {
      currentIndex = 0;
    } else if (currentIndex >= filtered.length) {
      currentIndex = filtered.length - 1;
    } else if (currentIndex < 0) {
      currentIndex = 0;
    }

    const countEl = container.querySelector('#kr-grimoire-count');
    if (countEl) {
      countEl.textContent = t('grimoire.count', { count: filtered.length });
    }

    const resultsRoot = container.querySelector('#kr-grimoire-results');
    if (!resultsRoot) return;

    const activeCard = filtered[currentIndex] || null;
    const activeStat = activeCard
      ? statsById.get(activeCard.id) || { box: 1, seen: 0, correct: 0, wrong: 0 }
      : null;
    const activeIsCustom = activeCard
      ? Boolean(activeCard.isCustom) || customIds.has(activeCard.id)
      : false;

    const emptyMessage = searchQuery.trim()
      ? t('grimoire.noMatch')
      : statusFilter === 'broken'
        ? t('grimoire.noBrokenHint')
        : statusFilter === 'collected'
          ? t('grimoire.noCollectedHint')
          : statusFilter === 'custom'
            ? t('grimoire.noCustomHint')
            : t('grimoire.noMatch');

    const activeMeaning = activeCard ? cardMeaning(activeCard) : '';
    const activeExampleTrans = activeCard ? cardExampleTranslation(activeCard) : '';

    const stageHtml = activeCard
      ? `
        <div class="grimoire-stage">
          <div class="grimoire-flip-scene">
            <div
              class="grimoire-flip-card ${isFlipped ? 'is-flipped' : ''}"
              id="kr-grimoire-flip-card"
              role="button"
              tabindex="0"
              aria-pressed="${isFlipped ? 'true' : 'false'}"
              aria-label="${esc(t('grimoire.flipHint'))}"
            >
              <div class="grimoire-face grimoire-face-front">
                <div class="grimoire-face-top">
                  <div class="grimoire-badges">
                    <span class="grimoire-chip">${esc(topicLabel(activeCard.topic))}</span>
                    <span class="grimoire-chip">${esc(activeCard.pos || 'n.')}</span>
                    ${activeIsCustom ? `<span class="grimoire-chip is-gold">${esc(t('grimoire.customBadge'))}</span>` : ''}
                  </div>
                  <span class="grimoire-chip ${activeStat.seen > 0 && activeStat.box <= 2 ? 'is-weak' : 'is-gold'}">
                    ${activeStat.seen > 0 ? esc(t('grimoire.boxBadge', { box: activeStat.box })) : esc(t('grimoire.unseenBadge'))}
                  </span>
                </div>

                <div class="grimoire-face-center">
                  <div class="grimoire-word">${esc(activeCard.word)}</div>
                  ${activeCard.ipa ? `<div class="grimoire-ipa">${esc(activeCard.ipa)}</div>` : ''}
                  <button type="button" class="btn-secondary" id="kr-grimoire-speak-word">
                    🔊 ${esc(t('grimoire.speakWordBtn'))}
                  </button>
                </div>

                <div class="grimoire-face-bottom">
                  <span>${esc(t('grimoire.flipHint'))}</span>
                  <span>${currentIndex + 1} / ${filtered.length}</span>
                </div>
              </div>

              <div class="grimoire-face grimoire-face-back">
                <div class="grimoire-face-top">
                  <div class="grimoire-badges">
                    <span class="grimoire-chip is-gold">${esc(activeCard.word)}</span>
                    <span class="grimoire-chip">${esc(activeCard.pos || 'n.')}</span>
                  </div>
                  <span class="grimoire-chip">
                    ${esc(t('grimoire.cardStats', { seen: activeStat.seen, correct: activeStat.correct, wrong: activeStat.wrong }))}
                  </span>
                </div>

                <div class="grimoire-face-center">
                  <div class="grimoire-zh">${esc(activeMeaning)}</div>
                  ${
                    activeCard.example
                      ? `<div class="grimoire-example-box">
                          <div>${esc(activeCard.example)}</div>
                          ${activeExampleTrans ? `<div class="grimoire-example-zh">${esc(activeExampleTrans)}</div>` : ''}
                        </div>
                        <button type="button" class="btn-secondary" id="kr-grimoire-speak-example">
                          🔊 ${esc(t('grimoire.speakExampleBtn'))}
                        </button>`
                      : ''
                  }
                </div>

                <div class="grimoire-face-bottom">
                  <span>${esc(t('grimoire.flipHint'))}</span>
                  <span>${currentIndex + 1} / ${filtered.length}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="grimoire-nav">
            <button type="button" class="btn-secondary" id="kr-grimoire-prev" ${filtered.length <= 1 ? 'disabled' : ''}>
              ← ${esc(t('grimoire.prevBtn'))}
            </button>
            <div class="grimoire-nav-mid">
              <button type="button" class="btn-primary" id="kr-grimoire-flip-btn">${esc(t('grimoire.flipBtn'))}</button>
            </div>
            <button type="button" class="btn-secondary" id="kr-grimoire-next" ${filtered.length <= 1 ? 'disabled' : ''}>
              ${esc(t('grimoire.nextBtn'))} →
            </button>
          </div>
        </div>
      `
      : `<div class="grimoire-empty" id="kr-grimoire-empty">${esc(emptyMessage)}</div>`;

    const listHtml =
      filtered.length > 0
        ? `
          <section class="card">
            <h3 class="section-title">${esc(t('grimoire.listHeading', { count: filtered.length }))}</h3>
            <div class="grimoire-list-grid">
              ${filtered
                .map((card, idx) => {
                  const st = statsById.get(card.id) || { box: 1, seen: 0 };
                  return `
                    <button
                      type="button"
                      class="grimoire-mini-item ${idx === currentIndex ? 'is-selected' : ''}"
                      data-card-index="${idx}"
                    >
                      <span class="grimoire-mini-main">
                        <span class="grimoire-mini-word">${esc(card.word)}</span>
                        <span class="grimoire-mini-zh">${esc(cardMeaning(card))}</span>
                      </span>
                      <span class="grimoire-chip ${st.seen > 0 && st.box <= 2 ? 'is-weak' : ''}">
                        ${st.seen > 0 ? esc(t('grimoire.miniBox', { box: st.box })) : esc(t('grimoire.miniNew'))}
                      </span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </section>
        `
        : '';

    resultsRoot.innerHTML = `${stageHtml}${listHtml}`;

    // Bind flip card & TTS
    const flipEl = resultsRoot.querySelector('#kr-grimoire-flip-card');
    flipEl?.addEventListener('click', flipCard);
    flipEl?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        ev.stopPropagation();
        flipCard();
      }
    });

    resultsRoot.querySelector('#kr-grimoire-speak-word')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (activeCard) speak(activeCard.word);
    });
    resultsRoot.querySelector('#kr-grimoire-speak-example')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (activeCard?.example) speak(activeCard.example);
    });

    // Bind navigation
    resultsRoot.querySelector('#kr-grimoire-flip-btn')?.addEventListener('click', flipCard);
    resultsRoot.querySelector('#kr-grimoire-prev')?.addEventListener('click', () => {
      if (filtered.length <= 1) return;
      audio.sfx('click');
      currentIndex = (currentIndex - 1 + filtered.length) % filtered.length;
      isFlipped = false;
      renderResults();
    });
    resultsRoot.querySelector('#kr-grimoire-next')?.addEventListener('click', () => {
      if (filtered.length <= 1) return;
      audio.sfx('click');
      currentIndex = (currentIndex + 1) % filtered.length;
      isFlipped = false;
      renderResults();
    });

    // Bind mini list selection
    resultsRoot.querySelectorAll('[data-card-index]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cardIndex);
        if (!Number.isInteger(idx)) return;
        audio.sfx('click');
        currentIndex = idx;
        isFlipped = false;
        renderResults();
      });
    });
  }

  function mountShell() {
    container.hidden = false;
    container.innerHTML = `
      <div class="grimoire-overlay" role="dialog" aria-modal="true" aria-label="${esc(t('grimoire.title'))}">
        <div class="grimoire-shell">
          <header class="grimoire-header card">
            <div class="grimoire-title-group">
              <h2 class="grimoire-title">
                <span>📖 ${esc(t('grimoire.title'))}</span>
                <span class="grimoire-count" id="kr-grimoire-count"></span>
              </h2>
              <p class="grimoire-sub">${esc(t('grimoire.subtitle'))}</p>
            </div>
            <div class="grimoire-header-actions">
              <button type="button" class="btn-primary" id="kr-grimoire-toggle-add">
                ＋ ${esc(t('grimoire.addBtn'))}
              </button>
              <button type="button" class="btn-secondary" id="kr-grimoire-close">
                ${esc(t('common.backToVillage'))}
              </button>
            </div>
          </header>

          <div id="kr-grimoire-form-slot"></div>

          <section class="card grimoire-controls">
            <label class="sr-only" for="kr-grimoire-search">${esc(t('grimoire.searchLabel'))}</label>
            <input
              id="kr-grimoire-search"
              class="text-input"
              type="search"
              autocomplete="off"
              placeholder="${esc(t('grimoire.searchPlaceholder'))}"
              value="${esc(searchQuery)}"
            />

            <div class="grimoire-filter-row" id="kr-grimoire-status-row" role="group" aria-label="${esc(t('grimoire.statusFilterAria'))}"></div>
            <div class="grimoire-topic-row" id="kr-grimoire-topic-row" role="group" aria-label="${esc(t('grimoire.topicFilterAria'))}"></div>
          </section>

          <div id="kr-grimoire-results"></div>
        </div>
      </div>
    `;

    container.querySelector('#kr-grimoire-close')?.addEventListener('click', () => {
      audio.sfx('click');
      closeOverlay();
    });
    container.querySelector('#kr-grimoire-toggle-add')?.addEventListener('click', () => {
      audio.sfx('click');
      showAddForm = !showAddForm;
      formError = '';
      renderForm();
    });

    const searchInput = container.querySelector('#kr-grimoire-search');
    const applySearch = () => {
      if (!searchInput) return;
      searchQuery = searchInput.value;
      currentIndex = 0;
      isFlipped = false;
      renderResults();
    };
    searchInput?.addEventListener('compositionstart', () => {
      isComposing = true;
    });
    searchInput?.addEventListener('compositionend', () => {
      isComposing = false;
      applySearch();
    });
    searchInput?.addEventListener('input', (ev) => {
      if (isComposing || ev.isComposing) return;
      applySearch();
    });
  }

  function render() {
    renderForm();
    const data = getFilteredData();
    renderFilters(data.presentTopics);
    const searchInput = container.querySelector('#kr-grimoire-search');
    if (searchInput && !isComposing && searchInput.value !== searchQuery) {
      searchInput.value = searchQuery;
    }
    renderResults(data);
  }

  document.addEventListener('keydown', handleKeyDown);
  mountShell();
  render();

  return {
    close: closeOverlay,
    refresh: () => render(),
  };
}
