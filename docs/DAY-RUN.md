# Day Run Report — 言靈之境 Kotoba Realm

- **Branch**: `wip/night-run`
- **Base commit**: `423a295` (sau 6 mục sửa hậu kiểm)
- **Baseline tests**: 94 / 94 PASS
- **Quy tắc tuân thủ**: Không hỏi lại; chọn phương án an toàn nhất và ghi lý do; mỗi task 1 commit riêng; không push, không merge, không `npm install`/`npx`, không chạy python server, không xoá file, không thêm thư viện/asset ngoài.

---

## Kế hoạch & Nhật ký thực hiện từng Task

### TASK 1 — Trang kiểm bố cục `arena-check.html`
- **Kế hoạch**:
  1. Thêm hàm thuần tính chồng lấn diện tích hình chữ nhật chính xác (sweep-line union) & đánh giá tiêu chuẩn (`0.5–1.4× hero`, `< 5%` bị che) trong `js/three-d/arena-math.js` + unit test TDD trong `tests/arena.test.js`.
  2. Thêm `getDebugMetrics()` vào handle trả về của `createArena()` trong `js/three-d/arena.js` để đo `Box3` thực tế (m) sau `updateMatrixWorld(true)` và hình chữ nhật chiếu màn hình (px) của hero và quái.
  3. Tạo `arena-check.html` + `js/tools/arena-check.js`: nhận `?monster=slime|golem|boss1&w=1280&h=800` (mặc định `slime`, `1280×800`; hỗ trợ `375×812`). Dùng iframe cùng nguồn (`?embed=1`) đúng kích thước `w×h` để `@media (max-width: 480px)` và `100vh`/`vw` hoạt động thật 100% mà không cần mở DevTools; bảng inspector hiển thị chiều cao (m & px), tỉ lệ quái/hero, rect chiếu màn hình, danh sách từng panel UI chồng lên kèm `%` diện tích bị che, trạng thái Đạt/Chưa đạt, lớp phủ khung debug, và nút xuất JSON ra console.
- **Lựa chọn an toàn**: Dùng iframe cùng nguồn `?embed=1` thay vì scale CSS giả lập để số đo `getBoundingClientRect()`, `vh/vw`, và media query `<= 480px` khớp hoàn toàn trình duyệt thật; dùng `textContent`/`esc()` cho toàn bộ DOM bảng kiểm.
- **Kết quả**: Commit `b59c9eb`, 95 / 95 PASS.

### TASK 2 — Skill 2–4 chạy trọn vẹn trong trận 3D
- **Kế hoạch**:
  1. Bổ sung chuẩn hoá chấm điểm & helper thuần `resolveSkillSlot(n)` (nhận `1–4` hoặc id kỹ năng) trong `js/battle/questions.js`; viết unit test TDD trong `tests/questions.test.js` phủ cả 4 skill (sai hoa/thường, khoảng trắng thừa đầu/cuối/giữa, đáp án rỗng, sai).
  2. Nâng cấp `js/core/tts.js`: thêm `hasEnglishVoice()` và callback `onError` trên `speak()` để phát hiện khi trình duyệt không hỗ trợ TTS hoặc thiếu giọng tiếng Anh.
  3. Hoàn thiện `js/battle/battle-ui.js` & `css/battle.css`:
     - `聆聽`: khi không có TTS / không có giọng tiếng Anh / phát lỗi → tự hiện từ tiếng Anh dự phòng + dòng thông báo (không làm kẹt lượt).
     - `重組`: thêm điều khiển bàn phím đầy đủ (`1–9/0` chọn mảnh, `←/→` di chuyển chọn, `Space` đặt mảnh, `Backspace` hoàn tác mảnh cuối, `Esc` xoá hết, `Enter` xác nhận khi đủ câu) kèm huy hiệu số phím trên từng chip.
     - Thêm `window.__kr.useSkill(n)` (chỉ khi `?debug=1`) để chuyển nhanh sang skill `1–4` (`火球 / 拼字斬 / 聆聽 / 重組`) trong trận.
- **Lựa chọn an toàn**: Với `聆聽`, chỉ tự hiện chữ dự phòng khi `speechSynthesis` không khả dụng, hoặc `getVoices()` đã nạp nhưng không có giọng `en*`, hoặc sự kiện `onerror` xảy ra — tránh báo nhầm trên Chrome desktop khi `getVoices()` nạp bất đồng bộ. Với `useSkill(n)`, quy ước `1–4` khớp phím tắt `1–4` trên màn hình (và hỗ trợ thêm tên id chuỗi).
- **Kết quả**: Commit `2237600`, 97 / 97 PASS.

### TASK 3 — Màn thắng/thua theo SPEC (`ui-tokens.css`)
- **Kế hoạch**:
  1. Thêm hàm thuần `summarizeReviewedWords(entries)` trong `js/battle/questions.js` + test TDD trong `tests/questions.test.js` để tổng hợp danh sách từ đã ôn trong trận (khử trùng theo `id`, giữ thứ tự xuất hiện, ghi nhận số lần đúng/sai).
  2. Sửa `playCombatAnimations3d()` & `transitionToResultScreen()` trong `js/battle/battle-ui.js`: `await transitionToResultScreen()` và giữ `setAnimUiHidden(true)` suốt hoạt ảnh `monsterDie → hero victory` và `hero defeat`, tuyệt đối không hiện đè hộp lệnh khi đang chạy hoạt ảnh kết trận.
  3. Nâng cấp `renderResultScreen()` & `css/battle.css` theo token DQ (`css/ui-tokens.css`):
     - Thắng (`戰鬥勝利！`): ảnh `hero-victory.png`, thanh XP chạy, danh sách `本次複習單字`, hai nút `再戰` và `回村`.
     - Thua (`戰敗`): phong cách thẻ `戰敗` viền đỏ-vàng, ghi chú giữ nguyên XP, thanh XP, danh sách `本次複習單字`, hai nút `再戰` và `回村`.
     - Phím tắt màn kết quả: `Enter` (kích hoạt nút đang chọn, mặc định `回村`), `Esc` (`回村`), `←/→` chuyển chọn giữa `再戰` / `回村`, có guard 260ms chống ấn nhầm từ lượt cuối.
     - Nối `rematch` trong `js/main.js` để bấm `再戰` mở ngay trận mới với cùng quái sau khi lưu tiến độ.
- **Lựa chọn an toàn**: Nếu trận kết thúc khi đã ôn > 8 từ, hiển thị 8 từ nổi bật (ưu tiên từ sai) + nhãn `+N` để panel không quá cao trên 375×812; `Esc` luôn đưa về làng (`回村`) an toàn.
- **Kết quả**: Commit `b5bdc45`, 98 / 98 PASS.

### TASK 4 — Responsive `375×812` cho trận đấu
- **Kế hoạch**:
  1. Nâng cấp `computeArenaCamera(config, aspect)` trong `js/three-d/arena-math.js`: giữ nguyên góc nhìn ngang khi `aspect >= 1.15`; khi màn dọc (`aspect < 1.15`, ví dụ `375×812` có `aspect ≈ 0.456`), tự nội suy mượt sang cấu hình `portraitCamera` (`fov: 56`, `distance: 10.8`, `height: 2.1`, `angleDeg: 18`, `target: (-0.15, 0.2, -0.8)`) để cả hero lẫn 3 quái nằm trọn trong khung giữa HUD trên và hộp lệnh dưới.
  2. Cập nhật `createArena()` & `syncSize()` trong `js/three-d/arena.js` để tự động cập nhật `fov`, `baseCamPos`, `baseCamTarget` theo `aspect` khi khởi tạo và khi xoay/resize màn hình.
  3. Viết unit test TDD trong `tests/arena.test.js` kiểm chiếu 3D→2D trên `375×812` (`367×804`): hero + Slime + Golem + Boss1 nằm hoàn toàn trong viewport, không đè lên HUD trên (`y ≤ 132`) và hộp lệnh dưới (`y ≥ 500`).
  4. Rà soát toàn bộ `@media (max-width: 480px)` trong `css/battle.css`: đảm bảo mọi chữ đọc được `≥ 14px`, mọi nút bấm `≥ 44px` (`min-height: 44px`), không tràn ngang (`scrollWidth <= 375`), áp dụng cho hộp câu hỏi, menu skill, HUD hero, bảng HP quái, dodge panel, feedback, cut-in và màn kết quả.
- **Số đo chiếu 3D→2D mục tiêu ở `375×812` (canvas `367×804`, `aspect = 0.4565`)**:
  - `Hero`: `x = 31..98`, `y = 287..429` (cao `142px`)
  - `Slime`: `x = 217..317`, `y = 329..413` (cao `84px`)
  - `Golem`: `x = 212..326`, `y = 288..410` (cao `122px`)
  - `Boss1`: `x = 177..358`, `y = 260..417` (cao `157px`)
  - HUD trên (`#kr-enemy-hud` trái + `#kr-player-hud` phải): `y = 36..128` (cách đỉnh Boss1 `132px`)
  - Hộp lệnh dưới (menu skill / câu hỏi / dodge / kết quả): cao `~235–265px` → mép trên `y ≈ 533–563` (cách chân Hero `≥ 104px`)
  - Độ rộng hộp lệnh: `355px` trong `367px` (`scrollWidth = 375 <= innerWidth = 375`), cỡ chữ tối thiểu `14px`, nút bấm tối thiểu `44px`.
- **Lựa chọn an toàn**: Nội suy camera theo `aspect` thay vì bước nhảy cứng để tablet/split-screen không bị giật khung; giữ nguyên 100% camera ngang mặc định khi `aspect >= 1.15`.
- **Kết quả**: Commit `efc1f79`, 99 / 99 PASS.

### TASK 5 — Hiệu năng (đo 10 giây, log `'perf'`, gộp geometry cỏ/hoa)
- **Kế hoạch**:
  1. Thêm bộ đo thuần `createPerfMeter({ label, windowSec = 10, lowFpsThreshold = 50, onReport, onLowFps })` trong `js/three-d/arena-math.js` + test TDD trong `tests/arena.test.js`.
  2. Gộp toàn bộ geometry tĩnh cỏ/hoa/đá nhỏ bằng `mergeGeometries` từ `vendor/three/addons/utils/BufferGeometryUtils.js`:
     - Sân đấu (`js/three-d/arena.js`): 72 mesh cỏ/hoa/đá → 8 mesh gộp (**giảm 64 draw calls, -89%**).
     - Làng 3D (`js/world/actors.js`): 20 mesh cỏ/hoa → 5 mesh gộp (**giảm 15 draw calls, -75%**).
  3. Gắn `createPerfMeter` 10 giây vào vòng `rAF` của cả làng (`js/world/scene.js`, log `'perf village: ...'`) và trận 3D (`js/three-d/arena.js`, reset khi đổi quái, log `'perf battle(slime|golem|boss1): ...'`). Nếu trung bình 10 giây `< 50 FPS`: hạ `pixelRatio` về `min(dpr, 1.0)` (luôn giữ trần `<= 1.5`), tắt đèn phụ `fill` (`fill.visible = false`, shadowMap luôn tắt), và ở làng giảm đom đóm + tắt mây.
- **Số đo trước/sau (draw calls & ngưỡng bảo vệ)**:
  - Trước: sân đấu có 72 draw calls cho thảm cỏ/hoa/đá (`ARENA_GROUND_PROPS`); làng có 20 draw calls cho bụi cỏ/hoa; chưa có bộ đo trung bình 10 giây in `'perf'` cho trận 3D.
  - Sau: sân đấu còn 8 draw calls cho cỏ/hoa/đá (**-64 draw calls**); làng còn 5 draw calls cho cỏ/hoa (**-15 draw calls**); bộ đo 10 giây log `'perf'` kèm `avgFps`, `drawCalls`, `pixelRatio` cho cả làng lẫn 3 quái (`slime`, `golem`, `boss1`), tự động kích hoạt chế độ tiết kiệm khi `< 50 FPS`. (Lưu ý: FPS thực tế phụ thuộc GPU máy chạy khi Huy kiểm trực tiếp trên trình duyệt.)
- **Lựa chọn an toàn**: Gộp geometry cùng loại nguyên thuỷ và cùng vật liệu (bảo đảm khớp 100% attribute `position/normal/uv` + `dispose()` template geometry), không đụng vật liệu toon hay màu sắc hiển thị.
- **Kết quả**: Commit `4dab577`, 100 / 100 PASS.

### TASK 6 — Chuẩn bị C-lite (sau cờ `?clite=1`, mặc định TẮT)
- **Kế hoạch**:
  1. Tạo module thuần `js/battle/clite.js` (0 import DOM/Three.js, nhận `rng`):
     - `CLITE_TELEGRAPH_MS = 800` (0.8s báo hiệu hướng đánh `left` / `right`).
     - `isCliteEnabled(search)`: chỉ trả `true` khi query có `clite=1` (mặc định `false`).
     - `pickAttackDirection(rng)`, `oppositeDirection(dir)`, `normalizeDodgeKey(key)`, `judgeCliteDodge(...)`, `createCliteDodge(...)`: người chơi bấm `←` / `→` để né về hướng ngược với hướng quái đánh trong 0.8s; trả về `{ dodged, timingMs, attackDir, safeDir, playerDir, reason }`.
  2. Viết bộ test đầy đủ trong `tests/clite.test.js` (TDD: kiểm cờ `?clite=1`, chọn hướng ngẫu nhiên theo `rng`, né đúng hướng trong 0..800ms, sai hướng, quá hạn > 800ms, timing âm/NaN, idempotent khi bấm nhiều lần).
  3. Chỉ nối vào `js/battle/battle-ui.js` khi `isCliteEnabled(window.location.search)` là `true`: thay pha né phản đòn bằng panel báo hướng 0.8s + phím `←/→` (+ nút chạm cho mobile 375px), kết hợp `dodgeRing` 0.8s và hướng né 3D tương ứng. Trận thường (không có `?clite=1`) giữ nguyên 100% không đổi gì.
- **Lựa chọn an toàn**: Quy ước rõ "quái đánh từ Trái → né sang Phải (`→`), quái đánh từ Phải → né sang Trái (`←`)" kèm chỉ dẫn 繁中 trực quan trên panel, và đặt hoàn toàn sau `?clite=1` để trận thường mặc định không bị ảnh hưởng.
- **Kết quả**: Commit `ce55b38`, 104 / 104 PASS.

---

## Bảng tổng kết Commit (Day Run)

| Task | Trạng thái | Commit | File đã tạo / sửa | Test sau task |
|---|---|---|---|---|
| **TASK 1 — `arena-check.html`** | Xong | `b59c9eb` | `arena-check.html` (mới), `js/tools/arena-check.js` (mới), `js/three-d/arena-math.js`, `js/three-d/arena.js`, `tests/arena.test.js` | 95 / 95 (+1) |
| **TASK 2 — Skill 2–4 + `useSkill(n)`** | Xong | `2237600` | `js/battle/questions.js`, `js/core/tts.js`, `js/battle/battle-ui.js`, `js/main.js`, `css/battle.css`, `tests/questions.test.js` | 97 / 97 (+2) |
| **TASK 3 — Màn thắng/thua SPEC** | Xong | `b5bdc45` | `js/battle/questions.js`, `js/battle/battle-ui.js`, `js/main.js`, `css/battle.css`, `tests/questions.test.js` | 98 / 98 (+1) |
| **TASK 4 — Responsive `375×812`** | Xong | `efc1f79` | `js/three-d/arena-math.js`, `js/three-d/arena.js`, `css/battle.css`, `tests/arena.test.js` | 99 / 99 (+1) |
| **TASK 5 — Hiệu năng 10s + gộp cỏ/hoa** | Xong | `4dab577` | `js/three-d/arena-math.js`, `js/three-d/arena.js`, `js/world/actors.js`, `js/world/scene.js`, `tests/arena.test.js` | 100 / 100 (+1) |
| **TASK 6 — C-lite (`?clite=1`)** | Xong | `ce55b38` | `js/battle/clite.js` (mới), `js/battle/battle-ui.js`, `tests/clite.test.js` (mới) | 104 / 104 (+4) |

- **Tổng kết test cuối cùng**: **104 / 104 PASS** (0 fail; tăng +10 test từ baseline 94 → 104; mọi file `.js` trong `js/`, `data/`, `tests/` đều qua `node --check`).

---

## Danh sách Huy cần kiểm bằng mắt khi quay lại

Khởi động server cục bộ (`python -m http.server 8765`), mở các URL sau và kiểm Console (0 lỗi đỏ):

### 1. Trang kiểm bố cục `arena-check.html` (Task 1 & Task 4)
- **Desktop `1280×800`**:
  - Slime: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800`
  - Golem: `http://localhost:8765/arena-check.html?monster=golem&w=1280&h=800`
  - Boss 1: `http://localhost:8765/arena-check.html?monster=boss1&w=1280&h=800`
  - Chế độ câu hỏi: `http://localhost:8765/arena-check.html?monster=boss1&w=1280&h=800&mode=question`
- **Mobile `375×812`** (iframe tự kích hoạt đúng `@media (max-width: 480px)` và camera dọc):
  - Slime: `http://localhost:8765/arena-check.html?monster=slime&w=375&h=812`
  - Golem: `http://localhost:8765/arena-check.html?monster=golem&w=375&h=812`
  - Boss 1: `http://localhost:8765/arena-check.html?monster=boss1&w=375&h=812`
- **Điểm kiểm**: Bảng hiện chiều cao (m & px), tỉ lệ quái/hero trong `0.50–1.40×`, che quái `< 5%`, `scrollWidth <= innerWidth`, và nút **匯出 JSON 到 Console** in ra JSON đầy đủ (`window.__arenaCheckReport`).

### 2. Skill 2–4 & `window.__kr.useSkill(n)` (Task 2)
- Mở `http://localhost:8765/?debug=1`, vào trận (`window.__kr.openBattle('slime')`):
  - `window.__kr.useSkill(2)` → **拼字斬**: thử gõ chữ HOA + khoảng trắng thừa (ví dụ `  APPLE  `) → chấm đúng, sát thương ×2 (vẫn cap 30% maxHp); thử gõ sai → vào pha né 3s.
  - `window.__kr.useSkill(3)` → **聆聽**: nghe phát âm + nút `🔊 重聽發音`; thử ngắt giọng trong DevTools (`speechSynthesis.getVoices = () => []` hoặc tắt TTS) để kiểm khung dự phòng hiện từ tiếng Anh + toast báo.
  - `window.__kr.useSkill(4)` → **重組**: thử bấm phím `1–9`, `←/→`, `Space`, `Backspace`, `Esc`, `Enter` và click chuột để ghép câu &施法.

### 3. Màn thắng / thua (Task 3)
- Thắng trận: kiểm thứ tự `quái chết → hero victory 3D` (không bị hộp lệnh che khi đang chạy hoạt ảnh) → panel `戰鬥勝利！` hiện `hero-victory.png`, thanh XP chạy, mục `本次複習單字`, hai nút **再戰** & **回村**.
- Thua trận (cố ý trả lời sai + không né đến 0 HP): kiểm `hero defeat 3D` (không bị hộp lệnh che) → panel `戰敗` + `本次複習單字` + hai nút **再戰** & **回村**.
- Kiểm phím `←/→` chuyển chọn, `Enter` xác nhận, `Esc` về làng, và bấm **再戰** vào ngay trận mới với cùng quái.

### 4. Hiệu năng 10 giây (Task 5)
- Đứng ở làng 10 giây và ở trận 10 giây cho từng quái (`slime`, `golem`, `boss1`), mở Console xem log `perf village: avgFps=… drawCalls=…` và `perf battle(…): avgFps=… drawCalls=…`.
- Xác nhận cỏ/hoa/đá sân đấu và làng hiển thị bình thường sau khi gộp bằng `BufferGeometryUtils.mergeGeometries`.

### 5. C-lite (`?clite=1`) (Task 6)
- Mở trận thường (`http://localhost:8765/?debug=1`, KHÔNG có `clite=1`) và trả lời sai → xác nhận vẫn dùng pha né từ vựng 3s (`是 / 否`) như cũ.
- Mở `http://localhost:8765/?debug=1&clite=1`, vào trận và trả lời sai → xác nhận hiện panel báo hướng 0.8s (`左側來襲 → 快按 →` / `右側來襲 → 快按 ←`), bấm `←`/`→` né kịp thì `MISS` và hero né đúng hướng.

---

## Rủi ro / Lưu ý cần theo dõi

1. **Chưa chạy trình duyệt thật trong phiên unattended**: Toàn bộ số đo chiếu 3D→2D (`1280×800` & `375×812`) và `mergeGeometries` đã được kiểm bằng toán học + Three.js trong Node; tuy nhiên FPS thực tế 10 giây và khoảng trống pixel chính xác của font chữ trên Chrome Windows/macOS cần Huy mở `arena-check.html` xác nhận bằng mắt.
2. **Màn `375×812` với cỡ chữ `≥ 14px` trên 2 thẻ HUD trên cùng**: `#kr-enemy-hud` và `#kr-player-hud` mỗi bên rộng ~174px; với tên nhân vật/quái rất dài, `.stage-actor-name` có `text-overflow: ellipsis` nên không tràn ngang, nhưng nên kiểm thực tế xem chữ `HP 100 / 100` có xuống dòng nhẹ hay không.
3. **Nối `再戰` trong `js/main.js`**: Bấm `再戰` sẽ thoát overlay cũ (`disposeArena` + `exitBattle`) rồi gọi ngay `startBattleFlow(monsterId)` để khởi tạo trận mới sạch sẽ; cần kiểm nhanh không bị nhấp nháy canvas làng trong 1 frame giữa 2 trận.
4. **C-lite `0.8s` trên mobile chạm tay**: Cửa sổ `800ms` hơi nhanh nếu người chơi không quen; hiện giữ đúng `800ms` theo yêu cầu spec và chỉ mở khi có `?clite=1`.

---

## Sửa sau test 2

Sau đợt test bằng mắt lần 2 trên nhánh `wip/night-run`, đã sửa 4 lỗi theo đúng thứ tự (mỗi mục 1 commit, chưa push):

| # | Lỗi phát hiện | Nguyên nhân & Cách sửa | Commit | File đã sửa |
|---|---|---|---|---|
| 1 | Cap 30% HP áp cho mọi đòn nên đòn thường, 暴擊, 拼字斬×2 trên Slime 40 HP đều ra 12 | `damageFor()` trước đó áp `min(raw, ceil(0.3 * maxHp))` cho tất cả đòn (Slime 40 HP → trần 12 < base 15). Sửa: trong `js/battle/engine.js` chỉ áp cap 30% cho **拼字斬** (`skillMult > 1` hoặc `questionType === 'spell'`) khi vượt cap; đòn thường & 暴擊 giữ nguyên để `暴擊` (30) lớn hơn rõ rệt đòn thường (15). Cập nhật test trần 30% + thêm test thuần cho Slime 40 HP (`thường < 暴擊`, `拼字斬 <= 30%`). | `f80bbcd` | `js/battle/engine.js`, `tests/engine.test.js` |
| 2 | Khung **重組** cao quá, che hero (chỉ thấy đầu) ở `1280×800` | `.order-answer-tray` và `.order-bank` trước đó xuống nhiều dòng + hộp gợi ý tiếng Trung nhiều dòng khiến hộp lệnh cao ~450px. Sửa: thêm lớp `.is-order-mode`, gộp nhãn hộp Leitner vào tiêu đề, thu gọn câu tiếng Trung thành 1 dòng (`.order-zh-line`), chuyển cả khay ghép câu lẫn hàng chip thành **1 dòng cuộn ngang** (`flex-wrap: nowrap; overflow-x: auto;`) → tổng chiều cao ~254px (mép trên `y ≈ 514px`, thấp hơn đầu gối hero `y = 469px`). Thêm chế độ `mode=reorder` vào `arena-check.html` để kiểm nhanh (`arena-check.html?monster=slime&w=1280&h=800&mode=reorder`). | `0e0bfaf` | `js/battle/battle-ui.js`, `css/battle.css`, `js/tools/arena-check.js` |
| 3 | `375×812`: nhãn `P1 詞彙` đè giữa 2 bảng HP; Boss bị cắt mép phải | `.stage-meta-right` nằm trong `.stage-topbar` nên rớt xuống giữa 2 thẻ HP trên màn dọc; đồng thời model `boss1.glb` sau khi xoay `-46°` rộng ~2.50m (có cây đinh ba) nên mép phải chiếu ra `375px > 367px`. Sửa: bọc `#kr-enemy-hud` + `#kr-enemy-badges` trong `.enemy-hud-stack` để nhãn `P1 詞彙` / `弱點` luôn nằm ngay **dưới bảng HP quái**; lùi `portraitCamera` (`fov: 58, distance: 12.4, angleDeg: 14, targetX: 0.1`) để Hero (`x=44..99`) và Boss1 xoay thật (`x=176..324`) nằm trọn trong khung `367px` (+43px lề phải), đồng thời siết chặt test `375×812` trong `tests/arena.test.js`. | `6bc942b` | `js/three-d/arena-math.js`, `js/battle/battle-ui.js`, `css/battle.css`, `js/tools/arena-check.js`, `tests/arena.test.js` |
| 4 | Khung kết quả lượt: bấm `Enter` không ấn nút **下一題** | `#kr-feedback-next` không được `focus()` sau khi hiện kết quả (đặc biệt sau khi hoạt ảnh 3D kết thúc) và `handleKeyDown()` bỏ qua mọi phím khi `isResolved === true`. Sửa: tự động `focus()` vào `#kr-feedback-next` sau khi khung kết quả mở khoá (`setInputsLocked(false)` ở 3D và `renderFeedbackArea()` ở 2D) và xử lý phím `Enter` kích hoạt `#kr-feedback-next` (có guard chống bấm đúp/bấm sớm). | `e9ab6aa` | `js/battle/battle-ui.js` |

- **Kiểm nhanh bằng `arena-check.html`**:
  - 重組 desktop `1280×800`: `http://localhost:8765/arena-check.html?monster=slime&w=1280&h=800&mode=reorder`
  - Boss1 mobile `375×812`: `http://localhost:8765/arena-check.html?monster=boss1&w=375&h=812`
- **Kiểm chứng sau sửa lần 2**: `npm.cmd test` **105 / 105 PASS** (+1 test mới ở `tests/engine.test.js`, 0 fail); `node --check` qua toàn bộ **41 / 41** file `.js` trong `js/`, `data/`, `tests/`.
