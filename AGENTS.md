# CLAUDE.md — 言靈之境 Kotoba Realm

Game RPG 3D phong cách anime học tiếng Anh, chạy hoàn toàn trên trình duyệt. Project cuối kì Web 程式設計 (YZU), **một người làm** (武文輝), demo 17/12/2026.
Dùng chung cho mọi agent: Claude Code đọc file này; với Antigravity, chép nguyên nội dung vào file rules/hướng dẫn mà Antigravity đọc.

## Đọc trước khi làm bất cứ việc gì
1. `docs/superpowers/specs/2026-12-10-kotoba-realm-design.md` — nguồn sự thật.
2. `docs/superpowers/plans/2026-12-10-kotoba-realm.md` — chỉ làm **đúng 1 task** được giao.
3. `docs/DE-BAI.md` — đề bài.
Plan và design mâu thuẫn → design thắng; ghi quyết định vào commit message.

## Stack (không đổi)
- HTML + CSS + JavaScript thuần, ES modules, importmap trỏ `vendor/` (không CDN, để bản USB chạy offline). Không framework, không bundler, không dependency npm.
- `three@0.160.0`, `@wllama/wllama@3.13.0` chép trong `vendor/`, ghim phiên bản. Model `Qwen3.5-0.8B-Q4_K_M.gguf`.
- Dữ liệu: `data/words.js` (`export const WORDS`), bộ từ tự soạn theo design mục 3. Nghĩa 繁中 phải được Huy duyệt trước khi commit.
- localStorage tiền tố `kr.v1.`; dữ liệu học theo hồ sơ `kr.v1.p.<profileId>.*`.

## Lệnh
- Chạy: `python -m http.server 8765` → `http://localhost:8765/`. Không dùng `file://`.
- Test: `npm test` (= `node --test tests/`, Node ≥ 20).
- Kiểm giao diện: playwright mở trang, chụp 375×812 và 1280×800, đọc console (0 lỗi đỏ), kiểm `document.documentElement.scrollWidth <= innerWidth`.
- Chế độ demo: `?debug=1` bật `window.__kr` (hook test, `grantXp`). Không bao giờ bật mặc định.

## Quy trình mỗi task
1. Đọc task + mục design liên quan. API thư viện: tra Context7; wllama thì đọc README trong `vendor/wllama/` và tra Context7.
2. Logic thuần: viết test trước → chạy thấy FAIL → viết code → PASS.
3. Giao diện: dựng → kiểm playwright 2 khổ màn hình.
4. Chỉ báo xong khi dán được: output `npm test`, ảnh chụp, kết quả console (`superpowers:verification-before-completion`).
5. 1 task = 1 commit `feat(<phạm vi>): …`. Không push lên `main` khi chưa review chéo.

## Quy tắc cứng
- **AI không bao giờ quyết định đúng/sai, XP, sát thương.** Code tính từ dữ liệu; AI chỉ viết lời thoại/giải thích, luôn có câu dự phòng.
- Chuỗi người dùng nhập hoặc AI sinh → `textContent`/`esc()`. Cấm `innerHTML` với chuỗi chưa escape.
- Mọi `JSON.parse` bọc `try/catch`. Lỗi thường dùng `toast()`, không `alert()`.
- File logic thuần (xem design mục 1.6) không import DOM/Three.js; hàm ngẫu nhiên nhận `rng`.
- Dừng render 3D khi mở lớp phủ; `pixelRatio ≤ 1.5`; không đổ bóng.
- Âm thanh chỉ phát sau thao tác đầu tiên của người dùng.
- Chữ UI: 繁體中文, từ Đài Loan (設定, 訊息, 影片, 使用者). Chuỗi UI gom vào object `TEXT` đầu file.
- Tài nguyên chỉ từ nguồn ở design mục 9; ghi vào `CREDITS.md`. Không dùng nhân vật/hình ảnh của anime có thật.
- Không thêm URL CDN mới; thư viện mới phải chép vào `vendor/` và ghi `CREDITS.md`. Model đặt ở `models/` chỉ cho bản USB.
- Không commit `models/`, `*.gguf`, `*.bin`, `node_modules/`, `.env`. Không bịa API thư viện, tên trường dữ liệu hay kết quả test. Không tự commit dữ liệu từ vựng: dừng để Huy duyệt.
