// Standalone layout & 3D proportion inspector for arena-check.html.
// Supports ?monster=slime|golem|boss1&w=1280&h=800 (and w=375&h=812).
// Uses a same-origin self-iframe (?embed=1) sized to exact w x h so media queries and vh/vw are 100% real.

import { openBattle } from '../battle/battle-ui.js';
import { getLang, normalizeLang, setLang, t } from '../core/i18n.js';
import { preloadHeroVrm, preloadMonsterGlb } from '../three-d/arena.js';
import { analyzeLayoutOcclusion, evaluateArenaCheck } from '../three-d/arena-math.js';
import { selectAttackAnimationForJob } from '../three-d/hero-animator.js';

const VALID_MONSTERS = ['slime', 'golem', 'boss1'];
const VALID_LANGS = ['zh-TW', 'vi'];
const WEAPON_TO_JOB = {
  sword: 'swordsman',
  book: 'mage',
  bow: 'archer',
};
const VALID_WEAPONS = ['sword', 'book', 'bow'];
const PANEL_TARGETS = [
  { selector: '.stage-topbar', name: '回合／連擊列 (.stage-topbar)' },
  { selector: '#kr-enemy-hud', name: '魔物 HP 面板 (#kr-enemy-hud)' },
  { selector: '#kr-enemy-badges', name: '魔物階段／弱點標籤 (#kr-enemy-badges)' },
  { selector: '#kr-player-hud', name: '主角 HUD (#kr-player-hud)' },
  { selector: '#kr-battle-command-box', name: '戰鬥指令框 (.battle-command-box)' },
  { selector: '#kr-dodge-panel', name: '閃避面板 (#kr-dodge-panel)' },
];

const DEMO_PROFILE = {
  id: 'arena-check-demo',
  name: '檢驗勇者',
  hair: '#38bdf8',
  outfit: '#6366f1',
  job: 'swordsman',
  xp: 450,
  stats: { vocab: 80, grammar: 40, listening: 20, talk: 10 },
  hintScrolls: 3,
  bossesDefeated: [],
};

function parseParams() {
  const params = new URLSearchParams(window.location.search);
  const rawMonster = String(params.get('monster') || 'slime').trim().toLowerCase();
  const monster = VALID_MONSTERS.includes(rawMonster) ? rawMonster : 'slime';
  const w = Math.max(320, Math.min(2560, Math.round(Number(params.get('w')) || 1280)));
  const h = Math.max(480, Math.min(1600, Math.round(Number(params.get('h')) || 800)));
  const embed = params.get('embed') === '1';
  const rawMode = String(params.get('mode') || 'menu').trim().toLowerCase();
  const mode = rawMode === 'question' || rawMode === 'reorder' ? rawMode : 'menu';
  const lang = normalizeLang(params.get('lang')) || 'zh-TW';
  const rawWeapon = String(params.get('weapon') || 'sword').trim().toLowerCase();
  const weapon = VALID_WEAPONS.includes(rawWeapon) ? rawWeapon : 'sword';
  const closeup = params.get('closeup') === '1';
  return { monster, w, h, embed, mode, lang, weapon, closeup };
}

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

function isElementVisible(node) {
  if (!node || node.hidden) return false;
  const style = window.getComputedStyle(node);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) <= 0.01) {
    return false;
  }
  const rect = node.getBoundingClientRect();
  return rect.width > 0.5 && rect.height > 0.5;
}

function collectUiPanelsRelativeTo(originRect) {
  const panels = [];
  for (const target of PANEL_TARGETS) {
    const node = document.querySelector(target.selector);
    if (!isElementVisible(node)) continue;
    const r = node.getBoundingClientRect();
    panels.push({
      name: target.name,
      selector: target.selector,
      left: Number((r.left - originRect.left).toFixed(1)),
      top: Number((r.top - originRect.top).toFixed(1)),
      right: Number((r.right - originRect.left).toFixed(1)),
      bottom: Number((r.bottom - originRect.top).toFixed(1)),
      width: Number(r.width.toFixed(1)),
      height: Number(r.height.toFixed(1)),
    });
  }
  return panels;
}

async function runEmbedMode({ monster, mode, lang, weapon, closeup }) {
  setLang(lang, { persist: false });
  document.body.classList.add('is-embed-mode');
  const overlayRoot = document.getElementById('overlay-root');
  if (!overlayRoot) return;

  // Enable debug hook inside embed frame so we can read active arena handle safely
  window.__kr = window.__kr || {};

  const [vrm] = await Promise.all([
    preloadHeroVrm(),
    monster === 'boss1' || monster === 'slime' ? preloadMonsterGlb(monster) : Promise.resolve(null),
  ]);

  const job = WEAPON_TO_JOB[weapon] || 'swordsman';
  openBattle(monster, { ...DEMO_PROFILE, job, tutorialSeen: true, lang: getLang() }, {
    container: overlayRoot,
    heroVrm: vrm,
    skipTutorial: true,
    onEnd() {},
  });

  window.__setHandCloseup = (enabled) => {
    const active = Boolean(enabled);
    document.body.classList.toggle('is-hand-closeup', active);
    const arena = window.__kr?.battle?.getArena?.();
    if (arena && typeof arena.setHandCloseup === 'function') {
      return arena.setHandCloseup(active);
    }
    return false;
  };

  window.__playAttackDemo = async ({ crit = false, reducedMotion = false } = {}) => {
    const arena = window.__kr?.battle?.getArena?.();
    if (!arena) return false;
    const spec = selectAttackAnimationForJob(job, { reducedMotion });
    const animP = arena.animator.play(spec.actionName, {
      reducedMotion,
      durationSec: spec.durationSec,
    });
    if (spec.fxType === 'slashTrail') {
      await new Promise((r) => setTimeout(r, reducedMotion ? 30 : 90));
      await arena.spawnSwordSlashTrail({ crit, reducedMotion });
    } else if (spec.fxType === 'letterOrb') {
      await arena.spawnBookLettersGather({ word: 'MAGIC', crit, reducedMotion });
      await arena.launchProjectile({ crit, reducedMotion });
    } else {
      await new Promise((r) => setTimeout(r, spec.launchDelayMs));
      await arena.launchArrow({ crit, reducedMotion });
    }
    await Promise.all([animP, arena.monsterAnim('hit')]);
    return spec;
  };

  if (closeup) {
    setTimeout(() => {
      window.__setHandCloseup(true);
    }, 240);
  }

  if (mode === 'question') {
    await new Promise((r) => setTimeout(r, 200));
    const firstSkillBtn = overlayRoot.querySelector('.battle-skill-btn[data-skill-index="0"]');
    if (firstSkillBtn) firstSkillBtn.click();
  } else if (mode === 'reorder') {
    await new Promise((r) => setTimeout(r, 200));
    if (typeof window.__kr?.battle?.useSkill === 'function') {
      window.__kr.battle.useSkill(4);
    } else {
      const orderSkillBtn = overlayRoot.querySelector('.battle-skill-btn[data-skill-index="3"]');
      if (orderSkillBtn) orderSkillBtn.click();
    }
  }

  window.__selectCheckMode = (nextMode) => {
    if (nextMode === 'question') {
      const btn = overlayRoot.querySelector('.battle-skill-btn[data-skill-index="0"]');
      if (btn) btn.click();
    } else if (nextMode === 'reorder') {
      if (typeof window.__kr?.battle?.useSkill === 'function') {
        window.__kr.battle.useSkill(4);
      } else {
        const btn = overlayRoot.querySelector('.battle-skill-btn[data-skill-index="3"]');
        if (btn) btn.click();
      }
    }
  };

  window.__measureArenaCheck = () => {
    const arena = window.__kr?.battle?.getArena?.();
    const canvasHost = document.getElementById('kr-arena-canvas-host');
    if (!arena || typeof arena.getDebugMetrics !== 'function' || !canvasHost) {
      return null;
    }

    const hostRect = canvasHost.getBoundingClientRect();
    const metrics = arena.getDebugMetrics();
    const panels = collectUiPanelsRelativeTo(hostRect);
    const heroOcclusion = analyzeLayoutOcclusion(metrics.hero.screenRect, panels);
    const monsterOcclusion = analyzeLayoutOcclusion(metrics.monster.screenRect, panels);
    const verdict = evaluateArenaCheck({
      heroHeightM: metrics.hero.heightM,
      monsterHeightM: metrics.monster.heightM,
      monsterOverlapPct: monsterOcclusion.totalOverlapPct,
    });

    return {
      monster,
      lang: getLang(),
      viewport: {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
      },
      canvasOrigin: {
        left: Number(hostRect.left.toFixed(1)),
        top: Number(hostRect.top.toFixed(1)),
        width: Number(hostRect.width.toFixed(1)),
        height: Number(hostRect.height.toFixed(1)),
      },
      hero: {
        ...metrics.hero,
        occlusion: heroOcclusion,
      },
      monsterMetrics: {
        ...metrics.monster,
        occlusion: monsterOcclusion,
      },
      panels,
      verdict,
    };
  };
}

function buildUrl({ monster, w, h, mode, lang, weapon, closeup }) {
  const qs = new URLSearchParams({
    monster,
    w: String(w),
    h: String(h),
    mode,
    lang: lang || 'zh-TW',
    weapon: weapon || 'sword',
  });
  if (closeup) qs.set('closeup', '1');
  return `./arena-check.html?${qs.toString()}`;
}

function formatRect(rect) {
  if (!rect) return '—';
  return `x=${rect.left}..${rect.right}, y=${rect.top}..${rect.bottom} (${rect.width}×${rect.height})`;
}

function renderHostMode(cfg) {
  setLang(cfg.lang, { persist: false });
  const root = document.getElementById('ac-root');
  if (!root) return;
  root.hidden = false;
  root.textContent = '';

  let showBoxes = !cfg.closeup;
  let handCloseup = Boolean(cfg.closeup);
  let lastReport = null;

  const toolbar = el('header', 'ac-toolbar');
  const leftGroup = el('div', 'ac-toolbar-group');
  leftGroup.appendChild(el('span', 'ac-title', t('arenaCheck.title')));

  for (const mId of VALID_MONSTERS) {
    const link = el('a', `ac-btn${cfg.monster === mId ? ' is-active' : ''}`, mId);
    link.href = buildUrl({ ...cfg, monster: mId });
    leftGroup.appendChild(link);
  }

  for (const [pw, ph] of [
    [1280, 800],
    [375, 812],
  ]) {
    const active = cfg.w === pw && cfg.h === ph;
    const link = el('a', `ac-btn${active ? ' is-active' : ''}`, `${pw}×${ph}`);
    link.href = buildUrl({ ...cfg, w: pw, h: ph });
    leftGroup.appendChild(link);
  }

  for (const [mKey, label] of [
    ['menu', t('arenaCheck.stateMenu')],
    ['question', t('arenaCheck.stateFireball')],
    ['reorder', t('arenaCheck.stateReorder')],
  ]) {
    const link = el('a', `ac-btn${cfg.mode === mKey ? ' is-active' : ''}`, label);
    link.href = buildUrl({ ...cfg, mode: mKey });
    leftGroup.appendChild(link);
  }

  for (const [wKey, label] of [
    ['sword', t('arenaCheck.weaponSword')],
    ['book', t('arenaCheck.weaponBook')],
    ['bow', t('arenaCheck.weaponBow')],
  ]) {
    const link = el('a', `ac-btn${cfg.weapon === wKey ? ' is-active' : ''}`, label);
    link.href = buildUrl({ ...cfg, weapon: wKey });
    leftGroup.appendChild(link);
  }

  for (const lCode of VALID_LANGS) {
    const link = el('a', `ac-btn${cfg.lang === lCode ? ' is-active' : ''}`, lCode);
    link.href = buildUrl({ ...cfg, lang: lCode });
    leftGroup.appendChild(link);
  }

  const rightGroup = el('div', 'ac-toolbar-group');
  const attackDemoBtn = el('button', 'ac-btn', t('arenaCheck.demoAttack'));
  attackDemoBtn.type = 'button';
  attackDemoBtn.id = 'ac-demo-attack-btn';
  const closeupBtn = el(
    'button',
    `ac-btn${handCloseup ? ' is-active' : ''}`,
    t('arenaCheck.handCloseup'),
  );
  closeupBtn.type = 'button';
  closeupBtn.id = 'ac-hand-closeup-btn';
  const toggleBtn = el(
    'button',
    `ac-btn${showBoxes ? ' is-active' : ''}`,
    t('arenaCheck.toggleBoxes'),
  );
  toggleBtn.type = 'button';
  const refreshBtn = el('button', 'ac-btn', t('arenaCheck.refreshBtn'));
  refreshBtn.type = 'button';
  const exportBtn = el('button', 'ac-btn is-primary', t('arenaCheck.exportBtn'));
  exportBtn.type = 'button';
  rightGroup.append(attackDemoBtn, closeupBtn, toggleBtn, refreshBtn, exportBtn);

  toolbar.append(leftGroup, rightGroup);
  root.appendChild(toolbar);

  const layout = el('div', 'ac-layout');

  // Inspector summary panel
  const panel = el('section', 'ac-panel');
  const statusRow = el('div', 'ac-status-row');
  const statusInfo = el(
    'div',
    'ac-meta-note',
    `${cfg.monster} ｜ ${cfg.weapon} ｜ ${cfg.w}×${cfg.h} ｜ ${cfg.lang}`,
  );
  const verdictBadge = el('span', 'ac-verdict is-loading', t('arenaCheck.loading'));
  statusRow.append(statusInfo, verdictBadge);
  panel.appendChild(statusRow);

  const table = el('table', 'ac-table');
  const thead = el('thead');
  const headRow = el('tr');
  for (const hText of [
    t('arenaCheck.actorCol'),
    t('arenaCheck.realHeightCol'),
    t('arenaCheck.screenHeightCol'),
    t('arenaCheck.rectCol'),
    t('arenaCheck.overlapCol'),
  ]) {
    headRow.appendChild(el('th', '', hText));
  }
  thead.appendChild(headRow);
  const tbody = el('tbody');
  table.append(thead, tbody);
  panel.appendChild(table);

  const ratioNote = el('div', 'ac-meta-note', `${t('arenaCheck.ratioLabel')}：—`);
  const overflowNote = el('div', 'ac-meta-note', `${t('arenaCheck.overflowLabel')}：—`);
  const overlapHeader = el('div', 'ac-meta-note', t('arenaCheck.overlapTitle'));
  const overlapList = el('ul', 'ac-overlaps-list');
  const exportNotice = el('div', 'ac-meta-note', '');

  panel.append(ratioNote, overflowNote, overlapHeader, overlapList, exportNotice);
  layout.appendChild(panel);

  // Embedded exact-size stage frame
  const stageWrap = el('div', 'ac-stage-wrap');
  const iframeHost = el('div', 'ac-iframe-host');
  iframeHost.style.width = `${cfg.w}px`;
  iframeHost.style.height = `${cfg.h}px`;

  const iframe = el('iframe', 'ac-iframe');
  iframe.width = String(cfg.w);
  iframe.height = String(cfg.h);
  iframe.title = `${cfg.monster} ${cfg.w}x${cfg.h} (${cfg.lang})`;
  const embedQs = new URLSearchParams({
    embed: '1',
    monster: cfg.monster,
    w: String(cfg.w),
    h: String(cfg.h),
    mode: cfg.mode,
    lang: cfg.lang,
    weapon: cfg.weapon,
  });
  if (cfg.closeup) embedQs.set('closeup', '1');
  iframe.src = `./arena-check.html?${embedQs.toString()}`;

  const bboxOverlay = el('div', 'ac-bbox-overlay');
  iframeHost.append(iframe, bboxOverlay);
  stageWrap.appendChild(iframeHost);
  layout.appendChild(stageWrap);
  root.appendChild(layout);

  function drawOverlayBoxes(report) {
    bboxOverlay.textContent = '';
    if (!showBoxes || !report) return;
    const ox = report.canvasOrigin?.left || 0;
    const oy = report.canvasOrigin?.top || 0;

    const specs = [
      {
        cls: 'ac-bbox-rect is-hero',
        rect: report.hero.screenRect,
        label: `Hero ${report.hero.heightM}m / ${report.hero.screenHeightPx}px (遮 ${report.hero.occlusion.totalOverlapPct}%)`,
      },
      {
        cls: 'ac-bbox-rect is-monster',
        rect: report.monsterMetrics.screenRect,
        label: `${report.monster} ${report.monsterMetrics.heightM}m / ${report.monsterMetrics.screenHeightPx}px (遮 ${report.monsterMetrics.occlusion.totalOverlapPct}%)`,
      },
    ];

    for (const s of specs) {
      if (!s.rect || s.rect.width <= 0 || s.rect.height <= 0) continue;
      const box = el('div', s.cls);
      box.style.left = `${ox + s.rect.left}px`;
      box.style.top = `${oy + s.rect.top}px`;
      box.style.width = `${s.rect.width}px`;
      box.style.height = `${s.rect.height}px`;
      box.appendChild(el('span', 'ac-bbox-label', s.label));
      bboxOverlay.appendChild(box);
    }
  }

  function renderReport(report) {
    lastReport = report;
    window.__arenaCheckReport = report;

    verdictBadge.className = `ac-verdict ${report.verdict.pass ? 'is-pass' : 'is-fail'}`;
    verdictBadge.textContent = report.verdict.pass ? t('arenaCheck.pass') : t('arenaCheck.fail');

    tbody.textContent = '';
    const rows = [
      {
        actor: t('arenaCheck.heroLabel'),
        realH: `${report.hero.heightM} m`,
        screenH: `${report.hero.screenHeightPx} px`,
        rect: formatRect(report.hero.screenRect),
        overlap: `${report.hero.occlusion.totalOverlapPct}%`,
      },
      {
        actor: `${t('arenaCheck.monsterLabel')} (${report.monster}${report.monsterMetrics.isGlb ? ' · GLB' : ' · 3D'})`,
        realH: `${report.monsterMetrics.heightM} m`,
        screenH: `${report.monsterMetrics.screenHeightPx} px`,
        rect: formatRect(report.monsterMetrics.screenRect),
        overlap: `${report.monsterMetrics.occlusion.totalOverlapPct}%`,
      },
    ];
    for (const r of rows) {
      const tr = el('tr');
      tr.append(
        el('td', '', r.actor),
        el('td', '', r.realH),
        el('td', '', r.screenH),
        el('td', '', r.rect),
        el('td', '', r.overlap),
      );
      tbody.appendChild(tr);
    }

    ratioNote.textContent = `${t('arenaCheck.ratioLabel')}: ${report.verdict.heightRatio}× (0.50–1.40×: ${report.verdict.heightOk ? 'OK' : 'OUT'})`;
    overflowNote.textContent = `${t('arenaCheck.overflowLabel')}: scrollWidth=${report.viewport.scrollWidth} / innerWidth=${report.viewport.innerWidth} — ${report.viewport.horizontalOverflow ? t('arenaCheck.overflowBad') : t('arenaCheck.overflowOk')}`;

    overlapList.textContent = '';
    const items = [];
    for (const ov of report.hero.occlusion.overlaps) {
      items.push(`[Hero] ${ov.name}: ${ov.overlapPct}% (${ov.overlapPx} px²)`);
    }
    for (const ov of report.monsterMetrics.occlusion.overlaps) {
      items.push(`[Monster] ${ov.name}: ${ov.overlapPct}% (${ov.overlapPx} px²)`);
    }
    if (items.length === 0) {
      overlapList.appendChild(el('li', '', t('arenaCheck.noOverlap')));
    } else {
      for (const line of items) {
        overlapList.appendChild(el('li', '', line));
      }
    }

    drawOverlayBoxes(report);
  }

  function measureNow() {
    try {
      const fn = iframe.contentWindow?.__measureArenaCheck;
      if (typeof fn !== 'function') return false;
      const report = fn();
      if (!report) return false;
      renderReport(report);
      return true;
    } catch {
      return false;
    }
  }

  attackDemoBtn.addEventListener('click', () => {
    try {
      iframe.contentWindow?.__playAttackDemo?.({ crit: false });
    } catch {
      // Ignore if iframe not yet ready
    }
  });

  closeupBtn.addEventListener('click', () => {
    handCloseup = !handCloseup;
    closeupBtn.classList.toggle('is-active', handCloseup);
    if (handCloseup) {
      showBoxes = false;
      toggleBtn.classList.remove('is-active');
      bboxOverlay.textContent = '';
    }
    try {
      iframe.contentWindow?.__setHandCloseup?.(handCloseup);
    } catch {
      // Ignore if iframe not yet ready
    }
  });

  toggleBtn.addEventListener('click', () => {
    showBoxes = !showBoxes;
    toggleBtn.classList.toggle('is-active', showBoxes);
    drawOverlayBoxes(lastReport);
  });

  refreshBtn.addEventListener('click', () => {
    measureNow();
  });

  exportBtn.addEventListener('click', () => {
    measureNow();
    if (!lastReport) return;
    console.log('[arena-check]', JSON.stringify(lastReport, null, 2));
    exportNotice.textContent = t('arenaCheck.exportedMsg');
  });

  let pollAttempts = 0;
  const pollTimer = setInterval(() => {
    pollAttempts += 1;
    const ok = measureNow();
    if (ok && pollAttempts >= 6) {
      clearInterval(pollTimer);
    } else if (pollAttempts >= 40) {
      clearInterval(pollTimer);
    }
  }, 300);

  iframe.addEventListener('load', () => {
    setTimeout(measureNow, 450);
    setTimeout(measureNow, 1200);
  });
}

const cfg = parseParams();
if (cfg.embed) {
  runEmbedMode(cfg);
} else {
  renderHostMode(cfg);
}
