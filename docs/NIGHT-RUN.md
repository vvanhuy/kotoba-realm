# Night Run Report — 言靈之境 Kotoba Realm

- **Branch**: `wip/night-run`
- **Base commit**: `dde831e`
- **Final test suite**: **92 / 92 PASS** (tăng +9 test mới từ 83 → 92; 0 fail; mọi file JS đã sửa đều qua `node --check`)
- **Chính sách tuân thủ**: Không Playwright, không python server, không `npm install`/`npx`, không tải mạng, không `git push`, không đổi công thức sát thương/XP/Leitner (ngoại trừ hệ số ×2 của `拼字斬` nhân sau cùng & giữ cap 30% maxHp theo yêu cầu Task 4).

---

## Tổng kết theo Task (đúng thứ tự ưu tiên 1 → 3 → 2 → 6 → 5 → 4)

| Task | Trạng thái | Commit | File đã tạo / sửa | Số test sau task |
|---|---|---|---|---|
| **TASK 1 — B-UI** (Giao diện trận DQ + tokens) | Xong | `62cedd3` | `css/ui-tokens.css` (mới), `index.html`, `css/battle.css`, `js/battle/battle-ui.js` | 83 / 83 |
| **TASK 3 — B6** (Boss GLB + Slime GLB + Golem 3D code) | Xong | `6fb4b16` | `js/three-d/arena-math.js`, `js/three-d/arena.js`, `js/main.js`, `js/battle/battle-ui.js`, `tests/arena.test.js` | 86 / 86 (+3) |
| **TASK 2 — B5** (Cut-in khi 暴擊) | Xong | `e3e52a1` | `js/three-d/arena-math.js`, `js/battle/battle-ui.js`, `css/battle.css`, `tests/arena.test.js` | 87 / 87 (+1) |
| **TASK 6 — Dọn sân + 3 nghề** | Xong | `68a0f47` | `js/three-d/arena-math.js`, `js/three-d/arena.js`, `js/battle/battle-ui.js`, `tests/arena.test.js` | 89 / 89 (+2) |
| **TASK 5 — Làm đẹp làng 3D (Genshin)** | Xong | `ad62255` | `js/world/actors.js`, `js/world/scene.js` | 89 / 89 |
| **TASK 4 — B4** (Menu chọn skill 2 cột) | Xong | `389e432` | `js/battle/engine.js`, `js/battle/questions.js`, `js/battle/battle-ui.js`, `css/battle.css`, `tests/engine.test.js`, `tests/questions.test.js` | 92 / 92 (+3) |

### Ghi chú về assert test cũ được sửa có chủ đích
- `tests/arena.test.js` (test `buildTurnSequence produces ordered step arrays...`, commit `e3e52a1`): cập nhật 2 assert của nhánh `['hit', 'crit']` (full motion và reduced motion) để có bước `'cutIn'` đứng trước `'heroCast'` theo đúng yêu cầu TASK 2 (`Thêm bước 'cutIn' vào buildTurnSequence + test`). Không xoá test cũ nào.

---

## Danh sách Huy cần kiểm bằng mắt khi thức dậy

Vì đợt chạy đêm không mở trình duyệt/Playwright, Huy vui lòng chạy `python -m http.server 8765` → mở `http://localhost:8765/?debug=1` và kiểm trực tiếp các điểm sau ở **1280×800** và **375×812** (kiểm `scrollWidth <= innerWidth` + 0 lỗi đỏ Console):

1. **TASK 1 (B-UI)**:
   - Khung 3D chiếm gần trọn màn hình desktop; hộp lệnh/câu hỏi nằm **góc trái dưới** (~40–42% chiều rộng), lưới đáp án **2×2**, cỡ chữ ≥ 20px (≥ 17px ở 375px), con trỏ `▶` vàng-teal nhấp nháy nhẹ ở dòng đang chọn, nền teal mờ + viền phát sáng teal.
   - 4 góc vàng nhỏ (`::before`/`::after`) hiển thị sắc nét trên các panel DQ (câu hỏi, HUD hero, panel né 是/否, màn kết quả).
   - HUD hero nằm **góc phải dưới** (chân dung `hero-portrait.png`, tên, Lv, thanh HP xanh lá, thanh MP 4 nấc xanh dương). Ở **375px**, hộp câu hỏi full đáy và HUD hero thu gọn lên góc phải trên, không chồng lên thẻ quái góc trái trên.
   - Khi đang bắn phép / phản đòn: hộp câu hỏi ẩn đi, dòng tường thuật trắng viền đen hiện ở giữa-dưới sân (`「<tên> 的火球！」`, `「<quái> 受到 N 點傷害！」`, `「閃避成功！」`…).
   - Màn kết quả thắng: hiện `hero-victory.png`, chữ `戰鬥勝利！` font serif, thanh XP chạy mượt.
   - Chế độ 2D fallback (thử ngắt WebGL hoặc test không VRM): bố cục 16:9 xếp dọc vẫn hoạt động sạch.
2. **TASK 2 (B5 Cut-in)**:
   - **Điều kiện ra bạo kích (`crit`) chính xác** (theo `js/battle/engine.js` & `js/battle/battle-ui.js`):
     1. **Trả lời đúng** (`correct === true`).
     2. **Kỹ năng có giới hạn thời gian** (`limitMs > 0`): chỉ áp dụng cho **火球 (`meaning`)** và **聆聽 (`listen`)** với `limitMs = 8000 ms` (Slime, Golem, Boss P1 & P2). Các kỹ năng không bấm giờ (**拼字斬 `spell`**, **重組 `order`**, **Boss P3 對話 `talk`**) có `limitMs = 0` nên không tự ra bạo kích.
     3. **Thời gian trả lời nằm trong 40% đầu** (`0 <= elapsedMs <= limitMs * 0.4` = **≤ 3.2 giây** tính từ lúc hiện câu hỏi, khi huy hiệu `⚡ 暴擊時機` còn sáng; lưu ý có `NEW_QUESTION_GUARD_MS = 280 ms` nên cửa sổ bấm thực tế là `0.28s – 3.2s`).
     4. Khi đạt cả 3 điều kiện: `engine.answer()` đẩy `'crit'` vào `events` (sát thương ×2 trước cap `ceil(30% maxHp)`), `buildTurnSequence()` chèn bước `'cutIn'` trước `'heroCast'` → `hero-cutin.png` trượt từ trái vào cùng dải chéo teal-vàng + chữ `「言靈 · 暴擊」` (~0.6s) rồi mới bắn cầu phép vàng, loé trắng, rung camera và hiện chữ `暴擊！`. Tổng lượt < 1.9s.
   - **Cách test nhanh với `?debug=1`**: mở `http://localhost:8765/?debug=1`, vào trận và gọi `window.__kr.forceCrit()` trong Console:
     - Đang ở câu hỏi chưa trả lời: tự động chấm đúng với `elapsedMs = 0` để kích hoạt ngay Cut-in B5 (`{ triggered: true, armed: false }`).
     - Đang ở menu chọn skill / màn kết quả lượt / ngoài làng (hoặc truyền `window.__kr.forceCrit({ armOnly: true })`): bật cờ cho lượt trả lời đúng tiếp theo chắc chắn ra bạo kích + Cut-in (kể cả khi trả lời chậm hoặc dùng skill không bấm giờ). Hàm `forceCrit()` **chỉ tồn tại khi `?debug=1`**.
   - Bật `prefers-reduced-motion: reduce` trong DevTools: cut-in hiện tĩnh 0.3s, không trượt, con trỏ không nhấp nháy, thanh XP không chuyển động.
3. **TASK 3 (B6 Boss + Slime GLB + Golem 3D)**:
   - Mở trận `boss1` (`window.__kr.openBattle('boss1')`): kiểm kích thước Demon ≈ 1.2× hero, đứng chạm đất không lơ lửng/lún, mặt quay đúng về phía hero, màu đỏ đã ngả tím sẫm (`#5a2a7a`). Kiểm animation `Idle`, `Weapon` (attack), `HitReact`, `Duck` (né), `Wave` (Phase 3), `Death`.
   - Mở trận `slime`: kiểm `slime.glb` đã đổi sang xanh dương `#38bdf8`, hướng mặt nhìn về hero và clip `Bite_Front` / `HitRecieve` / `Death`. (Nếu thấy orientation/màu của `slime.glb` chưa đẹp bằng slime procedural cũ, chỉ cần bỏ `slime` khỏi `preloadBattleModels()` để quay về procedural ngay.)
   - Mở trận `golem`: kiểm hình khối đá low-poly + mắt & rune ngực phát sáng teal, idle bồng bềnh nhẹ, bị đánh các khối tách ra ~0.15s rồi ráp lại, tấn công vung tay, chết các khối rơi tản ra & mờ dần.
4. **TASK 6 (Dọn sân + 3 nghề)**:
   - Sân đấu không còn tảng đá xám dính bên chân trái hero (đã gỡ tảng đá tại `[-5.8, -4.6]` nằm lệch 2.87° ngay trên tia nhìn camera→chân trái hero).
   - Nửa dưới khung có cỏ/hoa/đá nhỏ low-poly rải đều, không che hero, quái hay vòng né đỏ.
   - Thử tạo/đổi 3 hồ sơ nghề **劍士 / 法師 / 弓手**: kiểm vị trí & góc xoay của kiếm / sách phép phát sáng / cung gắn trên xương `rightHand` (VRM bone orientation có thể cần tinh chỉnh nhỏ về góc xoay cầm tay), và kiểm cầu phép B2 xuất phát từ đầu vũ khí.
5. **TASK 5 (Làng 3D Genshin)**:
   - Bầu trời gradient + mây trôi chậm + sương ấm + ánh nắng chiều + fill light.
   - Đom đóm/phấn phép teal-vàng (`THREE.Points`, 220 hạt) bay nhẹ; tắt hoàn toàn khi `prefers-reduced-motion`.
   - Mở Console kiểm log `'village fps'` (before/after) và xác nhận khi mở chiến đấu / 魔導書 / 冒險者卡 thì vòng render làng dừng hẳn.
6. **TASK 4 (B4 Menu chọn skill)**:
   - Trước mỗi lượt (trừ Phase 3 hội thoại của Boss): menu 2 cột `火球` / `拼字斬` / `聆聽` / `重組`, điều khiển mượt bằng `↑↓←→` / `1–4` + `Enter`.
   - `拼字斬`: gõ chữ thường/HOA/khoảng trắng hai đầu đều chấm đúng, sát thương gấp đôi công thức cũ (vẫn cap 30% maxHp).
   - `聆聽`: tự đọc TTS tiếng Anh + nút `🔊 重聽發音` + chọn 1 trong 4 nghĩa tiếng Trung.
   - `重組`: dùng lại dạng xếp câu (có nhãn `弱點` khi gặp Golem / Boss P2).

---

## Rủi ro / Nghi ngờ cần lưu ý

1. **Góc xoay vũ khí trên xương `rightHand` của `hero.vrm` (Task 6)**:
   - Vì không chạy trình duyệt để ngắm trực tiếp trục local bone `rightHand` của `AvatarSample_R` (`hero.vrm`), góc xoay mặc định của kiếm (`swordGroup.rotation.set(Math.PI/2 - 0.18, 0, 0)`), sách phép, và cung có thể hơi lệch hướng cầm tay thực tế 45°–90°. Nếu lệch, chỉ cần chỉnh `rotation`/`position` trong `buildHeroWeapon()` ở `js/three-d/arena.js`.
2. **Hướng mặt & độ cao của `boss1.glb` / `slime.glb` (Task 3)**:
   - Đã tự động đo `Box3` để đặt chân chạm `y = 0` và scale theo `1.2× hero` / `slimeScale`, và Quaternius chuẩn quay mặt `+Z` khớp `monsterAnchor.rotation.y`. Tuy nhiên nên kiểm bằng mắt trong trận thực tế xem khi `boss1` phát clip `Weapon`/`Death` có bị cắt khung hay lệch tâm không.
3. **Vòng lặp ambient của làng 3D (Task 5)**:
   - Trước Task 5, `js/world/scene.js` chỉ render khi người chơi di chuyển (render-on-demand). Để mây trôi và đom đóm bay nhẹ, vòng `rAF` nay chạy liên tục khi đứng yên ở làng (trừ khi `prefers-reduced-motion` hoặc mở overlay thì `pauseWorld()` dừng 100%). Có bộ đo `'village fps'` tự động cắt bớt hạt và ẩn mây nếu tụt > 20%.
4. **File tài sản chưa commit sẵn có từ trước đêm chạy**:
   - Trước khi night-run bắt đầu, working tree đã có sẵn thay đổi chưa stage của Huy: `CREDITS.md` (đã ghi sẵn Quaternius), `assets/art/hero-cutin.png`, `assets/art/hero-portrait.png`, và thư mục untracked `assets/models/monsters/` (`boss1.glb`, `slime.glb`). Đợt chạy đêm cố tình **không** tự `git add` các file tài sản này để Huy tự kiểm và commit riêng.
5. **Tương tác `拼字斬` + thời gian**:
   - `拼字斬` để không giới hạn thời gian (`currentTimeLimitMs = 0`) giống `重組` để người chơi gõ chính tả thoải mái trên di động 375px; `火球` và `聆聽` giữ đồng hồ `⚡ 暴擊時機` như cũ. Nếu Huy muốn `拼字斬` cũng có đồng hồ 暴擊 thì chỉ cần thêm `'spell'` vào điều kiện `currentTimeLimitMs` trong `buildNextQuestion()`.

---

## Sửa sau test

Sau khi test trực quan bằng mắt trên nhánh `wip/night-run`, đã sửa lần lượt 6 mục theo thứ tự (mỗi mục 1 commit, chưa push):

| # | Lỗi phát hiện | Nguyên nhân & Cách sửa | Commit | File đã sửa |
|---|---|---|---|---|
| 1 | **[NGHIÊM TRỌNG]** `slime.glb` và `boss1.glb` gần như vô hình (boss chỉ vài pixel) | Rig Quaternius đặt `CharacterArmature` / mesh `scale = [100, 100, 100]`; gọi `Box3.setFromObject(model)` trước `updateMatrixWorld(true)` khiến `SkinnedMesh` ở bind pose trả bbox phình ~100× (`slime ~219.5m`, `boss1 ~163.2m` → `scale ~0.005–0.014`). Sửa: gọi `model.updateMatrixWorld(true)` + reset `SkinnedMesh.boundingBox = null` + đo `Box3.setFromObject(model, true)` (chuẩn hoá `slime = 0.6× hero ≈ 1.12m`, `boss1 = 1.2× hero ≈ 2.23m`); log bbox raw & final ra console; thêm hàm thuần `computeSafeModelScale(rawHeight, targetHeight)` chặn khoảng `[0.05, 20]` và `console.warn` nếu vượt khoảng (+1 test). | `3664ec6` | `js/three-d/arena-math.js`, `js/three-d/arena.js`, `tests/arena.test.js` |
| 2 | Quái quá gần camera, chân bị HUD hero góc phải dưới che ở 1280×800 | Dời `ARENA_CONFIG.monster` từ `(1.5, 0, -0.25)` ra xa & lệch trái thành `(0.8, 0, -2.2)`, `facingY = -46°`. Toàn thân Slime, Golem và Boss1 (kể cả cây đinh ba) nằm trọn vùng giữa hero và bảng HP quái, không đè lên bất kỳ panel HUD nào ở 1280×800 (+1 test chiếu 3D→2D). | `53821b0` | `js/three-d/arena-math.js`, `tests/arena.test.js` |
| 3 | `.battle-command-box` hiện thanh cuộn dư ~2px do góc trang trí | `.kr-dq-panel::after` có `inset: -1.5px` kết hợp `overflow-y: auto` trên `.battle-command-box` tạo overflow giả ~2px. Sửa: đưa `.kr-dq-panel::after` vào trong khung (`inset: 0`) và đổi `.battle-command-box` sang `overflow: visible` (gỡ `max-height` cắt khung) để không có thanh cuộn và không cắt nội dung. | `0c565aa` | `css/ui-tokens.css`, `css/battle.css` |
| 4 | Khi hiện kết quả (`施法成功` + `下一題`), khung lệnh phình cao che nửa người hero | `renderFeedbackArea()` trước đó không ẩn `#kr-battle-question-area` và `#kr-battle-hints` nên chồng cả câu hỏi lẫn kết quả. Sửa: ẩn câu hỏi & gợi ý khi hiện kết quả, thu gọn padding/font thẻ kết quả trong chế độ 3D, đồng thời tinh chỉnh camera (`distance: 6.05`, `targetY: 0.94`) để hero luôn lộ rõ từ đầu tới đầu gối (`head y=212`, `knee y=469` so với mép trên khung lệnh `y ≥ 503–583` ở 1280×800) (+assert kiểm tra trong `tests/arena.test.js`). | `49dabd4` | `js/three-d/arena-math.js`, `js/battle/battle-ui.js`, `css/battle.css`, `tests/arena.test.js` |
| 5 | Đom đóm ở làng là ô vuông như giấy vụn; log `'village fps'` in object khó đọc | `PointsMaterial` thiếu texture tròn nên render `GL_POINTS` hình vuông. Sửa: tạo sprite tròn mờ viền bằng `CanvasTexture` radial gradient + `AdditiveBlending` (có `dispose()`), giảm kích thước (`size: 0.15`, `opacity: 0.62`) và giảm số lượng ban ngày (`220 → 84`). Đổi log sang chuỗi số đọc trực tiếp: `village fps: before=… after=… drop=…%`. | `c84720e` | `js/world/scene.js` |
| 6 | Cut-in B5 chưa ghi rõ điều kiện ra bạo kích và thiếu hàm debug để test nhanh | Ghi chi tiết điều kiện ra bạo kích vào mục TASK 2 phía trên (`correct && limitMs > 0 && elapsedMs <= limitMs * 0.4`, áp dụng cho `火球`/`聆聽` trong 3.2s đầu) và thêm `window.__kr.forceCrit()` (chỉ kích hoạt khi `?debug=1`). | `9ea0f42` | `js/battle/battle-ui.js`, `js/main.js`, `docs/NIGHT-RUN.md` |

- **Kiểm chứng sau sửa**: `npm.cmd test` **94 / 94 PASS** (+2 test mới ở `tests/arena.test.js`), toàn bộ file `.js` trong `js/`, `data/`, `tests/` đều qua `node --check` với 0 lỗi.
