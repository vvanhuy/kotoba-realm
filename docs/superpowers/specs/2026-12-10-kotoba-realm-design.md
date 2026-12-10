# Design — 言靈之境 Kotoba Realm · Project cuối kì Web 程式設計 (YZU 1151)

> **Vai trò:** design doc (bước Brainstorm của `superpowers:brainstorming`), Huy duyệt từng phần trong phiên 10/12/2026.
> **Làm một mình** (Huy), demo cuối **Thứ Năm 17/12/2026**, ngân sách ~2 giờ/ngày (≈ 14–16 giờ).
> Plan: `docs/superpowers/plans/2026-12-10-kotoba-realm.md` · Đề: `docs/DE-BAI.md` · Quy ước agent: `CLAUDE.md`.
> **Cập nhật 10/12 15:40:** thầy đồng ý làm một mình; chỉ chấm demo web; **không cần** báo cáo PDF, slide, AI-LOG; nộp bằng **link web hoặc USB đều được** → nộp chính = link GitHub Pages, USB = bản dự phòng (xem mục 13).
> Giao diện: **繁體中文 (từ Đài Loan)**; nội dung học: tiếng Anh. Comment code: tiếng Anh ngắn.

---

## 0. Ý tưởng trong 3 câu

Game RPG 3D phong cách anime chạy trên trình duyệt. Người chơi bị triệu hồi sang thế giới nơi **ngôn từ là phép thuật**; mọi nhân vật bắt đầu là **tân thủ hạng F** và mạnh lên bằng cách **dùng tiếng Anh** để đánh quái, làm nhiệm vụ, hạ boss.
Học = sức mạnh: XP lấy theo hộp Leitner của từ (từ yếu cho nhiều XP), nên cách lên cấp nhanh nhất chính là ôn đúng chỗ yếu.

### Vì sao chọn (tóm tắt khảo sát 10/12)
- Bản "web flashcard + quiz" là dạng phổ biến nhất trên GitHub và gần giống `english-tutor.html` mẫu của thầy → bỏ.
- Nguyên tắc tránh "chocolate-covered broccoli": tiếng Anh phải **là** luật chơi (đánh quái = dùng đúng ngữ pháp), không phải lớp quiz dán lên game.
- AI: nguyên tắc từ repo `llm-npc-engine` — **AI chỉ nói, code chấm điểm** (model 0.8B không đáng tin để quyết định đúng/sai).

### Đối chiếu yêu cầu bắt buộc của đề

| Đề yêu cầu | Trong game |
|---|---|
| Flashcard: thêm, duyệt, lật; có từ, phát âm, nghĩa 中文 | **魔導書 Grimoire**: lật thẻ, 🔊 `speechSynthesis`, thêm 「自創咒語」 |
| ≥ 2 mini game gắn từ vựng/ngữ pháp/hội thoại | **詞彙史萊姆** (nghĩa, có giờ) · **亂序石像** (xếp câu) · Boss phase 3 (chọn câu đáp hội thoại) |
| ≥ 1 AI chạy trong trình duyệt, gắn vào quá trình học | Sư phụ giải thích câu sai · lễ tân giao nhiệm vụ · boss nói câu khiêu khích (wllama, Qwen3.5-0.8B) |
| Lịch sử học | **冒險者卡 Status**: hạng, 4 chỉ số, biểu đồ 7 ngày, 破損頁 (từ hay sai) |
| RWD, xử lí lỗi | Chạm để đi (raycaster), HUD nút lớn, AI lỗi → câu dự phòng |
| Nhóm 1 người: ít game hơn nhưng đủ luồng | 2 loại quái + 1 boss, đủ luồng tạo nhân vật → học → đánh → lên hạng |

---

## 1. Ràng buộc kĩ thuật (agent PHẢI tuân theo)

1. **HTML + CSS + JavaScript thuần, ES modules, không bundler, không dependency npm.** Thư viện **chép vào `vendor/`** (xem mục 13) và nạp qua `<script type="importmap">` bằng đường dẫn tương đối, **ghim phiên bản**:
   - `three@0.160.0` (`build/three.module.js` + `examples/jsm/`) — trùng phiên bản đã dùng ở HW5.
   - `@wllama/wllama@3.13.0` (`esm/index.js` + file `.wasm` cục bộ) — đúng bản thầy dùng (thầy nạp từ CDN; mình chép về để chạy không cần mạng).
2. Khi dev chạy qua `python -m http.server 8765` → `http://localhost:8765/`; trên USB dùng `啟動遊戲.bat` (mục 13). **Không bao giờ** mở bằng `file://`.
3. AI chạy trong trình duyệt, không cloud API, không API key.
   - Model chính `https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf` (~508 MB); dự phòng `https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q4_K_M.gguf`.
   - Cách nạp, cache, streaming: theo README/tài liệu wllama 3.x (tra Context7); trang `llm-tutorial.html` của thầy chỉ để tham khảo nếu có. Lọc bỏ `<think>…</think>` của Qwen trước khi hiển thị.
   - **AI không bao giờ quyết định đúng/sai, XP, sát thương.** Mọi kết quả do code tính từ dữ liệu.
4. Chuỗi do người dùng nhập hoặc AI sinh → DOM qua `textContent`/`esc()`. Cấm `innerHTML` với chuỗi chưa escape.
5. localStorage key tiền tố `kr.v1.`; mọi `JSON.parse` trong `try/catch`.
6. Logic thuần (`js/core/*` trừ `ui.js`/`audio.js`/`tts.js`, `js/battle/engine.js`, `js/battle/questions.js`, `js/ai/prompts.js`, `js/ai/quests.js`) **không đụng DOM/Three.js** → import được trong Node để `node --test`. Hàm ngẫu nhiên nhận `rng` làm tham số.
7. Không thư viện UI (Bootstrap/Tailwind). Biểu đồ bằng `div` + CSS.
8. Không commit `*.gguf`, `*.bin`, `node_modules/`, `.env`. Tài nguyên âm thanh/mô hình chỉ từ nguồn ở mục 9, ghi vào `CREDITS.md`.
9. Hiệu năng (máy demo phải chạy cả Three.js lẫn model AI trên CPU): render theo yêu cầu (chỉ khi có chuyển động), `renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))`, không đổ bóng, **dừng render 3D khi mở lớp phủ** (trận đánh, 魔導書, Status).

---

## 2. Cấu trúc thư mục

```
kotoba-realm/
├── index.html                 # SPA: canvas 3D + các lớp phủ (screens)
├── ai-test.html               # trang đo model trên máy demo (không có trong menu) + js/ai/ai-test-page.js
├── css/  base.css  hud.css  battle.css  screens.css
├── js/
│   ├── main.js                # khởi động, điều hướng màn (title → world ⇄ overlays)
│   ├── core/
│   │   ├── config.js          # hằng số, URL model, ngưỡng hạng, bảng XP
│   │   ├── data.js            # nạp WORDS + thẻ tự tạo, gameCards, pickDistractors
│   │   ├── storage.js         # load/save an toàn, attempts, CardStat (Leitner)
│   │   ├── profile.js         # nhiều hồ sơ, tạo nhân vật, xuất/nhập JSON
│   │   ├── progression.js     # XP theo Leitner, cấp, hạng F→B, 4 chỉ số
│   │   ├── stats.js           # summarize, dailyCounts (Asia/Taipei), weakCards
│   │   ├── ui.js              # esc, toast, shuffle, sample, typewriter
│   │   ├── audio.js           # 2 kênh BGM/SFX, unlock sau click, âm lượng
│   │   └── tts.js             # speak(text) bằng speechSynthesis
│   ├── world/
│   │   ├── scene.js           # renderer, camera, ánh sáng, toon, render-on-demand
│   │   ├── actors.js          # nhân vật chibi + quái dựng từ khối hình học, viền đen
│   │   └── input.js           # chạm/click để đi (raycaster), chạm NPC/quái
│   ├── battle/
│   │   ├── engine.js          # THUẦN: HP, sát thương, combo, chí mạng, điểm yếu, phase, gợi ý
│   │   ├── questions.js       # THUẦN: tạo câu hỏi nghĩa / xếp câu / hội thoại
│   │   └── battle-ui.js       # lớp phủ trận đánh (DOM)
│   ├── ai/
│   │   ├── ai-client.js       # wllama: init, generate (stream), status
│   │   ├── prompts.js         # THUẦN: dựng prompt, stripThinking, fallback
│   │   ├── quests.js          # THUẦN: kiểm JSON nhiệm vụ + ngân hàng dự phòng
│   │   └── explain-panel.js   # khung 「導師的建議」 khi trả lời sai
│   └── screens/  title.js  grimoire.js  status.js  settings.js  credits.js
├── data/
│   ├── words.js               # 120 từ tự soạn (mục 3), Huy duyệt
│   ├── monsters.js            # định nghĩa quái, boss (HP, điểm yếu, loại câu hỏi)
│   └── dialogues.js           # ngân hàng câu boss phase 3 + câu khiêu khích dự phòng
├── assets/  audio/  (Kenney CC0, nhạc từ DOVA/OpenTracks)   models/ (tuỳ chọn, Quaternius CC0)
├── tests/                     # node --test
├── vendor/  three/  wllama/       # thư viện chép cục bộ cho bản USB (mục 13)
├── models/                    # GGUF cho bản USB, KHÔNG commit
├── 啟動遊戲.bat  server.ps1  start.command   # trình khởi động (mục 13)
├── docs/  DE-BAI.md  TEST-CHECKLIST.md  superpowers/
├── CREDITS.md   CLAUDE.md   package.json   .gitignore   README.md
```

`package.json` = `{"type":"module","scripts":{"test":"node --test tests/"}}`, không dependency.

---

## 3. Dữ liệu từ vựng — **bộ từ tự soạn** (quyết định 10/12)

Không dùng `english-2000-data.js` của thầy (thầy xác nhận đó chỉ là tham khảo). Lý do chọn tự soạn: dữ liệu của thầy không có phiên âm, 63% thiếu từ loại, 1321 câu ví dụ sinh tự động và 1260 nghĩa dịch máy; bộ tự soạn nhỏ hơn nhưng sạch, có phiên âm IPA (đề yêu cầu flashcard có phát âm).

- File `data/words.js` (ES module): `export const WORDS = [ ... ]`, **120 từ = 6 chủ đề × 20**, chủ đề gắn thế giới game: 冒險 (adventure), 戰鬥 (battle), 魔法 (magic), 城鎮 (town), 自然 (nature), 情緒 (feelings).
- Mỗi mục:
```js
{ id: 'w001', word: 'shield', ipa: '/ʃiːld/', pos: 'n.',            // pos ∈ n. v. adj. adv. phrase
  zh: '盾牌', example: 'The knight raised his shield.',                // 4–10 từ, chứa word (hoặc dạng chia)
  exampleZh: '騎士舉起了他的盾牌。', topic: 'battle', level: 1 }       // level 1–3
```
- `isPhrase = pos === 'phrase'` → không dùng cho câu nghĩa/xếp câu.
- **AI soạn, Huy duyệt:** agent sinh theo lô 20 từ (1 chủ đề); Huy (TOCFL C1) đọc lại `zh`/`exampleZh` (繁體, từ Đài Loan) trước khi commit. Nghĩa sai trong trận sẽ phạt người chơi vì lỗi dữ liệu, nên **chưa duyệt thì chưa commit**.
- Test kiểm dữ liệu (`tests/words.test.js`): `id` và `word` không trùng; đủ trường, không chuỗi rỗng; `pos` trong tập cho phép; `ipa` dạng `/…/`; `example` 4–10 từ và chứa `word` (so khớp không phân biệt hoa thường, chấp nhận dạng thêm -s/-ed/-ing); `zh`/`exampleZh` không chứa chữ giản thể phổ biến (`这们个说时为对学习语词们见还进过`).
- Đáp án nhiễu: cùng topic → cùng pos → ngẫu nhiên; không trùng `zh` với đáp án.

---

## 4. Hồ sơ người chơi (không có server)

- Màn **title**: danh sách hồ sơ trong trình duyệt + 「建立新角色」 + 「匯入存檔」.
- **Tạo nhân vật**: tên (1–12 ký tự), màu tóc (6), màu áo (6), 職業 (劍士/法師/弓手 — chỉ đổi giao diện và câu thoại). Mọi nhân vật bắt đầu **Lv 1, hạng F, 0 XP**.
- Lưu `kr.v1.profiles = { [profileId]: Profile }`, `kr.v1.activeProfile`. Dữ liệu học (attempts, cardStats, userCards) lưu **theo profileId**: `kr.v1.p.<id>.attempts`…
- **Xuất/nhập**: file `kotoba-save-<tên>-<YYYYMMDD>.json` = `{ version: 1, profile, attempts, cardStats, userCards }`. Nhập: kiểm `version`, kiểu dữ liệu từng trường; file sai → toast 「存檔格式錯誤」, không ghi đè gì.

```js
/** Profile */ { id, name, hair, outfit, job, xp, createdAt, lastPlayed,
               stats: { vocab, grammar, listening, talk },   // 0..∞, cộng từ XP theo loại câu
               hintScrolls, bossesDefeated: [], dailyQuest: { date, questId, progress, done } }
```

---

## 5. Hệ tiến trình

### 5.1 XP theo hộp Leitner (đã chốt)
`xpFor(box, correct, hintLevel)`:
- Sai → 0 XP; hộp của từ về 1.
- Đúng → `round(10 × BOX_MULT[box] × HINT_MULT[hintLevel])`, rồi hộp +1 (tối đa 5).
- `BOX_MULT = {1: 2.0, 2: 1.5, 3: 1.0, 4: 0.5, 5: 0.1}` · `HINT_MULT = {0: 1, 1: 0.7, 2: 0.4, 3: 0}`.
- XP cộng vào chỉ số theo loại câu: nghĩa → `vocab`; xếp câu → `grammar`; câu nghe (khiên) → `listening`; hội thoại/nhiệm vụ → `talk`.

### 5.2 Cấp và hạng
- Cấp: `level = 1 + floor(sqrt(xp / 25))` (Lv 2 ở 25 XP, Lv 5 ở 400 XP, Lv 10 ở 2025 XP).
- Hạng hội mạo hiểm theo XP: **F 0 · E 150 · D 400 · C 800**; **B** chỉ đạt khi hạ boss (thi lên hạng). Hạng mở khoá khu/quái: F làng + 詞彙史萊姆; E thêm 亂序石像; D mở cổng boss.
- Lên cấp/hạng: hiệu ứng + âm thanh + lễ tân chúc mừng (AI hoặc câu dự phòng).

---

## 6. Trận đánh

### 6.1 Quái (data/monsters.js)

| Quái | HP | Câu hỏi | Kỹ năng | Đòn phản |
|---|---|---|---|---|
| 詞彙史萊姆 Word Slime | 40 | Nghĩa 中文 → chọn 1/4 từ, **8 giây** | Từ vựng | 8 HP |
| 亂序石像 Order Golem | 60 | Chạm chip xếp lại câu ví dụ thật (4–10 từ) | Ngữ pháp | 12 HP |
| 沉默魔王的使徒 Boss | 300 | 3 phase (6.3) | Tổng hợp | 15 HP |

Người chơi: HP 100. Thua → về làng, hồi đầy HP, giữ XP đã nhận (không mất cấp). Game **không có hệ tiền tệ**; vật phẩm duy nhất là 提示卷.

### 6.2 Công thức (THUẦN, có test)
```
damage = min( base × combo × weakness × crit , ceil(0.30 × enemy.maxHp) )
  base     = 10 + 5 × box(của từ trong câu hỏi)        // từ đã thuộc đánh mạnh hơn nhưng ít XP; từ yếu nhiều XP (đánh đổi có chủ ý)
  combo    = [1, 1, 1.5, 2, 3][min(streak, 4)]          // streak = số câu đúng liên tiếp trước câu này
  weakness = 3 nếu loại câu == enemy.weakTo, ngược lại 1
  crit     = 2 nếu trả lời trong 40% đầu thời gian giới hạn, ngược lại 1
```
- Sai: combo về 0, nhận đòn phản của quái.
- **補血咒語**: mỗi 4 câu đúng liên tiếp → +15 HP (tối đa 100).
- **Gợi ý** (cần 提示卷): cấp 1 chữ cái đầu (×0.7 XP), cấp 2 nghĩa/từ loại (×0.4 XP, mất combo), cấp 3 sư phụ giải thích (0 XP, từ bị đánh dấu ôn).

### 6.3 Boss 3 phase
```
HP 100–60%  Phase 1 · 詞彙      câu nghĩa (8 s)
HP  60–30%  Phase 2 · 文法      xếp câu; boss lộ điểm yếu 「怕語序」 → ×3
HP  30–0%   Phase 3 · 會話      boss nói 1 câu khiêu khích (AI viết, hoặc dự phòng);
                                người chơi chọn câu đáp phù hợp nhất trong 3 (ngân hàng dialogues.js, code chấm)
```
Thêm **聽力護盾**: trước mỗi đòn mạnh của boss (mỗi 3 lượt), TTS đọc 1 từ, chọn nghĩa đúng → chặn đòn.
Hạ boss → hạng B, danh hiệu 「見習言靈師」, tặng 3 提示卷.

### 6.4 言靈技 (chiêu) — *nếu còn giờ*
Thanh 言靈 đầy sau 5 câu đúng → mở chiêu: ghép một câu từ các chip (có sẵn đáp án trong ngân hàng, code so khớp). Tên chiêu **tiếng Anh theo cấu trúc ngữ pháp + phụ đề 繁中**:
- **Past Tense Slash · 過去式斬** (hạng E): sát thương ×1.5.
- **Perfect Barrier · 完成式結界** (hạng D): chặn đòn kế tiếp.
- **Passive Mirror · 被動語態反射** (sau khi hạ boss): phản 50% đòn của địch.
Không dùng tên, câu thoại, HUD hay tạo hình của tác phẩm có thật (vd. SAO). Câu mở đầu game tự đặt: 「言靈，覺醒！」.

### 6.5 Nguồn câu hỏi trong trận
Câu nghĩa và xếp câu chỉ lấy từ `WORDS` không phải phrase; quái ở khu nào ưu tiên chủ đề khu đó (làng → 城鎮, rừng → 自然, boss → 戰鬥/魔法). Thẻ người chơi tự tạo chỉ dùng trong 魔導書 và câu nghĩa (không có câu ví dụ đã duyệt thì không dùng cho xếp câu).

### 6.6 Bản đồ mở rộng — *sau 17/12*
Cổng boss dẫn vào **語序之塔 1F**. Các tầng sau (mỗi tầng một chủ đề ngữ pháp + boss riêng) hiển thị 「建設中」 trong bản demo.

---

## 7. AI (wllama, Qwen3.5-0.8B) — 3 vai, đều có dự phòng

| Vai | Khi nào | Đầu ra AI | Code làm gì | Dự phòng không AI |
|---|---|---|---|---|
| **導師 sư phụ** | Trả lời sai, bấm 「導師的建議」 | ≤ 80 chữ 繁中 + 1 câu ví dụ | Đưa sẵn nghĩa, từ loại của đáp án đúng và đáp án đã chọn vào prompt; cache theo `mode|expected|given` (tối đa 200) | 「正確答案是 X：中文。你選的 Y 是：中文。」 |
| **公會櫃檯 lễ tân** | Mỗi ngày nhận 1 nhiệm vụ | JSON `{"title_en","desc_zh","type","count"}` | `validateQuest`: `type ∈ {defeat_slime, defeat_golem, review_weak, perfect_battle}`, `1 ≤ count ≤ 10`; sai → thử 1 lần → dự phòng | 10 nhiệm vụ viết sẵn |
| **Boss** | Mở phase 3 | 1 câu khiêu khích tiếng Anh ≤ 20 từ | Chỉ hiển thị; câu trả lời và chấm điểm lấy từ `dialogues.js` | 12 câu viết sẵn |

Prompt viết bằng 繁中, ràng buộc cứng ở **dòng cuối**, `temperature` 0.2–0.3, `maxTokens` ≤ 160, không giữ lịch sử. Nhãn cố định dưới khung AI: 「AI 回答可能有誤，請以字典為準。」
Model **chỉ tải khi người chơi bật** (Settings 「啟用 AI 導師」 hoặc lần đầu bấm 「導師的建議」); thanh tiến độ + chấm trạng thái AI trên HUD.
**Điện thoại:** nếu `navigator.deviceMemory < 4` hoặc màn hình < 768px, AI **mặc định tắt** và hiện 「此裝置建議使用基本模式」 (vẫn cho bật thủ công). Game đầy đủ chức năng nhờ câu dự phòng; nói rõ giới hạn này khi demo.

---

## 8. Thế giới 3D

- Một bản đồ: **làng 起始之村** (quảng trường, hội mạo hiểm giả, đường ra rừng, cổng boss). Dựng bằng khối hình học + `MeshToonMaterial` + viền đen (inverted hull: bản sao mesh phóng to 1.04, `side: BackSide`, màu đen).
- Nhân vật chibi: đầu cầu, thân capsule, tóc/áo theo màu hồ sơ. NPC: lễ tân, sư phụ. Quái đứng ở các điểm cố định; chạm vào → mở trận.
- **Điều khiển**: chạm/click mặt đất → nhân vật đi tới (raycaster lên mặt phẳng đất); chạm NPC/quái → đi tới rồi tương tác. Dùng được cả chuột và cảm ứng, không cần joystick.
- Camera theo sau góc 3/4; tối thiểu 30 FPS trên laptop demo khi không chạy AI.
- Khung thoại kiểu visual novel (HTML/CSS): tên NPC, chữ hiện dần, chạm để tiếp.

---

## 9. Âm thanh và tài nguyên (đã kiểm giấy phép 10/12)

| Loại | Nguồn | Giấy phép / điều kiện |
|---|---|---|
| Hiệu ứng (chém, trúng, hồi máu, lên cấp, nút) | Kenney "50 RPG Sound Effects", "Interface Sounds" | CC0 |
| Nhạc nền làng / trận / boss (3 bài) | DOVA-SYNDROME (đổi tên OpenTracks) | Cho phép dùng trong bài tập ở trường; **đọc điều khoản dùng trong game bản sửa 20/11/2026 trước khi tải**; ghi nguồn |
| Phát âm từ | `speechSynthesis` (en-US) | Có sẵn |
| (Tuỳ chọn) quái 3D | Quaternius animated monsters | CC0 — tải từ quaternius.com/itch.io, không dùng bản Sketchfab ghi CC-BY |
| (Tuỳ chọn) nhân vật anime | Tự tạo bằng VRoid Studio, nạp bằng `@pixiv/three-vrm` | Mô hình tự tạo thuộc về người tạo |

`audio.js`: 2 kênh BGM/SFX, âm lượng lưu `kr.v1.settings`; **chỉ bắt đầu phát sau thao tác đầu tiên** (nút 「開始冒險」) vì trình duyệt chặn tự phát. Mọi nguồn ghi trong `CREDITS.md` và màn 「製作名單與授權」.

---

## 10. Màn hình

```
title  → (chọn/tạo hồ sơ, nhập save) → world
world  ⇄ battle (lớp phủ)            ⇄ grimoire (魔導書)
       ⇄ status (冒險者卡)            ⇄ settings (âm lượng, AI, xuất save)
       ⇄ dialogue (lễ tân / sư phụ)   ⇄ credits
```
HUD trên world: tên + hạng + thanh XP + HP; nút 📖 魔導書, 🪪 冒險者卡, ⚙️; chấm trạng thái AI.

**魔導書 (flashcard bắt buộc):** duyệt theo chủ đề; lật thẻ (Space/chạm); mặt trước từ + IPA, mặt sau nghĩa + câu ví dụ; 🔊; lọc 全部 / 已收集 / 破損頁 (box ≤ 2) / 自創; tìm theo từ hoặc nghĩa; 「自創咒語」 thêm thẻ (word + zh bắt buộc; trùng → 「此咒語已存在」).
**冒險者卡 (lịch sử bắt buộc):** hạng, cấp, XP; 4 chỉ số dạng thanh; biểu đồ cột 7 ngày; tổng câu, độ chính xác; danh sách 破損頁 (từ sai nhiều nhất) với 🔊 và 「導師的建議」.

---

## 11. Phạm vi

| Bắt buộc 17/12 | Nếu còn giờ | Không làm |
|---|---|---|
| Hồ sơ + xuất/nhập · cảnh mở đầu 「言靈，覺醒！」 · làng 3D chạm-để-đi · 2 loại quái + boss 3 phase · XP Leitner, cấp, hạng F→B · 魔導書 · 冒險者卡 · AI sư phụ + dự phòng · hiệu ứng âm thanh · CREDITS | Nhiệm vụ AI hằng ngày · 言靈技 · nhạc nền · 聽力護盾 · quái Quaternius · Kokoro TTS · nhân vật VRoid · tầng 2+ của 語序之塔 | Đăng nhập thật, nhiều người chơi, trang bị, nhiều bản đồ, 單字拉霸 |

---

## 12. Tiêu chí hoàn thành chung (mỗi tính năng)
- `npm test` PASS; console 0 lỗi đỏ; không cuộn ngang ở 375px; nút ≥ 44px.
- Kiểm playwright 375×812 và 1280×800 (ảnh chụp lưu `docs/screens/`).
- Chuỗi ngoài hiển thị nguyên văn (thử `<img src=x onerror=alert(1)>`).

---

## 13. Nộp bài: link web (chính) + USB (dự phòng)

Thầy xác nhận 10/12: chỉ chấm demo web; nộp bằng link web hoặc USB đều được; không cần PDF, slide, AI-LOG.

- **Nộp chính = link GitHub Pages (https).** Thầy mở là chạy; model tải từ Hugging Face rồi được trình duyệt cache. Repo phải public, hoặc private + GitHub Pro (gói GitHub Student Developer Pack). Không đưa model vào repo (GitHub chặn file > 100 MB).
- **USB = dự phòng** khi máy/phòng không có mạng. USB 1 GB là đủ (code + thư viện vài MB, model ~508 MB). Không chép model thì vẫn chơi được, chỉ thiếu AI.

Máy của thầy có thể **không có mạng** và thầy có thể **bấm đúp `index.html`** trên USB. Bản USB phải chạy được trong cả hai tình huống:

1. **Không phụ thuộc CDN:** chép thư viện vào `vendor/` và importmap trỏ tới đường dẫn tương đối:
   - `vendor/three/three.module.js` (three@0.160.0) và chỉ những file addons thật sự dùng.
   - `vendor/wllama/` = gói `@wllama/wllama@3.13.0` (lấy bằng `npm pack @wllama/wllama@3.13.0`, giải nén): file `esm/*` + các file `.wasm`. **Cấu hình đường dẫn WASM cục bộ** theo README của wllama 3.x (không dùng `wasm-from-cdn.js` trong bản USB).
   - Bản web và bản USB **dùng chung** `vendor/` (GitHub Pages cũng phục vụ được), nên không cần hai chế độ CDN/cục bộ.
2. **Model trong USB:** `models/Qwen3.5-0.8B-Q4_K_M.gguf` (~508 MB, **không commit git**). `config.js` thử URL cục bộ trước, không có thì mới tải từ Hugging Face.
3. **Chống `file://`:** đầu `index.html` có một `<script>` thường (không phải module) kiểm `location.protocol === 'file:'` → hiện màn hướng dẫn 繁中: 「請雙擊 啟動遊戲.bat（Windows）或 start.command（macOS）開啟遊戲」, và ẩn phần còn lại.
4. **Trình khởi động không cần cài gì:**
   - `啟動遊戲.bat` → gọi `server.ps1`: PowerShell `HttpListener` phục vụ thư mục hiện tại ở `http://localhost:8765/`, rồi tự mở trình duyệt. **Phải trả đúng MIME:** `.js`/`.mjs` → `text/javascript`, `.wasm` → `application/wasm`, `.json` → `application/json`, `.gguf` → `application/octet-stream`, `.html`, `.css`, `.png`, `.ogg`/`.mp3`.
   - `start.command` (macOS) → `python3 -m http.server 8765` + mở trình duyệt.
5. **Không có model vẫn chơi được:** mọi vai AI có câu dự phòng (mục 7).
6. **Cấu trúc USB:**
```
USB/
├── 言靈之境/              # toàn bộ mã nguồn + vendor/ + models/ + assets/
├── 啟動遊戲.bat           # (chép từ 言靈之境/, trỏ vào thư mục con)
├── start.command
└── 說明.txt               # 繁中: cách mở, trình duyệt đề nghị (Chrome/Edge), link GitHub Pages dự phòng
```
