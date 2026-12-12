// Pure loading progress tracker & bilingual English-learning tips (no DOM/Three.js imports).

export const DEFAULT_MODEL_ENTRIES = Object.freeze([
  Object.freeze({ key: 'hero', fallbackTotal: 11179892 }),
  Object.freeze({ key: 'boss1', fallbackTotal: 485516 }),
  Object.freeze({ key: 'slime', fallbackTotal: 74812 }),
]);

export const LOADING_TIPS = Object.freeze([
  Object.freeze({
    id: 'tip-leitner',
    zh: '間隔重複秘訣：每次答對都會讓單字升格，隔幾天再複習最容易記進長期記憶！',
    vi: 'Mẹo lặp lại ngắt quãng: mỗi lần trả lời đúng, từ vựng tăng hộp Leitner — ôn lại sau vài ngày giúp nhớ lâu nhất!',
  }),
  Object.freeze({
    id: 'tip-context',
    zh: '別只背單字本身：一起念出例句，大腦會同時記住語感與搭配詞。',
    vi: 'Đừng chỉ học từ đơn lẻ: hãy đọc cả câu ví dụ để não ghi nhớ ngữ cảnh và cách kết hợp từ.',
  }),
  Object.freeze({
    id: 'tip-listen',
    zh: '善用「聆聽」技能與發音按鈕：邊聽邊跟著小聲念，聽力與拼字會一起進步。',
    vi: 'Dùng kỹ năng "Lắng Nghe" và nút phát âm: nghe rồi nhẩm theo giúp cải thiện cả nghe lẫn chính tả.',
  }),
  Object.freeze({
    id: 'tip-syllables',
    zh: '拼長單字時，試著把音節拆開記（例如 ad-ven-ture），拼字斬暴擊更輕鬆！',
    vi: 'Khi đánh vần từ dài, hãy tách theo âm tiết (vd: ad-ven-ture) để tung Chém Chính Tả chí mạng dễ dàng!',
  }),
  Object.freeze({
    id: 'tip-runes',
    zh: '裝備對應魔物弱點主題的符文，不只提高傷害，還能更常抽到你想練的主題字！',
    vi: 'Trang bị Rune đúng chủ đề yếu của quái vừa tăng sát thương vừa tăng tỉ lệ xuất hiện chủ đề bạn muốn luyện!',
  }),
  Object.freeze({
    id: 'tip-mistake',
    zh: '答錯完全不可怕：看一眼紅字解析後，下次在戰鬥中遇到反而記得更牢。',
    vi: 'Trả lời sai không sao cả: đọc kỹ giải thích ngắn sẽ giúp bạn nhớ từ đó chắc hơn ở lượt gặp sau.',
  }),
  Object.freeze({
    id: 'tip-daily',
    zh: '每天花 5 分鐘打一次每日複習地城，比週末一次死背一小時更有效。',
    vi: 'Dành 5 phút mỗi ngày đi Hầm Ngục Mỗi Ngày hiệu quả hơn nhiều so với học nhồi một tiếng vào cuối tuần.',
  }),
  Object.freeze({
    id: 'tip-dodge',
    zh: '閃避快問快答考的是直覺反應：看到英文立刻聯想畫面，不要先在腦中逐字翻譯。',
    vi: 'Né đòn phản xạ nhanh rèn trực giác: nhìn từ tiếng Anh hãy liên tưởng ngay hình ảnh thay vì dịch từng chữ.',
  }),
]);

export function pickLoadingTip(lang = 'zh-TW', rng = Math.random, excludeId = null) {
  const pool =
    excludeId && LOADING_TIPS.length > 1
      ? LOADING_TIPS.filter((item) => item.id !== excludeId)
      : LOADING_TIPS;
  const safeRng = typeof rng === 'function' ? rng : Math.random;
  const raw = Number(safeRng());
  const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0;
  const chosen = pool[Math.floor(clamped * pool.length)] || LOADING_TIPS[0];
  return {
    id: chosen.id,
    text: lang === 'vi' ? chosen.vi : chosen.zh,
  };
}

export function createLoadingProgressTracker(entries = DEFAULT_MODEL_ENTRIES) {
  const list = Array.isArray(entries) && entries.length > 0 ? entries : DEFAULT_MODEL_ENTRIES;
  const assets = new Map();

  for (const item of list) {
    const key = String(item?.key || '');
    if (!key) continue;
    const fallbackTotal = Math.max(1, Number(item?.fallbackTotal) || 100000);
    assets.set(key, {
      key,
      loaded: 0,
      total: fallbackTotal,
      fallbackTotal,
      done: false,
      failed: false,
    });
  }

  function ensureEntry(key) {
    const k = String(key || '');
    if (!k) return null;
    if (!assets.has(k)) {
      assets.set(k, {
        key: k,
        loaded: 0,
        total: 100000,
        fallbackTotal: 100000,
        done: false,
        failed: false,
      });
    }
    return assets.get(k);
  }

  function update(key, loaded, total) {
    const entry = ensureEntry(key);
    if (!entry || entry.done) return getSnapshot();

    const safeLoaded = Number.isFinite(loaded) && loaded > 0 ? loaded : 0;
    const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;

    if (safeTotal > 0) {
      entry.total = Math.max(safeTotal, safeLoaded);
      entry.loaded = Math.max(entry.loaded, Math.min(entry.total, safeLoaded));
    } else {
      // Unknown total: approach 95% asymptotically using fallbackTotal so bar never hits 100% prematurely
      const cap = Math.round(entry.fallbackTotal * 0.95);
      entry.total = entry.fallbackTotal;
      entry.loaded = Math.max(entry.loaded, Math.min(cap, safeLoaded));
    }
    return getSnapshot();
  }

  function complete(key, { failed = false } = {}) {
    const entry = ensureEntry(key);
    if (!entry) return getSnapshot();
    entry.done = true;
    entry.failed = Boolean(failed);
    entry.loaded = entry.total;
    return getSnapshot();
  }

  function getSnapshot() {
    let loadedBytes = 0;
    let totalBytes = 0;
    let doneCount = 0;
    let failedCount = 0;
    const assetSummary = {};

    for (const entry of assets.values()) {
      loadedBytes += entry.loaded;
      totalBytes += entry.total;
      if (entry.done) doneCount += 1;
      if (entry.failed) failedCount += 1;
      assetSummary[entry.key] = {
        loaded: entry.loaded,
        total: entry.total,
        done: entry.done,
        failed: entry.failed,
        percent: entry.done
          ? 100
          : Math.min(99, Math.round((entry.loaded / Math.max(1, entry.total)) * 100)),
      };
    }

    const totalCount = assets.size;
    const isComplete = totalCount === 0 || doneCount >= totalCount;
    const rawPct = totalBytes > 0 ? (loadedBytes / totalBytes) * 100 : 100;
    const percent = isComplete ? 100 : Math.max(0, Math.min(99, Math.round(rawPct)));

    return {
      percent,
      loadedBytes,
      totalBytes,
      doneCount,
      totalCount,
      failedCount,
      isComplete,
      hasFailures: failedCount > 0,
      assets: assetSummary,
    };
  }

  return {
    update,
    complete,
    getSnapshot,
  };
}
