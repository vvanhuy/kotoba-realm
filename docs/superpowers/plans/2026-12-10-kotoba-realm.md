# 言靈之境 Kotoba Realm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Làm đúng 1 task mỗi phiên; xong task thì commit rồi dừng.

**Goal:** Game RPG 3D anime học tiếng Anh chạy trên trình duyệt: tân thủ hạng F mạnh lên bằng cách dùng tiếng Anh để đánh quái và hạ boss.

**Architecture:** SPA HTML/CSS/JS thuần, ES modules, thư viện chép vào `vendor/` và nạp qua importmap (three@0.160.0, @wllama/wllama@3.13.0). Logic thuần ở `js/core`, `js/battle/engine.js`, `js/battle/questions.js`, `js/ai/prompts.js`, `js/ai/quests.js` có test `node --test`; Three.js và DOM chỉ ở `js/world`, `js/screens`, `*-ui.js`.

**Tech Stack:** HTML5, CSS3, ES2022 modules, Three.js r160 (MeshToonMaterial), wllama 3.13.0 + Qwen3.5-0.8B GGUF, Web Speech API, Web Audio/HTMLAudio, localStorage, Node ≥ 20 (test), playwright (kiểm giao diện).

**Spec:** `docs/superpowers/specs/2026-12-10-kotoba-realm-design.md`

**Công cụ (làm một mình, 2 gói):** cột "Viết" = agent viết code; "Review" = model khác đọc lại diff trước khi merge.

## Global Constraints

- Không bundler, không dependency npm; `package.json` = `{"type":"module","scripts":{"test":"node --test tests/"}}`.
- importmap trỏ **đường dẫn tương đối** (không CDN): `three` → `./vendor/three/three.module.js`, `three/addons/` → `./vendor/three/addons/`; `@wllama/wllama` → `./vendor/wllama/esm/index.js`; file `.wasm` của wllama nằm trong `vendor/wllama/` và cấu hình đường dẫn theo README wllama 3.x (tra Context7, không đoán). Lý do: bản USB phải chạy không cần mạng (design mục 13).
- Model: thử `./models/<tên>.gguf` trước, không có (bản GitHub Pages) thì tải từ Hugging Face.
- Model `Qwen3.5-0.8B-Q4_K_M.gguf` (unsloth); dự phòng `Qwen3-0.6B-Q4_K_M.gguf` — URL đầy đủ ở design mục 1.
- localStorage tiền tố `kr.v1.`; dữ liệu học theo hồ sơ `kr.v1.p.<profileId>.*`; attempts tối đa 2000; aiCache tối đa 200.
- `BOX_MULT = {1:2.0, 2:1.5, 3:1.0, 4:0.5, 5:0.1}`, `HINT_MULT = {0:1, 1:0.7, 2:0.4, 3:0}`; hạng F 0 · E 150 · D 400 · C 800 · B = hạ boss; `level = 1 + floor(sqrt(xp/25))`.
- Sát thương: `min(base × combo × weakness × crit, ceil(0.30 × maxHp))`, `base = 10 + 5 × box`, `combo = [1,1,1.5,2,3][min(streak,4)]`, `weakness ∈ {1,3}`, `crit = 2` khi trả lời trong 40% đầu thời gian.
- UI 繁體中文 (từ Đài Loan); chuỗi ngoài vào DOM qua `textContent`/`esc()`.
- AI không bao giờ quyết định đúng/sai, XP hay sát thương.
- Mobile-first, không cuộn ngang ở 375px, nút ≥ 44px; dừng render 3D khi mở lớp phủ.

## Review Focus

1. **Save hỏng / sai định dạng** (localStorage `'{hỏng'`, file nhập thiếu trường hoặc sai `version`) → không sập, không ghi đè, toast. Test ở Task 2.
2. **Cày từ dễ**: từ ở hộp 5 trả lời đúng mãi gần như không lên cấp; từ hộp 1 cho XP gấp đôi. Test ở Task 2.
3. **Một đòn hạ boss / combo vô hạn**: sát thương mỗi đòn không vượt 30% HP tối đa; combo tối đa ×3. Test ở Task 3.
4. **AI trả JSON hỏng, nói lan man, lẫn `<think>`, hoặc model không tải được** → nhiệm vụ/lời thoại dự phòng, trận đánh không kẹt. Test ở Task 7.
5. **Chuỗi chứa HTML** (tên nhân vật, thẻ tự tạo, đầu ra AI) → hiện nguyên văn. Test ở Task 1 (`esc`) và playwright ở Task 2, 8.

---

### Task 1: Khung + dữ liệu + lưu trữ · Viết: Antigravity (Gemini) · Review: Claude

**Files:** Create `package.json`, `.gitignore`, `README.md` (khung), `CREDITS.md`, `docs/TEST-CHECKLIST.md`, `vendor/three/three.module.js` (+ addons thật sự dùng), `vendor/wllama/` (từ `npm pack @wllama/wllama@3.13.0`), `js/core/config.js`, `js/core/data.js`, `js/core/storage.js`, `js/core/ui.js`; Test `tests/data.test.js`, `tests/storage.test.js`, `tests/ui.test.js`, `tests/fixtures/raw-words.js` (8 mục chép nguyên văn từ dữ liệu thật: `baby`, `born`, `weekend`, `female` (câu sinh tự động), `ma'am`, `last name / family name`, một `pos` = `'n.[C] [U]'`, một từ trùng).

**Interfaces — Produces:**
`normalizeEntry(raw) -> Card|null` · `loadCards() -> Promise<Card[]>` (đọc `globalThis.ENGLISH_2000_DATA.words`) · `gameCards(cards) -> Card[]` · `pickDistractors(card, n, pool, rng) -> Card[]` · `load(key, fallback)` · `save(key, value) -> boolean` · `profileKey(profileId, name) -> string` (`'kr.v1.p.' + id + '.' + name`) · `recordAttempt(profileId, attempt) -> {box}` · `getCardStat(profileId, cardId) -> {box, seen, correct, wrong}` · `getAttempts(profileId, filter?)` · `esc(str)` · `shuffle(arr, rng)` · `sample(arr, n, rng)`.

- [ ] **Step 1: Test thất bại**
```js
test('normalizeEntry maps real fields', () => { const c = normalizeEntry(RAW.baby);
  assert.equal(c.id,'b:0001'); assert.equal(c.zh,'嬰兒'); assert.equal(c.pos,'n.'); assert.equal(c.unit,'Life Stages'); });
test('generated example dropped', () => assert.equal(normalizeEntry(RAW.female).example, ''));
test('pos parsing', () => { /* 'n.[C] [U]'→'n.', 'a.'→'adj.', 'a.；v.'→'adj.', ''→'' */ });
test('phrases', () => { assert.equal(normalizeEntry(RAW.lastName).isPhrase, true); assert.equal(normalizeEntry(RAW.maam).isPhrase, false); });
test('pickDistractors: 3 distinct, ≠ answer, no phrase, falls back when unit small', ...);
test('load returns fallback on corrupted JSON', () => { ls.setItem('kr.v1.x','{hỏng'); assert.deepEqual(load('kr.v1.x', []), []); });
test('Leitner: correct ×2 → box 3; wrong → box 1; max 5', ...);
test('attempts capped at 2000 newest', ...);
test('esc', () => assert.equal(esc(`<img src=x onerror="a">&'`), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;'));
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết theo design mục 3; `storage.js` đọc `globalThis.localStorage` lúc gọi hàm; test dùng localStorage giả bằng `Map`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): data adapter, safe storage, Leitner stats`.

### Task 2: Hồ sơ + tiến trình + màn title · Viết: Antigravity · Review: Claude

**Files:** Create `js/core/profile.js`, `js/core/progression.js`, `js/screens/title.js`, `index.html` (khung SPA + importmap), `js/main.js`, `css/base.css`, `css/screens.css`; Test `tests/profile.test.js`, `tests/progression.test.js`.

**Interfaces — Produces:**
`createProfile({name, hair, outfit, job}) -> Profile` (throws `'請輸入角色名稱'` / `'名稱最多 12 個字'`) · `listProfiles()` · `getActive()` · `setActive(id)` · `saveProfile(p)` · `deleteProfile(id)` · `exportSave(id) -> string` · `importSave(json) -> Profile` (throws `'存檔格式錯誤'`) · `xpFor(box, correct, hintLevel) -> number` · `levelOf(xp) -> number` · `rankOf(xp, bossesDefeated) -> 'F'|'E'|'D'|'C'|'B'` · `applyResult(profile, {box, correct, hintLevel, skill}) -> {profile, gainedXp, levelUp, rankUp}` (skill ∈ `vocab|grammar|listening|talk`).

- [ ] **Step 1: Test thất bại**
```js
test('new profile starts at F rank, level 1, 0 xp', ...);
test('xpFor', () => { assert.equal(xpFor(1,true,0),20); assert.equal(xpFor(5,true,0),1); assert.equal(xpFor(3,true,1),7); assert.equal(xpFor(2,false,0),0); assert.equal(xpFor(1,true,3),0); });
test('levelOf', () => { assert.equal(levelOf(0),1); assert.equal(levelOf(25),2); assert.equal(levelOf(400),5); assert.equal(levelOf(2025),10); });
test('rankOf', () => { assert.equal(rankOf(149,[]),'F'); assert.equal(rankOf(150,[]),'E'); assert.equal(rankOf(800,[]),'C'); assert.equal(rankOf(5000,[]),'C'); assert.equal(rankOf(800,['boss1']),'B'); });
test('grinding easy words pays less than reviewing weak ones', () => {
  // 100 câu đúng ở hộp 5 = 100 XP (vẫn hạng F) < 10 câu đúng ở hộp 1 = 200 XP
  assert.equal(100 * xpFor(5,true,0), 100); assert.equal(rankOf(100,[]), 'F');
  assert.ok(10 * xpFor(1,true,0) > 100 * xpFor(5,true,0)); });
test('applyResult adds xp to the right stat and reports levelUp', ...);
test('export → import round-trip keeps attempts and cardStats', ...);
test('importSave rejects wrong version / missing profile / non-JSON without touching storage', ...);
test('profiles isolate learning data', () => { /* attempt ở hồ sơ A không xuất hiện ở hồ sơ B */ });
```
- [ ] **Step 2:** FAIL → viết → PASS.
- [ ] **Step 3:** Màn title: danh sách hồ sơ, tạo nhân vật (tên, 6 màu tóc, 6 màu áo, 3 職業), 「匯入存檔」 (input file), nút 「開始冒險」 (cũng là thao tác mở khoá âm thanh). Hồ sơ mới: cảnh mở đầu 3 khung thoại (quyển sách phát sáng → 「言靈，覺醒！」 → tới làng), có nút 「跳過」.
- [ ] **Step 4: Playwright** 375 + 1280: tạo hồ sơ tên `<img src=x onerror=alert(1)>` → hiện nguyên văn; tải lại trang → hồ sơ còn; console 0 lỗi.
- [ ] **Step 5:** Commit `feat(profile): local profiles, Leitner XP, ranks, save export/import`.

### Task 3: Engine trận đánh + câu hỏi (THUẦN) · Viết: Claude Code · Review: Gemini

**Files:** Create `js/battle/engine.js`, `js/battle/questions.js`, `data/monsters.js`, `data/dialogues.js`; Test `tests/engine.test.js`, `tests/questions.test.js`.

**Interfaces — Produces:**
`createBattle(monsterDef, playerHp = 100) -> BattleState` · `damageFor({box, streak, weakness, fast, maxHp}) -> number` · `answer(state, {correct, box, questionType, elapsedMs, limitMs, hintLevel}) -> {state, events[]}` (events: `'hit'|'crit'|'weak'|'heal'|'counter'|'phase'|'win'|'lose'`) · `phaseOf(state) -> 1|2|3` · `makeMeaningQuestion(card, pool, rng) -> {type:'meaning', prompt, options[4], answer, cardId}` · `makeOrderQuestion(card, rng) -> {type:'order', tokens[], ending, answer, cardId}` · `isOrderCorrect(tokens, answer) -> boolean` · `makeTalkQuestion(rng) -> {type:'talk', taunt, options[3], answer}`.

- [ ] **Step 1: Test thất bại**
```js
test('damage base by box', () => assert.equal(damageFor({box:1,streak:0,weakness:1,fast:false,maxHp:300}), 15));
test('combo table', () => { /* streak 0,1→×1; 2→×1.5; 3→×2; 4,9→×3 */ });
test('cap 30% maxHp', () => assert.equal(damageFor({box:5,streak:9,weakness:3,fast:true,maxHp:300}), 90));
test('wrong answer resets streak and applies counter', ...);
test('heal +15 every 4 consecutive correct, max 100', ...);
test('boss phases switch at 60% and 30% HP', ...);
test('meaning question: 4 distinct options, answer inside, no phrases', ...);
test('meaning question pool prefers human translations (zhMachine === false) when ≥ 4 available', ...);
test('order question from "Jimmy was born in January." keeps ending "." and is solvable', ...);
test('isOrderCorrect ignores case of first word only', ...);
test('talk question answer ∈ options', ...);
```
- [ ] **Step 2:** FAIL → viết → PASS (không import DOM/Three).
- [ ] **Step 3:** Commit `feat(battle): pure battle engine and question builders`.

### Task 4: Nạp model AI + trang đo · Viết: Claude Code · Review: — · **LÀM SỚM NHẤT trên laptop demo**

**Files:** Create `js/ai/ai-client.js`, `ai-test.html`, `js/ai/ai-test-page.js`; Copy (chỉ đọc) `ref/llm-tutorial.html`, `ref/english-tutor.html`.

**Interfaces — Produces:** `getStatus()`, `onStatusChange(cb)`, `init(onProgress)`, `generate(messages, {onToken, signal, maxTokens=160, temperature=0.3}) -> Promise<string>`.

- [ ] **Step 1:** Đọc `ref/*` (+ Context7 nếu có wllama); ghi trong commit message: hàm nạp, cache, stream lấy từ file nào.
- [ ] **Step 2:** `ai-test.html` hiển thị tiến độ %, `isSecureContext`, `crossOriginIsolated`, `navigator.gpu ? '有':'無'`, số luồng, thời gian nạp, token/s; nút 載入模型 / 生成 / 停止.
- [ ] **Step 3: Thủ công trên laptop demo:** hỏi 「用繁體中文解釋 environment 和 equipment 的差別」; ghi thời gian nạp lần 1, lần 2, token/s vào `docs/TEST-CHECKLIST.md`. **< 3 token/s → đổi model dự phòng.**
- [ ] **Step 4:** Commit `feat(ai): wllama client and benchmark page`.

### Task 5: Giao diện trận đánh · Viết: Antigravity · Review: Claude

**Files:** Create `js/battle/battle-ui.js`, `css/battle.css`, `js/core/audio.js`, `js/core/tts.js`, `assets/audio/*` (Kenney CC0); Modify `CREDITS.md`.

**Interfaces — Consumes:** Task 1–3. **Produces:** `openBattle(monsterId, profile, {onEnd})`; `audio.unlock()`, `audio.sfx(name)`, `audio.bgm(name|null)`, `audio.setVolume(channel, 0..1)`; `speak(text)`.

- [ ] **Step 1:** Lớp phủ: thanh HP 2 bên, đồng hồ câu (chỉ câu nghĩa), combo, câu hỏi, nút gợi ý (đếm 提示卷), hiệu ứng số sát thương bay lên; câu xếp: chip chạm để đặt/gỡ (không drag & drop). Kết thúc: bảng XP nhận được, lên cấp/hạng.
- [ ] **Step 2:** Sai → khung 「導師的建議」 (bản dự phòng không AI; Task 7 gắn AI).
- [ ] **Step 3: Playwright** 375 + 1280: thắng 1 trận slime (bấm đáp án đúng đọc từ state test hook `window.__kr`), thua 1 trận; XP và hộp Leitner thay đổi đúng như test; âm thanh không lỗi console khi chưa bấm 「開始冒險」.
- [ ] **Step 4:** Commit `feat(battle): battle overlay, sfx, tts`.

### Task 6: Thế giới 3D · Viết: Antigravity (Gemini) · Review: Claude

**Files:** Create `js/world/scene.js`, `js/world/actors.js`, `js/world/input.js`, `css/hud.css`; Modify `js/main.js`, `index.html`.

**Interfaces — Produces:** `initWorld(canvas, profile)`, `pauseWorld()`, `resumeWorld()`, `onInteract(cb)` (cb nhận `{kind:'npc'|'monster'|'gate', id}`).

- [ ] **Step 1:** Làng 起始之村 bằng khối hình học + `MeshToonMaterial` + viền đen; nhân vật chibi theo màu hồ sơ; 2 NPC; 3 điểm quái (2 slime, 1 golem — golem ẩn khi hạng F); cổng boss (mở ở hạng D).
- [ ] **Step 2:** Chạm/click mặt đất để đi (raycaster); chạm NPC/quái → đi tới → `onInteract`; camera 3/4 bám theo; render theo yêu cầu; `pauseWorld()` khi mở lớp phủ.
- [ ] **Step 3:** HUD: tên, hạng, thanh XP, HP, nút 📖 🪪 ⚙️, chấm trạng thái AI; khung thoại visual novel cho NPC.
- [ ] **Step 4: Kiểm** playwright 375 + 1280 chụp; trên laptop demo đo FPS (DevTools) khi đi lại ≥ 30; mở trận → GPU/CPU giảm (render dừng).
- [ ] **Step 5:** Commit `feat(world): toon 3D village, tap-to-move, HUD`.

### Task 7: AI trong game · Viết: Claude Code · Review: Gemini

**Files:** Create `js/ai/prompts.js`, `js/ai/quests.js`, `js/ai/explain-panel.js`; Modify `js/battle/battle-ui.js` (gắn panel), `js/world/*` (NPC lễ tân), `data/dialogues.js`; Test `tests/prompts.test.js`, `tests/quests.test.js`.

**Interfaces — Produces:** `buildExplainMessages({mode, prompt, expectedCard, givenCard, given})` · `fallbackExplanation({expectedCard, givenCard, given}) -> string` · `stripThinking(text) -> string` · `parseJSONLoose(text) -> object|null` (lấy khối `{…}` cân bằng ngoặc đầu tiên) · `validateQuest(obj) -> Quest|null` · `fallbackQuest(dateStr) -> Quest` (chọn theo ngày, ổn định) · `buildTauntMessages(bossName)` · `mountExplainPanel(el, {...})`.

- [ ] **Step 1: Test thất bại**
```js
test('explain prompt carries dataset meanings and ends with the hard rule', ...);
test('fallbackExplanation', () => assert.equal(fallbackExplanation(sample), '正確答案是 environment：環境。你選的 equipment 是：設備。'));
test('fallbackExplanation without givenCard', () => assert.equal(fallbackExplanation({expectedCard: env, givenCard: null, given: 'enviroment'}), '正確答案是 environment：環境。你的答案是 enviroment。'));
test('stripThinking', () => { assert.equal(stripThinking('<think>abc</think>答案'),'答案'); assert.equal(stripThinking('<think>abc'),''); });
test('parseJSONLoose extracts first balanced object from chatter', ...);
test('validateQuest rejects unknown type, count 0 or 11, missing title', ...);
test('fallbackQuest is the same for the same date', ...);
```
- [ ] **Step 2:** FAIL → viết → PASS.
- [ ] **Step 3:** Gắn: sư phụ (cache 200), lễ tân giao 1 nhiệm vụ/ngày (AI → `validateQuest` → thử lại 1 lần → dự phòng), câu khiêu khích của boss. Model chỉ tải khi người chơi bật; điện thoại (`deviceMemory < 4` hoặc màn < 768px) mặc định tắt AI.
- [ ] **Step 4: Kiểm** tắt mạng trước khi nạp → toast 「AI 載入失敗，已改用基本模式」, game vẫn chơi; trên laptop demo chạy **10 câu sai**, ghi số giải thích đúng/sai, lẫn giản thể vào `docs/TEST-CHECKLIST.md` (số liệu để nói về giới hạn AI khi demo).
- [ ] **Step 5:** Commit `feat(ai): mentor explanations, daily quests, boss taunts with fallbacks`.

### Task 8: 魔導書 + 冒險者卡 · Viết: Antigravity · Review: Claude

**Files:** Create `js/screens/grimoire.js`, `js/screens/status.js`, `js/core/stats.js`; Modify `js/core/data.js` (thêm `addUserCard`, lưu `kr.v1.p.<id>.userCards`); Test `tests/stats.test.js`, `tests/data.test.js` (thêm case).

**Interfaces — Produces:** `addUserCard(profileId, {word, zh, pos, example}) -> Card` (throws `'請輸入英文單字'`, `'請輸入中文意思'`, `'此咒語已存在'`) · `summarize(attempts) -> {total, correct, accuracy}` · `dailyCounts(attempts, days=7, now) -> [{label:'MM/DD', count}]` (Asia/Taipei) · `weakCards(profileId, limit=10) -> [{cardId, wrong, box}]`.

- [ ] **Step 1: Test thất bại:** attempt `2026-12-09T16:30:00Z` → cột `12/10`; luôn 7 cột; `summarize([])` = `{0,0,0}`; `addUserCard` báo trùng không phân biệt hoa/thường và khoảng trắng.
- [ ] **Step 2:** FAIL → viết → PASS.
- [ ] **Step 3:** Màn theo design mục 10 (lật thẻ CSS 3D + Space, 🔊, lọc, tìm, thêm thẻ; chỉ số dạng thanh, biểu đồ cột `div`, 破損頁 + 「導師的建議」).
- [ ] **Step 4: Playwright** 375 + 1280; thêm thẻ `apple/蘋果` → tải lại vẫn còn; nhập `<img src=x onerror=alert(1)>` → nguyên văn; tìm `zzzz` → 「找不到符合的咒語」.
- [ ] **Step 5:** Commit `feat(screens): grimoire flashcards and adventurer status`.

### Task 9: Boss + hoàn thiện luồng · Viết: Claude Code · Review: Gemini

**Files:** Modify `js/battle/battle-ui.js`, `data/monsters.js`, `data/dialogues.js`, `js/world/*`; Create `js/screens/settings.js`, `js/screens/credits.js`.

- [ ] **Step 1:** Boss 3 phase (design 6.3) dùng engine Task 3; (nếu kịp) 聽力護盾 mỗi 3 lượt, 言靈技 (design 6.4); hạ boss → hạng B, danh hiệu, +3 提示卷. Cổng boss ghi 「語序之塔 1F」.
- [ ] **Step 2:** Settings: âm lượng 2 kênh, bật/tắt AI, xuất save, xoá hồ sơ (xác nhận 2 bước). Credits: đọc từ `CREDITS.md` (nội dung tĩnh trong HTML).
- [ ] **Step 3: Kiểm toàn luồng** trên laptop demo + điện thoại: tạo nhân vật → đánh slime → lên E → golem → lên D → boss → hạng B; ghi thời gian một lượt chơi vào TEST-CHECKLIST (dùng `window.__kr.grantXp()` chỉ khi `?debug=1` để rút ngắn khi demo).
- [ ] **Step 4:** Commit `feat(boss): three-phase boss, settings, credits`.

### Task 10: Review chéo, README, đóng gói · Viết: Claude · Review: Gemini

- [ ] **Step 1:** `superpowers:requesting-code-review` (hoặc `code-review`) trên toàn nhánh; ưu tiên: `innerHTML` chưa escape, render không dừng khi có lớp phủ, key localStorage sai tiền tố, AI quyết định kết quả ở đâu đó.
- [ ] **Step 2:** Sửa lỗi; `npm test` PASS; playwright quét mọi màn ở 375/768/1280.
- [ ] **Step 3:** README (cách chạy, trình duyệt, cấu trúc, nguồn dữ liệu và tài nguyên, phạm vi dùng AI); deploy GitHub Pages (https) và thử nạp model từ link đó **trên một máy khác** (cửa sổ ẩn danh, chưa có cache).
- [ ] **Step 4:** Commit `chore: review fixes, README, deploy`.

### Task 11: Bản USB dự phòng · Viết: Claude Code · Review: tự thử trên máy khác

**Files:** Create `啟動遊戲.bat`, `server.ps1`, `start.command`, `說明.txt`; Modify `index.html` (script chặn `file://` đặt trước importmap).

- [ ] **Step 1:** Chặn `file://`: script thường (không `type="module"`) kiểm `location.protocol === 'file:'` → ẩn trang, hiện 「請雙擊 啟動遊戲.bat（Windows）或 start.command（macOS）開啟遊戲」.
- [ ] **Step 2:** `server.ps1`: `HttpListener` ở `http://localhost:8765/`, phục vụ thư mục chứa script, MIME đúng (`.js/.mjs` → `text/javascript`, `.wasm` → `application/wasm`, `.json`, `.gguf` → `application/octet-stream`, `.html`, `.css`, `.png`, `.ogg`, `.mp3`), chặn đường dẫn có `..`, tự mở trình duyệt. `啟動遊戲.bat` gọi `powershell -ExecutionPolicy Bypass -File server.ps1`. `start.command`: `python3 -m http.server 8765` + `open`.
- [ ] **Step 3: Thử thật:** chép ra USB (kèm `models/`), sang **máy Windows khác**, **tắt Wi-Fi**: bấm đúp `index.html` → thấy hướng dẫn; bấm đúp `啟動遊戲.bat` → game chạy, AI trả lời, console 0 lỗi đỏ, tab Network không có request ra ngoài.
- [ ] **Step 4:** `說明.txt` (繁中): cách mở, Chrome/Edge, link GitHub Pages. Commit `chore: usb launcher`.
