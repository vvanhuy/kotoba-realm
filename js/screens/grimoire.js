// Grimoire (魔導書) flashcard overlay: 3D CSS card flip + Spacebar, TTS pronunciation,
// topic/status filters, search, and custom user card creation.

import { audio } from '../core/audio.js';
import { ALLOWED_POS, TOPICS } from '../core/config.js';
import { addUserCard, loadCards, loadUserCards } from '../core/data.js';
import { getCardStat } from '../core/storage.js';
import { speak, stopSpeaking } from '../core/tts.js';
import { esc, toast } from '../core/ui.js';

const TEXT = {
  title: '魔導書',
  subtitle: '翻閱已收錄的言靈咒語，點擊卡片或按空白鍵翻面複習。',
  backBtn: '返回村莊',
  addBtn: '自創咒語',
  cancelAddBtn: '收起表單',
  countPrefix: '顯示',
  countSuffix: '張咒語',
  searchPlaceholder: '搜尋英文單字或中文意思…',
  searchLabel: '搜尋咒語',
  filterAll: '全部',
  filterCollected: '已收集',
  filterBroken: '破損頁',
  filterCustom: '自創',
  topicAll: '全部主題',
  topicCustom: '自創',
  noMatch: '找不到符合的咒語',
  noBrokenHint: '目前沒有破損頁！戰鬥中答錯或盒 1–2 的咒語會顯示於此。',
  noCollectedHint: '目前尚未收集任何咒語，快去與魔物戰鬥解鎖吧！',
  noCustomHint: '還沒有自創咒語，點擊上方「自創咒語」即可新增自己的單字卡。',
  flipHint: '點擊卡片或按 Space 翻面',
  flipBtn: '翻面',
  prevBtn: '上一張',
  nextBtn: '下一張',
  speakWordBtn: '發音',
  speakExampleBtn: '朗讀例句',
  unseenBadge: '尚未習得',
  boxPrefix: '熟練盒',
  customBadge: '自創',
  statSeen: '遇見',
  statCorrect: '答對',
  statWrong: '答錯',
  statTimes: '次',
  formTitle: '新增自創咒語',
  wordLabel: '英文單字（必填）',
  wordPlaceholder: '例如：apple',
  zhLabel: '中文意思（必填）',
  zhPlaceholder: '例如：蘋果',
  posLabel: '詞性',
  exampleLabel: '英文例句（選填）',
  examplePlaceholder: '例如：I ate a fresh apple.',
  submitCard: '加入魔導書',
  cardAddedToast: '已新增自創咒語！',
  listHeading: '咒語目錄',
};

const STYLE_ID = 'kr-grimoire-style';

function ensureGrimoireStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .grimoire-overlay {
      min-height: 100%;
      width: 100%;
      background: radial-gradient(circle at 50% 0%, rgba(28, 44, 82, 0.96), rgba(7, 11, 21, 0.98) 72%);
      padding: 16px 12px 32px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .grimoire-shell {
      width: 100%;
      max-width: 860px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
    }
    .grimoire-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .grimoire-title-group {
      min-width: 0;
      flex: 1 1 200px;
    }
    .grimoire-title {
      margin: 0;
      font-size: 1.35rem;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .grimoire-count {
      font-size: 0.82rem;
      padding: 2px 10px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.16);
      border: 1px solid rgba(56, 189, 248, 0.45);
      color: var(--accent);
      font-weight: 700;
    }
    .grimoire-sub {
      margin: 4px 0 0;
      font-size: 0.86rem;
      color: var(--text-muted);
    }
    .grimoire-header-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .grimoire-controls {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .grimoire-filter-row,
    .grimoire-topic-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .grimoire-pill-btn {
      min-height: 44px;
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(14, 22, 41, 0.85);
      border: 1px solid var(--border);
      color: var(--text-muted);
      font-size: 0.88rem;
      font-weight: 600;
    }
    .grimoire-pill-btn.is-active {
      background: rgba(245, 185, 66, 0.18);
      border-color: var(--gold);
      color: var(--gold);
    }
    .grimoire-pill-btn.is-topic.is-active {
      background: rgba(56, 189, 248, 0.18);
      border-color: var(--accent);
      color: var(--accent);
    }
    .grimoire-form-card {
      border-color: var(--gold);
    }
    .grimoire-form-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
      margin-top: 10px;
    }
    @media (min-width: 600px) {
      .grimoire-form-grid {
        grid-template-columns: 1fr 1fr;
      }
    }
    .grimoire-form-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }
    .grimoire-form-field.is-full {
      grid-column: 1 / -1;
    }
    .grimoire-form-error {
      margin: 8px 0 0;
      color: var(--danger);
      font-size: 0.9rem;
      font-weight: 600;
    }
    .grimoire-form-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 12px;
    }
    .grimoire-form-actions > button {
      flex: 1 1 130px;
    }

    /* 3D Flip Card Stage */
    .grimoire-stage {
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: center;
    }
    .grimoire-flip-scene {
      width: 100%;
      max-width: 560px;
      perspective: 1100px;
    }
    .grimoire-flip-card {
      display: grid;
      width: 100%;
      min-height: 250px;
      position: relative;
      transform-style: preserve-3d;
      transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
      cursor: pointer;
    }
    .grimoire-flip-card.is-flipped {
      transform: rotateY(180deg);
    }
    .grimoire-face {
      grid-area: 1 / 1;
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
      border-radius: var(--radius-lg);
      border: 1px solid var(--border-strong);
      background: linear-gradient(155deg, rgba(25, 38, 68, 0.96), rgba(13, 21, 39, 0.96));
      box-shadow: var(--shadow-card);
      padding: 18px 16px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 14px;
      min-width: 0;
      overflow-wrap: break-word;
    }
    .grimoire-face-back {
      transform: rotateY(180deg);
      border-color: var(--gold);
      background: linear-gradient(155deg, rgba(35, 30, 62, 0.96), rgba(15, 22, 40, 0.98));
    }
    .grimoire-face-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .grimoire-badges {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .grimoire-chip {
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 700;
      background: rgba(56, 189, 248, 0.14);
      border: 1px solid rgba(56, 189, 248, 0.45);
      color: var(--accent);
    }
    .grimoire-chip.is-gold {
      background: rgba(245, 185, 66, 0.16);
      border-color: var(--gold);
      color: var(--gold);
    }
    .grimoire-chip.is-weak {
      background: rgba(248, 113, 113, 0.16);
      border-color: var(--danger);
      color: #fecaca;
    }
    .grimoire-face-center {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 8px 4px;
    }
    .grimoire-word {
      font-size: clamp(1.55rem, 6vw, 2.35rem);
      font-weight: 800;
      letter-spacing: 0.02em;
      word-break: break-word;
      max-width: 100%;
    }
    .grimoire-ipa {
      font-size: 1rem;
      color: var(--text-muted);
    }
    .grimoire-zh {
      font-size: clamp(1.35rem, 5vw, 1.9rem);
      font-weight: 800;
      color: var(--gold);
      word-break: break-word;
      max-width: 100%;
    }
    .grimoire-example-box {
      width: 100%;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: rgba(11, 17, 32, 0.72);
      border: 1px solid var(--border);
      text-align: left;
      font-size: 0.92rem;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .grimoire-example-zh {
      color: var(--text-muted);
      font-size: 0.86rem;
    }
    .grimoire-face-bottom {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 0.82rem;
      color: var(--text-muted);
    }
    .grimoire-nav {
      width: 100%;
      max-width: 560px;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      gap: 8px;
      align-items: center;
    }
    .grimoire-nav-mid {
      display: flex;
      align-items: center;
      gap: 8px;
      justify-content: center;
    }
    .grimoire-index {
      font-size: 0.88rem;
      font-weight: 700;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .grimoire-empty {
      width: 100%;
      padding: 28px 16px;
      text-align: center;
      border-radius: var(--radius-md);
      border: 1px dashed var(--border-strong);
      background: rgba(14, 22, 41, 0.72);
      color: var(--text-muted);
      font-size: 0.98rem;
    }
    .grimoire-list-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
      margin-top: 10px;
    }
    @media (min-width: 560px) {
      .grimoire-list-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .grimoire-mini-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: rgba(14, 22, 41, 0.82);
      border: 1px solid var(--border);
      text-align: left;
      width: 100%;
      min-width: 0;
    }
    .grimoire-mini-item.is-selected {
      border-color: var(--gold);
      background: rgba(245, 185, 66, 0.12);
    }
    .grimoire-mini-main {
      min-width: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .grimoire-mini-word {
      font-weight: 700;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .grimoire-mini-zh {
      font-size: 0.84rem;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `;
  document.head.appendChild(style);
}

function topicLabel(topicKey) {
  if (topicKey === 'custom') return TEXT.topicCustom;
  return TOPICS[topicKey] || topicKey || '';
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
  ensureGrimoireStyles();

  let statusFilter = 'all'; // 'all' | 'collected' | 'broken' | 'custom'
  let topicFilter = 'all';
  let searchQuery = '';
  let currentIndex = 0;
  let isFlipped = false;
  let showAddForm = false;
  let formError = '';
  let formDraft = { word: '', zh: '', pos: 'n.', example: '' };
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
        const hay = `${card.word || ''} ${card.zh || ''} ${card.example || ''}`.toLowerCase();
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
        render();
      } else {
        closeOverlay();
      }
      return;
    }

    if (isTypingTarget(document.activeElement)) return;

    if (ev.code === 'Space' || ev.key === ' ') {
      if (document.activeElement?.tagName === 'BUTTON') return;
      ev.preventDefault();
      flipCard();
    } else if (ev.key === 'ArrowLeft') {
      const { filtered } = getFilteredData();
      if (filtered.length > 1) {
        ev.preventDefault();
        currentIndex = (currentIndex - 1 + filtered.length) % filtered.length;
        isFlipped = false;
        audio.sfx('click');
        render();
      }
    } else if (ev.key === 'ArrowRight') {
      const { filtered } = getFilteredData();
      if (filtered.length > 1) {
        ev.preventDefault();
        currentIndex = (currentIndex + 1) % filtered.length;
        isFlipped = false;
        audio.sfx('click');
        render();
      }
    }
  }

  function render({ preserveSearchFocus = false } = {}) {
    const prevSelectionStart = preserveSearchFocus
      ? container.querySelector('#kr-grimoire-search')?.selectionStart ?? null
      : null;

    const { filtered, statsById, customIds, presentTopics } = getFilteredData();
    if (filtered.length === 0) {
      currentIndex = 0;
    } else if (currentIndex >= filtered.length) {
      currentIndex = filtered.length - 1;
    } else if (currentIndex < 0) {
      currentIndex = 0;
    }

    const activeCard = filtered[currentIndex] || null;
    const activeStat = activeCard
      ? statsById.get(activeCard.id) || { box: 1, seen: 0, correct: 0, wrong: 0 }
      : null;
    const activeIsCustom = activeCard
      ? Boolean(activeCard.isCustom) || customIds.has(activeCard.id)
      : false;

    const filterButtons = [
      { id: 'all', label: TEXT.filterAll },
      { id: 'collected', label: TEXT.filterCollected },
      { id: 'broken', label: TEXT.filterBroken },
      { id: 'custom', label: TEXT.filterCustom },
    ];

    const emptyMessage = searchQuery.trim()
      ? TEXT.noMatch
      : statusFilter === 'broken'
        ? TEXT.noBrokenHint
        : statusFilter === 'collected'
          ? TEXT.noCollectedHint
          : statusFilter === 'custom'
            ? TEXT.noCustomHint
            : TEXT.noMatch;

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
              aria-label="${esc(TEXT.flipHint)}"
            >
              <div class="grimoire-face grimoire-face-front">
                <div class="grimoire-face-top">
                  <div class="grimoire-badges">
                    <span class="grimoire-chip">${esc(topicLabel(activeCard.topic))}</span>
                    <span class="grimoire-chip">${esc(activeCard.pos || 'n.')}</span>
                    ${activeIsCustom ? `<span class="grimoire-chip is-gold">${esc(TEXT.customBadge)}</span>` : ''}
                  </div>
                  <span class="grimoire-chip ${activeStat.seen > 0 && activeStat.box <= 2 ? 'is-weak' : 'is-gold'}">
                    ${activeStat.seen > 0 ? `${esc(TEXT.boxPrefix)} ${activeStat.box}` : esc(TEXT.unseenBadge)}
                  </span>
                </div>

                <div class="grimoire-face-center">
                  <div class="grimoire-word">${esc(activeCard.word)}</div>
                  ${activeCard.ipa ? `<div class="grimoire-ipa">${esc(activeCard.ipa)}</div>` : ''}
                  <button type="button" class="btn-secondary" id="kr-grimoire-speak-word">
                    🔊 ${esc(TEXT.speakWordBtn)}
                  </button>
                </div>

                <div class="grimoire-face-bottom">
                  <span>${esc(TEXT.flipHint)}</span>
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
                    ${esc(TEXT.statSeen)} ${activeStat.seen}${esc(TEXT.statTimes)} · ${esc(TEXT.statCorrect)} ${activeStat.correct} · ${esc(TEXT.statWrong)} ${activeStat.wrong}
                  </span>
                </div>

                <div class="grimoire-face-center">
                  <div class="grimoire-zh">${esc(activeCard.zh)}</div>
                  ${
                    activeCard.example
                      ? `<div class="grimoire-example-box">
                          <div>${esc(activeCard.example)}</div>
                          ${activeCard.exampleZh ? `<div class="grimoire-example-zh">${esc(activeCard.exampleZh)}</div>` : ''}
                        </div>
                        <button type="button" class="btn-secondary" id="kr-grimoire-speak-example">
                          🔊 ${esc(TEXT.speakExampleBtn)}
                        </button>`
                      : ''
                  }
                </div>

                <div class="grimoire-face-bottom">
                  <span>${esc(TEXT.flipHint)}</span>
                  <span>${currentIndex + 1} / ${filtered.length}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="grimoire-nav">
            <button type="button" class="btn-secondary" id="kr-grimoire-prev" ${filtered.length <= 1 ? 'disabled' : ''}>
              ← ${esc(TEXT.prevBtn)}
            </button>
            <div class="grimoire-nav-mid">
              <button type="button" class="btn-primary" id="kr-grimoire-flip-btn">${esc(TEXT.flipBtn)}</button>
            </div>
            <button type="button" class="btn-secondary" id="kr-grimoire-next" ${filtered.length <= 1 ? 'disabled' : ''}>
              ${esc(TEXT.nextBtn)} →
            </button>
          </div>
        </div>
      `
      : `<div class="grimoire-empty" id="kr-grimoire-empty">${esc(emptyMessage)}</div>`;

    const addFormHtml = showAddForm
      ? `
        <section class="card grimoire-form-card" aria-labelledby="kr-add-card-heading">
          <h3 class="section-title" id="kr-add-card-heading">✨ ${esc(TEXT.formTitle)}</h3>
          <form id="kr-add-card-form" novalidate>
            <div class="grimoire-form-grid">
              <div class="grimoire-form-field">
                <label class="form-label" for="kr-card-word">${esc(TEXT.wordLabel)}</label>
                <input id="kr-card-word" class="text-input" type="text" autocomplete="off" placeholder="${esc(TEXT.wordPlaceholder)}" value="${esc(formDraft.word)}" />
              </div>
              <div class="grimoire-form-field">
                <label class="form-label" for="kr-card-zh">${esc(TEXT.zhLabel)}</label>
                <input id="kr-card-zh" class="text-input" type="text" autocomplete="off" placeholder="${esc(TEXT.zhPlaceholder)}" value="${esc(formDraft.zh)}" />
              </div>
              <div class="grimoire-form-field">
                <label class="form-label" for="kr-card-pos">${esc(TEXT.posLabel)}</label>
                <select id="kr-card-pos" class="text-input">
                  ${ALLOWED_POS.map(
                    (p) => `<option value="${esc(p)}" ${formDraft.pos === p ? 'selected' : ''}>${esc(p)}</option>`,
                  ).join('')}
                </select>
              </div>
              <div class="grimoire-form-field">
                <label class="form-label" for="kr-card-example">${esc(TEXT.exampleLabel)}</label>
                <input id="kr-card-example" class="text-input" type="text" autocomplete="off" placeholder="${esc(TEXT.examplePlaceholder)}" value="${esc(formDraft.example)}" />
              </div>
            </div>
            ${formError ? `<p class="grimoire-form-error" id="kr-add-card-error">${esc(formError)}</p>` : ''}
            <div class="grimoire-form-actions">
              <button type="button" class="btn-ghost" id="kr-add-card-cancel">${esc(TEXT.cancelAddBtn)}</button>
              <button type="submit" class="btn-primary">${esc(TEXT.submitCard)}</button>
            </div>
          </form>
        </section>
      `
      : '';

    const listHtml =
      filtered.length > 0
        ? `
          <section class="card">
            <h3 class="section-title">${esc(TEXT.listHeading)}（${filtered.length}）</h3>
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
                        <span class="grimoire-mini-zh">${esc(card.zh)}</span>
                      </span>
                      <span class="grimoire-chip ${st.seen > 0 && st.box <= 2 ? 'is-weak' : ''}">
                        ${st.seen > 0 ? `B${st.box}` : 'NEW'}
                      </span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </section>
        `
        : '';

    container.hidden = false;
    container.innerHTML = `
      <div class="grimoire-overlay" role="dialog" aria-modal="true" aria-label="${esc(TEXT.title)}">
        <div class="grimoire-shell">
          <header class="grimoire-header card">
            <div class="grimoire-title-group">
              <h2 class="grimoire-title">
                <span>📖 ${esc(TEXT.title)}</span>
                <span class="grimoire-count">${esc(TEXT.countPrefix)} ${filtered.length} ${esc(TEXT.countSuffix)}</span>
              </h2>
              <p class="grimoire-sub">${esc(TEXT.subtitle)}</p>
            </div>
            <div class="grimoire-header-actions">
              <button type="button" class="btn-primary" id="kr-grimoire-toggle-add">
                ${showAddForm ? esc(TEXT.cancelAddBtn) : `＋ ${esc(TEXT.addBtn)}`}
              </button>
              <button type="button" class="btn-secondary" id="kr-grimoire-close">
                ${esc(TEXT.backBtn)}
              </button>
            </div>
          </header>

          ${addFormHtml}

          <section class="card grimoire-controls">
            <label class="sr-only" for="kr-grimoire-search">${esc(TEXT.searchLabel)}</label>
            <input
              id="kr-grimoire-search"
              class="text-input"
              type="search"
              autocomplete="off"
              placeholder="${esc(TEXT.searchPlaceholder)}"
              value="${esc(searchQuery)}"
            />

            <div class="grimoire-filter-row" role="group" aria-label="篩選條件">
              ${filterButtons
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
                .join('')}
            </div>

            <div class="grimoire-topic-row" role="group" aria-label="主題篩選">
              <button
                type="button"
                class="grimoire-pill-btn is-topic ${topicFilter === 'all' ? 'is-active' : ''}"
                data-topic-filter="all"
                aria-pressed="${topicFilter === 'all' ? 'true' : 'false'}"
              >
                ${esc(TEXT.topicAll)}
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
            </div>
          </section>

          ${stageHtml}
          ${listHtml}
        </div>
      </div>
    `;

    // Bind header buttons
    container.querySelector('#kr-grimoire-close')?.addEventListener('click', () => {
      audio.sfx('click');
      closeOverlay();
    });
    container.querySelector('#kr-grimoire-toggle-add')?.addEventListener('click', () => {
      audio.sfx('click');
      showAddForm = !showAddForm;
      formError = '';
      render();
    });

    // Bind search
    const searchInput = container.querySelector('#kr-grimoire-search');
    if (preserveSearchFocus && searchInput) {
      searchInput.focus();
      if (prevSelectionStart !== null) {
        searchInput.setSelectionRange(prevSelectionStart, prevSelectionStart);
      }
    }
    searchInput?.addEventListener('input', () => {
      searchQuery = searchInput.value;
      currentIndex = 0;
      isFlipped = false;
      render({ preserveSearchFocus: true });
    });

    // Bind status & topic filters
    container.querySelectorAll('[data-status-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.sfx('click');
        statusFilter = btn.dataset.statusFilter;
        currentIndex = 0;
        isFlipped = false;
        render();
      });
    });
    container.querySelectorAll('[data-topic-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.sfx('click');
        topicFilter = btn.dataset.topicFilter;
        currentIndex = 0;
        isFlipped = false;
        render();
      });
    });

    // Bind flip card & TTS
    const flipEl = container.querySelector('#kr-grimoire-flip-card');
    flipEl?.addEventListener('click', flipCard);
    flipEl?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        flipCard();
      }
    });

    container.querySelector('#kr-grimoire-speak-word')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (activeCard) speak(activeCard.word);
    });
    container.querySelector('#kr-grimoire-speak-example')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (activeCard?.example) speak(activeCard.example);
    });

    // Bind navigation
    container.querySelector('#kr-grimoire-flip-btn')?.addEventListener('click', flipCard);
    container.querySelector('#kr-grimoire-prev')?.addEventListener('click', () => {
      if (filtered.length <= 1) return;
      audio.sfx('click');
      currentIndex = (currentIndex - 1 + filtered.length) % filtered.length;
      isFlipped = false;
      render();
    });
    container.querySelector('#kr-grimoire-next')?.addEventListener('click', () => {
      if (filtered.length <= 1) return;
      audio.sfx('click');
      currentIndex = (currentIndex + 1) % filtered.length;
      isFlipped = false;
      render();
    });

    // Bind mini list selection
    container.querySelectorAll('[data-card-index]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cardIndex);
        if (!Number.isInteger(idx)) return;
        audio.sfx('click');
        currentIndex = idx;
        isFlipped = false;
        render();
      });
    });

    // Bind Add Custom Card form
    if (showAddForm) {
      const wordInput = container.querySelector('#kr-card-word');
      const zhInput = container.querySelector('#kr-card-zh');
      const posSelect = container.querySelector('#kr-card-pos');
      const exampleInput = container.querySelector('#kr-card-example');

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

      container.querySelector('#kr-add-card-cancel')?.addEventListener('click', () => {
        audio.sfx('click');
        showAddForm = false;
        formError = '';
        render();
      });

      container.querySelector('#kr-add-card-form')?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        try {
          const added = addUserCard(profile.id, {
            word: formDraft.word,
            zh: formDraft.zh,
            pos: formDraft.pos,
            example: formDraft.example,
          });
          audio.sfx('levelup');
          toast(TEXT.cardAddedToast);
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
          formError = err?.message || '新增失敗';
          toast(formError);
          render();
        }
      });
    }
  }

  document.addEventListener('keydown', handleKeyDown);
  render();

  return {
    close: closeOverlay,
    refresh: () => render(),
  };
}
