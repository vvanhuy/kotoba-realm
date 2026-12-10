// Battle overlay UI: meaning / order / boss dialogue combat, hints, floating damage, mentor fallback, and result summary.

import { BOSS_DIALOGUES } from '../../data/dialogues.js';
import { getMonster } from '../../data/monsters.js';
import { audio } from '../core/audio.js';
import { loadCards } from '../core/data.js';
import { saveProfile } from '../core/profile.js';
import { applyBossClear, applyResult, levelOf, rankOf } from '../core/progression.js';
import { getCardStat, recordAttempt } from '../core/storage.js';
import { speak, stopSpeaking } from '../core/tts.js';
import { esc, toast } from '../core/ui.js';
import { renderChibiSvg } from '../screens/title.js';
import { answer, createBattle } from './engine.js';
import {
  isAnswerCorrect,
  makeMeaningQuestion,
  makeOrderQuestion,
  makeTalkQuestion,
  pickQuestionCard,
} from './questions.js';

const TEXT = {
  unknownMonster: '找不到對應的魔物資料',
  questionError: '題庫載入異常，請稍後再試',
  rankUnit: '級',
  levelPrefix: 'Lv.',
  hpLabel: 'HP',
  comboSuffix: ' 連擊',
  retreatBtn: '撤退',
  retreatConfirm: '確定要撤退回起始之村嗎？',
  retreatCancel: '取消',
  retreatOk: '確認撤退',
  hintBtn: '提示',
  hintScrollsLeft: '提示卷',
  noScrolls: '提示卷已用完',
  maxHintReached: '本題已達最高提示等級',
  critWindow: '⚡ 暴擊時機',
  timeSuffix: ' 秒',
  meaningInstruction: '選出對應中文意思的英文單字：',
  orderInstruction: '依序點擊單字片語，拼出正確英文例句：',
  orderTrayEmpty: '點擊下方單字片語加入句子',
  orderClear: '清除重排',
  orderSubmit: '確認施法',
  orderProgress: '已選',
  talkInstruction: '面對使徒的挑釁，選出最合適的英文回應：',
  speakBtn: '朗讀',
  nextBtn: '下一題',
  viewResultBtn: '查看戰果',
  mentorTitle: '導師的建議',
  timeoutGiven: '逾時未作答',
  correctBanner: '施法成功！',
  wrongBanner: '咒語失誤，受到反擊！',
  critTag: '暴擊 ×2',
  weakTag: '弱點 ×3',
  healTag: '補血咒語 +15 HP',
  phaseBannerPrefix: '進入階段',
  weaknessLabelPrefix: '弱點：',
  winTitle: '戰鬥勝利！',
  loseTitle: '體力耗盡，暫時撤回村莊',
  loseNote: '別灰心！本次獲得的經驗值已全數保留，回到起始之村後會恢復體力。',
  xpGainedLabel: '獲得經驗值',
  accuracyLabel: '答對題數',
  maxStreakLabel: '最高連擊',
  currentRankLabel: '目前等級／階級',
  levelUpBanner: '等級提升！',
  rankUpBanner: '冒險者階級晉升！',
  bossRewardPrefix: '獲得稱號',
  bossScrollReward: '提示卷 +',
  backToVillage: '返回起始之村',
  hintLv1Prefix: '提示 Lv.1：',
  hintLv2Prefix: '提示 Lv.2（會中斷連擊）：',
  hintLv3Prefix: '提示 Lv.3（本題 0 XP，並加入複習）：',
  hintFirstLetter: '首字母為',
  hintFirstWord: '第一個單字是',
  hintTalkLead: '正確回應開頭為',
  hintPosLabel: '詞性',
  hintExampleLabel: '例句',
  hintMeaningLabel: '句意',
  hintEliminated: '已為你排除一個錯誤選項。',
  boxLabel: '熟練度盒',
};

const SKILL_BY_TYPE = {
  meaning: 'vocab',
  order: 'grammar',
  talk: 'talk',
};

function renderMonsterSvg(monsterId) {
  if (monsterId === 'golem') {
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
  if (monsterId === 'boss1') {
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
  if (question.type === 'meaning' && card) {
    if (givenCard) {
      return `正確答案是 ${card.word}：${card.zh}。你選的 ${givenCard.word} 是：${givenCard.zh}。`;
    }
    return `正確答案是 ${card.word}：${card.zh}。你的答案是 ${given}。`;
  }
  if (question.type === 'order' && card) {
    const zhPart = card.exampleZh ? `（${card.exampleZh}）` : '';
    const givenPart = given ? ` 你的排列是：${given}` : '';
    return `正確語序是：${card.example}${zhPart}${givenPart}`;
  }
  if (question.type === 'talk') {
    const match = BOSS_DIALOGUES.find((d) => d.taunt === question.taunt);
    const zhPart = match?.tauntZh ? `（使徒的話：${match.tauntZh}）` : '';
    return `最適合的回應是：「${question.answer}」。${zhPart}`;
  }
  return `正確答案是 ${question.answer}。`;
}

function currentQuestionConfig(monster, state) {
  if (monster.isBoss && monster.phases?.[state.phase]) {
    const phaseDef = monster.phases[state.phase];
    return {
      questionType: phaseDef.questionType,
      timeLimitMs: Number(phaseDef.timeLimitMs) || 0,
      phaseName: phaseDef.name || '',
      weaknessLabel: phaseDef.weaknessLabel || '',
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

export function openBattle(monsterId, profile, options = {}) {
  const {
    onEnd,
    onExplain,
    container = typeof document !== 'undefined' ? document.getElementById('overlay-root') : null,
    rng = Math.random,
  } = options;

  const monster = getMonster(monsterId);
  if (!monster) {
    toast(TEXT.unknownMonster);
    return null;
  }
  if (!container) {
    return null;
  }

  let workingProfile = {
    ...profile,
    stats: { ...(profile?.stats || { vocab: 0, grammar: 0, listening: 0, talk: 0 }) },
    bossesDefeated: Array.isArray(profile?.bossesDefeated) ? [...profile.bossesDefeated] : [],
  };

  const startLevel = levelOf(workingProfile.xp);
  const startRank = rankOf(workingProfile.xp, workingProfile.bossesDefeated);

  const allCards = loadCards(workingProfile.id);
  const officialCards = loadCards();

  let battleState = createBattle(monster, 100);
  let totalGainedXp = 0;
  let didLevelUp = false;
  let didRankUp = false;
  let bossClearReward = null;
  let lastCardId = null;

  let currentQuestion = null;
  let currentCard = null;
  let currentTimeLimitMs = 0;
  let questionStartAt = 0;
  let hintLevel = 0;
  let eliminatedTalkIndex = -1;
  let placedOrderIndices = [];
  let isResolved = false;
  let confirmRetreat = false;
  let retreatArmedAt = 0;
  let hintLocked = false;
  let inputUnlockedAt = 0;
  let closed = false;

  const HINT_COOLDOWN_MS = 350;
  const RETREAT_ARM_MS = 450;
  const NEW_QUESTION_GUARD_MS = 280;

  let timerInterval = null;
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
    for (const id of pendingTimers) {
      clearTimeout(id);
    }
    pendingTimers.clear();
  }

  function closeOverlay(outcome) {
    if (closed) return;
    closed = true;
    clearAllTimers();
    stopSpeaking();
    updateDebugBattleHook(null);

    container.innerHTML = '';
    container.hidden = true;

    if (typeof onEnd === 'function') {
      onEnd({
        outcome,
        profile: workingProfile,
        gainedXp: totalGainedXp,
        levelUp: didLevelUp,
        rankUp: didRankUp,
        battleState,
      });
    }
  }

  function pickNonRepeatingCard(pool, opts) {
    let picked = pickQuestionCard(pool, opts);
    for (let i = 0; i < 4 && picked.id === lastCardId; i += 1) {
      picked = pickQuestionCard(pool, opts);
    }
    return picked;
  }

  function buildNextQuestion() {
    const cfg = currentQuestionConfig(monster, battleState);
    currentTimeLimitMs = cfg.timeLimitMs;
    hintLevel = 0;
    eliminatedTalkIndex = -1;
    placedOrderIndices = [];
    isResolved = false;
    confirmRetreat = false;
    retreatArmedAt = 0;
    hintLocked = false;

    if (cfg.questionType === 'meaning') {
      currentCard = pickNonRepeatingCard(allCards, {
        topic: monster.topic,
        topics: monster.topics,
        rng,
      });
      lastCardId = currentCard.id;
      currentQuestion = makeMeaningQuestion(currentCard, allCards, rng);
    } else if (cfg.questionType === 'order') {
      currentCard = pickNonRepeatingCard(officialCards, {
        topic: monster.topic,
        topics: monster.topics,
        rng,
        requireExample: true,
      });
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
      getMonster: () => ({ ...monster }),
    });
  }

  function spawnFloatingText(side, text, kind = 'hit') {
    const target = container.querySelector(
      side === 'enemy' ? '#kr-enemy-floats' : '#kr-player-floats',
    );
    if (!target) return;
    const el = document.createElement('span');
    el.className = `battle-float-num is-${kind}`;
    el.textContent = text;
    target.appendChild(el);
    schedule(() => {
      el.remove();
    }, 950);
  }

  function renderHintContent() {
    if (hintLevel <= 0 || !currentQuestion) return '';
    const lines = [];

    if (currentQuestion.type === 'meaning' && currentCard) {
      if (hintLevel >= 1) {
        const firstChar = currentCard.word.slice(0, 1);
        const ipaPart = currentCard.ipa ? ` ${currentCard.ipa}` : '';
        lines.push(`${TEXT.hintLv1Prefix}${TEXT.hintFirstLetter}「${firstChar}…」${ipaPart}`);
      }
      if (hintLevel >= 2) {
        const masked = maskWordInExample(currentCard.example, currentCard.word);
        lines.push(
          `${TEXT.hintLv2Prefix}${TEXT.hintPosLabel} ${currentCard.pos}｜${TEXT.hintExampleLabel}：${masked}`,
        );
      }
      if (hintLevel >= 3) {
        lines.push(
          `${TEXT.hintLv3Prefix}答案是 ${currentCard.word}（${currentCard.zh}）— ${currentCard.example}`,
        );
      }
    } else if (currentQuestion.type === 'order' && currentCard) {
      const answerWords = currentQuestion.answer.split(/\s+/);
      if (hintLevel >= 1) {
        lines.push(`${TEXT.hintLv1Prefix}${TEXT.hintFirstWord}「${answerWords[0]}」`);
      }
      if (hintLevel >= 2) {
        const leadTwo = answerWords.slice(0, 2).join(' ');
        const zhPart = currentCard.exampleZh ? `${TEXT.hintMeaningLabel}：${currentCard.exampleZh}｜` : '';
        lines.push(`${TEXT.hintLv2Prefix}${zhPart}開頭為「${leadTwo}…」`);
      }
      if (hintLevel >= 3) {
        lines.push(`${TEXT.hintLv3Prefix}完整句：${currentCard.example}`);
      }
    } else if (currentQuestion.type === 'talk') {
      const answerWords = currentQuestion.answer.split(/\s+/);
      if (hintLevel >= 1) {
        lines.push(`${TEXT.hintLv1Prefix}${TEXT.hintTalkLead}「${answerWords.slice(0, 2).join(' ')}…」`);
      }
      if (hintLevel >= 2) {
        const match = BOSS_DIALOGUES.find((d) => d.taunt === currentQuestion.taunt);
        const zhPart = match?.tauntZh ? `${match.tauntZh}｜` : '';
        lines.push(`${TEXT.hintLv2Prefix}${zhPart}${TEXT.hintEliminated}`);
      }
      if (hintLevel >= 3) {
        lines.push(`${TEXT.hintLv3Prefix}建議回應：「${currentQuestion.answer}」`);
      }
    }

    return lines
      .map((line) => `<div class="battle-hint-line">${esc(line)}</div>`)
      .join('');
  }

  function startQuestionTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (currentQuestion?.type !== 'meaning' || currentTimeLimitMs <= 0) return;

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
        labelEl.textContent = `${(remain / 1000).toFixed(1)}${TEXT.timeSuffix}`;
      }
      if (critEl) {
        critEl.hidden = !inCrit;
      }

      if (remain <= 0) {
        clearInterval(timerInterval);
        timerInterval = null;
        handleSubmission(false, TEXT.timeoutGiven, elapsed);
      }
    };

    updateBar();
    timerInterval = setInterval(updateBar, 60);
  }

  function triggerUseHint() {
    if (isResolved || !currentQuestion || hintLocked || performance.now() < inputUnlockedAt) return;
    if (hintLevel >= 3) {
      toast(TEXT.maxHintReached);
      return;
    }
    if ((workingProfile.hintScrolls || 0) <= 0) {
      toast(TEXT.noScrolls);
      return;
    }

    workingProfile = {
      ...workingProfile,
      hintScrolls: Math.max(0, (workingProfile.hintScrolls || 0) - 1),
    };
    saveProfile(workingProfile);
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

    const hintBox = container.querySelector('#kr-battle-hints');
    if (hintBox) {
      hintBox.innerHTML = renderHintContent();
      hintBox.hidden = false;
    }
    const hintBtn = container.querySelector('#kr-hint-btn');
    const exhausted = hintLevel >= 3 || workingProfile.hintScrolls <= 0;
    if (hintBtn) {
      hintBtn.textContent = `📜 ${TEXT.hintBtn} Lv.${Math.min(3, hintLevel + 1)}（${TEXT.hintScrollsLeft} ${workingProfile.hintScrolls}）`;
      hintBtn.disabled = true;
    }

    if (!exhausted) {
      hintLocked = true;
      schedule(() => {
        hintLocked = false;
        const btn = container.querySelector('#kr-hint-btn');
        if (btn && !isResolved) {
          btn.disabled = hintLevel >= 3 || workingProfile.hintScrolls <= 0;
        }
      }, HINT_COOLDOWN_MS);
    }

    if (eliminatedTalkIndex >= 0) {
      const talkBtn = container.querySelector(
        `[data-talk-index="${eliminatedTalkIndex}"]`,
      );
      if (talkBtn) {
        talkBtn.disabled = true;
        talkBtn.classList.add('is-eliminated');
      }
    }
  }

  function handleSubmission(correct, givenValue, forcedElapsedMs = null) {
    if (isResolved || closed || !currentQuestion) return;
    isResolved = true;

    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    const elapsedMs =
      typeof forcedElapsedMs === 'number'
        ? forcedElapsedMs
        : Math.max(0, performance.now() - questionStartAt);

    const cardStat = currentCard ? getCardStat(workingProfile.id, currentCard.id) : { box: 1 };
    const boxBefore = cardStat.box;

    const { state: nextState, events } = answer(battleState, {
      correct,
      box: boxBefore,
      questionType: currentQuestion.type,
      elapsedMs,
      limitMs: currentTimeLimitMs,
      hintLevel,
    });
    battleState = nextState;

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

    saveProfile(workingProfile);

    // Sound effects
    if (events.includes('win')) {
      audio.sfx('win');
    } else if (events.includes('lose')) {
      audio.sfx('lose');
    } else if (events.includes('counter')) {
      audio.sfx('counter');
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

    // Update HP bars & streak immediately
    syncHeaderBars();

    // Floating numbers & hit effects
    const enemyPanel = container.querySelector('.battle-enemy-side');
    const playerPanel = container.querySelector('.battle-player-side');

    if (events.includes('hit')) {
      const prefix = events.includes('crit') ? `${TEXT.critTag} ` : '';
      spawnFloatingText('enemy', `${prefix}-${battleState.lastDamage}`, events.includes('crit') ? 'crit' : 'hit');
      if (events.includes('weak')) {
        schedule(() => spawnFloatingText('enemy', TEXT.weakTag, 'weak'), 120);
      }
      enemyPanel?.classList.add('is-hit');
      schedule(() => enemyPanel?.classList.remove('is-hit'), 380);
    }
    if (events.includes('heal')) {
      spawnFloatingText('player', TEXT.healTag, 'heal');
    }
    if (events.includes('counter')) {
      spawnFloatingText('player', `-${monster.counterDamage}`, 'counter');
      playerPanel?.classList.add('is-hit');
      schedule(() => playerPanel?.classList.remove('is-hit'), 380);
    }

    // Disable inputs on current question
    container.querySelectorAll('.battle-option-btn, .order-chip, #kr-hint-btn, #kr-order-clear, #kr-order-submit').forEach((btn) => {
      btn.disabled = true;
    });

    // Highlight selected/correct choice for meaning / talk
    if (currentQuestion.type === 'meaning' || currentQuestion.type === 'talk') {
      container.querySelectorAll('.battle-option-btn').forEach((btn) => {
        const val = btn.dataset.optionValue;
        if (val === currentQuestion.answer) {
          btn.classList.add('is-correct');
        } else if (!correct && val === givenValue) {
          btn.classList.add('is-wrong');
        }
      });
    }

    renderFeedbackArea({
      correct,
      givenValue,
      events,
      gainedXp: prog.gainedXp,
    });
  }

  function syncHeaderBars() {
    const enemyPct = Math.max(0, Math.min(100, (battleState.enemyHp / battleState.enemyMaxHp) * 100));
    const playerPct = Math.max(0, Math.min(100, (battleState.playerHp / battleState.playerMaxHp) * 100));

    const enemyBar = container.querySelector('#kr-enemy-hp-fill');
    const enemyText = container.querySelector('#kr-enemy-hp-text');
    const playerBar = container.querySelector('#kr-player-hp-fill');
    const playerText = container.querySelector('#kr-player-hp-text');
    const comboEl = container.querySelector('#kr-battle-combo');

    if (enemyBar) enemyBar.style.width = `${enemyPct}%`;
    if (enemyText) enemyText.textContent = `${battleState.enemyHp} / ${battleState.enemyMaxHp}`;
    if (playerBar) playerBar.style.width = `${playerPct}%`;
    if (playerText) playerText.textContent = `${battleState.playerHp} / ${battleState.playerMaxHp}`;
    if (comboEl) {
      if (battleState.streak > 0) {
        comboEl.hidden = false;
        comboEl.textContent = `🔥 ${battleState.streak}${TEXT.comboSuffix}`;
      } else {
        comboEl.hidden = true;
      }
    }
  }

  function renderFeedbackArea({ correct, givenValue, events, gainedXp }) {
    const feedbackRoot = container.querySelector('#kr-battle-feedback');
    if (!feedbackRoot) return;

    const battleFinished = battleState.status === 'win' || battleState.status === 'lose';
    const nextLabel = battleFinished ? TEXT.viewResultBtn : TEXT.nextBtn;

    const tags = [];
    if (correct && battleState.lastDamage > 0) tags.push(`-${battleState.lastDamage} HP`);
    if (gainedXp > 0) tags.push(`+${gainedXp} XP`);
    if (events.includes('crit')) tags.push(TEXT.critTag);
    if (events.includes('weak')) tags.push(TEXT.weakTag);
    if (events.includes('heal')) tags.push(TEXT.healTag);

    const cfg = currentQuestionConfig(monster, battleState);
    const phaseNoticeHtml =
      events.includes('phase') && cfg.phaseName
        ? `<div class="battle-phase-alert">⚡ ${esc(TEXT.phaseBannerPrefix)} ${battleState.phase} · ${esc(cfg.phaseName)}${
            cfg.weaknessLabel ? `（${esc(TEXT.weaknessLabelPrefix)}${esc(cfg.weaknessLabel)}）` : ''
          }</div>`
        : '';

    const speakTarget = currentCard?.example || currentCard?.word || currentQuestion.answer || '';

    if (correct) {
      feedbackRoot.innerHTML = `
        <div class="battle-feedback-card is-correct">
          <div class="battle-feedback-top">
            <strong class="battle-feedback-title">✨ ${esc(TEXT.correctBanner)}</strong>
            <div class="battle-feedback-tags">
              ${tags.map((t) => `<span class="battle-tag">${esc(t)}</span>`).join('')}
            </div>
          </div>
          ${phaseNoticeHtml}
          ${
            currentCard
              ? `<div class="battle-word-recap">
                  <span class="recap-word">${esc(currentCard.word)}</span>
                  <span class="recap-ipa">${esc(currentCard.ipa || '')}</span>
                  <span class="recap-zh">${esc(currentCard.zh)}</span>
                </div>`
              : ''
          }
          <div class="battle-feedback-actions">
            ${
              speakTarget
                ? `<button type="button" class="btn-secondary battle-speak-btn" id="kr-feedback-speak">🔊 ${esc(TEXT.speakBtn)}</button>`
                : ''
            }
            <button type="button" class="btn-primary" id="kr-feedback-next">${esc(nextLabel)}</button>
          </div>
        </div>
      `;
    } else {
      const givenCard =
        currentQuestion.type === 'meaning' && typeof givenValue === 'string'
          ? allCards.find((c) => typeof c.word === 'string' && c.word.toLowerCase() === givenValue.toLowerCase()) || null
          : null;
      const fallbackText = buildFallbackExplanation({
        question: currentQuestion,
        card: currentCard,
        givenCard,
        given: givenValue,
      });

      feedbackRoot.innerHTML = `
        <div class="battle-feedback-card is-wrong">
          <div class="battle-feedback-top">
            <strong class="battle-feedback-title">💥 ${esc(TEXT.wrongBanner)}</strong>
            <span class="battle-tag is-danger">-${monster.counterDamage} HP</span>
          </div>
          <div class="battle-mentor-box">
            <div class="battle-mentor-header">
              <span>🧙 ${esc(TEXT.mentorTitle)}</span>
              ${
                speakTarget
                  ? `<button type="button" class="btn-ghost battle-speak-mini" id="kr-feedback-speak">🔊 ${esc(TEXT.speakBtn)}</button>`
                  : ''
              }
            </div>
            <div class="battle-mentor-body" id="kr-battle-mentor-slot"></div>
            ${
              currentCard?.example
                ? `<div class="battle-mentor-example">
                    <div>${esc(currentCard.example)}</div>
                    ${currentCard.exampleZh ? `<div class="battle-mentor-example-zh">${esc(currentCard.exampleZh)}</div>` : ''}
                  </div>`
                : ''
            }
          </div>
          <div class="battle-feedback-actions">
            <button type="button" class="btn-primary" id="kr-feedback-next">${esc(nextLabel)}</button>
          </div>
        </div>
      `;

      const mentorSlot = feedbackRoot.querySelector('#kr-battle-mentor-slot');
      if (mentorSlot) {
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
    }

    feedbackRoot.hidden = false;

    feedbackRoot.querySelector('#kr-feedback-speak')?.addEventListener('click', () => {
      speak(speakTarget);
    });

    let proceeded = false;
    const proceed = () => {
      if (proceeded || closed) return;
      proceeded = true;
      audio.sfx('click');
      try {
        if (battleFinished) {
          renderResultScreen();
        } else {
          buildNextQuestion();
          renderBattleView();
        }
      } catch (err) {
        toast(err?.message || TEXT.questionError);
        closeOverlay('error');
      }
    };

    feedbackRoot.querySelector('#kr-feedback-next')?.addEventListener('click', proceed);
  }

  function renderOrderControls() {
    const trayEl = container.querySelector('#kr-order-tray');
    const bankEl = container.querySelector('#kr-order-bank');
    const progressEl = container.querySelector('#kr-order-progress');
    const submitBtn = container.querySelector('#kr-order-submit');
    const clearBtn = container.querySelector('#kr-order-clear');
    if (!trayEl || !bankEl || !currentQuestion) return;

    const placedSet = new Set(placedOrderIndices);

    if (placedOrderIndices.length === 0) {
      trayEl.innerHTML = `<span class="order-tray-placeholder">${esc(TEXT.orderTrayEmpty)}</span>${
        currentQuestion.ending
          ? `<span class="order-ending-chip">${esc(currentQuestion.ending)}</span>`
          : ''
      }`;
    } else {
      const chipsHtml = placedOrderIndices
        .map(
          (tokIdx, pos) => `
            <button type="button" class="order-chip is-placed" data-placed-pos="${pos}">
              ${esc(currentQuestion.tokens[tokIdx])}
            </button>
          `,
        )
        .join('');
      const endingHtml = currentQuestion.ending
        ? `<span class="order-ending-chip">${esc(currentQuestion.ending)}</span>`
        : '';
      trayEl.innerHTML = `${chipsHtml}${endingHtml}`;
    }

    bankEl.innerHTML = currentQuestion.tokens
      .map((tok, idx) => {
        const isUsed = placedSet.has(idx);
        return `
          <button
            type="button"
            class="order-chip is-bank ${isUsed ? 'is-used' : ''}"
            data-bank-index="${idx}"
            ${isUsed || isResolved ? 'disabled' : ''}
          >
            ${esc(tok)}
          </button>
        `;
      })
      .join('');

    if (progressEl) {
      progressEl.textContent = `${TEXT.orderProgress} ${placedOrderIndices.length} / ${currentQuestion.tokens.length}`;
    }
    if (submitBtn) {
      submitBtn.disabled = isResolved || placedOrderIndices.length !== currentQuestion.tokens.length;
    }
    if (clearBtn) {
      clearBtn.disabled = isResolved || placedOrderIndices.length === 0;
    }

    trayEl.querySelectorAll('[data-placed-pos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isResolved || performance.now() < inputUnlockedAt) return;
        const pos = Number(btn.dataset.placedPos);
        if (Number.isInteger(pos) && pos >= 0 && pos < placedOrderIndices.length) {
          audio.sfx('click');
          placedOrderIndices.splice(pos, 1);
          renderOrderControls();
        }
      });
    });

    bankEl.querySelectorAll('[data-bank-index]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isResolved || performance.now() < inputUnlockedAt) return;
        const idx = Number(btn.dataset.bankIndex);
        if (Number.isInteger(idx) && !placedOrderIndices.includes(idx)) {
          audio.sfx('click');
          placedOrderIndices.push(idx);
          renderOrderControls();
        }
      });
    });
  }

  function renderBattleView() {
    const cfg = currentQuestionConfig(monster, battleState);
    const rank = rankOf(workingProfile.xp, workingProfile.bossesDefeated);
    const level = levelOf(workingProfile.xp);
    const enemyPct = Math.max(0, Math.min(100, (battleState.enemyHp / battleState.enemyMaxHp) * 100));
    const playerPct = Math.max(0, Math.min(100, (battleState.playerHp / battleState.playerMaxHp) * 100));
    const cardBox = currentCard ? getCardStat(workingProfile.id, currentCard.id).box : null;

    let questionBodyHtml = '';
    if (currentQuestion.type === 'meaning') {
      questionBodyHtml = `
        <div class="battle-timer-wrap">
          <div class="battle-timer-meta">
            <span class="battle-instruction">${esc(TEXT.meaningInstruction)}</span>
            <span class="battle-timer-right">
              <span class="battle-crit-badge" id="kr-timer-crit">${esc(TEXT.critWindow)}</span>
              <span class="battle-timer-label" id="kr-timer-label">${(currentTimeLimitMs / 1000).toFixed(1)}${esc(TEXT.timeSuffix)}</span>
            </span>
          </div>
          <div class="battle-timer-track">
            <div class="battle-timer-fill is-crit" id="kr-timer-fill" style="width: 100%"></div>
          </div>
        </div>

        <div class="battle-prompt-box">
          <div class="battle-prompt-main">${esc(currentQuestion.prompt)}</div>
          ${cardBox ? `<div class="battle-prompt-sub">${esc(TEXT.boxLabel)} ${cardBox}</div>` : ''}
        </div>

        <div class="battle-options-grid">
          ${currentQuestion.options
            .map(
              (opt, idx) => `
                <button
                  type="button"
                  class="battle-option-btn"
                  data-option-index="${idx}"
                  data-option-value="${esc(opt)}"
                >
                  <span class="option-key">${idx + 1}</span>
                  <span class="option-text">${esc(opt)}</span>
                </button>
              `,
            )
            .join('')}
        </div>
      `;
    } else if (currentQuestion.type === 'order') {
      questionBodyHtml = `
        <div class="battle-order-header">
          <span class="battle-instruction">${esc(TEXT.orderInstruction)}</span>
          <span class="battle-order-progress" id="kr-order-progress"></span>
        </div>

        ${
          currentCard?.exampleZh
            ? `<div class="battle-prompt-box is-compact">
                <div class="battle-prompt-zh">${esc(currentCard.exampleZh)}</div>
                ${cardBox ? `<div class="battle-prompt-sub">${esc(TEXT.boxLabel)} ${cardBox}</div>` : ''}
              </div>`
            : ''
        }

        <div class="order-answer-tray" id="kr-order-tray" aria-label="句子排列區"></div>
        <div class="order-bank" id="kr-order-bank" aria-label="單字片語區"></div>

        <div class="battle-order-actions">
          <button type="button" class="btn-ghost" id="kr-order-clear">${esc(TEXT.orderClear)}</button>
          <button type="button" class="btn-primary" id="kr-order-submit" disabled>${esc(TEXT.orderSubmit)}</button>
        </div>
      `;
    } else {
      questionBodyHtml = `
        <div class="battle-instruction">${esc(TEXT.talkInstruction)}</div>
        <div class="battle-prompt-box is-taunt">
          <div class="battle-taunt-text">「${esc(currentQuestion.taunt)}」</div>
          <button type="button" class="btn-ghost battle-speak-mini" id="kr-taunt-speak">🔊 ${esc(TEXT.speakBtn)}</button>
        </div>

        <div class="battle-options-stack">
          ${currentQuestion.options
            .map(
              (opt, idx) => `
                <button
                  type="button"
                  class="battle-option-btn is-talk"
                  data-talk-index="${idx}"
                  data-option-value="${esc(opt)}"
                >
                  <span class="option-text">${esc(opt)}</span>
                </button>
              `,
            )
            .join('')}
        </div>
      `;
    }

    container.hidden = false;
    container.innerHTML = `
      <div class="battle-overlay" role="dialog" aria-modal="true" aria-label="${esc(monster.name)}">
        <div class="battle-shell">
          <header class="battle-topbar">
            <div class="battle-combatants">
              <div class="battle-side battle-player-side">
                <div class="battle-float-anchor" id="kr-player-floats"></div>
                <div class="battle-identity">
                  <span class="chibi-badge battle-avatar">${renderChibiSvg(workingProfile.hair, workingProfile.outfit)}</span>
                  <div class="battle-id-meta">
                    <div class="battle-name-line">
                      <span class="battle-name" id="kr-battle-player-name"></span>
                      <span class="rank-badge battle-rank-pill">${esc(rank)}${esc(TEXT.rankUnit)}</span>
                    </div>
                    <div class="battle-sub-line">${esc(TEXT.levelPrefix)}${level}</div>
                  </div>
                </div>
                <div class="hp-bar-wrap">
                  <div class="hp-bar-labels">
                    <span>${esc(TEXT.hpLabel)}</span>
                    <span id="kr-player-hp-text">${battleState.playerHp} / ${battleState.playerMaxHp}</span>
                  </div>
                  <div class="hp-bar-track">
                    <div class="hp-bar-fill is-player" id="kr-player-hp-fill" style="width: ${playerPct}%"></div>
                  </div>
                </div>
              </div>

              <div class="battle-vs-col">
                <span class="battle-vs-badge">VS</span>
                <span class="battle-combo-badge" id="kr-battle-combo" ${battleState.streak > 0 ? '' : 'hidden'}>
                  🔥 ${battleState.streak}${esc(TEXT.comboSuffix)}
                </span>
              </div>

              <div class="battle-side battle-enemy-side">
                <div class="battle-float-anchor" id="kr-enemy-floats"></div>
                <div class="battle-identity is-enemy">
                  <div class="battle-id-meta">
                    <div class="battle-name-line">
                      <span class="battle-name">${esc(monster.name)}</span>
                    </div>
                    <div class="battle-sub-line">
                      ${esc(monster.nameEn)}
                      ${
                        monster.isBoss && cfg.phaseName
                          ? ` · P${battleState.phase} ${esc(cfg.phaseName)}`
                          : ''
                      }
                    </div>
                  </div>
                  <span class="monster-badge">${renderMonsterSvg(monster.id)}</span>
                </div>
                <div class="hp-bar-wrap">
                  <div class="hp-bar-labels">
                    <span>${esc(TEXT.hpLabel)}</span>
                    <span id="kr-enemy-hp-text">${battleState.enemyHp} / ${battleState.enemyMaxHp}</span>
                  </div>
                  <div class="hp-bar-track">
                    <div class="hp-bar-fill is-enemy" id="kr-enemy-hp-fill" style="width: ${enemyPct}%"></div>
                  </div>
                </div>
                ${
                  cfg.weaknessLabel
                    ? `<div class="battle-weakness-pill">${esc(TEXT.weaknessLabelPrefix)}${esc(cfg.weaknessLabel)}</div>`
                    : ''
                }
              </div>
            </div>
          </header>

          <section class="battle-stage card">
            <div class="battle-toolbar">
              <button
                type="button"
                class="btn-secondary battle-hint-btn"
                id="kr-hint-btn"
                ${workingProfile.hintScrolls <= 0 ? 'disabled' : ''}
              >
                📜 ${esc(TEXT.hintBtn)} Lv.1（${esc(TEXT.hintScrollsLeft)} ${workingProfile.hintScrolls}）
              </button>
              <button type="button" class="btn-ghost battle-retreat-btn" id="kr-retreat-btn">
                ${esc(TEXT.retreatBtn)}
              </button>
            </div>

            <div class="battle-retreat-confirm" id="kr-retreat-confirm" hidden>
              <span class="battle-retreat-confirm-text">${esc(TEXT.retreatConfirm)}</span>
              <div class="battle-retreat-confirm-actions">
                <button type="button" class="btn-ghost" id="kr-retreat-cancel">${esc(TEXT.retreatCancel)}</button>
                <button type="button" class="btn-danger" id="kr-retreat-ok" disabled>${esc(TEXT.retreatOk)}</button>
              </div>
            </div>

            <div class="battle-hints-box" id="kr-battle-hints" hidden></div>

            <div class="battle-question-area">
              ${questionBodyHtml}
            </div>

            <div class="battle-feedback-area" id="kr-battle-feedback" hidden></div>
          </section>
        </div>
      </div>
    `;

    // Safe textContent for user-supplied character name
    const playerNameEl = container.querySelector('#kr-battle-player-name');
    if (playerNameEl) playerNameEl.textContent = workingProfile.name;

    inputUnlockedAt = performance.now() + NEW_QUESTION_GUARD_MS;

    // Bind toolbar buttons
    container.querySelector('#kr-hint-btn')?.addEventListener('click', triggerUseHint);

    const retreatBtn = container.querySelector('#kr-retreat-btn');
    const retreatBar = container.querySelector('#kr-retreat-confirm');
    const retreatCancel = container.querySelector('#kr-retreat-cancel');
    const retreatOk = container.querySelector('#kr-retreat-ok');

    const hideRetreatConfirm = () => {
      confirmRetreat = false;
      retreatArmedAt = 0;
      if (retreatBar) retreatBar.hidden = true;
      if (retreatOk) retreatOk.disabled = true;
    };

    retreatBtn?.addEventListener('click', () => {
      audio.sfx('click');
      if (confirmRetreat) {
        hideRetreatConfirm();
        return;
      }
      confirmRetreat = true;
      retreatArmedAt = performance.now() + RETREAT_ARM_MS;
      if (retreatBar) retreatBar.hidden = false;
      if (retreatOk) retreatOk.disabled = true;
      schedule(() => {
        if (confirmRetreat && retreatOk) {
          retreatOk.disabled = false;
        }
      }, RETREAT_ARM_MS);
    });

    retreatCancel?.addEventListener('click', () => {
      audio.sfx('click');
      hideRetreatConfirm();
    });

    retreatOk?.addEventListener('click', () => {
      if (!confirmRetreat || performance.now() < retreatArmedAt) return;
      audio.sfx('click');
      closeOverlay('retreat');
    });

    // Bind question interactions
    if (currentQuestion.type === 'meaning' || currentQuestion.type === 'talk') {
      container.querySelectorAll('.battle-option-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (isResolved || performance.now() < inputUnlockedAt) return;
          const val = btn.dataset.optionValue;
          const isCorrect = isAnswerCorrect(currentQuestion, val);
          handleSubmission(isCorrect, val);
        });
      });

      container.querySelector('#kr-taunt-speak')?.addEventListener('click', () => {
        speak(currentQuestion.taunt);
      });
    } else if (currentQuestion.type === 'order') {
      renderOrderControls();

      container.querySelector('#kr-order-clear')?.addEventListener('click', () => {
        if (isResolved || performance.now() < inputUnlockedAt) return;
        audio.sfx('click');
        placedOrderIndices = [];
        renderOrderControls();
      });

      container.querySelector('#kr-order-submit')?.addEventListener('click', () => {
        if (isResolved || performance.now() < inputUnlockedAt) return;
        const chosenTokens = placedOrderIndices.map((i) => currentQuestion.tokens[i]);
        const isCorrect = isAnswerCorrect(currentQuestion, chosenTokens);
        const givenSentence = `${chosenTokens.join(' ')}${currentQuestion.ending || ''}`;
        handleSubmission(isCorrect, givenSentence);
      });
    }

    startQuestionTimer();
  }

  function renderResultScreen() {
    clearAllTimers();
    const isWin = battleState.status === 'win';
    const endLevel = levelOf(workingProfile.xp);
    const endRank = rankOf(workingProfile.xp, workingProfile.bossesDefeated);
    const totalAnswered = battleState.correctCount + battleState.wrongCount;

    container.hidden = false;
    container.innerHTML = `
      <div class="battle-overlay" role="dialog" aria-modal="true" aria-label="${esc(isWin ? TEXT.winTitle : TEXT.loseTitle)}">
        <div class="battle-result-card card">
          <div class="battle-result-icon" aria-hidden="true">${isWin ? '🏆' : '💫'}</div>
          <h2 class="battle-result-title">${esc(isWin ? TEXT.winTitle : TEXT.loseTitle)}</h2>
          <p class="battle-result-sub">
            ${esc(monster.name)}（${esc(monster.nameEn)}）
          </p>
          ${!isWin ? `<p class="battle-result-note">${esc(TEXT.loseNote)}</p>` : ''}

          ${
            didLevelUp
              ? `<div class="battle-milestone is-level">🎉 ${esc(TEXT.levelUpBanner)} ${esc(TEXT.levelPrefix)}${startLevel} → ${esc(TEXT.levelPrefix)}${endLevel}</div>`
              : ''
          }
          ${
            didRankUp
              ? `<div class="battle-milestone is-rank">🌟 ${esc(TEXT.rankUpBanner)} ${esc(startRank)}${esc(TEXT.rankUnit)} → ${esc(endRank)}${esc(TEXT.rankUnit)}</div>`
              : ''
          }
          ${
            bossClearReward
              ? `<div class="battle-milestone is-boss">👑 ${esc(TEXT.bossRewardPrefix)}「${esc(bossClearReward.title)}」｜${esc(TEXT.bossScrollReward)}${bossClearReward.hintScrollsGained}</div>`
              : ''
          }

          <div class="battle-result-grid">
            <div class="battle-result-stat">
              <span class="result-stat-label">${esc(TEXT.xpGainedLabel)}</span>
              <span class="result-stat-val is-gold">+${totalGainedXp} XP</span>
            </div>
            <div class="battle-result-stat">
              <span class="result-stat-label">${esc(TEXT.accuracyLabel)}</span>
              <span class="result-stat-val">${battleState.correctCount} / ${totalAnswered}</span>
            </div>
            <div class="battle-result-stat">
              <span class="result-stat-label">${esc(TEXT.maxStreakLabel)}</span>
              <span class="result-stat-val">${battleState.maxStreak}</span>
            </div>
            <div class="battle-result-stat">
              <span class="result-stat-label">${esc(TEXT.currentRankLabel)}</span>
              <span class="result-stat-val">${esc(TEXT.levelPrefix)}${endLevel} · ${esc(endRank)}${esc(TEXT.rankUnit)}</span>
            </div>
          </div>

          <button type="button" class="btn-primary battle-result-btn" id="kr-battle-done">
            ${esc(TEXT.backToVillage)}
          </button>
        </div>
      </div>
    `;

    container.querySelector('#kr-battle-done')?.addEventListener('click', () => {
      audio.sfx('click');
      closeOverlay(isWin ? 'win' : 'lose');
    });
  }

  try {
    audio.bgm(monster.isBoss ? 'boss' : 'battle');
    buildNextQuestion();
    renderBattleView();
  } catch (err) {
    toast(err?.message || TEXT.questionError);
    closeOverlay('error');
    return null;
  }

  return {
    close: () => closeOverlay('retreat'),
  };
}
