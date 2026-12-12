// 2D World Map screen (世界地圖 / Bản Đồ Thế Giới):
// Shows themed zones (village -> market -> library), unlock requirements, topics, travel, and direct battle launch.

import { getMonster } from '../../data/monsters.js';
import { ZONE_LIST } from '../../data/zones.js';
import { TOPIC_META } from '../battle/runes.js';
import { audio } from '../core/audio.js';
import { monsterName, t, topicName } from '../core/i18n.js';
import { saveProfile } from '../core/profile.js';
import { isZoneUnlocked } from '../core/zones.js';
import { esc, toast } from '../core/ui.js';

export function openWorldMap(profile, options = {}) {
  const {
    container = typeof document !== 'undefined' ? document.getElementById('overlay-root') : null,
    onClose,
    onSelectZone,
    onStartBattle,
  } = options;

  if (!container || !profile) return null;

  let workingProfile = {
    ...profile,
    bossesDefeated: Array.isArray(profile.bossesDefeated) ? [...profile.bossesDefeated] : [],
    currentZone: profile.currentZone || 'village',
  };
  let closed = false;

  function closeOverlay() {
    if (closed) return;
    closed = true;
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

  function render() {
    const defeated = new Set(workingProfile.bossesDefeated);

    const nodesHtml = ZONE_LIST.map((zone, idx) => {
      const unlocked = isZoneUnlocked(zone.id, workingProfile.bossesDefeated);
      const isCurrent = workingProfile.currentZone === zone.id;
      const bossCleared = defeated.has(zone.bossId);
      const reqBoss = zone.unlockRequiresBoss ? getMonster(zone.unlockRequiresBoss) : null;
      const zoneTitle = t(`zone.${zone.id}.name`);
      const zoneDesc = t(`zone.${zone.id}.desc`);

      const topicsHtml = zone.topics
        .map((tp) => {
          const meta = TOPIC_META[tp] || TOPIC_META.custom;
          return `<span class="map-topic-pill">${esc(meta.icon)} ${esc(topicName(tp))}</span>`;
        })
        .join('');

      const encountersHtml = unlocked
        ? `
          <div class="map-encounters">
            ${zone.monsters
              .map((mid) => {
                const m = getMonster(mid);
                if (!m) return '';
                return `<button type="button" class="btn-secondary map-fight-btn" data-map-fight="${esc(mid)}">⚔️ ${esc(t('map.battleBtn'))}: ${esc(monsterName(m))}</button>`;
              })
              .join('')}
            <button type="button" class="btn-primary map-fight-btn" data-map-fight="${esc(zone.bossId)}">
              👑 ${esc(t('map.bossBtn'))}: ${esc(monsterName(getMonster(zone.bossId)))}
            </button>
          </div>
        `
        : `<div class="map-locked-msg">🔒 ${esc(t('map.lockedHint', { boss: monsterName(reqBoss || zone.unlockRequiresBoss) }))}</div>`;

      return `
        ${idx > 0 ? `<div class="map-connector ${unlocked ? 'is-unlocked' : ''}" aria-hidden="true"></div>` : ''}
        <article class="map-zone-card ${unlocked ? 'is-unlocked' : 'is-locked'} ${isCurrent ? 'is-current' : ''}" style="--zone-sky: ${esc(zone.arenaTheme.skyMid)}; --zone-ground: ${esc(zone.arenaTheme.clearing)};">
          <div class="map-zone-head">
            <div class="map-zone-title-row">
              <span class="map-zone-icon" aria-hidden="true">${esc(zone.icon)}</span>
              <h3 class="kr-dq-title map-zone-name">${esc(zoneTitle)}</h3>
              ${isCurrent ? `<span class="map-badge is-current">${esc(t('map.currentBadge'))}</span>` : ''}
              ${bossCleared ? `<span class="map-badge is-cleared">✓ ${esc(t('map.clearedBadge'))}</span>` : ''}
            </div>
            ${
              unlocked && !isCurrent
                ? `<button type="button" class="btn-secondary map-travel-btn" data-map-travel="${esc(zone.id)}">${esc(t('map.travelBtn'))}</button>`
                : ''
            }
          </div>
          <p class="map-zone-desc">${esc(zoneDesc)}</p>
          <div class="map-topics-row">
            <span class="map-topics-label">${esc(t('map.topicsLabel'))}:</span>
            ${topicsHtml}
          </div>
          ${encountersHtml}
        </article>
      `;
    }).join('');

    container.hidden = false;
    container.innerHTML = `
      <div class="kr-screen-overlay" role="dialog" aria-modal="true" aria-label="${esc(t('map.title'))}">
        <div class="kr-screen-shell">
          <header class="kr-dq-panel kr-screen-header">
            <div class="kr-screen-title-wrap">
              <h2 class="kr-dq-title kr-screen-title">🗺️ ${esc(t('map.title'))}</h2>
              <p class="kr-screen-sub">${esc(t('map.subtitle'))}</p>
            </div>
            <div class="kr-screen-header-right">
              <button type="button" class="btn-secondary" id="kr-map-close">${esc(t('common.backToVillage'))}</button>
            </div>
          </header>

          <section class="kr-dq-panel kr-screen-section">
            <div class="map-track">${nodesHtml}</div>
          </section>
        </div>
      </div>
    `;

    container.querySelector('#kr-map-close')?.addEventListener('click', () => {
      audio.sfx('click');
      closeOverlay();
    });

    container.querySelectorAll('[data-map-travel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zId = btn.dataset.mapTravel;
        if (!isZoneUnlocked(zId, workingProfile.bossesDefeated)) return;
        audio.sfx('click');
        workingProfile = { ...workingProfile, currentZone: zId };
        saveProfile(workingProfile);
        toast(t('map.travelToast', { zone: t(`zone.${zId}.name`) }));
        if (typeof onSelectZone === 'function') {
          onSelectZone(zId, workingProfile);
        }
        render();
      });
    });

    container.querySelectorAll('[data-map-fight]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mid = btn.dataset.mapFight;
        if (!mid) return;
        audio.sfx('click');
        closed = true;
        document.removeEventListener('keydown', handleKeyDown);
        container.innerHTML = '';
        container.hidden = true;
        if (typeof onStartBattle === 'function') {
          onStartBattle(mid, workingProfile);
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
