// Battle overlay UI: JRPG turn-based 16:9 stage, command box, meaning / order / boss dialogue combat,
// hints, floating damage, CSS class-driven animations, mentor fallback, keyboard 1-4 shortcuts, and result summary.

import { BOSS_DIALOGUES } from '../../data/dialogues.js';
import { getMonster } from '../../data/monsters.js';
import { audio } from '../core/audio.js';
import { recordMonsterSeen, recordMonsterWin } from '../core/bestiary.js';
import { gameCards, loadCards } from '../core/data.js';
import {
  cardExampleTranslation,
  cardMeaning,
  formatRank,
  getLang,
  monsterName,
  t,
  topicName,
} from '../core/i18n.js';
import { saveProfile } from '../core/profile.js';
import { applyBossClear, applyResult, levelOf, rankOf, xpForLevel } from '../core/progression.js';
import { getAttempts, getCardStat, getCardStats, recordAttempt } from '../core/storage.js';
import { getZoneForMonster } from '../core/zones.js';
import { getTtsAvailability, speak, stopSpeaking } from '../core/tts.js';
import { toast } from '../core/ui.js';
import { renderChibiSvg } from '../screens/title.js';
import { createArena } from '../three-d/arena.js';
import { ARENA_FX_CONFIG, buildTurnSequence } from '../three-d/arena-math.js';
import { selectAttackAnimationForJob } from '../three-d/hero-animator.js';
import {
  answer,
  computeMonsterMaxHp,
  counterDamageFor,
  createBattle,
  dodgeLimitMsFor,
  isBossPhase2,
} from './engine.js';
import { TOPIC_META, runeDamageMultiplier } from './runes.js';
import { pickAdaptiveCard } from './srs.js';
import { createTutorialState, markTutorialSeen, resolveTutorialMode } from './tutorial.js';
import {
  CLITE_TELEGRAPH_MS,
  createCliteDodge,
  isCliteEnabled,
  normalizeDodgeKey,
} from './clite.js';
import {
  isAnswerCorrect,
  judgeDodge,
  makeListenQuestion,
  makeMeaningQuestion,
  makeOrderQuestion,
  makeSpellQuestion,
  makeTalkQuestion,
  pickDodgeQuestion,
  pickQuestionCard,
  resolveSkillSlot,
  summarizeReviewedWords,
} from './questions.js';

const SKILL_BY_TYPE = {
  meaning: 'vocab',
  spell: 'vocab',
  listen: 'listening',
  order: 'grammar',
  talk: 'talk',
};

function getBattleSkills() {
  return [
    {
      id: 'fireball',
      name: t('battle.skill.fireball'),
      desc: t('battle.skill.fireball.desc'),
      questionType: 'meaning',
      skillMult: 1,
    },
    {
      id: 'spellslash',
      name: t('battle.skill.spellslash'),
      desc: t('battle.skill.spellslash.desc'),
      questionType: 'spell',
      skillMult: 2,
    },
    {
      id: 'listen',
      name: t('battle.skill.listen'),
      desc: t('battle.skill.listen.desc'),
      questionType: 'listen',
      skillMult: 1,
    },
    {
      id: 'order',
      name: t('battle.skill.order'),
      desc: t('battle.skill.order.desc'),
      questionType: 'order',
      skillMult: 1,
    },
  ];
}

// Art asset configuration: only real monster IDs defined in data/monsters.js.
// Missing images automatically fall back to CSS placeholder cards with the existing SVG art.
const HERO_ART = './assets/art/hero.png';
const HERO_PORTRAIT_ART = './assets/art/hero-portrait.png';
const HERO_VICTORY_ART = './assets/art/hero-victory.png';
const HERO_CUTIN_ART = './assets/art/hero-cutin.png';

const STAGE_BG_ART = {
  town: './assets/art/bg-town.jpg',
  forest: './assets/art/bg-forest.jpg',
};

const MONSTER_ART_MAP = {
  slime: {
    sprite: './assets/art/slime.png',
    bg: STAGE_BG_ART.town,
    theme: 'town',
  },
  golem: {
    sprite: './assets/art/golem.png',
    bg: STAGE_BG_ART.forest,
    theme: 'forest',
  },
  boss1: {
    sprite: './assets/art/boss.png',
    bg: STAGE_BG_ART.forest,
    theme: 'boss',
  },
};

const DEFAULT_MONSTER_ART = {
  sprite: '',
  bg: STAGE_BG_ART.town,
  theme: 'town',
};

const MP_STEP_MAX = 4;

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

function renderMonsterSvg(monsterId) {
  const id = String(monsterId || '');
  if (id.includes('golem')) {
    return `
      <svg class="monster-svg" viewBox="0 0 96 96" aria-hidden="true">
        <polygon points="24,78 16,42 32,20 64,20 80,42 72,78" fill="#5b677d" stroke="#0b1120" stroke-width="3.5" stroke-linejoin="round" />
        <polygon points="32,28 64,28 70,46 62,70 34,70 26,46" fill="#7c8aa3" stroke="#0b1120" stroke-width="2.5" stroke-linejoin="round" />
        <circle cx="48" cy="48" r="10" fill="#38bdf8" stroke="#0b1120" stroke-width="2.5" />
        <circle cx="48" cy="48" r="4.5" fill="#e0f2fe" />
        <rect x="33" y="34" width="9" height="4" rx="2" fill="#f5b942" />
        <rect x="54" y="34" width="9" height="4" rx="2" fill="#f5b942" />
      </svg>
    `;
  }
  if (id.includes('boss')) {
    return `
      <svg class="monster-svg" viewBox="0 0 96 96" aria-hidden="true">
        <path d="M20 84 L28 34 Q48 10 68 34 L76 84 Z" fill="#3b1d5a" stroke="#0b1120" stroke-width="3.5" stroke-linejoin="round" />
        <path d="M32 42 Q48 22 64 42 Q48 56 32 42 Z" fill="#120b24" stroke="#f5b942" stroke-width="2.2" />
        <circle cx="41" cy="41" r="3.5" fill="#f87171" />
        <circle cx="55" cy="41" r="3.5" fill="#f87171" />
        <circle cx="48" cy="64" r="9" fill="none" stroke="#a78bfa" stroke-width="2.5" stroke-dasharray="4 3" />
        <polygon points="48,57 53,64 48,71 43,64" fill="#f5b942" />
      </svg>
    `;
  }
  return `
    <svg class="monster-svg" viewBox="0 0 96 96" aria-hidden="true">
      <path d="M16 66 C16 34, 32 22, 48 22 C64 22, 80 34, 80 66 C80 78, 66 82, 48 82 C30 82, 16 78, 16 66 Z" fill="#38bdf8" stroke="#0b1120" stroke-width="3.5" />
      <ellipse cx="36" cy="38" rx="10" ry="6" fill="rgba(255,255,255,0.45)" transform="rotate(-18 36 38)" />
      <circle cx="38" cy="54" r="4.2" fill="#0f172a" />
      <circle cx="58" cy="54" r="4.2" fill="#0f172a" />
      <circle cx="39.5" cy="52.5" r="1.4" fill="#ffffff" />
      <circle cx="59.5" cy="52.5" r="1.4" fill="#ffffff" />
      <path d="M43 64 Q48 69 53 64" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round" />
    </svg>
  `;
}

function maskWordInExample(example, word) {
  if (!example || !word) return example || '';
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b${escaped}(?:s|es|ed|ing)?\\b`, 'gi');
  return example.replace(re, '____');
}

function buildFallbackExplanation({ question, card, givenCard, given }) {
  const lang = getLang();
  if ((question.type === 'meaning' || question.type === 'spell' || question.type === 'listen') && card) {
    if (givenCard) {
      return t('battle.fallbackWordWithGiven', {
        word: card.word,
        meaning: cardMeaning(card, lang),
        givenWord: givenCard.word,
        givenMeaning: cardMeaning(givenCard, lang),
      });
    }
    return t('battle.fallbackWord', {
      word: card.word,
      meaning: cardMeaning(card, lang),
      given,
    });
  }
  if (question.type === 'order' && card) {
    const trans = cardExampleTranslation(card, lang);
    const transPart = trans ? ` (${trans})` : '';
    const givenPart = given ? t('battle.fallbackOrderGiven', { given }) : '';
    return t('battle.fallbackOrder', {
      example: card.example,
      transPart,
      givenPart,
    });
  }
  if (question.type === 'talk') {
    const match = BOSS_DIALOGUES.find((d) => d.taunt === question.taunt);
    const tauntTrans = lang === 'vi' ? match?.tauntVi || match?.tauntZh : match?.tauntZh;
    const tauntPart = tauntTrans ? t('battle.fallbackTalkTaunt', { taunt: tauntTrans }) : '';
    return t('battle.fallbackTalk', { answer: question.answer, tauntPart });
  }
  return t('battle.fallbackGeneric', { answer: question.answer });
}

function currentQuestionConfig(monster, state) {
  if (monster.isBoss && monster.phases?.[state.phase]) {
    const phaseDef = monster.phases[state.phase];
    const phaseNameKey = `monster.${monster.id}.phase${state.phase}`;
    const localizedPhaseName =
      t(phaseNameKey) !== phaseNameKey ? t(phaseNameKey) : phaseDef.name || '';
    const weakKey = `monster.${monster.id}.weaknessP${state.phase}`;
    const localizedWeak =
      phaseDef.weaknessLabel && t(weakKey) !== weakKey ? t(weakKey) : phaseDef.weaknessLabel || '';
    return {
      questionType: phaseDef.questionType,
      timeLimitMs: Number(phaseDef.timeLimitMs) || 0,
      phaseName: localizedPhaseName,
      weaknessLabel: localizedWeak,
    };
  }
  return {
    questionType: monster.questionTypes?.[0] || 'meaning',
    timeLimitMs: Number(monster.timeLimitMs) || 0,
    phaseName: '',
    weaknessLabel: '',
  };
}

function updateDebugBattleHook(payload) {
  if (typeof window !== 'undefined' && window.__kr && typeof window.__kr === 'object') {
    window.__kr.battle = payload;
  }
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable);
}

function mpStepsForStreak(streak) {
  const safe = Math.max(0, Math.floor(Number(streak) || 0));
  if (safe === 0) return 0;
  return ((safe - 1) % MP_STEP_MAX) + 1;
}

export function openBattle(monsterId, profile, options = {}) {
  const {
    onEnd,
    onExplain,
    onResultScreen,
    heroVrm = null,
    heroVrmPromise = null,
    container = typeof document !== 'undefined' ? document.getElementById('overlay-root') : null,
    rng = Math.random,
    customPool = null,
    dueOnly = false,
    skipTutorial = false,
    bannerText = '',
    persistStorage = true,
  } = options;

  const monster = getMonster(monsterId);
  if (!monster) {
    toast(t('battle.unknownMonster'));
    return null;
  }
  if (!container) {
    return null;
  }

  const displayMonsterName = monsterName(monster);
  const battleSkills = getBattleSkills();
  const artConfig = MONSTER_ART_MAP[monster.id] || DEFAULT_MONSTER_ART;

  let workingProfile = recordMonsterSeen(
    {
      ...profile,
      stats: { ...(profile?.stats || { vocab: 0, grammar: 0, listening: 0, talk: 0 }) },
      bossesDefeated: Array.isArray(profile?.bossesDefeated) ? [...profile.bossesDefeated] : [],
    },
    monster.id,
  );
  const shouldPersistProfile =
    persistStorage !== false && !profile?.isArenaCheck && !profile?.isTestHero && !profile?.isGuest;
  function persistWorkingProfile() {
    if (shouldPersistProfile) {
      saveProfile(workingProfile);
    }
  }
  persistWorkingProfile();

  const startXp = Math.max(0, Number(workingProfile.xp) || 0);
  const startLevel = levelOf(workingProfile.xp);
  const startRank = rankOf(workingProfile.xp, workingProfile.bossesDefeated);

  const allCards = Array.isArray(customPool) && customPool.length > 0 ? customPool : loadCards(workingProfile.id);
  const officialCards = Array.isArray(customPool) && customPool.length > 0 ? customPool : loadCards();

  const battleMaxHp = computeMonsterMaxHp({
    targetTurns: monster.targetTurns || (monster.isBoss ? 10 : 5),
    playerLevel: startLevel,
  });
  let battleState = createBattle({ ...monster, maxHp: battleMaxHp }, 100);
  let totalGainedXp = 0;
  let didLevelUp = false;
  let didRankUp = false;
  let bossClearReward = null;
  let lastCardId = null;
  let lastDodgeCardId = null;
  const reviewedWordEntries = [];

  let currentQuestion = null;
  let currentCard = null;
  let currentTimeLimitMs = 0;
  let questionStartAt = 0;
  let hintLevel = 0;
  let eliminatedTalkIndex = -1;
  let placedOrderIndices = [];
  let selectedOrderBankIndex = 0;
  let selectedOptionIndex = 0;
  let isSkillMenuPhase = false;
  let selectedSkillIndex = 0;
  let activeSkill = battleSkills[0];
  let isResolved = false;
  let isTutorialOpen = false;
  let tutorialState = createTutorialState(resolveTutorialMode(workingProfile, { skipTutorial }));
  let debugForceNextCrit = false;
  let confirmRetreat = false;
  let retreatArmedAt = 0;
  let hintLocked = false;
  let inputUnlockedAt = 0;
  let feedbackUnlockedAt = 0;
  let closed = false;
  let resultShown = false;
  let transitioningToResult = false;
  let endVisualsPlayed = false;
  let isAnimating = false;
  let isDodgePhase = false;
  let isCliteDodgePhase = false;
  let currentDodge = null;
  let dodgeStartAt = 0;
  let dodgeResolveFn = null;
  let cliteResolveFn = null;
  const cliteModeEnabled =
    typeof window !== 'undefined' && isCliteEnabled(window.location?.search || '');
  let keyListenerAttached = false;
  let resultKeyHandler = null;
  let arenaHandle = null;
  let fallbackArtLoaded = false;
  const deferred2dImages = [];
  const pendingDelayResolvers = new Set();

  const HINT_COOLDOWN_MS = 350;
  const RETREAT_ARM_MS = 450;
  const NEW_QUESTION_GUARD_MS = 280;
  const DODGE_LIMIT_MS = ARENA_FX_CONFIG.dodgeLimitMs;

  let timerInterval = null;
  let dodgeTimerInterval = null;
  const pendingTimers = new Set();

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      if (!closed) fn();
    }, ms);
    pendingTimers.add(id);
    return id;
  }

  function clearAllTimers() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (dodgeTimerInterval) {
      clearInterval(dodgeTimerInterval);
      dodgeTimerInterval = null;
    }
    isDodgePhase = false;
    isCliteDodgePhase = false;
    currentDodge = null;
    dodgeResolveFn = null;
    cliteResolveFn = null;
    for (const id of pendingTimers) {
      clearTimeout(id);
    }
    pendingTimers.clear();
    for (const resolveFn of Array.from(pendingDelayResolvers)) {
      resolveFn();
    }
    pendingDelayResolvers.clear();
  }

  function waitMs(ms) {
    if (closed || ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const finish = () => {
        pendingDelayResolvers.delete(finish);
        resolve();
      };
      pendingDelayResolvers.add(finish);
      schedule(finish, ms);
    });
  }

  function setInputsLocked(locked) {
    isAnimating = Boolean(locked);
    const hintBtn = container.querySelector('#kr-hint-btn');
    const retreatBtn = container.querySelector('#kr-retreat-btn');
    const retreatBar = container.querySelector('#kr-retreat-confirm');
    const retreatOk = container.querySelector('#kr-retreat-ok');
    const nextBtn = container.querySelector('#kr-feedback-next');

    if (isAnimating) {
      if (hintBtn) hintBtn.disabled = true;
      if (retreatBtn) retreatBtn.disabled = true;
      if (retreatBar) retreatBar.hidden = true;
      if (retreatOk) retreatOk.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
      confirmRetreat = false;
      container
        .querySelectorAll(
          '.battle-option-btn, .battle-skill-btn, .order-chip, #kr-order-clear, #kr-order-submit, #kr-spell-input, #kr-spell-submit',
        )
        .forEach((btn) => {
          btn.disabled = true;
        });
    } else {
      const battleEnded = battleState.status === 'win' || battleState.status === 'lose';
      if (retreatBtn) retreatBtn.disabled = battleEnded;
      if (nextBtn) nextBtn.disabled = transitioningToResult;
      syncHintButton();
      if (isResolved && !transitioningToResult && !resultShown && nextBtn && !nextBtn.disabled) {
        feedbackUnlockedAt = performance.now() + 80;
        schedule(focusFeedbackNextBtn, 20);
      }
    }
  }

  function focusFeedbackNextBtn() {
    if (closed || resultShown || transitioningToResult || isAnimating || !isResolved) return;
    const nextBtn = container.querySelector('#kr-feedback-next');
    if (nextBtn && !nextBtn.disabled && typeof nextBtn.focus === 'function') {
      nextBtn.focus();
    }
  }

  function handleKeyDown(e) {
    if (closed || resultShown) return;
    if (isTutorialOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissTutorial();
      }
      return;
    }
    if (e.isComposing || e.keyCode === 229) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;

    if (isDodgePhase) {
      if (e.repeat) return;
      if (isCliteDodgePhase && typeof cliteResolveFn === 'function') {
        const dir = normalizeDodgeKey(e.key);
        if (dir) {
          e.preventDefault();
          cliteResolveFn(dir);
        }
        return;
      }
      if (typeof dodgeResolveFn !== 'function') return;
      const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';
      if (key === 'y' || key === '1') {
        e.preventDefault();
        dodgeResolveFn(true);
      } else if (key === 'n' || key === '2') {
        e.preventDefault();
        dodgeResolveFn(false);
      }
      return;
    }

    if (isSkillMenuPhase) {
      if (isAnimating || confirmRetreat) return;
      if (performance.now() < inputUnlockedAt) return;
      const skillBtns = Array.from(container.querySelectorAll('.battle-skill-btn')).filter(
        (b) => !b.disabled,
      );
      if (skillBtns.length === 0) return;
      const count = skillBtns.length;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedSkill((selectedSkillIndex + 1) % count);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedSkill((selectedSkillIndex - 1 + count) % count);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedSkill((selectedSkillIndex + 2) % count);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedSkill((selectedSkillIndex - 2 + count) % count);
        return;
      }
      if (e.key === 'Enter') {
        const chosen = skillBtns[selectedSkillIndex] || skillBtns[0];
        if (chosen && !chosen.disabled) {
          e.preventDefault();
          chosen.click();
        }
        return;
      }
      const sIdx = Number(e.key) - 1;
      if (Number.isInteger(sIdx) && sIdx >= 0 && sIdx < skillBtns.length) {
        e.preventDefault();
        setSelectedSkill(sIdx);
        skillBtns[sIdx].click();
      }
      return;
    }

    if (isResolved && !isAnimating && !confirmRetreat && !transitioningToResult) {
      if (e.key === 'Enter' && !e.repeat && performance.now() >= feedbackUnlockedAt) {
        const nextBtn = container.querySelector('#kr-feedback-next');
        if (nextBtn && !nextBtn.disabled) {
          e.preventDefault();
          nextBtn.click();
        }
      }
      return;
    }

    if (isResolved || isAnimating || confirmRetreat || !currentQuestion) return;
    if (performance.now() < inputUnlockedAt) return;

    if (currentQuestion.type === 'order') {
      const tokensLen = currentQuestion.tokens.length;
      const unused = [];
      for (let i = 0; i < tokensLen; i += 1) {
        if (!placedOrderIndices.includes(i)) unused.push(i);
      }

      if (e.key === 'Backspace') {
        if (placedOrderIndices.length > 0) {
          e.preventDefault();
          audio.sfx('click');
          const removedIdx = placedOrderIndices.pop();
          selectedOrderBankIndex = removedIdx;
          renderOrderControls();
        }
        return;
      }
      if (e.key === 'Escape' || e.key === 'Delete') {
        if (placedOrderIndices.length > 0) {
          e.preventDefault();
          audio.sfx('click');
          placedOrderIndices = [];
          selectedOrderBankIndex = 0;
          renderOrderControls();
        }
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        if (unused.length > 0) {
          e.preventDefault();
          const curPos = unused.indexOf(selectedOrderBankIndex);
          selectedOrderBankIndex = unused[(curPos + 1) % unused.length];
          renderOrderControls();
        }
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        if (unused.length > 0) {
          e.preventDefault();
          const curPos = unused.indexOf(selectedOrderBankIndex);
          const nextPos = curPos <= 0 ? unused.length - 1 : curPos - 1;
          selectedOrderBankIndex = unused[nextPos];
          renderOrderControls();
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (placedOrderIndices.length === tokensLen) {
          const submitBtn = container.querySelector('#kr-order-submit');
          if (submitBtn && !submitBtn.disabled) submitBtn.click();
        } else if (unused.length > 0) {
          const pickIdx = unused.includes(selectedOrderBankIndex)
            ? selectedOrderBankIndex
            : unused[0];
          audio.sfx('click');
          placedOrderIndices.push(pickIdx);
          renderOrderControls();
        }
        return;
      }
      if (e.key === ' ') {
        if (unused.length > 0) {
          e.preventDefault();
          const pickIdx = unused.includes(selectedOrderBankIndex)
            ? selectedOrderBankIndex
            : unused[0];
          audio.sfx('click');
          placedOrderIndices.push(pickIdx);
          renderOrderControls();
        }
        return;
      }
      const keyNum = e.key === '0' ? 9 : Number(e.key) - 1;
      if (
        Number.isInteger(keyNum) &&
        keyNum >= 0 &&
        keyNum < tokensLen &&
        !placedOrderIndices.includes(keyNum)
      ) {
        e.preventDefault();
        audio.sfx('click');
        placedOrderIndices.push(keyNum);
        renderOrderControls();
      }
      return;
    }

    if (
      currentQuestion.type !== 'meaning' &&
      currentQuestion.type !== 'talk' &&
      currentQuestion.type !== 'listen'
    ) {
      return;
    }

    const optionBtns = Array.from(container.querySelectorAll('.battle-option-btn')).filter(
      (b) => !b.disabled,
    );
    if (optionBtns.length > 0) {
      const isGrid = currentQuestion.type === 'meaning' || currentQuestion.type === 'listen';
      const cols = isGrid ? 2 : 1;
      const count = optionBtns.length;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedOption((selectedOptionIndex + 1) % count);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedOption((selectedOptionIndex - 1 + count) % count);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedOption((selectedOptionIndex + cols) % count);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedOption((selectedOptionIndex - cols + count) % count);
        return;
      }
      if (e.key === 'Enter') {
        const chosen = optionBtns[selectedOptionIndex] || optionBtns[0];
        if (chosen && !chosen.disabled) {
          e.preventDefault();
          chosen.click();
        }
        return;
      }
    }

    const idx = Number(e.key) - 1;
    if (!Number.isInteger(idx) || idx < 0 || idx > 3) return;

    const selector =
      currentQuestion.type === 'meaning' || currentQuestion.type === 'listen'
        ? `.battle-option-btn[data-option-index="${idx}"]`
        : `.battle-option-btn[data-talk-index="${idx}"]`;
    const btn = container.querySelector(selector);
    if (!btn || btn.disabled) return;

    e.preventDefault();
    setSelectedOption(idx);
    btn.click();
  }

  function attachKeyListener() {
    if (keyListenerAttached || typeof window === 'undefined') return;
    window.addEventListener('keydown', handleKeyDown);
    keyListenerAttached = true;
  }

  function detachKeyListener() {
    if (!keyListenerAttached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', handleKeyDown);
    keyListenerAttached = false;
  }

  function setSelectedOption(idx) {
    const btns = Array.from(container.querySelectorAll('.battle-option-btn'));
    if (btns.length === 0) return;
    const clamped = Math.max(0, Math.min(btns.length - 1, idx));
    selectedOptionIndex = clamped;
    btns.forEach((btn, i) => {
      const active = i === clamped && !btn.disabled;
      btn.classList.toggle('is-selected', active);
    });
  }

  function setSelectedSkill(idx) {
    const btns = Array.from(container.querySelectorAll('.battle-skill-btn'));
    if (btns.length === 0) return;
    const clamped = Math.max(0, Math.min(btns.length - 1, idx));
    selectedSkillIndex = clamped;
    btns.forEach((btn, i) => {
      const active = i === clamped && !btn.disabled;
      btn.classList.toggle('is-selected', active);
    });
  }

  function setNarration(text) {
    const elNode = container.querySelector('#kr-battle-narration');
    if (!elNode) return;
    if (text) {
      elNode.textContent = text;
      elNode.hidden = false;
    } else {
      elNode.textContent = '';
      elNode.hidden = true;
    }
  }

  function setAnimUiHidden(hidden) {
    const overlayEl = container.querySelector('#kr-battle-overlay');
    if (overlayEl) {
      overlayEl.classList.toggle('is-anim-narration', Boolean(hidden));
    }
  }

  function playCritCutIn(reduced = prefersReducedMotion()) {
    const layer = container.querySelector('#kr-stage-cutin');
    const duration = reduced ? ARENA_FX_CONFIG.cutInReducedMs : ARENA_FX_CONFIG.cutInDurationMs;
    if (!layer || closed) return waitMs(duration);

    layer.hidden = false;
    layer.classList.remove('is-active', 'is-reduced');
    void layer.offsetWidth;
    layer.classList.add(reduced ? 'is-reduced' : 'is-active');

    return waitMs(duration).then(() => {
      if (!closed && layer) {
        layer.classList.remove('is-active', 'is-reduced');
        layer.hidden = true;
      }
    });
  }

  function triggerAnimClass(node, className, durationMs) {
    if (!node) return;
    node.classList.remove(className);
    void node.offsetWidth;
    node.classList.add(className);
    if (durationMs > 0) {
      schedule(() => {
        node.classList.remove(className);
      }, durationMs);
    }
  }

  function load2dFallbackArt() {
    if (closed || resultShown || arenaHandle || fallbackArtLoaded) return;
    fallbackArtLoaded = true;
    for (const entry of deferred2dImages) {
      if (!entry.img.src && entry.src) {
        entry.img.src = entry.src;
      }
    }
  }

  function disposeArena() {
    if (arenaHandle) {
      try {
        arenaHandle.dispose();
      } catch {
        // Ignore cleanup errors during teardown.
      }
      arenaHandle = null;
    }
    const arenaEl = container.querySelector('#kr-battle-arena');
    if (arenaEl) {
      arenaEl.classList.remove('is-3d-active');
    }
    const overlayEl = container.querySelector('#kr-battle-overlay');
    if (overlayEl) {
      overlayEl.classList.remove('is-3d-active');
    }
  }

  function mountArena3d(vrm) {
    if (closed || resultShown || arenaHandle || !vrm) return false;
    const arenaEl = container.querySelector('#kr-battle-arena');
    const overlayEl = container.querySelector('#kr-battle-overlay');
    const host = container.querySelector('#kr-arena-canvas-host');
    if (!arenaEl || !host) return false;

    try {
      const zone = getZoneForMonster(monster.id);
      const handle = createArena(host, {
        heroVrm: vrm,
        heroJob: workingProfile.job,
        zoneTheme: zone?.arenaTheme || null,
      });
      handle.setMonster(monster.id);
      arenaHandle = handle;
      arenaEl.classList.add('is-3d-active');
      if (overlayEl) overlayEl.classList.add('is-3d-active');
      return true;
    } catch (err) {
      console.warn('[battle-ui] 3D arena unavailable, keeping 2D stage fallback:', err);
      host.textContent = '';
      arenaEl.classList.remove('is-3d-active');
      if (overlayEl) overlayEl.classList.remove('is-3d-active');
      arenaHandle = null;
      return false;
    }
  }

  async function endBattleVisuals(outcome) {
    if (closed || !arenaHandle || endVisualsPlayed) return outcome;
    endVisualsPlayed = true;
    const reduced = prefersReducedMotion();
    if (outcome === 'win') {
      await arenaHandle.monsterAnim('die');
      if (closed || !arenaHandle) return outcome;
      await arenaHandle.animator.play('victory');
      if (!reduced && !closed) {
        await waitMs(120);
      }
    } else if (outcome === 'lose') {
      await arenaHandle.animator.play('defeat');
      if (!reduced && !closed) {
        await waitMs(180);
      }
    }
    return outcome;
  }

  function detachResultKeyListener() {
    if (resultKeyHandler && typeof window !== 'undefined') {
      window.removeEventListener('keydown', resultKeyHandler);
      resultKeyHandler = null;
    }
  }

  async function transitionToResultScreen() {
    if (closed || resultShown || transitioningToResult) return;
    transitioningToResult = true;
    setInputsLocked(true);
    setAnimUiHidden(true);
    clearAllTimers();
    detachKeyListener();
    try {
      await endBattleVisuals(battleState.status);
    } catch {
      // Never block result summary if visual animation fails.
    }
    if (closed || resultShown) return;
    disposeArena();
    if (typeof onResultScreen === 'function') {
      onResultScreen();
    }
    renderResultScreen();
  }

  function closeOverlay(outcome, { rematch = false } = {}) {
    if (closed) return;
    closed = true;
    clearAllTimers();
    detachKeyListener();
    detachResultKeyListener();
    disposeArena();
    stopSpeaking();
    updateDebugBattleHook(null);

    container.textContent = '';
    container.hidden = true;

    if (typeof onEnd === 'function') {
      onEnd({
        outcome,
        rematch: Boolean(rematch),
        monsterId: monster.id,
        profile: workingProfile,
        gainedXp: totalGainedXp,
        levelUp: didLevelUp,
        rankUp: didRankUp,
        battleState,
        reviewedWords: summarizeReviewedWords(reviewedWordEntries),
      });
    }
  }

  function pickNextAdaptiveCard(pool, opts) {
    const cardStats = getCardStats(workingProfile.id);
    const attempts = getAttempts(workingProfile.id);
    return pickAdaptiveCard(pool, {
      ...opts,
      prioritizeTopic: isBossPhase2(battleState) && monster.weakTopic ? monster.weakTopic : null,
      cardStats,
      attempts,
      equippedRunes: workingProfile.equippedRunes || [],
      lastCardId,
      nowMs: Date.now(),
      rng,
      dueOnly,
    });
  }

  function buildNextQuestion(forcedType = null) {
    const cfg = currentQuestionConfig(monster, battleState);
    const questionType = forcedType || cfg.questionType;
    const defaultTimedLimit = cfg.timeLimitMs > 0 ? cfg.timeLimitMs : monster.timeLimitMs || 8000;
    currentTimeLimitMs =
      questionType === 'meaning' || questionType === 'listen' ? defaultTimedLimit : 0;
    hintLevel = 0;
    eliminatedTalkIndex = -1;
    placedOrderIndices = [];
    isResolved = false;
    confirmRetreat = false;
    retreatArmedAt = 0;
    hintLocked = false;

    const lang = getLang();
    if (questionType === 'meaning') {
      const picked = pickNextAdaptiveCard(allCards, {
        topic: monster.topic,
        topics: monster.topics,
      });
      currentCard = picked.card;
      lastCardId = currentCard.id;
      currentQuestion = makeMeaningQuestion(
        currentCard,
        allCards,
        rng,
        lang,
        picked.adaptive.distractorMode,
      );
    } else if (questionType === 'spell') {
      const picked = pickNextAdaptiveCard(allCards, {
        topic: monster.topic,
        topics: monster.topics,
      });
      currentCard = picked.card;
      lastCardId = currentCard.id;
      currentQuestion = makeSpellQuestion(currentCard, lang);
    } else if (questionType === 'listen') {
      const picked = pickNextAdaptiveCard(allCards, {
        topic: monster.topic,
        topics: monster.topics,
      });
      currentCard = picked.card;
      lastCardId = currentCard.id;
      currentQuestion = makeListenQuestion(
        currentCard,
        allCards,
        rng,
        lang,
        picked.adaptive.distractorMode,
      );
    } else if (questionType === 'order') {
      const picked = pickNextAdaptiveCard(officialCards, {
        topic: monster.topic,
        topics: monster.topics,
        requireExample: true,
      });
      currentCard = picked.card;
      lastCardId = currentCard.id;
      currentQuestion = makeOrderQuestion(currentCard, rng);
    } else {
      currentCard = null;
      currentQuestion = makeTalkQuestion(rng);
    }

    questionStartAt = performance.now();

    updateDebugBattleHook({
      getState: () => ({ ...battleState }),
      getQuestion: () => (currentQuestion ? { ...currentQuestion } : null),
      getCard: () => (currentCard ? { ...currentCard } : null),
      getDodge: () => (currentDodge ? { ...currentDodge } : null),
      getMonster: () => ({ ...monster }),
      getArena: () => arenaHandle,
      getSkill: () => (activeSkill ? { ...activeSkill } : null),
      forceCrit: triggerDebugForceCrit,
      useSkill: triggerDebugUseSkill,
      triggerBossPhase2: triggerDebugBossPhase2,
    });
  }

  function triggerDebugBossPhase2() {
    if (!monster.isBoss || closed || resultShown) return false;
    const targetHp = Math.max(1, Math.floor(battleState.enemyMaxHp * 0.45));
    battleState = {
      ...battleState,
      enemyHp: Math.min(battleState.enemyHp, targetHp),
      bossPhase2: true,
    };
    activateBossPhase2Visuals();
    syncStageHud();
    return {
      enemyHp: battleState.enemyHp,
      bossPhase2: true,
      counterDamage: counterDamageFor(battleState),
      dodgeLimitMs: dodgeLimitMsFor(battleState),
      weakTopic: monster.weakTopic,
    };
  }

  function activateBossPhase2Visuals() {
    arenaHandle?.setBossPhase2?.(true);
    const arenaEl = container.querySelector('#kr-battle-arena');
    if (arenaEl) arenaEl.classList.add('is-boss-phase2');
    const critBanner = container.querySelector('#kr-stage-crit-banner');
    if (critBanner) {
      critBanner.textContent = t('battle.bossPhase2Banner');
      triggerAnimClass(critBanner, 'is-active', prefersReducedMotion() ? 600 : 1200);
    }
    audio.sfx('bossPhase');
    toast(
      t('battle.bossPhase2Desc', {
        topic: monster.weakTopic ? topicName(monster.weakTopic) : '',
      }),
    );
  }

  function triggerDebugUseSkill(slotInput) {
    if (typeof window === 'undefined' || !window.__kr || closed || resultShown || isAnimating || isDodgePhase) {
      return null;
    }
    const idx = resolveSkillSlot(slotInput);
    if (idx < 0 || idx >= battleSkills.length) return null;
    const skillDef = battleSkills[idx];
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    isSkillMenuPhase = false;
    selectedSkillIndex = idx;
    activeSkill = skillDef;
    buildNextQuestion(skillDef.questionType);
    renderTurnContent();
    return {
      slot: idx + 1,
      skill: skillDef.id,
      questionType: skillDef.questionType,
      question: currentQuestion ? { ...currentQuestion } : null,
    };
  }

  function triggerDebugForceCrit({ armOnly = false } = {}) {
    if (typeof window === 'undefined' || !window.__kr || closed || resultShown) {
      return { triggered: false, armed: false };
    }
    if (!armOnly && currentQuestion && !isResolved && !isAnimating && !isDodgePhase) {
      debugForceNextCrit = true;
      handleSubmission(true, currentQuestion.answer, 0);
      return { triggered: true, armed: false };
    }
    debugForceNextCrit = true;
    return { triggered: false, armed: true };
  }

  function spawnFloatingText(side, text, kind = 'hit') {
    const target = container.querySelector(
      side === 'enemy' ? '#kr-enemy-floats' : '#kr-player-floats',
    );
    if (!target) return;
    const numEl = el('span', `battle-float-num is-${kind}`, text);
    target.appendChild(numEl);
    schedule(() => {
      numEl.remove();
    }, 980);
  }

  function spawn3dFloatingText(targetKind, text, kind = 'hit', offsetY = 0) {
    const layer = container.querySelector('#kr-arena-float-layer');
    if (!layer || !arenaHandle || !text) return;
    const pos = arenaHandle.projectToScreen(targetKind);
    const numEl = el('span', `battle-float-num is-projected is-${kind}`, text);
    numEl.style.left = `${Math.round(pos.x)}px`;
    numEl.style.top = `${Math.max(18, Math.round(pos.y + offsetY))}px`;
    layer.appendChild(numEl);
    schedule(() => {
      numEl.remove();
    }, ARENA_FX_CONFIG.floatDurationMs);
  }

  function spawnSpellProjectile(spellText, isCrit) {
    const layer = container.querySelector('#kr-stage-spell-layer');
    if (!layer || !spellText) return;
    const orb = el('span', `stage-spell-orb${isCrit ? ' is-crit' : ''}`, spellText);
    layer.appendChild(orb);
    void orb.offsetWidth;
    orb.classList.add('is-flying');
    schedule(() => {
      orb.remove();
    }, prefersReducedMotion() ? 320 : 540);
  }

  function buildHintLines() {
    if (hintLevel <= 0 || !currentQuestion) return [];
    const lines = [];
    const lang = getLang();

    if (
      (currentQuestion.type === 'meaning' ||
        currentQuestion.type === 'spell' ||
        currentQuestion.type === 'listen') &&
      currentCard
    ) {
      if (hintLevel >= 1) {
        const firstChar = currentCard.word.slice(0, 1);
        const ipaPart = currentCard.ipa ? ` ${currentCard.ipa}` : '';
        lines.push(t('battle.hintLv1Word', { char: firstChar, ipa: ipaPart }));
      }
      if (hintLevel >= 2) {
        const masked = maskWordInExample(currentCard.example, currentCard.word);
        lines.push(t('battle.hintLv2Word', { pos: currentCard.pos, masked }));
      }
      if (hintLevel >= 3) {
        lines.push(
          t('battle.hintLv3Word', {
            word: currentCard.word,
            meaning: cardMeaning(currentCard, lang),
            example: currentCard.example,
          }),
        );
      }
    } else if (currentQuestion.type === 'order' && currentCard) {
      const answerWords = currentQuestion.answer.split(/\s+/);
      if (hintLevel >= 1) {
        lines.push(t('battle.hintLv1Order', { word: answerWords[0] }));
      }
      if (hintLevel >= 2) {
        const leadTwo = answerWords.slice(0, 2).join(' ');
        const exTrans = cardExampleTranslation(currentCard, lang);
        const meaningPart = exTrans ? `${t('battle.hintMeaningPrefix')}${exTrans} ｜ ` : '';
        lines.push(t('battle.hintLv2Order', { meaningPart, lead: leadTwo }));
      }
      if (hintLevel >= 3) {
        lines.push(t('battle.hintLv3Order', { example: currentCard.example }));
      }
    } else if (currentQuestion.type === 'talk') {
      const answerWords = currentQuestion.answer.split(/\s+/);
      if (hintLevel >= 1) {
        lines.push(t('battle.hintLv1Talk', { lead: answerWords.slice(0, 2).join(' ') }));
      }
      if (hintLevel >= 2) {
        const match = BOSS_DIALOGUES.find((d) => d.taunt === currentQuestion.taunt);
        const tauntTrans = lang === 'vi' ? match?.tauntVi || match?.tauntZh : match?.tauntZh;
        const tauntPart = tauntTrans ? `${tauntTrans} ｜ ` : '';
        lines.push(t('battle.hintLv2Talk', { tauntPart }));
      }
      if (hintLevel >= 3) {
        lines.push(t('battle.hintLv3Talk', { answer: currentQuestion.answer }));
      }
    }

    return lines;
  }

  function renderHintBox() {
    const hintBox = container.querySelector('#kr-battle-hints');
    if (!hintBox) return;
    hintBox.textContent = '';
    const lines = buildHintLines();
    if (lines.length === 0) {
      hintBox.hidden = true;
      return;
    }
    for (const line of lines) {
      hintBox.appendChild(el('div', 'battle-hint-line', line));
    }
    hintBox.hidden = false;
  }

  function syncHintButton() {
    const hintBtn = container.querySelector('#kr-hint-btn');
    if (!hintBtn) return;
    const scrolls = workingProfile.hintScrolls || 0;
    const nextLv = Math.min(3, hintLevel + 1);
    hintBtn.textContent = `📜 ${t('battle.hintBtn', { level: nextLv, scrolls })}`;
    hintBtn.disabled =
      isSkillMenuPhase || isResolved || isAnimating || hintLocked || hintLevel >= 3 || scrolls <= 0;
  }

  function startQuestionTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (
      (currentQuestion?.type !== 'meaning' && currentQuestion?.type !== 'listen') ||
      currentTimeLimitMs <= 0
    ) {
      return;
    }

    const updateBar = () => {
      if (isResolved || closed) {
        clearInterval(timerInterval);
        timerInterval = null;
        return;
      }
      const elapsed = performance.now() - questionStartAt;
      const remain = Math.max(0, currentTimeLimitMs - elapsed);
      const pct = Math.max(0, Math.min(100, (remain / currentTimeLimitMs) * 100));
      const inCrit = elapsed <= currentTimeLimitMs * 0.4;

      const fillEl = container.querySelector('#kr-timer-fill');
      const labelEl = container.querySelector('#kr-timer-label');
      const critEl = container.querySelector('#kr-timer-crit');

      if (fillEl) {
        fillEl.style.width = `${pct}%`;
        fillEl.classList.toggle('is-crit', inCrit);
        fillEl.classList.toggle('is-low', pct <= 25);
      }
      if (labelEl) {
        labelEl.textContent = `${(remain / 1000).toFixed(1)}${t('battle.timeSuffix')}`;
      }
      if (critEl) {
        critEl.hidden = !inCrit;
      }

      if (remain <= 0) {
        clearInterval(timerInterval);
        timerInterval = null;
        handleSubmission(false, t('battle.timeoutGiven'), elapsed);
      }
    };

    updateBar();
    timerInterval = setInterval(updateBar, 60);
  }

  function triggerUseHint() {
    if (isResolved || isAnimating || !currentQuestion || hintLocked || performance.now() < inputUnlockedAt) return;
    if (hintLevel >= 3) {
      toast(t('battle.maxHintReached'));
      return;
    }
    if ((workingProfile.hintScrolls || 0) <= 0) {
      toast(t('battle.noScrolls'));
      return;
    }

    workingProfile = {
      ...workingProfile,
      hintScrolls: Math.max(0, (workingProfile.hintScrolls || 0) - 1),
    };
    persistWorkingProfile();
    hintLevel += 1;
    audio.sfx('hint');

    if (hintLevel === 2 && currentQuestion.type === 'talk' && eliminatedTalkIndex < 0) {
      const wrongIdx = currentQuestion.options.findIndex((opt) => opt !== currentQuestion.answer);
      if (wrongIdx >= 0) eliminatedTalkIndex = wrongIdx;
    }

    if (hintLevel >= 3 && timerInterval) {
      // Pause timer once Lv.3 explanation is revealed so player can study calmly.
      clearInterval(timerInterval);
      timerInterval = null;
    }

    renderHintBox();
    const exhausted = hintLevel >= 3 || workingProfile.hintScrolls <= 0;
    hintLocked = !exhausted;
    syncHintButton();

    if (!exhausted) {
      const hintBtn = container.querySelector('#kr-hint-btn');
      if (hintBtn) hintBtn.disabled = true;
      schedule(() => {
        hintLocked = false;
        syncHintButton();
      }, HINT_COOLDOWN_MS);
    }

    if (eliminatedTalkIndex >= 0) {
      const talkBtn = container.querySelector(`[data-talk-index="${eliminatedTalkIndex}"]`);
      if (talkBtn) {
        talkBtn.disabled = true;
        talkBtn.classList.add('is-eliminated');
      }
    }
  }

  function syncStageHud(overrides = {}) {
    const cfg = currentQuestionConfig(monster, battleState);
    const rank = rankOf(workingProfile.xp, workingProfile.bossesDefeated);
    const level = levelOf(workingProfile.xp);

    const displayEnemyHp = overrides.enemyHp ?? battleState.enemyHp;
    const displayPlayerHp = overrides.playerHp ?? battleState.playerHp;

    const enemyPct = Math.max(0, Math.min(100, (displayEnemyHp / battleState.enemyMaxHp) * 100));
    const playerPct = Math.max(0, Math.min(100, (displayPlayerHp / battleState.playerMaxHp) * 100));
    const mpSteps = mpStepsForStreak(battleState.streak);
    const mpPct = (mpSteps / MP_STEP_MAX) * 100;

    const turnNumber = isResolved ? Math.max(1, battleState.turn) : battleState.turn + 1;

    const turnComboEl = container.querySelector('#kr-stage-turn-combo');
    if (turnComboEl) {
      turnComboEl.textContent = t('battle.turnLabel', { turn: turnNumber, streak: battleState.streak });
      turnComboEl.classList.toggle('has-combo', battleState.streak > 0);
    }

    const phasePill = container.querySelector('#kr-stage-phase-pill');
    if (phasePill) {
      const p2Enrage = isBossPhase2(battleState);
      if (monster.isBoss && (p2Enrage || cfg.phaseName)) {
        phasePill.textContent = p2Enrage
          ? `🔥 ${t('battle.bossPhase2Tag')}${cfg.phaseName ? ` · ${cfg.phaseName}` : ''}`
          : `P${battleState.phase} ${cfg.phaseName}`;
        phasePill.classList.toggle('is-boss-phase2', p2Enrage);
        phasePill.hidden = false;
      } else {
        phasePill.classList.remove('is-boss-phase2');
        phasePill.hidden = true;
      }
    }

    const weakPill = container.querySelector('#kr-stage-weakness-pill');
    if (weakPill) {
      const parts = [];
      if (cfg.weaknessLabel) parts.push(cfg.weaknessLabel);
      if (monster.weakTopic) {
        const meta = TOPIC_META[monster.weakTopic];
        const tLabel = topicName(monster.weakTopic);
        parts.push(meta ? `${meta.icon} ${tLabel}` : tLabel);
      }
      if (parts.length > 0) {
        weakPill.textContent = `${t('battle.weaknessPrefix')}${parts.join(' · ')}`;
        weakPill.hidden = false;
      } else {
        weakPill.hidden = true;
      }
    }

    const playerRankEl = container.querySelector('#kr-battle-player-rank');
    const playerLvEl = container.querySelector('#kr-battle-player-lv');
    if (playerRankEl) playerRankEl.textContent = formatRank(rank);
    if (playerLvEl) playerLvEl.textContent = `${t('common.levelPrefix')}${level}`;

    const enemyBar = container.querySelector('#kr-enemy-hp-fill');
    const enemyText = container.querySelector('#kr-enemy-hp-text');
    const playerBar = container.querySelector('#kr-player-hp-fill');
    const playerText = container.querySelector('#kr-player-hp-text');
    const mpBar = container.querySelector('#kr-player-mp-fill');
    const mpText = container.querySelector('#kr-player-mp-text');

    if (enemyBar) enemyBar.style.width = `${enemyPct}%`;
    if (enemyText) enemyText.textContent = `${displayEnemyHp} / ${battleState.enemyMaxHp}`;
    if (playerBar) playerBar.style.width = `${playerPct}%`;
    if (playerText) playerText.textContent = `${displayPlayerHp} / ${battleState.playerMaxHp}`;
    if (mpBar) {
      mpBar.style.width = `${mpPct}%`;
      mpBar.classList.toggle('is-full', mpSteps === MP_STEP_MAX);
    }
    if (mpText) mpText.textContent = `${mpSteps} / ${MP_STEP_MAX}`;
    container.querySelectorAll('#kr-player-mp-steps .mp-step-seg').forEach((seg, idx) => {
      seg.classList.toggle('is-filled', idx < mpSteps);
      seg.classList.toggle('is-full', mpSteps === MP_STEP_MAX);
    });
  }

  function spellLabelForSubmission(givenValue) {
    if (
      currentQuestion?.type === 'meaning' ||
      currentQuestion?.type === 'spell' ||
      currentQuestion?.type === 'listen'
    ) {
      return currentCard?.word || currentQuestion.answer || String(givenValue || '');
    }
    if (currentQuestion?.type === 'order') {
      return currentCard?.word || String(givenValue || '');
    }
    const raw = String(givenValue || currentQuestion?.answer || '').trim();
    return raw.length > 26 ? `${raw.slice(0, 25)}…` : raw;
  }

  function playCombatAnimations(events, givenValue) {
    const reduced = prefersReducedMotion();
    const arenaEl = container.querySelector('#kr-battle-arena');
    const playerActor = container.querySelector('#kr-stage-player');
    const enemyActor = container.querySelector('#kr-stage-enemy');
    const critBanner = container.querySelector('#kr-stage-crit-banner');

    if (events.includes('hit')) {
      const isCrit = events.includes('crit');
      const spellText = spellLabelForSubmission(givenValue);
      const cutInDelay = isCrit
        ? reduced
          ? ARENA_FX_CONFIG.cutInReducedMs
          : ARENA_FX_CONFIG.cutInDurationMs
        : 0;

      if (isCrit) {
        setNarration(`「${t('battle.cutInTitle')}」`);
        playCritCutIn(reduced);
      }

      const startSpellSequence = () => {
        const castName = activeSkill?.name || t('battle.skill.fireball');
        setNarration(t('battle.narrCast', { hero: workingProfile.name, skill: castName }));
        triggerAnimClass(playerActor, 'is-lunge', reduced ? 120 : 440);
        schedule(() => {
          spawnSpellProjectile(spellText, isCrit);
        }, reduced ? 0 : 60);

        const impactDelay = reduced ? 40 : 250;
        schedule(() => {
          const prefix = isCrit ? `${t('battle.critTag')} ` : '';
          spawnFloatingText('enemy', `${prefix}-${battleState.lastDamage}`, isCrit ? 'crit' : 'hit');
          setNarration(
            t('battle.narrDamage', {
              prefix: isCrit ? t('battle.narrCritPrefix') : '',
              target: displayMonsterName,
              dmg: battleState.lastDamage,
            }),
          );
          if (events.includes('weak')) {
            const weakFloat = events.includes('topicWeak') && currentQuestion?.type !== 'order'
              ? t('battle.topicWeakTag')
              : t('battle.weakTag');
            schedule(() => spawnFloatingText('enemy', weakFloat, 'weak'), reduced ? 40 : 120);
          }
          triggerAnimClass(enemyActor, 'is-hit', reduced ? 160 : 440);

          if (isCrit) {
            triggerAnimClass(arenaEl, 'is-crit-flash', reduced ? 160 : 460);
            triggerAnimClass(critBanner, 'is-active', reduced ? 320 : 780);
          }
        }, impactDelay);

        if (events.includes('heal')) {
          schedule(() => {
            triggerAnimClass(playerActor, 'is-heal', reduced ? 160 : 560);
            spawnFloatingText('player', t('battle.healTag'), 'heal');
            setNarration(t('battle.narrHeal'));
          }, reduced ? 60 : 300);
        }

        schedule(() => setNarration(''), reduced ? 420 : 1100);

        if (events.includes('win')) {
          const dissolveStart = reduced ? 100 : 500;
          const resultDelay = reduced ? 420 : 1280;
          schedule(() => {
            enemyActor?.classList.add('is-defeated');
            setNarration(t('battle.narrDefeatEnemy', { monster: displayMonsterName }));
          }, dissolveStart);
          schedule(() => {
            transitionToResultScreen();
          }, resultDelay);
        }
      };

      if (cutInDelay > 0) {
        schedule(startSpellSequence, cutInDelay);
      } else {
        startSpellSequence();
      }
    }

    if (events.includes('counter')) {
      setNarration(t('battle.narrCounter', { monster: displayMonsterName }));
      triggerAnimClass(enemyActor, 'is-lunge', reduced ? 120 : 440);
      if (events.includes('dodge')) {
        schedule(() => {
          spawnFloatingText('player', t('battle.missFloat'), 'dodge');
          triggerAnimClass(playerActor, 'is-dodge', reduced ? 140 : 420);
          setNarration(t('battle.narrDodgeOk'));
        }, reduced ? 20 : 180);
      } else {
        schedule(() => {
          const counterDmg = battleState.lastCounterDamage || counterDamageFor(battleState);
          spawnFloatingText('player', `-${counterDmg}`, 'counter');
          triggerAnimClass(playerActor, 'is-hit', reduced ? 160 : 420);
          triggerAnimClass(arenaEl, 'is-danger-shake', reduced ? 200 : 480);
          setNarration(
            t('battle.narrDamage', {
              prefix: '',
              target: workingProfile.name,
              dmg: counterDmg,
            }),
          );
        }, reduced ? 20 : 180);
      }
      schedule(() => setNarration(''), reduced ? 420 : 1000);
    }
  }

  async function playCombatAnimations3d(events, hpSnapshot, { dodged, dodgeDir = null } = {}) {
    if (!arenaHandle || closed) return;
    const reduced = prefersReducedMotion();
    const steps = buildTurnSequence({ events, dodged, reducedMotion: reduced });
    const arenaEl = container.querySelector('#kr-battle-arena');
    const critBanner = container.querySelector('#kr-stage-crit-banner');

    setInputsLocked(true);
    setAnimUiHidden(true);
    try {
      if (steps.includes('heroCast')) {
        const isCrit = steps.includes('projectileCrit');
        if (steps.includes('cutIn')) {
          setNarration(`「${t('battle.cutInTitle')}」`);
          await playCritCutIn(reduced);
          if (closed || !arenaHandle) return;
        }
        const castName = activeSkill?.name || t('battle.skill.fireball');
        setNarration(t('battle.narrCast', { hero: workingProfile.name, skill: castName }));
        const attackSpec = selectAttackAnimationForJob(workingProfile.job, {
          reducedMotion: reduced,
        });
        arenaHandle.pulseWeaponGlow?.({ crit: isCrit, reducedMotion: reduced });
        const castPromise = arenaHandle.animator.play(attackSpec.actionName, {
          reducedMotion: reduced,
          durationSec: attackSpec.durationSec,
        });

        if (attackSpec.fxType === 'slashTrail') {
          await waitMs(reduced ? 30 : 90);
          if (closed || !arenaHandle) return;
          await arenaHandle.spawnSwordSlashTrail({ crit: isCrit, reducedMotion: reduced });
        } else if (attackSpec.fxType === 'letterOrb') {
          await arenaHandle.spawnBookLettersGather({
            word: currentCard?.word || '',
            crit: isCrit,
            reducedMotion: reduced,
          });
          if (closed || !arenaHandle) return;
          await arenaHandle.launchProjectile({ crit: isCrit, reducedMotion: reduced });
        } else {
          await waitMs(attackSpec.launchDelayMs);
          if (closed || !arenaHandle) return;
          await arenaHandle.launchArrow({ crit: isCrit, reducedMotion: reduced });
        }
        if (closed || !arenaHandle) return;

        // Impact moment: crit FX, sync enemy HP bar, monster hit recoil, projected damage text
        if (steps.includes('critFlash')) {
          triggerAnimClass(arenaEl, 'is-crit-white-flash', ARENA_FX_CONFIG.critFlashMs);
        }
        if (steps.includes('cameraShake')) {
          arenaHandle.shakeCamera();
        }
        if (steps.includes('critBanner') && critBanner) {
          critBanner.textContent = t('battle.critBanner');
          triggerAnimClass(critBanner, 'is-active', reduced ? 320 : ARENA_FX_CONFIG.critBannerMs);
        }

        const hasHeal = steps.includes('healParticles');
        syncStageHud({
          enemyHp: battleState.enemyHp,
          playerHp: hasHeal ? hpSnapshot.prevPlayerHp : battleState.playerHp,
        });

        setNarration(
          t('battle.narrDamage', {
            prefix: isCrit ? t('battle.narrCritPrefix') : '',
            target: displayMonsterName,
            dmg: battleState.lastDamage,
          }),
        );

        const dmgPrefix = isCrit ? `${t('battle.critTag')} ` : '';
        spawn3dFloatingText(
          'monsterHead',
          `${dmgPrefix}-${battleState.lastDamage}`,
          isCrit ? 'crit' : 'hit',
          0,
        );
        if (steps.includes('weakText')) {
          const weakFloat = events.includes('topicWeak') && currentQuestion?.type !== 'order'
            ? t('battle.topicWeakTag')
            : t('battle.weakTag');
          spawn3dFloatingText('monsterHead', weakFloat, 'weak', -26);
        }

        const parallelTasks = [castPromise];
        if (steps.includes('monsterHit')) {
          parallelTasks.push(arenaHandle.monsterAnim('hit'));
        }
        if (hasHeal) {
          parallelTasks.push(arenaHandle.spawnHealParticles({ reducedMotion: reduced }));
          spawn3dFloatingText('heroHead', t('battle.healTag'), 'heal', 0);
          setNarration(t('battle.narrHeal'));
          syncStageHud();
        }

        await Promise.all(parallelTasks);
        if (closed || !arenaHandle) return;

        if (steps.includes('monsterDie') || steps.includes('heroVictory')) {
          setNarration(t('battle.narrDefeatEnemy', { monster: displayMonsterName }));
          await transitionToResultScreen();
          return;
        }
      } else if (steps.includes('monsterAttack')) {
        setNarration(t('battle.narrCounter', { monster: displayMonsterName }));
        const atkPromise = arenaHandle.monsterAnim('attack');

        await waitMs(
          reduced
            ? ARENA_FX_CONFIG.counterImpactDelayReducedMs
            : ARENA_FX_CONFIG.counterImpactDelayMs,
        );
        if (closed || !arenaHandle) return;

        if (steps.includes('heroDodge')) {
          const dir = dodgeDir === -1 || dodgeDir === 1 ? dodgeDir : rng() < 0.5 ? -1 : 1;
          const dodgePromise = arenaHandle.animator.play('dodge', { dir });
          syncStageHud();
          setNarration(t('battle.narrDodgeOk'));
          if (steps.includes('missText')) {
            spawn3dFloatingText('heroHead', t('battle.missFloat'), 'dodge', 0);
          }
          await Promise.all([atkPromise, dodgePromise]);
          return;
        }

        // Impact moment: hero hit recoil, red border flash, sync player HP bar, projected -HP
        const hitPromise = arenaHandle.animator.play('hit');
        if (steps.includes('dangerFlash')) {
          triggerAnimClass(arenaEl, 'is-danger-border-flash', ARENA_FX_CONFIG.dangerFlashMs);
        }
        syncStageHud();
        const counterDmg = battleState.lastCounterDamage || counterDamageFor(battleState);
        setNarration(
          t('battle.narrDamage', {
            prefix: '',
            target: workingProfile.name,
            dmg: counterDmg,
          }),
        );
        spawn3dFloatingText('heroHead', `-${counterDmg}`, 'counter', 0);

        await Promise.all([atkPromise, hitPromise]);
        if (closed || !arenaHandle) return;

        if (steps.includes('heroDefeat')) {
          await transitionToResultScreen();
          return;
        }
      }
    } finally {
      if (!closed) {
        setNarration('');
        if (!transitioningToResult && !resultShown) {
          setAnimUiHidden(false);
          syncStageHud();
          setInputsLocked(false);
        }
      }
    }
  }

  function getBattleWordPool() {
    const playable = gameCards(allCards);
    const topicSet = new Set();
    if (monster.topic) topicSet.add(monster.topic);
    if (Array.isArray(monster.topics)) {
      for (const t of monster.topics) {
        if (t) topicSet.add(t);
      }
    }
    if (topicSet.size > 0) {
      const matching = playable.filter((c) => topicSet.has(c.topic));
      if (matching.length >= 4) return matching;
    }
    return playable;
  }

  function buildDodgeQuestion(excludeId, givenValue) {
    const playable = gameCards(allCards);
    const battlePool = getBattleWordPool();
    const statsMap = getCardStats(workingProfile.id);

    let givenCardId = null;
    if (typeof givenValue === 'string' && givenValue.trim()) {
      const givenNorm = givenValue.trim().toLowerCase();
      const matched = playable.find(
        (c) => typeof c.word === 'string' && c.word.trim().toLowerCase() === givenNorm,
      );
      if (matched) givenCardId = matched.id;
    }

    const baseExcluded = [excludeId, givenCardId].filter(Boolean);
    const fullExcluded = [...baseExcluded, lastDodgeCardId].filter(Boolean);
    const fullExcludedSet = new Set(fullExcluded);

    const learnedPool = playable.filter((card) => {
      if (fullExcludedSet.has(card.id)) return false;
      const stat = statsMap[card.id];
      if (!stat || typeof stat !== 'object') return false;
      const box = Number.isInteger(stat.box) ? stat.box : 1;
      return (Number(stat.seen) || 0) >= 1 && box >= 1;
    });

    const lang = getLang();
    const primaryPool = learnedPool.length > 0 ? learnedPool : battlePool;
    let picked = pickDodgeQuestion(primaryPool, fullExcluded, rng, battlePool, lang);
    if (!picked && lastDodgeCardId) {
      // Last-resort fallback for tiny pools: relax only lastDodgeCardId while still excluding current/wrong card
      picked = pickDodgeQuestion(battlePool, baseExcluded, rng, battlePool, lang);
    }
    if (picked) {
      lastDodgeCardId = picked.cardId;
    }
    return picked;
  }

  function finishCounterPhase({
    dodged,
    dodgeDir = null,
    givenValue,
    boxBefore,
    mainElapsedMs,
    prevEnemyHp,
    prevPlayerHp,
  }) {
    if (closed) return;

    const { state: nextState, events } = answer(battleState, {
      correct: false,
      dodged,
      box: boxBefore,
      questionType: currentQuestion.type,
      elapsedMs: mainElapsedMs,
      limitMs: currentTimeLimitMs,
      hintLevel,
    });
    battleState = nextState;

    if (events.includes('dodge')) {
      audio.sfx('dodge');
    } else if (events.includes('lose')) {
      audio.sfx('lose');
    } else if (events.includes('counter')) {
      audio.sfx('counter');
    }

    const is3dMode = Boolean(arenaHandle);

    if (is3dMode) {
      syncStageHud({ enemyHp: prevEnemyHp, playerHp: prevPlayerHp });
    } else {
      syncStageHud();
    }
    syncHintButton();

    if (battleState.status === 'lose') {
      const retreatBtn = container.querySelector('#kr-retreat-btn');
      const retreatBar = container.querySelector('#kr-retreat-confirm');
      if (retreatBtn) retreatBtn.disabled = true;
      if (retreatBar) retreatBar.hidden = true;
      confirmRetreat = false;
    }

    renderFeedbackArea({
      correct: false,
      givenValue,
      events,
      gainedXp: 0,
      dodged,
    });

    if (is3dMode) {
      playCombatAnimations3d(events, { prevEnemyHp, prevPlayerHp }, { dodged, dodgeDir });
    } else {
      setInputsLocked(false);
      playCombatAnimations(events, givenValue);
    }
  }

  function startCliteDodgePhase(ctx) {
    const questionArea = container.querySelector('#kr-battle-question-area');
    const dodgeArea = container.querySelector('#kr-battle-dodge-area');
    if (!dodgeArea) {
      finishCounterPhase({ ...ctx, dodged: false });
      return;
    }

    const session = createCliteDodge({ telegraphMs: CLITE_TELEGRAPH_MS, rng });
    isDodgePhase = true;
    isCliteDodgePhase = true;
    currentDodge = {
      type: 'clite',
      attackDir: session.attackDir,
      safeDir: session.safeDir,
      telegraphMs: session.telegraphMs,
    };
    setInputsLocked(true);

    dodgeArea.textContent = '';

    const panel = el('div', 'battle-dodge-panel kr-dq-panel');
    panel.id = 'kr-dodge-panel';

    const header = el('div', 'battle-dodge-header');
    header.appendChild(el('span', 'battle-dodge-badge', `⚡ ${t('battle.cliteTitle')}`));
    const timerLabel = el(
      'span',
      'battle-dodge-timer-label',
      `${(session.telegraphMs / 1000).toFixed(2)}${t('battle.timeSuffix')}`,
    );
    timerLabel.id = 'kr-dodge-timer-label';
    header.appendChild(timerLabel);
    panel.appendChild(header);

    const track = el('div', 'battle-dodge-timer-track');
    const fill = el('div', 'battle-dodge-timer-fill');
    fill.id = 'kr-dodge-timer-fill';
    fill.style.width = '100%';
    track.appendChild(fill);
    panel.appendChild(track);

    panel.appendChild(
      el(
        'div',
        'battle-dodge-prompt',
        session.attackDir === 'left' ? t('battle.cliteFromLeft') : t('battle.cliteFromRight'),
      ),
    );

    const actions = el('div', 'battle-dodge-actions');
    const leftBtn = el('button', 'battle-dodge-btn is-yes');
    leftBtn.type = 'button';
    leftBtn.id = 'kr-clite-left';
    leftBtn.appendChild(el('span', 'dodge-btn-main', t('battle.cliteDodgeLeft')));
    leftBtn.appendChild(el('span', 'dodge-btn-key', t('battle.cliteLeftKey')));

    const rightBtn = el('button', 'battle-dodge-btn is-no');
    rightBtn.type = 'button';
    rightBtn.id = 'kr-clite-right';
    rightBtn.appendChild(el('span', 'dodge-btn-main', t('battle.cliteDodgeRight')));
    rightBtn.appendChild(el('span', 'dodge-btn-key', t('battle.cliteRightKey')));

    actions.append(leftBtn, rightBtn);
    panel.appendChild(actions);

    dodgeArea.appendChild(panel);
    if (questionArea) questionArea.hidden = true;
    dodgeArea.hidden = false;

    const resolveClite = (dirInput) => {
      if (!isDodgePhase || !isCliteDodgePhase || closed) return;
      isDodgePhase = false;
      isCliteDodgePhase = false;
      cliteResolveFn = null;
      if (dodgeTimerInterval) {
        clearInterval(dodgeTimerInterval);
        dodgeTimerInterval = null;
      }
      if (arenaHandle) {
        arenaHandle.stopDodgeRing();
      }

      const elapsedMs =
        dirInput === null ? session.telegraphMs : Math.max(0, performance.now() - dodgeStartAt);
      const outcome = dirInput === null ? session.timeout() : session.submit(dirInput, elapsedMs);

      recordAttempt(workingProfile.id, {
        cardId: currentCard?.id ?? null,
        type: 'dodge',
        correct: outcome.dodged,
        monsterId: monster.id,
        elapsedMs: outcome.timingMs,
      });

      currentDodge = null;
      dodgeArea.textContent = '';
      dodgeArea.hidden = true;
      if (questionArea) questionArea.hidden = false;

      const dodgeDir = outcome.playerDir === 'left' ? -1 : outcome.playerDir === 'right' ? 1 : null;
      finishCounterPhase({ ...ctx, dodged: outcome.dodged, dodgeDir });
    };

    cliteResolveFn = resolveClite;
    leftBtn.addEventListener('click', () => resolveClite('left'));
    rightBtn.addEventListener('click', () => resolveClite('right'));

    dodgeStartAt = performance.now();
    if (arenaHandle) {
      arenaHandle.monsterAnim('windup').catch(() => {});
      arenaHandle.startDodgeRing(session.telegraphMs, { reducedMotion: prefersReducedMotion() });
    }

    const updateCliteBar = () => {
      if (!isDodgePhase || !isCliteDodgePhase || closed) {
        if (dodgeTimerInterval) {
          clearInterval(dodgeTimerInterval);
          dodgeTimerInterval = null;
        }
        return;
      }
      const elapsed = performance.now() - dodgeStartAt;
      const remain = Math.max(0, session.telegraphMs - elapsed);
      const pct = Math.max(0, Math.min(100, (remain / session.telegraphMs) * 100));
      fill.style.width = `${pct}%`;
      timerLabel.textContent = `${(remain / 1000).toFixed(2)}${t('battle.timeSuffix')}`;
      if (remain <= 0) {
        resolveClite(null);
      }
    };

    updateCliteBar();
    dodgeTimerInterval = setInterval(updateCliteBar, 30);
  }

  function startDodgePhase(dodgeQ, ctx) {
    const questionArea = container.querySelector('#kr-battle-question-area');
    const dodgeArea = container.querySelector('#kr-battle-dodge-area');
    if (!dodgeArea || !dodgeQ) {
      finishCounterPhase({ ...ctx, dodged: false });
      return;
    }

    isDodgePhase = true;
    currentDodge = dodgeQ;
    setInputsLocked(true);

    dodgeArea.textContent = '';

    const activeDodgeLimitMs = dodgeLimitMsFor(battleState);
    const panel = el('div', 'battle-dodge-panel kr-dq-panel');
    panel.id = 'kr-dodge-panel';

    const header = el('div', 'battle-dodge-header');
    header.appendChild(el('span', 'battle-dodge-badge', `⚡ ${t('battle.dodgeTitle')}`));
    const timerLabel = el(
      'span',
      'battle-dodge-timer-label',
      `${(activeDodgeLimitMs / 1000).toFixed(1)}${t('battle.timeSuffix')}`,
    );
    timerLabel.id = 'kr-dodge-timer-label';
    header.appendChild(timerLabel);
    panel.appendChild(header);

    const track = el('div', 'battle-dodge-timer-track');
    const fill = el('div', 'battle-dodge-timer-fill');
    fill.id = 'kr-dodge-timer-fill';
    fill.style.width = '100%';
    track.appendChild(fill);
    panel.appendChild(track);

    panel.appendChild(el('div', 'battle-dodge-instruction', t('battle.dodgeInstruction')));
    panel.appendChild(
      el('div', 'battle-dodge-prompt', `「${dodgeQ.prompt}」`),
    );

    const actions = el('div', 'battle-dodge-actions');

    const yesBtn = el('button', 'battle-dodge-btn is-yes');
    yesBtn.type = 'button';
    yesBtn.id = 'kr-dodge-yes';
    yesBtn.dataset.dodgeChoice = 'true';
    yesBtn.appendChild(el('span', 'dodge-btn-main', `⭕ ${t('battle.dodgeYes')}`));
    yesBtn.appendChild(el('span', 'dodge-btn-key', t('battle.dodgeYesKey')));

    const noBtn = el('button', 'battle-dodge-btn is-no');
    noBtn.type = 'button';
    noBtn.id = 'kr-dodge-no';
    noBtn.dataset.dodgeChoice = 'false';
    noBtn.appendChild(el('span', 'dodge-btn-main', `✖️ ${t('battle.dodgeNo')}`));
    noBtn.appendChild(el('span', 'dodge-btn-key', t('battle.dodgeNoKey')));

    actions.appendChild(yesBtn);
    actions.appendChild(noBtn);
    panel.appendChild(actions);

    dodgeArea.appendChild(panel);
    if (questionArea) questionArea.hidden = true;
    dodgeArea.hidden = false;

    const resolveDodge = (choice) => {
      if (!isDodgePhase || closed) return;
      isDodgePhase = false;
      dodgeResolveFn = null;
      if (dodgeTimerInterval) {
        clearInterval(dodgeTimerInterval);
        dodgeTimerInterval = null;
      }
      if (arenaHandle) {
        arenaHandle.stopDodgeRing();
      }

      const elapsedMs =
        choice === null ? activeDodgeLimitMs : Math.max(0, performance.now() - dodgeStartAt);
      const verdict = judgeDodge(choice, dodgeQ.isTrue, elapsedMs, activeDodgeLimitMs);

      recordAttempt(workingProfile.id, {
        cardId: dodgeQ.cardId,
        type: 'dodge',
        correct: verdict.dodged,
        monsterId: monster.id,
        elapsedMs: Math.round(elapsedMs),
      });

      currentDodge = null;
      dodgeArea.textContent = '';
      dodgeArea.hidden = true;
      if (questionArea) questionArea.hidden = false;

      finishCounterPhase({ ...ctx, dodged: verdict.dodged });
    };

    dodgeResolveFn = resolveDodge;
    yesBtn.addEventListener('click', () => resolveDodge(true));
    noBtn.addEventListener('click', () => resolveDodge(false));

    // Start the 3.0s countdown ONLY after the dodge panel is rendered and visible.
    dodgeStartAt = performance.now();

    if (arenaHandle) {
      arenaHandle.monsterAnim('windup').catch(() => {});
      arenaHandle.startDodgeRing(activeDodgeLimitMs, { reducedMotion: prefersReducedMotion() });
    }

    const updateDodgeBar = () => {
      if (!isDodgePhase || closed) {
        if (dodgeTimerInterval) {
          clearInterval(dodgeTimerInterval);
          dodgeTimerInterval = null;
        }
        return;
      }
      const elapsed = performance.now() - dodgeStartAt;
      const remain = Math.max(0, activeDodgeLimitMs - elapsed);
      const pct = Math.max(0, Math.min(100, (remain / activeDodgeLimitMs) * 100));

      fill.style.width = `${pct}%`;
      timerLabel.textContent = `${(remain / 1000).toFixed(1)}${t('battle.timeSuffix')}`;

      if (remain <= 0) {
        resolveDodge(null);
      }
    };

    updateDodgeBar();
    dodgeTimerInterval = setInterval(updateDodgeBar, 50);
  }

  function handleSubmission(correct, givenValue, forcedElapsedMs = null) {
    if (isResolved || isAnimating || isDodgePhase || closed || !currentQuestion) return;
    isResolved = true;

    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    const elapsedMs =
      typeof forcedElapsedMs === 'number'
        ? forcedElapsedMs
        : Math.max(0, performance.now() - questionStartAt);

    const prevEnemyHp = battleState.enemyHp;
    const prevPlayerHp = battleState.playerHp;

    const cardStat = currentCard ? getCardStat(workingProfile.id, currentCard.id) : { box: 1 };
    const boxBefore = cardStat.box;

    // Disable inputs on current question
    container
      .querySelectorAll(
        '.battle-option-btn, .battle-skill-btn, .order-chip, #kr-hint-btn, #kr-order-clear, #kr-order-submit, #kr-spell-input, #kr-spell-submit',
      )
      .forEach((btn) => {
        btn.disabled = true;
      });

    // Highlight selected/correct choice for meaning / listen / talk
    if (
      currentQuestion.type === 'meaning' ||
      currentQuestion.type === 'listen' ||
      currentQuestion.type === 'talk'
    ) {
      container.querySelectorAll('.battle-option-btn').forEach((btn) => {
        const val = btn.dataset.optionValue;
        if (val === currentQuestion.answer) {
          btn.classList.add('is-correct');
        } else if (!correct && val === givenValue) {
          btn.classList.add('is-wrong');
        }
      });
    }

    // Record learning attempt and XP/skill progression for the main question once.
    if (currentCard) {
      reviewedWordEntries.push({
        id: currentCard.id,
        word: currentCard.word,
        zh: cardMeaning(currentCard),
        correct,
      });
    }
    recordAttempt(workingProfile.id, {
      cardId: currentCard?.id ?? null,
      type: currentQuestion.type,
      correct,
      hintLevel,
      monsterId: monster.id,
    });

    const skill = SKILL_BY_TYPE[currentQuestion.type] || monster.skill || 'vocab';
    const prog = applyResult(workingProfile, {
      box: boxBefore,
      correct,
      hintLevel,
      skill,
    });
    workingProfile = prog.profile;
    totalGainedXp += prog.gainedXp;
    let turnRankUp = prog.rankUp;
    if (prog.levelUp) didLevelUp = true;
    if (prog.rankUp) didRankUp = true;

    if (!correct) {
      persistWorkingProfile();
      const counterCtx = {
        givenValue,
        boxBefore,
        mainElapsedMs: elapsedMs,
        prevEnemyHp,
        prevPlayerHp,
      };
      if (cliteModeEnabled) {
        startCliteDodgePhase(counterCtx);
        return;
      }
      const dodgeQ = buildDodgeQuestion(currentCard?.id ?? null, givenValue);
      if (dodgeQ) {
        startDodgePhase(dodgeQ, counterCtx);
      } else {
        finishCounterPhase({ ...counterCtx, dodged: false });
      }
      return;
    }

    const shouldForceCrit =
      Boolean(typeof window !== 'undefined' && window.__kr) &&
      (debugForceNextCrit || Boolean(window.__kr._pendingForceCrit));
    if (shouldForceCrit) {
      debugForceNextCrit = false;
      window.__kr._pendingForceCrit = false;
    }
    const effectiveElapsedMs = shouldForceCrit ? 0 : elapsedMs;
    const effectiveLimitMs = shouldForceCrit
      ? Math.max(1000, currentTimeLimitMs || 8000)
      : currentTimeLimitMs;

    const currentStatsMap = getCardStats(workingProfile.id);
    const activeRuneMult = currentCard
      ? runeDamageMultiplier(currentCard.id, workingProfile.equippedRunes, currentStatsMap)
      : 1;

    const { state: nextState, events } = answer(battleState, {
      correct: true,
      box: boxBefore,
      questionType: currentQuestion.type,
      cardTopic: currentCard?.topic || null,
      runeMult: activeRuneMult,
      elapsedMs: effectiveElapsedMs,
      limitMs: effectiveLimitMs,
      hintLevel,
      skillMult: activeSkill?.skillMult || 1,
    });
    battleState = nextState;

    if (battleState.status === 'win') {
      workingProfile = recordMonsterWin(workingProfile, monster.id);
    }
    if (battleState.status === 'win' && monster.isBoss) {
      const bossRes = applyBossClear(workingProfile, monster);
      workingProfile = bossRes.profile;
      if (bossRes.firstClear) {
        bossClearReward = {
          title: bossRes.title,
          hintScrollsGained: bossRes.hintScrollsGained,
        };
      }
      if (bossRes.rankUp) {
        didRankUp = true;
        turnRankUp = true;
      }
    }

    persistWorkingProfile();

    // Sound effects & victory fanfare
    if (events.includes('win')) {
      audio.bgm('victory');
    } else if (events.includes('crit') || events.includes('weak')) {
      audio.sfx('crit');
    } else if (events.includes('hit')) {
      audio.sfx('hit');
    }
    if (events.includes('heal')) {
      schedule(() => audio.sfx('heal'), 160);
    }
    if (prog.levelUp || turnRankUp) {
      schedule(() => audio.sfx('levelup'), 260);
    }
    if (events.includes('bossPhase2')) {
      schedule(() => activateBossPhase2Visuals(), 280);
    }

    const is3dMode = Boolean(arenaHandle);

    // Update HUD: in 3D mode defer HP bar movement until visual impact; 2D updates immediately
    if (is3dMode) {
      syncStageHud({ enemyHp: prevEnemyHp, playerHp: prevPlayerHp });
    } else {
      syncStageHud();
    }
    syncHintButton();

    if (battleState.status === 'win') {
      const retreatBtn = container.querySelector('#kr-retreat-btn');
      const retreatBar = container.querySelector('#kr-retreat-confirm');
      if (retreatBtn) retreatBtn.disabled = true;
      if (retreatBar) retreatBar.hidden = true;
      confirmRetreat = false;
    }

    renderFeedbackArea({
      correct: true,
      givenValue,
      events,
      gainedXp: prog.gainedXp,
      runeMult: activeRuneMult,
    });

    if (is3dMode) {
      playCombatAnimations3d(events, { prevEnemyHp, prevPlayerHp });
    } else {
      playCombatAnimations(events, givenValue);
    }
  }

  function renderFeedbackArea({ correct, givenValue, events, gainedXp, dodged = false, runeMult = 1 }) {
    const feedbackRoot = container.querySelector('#kr-battle-feedback');
    if (!feedbackRoot) return;
    feedbackRoot.textContent = '';

    // Collapse the resolved question & hints so the command box stays compact and never covers the hero.
    const commandBox = container.querySelector('#kr-battle-command-box');
    const questionArea = container.querySelector('#kr-battle-question-area');
    const hintBox = container.querySelector('#kr-battle-hints');
    if (commandBox) commandBox.classList.remove('is-order-mode');
    if (questionArea) {
      questionArea.classList.remove('is-order-mode');
      questionArea.hidden = true;
    }
    if (hintBox) hintBox.hidden = true;

    const battleFinished = battleState.status === 'win' || battleState.status === 'lose';
    const nextLabel = battleFinished ? t('battle.viewResultBtn') : t('battle.nextBtn');
    const speakTarget = currentCard?.example || currentCard?.word || currentQuestion.answer || '';

    const cardEl = el('div', `battle-feedback-card ${correct ? 'is-correct' : 'is-wrong'}`);
    const topRow = el('div', 'battle-feedback-top');

    if (correct) {
      topRow.appendChild(el('strong', 'battle-feedback-title', `✨ ${t('battle.correctBanner')}`));

      const tags = [];
      if (battleState.lastDamage > 0) tags.push(`-${battleState.lastDamage} HP`);
      if (gainedXp > 0) tags.push(`+${gainedXp} XP`);
      if ((activeSkill?.skillMult || 1) > 1) tags.push(t('battle.skillSpellTag'));
      if (events.includes('crit')) tags.push(t('battle.critTag'));
      if (events.includes('topicWeak')) {
        tags.push(t('battle.topicWeakTag'));
      } else if (events.includes('weak')) {
        tags.push(t('battle.weakTag'));
      }
      if (events.includes('rune') && runeMult > 1) {
        tags.push(t('battle.runeTag', { pct: Math.round((runeMult - 1) * 100) }));
      }
      if (events.includes('heal')) tags.push(t('battle.healTag'));

      const tagsWrap = el('div', 'battle-feedback-tags');
      for (const tag of tags) {
        tagsWrap.appendChild(el('span', 'battle-tag', tag));
      }
      topRow.appendChild(tagsWrap);
      cardEl.appendChild(topRow);

      if (events.includes('bossPhase2')) {
        cardEl.appendChild(
          el(
            'div',
            'battle-phase-alert is-boss-phase2',
            `${t('battle.bossPhase2Banner')} — ${t('battle.bossPhase2Desc', {
              topic: monster.weakTopic ? topicName(monster.weakTopic) : '',
            })}`,
          ),
        );
      }
      const cfg = currentQuestionConfig(monster, battleState);
      if (events.includes('phase') && cfg.phaseName) {
        const weakText = cfg.weaknessLabel
          ? ` (${t('battle.weaknessPrefix')}${cfg.weaknessLabel})`
          : '';
        cardEl.appendChild(
          el(
            'div',
            'battle-phase-alert',
            t('battle.phaseBanner', { phase: battleState.phase, name: cfg.phaseName, weak: weakText }),
          ),
        );
      }

      if (currentCard) {
        const recap = el('div', 'battle-word-recap');
        recap.appendChild(el('span', 'recap-word', currentCard.word));
        if (currentCard.ipa) {
          recap.appendChild(el('span', 'recap-ipa', currentCard.ipa));
        }
        recap.appendChild(el('span', 'recap-zh', cardMeaning(currentCard)));
        cardEl.appendChild(recap);
      }
    } else {
      if (dodged) {
        topRow.appendChild(el('strong', 'battle-feedback-title', `⚡ ${t('battle.dodgeSuccessBanner')}`));
        topRow.appendChild(el('span', 'battle-tag is-dodge', t('battle.dodgeSuccessTag')));
      } else {
        const counterDmg = battleState.lastCounterDamage || counterDamageFor(battleState);
        topRow.appendChild(el('strong', 'battle-feedback-title', `💥 ${t('battle.wrongBanner')}`));
        topRow.appendChild(el('span', 'battle-tag is-danger', `-${counterDmg} HP`));
      }
      cardEl.appendChild(topRow);

      const givenCard =
        currentQuestion.type === 'meaning' && typeof givenValue === 'string'
          ? allCards.find(
              (c) => typeof c.word === 'string' && c.word.toLowerCase() === givenValue.toLowerCase(),
            ) || null
          : null;
      const fallbackText = buildFallbackExplanation({
        question: currentQuestion,
        card: currentCard,
        givenCard,
        given: givenValue,
      });

      const mentorBox = el('div', 'battle-mentor-box');
      const mentorHeader = el('div', 'battle-mentor-header');
      mentorHeader.appendChild(el('span', '', `🧙 ${t('battle.mentorTitle')}`));
      if (speakTarget) {
        const speakMiniBtn = el('button', 'btn-ghost battle-speak-mini', `🔊 ${t('battle.speakBtn')}`);
        speakMiniBtn.type = 'button';
        speakMiniBtn.id = 'kr-feedback-speak';
        mentorHeader.appendChild(speakMiniBtn);
      }
      mentorBox.appendChild(mentorHeader);

      const mentorSlot = el('div', 'battle-mentor-body');
      mentorSlot.id = 'kr-battle-mentor-slot';
      mentorBox.appendChild(mentorSlot);

      if (currentCard?.example) {
        const exampleWrap = el('div', 'battle-mentor-example');
        exampleWrap.appendChild(el('div', '', currentCard.example));
        const exTrans = cardExampleTranslation(currentCard);
        if (exTrans) {
          exampleWrap.appendChild(el('div', 'battle-mentor-example-zh', exTrans));
        }
        mentorBox.appendChild(exampleWrap);
      }

      cardEl.appendChild(mentorBox);

      if (typeof onExplain === 'function') {
        onExplain(mentorSlot, {
          mode: currentQuestion.type,
          prompt: currentQuestion.prompt || currentQuestion.taunt || '',
          expectedCard: currentCard,
          givenCard,
          given: givenValue,
          fallbackText,
        });
      } else {
        mentorSlot.textContent = fallbackText;
      }
    }

    const actions = el('div', 'battle-feedback-actions');
    if (correct && speakTarget) {
      const speakBtn = el('button', 'btn-secondary battle-speak-btn', `🔊 ${t('battle.speakBtn')}`);
      speakBtn.type = 'button';
      speakBtn.id = 'kr-feedback-speak';
      actions.appendChild(speakBtn);
    }

    const nextBtn = el('button', 'btn-primary', nextLabel);
    nextBtn.type = 'button';
    nextBtn.id = 'kr-feedback-next';
    actions.appendChild(nextBtn);
    cardEl.appendChild(actions);

    feedbackRoot.appendChild(cardEl);
    feedbackRoot.hidden = false;

    feedbackRoot.querySelector('#kr-feedback-speak')?.addEventListener('click', () => {
      speak(speakTarget);
    });

    let proceeded = false;
    const proceed = () => {
      if (proceeded || closed || isAnimating) return;
      proceeded = true;
      audio.sfx('click');
      try {
        if (battleFinished) {
          transitionToResultScreen();
        } else {
          startNextTurn();
        }
      } catch (err) {
        toast(err?.message || t('battle.questionError'));
        closeOverlay('error');
      }
    };

    nextBtn.addEventListener('click', proceed);

    // Focus 下一題 so Enter immediately advances after feedback becomes visible (in 3D mode, setInputsLocked(false) re-focuses after animation)
    feedbackUnlockedAt = performance.now() + 120;
    if (!arenaHandle) {
      schedule(focusFeedbackNextBtn, 30);
    }
  }

  function renderOrderControls() {
    const trayEl = container.querySelector('#kr-order-tray');
    const bankEl = container.querySelector('#kr-order-bank');
    const progressEl = container.querySelector('#kr-order-progress');
    const submitBtn = container.querySelector('#kr-order-submit');
    const clearBtn = container.querySelector('#kr-order-clear');
    if (!trayEl || !bankEl || !currentQuestion) return;

    const placedSet = new Set(placedOrderIndices);
    if (placedSet.has(selectedOrderBankIndex) || selectedOrderBankIndex >= currentQuestion.tokens.length) {
      const firstUnused = currentQuestion.tokens.findIndex((_, i) => !placedSet.has(i));
      selectedOrderBankIndex = firstUnused >= 0 ? firstUnused : 0;
    }

    trayEl.textContent = '';
    if (placedOrderIndices.length === 0) {
      trayEl.appendChild(el('span', 'order-tray-placeholder', t('battle.orderTrayEmpty')));
    } else {
      placedOrderIndices.forEach((tokIdx, pos) => {
        const chip = el('button', 'order-chip is-placed', currentQuestion.tokens[tokIdx]);
        chip.type = 'button';
        chip.dataset.placedPos = String(pos);
        chip.disabled = isResolved;
        chip.addEventListener('click', () => {
          if (isResolved || performance.now() < inputUnlockedAt) return;
          if (pos >= 0 && pos < placedOrderIndices.length) {
            audio.sfx('click');
            placedOrderIndices.splice(pos, 1);
            selectedOrderBankIndex = tokIdx;
            renderOrderControls();
          }
        });
        trayEl.appendChild(chip);
      });
    }

    if (currentQuestion.ending) {
      trayEl.appendChild(el('span', 'order-ending-chip', currentQuestion.ending));
    }

    bankEl.textContent = '';
    currentQuestion.tokens.forEach((tok, idx) => {
      const isUsed = placedSet.has(idx);
      const isSel = !isUsed && !isResolved && idx === selectedOrderBankIndex;
      const chip = el(
        'button',
        `order-chip is-bank${isUsed ? ' is-used' : ''}${isSel ? ' is-selected' : ''}`,
      );
      chip.type = 'button';
      chip.dataset.bankIndex = String(idx);
      chip.disabled = isUsed || isResolved;
      if (idx < 10) {
        chip.appendChild(el('span', 'order-chip-key', idx === 9 ? '0' : String(idx + 1)));
      }
      chip.appendChild(el('span', 'order-chip-text', tok));
      chip.addEventListener('click', () => {
        if (isResolved || performance.now() < inputUnlockedAt) return;
        if (!placedOrderIndices.includes(idx)) {
          audio.sfx('click');
          placedOrderIndices.push(idx);
          renderOrderControls();
        }
      });
      bankEl.appendChild(chip);
    });

    if (progressEl) {
      progressEl.textContent = t('battle.orderProgress', {
        picked: placedOrderIndices.length,
        total: currentQuestion.tokens.length,
      });
    }
    if (submitBtn) {
      submitBtn.disabled = isResolved || placedOrderIndices.length !== currentQuestion.tokens.length;
    }
    if (clearBtn) {
      clearBtn.disabled = isResolved || placedOrderIndices.length === 0;
    }
  }

  function createSpriteWithFallback({ src, facingClass, svgHtml, fallbackName, nameId = '' }) {
    const frame = el('div', `stage-sprite-frame ${facingClass}`);

    const placeholder = el('div', 'stage-placeholder');
    const svgWrap = el('div', 'stage-placeholder-svg');
    // svgHtml comes exclusively from trusted static SVG builders (renderChibiSvg / renderMonsterSvg).
    svgWrap.innerHTML = svgHtml;
    const labelEl = el('span', 'stage-placeholder-name', fallbackName);
    if (nameId) labelEl.id = nameId;
    placeholder.appendChild(svgWrap);
    placeholder.appendChild(labelEl);
    frame.appendChild(placeholder);

    if (src) {
      const img = el('img', 'stage-sprite-img');
      img.alt = '';
      img.decoding = 'async';
      img.setAttribute('aria-hidden', 'true');

      img.addEventListener('load', () => {
        if (closed) return;
        img.hidden = false;
        frame.classList.add('has-art');
      });
      img.addEventListener('error', () => {
        img.hidden = true;
        frame.classList.remove('has-art');
      });

      // Defer setting img.src until 2D fallback is actually activated (skip network loads in 3D mode).
      deferred2dImages.push({ img, src });
      frame.appendChild(img);
    }

    return frame;
  }

  function mountBattleShell() {
    container.hidden = false;
    container.textContent = '';

    const overlay = el('div', 'battle-overlay');
    overlay.id = 'kr-battle-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', displayMonsterName);

    const shell = el('div', 'battle-shell');

    // === 16:9 JRPG Stage ===
    const arena = el('section', `battle-arena is-theme-${artConfig.theme}`);
    arena.id = 'kr-battle-arena';
    arena.setAttribute('aria-label', t('battle.stageAria'));

    // 3D canvas host (shown when WebGL + hero VRM succeed; hidden/empty in 2D fallback)
    const arenaCanvasHost = el('div', 'arena-canvas-host');
    arenaCanvasHost.id = 'kr-arena-canvas-host';
    arenaCanvasHost.setAttribute('aria-hidden', 'true');
    arena.appendChild(arenaCanvasHost);

    if (artConfig.bg) {
      const bgImg = el('img', 'stage-bg-img');
      bgImg.alt = '';
      bgImg.decoding = 'async';
      bgImg.setAttribute('aria-hidden', 'true');
      bgImg.addEventListener('load', () => {
        if (closed) return;
        bgImg.hidden = false;
        arena.classList.add('has-bg-art');
      });
      bgImg.addEventListener('error', () => {
        bgImg.hidden = true;
        arena.classList.remove('has-bg-art');
      });
      // Defer loading bg-town.jpg / bg-forest.jpg unless 2D fallback is used.
      deferred2dImages.push({ img: bgImg, src: artConfig.bg });
      arena.appendChild(bgImg);
    }

    arena.appendChild(el('div', 'stage-scrim'));

    // Top bar: Turn · Combo pill (+ optional persistent Daily Dungeon stage banner)
    const stageTopbar = el('div', 'stage-topbar');
    if (bannerText) {
      const dailyBanner = el('div', 'stage-daily-banner', bannerText);
      dailyBanner.id = 'kr-stage-daily-banner';
      stageTopbar.appendChild(dailyBanner);
    }
    const turnComboPill = el('div', 'stage-turn-pill');
    turnComboPill.id = 'kr-stage-turn-combo';
    stageTopbar.appendChild(turnComboPill);
    arena.appendChild(stageTopbar);

    // Boss phase/weakness badges (placed directly under enemy HP HUD so 375x812 top bar never crowds between the two HP cards)
    const stageMetaRight = el('div', 'stage-meta-right');
    stageMetaRight.id = 'kr-enemy-badges';
    const phasePill = el('span', 'stage-phase-pill');
    phasePill.id = 'kr-stage-phase-pill';
    phasePill.hidden = true;
    const weakPill = el('span', 'stage-weakness-pill');
    weakPill.id = 'kr-stage-weakness-pill';
    weakPill.hidden = true;
    stageMetaRight.appendChild(phasePill);
    stageMetaRight.appendChild(weakPill);

    // Actors row
    const stageFloor = el('div', 'stage-floor');

    // Player side (left, facing right)
    const playerActor = el('div', 'stage-actor stage-actor-player');
    playerActor.id = 'kr-stage-player';

    const playerFloats = el('div', 'battle-float-anchor is-player');
    playerFloats.id = 'kr-player-floats';
    playerActor.appendChild(playerFloats);

    const playerHead = el('div', 'stage-head-hud is-player kr-dq-panel');
    playerHead.id = 'kr-player-hud';

    const playerHudRow = el('div', 'hero-hud-layout');

    // Hero portrait (assets/art/hero-portrait.png with safe SVG fallback)
    const portraitBox = el('div', 'hero-hud-portrait');
    const portraitSvg = el('div', 'hero-hud-portrait-fallback');
    // Static trusted SVG builder (same as 2D chibi fallback)
    portraitSvg.innerHTML = renderChibiSvg(workingProfile.hair, workingProfile.outfit);
    portraitBox.appendChild(portraitSvg);
    const portraitImg = el('img', 'hero-hud-portrait-img');
    portraitImg.alt = workingProfile.name;
    portraitImg.decoding = 'async';
    portraitImg.addEventListener('load', () => {
      if (closed) return;
      portraitBox.classList.add('has-portrait');
    });
    portraitImg.addEventListener('error', () => {
      portraitImg.hidden = true;
      portraitBox.classList.remove('has-portrait');
    });
    portraitImg.src = HERO_PORTRAIT_ART;
    portraitBox.appendChild(portraitImg);
    playerHudRow.appendChild(portraitBox);

    const playerHudInfo = el('div', 'hero-hud-info');
    const playerNameLine = el('div', 'stage-name-row');
    const playerNameEl = el('span', 'stage-actor-name kr-dq-title', workingProfile.name);
    playerNameEl.id = 'kr-battle-player-name';
    const playerRankEl = el('span', 'rank-badge battle-rank-pill');
    playerRankEl.id = 'kr-battle-player-rank';
    const playerLvEl = el('span', 'stage-actor-sub');
    playerLvEl.id = 'kr-battle-player-lv';
    playerNameLine.appendChild(playerNameEl);
    playerNameLine.appendChild(playerRankEl);
    playerNameLine.appendChild(playerLvEl);
    playerHudInfo.appendChild(playerNameLine);

    // Player HP bar
    const playerHpWrap = el('div', 'stage-bar-group');
    const playerHpLabels = el('div', 'stage-bar-labels');
    playerHpLabels.appendChild(el('span', '', t('common.hp')));
    const playerHpText = el('span', '');
    playerHpText.id = 'kr-player-hp-text';
    playerHpLabels.appendChild(playerHpText);
    const playerHpTrack = el('div', 'stage-bar-track');
    const playerHpFill = el('div', 'stage-bar-fill is-player-hp');
    playerHpFill.id = 'kr-player-hp-fill';
    playerHpTrack.appendChild(playerHpFill);
    playerHpWrap.appendChild(playerHpLabels);
    playerHpWrap.appendChild(playerHpTrack);
    playerHudInfo.appendChild(playerHpWrap);

    // Player MP 4-step segmented bar
    const playerMpWrap = el('div', 'stage-bar-group is-mp');
    const playerMpLabels = el('div', 'stage-bar-labels');
    playerMpLabels.appendChild(el('span', '', t('common.mp')));
    const playerMpText = el('span', '');
    playerMpText.id = 'kr-player-mp-text';
    playerMpLabels.appendChild(playerMpText);
    const playerMpTrack = el('div', 'stage-bar-track is-mp');
    const playerMpFill = el('div', 'stage-bar-fill is-player-mp');
    playerMpFill.id = 'kr-player-mp-fill';
    playerMpTrack.appendChild(playerMpFill);
    const playerMpSteps = el('div', 'mp-steps-overlay');
    playerMpSteps.id = 'kr-player-mp-steps';
    playerMpSteps.setAttribute('aria-hidden', 'true');
    for (let s = 0; s < MP_STEP_MAX; s += 1) {
      playerMpSteps.appendChild(el('span', 'mp-step-seg'));
    }
    playerMpTrack.appendChild(playerMpSteps);
    playerMpWrap.appendChild(playerMpLabels);
    playerMpWrap.appendChild(playerMpTrack);
    playerHudInfo.appendChild(playerMpWrap);

    playerHudRow.appendChild(playerHudInfo);
    playerHead.appendChild(playerHudRow);

    playerActor.appendChild(playerHead);
    playerActor.appendChild(
      createSpriteWithFallback({
        src: HERO_ART,
        facingClass: 'is-facing-right',
        svgHtml: renderChibiSvg(workingProfile.hair, workingProfile.outfit),
        fallbackName: workingProfile.name,
      }),
    );

    // Enemy side (right, facing left)
    const enemyActor = el('div', 'stage-actor stage-actor-enemy');
    enemyActor.id = 'kr-stage-enemy';

    const enemyFloats = el('div', 'battle-float-anchor is-enemy');
    enemyFloats.id = 'kr-enemy-floats';
    enemyActor.appendChild(enemyFloats);

    const enemyHead = el('div', 'stage-head-hud is-enemy kr-dq-panel');
    enemyHead.id = 'kr-enemy-hud';
    const enemyNameLine = el('div', 'stage-name-row');
    enemyNameLine.appendChild(el('span', 'stage-actor-name kr-dq-title', displayMonsterName));
    enemyNameLine.appendChild(el('span', 'stage-actor-sub', monster.nameEn));
    enemyHead.appendChild(enemyNameLine);

    const enemyHpWrap = el('div', 'stage-bar-group');
    const enemyHpLabels = el('div', 'stage-bar-labels');
    enemyHpLabels.appendChild(el('span', '', t('common.hp')));
    const enemyHpText = el('span', '');
    enemyHpText.id = 'kr-enemy-hp-text';
    enemyHpLabels.appendChild(enemyHpText);
    const enemyHpTrack = el('div', 'stage-bar-track');
    const enemyHpFill = el('div', 'stage-bar-fill is-enemy-hp');
    enemyHpFill.id = 'kr-enemy-hp-fill';
    enemyHpTrack.appendChild(enemyHpFill);
    enemyHpWrap.appendChild(enemyHpLabels);
    enemyHpWrap.appendChild(enemyHpTrack);
    enemyHead.appendChild(enemyHpWrap);

    const enemyHudStack = el('div', 'enemy-hud-stack');
    enemyHudStack.id = 'kr-enemy-hud-stack';
    enemyHudStack.appendChild(enemyHead);
    enemyHudStack.appendChild(stageMetaRight);

    enemyActor.appendChild(enemyHudStack);
    enemyActor.appendChild(
      createSpriteWithFallback({
        src: artConfig.sprite,
        facingClass: 'is-facing-left',
        svgHtml: renderMonsterSvg(monster.id),
        fallbackName: displayMonsterName,
      }),
    );

    stageFloor.appendChild(playerActor);
    stageFloor.appendChild(enemyActor);
    arena.appendChild(stageFloor);

    // FX layers on top of stage
    const spellLayer = el('div', 'stage-spell-layer');
    spellLayer.id = 'kr-stage-spell-layer';
    spellLayer.setAttribute('aria-hidden', 'true');
    arena.appendChild(spellLayer);

    const flashLayer = el('div', 'stage-flash-layer');
    flashLayer.setAttribute('aria-hidden', 'true');
    arena.appendChild(flashLayer);

    const critBanner = el('div', 'stage-crit-banner', t('battle.critBanner'));
    critBanner.id = 'kr-stage-crit-banner';
    critBanner.setAttribute('aria-hidden', 'true');
    arena.appendChild(critBanner);

    // B5: Critical hit anime cut-in overlay (assets/art/hero-cutin.png + diagonal teal-gold band)
    const cutInLayer = el('div', 'stage-cutin-layer');
    cutInLayer.id = 'kr-stage-cutin';
    cutInLayer.setAttribute('aria-hidden', 'true');
    cutInLayer.hidden = true;

    const cutInBand = el('div', 'cutin-band');
    const cutInArtWrap = el('div', 'cutin-art-wrap');
    const cutInImg = el('img', 'cutin-art-img');
    cutInImg.alt = '';
    cutInImg.decoding = 'async';
    cutInImg.addEventListener('error', () => {
      cutInImg.hidden = true;
    });
    cutInImg.src = HERO_CUTIN_ART;
    cutInArtWrap.appendChild(cutInImg);

    const cutInLabelWrap = el('div', 'cutin-label-wrap');
    cutInLabelWrap.appendChild(el('span', 'cutin-kicker', 'CRITICAL SPELL'));
    cutInLabelWrap.appendChild(el('div', 'cutin-title kr-dq-title', `「${t('battle.cutInTitle')}」`));

    cutInBand.appendChild(cutInArtWrap);
    cutInBand.appendChild(cutInLabelWrap);
    cutInLayer.appendChild(cutInBand);
    arena.appendChild(cutInLayer);

    const arenaFloatLayer = el('div', 'arena-float-layer');
    arenaFloatLayer.id = 'kr-arena-float-layer';
    arenaFloatLayer.setAttribute('aria-hidden', 'true');
    arena.appendChild(arenaFloatLayer);

    // Center-bottom combat narration line (no panel, crisp white text with black stroke)
    const narrationEl = el('div', 'battle-narration-line');
    narrationEl.id = 'kr-battle-narration';
    narrationEl.setAttribute('aria-live', 'polite');
    narrationEl.hidden = true;
    arena.appendChild(narrationEl);

    shell.appendChild(arena);

    // === DQ-inspired Command Box (overlays bottom-left in 3D mode; sits below stage in 2D mode) ===
    const commandBox = el('section', 'battle-command-box kr-dq-panel');
    commandBox.id = 'kr-battle-command-box';
    commandBox.setAttribute('aria-label', t('battle.commandAria'));

    const hintsBox = el('div', 'battle-hints-box');
    hintsBox.id = 'kr-battle-hints';
    hintsBox.hidden = true;
    commandBox.appendChild(hintsBox);

    const questionArea = el('div', 'battle-question-area');
    questionArea.id = 'kr-battle-question-area';
    commandBox.appendChild(questionArea);

    const dodgeArea = el('div', 'battle-dodge-area');
    dodgeArea.id = 'kr-battle-dodge-area';
    dodgeArea.setAttribute('aria-label', t('battle.dodgeAria'));
    dodgeArea.hidden = true;
    commandBox.appendChild(dodgeArea);

    const feedbackArea = el('div', 'battle-feedback-area');
    feedbackArea.id = 'kr-battle-feedback';
    feedbackArea.hidden = true;
    commandBox.appendChild(feedbackArea);

    const retreatBar = el('div', 'battle-retreat-confirm');
    retreatBar.id = 'kr-retreat-confirm';
    retreatBar.hidden = true;
    retreatBar.appendChild(el('span', 'battle-retreat-confirm-text', t('battle.retreatConfirm')));
    const retreatActions = el('div', 'battle-retreat-confirm-actions');
    const retreatCancel = el('button', 'btn-ghost', t('battle.retreatCancel'));
    retreatCancel.type = 'button';
    retreatCancel.id = 'kr-retreat-cancel';
    const retreatOk = el('button', 'btn-danger', t('battle.retreatOk'));
    retreatOk.type = 'button';
    retreatOk.id = 'kr-retreat-ok';
    retreatOk.disabled = true;
    retreatActions.appendChild(retreatCancel);
    retreatActions.appendChild(retreatOk);
    retreatBar.appendChild(retreatActions);
    commandBox.appendChild(retreatBar);

    const toolbar = el('div', 'battle-toolbar');
    const hintBtn = el('button', 'battle-util-btn battle-hint-btn');
    hintBtn.type = 'button';
    hintBtn.id = 'kr-hint-btn';
    const retreatBtn = el('button', 'battle-util-btn battle-retreat-btn', t('battle.retreatBtn'));
    retreatBtn.type = 'button';
    retreatBtn.id = 'kr-retreat-btn';
    toolbar.appendChild(hintBtn);
    toolbar.appendChild(retreatBtn);
    commandBox.appendChild(toolbar);

    shell.appendChild(commandBox);

    const tutorialHost = el('div', 'battle-tutorial-backdrop');
    tutorialHost.id = 'kr-battle-tutorial';
    tutorialHost.hidden = true;
    overlay.appendChild(shell);
    overlay.appendChild(tutorialHost);
    container.appendChild(overlay);

    // Bind toolbar controls once
    hintBtn.addEventListener('click', triggerUseHint);

    const hideRetreatConfirm = () => {
      confirmRetreat = false;
      retreatArmedAt = 0;
      retreatBar.hidden = true;
      retreatOk.disabled = true;
    };

    retreatBtn.addEventListener('click', () => {
      if (isAnimating) return;
      audio.sfx('click');
      if (confirmRetreat) {
        hideRetreatConfirm();
        return;
      }
      confirmRetreat = true;
      retreatArmedAt = performance.now() + RETREAT_ARM_MS;
      retreatBar.hidden = false;
      retreatOk.disabled = true;
      schedule(() => {
        if (confirmRetreat) {
          retreatOk.disabled = false;
        }
      }, RETREAT_ARM_MS);
    });

    retreatCancel.addEventListener('click', () => {
      audio.sfx('click');
      hideRetreatConfirm();
    });

    retreatOk.addEventListener('click', () => {
      if (isAnimating || !confirmRetreat || performance.now() < retreatArmedAt) return;
      audio.sfx('click');
      closeOverlay('retreat');
    });
  }

  function renderSkillMenu() {
    const questionArea = container.querySelector('#kr-battle-question-area');
    const dodgeArea = container.querySelector('#kr-battle-dodge-area');
    const feedbackArea = container.querySelector('#kr-battle-feedback');
    const retreatBar = container.querySelector('#kr-retreat-confirm');
    const retreatOk = container.querySelector('#kr-retreat-ok');
    if (!questionArea) return;

    isSkillMenuPhase = true;
    currentQuestion = null;
    currentCard = null;
    isResolved = false;
    hintLevel = 0;
    selectedSkillIndex = 0;
    confirmRetreat = false;
    retreatArmedAt = 0;

    const commandBox = container.querySelector('#kr-battle-command-box');
    if (commandBox) commandBox.classList.remove('is-order-mode');
    questionArea.classList.remove('is-order-mode');
    questionArea.hidden = false;
    if (dodgeArea) {
      dodgeArea.textContent = '';
      dodgeArea.hidden = true;
    }
    if (feedbackArea) {
      feedbackArea.textContent = '';
      feedbackArea.hidden = true;
    }
    if (retreatBar) retreatBar.hidden = true;
    if (retreatOk) retreatOk.disabled = true;

    renderHintBox();
    syncStageHud();
    syncHintButton();

    questionArea.textContent = '';

    const header = el('div', 'dq-panel-header');
    header.appendChild(el('div', 'dq-panel-title kr-dq-title', `「${t('battle.skillMenuTitle')}」`));
    header.appendChild(el('span', 'dq-panel-box', t('battle.skillMenuHint')));
    questionArea.appendChild(header);

    const grid = el('div', 'battle-skill-grid');
    grid.id = 'kr-battle-skill-grid';

    const cfg = currentQuestionConfig(monster, battleState);
    const activeWeakType = monster.isBoss
      ? monster.phases?.[battleState.phase]?.weakTo || null
      : monster.weakTo || null;

    battleSkills.forEach((skillDef, idx) => {
      const isWeakMatch = Boolean(activeWeakType && activeWeakType === skillDef.questionType);
      const btn = el(
        'button',
        `battle-skill-btn${idx === 0 ? ' is-selected' : ''}${skillDef.skillMult > 1 ? ' is-power' : ''}`,
      );
      btn.type = 'button';
      btn.dataset.skillIndex = String(idx);
      btn.dataset.skillId = skillDef.id;

      const cursorEl = el('span', 'option-cursor', '▶');
      cursorEl.setAttribute('aria-hidden', 'true');
      btn.appendChild(cursorEl);
      btn.appendChild(el('span', 'option-key', String(idx + 1)));

      const textCol = el('span', 'skill-btn-body');
      const nameRow = el('span', 'skill-btn-name-row');
      nameRow.appendChild(el('span', 'skill-btn-name', skillDef.name));
      if (isWeakMatch) {
        nameRow.appendChild(el('span', 'skill-weak-badge', t('battle.weakBadge')));
      }
      textCol.appendChild(nameRow);
      textCol.appendChild(el('span', 'skill-btn-desc', skillDef.desc));
      btn.appendChild(textCol);

      btn.addEventListener('mouseenter', () => {
        if (isSkillMenuPhase && !btn.disabled) setSelectedSkill(idx);
      });
      btn.addEventListener('focus', () => {
        if (isSkillMenuPhase && !btn.disabled) setSelectedSkill(idx);
      });
      btn.addEventListener('click', () => {
        if (!isSkillMenuPhase || isAnimating || performance.now() < inputUnlockedAt) return;
        setSelectedSkill(idx);
        audio.sfx('click');
        isSkillMenuPhase = false;
        activeSkill = skillDef;
        try {
          buildNextQuestion(skillDef.questionType);
          renderTurnContent();
        } catch (err) {
          toast(err?.message || t('battle.questionError'));
          closeOverlay('error');
        }
      });

      grid.appendChild(btn);
    });

    questionArea.appendChild(grid);
    inputUnlockedAt = performance.now() + 140;

    updateDebugBattleHook({
      getState: () => ({ ...battleState }),
      getQuestion: () => null,
      getCard: () => null,
      getDodge: () => null,
      getMonster: () => ({ ...monster }),
      getArena: () => arenaHandle,
      getSkill: () => (activeSkill ? { ...activeSkill } : null),
      isSkillMenu: () => isSkillMenuPhase,
      forceCrit: triggerDebugForceCrit,
      useSkill: triggerDebugUseSkill,
      triggerBossPhase2: triggerDebugBossPhase2,
    });
  }

  function startNextTurn() {
    const cfg = currentQuestionConfig(monster, battleState);
    if (cfg.questionType === 'talk') {
      isSkillMenuPhase = false;
      activeSkill = {
        id: 'talk',
        name: t('battle.skill.talk'),
        questionType: 'talk',
        skillMult: 1,
      };
      buildNextQuestion('talk');
      renderTurnContent();
      return;
    }
    renderSkillMenu();
  }

  function renderTurnContent() {
    const questionArea = container.querySelector('#kr-battle-question-area');
    const dodgeArea = container.querySelector('#kr-battle-dodge-area');
    const feedbackArea = container.querySelector('#kr-battle-feedback');
    const retreatBar = container.querySelector('#kr-retreat-confirm');
    const retreatOk = container.querySelector('#kr-retreat-ok');
    if (!questionArea || !currentQuestion) return;

    const commandBox = container.querySelector('#kr-battle-command-box');
    const isOrder = currentQuestion.type === 'order';
    if (commandBox) commandBox.classList.toggle('is-order-mode', isOrder);
    questionArea.classList.toggle('is-order-mode', isOrder);
    questionArea.hidden = false;
    if (dodgeArea) {
      dodgeArea.textContent = '';
      dodgeArea.hidden = true;
    }
    if (feedbackArea) {
      feedbackArea.textContent = '';
      feedbackArea.hidden = true;
    }
    if (retreatBar) retreatBar.hidden = true;
    if (retreatOk) retreatOk.disabled = true;
    confirmRetreat = false;
    retreatArmedAt = 0;

    renderHintBox();
    syncStageHud();
    syncHintButton();

    questionArea.textContent = '';
    selectedOptionIndex = 0;
    const cardBox = currentCard ? getCardStat(workingProfile.id, currentCard.id).box : null;

    if (currentQuestion.type === 'meaning') {
      const panelHeader = el('div', 'dq-panel-header');
      const titleWrap = el('div', 'dq-panel-title-wrap');
      titleWrap.appendChild(
        el(
          'div',
          'dq-panel-title kr-dq-title',
          `「${t('battle.skill.fireball')} · ${currentQuestion.prompt}」`,
        ),
      );
      if (cardBox) {
        titleWrap.appendChild(el('span', 'dq-panel-box', t('battle.boxLabel', { box: cardBox })));
      }
      panelHeader.appendChild(titleWrap);

      const timerRight = el('span', 'battle-timer-right');
      const critBadge = el('span', 'battle-crit-badge', t('battle.critWindow'));
      critBadge.id = 'kr-timer-crit';
      const timerLabel = el(
        'span',
        'battle-timer-label',
        `${(currentTimeLimitMs / 1000).toFixed(1)}${t('battle.timeSuffix')}`,
      );
      timerLabel.id = 'kr-timer-label';
      timerRight.appendChild(critBadge);
      timerRight.appendChild(timerLabel);
      panelHeader.appendChild(timerRight);
      questionArea.appendChild(panelHeader);

      const timerTrack = el('div', 'battle-timer-track');
      const timerFill = el('div', 'battle-timer-fill is-crit');
      timerFill.id = 'kr-timer-fill';
      timerFill.style.width = '100%';
      timerTrack.appendChild(timerFill);
      questionArea.appendChild(timerTrack);

      const grid = el('div', 'battle-options-grid');
      currentQuestion.options.forEach((opt, idx) => {
        const btn = el('button', `battle-option-btn is-spell-cmd${idx === 0 ? ' is-selected' : ''}`);
        btn.type = 'button';
        btn.dataset.optionIndex = String(idx);
        btn.dataset.optionValue = opt;

        const cursorEl = el('span', 'option-cursor', '▶');
        cursorEl.setAttribute('aria-hidden', 'true');
        btn.appendChild(cursorEl);
        btn.appendChild(el('span', 'option-key', String(idx + 1)));
        btn.appendChild(el('span', 'option-text', opt));

        btn.addEventListener('mouseenter', () => {
          if (!isResolved && !btn.disabled) setSelectedOption(idx);
        });
        btn.addEventListener('focus', () => {
          if (!isResolved && !btn.disabled) setSelectedOption(idx);
        });
        btn.addEventListener('click', () => {
          if (isResolved || performance.now() < inputUnlockedAt) return;
          setSelectedOption(idx);
          const isCorrect = isAnswerCorrect(currentQuestion, opt);
          handleSubmission(isCorrect, opt);
        });

        grid.appendChild(btn);
      });
      questionArea.appendChild(grid);
    } else if (currentQuestion.type === 'spell') {
      const panelHeader = el('div', 'dq-panel-header');
      const titleWrap = el('div', 'dq-panel-title-wrap');
      titleWrap.appendChild(
        el(
          'div',
          'dq-panel-title kr-dq-title',
          `「${t('battle.skill.spellslash')} · ${currentQuestion.prompt}」`,
        ),
      );
      if (cardBox) {
        titleWrap.appendChild(el('span', 'dq-panel-box', t('battle.boxLabel', { box: cardBox })));
      }
      panelHeader.appendChild(titleWrap);
      panelHeader.appendChild(el('span', 'battle-crit-badge', t('battle.skillSpellTag')));
      questionArea.appendChild(panelHeader);

      const spellForm = el('form', 'battle-spell-form');
      const spellInput = el('input', 'battle-spell-input');
      spellInput.type = 'text';
      spellInput.id = 'kr-spell-input';
      spellInput.autocomplete = 'off';
      spellInput.autocapitalize = 'none';
      spellInput.spellcheck = false;
      spellInput.placeholder = t('battle.spellPlaceholder');
      spellInput.setAttribute('aria-label', t('battle.spellPlaceholder'));

      const spellSubmit = el('button', 'btn-primary battle-spell-submit', t('battle.spellSubmit'));
      spellSubmit.type = 'submit';
      spellSubmit.id = 'kr-spell-submit';

      spellForm.appendChild(spellInput);
      spellForm.appendChild(spellSubmit);
      questionArea.appendChild(spellForm);

      spellForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (isResolved || performance.now() < inputUnlockedAt) return;
        const val = spellInput.value.trim();
        if (!val) return;
        const isCorrect = isAnswerCorrect(currentQuestion, val);
        handleSubmission(isCorrect, val);
      });

      schedule(() => {
        if (!closed && !isResolved) {
          spellInput.focus();
        }
      }, 40);
    } else if (currentQuestion.type === 'listen') {
      const panelHeader = el('div', 'dq-panel-header');
      const titleWrap = el('div', 'dq-panel-title-wrap');
      titleWrap.appendChild(
        el(
          'div',
          'dq-panel-title kr-dq-title',
          `「${t('battle.skill.listen')} · ${t('battle.listenHeaderSub')}」`,
        ),
      );
      if (cardBox) {
        titleWrap.appendChild(el('span', 'dq-panel-box', t('battle.boxLabel', { box: cardBox })));
      }
      panelHeader.appendChild(titleWrap);

      const timerRight = el('span', 'battle-timer-right');
      const critBadge = el('span', 'battle-crit-badge', t('battle.critWindow'));
      critBadge.id = 'kr-timer-crit';
      const timerLabel = el(
        'span',
        'battle-timer-label',
        `${(currentTimeLimitMs / 1000).toFixed(1)}${t('battle.timeSuffix')}`,
      );
      timerLabel.id = 'kr-timer-label';
      timerRight.appendChild(critBadge);
      timerRight.appendChild(timerLabel);
      panelHeader.appendChild(timerRight);
      questionArea.appendChild(panelHeader);

      const timerTrack = el('div', 'battle-timer-track');
      const timerFill = el('div', 'battle-timer-fill is-crit');
      timerFill.id = 'kr-timer-fill';
      timerFill.style.width = '100%';
      timerTrack.appendChild(timerFill);
      questionArea.appendChild(timerTrack);

      const listenBar = el('div', 'battle-listen-bar');
      const replayBtn = el('button', 'btn-secondary battle-listen-replay', `🔊 ${t('battle.listenReplay')}`);
      replayBtn.type = 'button';
      replayBtn.id = 'kr-listen-replay';
      listenBar.appendChild(replayBtn);
      questionArea.appendChild(listenBar);

      const listenFallback = el('div', 'battle-listen-fallback');
      listenFallback.id = 'kr-listen-fallback';
      listenFallback.hidden = true;
      listenFallback.appendChild(
        el('span', 'listen-fallback-word', `${t('battle.listenFallbackPrefix')}${currentQuestion.prompt}`),
      );
      questionArea.appendChild(listenFallback);

      let fallbackShown = false;
      const revealListenFallback = () => {
        if (closed) return;
        listenFallback.hidden = false;
        if (!fallbackShown) {
          fallbackShown = true;
          toast(t('battle.listenNoVoiceNotice'));
        }
      };

      const attemptSpeakListen = () => {
        const avail = getTtsAvailability();
        const spoken = speak(currentQuestion.prompt, { onError: revealListenFallback });
        if (!avail.supported || !spoken || (avail.voicesLoaded && !avail.hasEnglishVoice)) {
          revealListenFallback();
        }
      };

      replayBtn.addEventListener('click', attemptSpeakListen);

      // Speak the target word automatically when entering a listen turn (or reveal fallback if no voice)
      attemptSpeakListen();

      const grid = el('div', 'battle-options-grid');
      currentQuestion.options.forEach((opt, idx) => {
        const btn = el('button', `battle-option-btn is-spell-cmd${idx === 0 ? ' is-selected' : ''}`);
        btn.type = 'button';
        btn.dataset.optionIndex = String(idx);
        btn.dataset.optionValue = opt;

        const cursorEl = el('span', 'option-cursor', '▶');
        cursorEl.setAttribute('aria-hidden', 'true');
        btn.appendChild(cursorEl);
        btn.appendChild(el('span', 'option-key', String(idx + 1)));
        btn.appendChild(el('span', 'option-text', opt));

        btn.addEventListener('mouseenter', () => {
          if (!isResolved && !btn.disabled) setSelectedOption(idx);
        });
        btn.addEventListener('focus', () => {
          if (!isResolved && !btn.disabled) setSelectedOption(idx);
        });
        btn.addEventListener('click', () => {
          if (isResolved || performance.now() < inputUnlockedAt) return;
          setSelectedOption(idx);
          const isCorrect = isAnswerCorrect(currentQuestion, opt);
          handleSubmission(isCorrect, opt);
        });

        grid.appendChild(btn);
      });
      questionArea.appendChild(grid);
    } else if (currentQuestion.type === 'order') {
      const orderHeader = el('div', 'dq-panel-header battle-order-header');
      const titleWrap = el('div', 'dq-panel-title-wrap');
      titleWrap.appendChild(
        el('div', 'dq-panel-title kr-dq-title', `「${t('battle.skill.order')} · ${t('battle.orderHeaderSub')}」`),
      );
      if (cardBox) {
        titleWrap.appendChild(el('span', 'dq-panel-box', t('battle.boxLabel', { box: cardBox })));
      }
      orderHeader.appendChild(titleWrap);
      const progressEl = el('span', 'battle-order-progress');
      progressEl.id = 'kr-order-progress';
      orderHeader.appendChild(progressEl);
      questionArea.appendChild(orderHeader);

      const orderExTrans = currentCard ? cardExampleTranslation(currentCard) : '';
      if (orderExTrans) {
        questionArea.appendChild(el('div', 'order-zh-line', orderExTrans));
      }

      const tray = el('div', 'order-answer-tray');
      tray.id = 'kr-order-tray';
      tray.setAttribute('aria-label', t('battle.orderTrayAria'));
      questionArea.appendChild(tray);

      const bank = el('div', 'order-bank');
      bank.id = 'kr-order-bank';
      bank.setAttribute('aria-label', t('battle.orderBankAria'));
      questionArea.appendChild(bank);

      const orderActions = el('div', 'battle-order-actions');
      const clearBtn = el('button', 'btn-ghost', t('battle.orderClear'));
      clearBtn.type = 'button';
      clearBtn.id = 'kr-order-clear';
      clearBtn.title = t('battle.orderKeyHint');
      const submitBtn = el('button', 'btn-primary', t('battle.orderSubmit'));
      submitBtn.type = 'button';
      submitBtn.id = 'kr-order-submit';
      submitBtn.disabled = true;
      orderActions.appendChild(clearBtn);
      orderActions.appendChild(submitBtn);
      questionArea.appendChild(orderActions);

      renderOrderControls();

      clearBtn.addEventListener('click', () => {
        if (isResolved || performance.now() < inputUnlockedAt) return;
        audio.sfx('click');
        placedOrderIndices = [];
        renderOrderControls();
      });

      submitBtn.addEventListener('click', () => {
        if (isResolved || performance.now() < inputUnlockedAt) return;
        const chosenTokens = placedOrderIndices.map((i) => currentQuestion.tokens[i]);
        const isCorrect = isAnswerCorrect(currentQuestion, chosenTokens);
        const givenSentence = `${chosenTokens.join(' ')}${currentQuestion.ending || ''}`;
        handleSubmission(isCorrect, givenSentence);
      });
    } else {
      if (arenaHandle && monster.id === 'boss1') {
        arenaHandle.monsterAnim('wave').catch(() => {});
      }
      const talkHeader = el('div', 'dq-panel-header');
      talkHeader.appendChild(
        el('div', 'dq-panel-title kr-dq-title', `「${t('battle.skill.talk')} · ${t('battle.talkHeaderSub')}」`),
      );
      questionArea.appendChild(talkHeader);

      const tauntBox = el('div', 'battle-prompt-box is-taunt');
      tauntBox.appendChild(el('div', 'battle-taunt-text', `「${currentQuestion.taunt}」`));
      const speakBtn = el('button', 'btn-ghost battle-speak-mini', `🔊 ${t('battle.speakBtn')}`);
      speakBtn.type = 'button';
      speakBtn.id = 'kr-taunt-speak';
      speakBtn.addEventListener('click', () => {
        speak(currentQuestion.taunt);
      });
      tauntBox.appendChild(speakBtn);
      questionArea.appendChild(tauntBox);

      const stack = el('div', 'battle-options-stack');
      currentQuestion.options.forEach((opt, idx) => {
        const btn = el(
          'button',
          `battle-option-btn is-talk is-spell-cmd${idx === 0 ? ' is-selected' : ''}`,
        );
        btn.type = 'button';
        btn.dataset.talkIndex = String(idx);
        btn.dataset.optionValue = opt;

        const cursorEl = el('span', 'option-cursor', '▶');
        cursorEl.setAttribute('aria-hidden', 'true');
        btn.appendChild(cursorEl);
        btn.appendChild(el('span', 'option-key', String(idx + 1)));
        btn.appendChild(el('span', 'option-text', opt));

        btn.addEventListener('mouseenter', () => {
          if (!isResolved && !btn.disabled) setSelectedOption(idx);
        });
        btn.addEventListener('focus', () => {
          if (!isResolved && !btn.disabled) setSelectedOption(idx);
        });
        btn.addEventListener('click', () => {
          if (isResolved || performance.now() < inputUnlockedAt) return;
          setSelectedOption(idx);
          const isCorrect = isAnswerCorrect(currentQuestion, opt);
          handleSubmission(isCorrect, opt);
        });

        stack.appendChild(btn);
      });
      questionArea.appendChild(stack);
    }

    inputUnlockedAt = performance.now() + NEW_QUESTION_GUARD_MS;
    startQuestionTimer();
  }

  function renderResultScreen() {
    if (closed || resultShown) return;
    resultShown = true;
    clearAllTimers();
    detachKeyListener();

    const isWin = battleState.status === 'win';
    const endLevel = levelOf(workingProfile.xp);
    const endRank = rankOf(workingProfile.xp, workingProfile.bossesDefeated);
    const totalAnswered = battleState.correctCount + battleState.wrongCount;

    container.hidden = false;
    container.textContent = '';

    const overlay = el('div', 'battle-overlay is-result-screen');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', isWin ? t('battle.winTitle') : t('battle.loseTitle'));

    const cardEl = el('div', `battle-result-card kr-dq-panel ${isWin ? 'is-win' : 'is-lose'}`);

    if (isWin) {
      const victoryMedia = el('div', 'battle-result-victory-art');
      const fallbackIcon = el('div', 'battle-result-icon', '🏆');
      fallbackIcon.setAttribute('aria-hidden', 'true');
      victoryMedia.appendChild(fallbackIcon);
      const victoryImg = el('img', 'battle-result-victory-img');
      victoryImg.alt = workingProfile.name;
      victoryImg.decoding = 'async';
      victoryImg.addEventListener('load', () => {
        if (closed) return;
        victoryMedia.classList.add('has-art');
      });
      victoryImg.addEventListener('error', () => {
        victoryImg.hidden = true;
        victoryMedia.classList.remove('has-art');
      });
      victoryImg.src = HERO_VICTORY_ART;
      victoryMedia.appendChild(victoryImg);
      cardEl.appendChild(victoryMedia);
    } else {
      const iconEl = el('div', 'battle-result-icon', '💫');
      iconEl.setAttribute('aria-hidden', 'true');
      cardEl.appendChild(iconEl);
    }

    cardEl.appendChild(
      el('h2', 'battle-result-title kr-dq-title', isWin ? t('battle.winTitle') : t('battle.loseTitle')),
    );
    cardEl.appendChild(el('p', 'battle-result-sub', `${displayMonsterName} (${monster.nameEn})`));

    if (!isWin) {
      cardEl.appendChild(el('p', 'battle-result-note', t('battle.loseNote')));
    }

    // Animated XP progress bar within current level
    const curLvFloor = xpForLevel(endLevel);
    const nextLvFloor = xpForLevel(endLevel + 1);
    const span = Math.max(1, nextLvFloor - curLvFloor);
    const endPct = Math.max(0, Math.min(100, ((workingProfile.xp - curLvFloor) / span) * 100));
    const startPct =
      endLevel === startLevel
        ? Math.max(0, Math.min(100, ((startXp - curLvFloor) / span) * 100))
        : 0;
    const remainToNext = Math.max(0, nextLvFloor - workingProfile.xp);

    const xpWrap = el('div', 'battle-result-xp-wrap');
    const xpLabels = el('div', 'battle-result-xp-labels');
    xpLabels.appendChild(
      el('span', '', `${t('common.levelPrefix')}${endLevel} ${t('battle.xpProgressLabel')}`),
    );
    xpLabels.appendChild(
      el('span', 'battle-result-xp-gain', `+${totalGainedXp} XP`),
    );
    const xpTrack = el('div', 'battle-result-xp-track');
    const xpFill = el('div', 'battle-result-xp-fill');
    xpFill.id = 'kr-result-xp-fill';
    const reduced = prefersReducedMotion();
    xpFill.style.width = `${reduced ? endPct : startPct}%`;
    xpTrack.appendChild(xpFill);
    const xpSub = el('div', 'battle-result-xp-sub', t('battle.nextLvPrefix', { xp: remainToNext }));
    xpWrap.appendChild(xpLabels);
    xpWrap.appendChild(xpTrack);
    xpWrap.appendChild(xpSub);
    cardEl.appendChild(xpWrap);

    if (!reduced) {
      schedule(() => {
        xpFill.style.width = `${endPct}%`;
      }, 90);
    }

    if (didLevelUp) {
      cardEl.appendChild(
        el(
          'div',
          'battle-milestone is-level',
          `🎉 ${t('battle.levelUpBanner')} ${t('common.levelPrefix')}${startLevel} → ${t('common.levelPrefix')}${endLevel}`,
        ),
      );
    }
    if (didRankUp) {
      cardEl.appendChild(
        el(
          'div',
          'battle-milestone is-rank',
          `🌟 ${t('battle.rankUpBanner')} ${formatRank(startRank)} → ${formatRank(endRank)}`,
        ),
      );
    }
    if (bossClearReward) {
      const bossTitleKey = `monster.${monster.id}.title`;
      const locTitle = t(bossTitleKey) !== bossTitleKey ? t(bossTitleKey) : bossClearReward.title;
      cardEl.appendChild(
        el(
          'div',
          'battle-milestone is-boss',
          t('battle.bossReward', { title: locTitle, scrolls: bossClearReward.hintScrollsGained }),
        ),
      );
    }

    const statGrid = el('div', 'battle-result-grid');
    const statItems = [
      { label: t('battle.xpGainedLabel'), val: `+${totalGainedXp} XP`, gold: true },
      { label: t('battle.accuracyLabel'), val: `${battleState.correctCount} / ${totalAnswered}`, gold: false },
      { label: t('battle.maxStreakLabel'), val: String(battleState.maxStreak), gold: false },
      {
        label: t('battle.currentRankLabel'),
        val: `${t('common.levelPrefix')}${endLevel} · ${formatRank(endRank)}`,
        gold: false,
      },
    ];
    for (const item of statItems) {
      const box = el('div', 'battle-result-stat');
      box.appendChild(el('span', 'result-stat-label', item.label));
      box.appendChild(el('span', `result-stat-val${item.gold ? ' is-gold' : ''}`, item.val));
      statGrid.appendChild(box);
    }
    cardEl.appendChild(statGrid);

    // Reviewed words summary from this battle
    const reviewed = summarizeReviewedWords(reviewedWordEntries);
    if (reviewed.length > 0) {
      const reviewedWrap = el('div', 'battle-result-reviewed');
      reviewedWrap.appendChild(
        el('div', 'battle-result-reviewed-title', `${t('battle.reviewedWordsLabel')} (${reviewed.length})`),
      );
      const chipsWrap = el('div', 'battle-reviewed-chips');
      // Prioritize words missed at least once so learner sees key review targets first
      const sorted = [...reviewed].sort((a, b) => Number(b.hadWrong) - Number(a.hadWrong));
      const maxVisible = 8;
      for (const item of sorted.slice(0, maxVisible)) {
        const chip = el(
          'span',
          `battle-reviewed-chip ${item.hadWrong ? 'is-miss' : 'is-ok'}`,
          `${item.hadWrong ? '✗' : '✓'} ${item.word}${item.zh ? ` ${item.zh}` : ''}`,
        );
        chipsWrap.appendChild(chip);
      }
      if (sorted.length > maxVisible) {
        chipsWrap.appendChild(
          el('span', 'battle-reviewed-chip is-more', `+${sorted.length - maxVisible}`),
        );
      }
      reviewedWrap.appendChild(chipsWrap);
      cardEl.appendChild(reviewedWrap);
    }

    const actionsRow = el('div', 'battle-result-actions');
    const rematchBtn = el('button', 'btn-secondary battle-result-btn', t('battle.rematchBtn'));
    rematchBtn.type = 'button';
    rematchBtn.id = 'kr-battle-rematch';

    const doneBtn = el('button', 'btn-primary battle-result-btn', t('battle.backToVillage'));
    doneBtn.type = 'button';
    doneBtn.id = 'kr-battle-done';

    const doBackToVillage = () => {
      audio.sfx('click');
      closeOverlay(isWin ? 'win' : 'lose', { rematch: false });
    };
    const doRematch = () => {
      audio.sfx('click');
      closeOverlay(isWin ? 'win' : 'lose', { rematch: true });
    };

    rematchBtn.addEventListener('click', doRematch);
    doneBtn.addEventListener('click', doBackToVillage);

    actionsRow.appendChild(rematchBtn);
    actionsRow.appendChild(doneBtn);
    cardEl.appendChild(actionsRow);
    cardEl.appendChild(el('div', 'battle-result-keyhint', t('battle.resultKeyHint')));

    overlay.appendChild(cardEl);
    container.appendChild(overlay);

    const resultUnlockedAt = performance.now() + 260;
    let selectedActionIdx = 1; // Default primary action: 回村
    const actionBtns = [rematchBtn, doneBtn];

    const syncResultFocus = () => {
      actionBtns.forEach((btn, idx) => {
        btn.classList.toggle('is-result-selected', idx === selectedActionIdx);
      });
    };
    syncResultFocus();

    detachResultKeyListener();
    resultKeyHandler = (e) => {
      if (closed || !resultShown) return;
      if (e.isComposing || e.keyCode === 229) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (performance.now() < resultUnlockedAt) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        doBackToVillage();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        selectedActionIdx = selectedActionIdx === 0 ? 1 : 0;
        syncResultFocus();
        actionBtns[selectedActionIdx].focus();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (document.activeElement === rematchBtn) {
          doRematch();
        } else if (document.activeElement === doneBtn) {
          doBackToVillage();
        } else {
          actionBtns[selectedActionIdx].click();
        }
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', resultKeyHandler);
    }
  }

  function dismissTutorial() {
    tutorialState.skip();
    isTutorialOpen = false;
    workingProfile = markTutorialSeen(workingProfile);
    persistWorkingProfile();
    const host = container.querySelector('#kr-battle-tutorial');
    if (host) {
      host.textContent = '';
      host.hidden = true;
    }
  }

  function renderTutorialOverlay() {
    const host = container.querySelector('#kr-battle-tutorial');
    if (!host) return;
    if (!tutorialState.active) {
      isTutorialOpen = false;
      workingProfile = markTutorialSeen(workingProfile);
      persistWorkingProfile();
      host.textContent = '';
      host.hidden = true;
      return;
    }

    isTutorialOpen = true;
    host.hidden = false;
    host.textContent = '';

    const card = el('div', 'battle-tutorial-card kr-dq-panel');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');

    if (tutorialState.prompting) {
      card.appendChild(el('div', 'tutorial-kicker', '📘 ~60s'));
      card.appendChild(el('h3', 'tutorial-title kr-dq-title', t('tutorial.promptTitle')));
      card.appendChild(el('p', 'tutorial-body', t('tutorial.promptBody')));
      const actions = el('div', 'tutorial-actions');
      const noBtn = el('button', 'btn-ghost', t('tutorial.promptNo'));
      noBtn.type = 'button';
      noBtn.id = 'kr-tutorial-skip';
      const yesBtn = el('button', 'btn-primary', t('tutorial.promptYes'));
      yesBtn.type = 'button';
      yesBtn.id = 'kr-tutorial-start';
      noBtn.addEventListener('click', () => {
        audio.sfx('click');
        dismissTutorial();
      });
      yesBtn.addEventListener('click', () => {
        audio.sfx('click');
        tutorialState.start();
        renderTutorialOverlay();
      });
      actions.append(noBtn, yesBtn);
      card.appendChild(actions);
      host.appendChild(card);
      return;
    }

    const stepKey = tutorialState.currentStep();
    const icons = { skill: '⚔️', answer: '⚡', dodge: '🛡️', rune: '🔮' };
    const isLast = tutorialState.stepIndex + 1 >= tutorialState.totalSteps;

    card.appendChild(
      el(
        'div',
        'tutorial-kicker',
        `${icons[stepKey] || '✨'} ${t('tutorial.stepCounter', { step: tutorialState.stepIndex + 1, total: tutorialState.totalSteps })}`,
      ),
    );
    card.appendChild(el('h3', 'tutorial-title kr-dq-title', t(`tutorial.step.${stepKey}.title`)));
    card.appendChild(el('p', 'tutorial-body', t(`tutorial.step.${stepKey}.body`)));

    const dots = el('div', 'tutorial-dots');
    for (let i = 0; i < tutorialState.totalSteps; i += 1) {
      dots.appendChild(el('span', `tutorial-dot${i === tutorialState.stepIndex ? ' is-active' : ''}`));
    }
    card.appendChild(dots);

    const actions = el('div', 'tutorial-actions');
    const skipBtn = el('button', 'btn-ghost', t('tutorial.skipBtn'));
    skipBtn.type = 'button';
    skipBtn.id = 'kr-tutorial-skip';
    const nextBtn = el('button', 'btn-primary', isLast ? t('tutorial.finishBtn') : t('tutorial.nextBtn'));
    nextBtn.type = 'button';
    nextBtn.id = 'kr-tutorial-next';

    skipBtn.addEventListener('click', () => {
      audio.sfx('click');
      dismissTutorial();
    });
    nextBtn.addEventListener('click', () => {
      audio.sfx('click');
      tutorialState.next();
      renderTutorialOverlay();
    });

    actions.append(skipBtn, nextBtn);
    card.appendChild(actions);
    host.appendChild(card);
  }

  try {
    audio.setZone(getZoneForMonster(monster.id).id);
    audio.bgm(monster.isBoss ? 'boss' : 'battle');
    mountBattleShell();
    if (heroVrm) {
      if (!mountArena3d(heroVrm)) {
        load2dFallbackArt();
      }
    } else if (heroVrmPromise && typeof heroVrmPromise.then === 'function') {
      heroVrmPromise
        .then((loadedVrm) => {
          if (closed || resultShown) return;
          if (!loadedVrm || !mountArena3d(loadedVrm)) {
            load2dFallbackArt();
          }
        })
        .catch(() => {
          load2dFallbackArt();
        });
    } else {
      load2dFallbackArt();
    }
    attachKeyListener();
    startNextTurn();
    if (tutorialState.active) {
      renderTutorialOverlay();
    }
  } catch (err) {
    toast(err?.message || t('battle.questionError'));
    closeOverlay('error');
    return null;
  }

  return {
    close: () => closeOverlay('retreat'),
  };
}
