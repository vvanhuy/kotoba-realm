# UPGRADE-RUN — Nhật ký nâng cấp vòng lặp chơi + song ngữ (zh-TW / vi)

- **Branch**: `wip/upgrade`
- **Base commit**: `316c1bc` (Spec commit: `d01d510`)
- **Baseline tests**: 105 / 105 PASS
- **Quy tắc tuân thủ**: Không hỏi lại; chọn phương án an toàn nhất và ghi rõ lý do; TDD cho logic thuần; mỗi task 1 commit riêng; không push/merge, không `npm install`/`npx`, không chạy python server, không xoá file, không tải asset/thư viện ngoài.

---

## Nhật ký theo Task

### TASK 0 — Đa ngôn ngữ `zh-TW` / `vi`
- **Kế hoạch**:
  1. Viết TDD test trước: `tests/i18n.test.js` (kiểm `t()`, fallback `zh-TW`, `?debug=1` warn, `detectBrowserLang`, `setLang`/`getLang`, đầy đủ key đối xứng giữa `zh-TW` và `vi`, câu hỏi tiếng Việt) + test `data/words.js` đủ `zh`/`vi`/`exampleVi` + test `migrateProfile` giữ nguyên XP/từ đã học của hồ sơ cũ (`dsad`/`sád`/`Huy`).
  2. Tạo `js/i18n/zh-TW.js`, `js/i18n/vi.js`, `js/core/i18n.js`; bổ sung `vi` & `exampleVi` cho đủ 120 từ trong `data/words.js` và `tauntVi` cho 12 câu trong `data/dialogues.js`.
  3. Thêm `migrateProfile(profile)` có `schemaVersion` vào `js/core/profile.js`; giữ `SAVE_VERSION = 1` ở vỏ export JSON để tương thích 100% file save cũ.
  4. Chuyển toàn bộ chữ giao diện sang `t()` (title, HUD/làng, hội thoại NPC, battle UI, grimoire, status, settings, world nameplates) + nút đổi ngôn ngữ ở màn tiêu đề và Cài đặt + font hệ thống hỗ trợ đầy đủ dấu tiếng Việt.
  5. Cập nhật `arena-check.html` & `js/tools/arena-check.js` hỗ trợ `?lang=vi` / `?lang=zh-TW`, tinh chỉnh CSS chống tràn/che chữ tiếng Việt ở 1280×800 và 375×812.
- **Lựa chọn an toàn**:
  - Giữ vỏ JSON `version: 1` của `exportSave`/`importSave` và đánh version bên trong `profile.schemaVersion = 2` để không phá test/file save cũ.
  - Hàm tạo câu hỏi (`makeMeaningQuestion`, `makeSpellQuestion`, `makeListenQuestion`, `pickDodgeQuestion`, `pickDistractors`) mặc định `lang = 'zh-TW'` khi không truyền để 100% tương thích code/test cũ.
  - Danh sách bản dịch tiếng Việt cần người Việt rà lại sẽ được tổng hợp ở cuối báo cáo.
- **Kết quả**: 111 / 111 PASS (+6 test mới ở `tests/i18n.test.js`), 45 / 45 file `.js` qua `node --check`.


### TASK 1 — Rune + điểm yếu chủ đề (`weakTopic`) + cân bằng độ dài trận
- **Kế hoạch**:
  1. Viết TDD test trước trong `tests/runes.test.js`: mở khoá rune theo `seen > 0`, cấp rune = hộp Leitner 1–5, giới hạn tối đa 4 rune trang bị, cộng sát thương `+5%/cấp`, điểm yếu `weakTopic` ×1.5 cho `slime`/`golem`/`boss1` khác nhau, `computeMonsterMaxHp` + kiểm định Slime cần đúng 5–6 câu trả lời đúng thường (暴擊 vẫn vượt trội rõ rệt).
  2. Tạo module thuần `js/battle/runes.js` (không import DOM/Three.js).
  3. Cập nhật `js/battle/engine.js` (`computeMonsterMaxHp`, `runeMult`, `cardTopic` → `weakTopic` ×1.5) và `data/monsters.js` (`weakTopic` khác nhau + HP tính qua `computeMonsterMaxHp`).
  4. Nối hiển thị badge `weakTopic` và tag sát thương `topicWeak` / `rune` trong `js/battle/battle-ui.js`.
- **Lựa chọn an toàn**:
  - Giữ 6 chủ đề có sẵn trong `data/words.js` (`battle`, `town`, `magic`, `adventure`, `nature`, `feelings`) để không phá vỡ 120 từ + `tests/words.test.js`.
  - Khi trùng cả `weakTo` (×3 Boss P2) lẫn `weakTopic` (×1.5), lấy `Math.max` để không làm nổ số liệu sát thương.
  - Trong `tests/engine.test.js`, giữ nguyên test cap 30% trên slime giả lập `maxHp: 40` để bảo toàn kiểm định biên cũ, đồng thời thêm test độ dài 5–6 lượt trên `MONSTERS.slime` mới (`130 HP`).
- **Kết quả**: 114 / 114 PASS (+3 test mới ở `tests/runes.test.js`), 47 / 47 file `.js` qua `node --check`.


### TASK 2 — Ngân hàng câu hỏi theo SRS + độ khó thích ứng (~85%)
- **Kế hoạch**:
  1. Viết TDD test trước trong `tests/srs.test.js`: kiểm chu kỳ đến hạn SRS (box 1..5), cửa sổ 20 câu gần nhất (`>90%` → hard/tăng từ mới + nhiễu khó; `<75%` → easy/giảm từ mới + nhiễu dễ; 75–90% → normal), phân phối ưu tiên `due → equippedRunes → fresh`, không lặp từ 2 câu liền (`lastCardId`), và nhiễu khó/dễ của `pickDistractors`.
  2. Tạo module thuần `js/battle/srs.js` (không DOM/Three.js, nhận `rng` & `nowMs`).
  3. Mở rộng `pickDistractors` (`js/core/data.js`) và `makeMeaningQuestion`/`makeListenQuestion` (`js/battle/questions.js`) nhận `distractorMode = 'normal' | 'hard' | 'easy'` (mặc định `'normal'` để không đổi hành vi cũ).
  4. Nối `pickAdaptiveCard` vào `buildNextQuestion()` của `js/battle/battle-ui.js`.
- **Lựa chọn an toàn**:
  - Giữ nguyên `getCardStat()` 4 trường `{ box, seen, correct, wrong }`; tính thời điểm ôn gần nhất từ `attempts` hiện có nên save cũ hoạt động ngay mà không cần trường mới trong `cardStats`.
  - Luôn gộp rune đang trang bị vào tập ứng viên để người chơi thấy hiệu ứng rune trong trận ngay cả khi rune khác chủ đề quái.
- **Kết quả**: 118 / 118 PASS (+4 test mới ở `tests/srs.test.js`), 49 / 49 file `.js` qua `node --check`.


### TASK 3 — Trang Rune + Sổ tay quái (`魔物圖鑑`)
- **Kế hoạch**:
  1. Viết TDD test trước trong `tests/bestiary.test.js`: ghi nhận gặp quái (`recordMonsterSeen`) và thắng quái (`recordMonsterWin`) bất biến trên `profile.bestiary`, tổng hợp danh sách sổ tay (đã gặp hiện tên/điểm yếu/số lần thắng; chưa gặp `discovered: false` → `???`).
  2. Tạo module thuần `js/core/bestiary.js` và nối ghi nhận gặp/thắng quái vào `js/battle/battle-ui.js`.
  3. Tạo màn hình `js/screens/runes.js` (lưới rune màu viền cấp 1–5, lọc topic, bấm hoặc kéo-thả vào 4 ô trang bị, nút phát âm TTS, chuẩn `.kr-dq-panel` từ `css/ui-tokens.css`, hỗ trợ cả `zh-TW` & `vi`) và `js/screens/bestiary.js` (thẻ quái đã gặp + bóng đen `???` chưa gặp).
  4. Thêm nút mở Trang Rune (`🔮`) và Sổ tay quái (`📘`) trên HUD làng (`js/main.js`) + CSS responsive 375px không cuộn ngang (`css/screens.css`) + debug hook `window.__kr.openRunes()` & `window.__kr.openBestiary()`.
- **Lựa chọn an toàn**:
  - Hỗ trợ cả bấm (click/tap) lẫn kéo-thả (HTML5 drag & drop) trên desktop để di động 375px vẫn thao tác 1 chạm dễ dàng.
  - Mọi chuỗi mới đều đi qua `t()` và có đủ cả `zh-TW` và `vi`.
- **Kết quả**: 120 / 120 PASS (+2 test mới ở `tests/bestiary.test.js`), 53 / 53 file `.js` qua `node --check`.


### TASK 4 — Hướng dẫn người mới ~60 giây trong trận
- **Kế hoạch**:
  1. Viết TDD test trước trong `tests/tutorial.test.js`: kiểm `resolveTutorialMode` (người mới `xp === 0, !tutorialSeen` → `'auto'`; người chơi cũ `xp > 0, !tutorialSeen` → `'prompt'`; đã xem `tutorialSeen === true` → `'none'`; `skipTutorial: true` → `'none'`), chuyển 4 bước (`skill → answer → dodge → rune`), bỏ qua bất kỳ lúc nào, và `markTutorialSeen` bất biến.
  2. Tạo module thuần `js/battle/tutorial.js`.
  3. Thêm đầy đủ key song ngữ `zh-TW` / `vi` cho 4 bước hướng dẫn và hộp thoại hỏi người chơi cũ.
  4. Tích hợp overlay hướng dẫn vào `js/battle/battle-ui.js` (dùng `.kr-dq-panel`, lưu `tutorialSeen: true` vào profile), đặt `tutorialSeen: true` cho `DEMO_PROFILE` ở `js/tools/arena-check.js` để không che ảnh kiểm bố cục, và thêm lệnh `window.__kr.resetTutorial()`.
- **Lựa chọn an toàn**:
  - Đặt `tutorialSeen: true` + `skipTutorial: true` trong `arena-check.js` để đảm bảo `arena-check.html` luôn đo bố cục trận sạch sẽ ở cả `zh-TW` và `vi`.
- **Kết quả**: 122 / 122 PASS (+2 test mới ở `tests/tutorial.test.js`), 55 / 55 file `.js` qua `node --check`.


### TASK 5 — Vùng đất theo chủ đề (`新手村 / 市集 / 圖書館`) + Bản đồ 2D
- **Kế hoạch**:
  1. Viết TDD test trước trong `tests/zones.test.js`: kiểm 3 vùng data-driven (`village`, `market`, `library`), mỗi vùng đủ topic/quái/boss/arenaTheme riêng; kiểm logic mở khoá tuần tự (`village` mở sẵn, `market` mở khi thắng `boss1`, `library` mở khi thắng `boss_market`, không thể nhảy cóc).
  2. Tạo `data/zones.js` + module thuần `js/core/zones.js`; bổ sung quái & boss vùng `market` và `library` vào `data/monsters.js` (dùng lại rig 3D + `tintColor`, 0 asset ngoài).
  3. Cập nhật `js/three-d/arena.js` & `js/world/scene.js` nhận `zoneTheme` để đổi màu bầu trời, sương mù, mặt đất và props trang trí theo vùng bằng code.
  4. Tạo màn bản đồ 2D `js/screens/map.js` (chuẩn `.kr-dq-panel`, 375px không cuộn ngang, song ngữ `zh-TW`/`vi`), thêm nút `🗺️` trên HUD làng và lệnh `window.__kr.openMap()` / `window.__kr.unlockAllZones()`.
- **Lựa chọn an toàn**:
  - Giữ nguyên 3 quái gốc (`slime`, `golem`, `boss1`) và cấu hình vùng `village` mặc định để mọi bài kiểm `arena-check.html` và save cũ không thay đổi hành vi.
- **Kết quả**: 124 / 124 PASS (+2 test mới ở `tests/zones.test.js`), 59 / 59 file `.js` qua `node --check`.


### TASK 6 — Hầm ngục mỗi ngày (~5 phút) + Bụi Rune
- **Kế hoạch**:
  1. Viết TDD test trước trong `tests/daily-dungeon.test.js`: kiểm 3 trận liên tiếp, lọc từ ĐẾN HẠN ôn và tự bù từ yếu nhất khi thiếu, thưởng +1 bụi rune đúng 1 lần/ngày (giờ Đài Bắc), bỏ nhiều ngày hoàn toàn KHÔNG phạt gì, và `spendRuneDustVisualUpgrade` chỉ tăng `runeVisualBoosts` (không sửa hộp Leitner thật `cardStats[id].box`).
  2. Tạo module thuần `js/battle/daily-dungeon.js`.
  3. Thêm cổng Hầm Ngục Mỗi Ngày 3D (`createDailyGate`) vào `js/world/actors.js` & `js/world/scene.js` (phía tây quảng trường làng, cổng phát sáng màu teal).
  4. Nối chuỗi 3 trận liên tiếp (`startDailyDungeonFlow`) vào `js/main.js`, cập nhật `js/screens/runes.js` dùng `spendRuneDustVisualUpgrade`, bổ sung key `zh-TW`/`vi` và lệnh debug `window.__kr.startDailyDungeon()` / `window.__kr.grantRuneDust()`.
- **Lựa chọn an toàn**:
  - Người chơi đã hoàn thành hôm nay vẫn có thể vào luyện tập lại nếu muốn nhưng không nhận trùng thưởng; bỏ qua nhiều ngày không hề mất điểm hay chuỗi.
- **Kết quả**: 127 / 127 PASS (+3 test mới ở `tests/daily-dungeon.test.js`), 61 / 61 file `.js` qua `node --check`.


### TASK 7 — Tiếng Anh trong thế giới (Biển hiệu Canvas + Hội thoại Công Hội)
- **Kế hoạch**:
  1. Viết TDD test trước trong `tests/world-english.test.js`: kiểm dữ liệu biển hiệu tiếng Anh (`WORLD_SIGNS`) đủ cả `en`/`zh`/`vi`, dịch theo ngôn ngữ `getSignTranslation`, và kiểm đánh giá câu chọn tiếng Anh tại Công Hội (`evaluateGuildChoice` — đúng mở nhiệm vụ, sai trả gợi ý nhẹ và 0 phạt).
  2. Tạo module thuần `js/world/world-english.js`.
  3. Vẽ biển hiệu gỗ tiếng Anh bằng Canvas 2D texture (`createEnglishSignposts`) trong `js/world/actors.js`, thêm raycast hover chuột (`pointermove`) trong `js/world/input.js` + `js/world/scene.js`.
  4. Hiện tooltip dịch nghĩa khi rê chuột/chạm biển hiệu (kèm nút/tự phát âm TTS khi chạm) và thêm lựa chọn câu tiếng Anh đúng ngữ cảnh ở hội thoại NPC 公會櫃檯 (`js/main.js`, `css/hud.css`), thêm key `zh-TW`/`vi` và lệnh `window.__kr.openGuildDialogue()`.
- **Lựa chọn an toàn**:
  - Rê chuột trên desktop (`pointermove` chỉ raycast 4 biển hiệu nhẹ với throttle ~60ms) không ảnh hưởng FPS làng; trên di động chạm vào biển hiệu sẽ hiện thẻ dịch + tự ẩn sau vài giây hoặc khi đóng.
- **Kết quả**: 129 / 129 PASS (+2 test mới ở `tests/world-english.test.js`), 63 / 63 file `.js` qua `node --check`.


### TASK 8 — Chuẩn dự án thực tế (Thống kê cục bộ, `docs/DEPLOY.md`, `README.md` song ngữ)
- **Kế hoạch**:
  1. Viết TDD test trước trong `tests/analytics.test.js`: kiểm ghi nhận ngày quay lại không trùng (`visitDays`), tính độ dài phiên trung bình/tổng, giới hạn phiên treo tab, tính tỉ lệ đúng tổng & 20 câu gần nhất từ `attempts`, lưu cục bộ `kr.v1.analytics` (không gửi đi đâu).
  2. Tạo `js/core/analytics.js` và nối ghi nhận phiên + nút xem bảng thống kê (chỉ hiện khi `?debug=1` trong Cài đặt nhanh + `window.__kr.openAnalytics()` / `window.__kr.getAnalytics()`) vào `js/main.js`.
  3. Soạn `docs/DEPLOY.md` (hướng dẫn đưa lên GitHub Pages, kiểm tra 100% đường dẫn tương đối `./`, xác nhận game chạy bình thường không cần `.gguf`).
  4. Cập nhật `README.md` bản song ngữ đầy đủ **Tiếng Việt + 繁體中文** (giới thiệu, cách chơi, song ngữ, cấu trúc, lệnh test, deploy, credits).
- **Lựa chọn an toàn**:
  - Đã rà soát toàn bộ codebase (`index.html`, `arena-check.html`, `js/`, `css/`): 0 đường dẫn tuyệt đối `/assets/...`, mọi đường dẫn đều tương đối `./`, và game khởi động mặc định ở chế độ cơ bản (không đòi hỏi `.gguf`).
- **Kết quả**: 130 / 130 PASS (+1 test mới ở `tests/analytics.test.js`), 65 / 65 file `.js` qua `node --check`.

---

## Bảng tổng kết Commit (`wip/upgrade`)

Base commit: `316c1bc` (105 / 105 PASS). Tổng cộng **10 commit tính năng/đặc tả** (chưa tính commit báo cáo cuối), không có lần rollback nào (0 lần fail test liên tiếp).

| Hạng mục | Commit | Mô tả ngắn | Test tích luỹ | `node --check` |
|---|---|---|---|---|
| **SPEC** | `d01d510` | `docs(spec): add SPEC-UPGRADE for gameplay loop and zh-TW/vi i18n` | 105 / 105 | — |
| **TASK 0** | `e92f5f2` | `feat(i18n): add zh-TW/vi bilingual system, profile migration, and Vietnamese vocabulary` | 111 / 111 | 45 / 45 OK |
| **TASK 1** | `ecc59ad` | `feat(battle): add rune loadout bonus, monster weakTopic x1.5, and balanced battle HP` | 114 / 114 | 47 / 47 OK |
| **TASK 2** | `0ea222e` | `feat(srs): add SRS due prioritization and 20-turn adaptive difficulty targeting ~85%` | 118 / 118 | 49 / 49 OK |
| **TASK 3** | `8124c74` | `feat(screens): add DQ-styled Runes loadout screen and Bestiary screen` | 120 / 120 | 53 / 53 OK |
| **TASK 4** | `72713ec` | `feat(tutorial): add 60-second 4-step battle onboarding with returning-player prompt` | 122 / 122 | 55 / 55 OK |
| **TASK 5** | `4cd43e5` | `feat(zones): add themed zones (village/market/library), tinted arenas, and 2D world map` | 124 / 124 | 59 / 59 OK |
| **TASK 6** | `a4278f3` | `feat(daily): add 3-battle daily review dungeon gate and cosmetic rune dust reward` | 127 / 127 | 61 / 61 OK |
| **TASK 7** | `bef08aa` | `feat(world): add canvas-textured English signposts and Guild NPC contextual choice` | 129 / 129 | 63 / 63 OK |
| **TASK 8** | `7dd2a20` | `feat(analytics): add local debug analytics, GitHub Pages deploy guide, and bilingual README` | **130 / 130** | **65 / 65 OK** |

- **Tổng kết test cuối cùng**: **130 / 130 PASS** (`npm.cmd test`, 0 fail, 0 skipped), **65 / 65** file `.js` ngoài `vendor/` qua `node --check`.

---

## Danh sách cần kiểm bằng mắt khi mở trình duyệt

Khởi động server tĩnh cục bộ (khi Huy quay lại): `python -m http.server 8765`, sau đó kiểm theo checklist bên dưới.

### 1. Kiểm tra `arena-check.html` (bố cục 3D + chữ không tràn/che)
Kiểm ở **2 khổ màn hình** (`1280×800` và `375×812`), đảm bảo `document.documentElement.scrollWidth <= innerWidth` và Console 0 lỗi đỏ:
- `http://localhost:8765/arena-check.html?monster=slime&mode=menu&lang=zh-TW`
- `http://localhost:8765/arena-check.html?monster=slime&mode=menu&lang=vi`
- `http://localhost:8765/arena-check.html?monster=golem&mode=question&lang=vi`
- `http://localhost:8765/arena-check.html?monster=boss1&mode=reorder&lang=vi`
- `http://localhost:8765/arena-check.html?monster=boss1&mode=menu&lang=zh-TW`

### 2. Kiểm tra tương thích Save cũ & Song ngữ
- Mở `http://localhost:8765/?debug=1`:
  - **Profile cũ (`dsad`, `sád`, `Huy`)**: chọn đăng nhập profile đã có sẵn trong `localStorage` → kiểm XP, Hạng, từ đã học (Ma Đạo Thư / Rune) vẫn còn nguyên, không bị reset, không lỗi console.
  - **Đổi ngôn ngữ tại màn hình Tiêu đề** (`繁體中文` ↔ `Tiếng Việt`): kiểm dấu tiếng Việt hiển thị đẹp, không rơi font lạ, nút bấm không bị cắt chữ ở `375×812`.
  - **Đổi ngôn ngữ trong Cài đặt (`⚙️`)** khi đang ở làng: kiểm HUD, tên biển nổi 3D (NPC/quái/cổng), và thông báo toast đổi ngôn ngữ ngay lập tức.

### 3. Lệnh `window.__kr` để nhảy nhanh tới từng tính năng (`http://localhost:8765/?debug=1`)
Mở DevTools Console sau khi đã vào làng với 1 profile test (ví dụ `Huy` hoặc tạo mới `TestVN`):

| Tính năng cần kiểm | Lệnh Console (`window.__kr`) | Điểm cần kiểm bằng mắt |
|---|---|---|
| **Task 0 — Chuyển sang Tiếng Việt** | `window.__kr.setLang('vi')` | HUD, tên skill (`Cầu Lửa / Chém Chính Tả / Lắng Nghe / Sắp Xếp Câu`), nhãn 3D đổi ngay sang tiếng Việt, không tràn lề 375px. |
| **Task 1 — Rune & Điểm yếu chủ đề** | `window.__kr.unlockSampleRunes(); window.__kr.openRunes()` rồi trang bị 4 rune → `window.__kr.openBattle('slime')` | Badge điểm yếu `weakTopic` hiển thị dưới thanh HP quái; Slime (130 HP) mất ~5–6 đòn thường; đòn đúng chủ đề yếu hiện tag `×1.5` & đòn có rune hiện cộng `%`. |
| **Task 2 — SRS + Thích ứng ~85%** | Trong trận, trả lời liên tiếp 6–8 câu đúng rồi kiểm tra không có từ nào lặp 2 câu liền | Câu hỏi ưu tiên từ đến hạn / rune đang trang bị; trả lời đúng nhiều đáp án nhiễu gần nghĩa/cùng topic hơn. |
| **Task 3 — Trang Rune & Sổ tay quái** | `window.__kr.unlockSampleRunes(); window.__kr.openRunes()` và `window.__kr.openBestiary()` | Viền màu 5 cấp rune (box 1–5), kéo-thả & chạm đều trang bị được vào 4 ô, nút 🔊 đọc tiếng Anh; Sổ tay hiện quái đã gặp & bóng đen `"???"` cho quái chưa gặp; `375px` không cuộn ngang. |
| **Task 4 — Hướng dẫn 60 giây** | `window.__kr.resetTutorial(); window.__kr.openBattle('slime')` | Với profile mới (`xp === 0`): tự bật 4 bước (`skill → answer → dodge → rune`). Với profile cũ (`xp > 0`): hiện hộp thoại hỏi có muốn xem không. Nút "Bỏ qua" hoạt động ngay. |
| **Task 5 — Vùng đất & Bản đồ 2D** | `window.__kr.openMap()` (kiểm vùng 2 & 3 đang khoá) → `window.__kr.unlockAllZones(); window.__kr.openMap()` | Chọn `黃昏市集 / Chợ Phiên Hoàng Hôn` và `星夜圖書館 / Thư Viện Đêm Sao` → kiểm nền trời, sương mù, props làng & sân đấu đổi màu theo vùng; thử đấu `boss_market` / `boss_library`. |
| **Task 6 — Hầm ngục mỗi ngày & Bụi Rune** | `window.__kr.startDailyDungeon()` và `window.__kr.grantRuneDust(2); window.__kr.openRunes()` | Kiểm cổng phát sáng màu teal phía tây làng; hoàn thành 3 trận nhận `+1 Bụi Rune`; vào Trang Rune bấm nâng cấp hiển thị (hộp Leitner thật không đổi). |
| **Task 7 — Biển hiệu tiếng Anh & Công Hội** | Rê chuột/chạm 4 biển gỗ quanh quảng trường (`Guild Hall`, `Daily Dungeon`, `Slime Meadow`, `Boss Gate`) & chạy `window.__kr.openGuildDialogue()` | Biển hiệu canvas sắc nét, rê chuột/chạm hiện thẻ dịch theo `zh-TW`/`vi` + phát âm; Công Hội cho chọn 3 câu tiếng Anh, chọn sai hiện gợi ý nhẹ không phạt, chọn `"I'd like to register for a quest."` mở nhiệm vụ + tặng 1 cuộn gợi ý. |
| **Task 8 — Thống kê cục bộ (Debug)** | `window.__kr.openAnalytics()` (hoặc mở `⚙️` khi có `?debug=1` → bấm `📊`) | Hiển thị Số ngày quay lại, Số phiên, Thời lượng trung bình, Tỉ lệ đúng tổng & 20 câu gần nhất; xác nhận tab Network không gửi request nào ra ngoài. |

---

## Danh sách bản dịch tiếng Việt cần người Việt rà lại

Tất cả bản dịch dưới đây được tự động hóa/soạn kỹ để đảm bảo tự nhiên, đúng ngữ cảnh RPG học tiếng Anh, nhưng **cần Huy (người Việt) rà lại** về sắc thái và độ dài nút bấm:

1. **Thuật ngữ giao diện & RPG chính (`js/i18n/vi.js`)**:
   - Tên game & chức danh: `Vùng Đất Ngôn Linh` (`言靈之境`), `Ngôn Linh Sư` (`言靈師`), `Ma Đạo Thư` (`魔導書`), `Thẻ Nhà Thám Hiểm` (`冒險者卡`).
   - Kỹ năng chiến đấu (đúng theo yêu cầu): `Cầu Lửa` (`火球`), `Chém Chính Tả` (`拼字斬`), `Lắng Nghe` (`聆聽`), `Sắp Xếp Câu` (`重組`).
   - Quái vật & Boss:
     - `Slime Từ Vựng` (`單字史萊姆`), `Tượng Đá Hỗn Loạn` (`錯亂石魔`), `Sứ Đồ Câm Lặng` (`沉默使徒`)
     - `Yêu Tinh Đạo Chích` (`市集哥布林`), `Lồng Đèn Ma Ảnh` (`市集幻燈靈`), `Thương Nhân Ảo Ảnh` (`幻影商王`)
     - `Ma Trôi Trang Sách` (`書頁幽魂`), `Hộ Vệ Cổ Ngữ` (`古籍守衛`), `Quản Thủ Thư Viện Câm Lặng` (`沉默大館長`)
   - Vùng đất & tính năng mới: `Làng Tân Thủ` (`新手村`), `Chợ Phiên Hoàng Hôn` (`黃昏市集`), `Thư Viện Đêm Sao` (`星夜圖書館`), `Hầm Ngục Mỗi Ngày` (`每日複習地城`), `Bụi Rune` (`符文塵`), `Trang rách` (`殘頁` — có thể đổi sang `Mảnh trang` nếu muốn mềm hơn).
   - Các câu hướng dẫn 4 bước (`tutorial.step.*.body`) và hội thoại Công Hội (`guild.*`) — rà lại văn phong xưng hô (`bạn` / `nhà thám hiểm`).

2. **Từ vựng 120 từ & câu ví dụ (`data/words.js`, trường `vi` và `exampleVi`)**:
   - Toàn bộ `w001`–`w120` đã có đủ `vi` và `exampleVi` (đã qua kiểm định tự động ở `tests/i18n.test.js`).
   - Các từ có nhiều sắc thái cần rà ưu tiên:
     - `w019 ambush` (`phục kích`), `w020 rally` (`tập hợp lại`)
     - `w046 rune` (`cổ ngữ (rune)`), `w055 enchant` (`yểm phép`), `w056 conjure` (`triệu hồi`)
     - `w067 dungeon` (`hầm ngục`), `w075 expedition` (`cuộc thám hiểm`)
     - `w098 lush` (`sum suê`), `w117 anxious` (`bồn chồn`)

3. **Lời khiêu khích quái vật (`data/dialogues.js`, trường `tauntVi`)**:
   - 12 câu `tauntVi` dự phòng khi AI tắt/không có `.gguf` — rà độ hài hước và độ ngắn gọn trên khung thoại chiến đấu.

---

## Quyết định thiết kế đã chọn & lý do

1. **Giữ vỏ file save `version: 1` + đánh `schemaVersion: 2` bên trong `profile`**:
   - *Lý do*: `tests/profile.test.js` và các file JSON đã xuất của người dùng cũ mong đợi `SAVE_VERSION === 1`. Đặt `schemaVersion: 2` bên trong đối tượng profile và tự động điền giá trị mặc định qua `migrateProfile()` giúp 100% save cũ (`dsad`/`sád`/`Huy`) mở bình thường mà không mất XP hay lịch sử học.
2. **Giữ nguyên 6 chủ đề (`battle`, `town`, `magic`, `adventure`, `nature`, `feelings`) cho 120 từ**:
   - *Lý do*: `data/words.js` đã chia đều 20 từ/chủ đề và có sẵn kiểm định trong `tests/words.test.js`. Ánh xạ 6 chủ đề này sang nhãn song ngữ + biểu tượng + màu sắc trong `TOPIC_META` an toàn hơn việc chia lại toàn bộ phân loại.
3. **Cân bằng HP quái bằng hàm thuần `computeMonsterMaxHp`**:
   - *Lý do*: Slime = `130 HP` (5–6 đòn đúng thường ở box 1–2; bạo kích ×2 vẫn mạnh gấp đôi rõ rệt), Golem = `160 HP`, Boss = `300 HP` (~10 lượt và giữ nguyên mốc chuyển pha 60%/30%). Khi trùng cả điểm yếu chiêu (`weakTo ×3`) và điểm yếu chủ đề (`weakTopic ×1.5`), lấy `Math.max` để không làm gãy độ dài trận Boss.
4. **Tính hạn ôn SRS từ `attempts` hiện có thay vì sửa cấu trúc `cardStats`**:
   - *Lý do*: `tests/storage.test.js` kiểm khớp chính xác 4 khóa `{ box, seen, correct, wrong }` của `getCardStat()`. Lấy mốc thời gian từ `attempts` giữ tương thích tuyệt đối với dữ liệu cũ và vẫn tính chính xác chu kỳ Leitner.
5. **Bụi Rune chỉ nâng cấp hiển thị (`runeVisualBoosts`), KHÔNG sửa hộp Leitner thật**:
   - *Lý do*: Tránh làm sai lệch lịch ôn SRS khoa học của người học; người chơi vẫn có động lực quay lại mỗi ngày (~5 phút) để làm đẹp/tăng sao hiển thị cho rune yêu thích mà hoàn toàn không bị phạt nếu nghỉ nhiều ngày.
6. **Tắt hướng dẫn tân thủ trong `arena-check.js` (`skipTutorial: true`)**:
   - *Lý do*: Giữ công cụ kiểm bố cục `arena-check.html` luôn đo chính xác màn trận đấu mà không bị hộp thoại hướng dẫn che khuất.
7. **Đường dẫn tương đối `./` & chạy hoàn toàn không cần `.gguf`**:
   - *Lý do*: Đảm bảo đẩy thẳng lên GitHub Pages (`https://<user>.github.io/<repo>/`) chạy mượt ngay ở Chế độ Cơ bản (câu thoại/giải thích dự phòng viết sẵn song ngữ), không lỗi 404 khi thiếu file mô hình 500MB.

---

## Rủi ro & điểm cần lưu ý

1. **Chưa chạy kiểm định trình duyệt thật (Playwright / headless Chrome) trong phiên tự động này**:
   - Theo luật của phiên chạy (không chạy python server, không `npm install`/`npx`), toàn bộ logic thuần, cú pháp 65 file JS, tính đối xứng khoá i18n, và tương thích save cũ đã được kiểm 100% bằng `node --test` (130/130 PASS) và `node --check`.
   - Tuy nhiên, **cần kiểm bằng mắt trên trình duyệt thật** (đặc biệt ở khổ `375×812` với `lang=vi`) vì chữ tiếng Việt thường dài hơn chữ Hán phồn thể ~30–50% — có thể cần tinh chỉnh nhỏ `font-size` hoặc rút gọn 1–2 nhãn nút HUD nếu thấy xuống dòng quá chặt.
2. **Độ tương phản màu sắc 3D ở 2 vùng mới (`market`, `library`)**:
   - Màu bầu trời, sương mù và `tintColor` của quái mới (`market_goblin`, `market_lantern`, `boss_market`, `lib_wisp`, `lib_sentinel`, `boss_library`) dùng ánh sáng/vật liệu tái sử dụng từ rig có sẵn; cần ngắm trực tiếp để đảm bảo quái nổi bật rõ trên nền tối của `Thư Viện Đêm Sao`.
3. **Vị trí & cỡ chữ của 4 biển hiệu gỗ tiếng Anh và Cổng Hầm Ngục Mỗi Ngày**:
   - Đã đặt lệch khỏi khu vực spawn nhân vật và không chồng lên NPC/quái hiện có, nhưng nên dạo quanh quảng trường ở cả góc nhìn desktop và mobile để xác nhận dễ chạm/rê chuột và dễ đọc chữ trên canvas texture.
4. **Dịch thuật tiếng Việt**:
   - Một số câu ví dụ hoặc lời thoại RPG có thể mang sắc thái "dịch sát" — cần Huy duyệt lại theo danh sách ở mục trên trước khi gộp về `main`.

---

## Sửa sau test 3 (10 lỗi phát hiện khi kiểm bằng mắt)

- **Tổng kết test**: **137 / 137 PASS** (`npm.cmd test`, tăng +7 test thuần TDD từ 130 → 137, 0 fail, 0 rollback).
- **Kiểm cú pháp toàn bộ**: **65 / 65** file `.js` ngoài `vendor/` qua `node --check` không lỗi.

### Bảng Commit ("Sửa sau test 3")

| Mục | Commit | Mô tả ngắn | Test tích luỹ |
|---|---|---|---|
| **1** | `c67f58d` | `fix(battle): use secondary zone topics for weakTopic and balance topic draws with rune weighting` — Đổi `weakTopic` của quái thường sang chủ đề PHỤ của vùng (`slime` → `nature`, `golem` → `battle`, `ink_slime` → `feelings`); ngân hàng câu hỏi chia đều các chủ đề của vùng, mỗi rune trang bị tăng trọng số `+1.5` cho chủ đề đó (test Monte Carlo 300 lượt: 0 rune ≤ 40% trúng điểm yếu; 4 rune đúng điểm yếu ≥ 60%). | 131 / 131 |
| **2** | `b73ef76` | `fix(battle): compute monster HP from real engine damageFor by player level` — `computeMonsterMaxHp` gọi trực tiếp `damageFor()` thật theo `expectedBoxForPlayerLevel(playerLevel)` (Lv.1 Slime = **85 HP** → 6 đòn thường không streak, 5 đòn có streak; tự cân chỉnh theo cấp trong `battle-ui.js`; Boss ~10 đòn thường). | 131 / 131 |
| **3** | `2052915` | `fix(battle-ui): give weakness and phase pills high-contrast dark background (>= 12:1)` — Đổi nền `.stage-weakness-pill` sang `#181d33` chữ `#fff4cc` (tương phản ~15:1, không còn chữ vàng trên nền vàng/trời sáng); cải thiện cả `.stage-phase-pill` và `.skill-weak-badge`. | 131 / 131 |
| **5** | `e4d234f` | `fix(bestiary): backfill legacy encounters and wins from attempt history during profile migration` — Nâng `PROFILE_SCHEMA_VERSION = 3` và thêm hàm thuần `backfillBestiaryFromHistory`: dựng lại `seen` và `wins` từ `attempts[].monsterId` (gom cụm phiên cách nhau > 5 phút; ước lượng thắng khi phiên có ≥ 3 câu non-dodge đúng — khớp Slime 40 HP bản cũ) kết hợp `bossesDefeated`, không bao giờ giảm số đếm đã có. *(Lưu ý minh bạch: save cũ chỉ lưu từng câu trả lời có `monsterId` chứ không lưu sự kiện thắng trận riêng, nên số `wins` của quái thường từ lịch sử cũ là ước lượng bảo thủ theo phiên ≥ 3 câu đúng; mọi trận mới ghi nhận chính xác 100%).* | 132 / 132 |
| **6** | `282c617` | `feat(daily): add persistent stage banner across 3 battles and end-of-run summary modal` — Hiện banner cố định `🌀 Hầm ngục · Trận x/3` (`🌀 每日地城 · 第 x/3 戰`) xuyên suốt 3 trận + màn tổng kết DQ sau trận 3 (liệt kê toàn bộ từ đã ôn kèm nút đọc 🔊, tổng XP, Bụi Rune nhận được và nút mở thẳng Trang Rune). | 133 / 133 |
| **7** | `8bc44b0` | `fix(rwd): prevent Vietnamese label clipping on 375px skill menu, HUD, result, runes, map, and bestiary` — Cho `.skill-btn-name` xuống dòng + cỡ chữ `0.9rem` ở ≤ 480px (không còn cắt `"Chém Chính Tả"`, `"Sắp Xếp Câu"`); rà và sửa chống tràn/cắt nhãn trên HUD làng, badge điểm yếu trận, khung kết quả, Trang Rune, Bản đồ, Sổ quái. | 133 / 133 |
| **8** | `c065b10` | `fix(intro): guard and format intro/dialogue page counter with tabular non-wrapping styling` — Tách hàm thuần `formatIntroPageCounter(frameIndex, totalFrames)` (luôn kẹp `1..total / total`, không bao giờ ra `"2 / 1"` hay `"3 / 1"`), áp cho cả cốt truyện mở đầu (`title.js`) lẫn hội thoại VN (`main.js`), thêm `white-space: nowrap; flex-shrink: 0; font-variant-numeric: tabular-nums` tránh bị bóp/cắt chữ số trên 375px. | 134 / 134 |
| **9** | `dcbb504` | `fix(world): move Daily Dungeon gate and nameplate clear of top-left HUD` — Dời cổng Hầm Ngục Mỗi Ngày từ `(-9.6, 0, -2.2)` (góc trên trái bị HUD che) xuống rìa tây nam quảng trường `(-4.4, 0, 5.2)` (chiếu vào giữa chiều dọc màn hình, cách xa HUD góc trên trái), hạ nhãn xuống `y = 3.95` và dời biển gỗ `Daily Trial` đi kèm sang `(-2.2, 5.5)`. | 134 / 134 |
| **4 + 10** | `a497d79` | `fix(arena-3d): add per-weapon grips, floating grimoire, upright left-hand bow, finger curls, and hand close-up in arena-check` — Tách `WEAPON_GRIPS`, `getWeaponGrip`, `getHandGripFingerPose`, `sampleFloatingBookOffset`, `computeHandCloseupCamera` trong `arena-math.js`: **Sách phép** lơ lửng cạnh hông phải hero (~0.36m, trên `heroAnchor`, nhấp nhô/xoay chậm, tắt khi `prefers-reduced-motion`, cầu phép bắn ra từ sách); **Cung** gắn `leftHand` normalized bone, dựng dọc chuẩn, tâm cung nằm trong lòng bàn tay + gập 5 ngón tay trái thành nắm; **Kiếm** gắn `rightHand` normalized bone, chuôi trong lòng bàn tay, lưỡi chéo xuống + gập 5 ngón tay phải thành nắm; áp nắm ngón tay sau `animator.update` mỗi frame trước `heroVrm.update`; thêm `?weapon=sword\|book\|bow` và nút **🔍 Cận cảnh tay** (`?closeup=1`) vào `arena-check.html`. | **137 / 137** |

### URL `arena-check.html` & lệnh cần kiểm bằng mắt cho từng mục

1. **Mục 1 + 2 + 3 (Điểm yếu chủ đề phụ, HP theo sát thương engine, tương phản badge điểm yếu)**:
   - `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=sword`
   - Kiểm tra badge dưới HP Slime đọc rõ `Điểm yếu: Thiên nhiên` (chữ kem sáng trên nền xanh đen `#181d33`), HP Slime theo cấp nhân vật (~85 HP ở Lv.1).
2. **Mục 4 + 10 (Vũ khí 3 nghề, ngón tay nắm, sách bay cạnh hông, cận cảnh tay không xuyên)**:
   - **Kiếm (cận cảnh tay phải)**: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=sword&closeup=1`
   - **Sách phép (lơ lửng cạnh hông phải)**: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=book&closeup=1`
   - **Cung (tay trái dựng dọc, nắm ngón tay trái)**: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=bow&closeup=1`
   - Bấm nút **🔍 Cận cảnh tay / 🔍 手部特寫** trên thanh công cụ để chuyển qua lại giữa góc nhìn trận đấu và góc nhìn soi tay/vũ khí; kiểm ở cả `1280×800` và `375×812` đảm bảo `arena-check` báo **ĐẠT / 通過**.
3. **Mục 7 (375×812 tiếng Việt không cắt chữ "Chém Chính Tả" & toàn bộ nhãn)**:
   - `http://localhost:8765/arena-check.html?monster=slime&w=375&h=812&mode=menu&lang=vi&weapon=sword`
   - `http://localhost:8765/arena-check.html?monster=golem&w=375&h=812&mode=question&lang=vi&weapon=bow`
   - `http://localhost:8765/arena-check.html?monster=boss1&w=375&h=812&mode=reorder&lang=vi&weapon=book`
   - `http://localhost:8765/arena-check.html?monster=slime&w=375&h=812&mode=menu&lang=zh-TW&weapon=sword`
4. **Mục 5, 6, 8, 9 (trong game chính `http://localhost:8765/?debug=1&lang=vi`)**:
   - **Mục 5 (Sổ tay quái profile cũ)**: đăng nhập profile cũ (`Huy`/`dsad`/`sád`) → bấm `📘` (hoặc `window.__kr.openBestiary()`) → xác nhận quái từng đánh trong `attempts` / `bossesDefeated` đã hiển thị (không còn `0/9`).
   - **Mục 6 (Banner & Tổng kết Hầm Ngục Mỗi Ngày)**: `window.__kr.startDailyDungeon()` để xem banner `🌀 Hầm ngục · Trận 1/3` trên đỉnh màn trận; hoặc gọi `window.__kr.openDailySummary()` để xem ngay màn tổng kết sau trận 3.
   - **Mục 8 (Cốt truyện mở đầu)**: tạo 1 nhân vật mới từ màn Tiêu đề → kiểm bộ đếm góc trên phải hiển thị đúng `1 / 3`, `2 / 3`, `3 / 3`.
   - **Mục 9 (Vị trí cổng Hầm Ngục Mỗi Ngày)**: vào làng → xác nhận cổng phát sáng màu teal và nhãn `Hầm Ngục Mỗi Ngày · 3 Trận` nằm thoáng ở rìa tây nam, hoàn toàn không bị thẻ HUD góc trên trái che.

---

## Đợt cải thiện 4 (Tasks A → E)

- **Tổng kết test**: **154 / 154 PASS** (`npm.cmd test`, tăng +17 test thuần TDD từ 137 → 154, 0 fail, 0 skipped, 0 rollback).
- **Kiểm cú pháp toàn bộ**: **74 / 74** file `.js` ngoài `vendor/` qua `node --check` (`failures=0`).
- **Song ngữ**: Toàn bộ chuỗi UI mới đi qua `t()`, đã qua kiểm định đối xứng 100% giữa `zh-TW` và `vi` trong `tests/i18n.test.js`.

### Bảng Commit ("Đợt cải thiện 4")

| Task | Commit | Mô tả ngắn | Test tích luỹ |
|---|---|---|---|
| **A** | `7c239b3` | `feat(hero-animator): add class-specific attack animations and 3D FX for swordsman, archer, and mage` — Thêm hàm thuần `selectAttackAnimationForJob(job, { reducedMotion })` và 3 pose tấn công riêng (`slash` 0.5s vung chém chéo + ribbon/vệt sáng teal theo lưỡi kiếm; `shoot` kéo dây → buông + mũi tên bay thẳng tuyến tính `sampleStraightArrow`; `castBook` giơ tay về phía sách phép + chữ cái hội tụ `sampleConvergingLetter` gom thành cầu phép); `prefers-reduced-motion` rút ngắn còn `0.2s`; thêm nút **⚔️ Thử đánh / ⚔️ 試播攻擊** trong `arena-check.html`. | 141 / 141 |
| **B** | `85e8170` | `feat(loading): add real loader progress bar overlay with bilingual tips and non-blocking 2D fallback` — Thêm `js/core/loader-progress.js` (`createLoadingProgressTracker`, 8 mẹo học tiếng Anh song ngữ `LOADING_TIPS`), nối callback `onProgress` thật từ `GLTFLoader` khi tải `hero.vrm` (~11MB), `boss1.glb`, `slime.glb`, dựng màn hình tải `.kr-dq-panel` (`js/screens/loading.js`) với % thật + nút đổi mẹo + nút vào làng ngay; lỗi tải không bao giờ chặn và tự rơi về chế độ 2D như cũ. | 144 / 144 |
| **C** | `866d710` | `feat(audio): add zero-file WebAudio zone BGM, synth SFX, mute toggle, and per-profile audio migration` — Thêm `js/core/audio-synth.js` + nâng cấp `js/core/audio.js`: nhạc nền lặp tạo hoàn toàn bằng WebAudio oscillator (không cần file), mỗi vùng 1 tông khác (`village` Đô trưởng / Mi thứ, `market` Sol trưởng / Rê thứ, `library` La thứ / Fa# thứ, `boss` Đô thứ kịch tính), đủ SFX `hit`, `crit`, `dodge`, `levelup`, `runeEquip` (nối vào `runes.js`), thanh âm lượng nhạc/hiệu ứng riêng + nút **🔇 Tắt hết âm thanh / 🔇 全部靜音** lưu theo từng profile qua `migrateProfile` (`PROFILE_SCHEMA_VERSION = 4`). | 148 / 148 |
| **D** | `8554105` | `feat(boss): add 2-phase boss enrage below 50% HP with aura shift, 2.5s dodge, stronger counter, and weakTopic priority` — Thêm logic thuần `isBossPhase2`, `counterDamageFor` (×1.4), `dodgeLimitMsFor` (`2500ms`), `bossAuraColorFor` (`#a78bfa` → `#ef4444`) trong `js/battle/engine.js` và `prioritizeTopic` trong `js/battle/srs.js`; khi Boss HP `< 50%` phát sự kiện `bossPhase2`, đổi màu aura 3D & 2D sang đỏ rực, thông báo **🔥 Giai đoạn 2 / 🔥 第二階段**, phản công mạnh hơn, thời gian né rút còn `2.5s`, câu hỏi ưu tiên chủ đề yếu của boss. | 151 / 151 |
| **E** | `d1a858f` | `feat(playtest): add quick guest playtest mode and 3-battle bilingual feedback modal with copy` — Thêm `js/core/playtest.js` (`createGuestProfile` có cờ `isGuest: true` được `saveProfile` bảo vệ không ghi đè hồ sơ thật, `createPlaytestTracker` kích hoạt sau 3 trận, `savePlaytestFeedback` vào `kr.v1.playtestFeedback`, `formatFeedbackShareText`), nút **⚡ Chơi thử nhanh / ⚡ 快速試玩** ở màn Tiêu đề vào thẳng trận Slime có hướng dẫn, và phiếu góp ý 3 câu 1–5 sao + ô ý kiến + nút **📋 Sao chép kết quả / 📋 複製結果** (`js/screens/playtest-feedback.js`). | **154 / 154** |

### URL & lệnh `window.__kr` để kiểm bằng mắt từng task (Đợt 4)

Khởi động server tĩnh cục bộ (`python -m http.server 8765`), sau đó kiểm ở cả `1280×800` và `375×812` (kiểm Console 0 lỗi đỏ và `document.documentElement.scrollWidth <= innerWidth`):

| Task | URL / Lệnh Console (`window.__kr`) | Điểm cần kiểm bằng mắt |
|---|---|---|
| **Task A — Hoạt ảnh đánh theo nghề** | • `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=sword`<br>• `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=bow`<br>• `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=book`<br>→ Bấm nút **⚔️ Thử đánh** trên thanh công cụ (và kiểm bảng báo **✅ ĐẠT**) | **Kiếm**: vung chém chéo 0.5s + vệt sáng teal theo lưỡi kiếm.<br>**Cung**: tay trái giơ cung, tay phải kéo dây rồi buông, mũi tên bay thẳng tới quái.<br>**Sách**: giơ tay về phía sách bay cạnh hông, chữ cái bay ra gom thành cầu phép rồi phóng đi. |
| **Task B — Màn hình tải có tiến độ** | • Mở `http://localhost:8765/?debug=1&lang=vi` (Ctrl+F5 tắt cache hoặc chạy `window.__kr.showLoadingDemo()`) | Thanh tiến độ % chạy mượt theo `onProgress`, mẹo học tiếng Anh song ngữ hiện dưới thanh (bấm "Mẹo khác" để đổi), nút "Vào làng ngay" không chặn người chơi; nếu ngắt mạng file `.vrm`/`.glb` vẫn tự đóng và rơi về 2D. |
| **Task C — WebAudio tổng hợp & Cài đặt** | Mở `http://localhost:8765/?debug=1&lang=vi` → vào làng rồi bấm **⚙️ Cài đặt**; thử lệnh:<br>• `window.__kr.playZoneBgm('village', 'village')` / `'market'` / `'library'` / `'battle'`<br>• `window.__kr.testSfx('hit')`, `'crit'`, `'dodge'`, `'levelup'`, `'runeEquip'` | Nghe rõ nhạc nền tổng hợp đổi tông theo từng vùng (không cần file mp3), các SFX rõ nét; kéo 2 thanh âm lượng Nhạc / Hiệu ứng, bấm **🔇 Tắt hết âm thanh**, đổi profile và quay lại xác nhận cài đặt lưu riêng từng profile. |
| **Task D — Boss 2 giai đoạn** | Mở `http://localhost:8765/?debug=1&lang=vi` → vào làng rồi chạy:<br>`window.__kr.openBattle('boss1')` → sau khi vào trận chạy `window.__kr.triggerBossPhase2()` | Aura Boss đổi từ tím sang đỏ rực, hiện thông báo **🔥 Giai đoạn 2**, badge đỏ dưới HP Boss; trả lời sai để kiểm thanh né đòn còn **2.5s** và sát thương phản công tăng (15 → 21 HP); mở câu hỏi tiếp theo kiểm câu hỏi ưu tiên từ chủ đề yếu của Boss (`Phép thuật`). |
| **Task E — Chơi thử nhanh & Phiếu góp ý** | • Ở màn Tiêu đề (`http://localhost:8765/?debug=1&lang=vi`): bấm **⚡ Chơi thử nhanh**<br>• Xem ngay phiếu góp ý 3 câu: `window.__kr.openPlaytestFeedback()` | Tạo profile khách tạm (quay lại màn tiêu đề xác nhận profile thật không bị ghi đè), vào thẳng trận Slime có hộp hướng dẫn; phiếu góp ý hiện 3 câu chọn 1–5 sao + ô nhập ý kiến, bấm **📋 Sao chép kết quả** lưu vào `localStorage` (`kr.v1.playtestFeedback`) và sao chép văn bản gọn đẹp ở cả `vi` lẫn `zh-TW`. |

---

### Bổ sung sau Đợt 4 (Cô lập `arena-check` & Nâng cấp 3 vũ khí 3D)

- **Tổng kết test**: **159 / 159 PASS** (`npm.cmd test`, tăng +5 test thuần TDD từ 154 → 159, 0 fail, 0 skipped).
- **Kiểm cú pháp toàn bộ**: **76 / 76** file `.js` ngoài `vendor/` qua `node --check` (`failures=0`).
- **Lưu ý môi trường**: Giữ đúng luật không khởi động python server / không `npx`, toàn bộ logic cô lập lưu trữ, giải phóng khoảng cách xương tay–sách (`computeBookHandClearance` FK 3D), hiển thị mũi tên chỉ lúc cast, và hiệu ứng phát sáng đại kiếm đều đã kiểm định bằng unit test tự động; kiểm hình ảnh bằng mắt trên trình duyệt qua bảng URL bên dưới.

| Mục | Commit | Mô tả ngắn | Test tích luỹ |
|---|---|---|---|
| **1 — Fix `arena-check` storage** | `9137950` | `fix(arena-check): keep demo profile in memory and purge leaked test profiles by flag/id during migration` — Tách `createArenaCheckProfile` (`js/tools/arena-check-profile.js`) mang cờ `isArenaCheck: true`, `isTestHero: true` và ID `arena-check:demo`; chặn ghi `localStorage` trong `saveProfile`, `storage.js` (dùng Map trong bộ nhớ cho prefix `arena-check:`) và `battle-ui.js` (`persistStorage: false`); thêm migration `purgeArenaCheckProfiles()` tự xoá profile giả đã lọt theo cờ/ID tổng hợp (tuyệt đối KHÔNG dựa theo tên, bảo toàn người chơi thật nếu trùng tên `"檢驗勇者"`). | 156 / 156 |
| **2 — Nâng cấp 3 vũ khí 3D** | `62b71a3` | `feat(weapons): upgrade bow cast-only arrow, shoulder floating open grimoire, and 1.1m engraved Kotoba greatsword` — Thiết kế gốc low-poly không sao chép anime/manga:<br>• **Cung (`bow`)**: ẩn mũi tên hoàn toàn lúc `idle` (`isBowArrowVisible`); chỉ hiện trên dây cung lúc `cast`/`shoot` tại mép ngoài phía trên bàn tay (`BOW_ARROW_REST_OFFSET`), không xuyên ngón.<br>• **Sách Ngôn Linh (`book`)**: lơ lửng ngang vai phải (`x: -0.58, y: 1.44, z: 0.24`), mở sẵn với trang phát sáng teal (canvas texture chữ tiếng Anh), nhấp nhô ±4cm, 3 trang rời lật nhanh lúc cast (`sampleBookPageFlip`) khớp gom chữ cái Task A; kiểm định FK 3D `computeBookHandClearance >= 0.3m` xuyên suốt mọi frame `idle`, `castBook`, `cast`.<br>• **Kiếm Ngôn Linh (`sword`)**: đại kiếm thép tối `#2b2f3a` dài ~1.1m, chuôi quấn da, chắn tay vàng đồng, dọc 2 mặt lưỡi khắc chữ cái tiếng Anh phát sáng teal (canvas emissive texture); trả lời đúng chữ sáng mạnh `0.4s` (`sampleSwordRuneGlow`), 暴擊 bùng hào quang teal-vàng (`pulseWeaponGlow`), giữ nguyên vệt chém chéo Task A. | **159 / 159** |

#### URL `arena-check.html` để kiểm bằng mắt (`closeup=1` + 1280×800 & 375×812)
1. **Cận cảnh vũ khí (`closeup=1`)** — bấm thêm **⚔️ Thử đánh** để xem mũi tên xuất hiện khi kéo cung, trang sách lật nhanh + chữ bay ra, và chữ khắc trên đại kiếm sáng rực:
   - Cung: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=bow&closeup=1`
   - Sách Ngôn Linh: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=book&closeup=1`
   - Kiếm Ngôn Linh: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=sword&closeup=1`
2. **Góc thường `1280×800` & `375×812`** (kiểm huy hiệu báo **✅ ĐẠT**, không tràn ngang, và mở lại `http://localhost:8765/` xác nhận danh sách nhân vật KHÔNG xuất hiện `"檢驗勇者"`):
   - `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=sword`
   - `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=book`
   - `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=bow`
   - `http://localhost:8765/arena-check.html?monster=slime&w=375&h=812&mode=menu&lang=vi&weapon=sword`
   - `http://localhost:8765/arena-check.html?monster=golem&w=375&h=812&mode=question&lang=vi&weapon=book`
   - `http://localhost:8765/arena-check.html?monster=boss1&w=375&h=812&mode=reorder&lang=vi&weapon=bow`

---

## Siêu update làng (Tasks 1 → 6)

- **Tổng kết test**: **174 / 174 PASS** (`npm.cmd test`, tăng +15 test thuần TDD từ 159 → 174, 0 fail, 0 skipped, 0 rollback).
- **Kiểm cú pháp toàn bộ**: **82 / 82** file `.js` ngoài `vendor/` qua `node --check` (`failures=0`).
- **Song ngữ**: Toàn bộ chuỗi UI đi qua `t()` và đối xứng 100% giữa `zh-TW` và `vi` (`tests/i18n.test.js` PASS).
- **Ghi chú quyết định thiết kế**: `AGENTS.md` ban đầu tắt đổ bóng, nhưng Task 5 yêu cầu nắng chiều + bóng đổ mềm nhỏ cho hero/NPC/nhà — đã dùng shadow map nhỏ `512×512` (`PCFSoftShadowMap`, frustum `±22m`), tắt tự động khi `prefers-reduced-motion` hoặc khi `perfMeter` đo dưới `50 FPS`.

### Bảng Commit ("Siêu update làng")

| Task | Commit | Mô tả ngắn | Test tích luỹ |
|---|---|---|---|
| **1 — Hero VRM ở làng** | `dcad4eb` | `feat(world-hero): use preloaded hero.vrm with procedural walk/idle animation and class weapon in village (chibi fallback)` — Thêm `sampleWalkPose()` và `setMoving(moving, speed)` vào `hero-animator.js`; thay chibi ở làng bằng `hero.vrm` đã preload + vũ khí đúng nghề (Kiếm Ngôn Linh / Sách Ngôn Linh bay vai phải / Cung dựng tay trái, nắm ngón tay); tự đồng bộ lại VRM khi trở về từ trận (`ensureVrmAttached`), giữ click-to-move và tự fallback chibi nếu VRM lỗi. | 161 / 161 |
| **2 — Camera người thứ ba** | `97b4dd6` | `feat(world-camera): lower 32deg third-person follow camera with lerp, wheel zoom, portrait pullback, and horizon mountains` — Tạo hàm thuần `js/world/world-math.js` (`computeVillageCameraPose` góc ~32° thấy bầu trời/mây/núi xa, `clampCameraZoom` `[0.65, 1.55]`, `stepCameraLerp`); nối lăn chuột zoom trong `input.js`; dọc `375×812` tự lùi camera + mở FOV; thêm rặng núi low-poly đỉnh tuyết ở chân trời. | 164 / 164 |
| **3 — Quảng trường sống động** | `4107d78` | `feat(world-plaza): add cobblestone canvas texture, benches, lanterns, bunting, animated fountain, market stalls, back trees, and wildlife` — Dựng quảng trường hoàn toàn bằng code low-poly toon: nền lát đá hoa văn vẽ từ Canvas 2D, 3 bồn hoa viền đá, 3 ghế đá, 4 cột đèn lồng ấm, dây cờ đuôi nheo teal-vàng nối giữa các nhà; đài phun nước mặt nước UV scroll + 16 hạt nước bắn lên + pha lê xoay chậm phát sáng; 2 sạp chợ mái vải sọc + thùng hàng; hàng cây lớp sau đã merge hình khối tạo chiều sâu; 4 bướm, 3 chim bay vòng, slime làng nhún nhảy theo nhịp. | 167 / 167 |
| **4 — NPC có hồn** | `a53cb69` | `feat(world-npcs): refine NPC proportions, attention wave, yellow quest ! beacon, 3 strolling villagers, and hover highlight` — Làm lại tỉ lệ NPC cân đối hơn (`NPC_PROPORTIONS`: đầu nhỏ `0.24`, có tay chân/cổ áo/tạp dề rõ), hoạt ảnh thở + quay mặt về phía hero & vẫy tay khi đến gần (`computeNpcAttention`), dấu `"!"` vàng nổi trên NPC có nhiệm vụ (`hasNpcQuest`), 3 dân làng đi dạo theo đường vòng quảng trường (`sampleVillagerPatrol`), rê chuột/chạm vào NPC hoặc vật tương tác bật viền/vòng sáng (`setInteractHighlight`). | 171 / 171 |
| **5 — Ánh sáng & không khí** | `8921d65` | `feat(world-atmosphere): add warm afternoon sun, 512px soft shadows, additive bloom halos, and <50 FPS auto-downgrade` — Thêm nắng chiều ấm `#ffd9a0` + shadow map nhỏ `512×512` (`PCFSoftShadowMap`) cho hero/NPC/dân làng/nhà/sạp/đài phun nước, quầng bloom nhẹ (additive radial glow) cho đèn lồng/pha lê/cổng Boss/cổng Hầm Ngục, bụi sáng lơ lửng; `prefers-reduced-motion` tắt hiệu ứng động; tích hợp `perfMeter` tự hạ chi tiết nếu tụt dưới `50 FPS` và xuất `window.__kr.getVillagePerf()`. | 173 / 173 |
| **6 — Nhạc thật MP3 & CREDITS** | `a9fb22d` | `feat(audio): support lazy-loaded MP3 BGM with seamless loop, 1s crossfade, one-shot victory, and synth fallback` — Tải lười & giải mã WebAudio `AudioBuffer` cho `assets/audio/{village,battle,boss,victory}.mp3`: lặp liền mạch (`source.loop = true`), crossfade equal-power `1s` (`BGM_CROSSFADE_MS = 1000`, `computeCrossfadeGains`) giữa làng ↔ trận ↔ boss, `victory.mp3` phát 1 lần khi thắng trận (`battle-ui.js`); file nào thiếu/lỗi tự rơi về nhạc tổng hợp cũ riêng cho phần đó; giữ nguyên thanh âm lượng & tắt tiếng; thêm mục `## Âm nhạc` trống trong `CREDITS.md` để điền nguồn. | **174 / 174** |

### Ghi chú đo FPS làng trước/sau & Cơ chế bảo vệ ≥ 50 FPS

> **Lưu ý môi trường**: Vì giữ đúng luật không chạy `python -m http.server` / không `npx` trong phiên tự động này, FPS thực tế trên GPU trình duyệt chưa được đo trực tiếp từ phiên CLI. Thay vào đó, mỗi task đều được tối ưu ngân sách draw call (merge cây lớp sau, canvas texture dùng chung, bloom bằng sprite additive không dùng postprocessing pass nặng, shadow map giới hạn `512×512`) và gắn bộ giám sát `createPerfMeter` chạy trực tiếp trong vòng lặp làng:

| Giai đoạn | Ngân sách dựng cảnh / Tối ưu | Cơ chế tự giảm tải khi `< 50 FPS` | Cách đo trực tiếp trên máy bạn |
|---|---|---|---|
| **Trước đợt (Baseline)** | Chibi nhân vật + 3 nhà cơ bản + 18 cây rời + không đổ bóng | `pixelRatio <= 1.5`, dừng render khi mở lớp phủ | Mở `?debug=1`, gọi `window.__kr.getVillagePerf()` |
| **Sau Task 1–2** | `hero.vrm` dùng chung (không clone/load lại) + 12 núi chân trời low-poly | Dùng lại `hero.vrm` preloaded, camera lerp không tạo cấp phát rác | `window.__kr.getVillagePerf()` |
| **Sau Task 3–4** | Cây lớp sau gộp 2 draw call (`mergeGeometries`), 16 hạt nước + 4 bướm + 3 chim + 3 dân làng | Nếu `< 50 FPS` trong cửa sổ 10s → tự ẩn bướm, chim, hạt nước bắn đài phun nước và dân làng đi dạo | `window.__kr.getVillagePerf()` |
| **Sau Task 5–6** | Shadow map `512×512`, bloom sprite nhẹ (0 render target phụ), MP3 giải mã lười từng bài | Nếu `< 50 FPS` → tắt `renderer.shadowMap.enabled`, giảm bụi sáng, giữ mượt ≥ 50 FPS (`lowFps: true`) | `window.__kr.getVillagePerf()` (trả về `{ fps, lowFps, shadowsEnabled, wildlifeVisible, zoom }`) |

### URL & lệnh `window.__kr` để kiểm bằng mắt ("Siêu update làng")

Khởi động server tĩnh cục bộ (`python -m http.server 8765`), mở `http://localhost:8765/?debug=1&lang=vi` (và kiểm thêm khổ `375×812`, Console 0 lỗi đỏ, `document.documentElement.scrollWidth <= innerWidth`):

| Task | URL / Lệnh Console (`window.__kr`) | Điểm cần kiểm bằng mắt / tai |
|---|---|---|
| **Task 1 — Hero VRM ở làng** | Vào làng bằng cả 3 nghề (Kiếm Sĩ / Pháp Sư / Cung Thủ), bấm xuống nền đất để đi lại; vào 1 trận rồi quay lại làng | Hero là model `hero.vrm` với dáng đứng thở + đi bộ vung tay chân mượt, cầm đúng vũ khí theo nghề (Sách bay ngang vai phải, Cung tay trái, Kiếm tay phải); rời trận về làng VRM vẫn hiện bình thường. |
| **Task 2 — Camera 32° & Zoom** | • Lăn con lăn chuột hoặc chạy `window.__kr.setVillageZoom(0.75)` / `window.__kr.setVillageZoom(1.45)`<br>• Đổi cửa sổ sang `375×812` dọc | Góc nhìn thấp ~32° thấy rõ bầu trời, mây và rặng núi xa đỉnh tuyết ở chân trời; camera theo sau hero mượt; ở `375×812` camera tự lùi ra để hero & NPC không bị HUD che. |
| **Task 3 — Quảng trường sống động** | Đi vòng quanh quảng trường trung tâm, nhìn đài phun nước, 2 sạp chợ, bồn hoa, ghế đá, cột đèn, dây cờ | Mặt lát đá có hoa văn, nước đài phun chuyển động + hạt nước bắn lên + pha lê xoay phát sáng, 2 sạp mái sọc + thùng hàng, bướm bay quanh bồn hoa, chim lượn trên trời, slime làng nhún nhảy theo nhịp. |
| **Task 4 — NPC có hồn** | • Đi lại gần Nữ Tiếp Tân / Giáo Sư / Thương Nhân<br>• Rê chuột qua NPC, bảng thông báo, cổng Hầm Ngục / cổng Boss | Tỉ lệ NPC thon gọn rõ tay chân, quay mặt về phía hero & vẫy tay khi lại gần, có dấu **"!"** vàng nhấp nhô trên NPC có nhiệm vụ, 3 dân làng đi dạo quanh quảng trường, rê chuột/chạm hiện vòng sáng nổi bật. |
| **Task 5 — Ánh sáng, Bóng đổ & FPS** | • Chạy `window.__kr.getVillagePerf()` sau 10s đứng/đi ở làng<br>• Bật `Emulate prefers-reduced-motion: reduce` trong DevTools để kiểm | Nắng chiều ấm + bóng đổ mềm dưới chân hero/NPC/nhà, quầng sáng bloom nhẹ quanh đèn lồng/pha lê/cổng, bụi sáng lơ lửng; khi bật reduced motion các hiệu ứng động đứng yên gọn gàng; `getVillagePerf().fps >= 50`. |
| **Task 6 — Nhạc thật MP3 & Crossfade** | • Vào làng → chạy `window.__kr.getBgmState()` (phải thấy `{ mode: 'file', file: 'village.mp3' }`)<br>• Chuyển nhạc mượt 1s: `window.__kr.playZoneBgm('village', 'battle')` → `'boss'` → `'victory'` → `'village'`<br>• Đổi tên tạm 1 file `.mp3` để thử fallback sang synth | `village.mp3` / `battle.mp3` / `boss.mp3` lặp liền mạch và crossfade êm 1 giây khi chuyển trạng thái; thắng trận phát `victory.mp3` 1 lần không lặp; thanh âm lượng BGM & nút tắt tiếng phản hồi ngay; thiếu file nào tự rơi về nhạc tổng hợp cũ không báo lỗi đỏ. Kiểm `CREDITS.md` có mục `## Âm nhạc` trống sẵn để điền nguồn. |

---

## Sửa sau test làng (5 việc)

- **Tổng kết test**: **177 / 177 PASS** (`npm.cmd test`, tăng +3 test thuần TDD từ 174 → 177, 0 fail, 0 skipped, 0 rollback).
- **Kiểm cú pháp toàn bộ**: **83 / 83** file `.js` ngoài `vendor/` qua `node --check` (`failures=0`).
- **Song ngữ**: Toàn bộ chuỗi UI đi qua `t()` và đối xứng 100% giữa `zh-TW` và `vi`.

### Bảng Commit ("Sửa sau test làng")

| Việc | Commit | Mô tả ngắn | Test tích luỹ |
|---|---|---|---|
| **1 — Camera thấy bầu trời** | `d45b375` | `fix(world-camera): tilt village camera for 15-25% sky/clouds/mountains at 1280x800 and >=10% at 375x812` — Sửa góc pitch từ `32°` (khiến tia đỉnh màn hình hướng xuống `-9°` dưới chân trời) xuống `13.5°` (landscape `FOV 50°`, `distance 9.2`, `lookY 2.05`) và `15.5°` (portrait `375×812`, `FOV 58°`); thêm hàm thuần `computeSkyFraction` kiểm định 15–25% đỉnh khung (`1280×800`) và `>= 10%` (`375×812`) là bầu trời + mây + núi xa; hạ độ cao mây (`y = 11.8..15.0`), núi xa (`h = 9.2..16.5`) và hàng cây nền sau để khung trời thoáng đẹp. | 174 / 174 |
| **2 — Thu nhỏ & dời Cổng Hầm Ngục** | `9883c7c` | `fix(world-gate): shrink Daily Dungeon gate to 60% and move to rear plaza edge clear of camera and hero` — Thêm hằng thuần `DAILY_GATE_CONFIG` (`scale: 0.6`, vị trí `(-3.8, 0, -9.8)` ở rìa sau quảng trường, phía sau hero & đài phun nước, không còn nằm giữa camera và hero); thu nhỏ nhãn còn `2.2×0.46` (`y = 2.55`) để không che quảng trường; dời biển gỗ `Daily Trial` đi kèm sang `(-2.1, -8.2)`. | 175 / 175 |
| **3 — Gộp geometry & InstancedMesh (< 200 draw calls)** | `48ed8ed` | `perf(world): merge static village geometry by material and use InstancedMesh for trees, flora, lanterns, and droplets (<200 draw calls)` — Thêm `mergeStaticGroupByMaterial` (dùng `BufferGeometryUtils.mergeGeometries`, chuẩn hoá non-indexed `{position, normal, uv}`, gộp toàn bộ outline tĩnh thành 1 draw call duy nhất) cho nhà, sạp chợ, ghế đá, viền bồn hoa, cờ đuôi nheo + dây, đường lát đá, đài phun nước tĩnh, khung 2 cổng, núi xa (16→3), mây (28→7); chuyển sang `THREE.InstancedMesh` cho 12 cây viền (72→4), 50 hoa/bụi/cỏ (44→3 với `setColorAt`), 4 cột đèn (36→4), 16 hạt nước đài phun (16→1); tối ưu 5 NPC/dân làng gộp phần tĩnh và giới hạn shadow caster (235→~60). | 177 / 177 |
| **4 — Điền nguồn nhạc Pixabay** | `13abdb9` | `docs(credits): fill Pixabay music attributions for village, battle, boss, and victory BGM` — Điền đủ 4 bài nhạc Pixabay Content License (`village.mp3`, `battle.mp3`, `boss.mp3`, `victory.mp3`) kèm tên bài, tác giả và link gốc trong mục `## Âm nhạc` của `CREDITS.md`. | 177 / 177 |
| **5 — Sách Ngôn Linh mở nằm ngang** | `68f4755` | `fix(grimoire): reorient floating Kotoba Grimoire horizontally (pages up, 18deg tilt, shoulder cast lift, rising letters) for battle and village` — Dựng lại Sách Ngôn Linh nằm ngang (gáy dọc Z ở đáy, 2 bìa & 2 trang phát sáng mở ngửa lên `+Y`, nghiêng nhẹ `~18°` về phía camera để thấy mặt trang sáng); lơ lửng ngang hông-ngực bên phải (`x=-0.60, y=1.18, z=0.24`, giữ `>= 0.3m` cách `rightHand`), nhấp nhô `±4cm` + xoay chậm quanh trục đứng `±10°`; lúc cast nâng mượt lên ngang vai (`+0.26m` → `y=1.44`), 3 trang rời lật nhanh quanh gáy Z, chữ cái bay từ mặt trang lên hội tụ thành cầu phép; áp dụng chung cho cả làng và trận; thêm test thuần `computeBookPageNormal` (pháp tuyến hướng lên `+Y`, góc với trục Y `<= 25°`). | **177 / 177** |

### Draw Calls trước / sau (Mục tiêu `< 200`)

| Thành phần làng | Trước (`557` đo thực tế) | Sau tối ưu (ước tính + ngân sách thuần `DRAW_CALL_BUDGET = 200`) | Kỹ thuật áp dụng |
|---|---|---|---|
| **Nhà, sạp chợ, ghế đá, viền bồn hoa, cờ, đường, đài phun tĩnh** (+ bóng đổ) | ~210 | **~24** (+ ~12 shadow) | `mergeStaticGroupByMaterial` (`mergeGeometries` theo material, gộp toàn bộ outline tĩnh → 1 draw call) |
| **12 cây viền, 50 hoa/bụi/cỏ, 4 cột đèn, 16 hạt nước** | ~168 | **12** (+ 3 shadow) | `THREE.InstancedMesh` (cây: 4, hoa/cỏ: 3 với `setColorAt`, đèn: 4, hạt nước: 1) |
| **Núi xa (16) & Mây (28)** | 44 | **10** | `mergeGeometries` (núi → 3 mesh, mây → 1 geometry gộp/đám mây) |
| **5 NPC & dân làng (+ bóng đổ)** | ~235 (culling ~135) | **~50** (+ 10 shadow) | Gộp áo+váy, tóc, mắt, mũ; chỉ để torso & đầu đổ bóng |
| **Hero VRM, 2 cổng (đã gộp khung), 4 biển gỗ, 3 quái, sinh vật, UI sprite** | ~75 | **~55** | Khung cổng Boss & Hầm Ngục gộp tĩnh |
| **Tổng cộng 1 frame** | **557** | **~150 – 175 (< 200)** | Kiểm tra chính xác trên GPU bằng `window.__kr.getVillagePerf().drawCalls` |

> **Lưu ý**: Do giữ luật không khởi động python server trong phiên tự động, con số thực tế sau khi gộp trên GPU máy bạn kiểm trực tiếp bằng `window.__kr.getVillagePerf()` (trường `drawCalls` & `triangles`).

### URL & lệnh kiểm bằng mắt ("Sửa sau test làng")

1. **Việc 1 + 2 + 3 (Làng: bầu trời 15–25%, Cổng Hầm Ngục nhỏ ở rìa sau, `< 200` draw calls)**:
   - Mở `http://localhost:8765/?debug=1&lang=vi` ở `1280×800` và `375×812`.
   - Kiểm tra 15–25% phía trên khung (`1280×800`, `>= 10%` ở `375×812`) thấy rõ bầu trời chuyển sắc, mây trôi và đỉnh núi tuyết xa.
   - Kiểm tra Cổng Hầm Ngục Mỗi Ngày đã thu nhỏ ~60% và nằm ở rìa sau trái quảng trường (`(-3.8, -9.8)`), hoàn toàn không chắn giữa camera và hero, nhãn không che quảng trường.
   - Chạy `window.__kr.getVillagePerf()` trong Console → xác nhận `drawCalls < 200` và `fps >= 50`.
2. **Việc 4 (`CREDITS.md`)**:
   - Mở `CREDITS.md` mục `## Âm nhạc` kiểm đủ 4 bài Pixabay Content License + tác giả + link.
3. **Việc 5 (Sách Ngôn Linh mở nằm ngang — cả trong trận và trong làng)**:
   - **Cận cảnh trong trận (`closeup=1`)**: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=book&closeup=1`
   - **Góc thường `1280×800` & `375×812`**:
     - `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=menu&lang=vi&weapon=book`
     - `http://localhost:8765/arena-check.html?monster=slime&w=375&h=812&mode=menu&lang=vi&weapon=book`
   - Kiểm tra sách mở **nằm ngang** (gáy dưới, 2 trang phát sáng ngửa lên trời, nghiêng nhẹ ~18° về phía camera), lơ lửng ngang hông-ngực phải, nhấp nhô `±4cm` + xoay nhẹ `±10°`; bấm **⚔️ Thử đánh** để thấy sách nâng mượt lên ngang vai, trang lật nhanh quanh gáy và chữ cái bay từ mặt trang lên tụ thành cầu phép; kiểm bảng báo **✅ ĐẠT**.
   - Vào làng bằng nghề **Pháp Sư** (`http://localhost:8765/?debug=1&lang=vi`) xác nhận sách nằm ngang đồng nhất với trong trận.
