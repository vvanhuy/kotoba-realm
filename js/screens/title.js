// Title screen: local profile list, character creation, save import, and 3-frame opening cutscene.

import {
  HAIR_COLORS,
  JOBS,
  OUTFIT_COLORS,
  createProfile,
  deleteProfile,
  getActive,
  importSave,
  listProfiles,
  saveProfile,
  setActive,
} from '../core/profile.js';
import { formatRank, getLang, setLang, t } from '../core/i18n.js';
import { levelOf, rankOf } from '../core/progression.js';
import { esc, toast } from '../core/ui.js';

export function getIntroFrames() {
  return [
    {
      icon: '📖',
      scene: t('title.intro1.scene'),
      speaker: t('title.intro1.speaker'),
      line: t('title.intro1.line'),
    },
    {
      icon: '✨',
      scene: t('title.intro2.scene'),
      speaker: t('title.intro2.speaker'),
      line: t('title.intro2.line'),
    },
    {
      icon: '🏘️',
      scene: t('title.intro3.scene'),
      speaker: t('title.intro3.speaker'),
      line: t('title.intro3.line'),
    },
  ];
}

export function formatIntroPageCounter(frameIndex, totalFrames) {
  const total = Math.max(1, Math.floor(Number(totalFrames) || 1));
  const current = Math.min(total, Math.max(1, Math.floor(Number(frameIndex) || 0) + 1));
  return `${current} / ${total}`;
}

function localizedJob(jobId) {
  const base = JOBS.find((item) => item.id === jobId || item.name === jobId) || JOBS[0];
  return {
    ...base,
    name: t(`job.${base.id}.name`),
    tagline: t(`job.${base.id}.tagline`),
  };
}

function localizedHairName(color) {
  return t(`hair.${color.id}`);
}

function localizedOutfitName(color) {
  return t(`outfit.${color.id}`);
}

export function renderChibiSvg(hair, outfit) {
  const safeHair = esc(hair || HAIR_COLORS[0].hex);
  const safeOutfit = esc(outfit || OUTFIT_COLORS[0].hex);
  return `
    <svg class="chibi-svg" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="19" y="38" width="26" height="20" rx="10" fill="${safeOutfit}" stroke="#0b1120" stroke-width="2.5" />
      <circle cx="32" cy="26" r="15" fill="#fde2c4" stroke="#0b1120" stroke-width="2.5" />
      <path d="M16 25 C16 12, 48 12, 48 25 C44 19, 39 18, 32 19 C25 18, 20 19, 16 25 Z" fill="${safeHair}" stroke="#0b1120" stroke-width="2" />
      <circle cx="26.5" cy="27.5" r="2.2" fill="#0f172a" />
      <circle cx="37.5" cy="27.5" r="2.2" fill="#0f172a" />
      <path d="M29 33 Q32 35.5 35 33" fill="none" stroke="#8c4a3c" stroke-width="1.8" stroke-linecap="round" />
    </svg>
  `;
}

export function mountTitle(container, { onStart, onQuickPlaytest, onAudioUnlock } = {}) {
  let selectedId = getActive()?.id || listProfiles()[0]?.id || null;
  let pendingDeleteId = null;
  let pendingDeleteArmedAt = 0;
  let deleteArmTimer = null;

  const DELETE_ARM_MS = 450;

  function clearPendingDelete() {
    pendingDeleteId = null;
    pendingDeleteArmedAt = 0;
    if (deleteArmTimer !== null) {
      clearTimeout(deleteArmTimer);
      deleteArmTimer = null;
    }
  }

  const formState = {
    name: '',
    hair: HAIR_COLORS[0].hex,
    outfit: OUTFIT_COLORS[0].hex,
    job: JOBS[0].id,
  };

  function unlockAudioOnce() {
    if (typeof onAudioUnlock === 'function') {
      onAudioUnlock();
    }
  }

  function finishAndStart(profile) {
    setActive(profile.id);
    const updated = { ...profile, lang: getLang(), lastPlayed: new Date().toISOString() };
    saveProfile(updated);
    if (typeof onStart === 'function') {
      onStart(updated);
    }
  }

  function renderIntro(profile) {
    const totalFrames = getIntroFrames().length;
    let frameIndex = 0;

    function drawFrame() {
      const frames = getIntroFrames();
      const total = Math.max(totalFrames, frames.length);
      const safeIndex = Math.min(total - 1, Math.max(0, frameIndex));
      const frame = frames[safeIndex] || frames[0];
      const isLast = safeIndex >= total - 1;
      const stepLabel = formatIntroPageCounter(safeIndex, total);

      container.innerHTML = `
        <section class="intro-shell" aria-label="${esc(t('app.name'))}">
          <div class="intro-stage">
            <div class="intro-book" aria-hidden="true">${esc(frame.icon)}</div>
            <h2 class="intro-scene-title">${esc(frame.scene)}</h2>
          </div>

          <div class="card intro-dialogue">
            <div class="intro-speaker-row">
              <span class="intro-speaker">${esc(frame.speaker)}</span>
              <span class="intro-step" id="kr-intro-step">${esc(stepLabel)}</span>
            </div>
            <p class="intro-text" id="kr-intro-text"></p>
            <div class="intro-controls">
              <button type="button" class="btn-ghost" id="kr-intro-skip">${esc(t('common.skip'))}</button>
              <button type="button" class="btn-primary" id="kr-intro-next">
                ${esc(isLast ? t('title.enterVillage') : t('common.next'))}
              </button>
            </div>
          </div>
        </section>
      `;

      const textEl = container.querySelector('#kr-intro-text');
      if (textEl) {
        textEl.textContent = frame.line;
      }

      const completeIntro = () => {
        const seenProfile = { ...profile, introSeen: true };
        saveProfile(seenProfile);
        finishAndStart(seenProfile);
      };

      container.querySelector('#kr-intro-skip')?.addEventListener('click', completeIntro);
      container.querySelector('#kr-intro-next')?.addEventListener('click', () => {
        if (isLast) {
          completeIntro();
        } else {
          frameIndex = Math.min(total - 1, safeIndex + 1);
          drawFrame();
        }
      });
    }

    drawFrame();
  }

  function startWithProfile(profile) {
    clearPendingDelete();
    unlockAudioOnce();
    if (!profile.introSeen) {
      renderIntro(profile);
    } else {
      finishAndStart(profile);
    }
  }

  function render() {
    const profiles = listProfiles();
    if (selectedId && !profiles.some((p) => p.id === selectedId)) {
      selectedId = profiles[0]?.id || null;
    } else if (!selectedId && profiles.length > 0) {
      selectedId = profiles[0].id;
    }

    const activeJob = localizedJob(formState.job);
    const curLang = getLang();

    const profileCardsHtml =
      profiles.length === 0
        ? `<div class="profile-empty">${esc(t('title.emptyProfiles'))}</div>`
        : profiles
            .map((p) => {
              const rank = rankOf(p.xp, p.bossesDefeated);
              const level = levelOf(p.xp);
              const job = localizedJob(p.job);
              const isSelected = p.id === selectedId;
              const isConfirmingDelete = p.id === pendingDeleteId;

              return `
                <div class="profile-item-wrap">
                  <div class="profile-item ${isSelected ? 'is-selected' : ''}" data-profile-id="${esc(p.id)}">
                    <button
                      type="button"
                      class="profile-select-btn"
                      data-action="select"
                      data-id="${esc(p.id)}"
                      aria-pressed="${isSelected ? 'true' : 'false'}"
                    >
                      <span class="chibi-badge">${renderChibiSvg(p.hair, p.outfit)}</span>
                      <span class="profile-info">
                        <span class="profile-name-row">
                          <span class="profile-name">${esc(p.name)}</span>
                          <span class="rank-badge">${esc(formatRank(rank))}</span>
                        </span>
                        <span class="profile-meta">
                          ${esc(job.icon)} ${esc(job.name)} · ${esc(t('common.levelPrefix'))}${level} · ${p.xp} ${esc(t('common.xp'))}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      class="btn-ghost profile-delete-btn"
                      data-action="delete-request"
                      data-id="${esc(p.id)}"
                      aria-expanded="${isConfirmingDelete ? 'true' : 'false'}"
                    >
                      ${esc(t('title.deleteBtn'))}
                    </button>
                  </div>
                  ${
                    isConfirmingDelete
                      ? `<div class="profile-delete-bar" role="region" aria-label="${esc(t('title.deleteConfirm'))}">
                          <span class="profile-delete-prompt">${esc(t('title.deleteConfirmPrompt'))}</span>
                          <div class="profile-delete-bar-actions">
                            <button type="button" class="btn-ghost" data-action="delete-cancel" data-id="${esc(p.id)}">
                              ${esc(t('title.deleteCancel'))}
                            </button>
                            <button
                              type="button"
                              class="btn-danger"
                              data-action="delete-confirm"
                              data-id="${esc(p.id)}"
                              ${performance.now() < pendingDeleteArmedAt ? 'disabled' : ''}
                            >
                              ${esc(t('title.deleteConfirm'))}
                            </button>
                          </div>
                        </div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('');

    const hairSwatchesHtml = HAIR_COLORS.map(
      (c) => `
        <button
          type="button"
          class="swatch-btn ${formState.hair === c.hex ? 'is-active' : ''}"
          style="background-color: ${esc(c.hex)}"
          data-hair="${esc(c.hex)}"
          aria-label="${esc(t('title.hairLabel'))}: ${esc(localizedHairName(c))}"
          aria-pressed="${formState.hair === c.hex ? 'true' : 'false'}"
          title="${esc(localizedHairName(c))}"
        ></button>
      `,
    ).join('');

    const outfitSwatchesHtml = OUTFIT_COLORS.map(
      (c) => `
        <button
          type="button"
          class="swatch-btn ${formState.outfit === c.hex ? 'is-active' : ''}"
          style="background-color: ${esc(c.hex)}"
          data-outfit="${esc(c.hex)}"
          aria-label="${esc(t('title.outfitLabel'))}: ${esc(localizedOutfitName(c))}"
          aria-pressed="${formState.outfit === c.hex ? 'true' : 'false'}"
          title="${esc(localizedOutfitName(c))}"
        ></button>
      `,
    ).join('');

    const jobsHtml = JOBS.map(
      (j) => {
        const lj = localizedJob(j.id);
        return `
        <button
          type="button"
          class="job-btn ${formState.job === j.id ? 'is-active' : ''}"
          data-job="${esc(j.id)}"
          aria-pressed="${formState.job === j.id ? 'true' : 'false'}"
        >
          <span class="job-icon" aria-hidden="true">${esc(j.icon)}</span>
          <span class="job-label">${esc(lj.name)}</span>
        </button>
      `;
      },
    ).join('');

    container.innerHTML = `
      <main class="title-shell">
        <div class="title-lang-bar" role="group" aria-label="${esc(t('lang.label'))}">
          <button type="button" class="btn-ghost lang-switch-btn ${curLang === 'zh-TW' ? 'is-active' : ''}" data-set-lang="zh-TW" aria-pressed="${curLang === 'zh-TW' ? 'true' : 'false'}">
            ${esc(t('lang.zhTW'))}
          </button>
          <button type="button" class="btn-ghost lang-switch-btn ${curLang === 'vi' ? 'is-active' : ''}" data-set-lang="vi" aria-pressed="${curLang === 'vi' ? 'true' : 'false'}">
            ${esc(t('lang.vi'))}
          </button>
        </div>

        <header class="title-hero">
          <div class="title-emblem">${esc(t('app.emblem'))}</div>
          <h1 class="title-heading">${esc(t('app.name'))}</h1>
          <p class="title-tagline">${esc(t('title.tagline'))}</p>
          <div class="title-playtest-bar">
            <button type="button" class="btn-secondary title-playtest-btn" id="kr-quick-playtest-btn">
              ⚡ ${esc(t('playtest.quickBtn'))}
            </button>
            <span class="title-playtest-hint">${esc(t('playtest.quickHint'))}</span>
          </div>
        </header>

        <div class="title-grid">
          <section class="card" aria-labelledby="kr-profiles-title">
            <div class="section-header">
              <h2 class="section-title" id="kr-profiles-title">${esc(t('title.profilesHeading'))}</h2>
              <button type="button" class="btn-secondary" id="kr-import-btn">${esc(t('title.importSave'))}</button>
              <input
                type="file"
                id="kr-import-input"
                class="sr-only"
                accept=".json,application/json"
              />
            </div>

            <div class="profile-list">${profileCardsHtml}</div>

            <div class="profile-actions">
              <button
                type="button"
                class="btn-primary"
                id="kr-start-btn"
                ${selectedId ? '' : 'disabled'}
              >
                ${esc(t('title.startAdventure'))}
              </button>
            </div>
          </section>

          <section class="card" aria-labelledby="kr-create-title">
            <div class="section-header">
              <h2 class="section-title" id="kr-create-title">${esc(t('title.createHeading'))}</h2>
            </div>

            <div class="creator-preview-row">
              <span class="chibi-badge chibi-large" id="kr-preview-avatar">
                ${renderChibiSvg(formState.hair, formState.outfit)}
              </span>
              <div class="creator-preview-meta">
                <div class="creator-preview-name" id="kr-preview-name"></div>
                <div class="creator-preview-sub" id="kr-preview-sub"></div>
              </div>
            </div>

            <form id="kr-create-form" novalidate>
              <div class="form-group">
                <label class="form-label" for="kr-name-input">${esc(t('title.nameLabel'))}</label>
                <input
                  id="kr-name-input"
                  class="text-input"
                  type="text"
                  maxlength="12"
                  autocomplete="off"
                  placeholder="${esc(t('title.namePlaceholder'))}"
                  value="${esc(formState.name)}"
                />
              </div>

              <div class="form-group">
                <span class="form-label">${esc(t('title.hairLabel'))}</span>
                <div class="swatch-grid" role="group" aria-label="${esc(t('title.hairLabel'))}">
                  ${hairSwatchesHtml}
                </div>
              </div>

              <div class="form-group">
                <span class="form-label">${esc(t('title.outfitLabel'))}</span>
                <div class="swatch-grid" role="group" aria-label="${esc(t('title.outfitLabel'))}">
                  ${outfitSwatchesHtml}
                </div>
              </div>

              <div class="form-group">
                <span class="form-label">${esc(t('title.jobLabel'))}</span>
                <div class="job-grid" role="group" aria-label="${esc(t('title.jobLabel'))}">
                  ${jobsHtml}
                </div>
                <p class="job-desc" id="kr-job-desc"></p>
              </div>

              <button type="submit" class="btn-primary creator-submit">
                ${esc(t('title.createAndStart'))}
              </button>
            </form>
          </section>
        </div>
      </main>
    `;

    // Language switcher bindings
    container.querySelectorAll('[data-set-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = setLang(btn.dataset.setLang);
        const active = getActive();
        if (active && active.id === selectedId) {
          saveProfile({ ...active, lang: nextLang });
        }
        toast(t('lang.switchToast'));
        render();
      });
    });

    // Populate text fields safely via textContent
    const previewNameEl = container.querySelector('#kr-preview-name');
    const previewSubEl = container.querySelector('#kr-preview-sub');
    const jobDescEl = container.querySelector('#kr-job-desc');

    const updatePreviewText = () => {
      const displayName = formState.name.trim() || t('title.defaultPreviewName');
      if (previewNameEl) previewNameEl.textContent = displayName;
      if (previewSubEl) {
        previewSubEl.textContent = `${activeJob.icon} ${activeJob.name} · ${formatRank('F')} · ${t('common.levelPrefix')}1`;
      }
      if (jobDescEl) jobDescEl.textContent = activeJob.tagline;
    };
    updatePreviewText();

    // Profile selection & 2-step delete (separate confirmation bar + arming cooldown)
    container.querySelectorAll('[data-action="select"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedId = btn.dataset.id;
        clearPendingDelete();
        const chosen = setActive(selectedId);
        if (chosen?.lang) {
          setLang(chosen.lang);
        }
        render();
      });
    });

    container.querySelectorAll('[data-action="delete-request"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        if (pendingDeleteId === id) {
          clearPendingDelete();
          render();
          return;
        }
        clearPendingDelete();
        pendingDeleteId = id;
        pendingDeleteArmedAt = performance.now() + DELETE_ARM_MS;
        render();
        deleteArmTimer = setTimeout(() => {
          deleteArmTimer = null;
          if (pendingDeleteId !== id) return;
          const confirmBtn = container.querySelector('[data-action="delete-confirm"]');
          if (confirmBtn && confirmBtn.dataset.id === id) {
            confirmBtn.disabled = false;
          }
        }, DELETE_ARM_MS);
      });
    });

    container.querySelectorAll('[data-action="delete-cancel"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearPendingDelete();
        render();
      });
    });

    container.querySelectorAll('[data-action="delete-confirm"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        if (pendingDeleteId !== id || performance.now() < pendingDeleteArmedAt) return;
        deleteProfile(id);
        clearPendingDelete();
        if (selectedId === id) selectedId = null;
        toast(t('title.deletedToast'));
        render();
      });
    });

    // Quick playtest button (temporary guest profile -> direct guided Slime battle)
    container.querySelector('#kr-quick-playtest-btn')?.addEventListener('click', () => {
      clearPendingDelete();
      unlockAudioOnce();
      if (typeof onQuickPlaytest === 'function') {
        onQuickPlaytest({ job: formState.job });
      }
    });

    // Start adventure button
    container.querySelector('#kr-start-btn')?.addEventListener('click', () => {
      const target = listProfiles().find((p) => p.id === selectedId);
      if (!target) {
        toast(t('title.noProfileSelected'));
        return;
      }
      startWithProfile(target);
    });

    // Save import
    const importBtn = container.querySelector('#kr-import-btn');
    const importInput = container.querySelector('#kr-import-input');
    importBtn?.addEventListener('click', () => {
      importInput?.click();
    });
    importInput?.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      importInput.value = '';
      if (!file) return;
      try {
        const raw = await file.text();
        const imported = importSave(raw);
        selectedId = imported.id;
        clearPendingDelete();
        toast(t('title.importSuccess'));
        render();
      } catch (err) {
        toast(err?.message || t('title.importError'));
      }
    });

    // Character creator bindings
    const nameInput = container.querySelector('#kr-name-input');
    nameInput?.addEventListener('input', () => {
      formState.name = nameInput.value;
      updatePreviewText();
    });

    container.querySelectorAll('[data-hair]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formState.hair = btn.dataset.hair;
        render();
      });
    });

    container.querySelectorAll('[data-outfit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formState.outfit = btn.dataset.outfit;
        render();
      });
    });

    container.querySelectorAll('[data-job]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formState.job = btn.dataset.job;
        render();
      });
    });

    container.querySelector('#kr-create-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      try {
        const created = createProfile({
          name: formState.name,
          hair: formState.hair,
          outfit: formState.outfit,
          job: formState.job,
          lang: getLang(),
        });
        selectedId = created.id;
        formState.name = '';
        startWithProfile(created);
      } catch (err) {
        toast(err?.message || t('title.importError'));
      }
    });
  }

  render();

  return {
    refresh: render,
  };
}
