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
