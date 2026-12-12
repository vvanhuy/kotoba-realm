// Bilingual 3-question playtest feedback modal (1-5 stars + comment + localStorage + one-click Copy).

import { audio } from '../core/audio.js';
import { getLang, t } from '../core/i18n.js';
import {
  formatFeedbackShareText,
  normalizeFeedbackSubmission,
  savePlaytestFeedback,
} from '../core/playtest.js';
import { esc, toast } from '../core/ui.js';

async function copyTextSafe(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function openPlaytestFeedbackModal({
  container,
  battlesCompleted = 3,
  onClose = null,
} = {}) {
  if (!container) return null;

  const ratings = { fun: 0, clarity: 0, learning: 0 };
  let savedEntry = null;
  let commentText = '';
  let copiedPreview = '';

  const questions = [
    { key: 'fun', label: t('playtest.q1') },
    { key: 'clarity', label: t('playtest.q2') },
    { key: 'learning', label: t('playtest.q3') },
  ];

  function closeModal() {
    container.innerHTML = '';
    container.hidden = true;
    if (typeof onClose === 'function') onClose(savedEntry);
  }

  function render() {
    container.hidden = false;

    const rowsHtml = questions
      .map((q) => {
        const val = ratings[q.key] || 0;
        const starsHtml = [1, 2, 3, 4, 5]
          .map(
            (n) => `
              <button
                type="button"
                class="pt-star-btn ${n <= val ? 'is-filled' : ''}"
                data-rating-key="${esc(q.key)}"
                data-rating-val="${n}"
                aria-label="${esc(q.label)}: ${n}/5"
                aria-pressed="${n <= val ? 'true' : 'false'}"
              >★</button>
            `,
          )
          .join('');
        return `
          <div class="pt-q-row">
            <div class="pt-q-head">
              <span class="pt-q-label">${esc(q.label)}</span>
              <span class="pt-q-score">${val > 0 ? `${val}/5` : '—'}</span>
            </div>
            <div class="pt-stars-row" role="group" aria-label="${esc(q.label)}">
              ${starsHtml}
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="quick-modal-backdrop" role="dialog" aria-modal="true" aria-label="${esc(t('playtest.feedbackTitle'))}">
        <section class="kr-dq-panel pt-feedback-card">
          <div class="pt-feedback-head">
            <h2 class="pt-feedback-title">📝 ${esc(t('playtest.feedbackTitle'))}</h2>
            <p class="pt-feedback-sub">${esc(t('playtest.feedbackSub', { count: battlesCompleted }))}</p>
          </div>

          <div class="pt-questions-list">${rowsHtml}</div>

          <div class="pt-comment-group">
            <label class="pt-q-label" for="kr-pt-comment">${esc(t('playtest.commentLabel'))}</label>
            <textarea
              id="kr-pt-comment"
              class="text-input pt-comment-input"
              rows="3"
              maxlength="500"
              placeholder="${esc(t('playtest.commentPlaceholder'))}"
            ></textarea>
          </div>

          <div class="pt-copy-preview" id="kr-pt-preview-wrap" ${copiedPreview ? '' : 'hidden'}>
            <div class="pt-preview-label">${esc(t('playtest.savedLabel'))}</div>
            <pre class="pt-preview-text" id="kr-pt-preview-text"></pre>
          </div>

          <div class="pt-feedback-actions">
            <button type="button" class="btn-primary" id="kr-pt-copy-btn">📋 ${esc(t('playtest.copyBtn'))}</button>
            <button type="button" class="btn-ghost" id="kr-pt-close-btn">${esc(t('common.close'))}</button>
          </div>
        </section>
      </div>
    `;

    const commentEl = container.querySelector('#kr-pt-comment');
    if (commentEl) {
      commentEl.value = commentText;
      commentEl.addEventListener('input', () => {
        commentText = commentEl.value;
      });
    }

    const previewTextEl = container.querySelector('#kr-pt-preview-text');
    if (previewTextEl && copiedPreview) {
      previewTextEl.textContent = copiedPreview;
    }

    container.querySelectorAll('.pt-star-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.sfx('click');
        const key = btn.dataset.ratingKey;
        const val = Number(btn.dataset.ratingVal) || 0;
        if (key && val >= 1 && val <= 5) {
          ratings[key] = val;
          render();
        }
      });
    });

    container.querySelector('#kr-pt-copy-btn')?.addEventListener('click', async () => {
      audio.sfx('click');
      const { isValid, entry } = normalizeFeedbackSubmission({
        ratings,
        comment: commentText,
        lang: getLang(),
        battlesCompleted,
      });
      if (!isValid) {
        toast(t('playtest.needAllRatings'));
        return;
      }
      if (!savedEntry) {
        savePlaytestFeedback(entry);
        savedEntry = entry;
      }
      const shareText = formatFeedbackShareText(entry, getLang());
      copiedPreview = shareText;
      const ok = await copyTextSafe(shareText);
      toast(ok ? t('playtest.copiedToast') : t('playtest.savedFallbackToast'));
      render();
    });

    container.querySelector('#kr-pt-close-btn')?.addEventListener('click', () => {
      audio.sfx('click');
      closeModal();
    });
  }

  render();
  return { close: closeModal };
}
