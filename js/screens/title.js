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
import { levelOf, rankOf } from '../core/progression.js';
import { esc, toast } from '../core/ui.js';

const TEXT = {
  emblem: 'KOTOBA REALM · 言靈 RPG',
  title: '言靈之境',
  tagline: '以英文咒語驅散沉默迷霧，從 F 級見習冒險者踏上言靈師之路。',
  profilesHeading: '冒險者名冊',
  emptyProfiles: '目前尚無存檔角色，請於下方建立新角色或匯入存檔。',
  startAdventure: '開始冒險',
  importSave: '匯入存檔',
  importSuccess: '存檔匯入成功！',
  importError: '存檔格式錯誤',
  noProfileSelected: '請先選擇或建立一位角色',
  deleteBtn: '刪除',
  deleteConfirmPrompt: '確定要刪除此角色與所有學習紀錄嗎？',
  deleteCancel: '取消',
  deleteConfirm: '確認刪除',
  deletedToast: '已刪除角色存檔',
  createHeading: '建立新角色',
  nameLabel: '角色名稱（1–12 字）',
  namePlaceholder: '輸入冒險者名稱',
  hairLabel: '髮色',
  outfitLabel: '服裝配色',
  jobLabel: '職業',
  createAndStart: '建立並開始冒險',
  defaultPreviewName: '見習冒險者',
  rankPrefix: '級',
  levelPrefix: 'Lv.',
  xpUnit: 'XP',
  skipIntro: '跳過',
  nextIntro: '繼續',
  enterVillage: '前往起始之村',
  introFrames: [
    {
      icon: '📖',
      scene: '圖書館的異變',
      speaker: '旁白',
      line: '深夜的圖書館裡，一本封存已久的古老魔導書突然綻放出耀眼的光芒……',
    },
    {
      icon: '✨',
      scene: '言靈，覺醒！',
      speaker: '魔導書的聲音',
      line: '「言靈，覺醒！」金藍色的文字化作光柱將你包圍，英文詞彙成為你的魔力來源。',
    },
    {
      icon: '🏘️',
      scene: '抵達起始之村',
      speaker: '冒險者公會指引',
      line: '當你睜開雙眼，已置身於「起始之村」。從 F 級新人出發，用英文咒語擊退魔物吧！',
    },
  ],
};

function jobMeta(jobId) {
  return JOBS.find((item) => item.id === jobId || item.name === jobId) || JOBS[0];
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

export function mountTitle(container, { onStart, onAudioUnlock } = {}) {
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
    const updated = { ...profile, lastPlayed: new Date().toISOString() };
    saveProfile(updated);
    if (typeof onStart === 'function') {
      onStart(updated);
    }
  }

  function renderIntro(profile) {
    let frameIndex = 0;

    function drawFrame() {
      const frame = TEXT.introFrames[frameIndex];
      const isLast = frameIndex === TEXT.introFrames.length - 1;

      container.innerHTML = `
        <section class="intro-shell" aria-label="${esc(TEXT.title)}">
          <div class="intro-stage">
            <div class="intro-book" aria-hidden="true">${esc(frame.icon)}</div>
            <h2 class="intro-scene-title">${esc(frame.scene)}</h2>
          </div>

          <div class="card intro-dialogue">
            <div class="intro-speaker-row">
              <span class="intro-speaker">${esc(frame.speaker)}</span>
              <span class="intro-step">${frameIndex + 1} / ${TEXT.introFrames.length}</span>
            </div>
            <p class="intro-text" id="kr-intro-text"></p>
            <div class="intro-controls">
              <button type="button" class="btn-ghost" id="kr-intro-skip">${esc(TEXT.skipIntro)}</button>
              <button type="button" class="btn-primary" id="kr-intro-next">
                ${esc(isLast ? TEXT.enterVillage : TEXT.nextIntro)}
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
          frameIndex += 1;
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

    const activeJob = jobMeta(formState.job);

    const profileCardsHtml =
      profiles.length === 0
        ? `<div class="profile-empty">${esc(TEXT.emptyProfiles)}</div>`
        : profiles
            .map((p) => {
              const rank = rankOf(p.xp, p.bossesDefeated);
              const level = levelOf(p.xp);
              const job = jobMeta(p.job);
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
                          <span class="rank-badge">${esc(rank)}${esc(TEXT.rankPrefix)}</span>
                        </span>
                        <span class="profile-meta">
                          ${esc(job.icon)} ${esc(job.name)} · ${esc(TEXT.levelPrefix)}${level} · ${p.xp} ${esc(TEXT.xpUnit)}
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
                      ${esc(TEXT.deleteBtn)}
                    </button>
                  </div>
                  ${
                    isConfirmingDelete
                      ? `<div class="profile-delete-bar" role="region" aria-label="${esc(TEXT.deleteConfirm)}">
                          <span class="profile-delete-prompt">${esc(TEXT.deleteConfirmPrompt)}</span>
                          <div class="profile-delete-bar-actions">
                            <button type="button" class="btn-ghost" data-action="delete-cancel" data-id="${esc(p.id)}">
                              ${esc(TEXT.deleteCancel)}
                            </button>
                            <button
                              type="button"
                              class="btn-danger"
                              data-action="delete-confirm"
                              data-id="${esc(p.id)}"
                              ${performance.now() < pendingDeleteArmedAt ? 'disabled' : ''}
                            >
                              ${esc(TEXT.deleteConfirm)}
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
          aria-label="${esc(TEXT.hairLabel)}：${esc(c.name)}"
          aria-pressed="${formState.hair === c.hex ? 'true' : 'false'}"
          title="${esc(c.name)}"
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
          aria-label="${esc(TEXT.outfitLabel)}：${esc(c.name)}"
          aria-pressed="${formState.outfit === c.hex ? 'true' : 'false'}"
          title="${esc(c.name)}"
        ></button>
      `,
    ).join('');

    const jobsHtml = JOBS.map(
      (j) => `
        <button
          type="button"
          class="job-btn ${formState.job === j.id ? 'is-active' : ''}"
          data-job="${esc(j.id)}"
          aria-pressed="${formState.job === j.id ? 'true' : 'false'}"
        >
          <span class="job-icon" aria-hidden="true">${esc(j.icon)}</span>
          <span class="job-label">${esc(j.name)}</span>
        </button>
      `,
    ).join('');

    container.innerHTML = `
      <main class="title-shell">
        <header class="title-hero">
          <div class="title-emblem">${esc(TEXT.emblem)}</div>
          <h1 class="title-heading">${esc(TEXT.title)}</h1>
          <p class="title-tagline">${esc(TEXT.tagline)}</p>
        </header>

        <div class="title-grid">
          <section class="card" aria-labelledby="kr-profiles-title">
            <div class="section-header">
              <h2 class="section-title" id="kr-profiles-title">${esc(TEXT.profilesHeading)}</h2>
              <button type="button" class="btn-secondary" id="kr-import-btn">${esc(TEXT.importSave)}</button>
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
                ${esc(TEXT.startAdventure)}
              </button>
            </div>
          </section>

          <section class="card" aria-labelledby="kr-create-title">
            <div class="section-header">
              <h2 class="section-title" id="kr-create-title">${esc(TEXT.createHeading)}</h2>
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
                <label class="form-label" for="kr-name-input">${esc(TEXT.nameLabel)}</label>
                <input
                  id="kr-name-input"
                  class="text-input"
                  type="text"
                  maxlength="12"
                  autocomplete="off"
                  placeholder="${esc(TEXT.namePlaceholder)}"
                  value="${esc(formState.name)}"
                />
              </div>

              <div class="form-group">
                <span class="form-label">${esc(TEXT.hairLabel)}</span>
                <div class="swatch-grid" role="group" aria-label="${esc(TEXT.hairLabel)}">
                  ${hairSwatchesHtml}
                </div>
              </div>

              <div class="form-group">
                <span class="form-label">${esc(TEXT.outfitLabel)}</span>
                <div class="swatch-grid" role="group" aria-label="${esc(TEXT.outfitLabel)}">
                  ${outfitSwatchesHtml}
                </div>
              </div>

              <div class="form-group">
                <span class="form-label">${esc(TEXT.jobLabel)}</span>
                <div class="job-grid" role="group" aria-label="${esc(TEXT.jobLabel)}">
                  ${jobsHtml}
                </div>
                <p class="job-desc" id="kr-job-desc"></p>
              </div>

              <button type="submit" class="btn-primary creator-submit">
                ${esc(TEXT.createAndStart)}
              </button>
            </form>
          </section>
        </div>
      </main>
    `;

    // Populate text fields safely via textContent
    const previewNameEl = container.querySelector('#kr-preview-name');
    const previewSubEl = container.querySelector('#kr-preview-sub');
    const jobDescEl = container.querySelector('#kr-job-desc');

    const updatePreviewText = () => {
      const displayName = formState.name.trim() || TEXT.defaultPreviewName;
      if (previewNameEl) previewNameEl.textContent = displayName;
      if (previewSubEl) {
        previewSubEl.textContent = `${activeJob.icon} ${activeJob.name} · F${TEXT.rankPrefix} · ${TEXT.levelPrefix}1`;
      }
      if (jobDescEl) jobDescEl.textContent = activeJob.tagline;
    };
    updatePreviewText();

    // Profile selection & 2-step delete (separate confirmation bar + arming cooldown)
    container.querySelectorAll('[data-action="select"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedId = btn.dataset.id;
        clearPendingDelete();
        setActive(selectedId);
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
        toast(TEXT.deletedToast);
        render();
      });
    });

    // Start adventure button
    container.querySelector('#kr-start-btn')?.addEventListener('click', () => {
      const target = listProfiles().find((p) => p.id === selectedId);
      if (!target) {
        toast(TEXT.noProfileSelected);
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
        toast(TEXT.importSuccess);
        render();
      } catch (err) {
        toast(err?.message || TEXT.importError);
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
        });
        selectedId = created.id;
        formState.name = '';
        startWithProfile(created);
      } catch (err) {
        toast(err?.message || TEXT.importError);
      }
    });
  }

  render();

  return {
    refresh: render,
  };
}
