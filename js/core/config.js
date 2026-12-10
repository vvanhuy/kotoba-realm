// Shared constants, model URLs, and progression tables for Kotoba Realm.

export const TEXT = {
  appName: '言靈之境',
  appSubtitle: 'Kotoba Realm',
  storageError: '儲存資料失敗，請檢查瀏覽器空間設定',
};

export const STORAGE_PREFIX = 'kr.v1.';
export const PROFILE_PREFIX = 'kr.v1.p.';

export const LIMITS = {
  maxAttempts: 2000,
  maxAiCache: 200,
  minBox: 1,
  maxBox: 5,
  maxNameLength: 12,
};

export const BOX_MULT = {
  1: 2.0,
  2: 1.5,
  3: 1.0,
  4: 0.5,
  5: 0.1,
};

export const HINT_MULT = {
  0: 1,
  1: 0.7,
  2: 0.4,
  3: 0,
};

export const RANK_THRESHOLDS = {
  F: 0,
  E: 150,
  D: 400,
  C: 800,
};

export const ALLOWED_POS = ['n.', 'v.', 'adj.', 'adv.', 'phrase'];

export const TOPICS = {
  battle: '戰鬥',
  town: '城鎮',
  magic: '魔法',
  adventure: '冒險',
  nature: '自然',
  feelings: '情緒',
};

export const MODELS = {
  primary: {
    name: 'Qwen3.5-0.8B-Q4_K_M',
    file: 'Qwen3.5-0.8B-Q4_K_M.gguf',
    localUrl: './models/Qwen3.5-0.8B-Q4_K_M.gguf',
    remoteUrl:
      'https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf',
  },
  fallback: {
    name: 'Qwen3-0.6B-Q4_K_M',
    file: 'Qwen3-0.6B-Q4_K_M.gguf',
    localUrl: './models/Qwen3-0.6B-Q4_K_M.gguf',
    remoteUrl:
      'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q4_K_M.gguf',
  },
};
