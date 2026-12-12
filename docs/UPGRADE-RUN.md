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

