# SPEC-UPGRADE — 言靈之境 Kotoba Realm（玩法迴圈升級＋繁中／越南語雙語）

- **日期**：2026-12-12
- **分支**：`wip/upgrade`
- **目標**：讓玩家在 RPG 戰鬥與探索中「自然學會英文單字」——單字即戰力（符文／弱點／策略），提供無懲罰的每日回訪動力，並完整支援 **繁體中文（台灣用語，`zh-TW`）** 與 **越南語（`vi`）**。
- **核心原則**：
  1. **不懲罰、不賭博**：沒有斷簽懲罰、沒有抽卡／隨機寶箱。
  2. **舊存檔 100% 相容**：所有個人檔案欄位變更一律透過版本化 `migrateProfile(profile)` 遷移（`kr.v1.profiles` 與舊匯出檔 `version: 1` 皆可無損載入，不遺失 XP、單字熟練度與自創卡）。
  3. **純邏輯與渲染分離**：戰鬥、符文、SRS 抽題、自適應難度、區域解鎖、每日地城、本地統計皆為純函式模組（不 import DOM／Three.js，亂數接受 `rng`），供未來 C 模式重用。
  4. **零外部依賴與離線可用**：沿用原生 HTML/CSS/ES Modules + `vendor/`，招牌與名牌皆以 Canvas 2D 貼圖繪製；無 `.gguf` 模型檔時遊戲自動以基本模式正常運作。
  5. **UI 雙語覆蓋**：Task 0 之後所有新增介面字串皆經由 `t(key, params)` 並同時提供 `zh-TW` 與 `vi`。

---

## 資料結構與遷移設計（`PROFILE_SCHEMA_VERSION`）

外層匯出檔維持 `version: 1`（相容既有匯入驗證與舊匯出檔）；`profile` 物件內部新增 `schemaVersion`（舊存檔無此欄位視為 `v1`），載入／列表／啟用／匯入時皆經 `migrateProfile(profile)` 升級至最新版本：

| 欄位 | 類型 | 預設值 | 說明 |
|---|---|---|---|
| `schemaVersion` | `number` | `2` | 個人檔案資料結構版本（`1 → 2` 無損遷移） |
| `lang` | `'zh-TW' \| 'vi'` | 依偵測結果或 `'zh-TW'` | 玩家偏好介面語言（保留舊存檔預設 `'zh-TW'`） |
| `equippedRunes` | `string[]` | `[]` | 裝備中的符文單字 ID，最多 4 個（去重） |
| `runeVisualBoosts` | `Record<string, number>` | `{}` | 以符文塵提升的「顯示等級加值」（不改動 Leitner 真實盒數） |
| `runeDust` | `number` | `0` | 每日地城獎勵的符文塵（僅用於外觀／顯示階級提升） |
| `bestiary` | `Record<string, { seen: number, wins: number, firstSeenAt?: string }>` | `{}` | 魔物圖鑑紀錄（遇見次數與擊敗次數） |
| `tutorialSeen` | `boolean` | `false` | 是否已完成或跳過 60 秒戰鬥新手引導 |
| `currentZone` | `string` | `'village'` | 當前所在區域 ID（`village` / `market` / `library`） |
| `dailyDungeon` | `{ lastClearedDate: string \| null, totalClears: number }` | `{ lastClearedDate: null, totalClears: 0 }` | 每日複習地城完成紀錄（台北日期 `YYYY-MM-DD`，缺席無懲罰） |
| `guildRegistered` | `boolean` | `false` | 是否已於公會櫃檯用正確英文句子完成任務登錄 |

> **安全決策**：`getCardStat(profileId, cardId)` 回傳結構維持 `{ box, seen, correct, wrong }` 以相容所有既有測試；SRS 到期時間與近期作答紀錄由既有 `attempts` 時間戳與 `cardStats` 推算，無須破壞舊 `cardStats` 格式。

---

## TASK 0 — 繁中（`zh-TW`）／越南語（`vi`）雙語系統

1. **模組**：
   - `js/core/i18n.js`：`t(key, params)`、`setLang(lang)`、`getLang()`、`detectBrowserLang(navLang)`、`onLangChange(cb)`、`cardMeaning(card, lang)`、`cardExampleTranslation(card, lang)`。
   - `js/i18n/zh-TW.js`、`js/i18n/vi.js`：完整語系字典。
   - 缺 key 時自動 fallback 至 `zh-TW`，僅在 `?debug=1` 時輸出 `console.warn`。
2. **語言偵測與切換**：
   - 首次啟動：依 URL `?lang=vi|zh-TW` → localStorage `kr.v1.lang` → `navigator.language`（`vi*` → `vi`，其餘 `zh-TW`）。
   - 標題畫面與快速設定面板皆提供一鍵切換 `繁體中文 / Tiếng Việt`；登入個人檔案時同步讀取／寫入 `profile.lang`。
   - 切換語言時同步更新 `<html lang="zh-Hant-TW" | "vi">` 與字型堆疊（加入 `"Segoe UI", "Roboto", "Noto Sans", system-ui` 確保越南語聲調完整顯示不破字）。
3. **技能譯名（固定規格）**：
   - 火球 = `Cầu Lửa`
   - 拼字斬 = `Chém Chính Tả`
   - 聆聽 = `Lắng Nghe`
   - 重組 = `Sắp Xếp Câu`
4. **詞庫擴充（`data/words.js`）**：
   - 為全部 120 筆詞條補齊 `vi`（詞義）與 `exampleVi`（例句越譯），同時為 `data/dialogues.js` 補齊 `tauntVi`。
   - 題目生成器（`makeMeaningQuestion`、`makeSpellQuestion`、`makeListenQuestion`、`pickDodgeQuestion`）接受可選 `lang` 參數（預設 `'zh-TW'` 以相容既有呼叫），依目前語言顯示對應詞義；`pickDistractors` 依當前語言排除重複譯義。
5. **`arena-check.html`**：支援 `?lang=zh-TW|vi`，於 1280×800 與 375×812 檢查無文字溢出、無水平捲動、遮擋 `< 5%`。

---

## TASK 1 — 符文系統＋主題弱點＋戰鬥長度平衡（核心）

1. **主題分類表（沿用 `data/words.js` 既有 6 大主題，每主題 20 詞共 120 詞）**：

| Topic ID | 繁體中文 | Tiếng Việt | 圖示 | 代表詞彙 |
|---|---|---|---|---|
| `battle` | 戰鬥 | Chiến đấu | ⚔️ | shield, sword, armor, attack, strategy |
| `town` | 城鎮 | Thị trấn | 🏘️ | village, market, guild, merchant, library |
| `magic` | 魔法 | Phép thuật | ✨ | spell, wand, potion, crystal, rune |
| `adventure` | 冒險 | Phiêu lưu | 🧭 | journey, quest, compass, treasure, dungeon |
| `nature` | 自然 | Thiên nhiên | 🌿 | forest, river, mountain, herb, storm |
| `feelings` | 情緒 | Cảm xúc | 💫 | courage, hope, calm, curious, confident |

2. **符文（Rune）規則（純模組 `js/battle/runes.js`）**：
   - 任何「已遇見／學過」的單字（`cardStats[id].seen > 0`）即為 1 枚符文。
   - **符文真實等級** = 該單字的 Leitner 盒數（`1–5`）。
   - 玩家最多裝備 **4 枚符文**（`equippedRunes`）。
   - 當本題使用的單字在 `equippedRunes` 中，攻擊傷害額外乘上 **符文加成**：`1 + 0.05 * box`（Lv.1 `+5%` ～ Lv.5 `+25%`）。
3. **魔物主題弱點（`weakTopic`）**：
   - `slime`：`weakTopic: 'town'`
   - `golem`：`weakTopic: 'nature'`
   - `boss1`：`weakTopic: 'magic'`（Phase 2 同時保留 `weakTo: 'order'` ×3 機制）
   - 戰鬥介面於魔物 HP 下方顯示主題弱點徽章（`弱點：城鎮` / `Điểm yếu: Thị trấn`）。
   - 答對屬於魔物 `weakTopic` 的單字題時，觸發主題弱點倍率 **×1.5**（發送 `'topicWeak'` 與 `'weak'` 事件；若同時符合題型弱點則取較高倍率或疊加，設計採 `weakness = Math.max(typeWeakMult, topicWeakMult)` 避免數值膨脹秒殺 Boss，同時保留 `×3` 文法弱點與 `×1.5` 主題弱點分明）。
4. **戰鬥長度平衡（純函式 `computeMonsterMaxHp`）**：
   - 公式：`computeMonsterMaxHp({ targetTurns, avgDamage })` 以目標答對題數與平均單擊傷害四捨五入至 5 的倍數：
     - `slime`：`targetTurns = 5, avgDamage = 26` → **130 HP**（Lv.1 盒連續普通答對 5 題累積 128 傷、第 6 題擊殺；Lv.2 盒 5 題擊殺 → 穩定落在 **5–6 題**；暴擊 30 明顯大於普攻 15）。
     - `golem`：`targetTurns = 6, avgDamage = 27` → **160 HP**（普通答對 5–6 題）。
     - `boss1`：`targetTurns = 10, avgDamage = 30` → **300 HP**（維持 300 HP，約 9–10 題且 60%/30% 轉階段清晰）。
   - `tests/engine.test.js` 既有 40 HP 邊界測試改以自訂 `maxHp: 40` 魔物物件保留覆蓋，並新增「Slime 需 5–6 次普通答對」測試。

---

## TASK 2 — SRS 題庫挑選＋自適應難度（純模組 `js/battle/srs.js`）

1. **SRS 到期規則（Leitner 間隔）**：
   - Box 1：立即／0 小時到期
   - Box 2：1 天（24h）
   - Box 3：3 天
   - Box 4：7 天
   - Box 5：14 天
   - 依最近一次非閃避作答時間 `lastSeenAt` 與 `nowMs` 判定是否到期（`isCardDue`）。
2. **選題優先與配比（`pickAdaptiveCard`）**：
   - 永不連續兩題出現同一單字（排除 `lastCardId`，除非題庫僅剩 1 詞）。
   - 基準桶權重（依自適應難度微調）：
     - **到期複習詞（due）**：基準 50%
     - **已裝備符文詞（equipped）**：基準 25%
     - **新詞／其餘詞（new/other）**：基準 25%
   - 若某桶為空，權重按比例自動轉移至有候選的桶。
3. **自適應難度（`computeAdaptiveProfile`，20 題滑動視窗，目標正確率 ~85%）**：
   - 樣本 `< 5` 題：保持 `'normal'`（新詞權重 25%，干擾項標準）。
   - 正確率 `> 90%`（答對多）：切換 `'hard'` → 提高新詞比例至 40%，干擾項更偏向同主題＋同詞性（高相似度）。
   - 正確率 `< 75%`（答錯多）：切換 `'easy'` → 降低新詞比例至 10%（提高到期複習與已裝備符文比例），干擾項放寬至跨詞性較易區分。
   - `75%–90%`：維持 `'normal'`（目標穩定區間 ~85%）。

---

## TASK 3 — 符文配置頁＋魔物圖鑑（`js/screens/runes.js` & `js/screens/bestiary.js`）

1. **村莊 HUD 入口**：新增「符文（`🔮`）」與「圖鑑（`📜`）」按鈕（375px 下顯示圖示，寬螢幕顯示文字，不造成水平溢位）。
2. **符文頁（Rune Screen）**：
   - 頂部 4 個裝備槽位（點擊槽位可卸下；支援拖曳或點擊網格卡片裝上／卸下）。
   - 下方符文網格：僅列出已學過單字（並顯示未解鎖數量與篩選），每張卡片顯示英文、依當前語言顯示詞義、主題標籤、Leitner 等級 1–5（以及視覺強化標記）對應不同顏色外框（灰→綠→藍→紫→金），附 `🔊` 發音按鈕。
3. **魔物圖鑑（Bestiary Screen）**：
   - 列出所有區域魔物；已遇見者顯示名稱、英文名、所屬區域、主題弱點徽章、擊敗次數與 SVG 立繪；未遇見者以剪影＋「`???`」呈現。
4. **視覺規範**：全面採用 `css/ui-tokens.css`（`.kr-dq-panel` 金框＋青綠 `--accent` 點綴），375px 無水平捲動。

---

## TASK 4 — 約 60 秒戰鬥新手引導（`js/battle/tutorial.js`）

1. **4 步驟互動引導覆蓋層**：
   - 步驟 1：**選擇技能**（引導點擊火球等技能）
   - 步驟 2：**回答單字題**（說明快速作答可觸發暴擊）
   - 步驟 3：**閃避反擊**（說明答錯後可在時限內閃避，零傷害）
   - 步驟 4：**裝備符文**（說明學過的單字會成為符文，針對魔物弱點加傷）
2. **觸發規則（純函式 `resolveTutorialMode(profile)`）**：
   - 新玩家（`tutorialSeen === false && xp === 0`）首次進入戰鬥自動啟動引導。
   - 舊玩家（`tutorialSeen === false && xp > 0`）先彈出簡短詢問框（「是否要觀看 60 秒戰鬥教學？」— 要觀看／跳過），避免干擾老玩家。
   - 任何步驟皆可一鍵「跳過」，完成或跳過後寫入 `profile.tutorialSeen = true` 僅顯示一次。

---

## TASK 5 — 主題區域＋2D 世界地圖（`data/zones.js`, `js/core/zones.js`, `js/screens/map.js`）

1. **3 個資料驅動區域**：
   - `village`（新手村 / Làng Tân Thủ）：預設解鎖。主題 `town`、`nature`、`battle`。魔物：`slime`、`golem`、Boss `boss1`。天空暖藍＋草地綠。
   - `market`（市集 / Chợ Phiên）：擊敗 `boss1` 後解鎖。主題 `town`、`adventure`、`feelings`。魔物：`mimic_slime`（市集史萊姆，弱點 `adventure`）、`merchant_golem`（商隊石像，弱點 `feelings`）、Boss `boss_market`（貪婪鐘樓守衛，弱點 `town`，300 HP）。戰鬥場地以程式碼切換黃昏暖橘天空＋石磚色地板／市集道具配色。
   - `library`（圖書館 / Thư Viện Cổ）：擊敗 `boss_market` 後解鎖。主題 `magic`、`feelings`、`battle`。魔物：`ink_slime`（墨水史萊姆，弱點 `magic`）、`tome_golem`（古書石像，弱點 `battle`）、Boss `boss_library`（禁書守護者，弱點 `feelings`，330 HP）。戰鬥場地切換星夜深紫天空＋青綠魔法石板／書架柱道具。
2. **2D 地圖畫面**：
   - 從村莊 HUD「地圖（`🗺️`）」按鈕開啟，顯示 3 個區域節點與連線、解鎖條件、主題標籤、Boss 通關標記。點擊已解鎖區域可切換當前區域（即時切換村莊天空色調與可挑戰魔物列表，也可直接從地圖挑魔物開戰）。

---

## TASK 6 — 每日複習地城（`js/battle/daily-dungeon.js`）

1. **入口**：村莊 3D 場景西側新增「每日地城傳送門（Daily Trial Gate）」並於地圖／HUD 提供快捷入口。
2. **規則（純邏輯）**：
   - 連續 3 場精簡對戰（每場 1 隻試煉怪，約 5 分鐘）。
   - 題庫 **僅使用到期複習詞**（`due`）；若數量不足 6 詞，自動依「錯誤次數高 → 盒數低 → 已學過」順序補齊最弱單字（若全新帳號尚無學習紀錄，則從基礎盒 1 單字補齊）。
   - **獎勵**：通關獲得 **+1 符文塵（`runeDust`）**；玩家可在符文頁消耗 1 符文塵，將任意已解鎖符文的 **顯示等級（`runeVisualBoosts[cardId]`）+1**（上限顯示 Lv.5，附閃耀視覺標記）。
   - **重要設計聲明**：符文塵 **絕不改動真實 Leitner 盒數（`cardStats[id].box`）**，也不影響 SRS 複習排程或 XP 倍率——確保學習引擎誠實反映記憶強度，同時給予正向收集成就感。
   - 每天（台北時間 `YYYY-MM-DD`）可領獎 1 次；缺席幾天 **完全沒有懲罰、不扣任何數值或連勝**。

---

## TASK 7 — 世界裡的英文（招牌 Canvas 貼圖＋公會英文情境對話）

1. **村莊英文招牌（Canvas 2D 貼圖，無外部圖檔）**：
   - 在 3D 村莊建築／地標旁設置木質英文招牌：`Guild Hall`、`Magic Library`、`Market Road`、`Trial Gate`、`Town Square`（依當前區域可變換）。
   - 滑鼠懸停（hover）或點擊（tap）招牌時，浮動提示卡顯示英文原文＋當前語言翻譯與發音按鈕。
2. **公會櫃檯（艾莉絲）情境選擇**：
   - 對話最後提供 1 道英文情境回覆（例如領取冒險者登錄／任務：`"I'd like to register for a quest."` vs 2 個不合語境選項）。
   - 選對：正式解鎖公會委託／給予鼓勵與少許見面提示卷（限一次）；選錯：艾莉絲溫和給出語境提示並可立即重選，**零懲罰**。

---

## TASK 8 — 專案實務標準（本地統計、`DEPLOY.md`、雙語 `README.md`）

1. **本地數據統計（`js/core/analytics.js`，僅存 localStorage `kr.v1.analytics`，絕不上傳）**：
   - 追蹤：工作階段時長（平均／本次）、總體與近期正確率、回訪天數（不重複日期列表，絕不懲罰斷日）。
   - 僅於 `?debug=1` 的快速設定或 `window.__kr.openAnalytics()` 檢視統計面板。
2. **`docs/DEPLOY.md`**：
   - 完整 GitHub Pages 部署步驟、相對路徑檢查清單、無 `.gguf` 模型檔（純基本模式）運作驗證。
   - 檢視 `js/ai/ai-client.js` 與相關呼叫確保缺 `.gguf` 時不出現未處理 rejection 或紅字錯誤。
3. **`README.md`**：
   - 重寫為完整的 **繁體中文＋Tiếng Việt** 雙語說明（專案簡介、玩法與符文／區域／每日地城特色、啟動方式、測試方式、語言切換、GitHub Pages 部署指引、Credits 連結）。
