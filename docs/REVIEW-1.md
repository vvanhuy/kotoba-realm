# REVIEW-1 — `git diff main..wip/task11`

- Phạm vi: Task 2, 3, 5, 6, 8, 11 và CSS refactor (36 file, khoảng 9.8k dòng).
- Ngày: 10/12/2026. Đối chiếu: `AGENTS.md`, `docs/superpowers/specs/2026-12-10-kotoba-realm-design.md`.
- Test: `npm test` bị Windows ExecutionPolicy chặn (`npm.ps1`), nên chạy thẳng `node --test tests/`: **47/47 pass, 0 fail**. Chưa chạy playwright (lần review này chỉ báo cáo).

## Kết quả theo 6 nhóm

1. **innerHTML chưa escape:** không thấy chỗ nào. Mọi chuỗi đều qua `esc()` (escape cả `"` và `'`), tên nhân vật đi qua `textContent`, `renderChibiSvg` cũng escape màu tóc/áo.
2. **Render 3D không dừng khi mở lớp phủ:** đạt ở cả 5 lớp phủ (trận đánh, 魔導書, 冒險者卡, khung thoại, 設定). `pauseWorld` tắt vòng render và tắt input. Còn một lỗ nhỏ: R13.
3. **Key localStorage:** tất cả đều có tiền tố `kr.v1.` / `kr.v1.p.<id>.`.
4. **UI tự quyết định đúng/sai, XP, sát thương:** XP và sát thương đều gọi engine. Một số luật chơi còn nằm trong UI: R10, R11, R12.
5. **Lệch design** và 6. **Bấm nhanh / bấm 2 lần:** xem bảng.

## Bảng chi tiết

| # | Mức | File:dòng | Vấn đề | Cách sửa đề xuất |
|---|---|---|---|---|
| R1 | **Cao** | [title.js:393-407](../js/screens/title.js#L393-L407) | Xoá hồ sơ 2 bước nhưng nút 「確認刪除？」 hiện đúng chỗ nút 「刪除」. Bấm đúp là xoá luôn hồ sơ, kèm attempts/cardStats/userCards, không lấy lại được. | Nút xác nhận phải là phần tử khác hoặc ở vị trí khác. Hoặc chỉ cho xác nhận sau khoảng 400ms kể từ lần bấm đầu. |
| R2 | **Cao** | [grimoire.js:483-488](../js/screens/grimoire.js#L483-L488) | Mỗi sự kiện `input` gọi `render()`, dựng lại cả ô tìm kiếm, nên phá ngang lúc đang gõ 注音/IME. Gõ tiếng Trung để tìm theo nghĩa (design mục 10 bắt buộc) sẽ hỏng. | Không dựng lại ô input, chỉ dựng lại phần kết quả. Bỏ qua khi `ev.isComposing`, xử lý ở `compositionend`. |
| R3 | Trung | [grimoire.js:513-518](../js/screens/grimoire.js#L513-L518) + [L160-163](../js/screens/grimoire.js#L160-L163) | Bấm vào thẻ thì thẻ được focus (`tabindex=0`). Sau đó nhấn Space, cả listener của thẻ lẫn của `document` đều chạy `flipCard()`, lật 2 lần nên thẻ đứng yên. Space bị hỏng sau cú bấm đầu tiên. | Thêm `ev.stopPropagation()` trong handler của thẻ, hoặc trong `handleKeyDown` bỏ qua khi `activeElement` là thẻ. |
| R4 | Trung | [profile.js:312-314](../js/core/profile.js#L312-L314), [data.js:20-24](../js/core/data.js#L20-L24) → [battle-ui.js:696](../js/battle/battle-ui.js#L696) | Khi nhập save, `userCards` chỉ được kiểm "là object". Nếu một thẻ thiếu `word` dạng chuỗi thì `c.word.toLowerCase()` ném lỗi khi trả lời sai. Lúc đó `isResolved` đã là true nên không còn nút 「下一題」, trận đánh bị kẹt. | Kiểm `id`, `word`, `zh` là chuỗi không rỗng khi nhập và khi `loadUserCards`, lọc bỏ thẻ hỏng. |
| R5 | Trung | [battle-ui.js:430-446](../js/battle/battle-ui.js#L430-L446) | Bấm đúp nút 提示 tốn 2 cuộn và nhảy thẳng lên Lv2, làm mất combo. | Khoá nút khoảng 300ms sau mỗi lần dùng. |
| R6 | Trung | [battle-ui.js:1060-1070](../js/battle/battle-ui.js#L1060-L1070) | Nút 撤退 xác nhận ngay trên chính nó, nên bấm đúp là bỏ qua bước xác nhận. | Giống R1: đổi vị trí nút xác nhận hoặc chờ một khoảng thời gian. |
| R7 | Trung | [battle-ui.js:759-769](../js/battle/battle-ui.js#L759-L769) | Bấm 「下一題」 dựng lại toàn bộ màn ngay. Cú bấm thứ 2 có thể trúng nút đáp án của câu mới (dễ xảy ra ở khổ 375px), tính là trả lời sai. Thêm nữa, `buildNextQuestion()` ở đây không có try/catch như lần gọi đầu ([L1173-1181](../js/battle/battle-ui.js#L1173-L1181)). | Bỏ qua thao tác khoảng 250ms sau mỗi lần render câu mới. Bọc `proceed` trong try/catch, lỗi thì `toast` rồi `closeOverlay('error')`. Cần kiểm lại bằng playwright. |
| R8 | Trung | [main.js:218-223](../js/main.js#L218-L223), [main.js:404-413](../js/main.js#L404-L413) | Đóng lớp phủ xong, `resumeWorld()` bật input ngay. Cú bấm thứ 2 của nút 「返回起始之村」/「結束對話」 rơi xuống canvas. Quái ở gần giữa màn hình nên có thể mở lại trận ngay. | Trong `resumeWorld` chỉ bật input sau khoảng 300ms. |
| R9 | Trung (chưa xảy ra) | [audio.js:216-240](../js/core/audio.js#L216-L240) | `unlock()` và `bgm('village')` chạy trong cùng một cú bấm. Cả hai cùng chờ manifest rồi mỗi bên tạo một `Audio`, phần tử đầu bị mất tham chiếu và lặp mãi, không dừng được. Hiện chưa lộ vì manifest bgm đều là `null`; sẽ lộ khi thêm nhạc nền. | Dùng một biến token tăng dần. Sau `await`, nếu token đã đổi hoặc `currentBgmEl` đã có thì bỏ qua. |
| R10 | Trung | [battle-ui.js:531-543](../js/battle/battle-ui.js#L531-L543) | (4) Phần thưởng boss (thêm vào `bossesDefeated`, +3 提示卷, hạng B) được tính trong UI và không có test. | Chuyển sang `progression.js` (ví dụ `applyBossClear(profile, monster)`) và viết test. |
| R11 | Thấp | [battle-ui.js:509](../js/battle/battle-ui.js#L509), [L1077](../js/battle/battle-ui.js#L1077) | (4) Luật "gợi ý Lv3 ⇒ tính sai cho Leitner" và phép so đáp án câu nghĩa/hội thoại viết thẳng trong UI. | Đưa vào `questions.js` (ví dụ `isAnswerCorrect`) và `progression`/`storage`, có test. |
| R12 | Thấp | [battle-ui.js:586](../js/battle/battle-ui.js#L586), [L709](../js/battle/battle-ui.js#L709) | (4) Số máu bị trừ hiển thị lấy từ `monster.counterDamage`, không lấy từ kết quả engine. Sẽ sai khi thêm 聽力護盾 hoặc chiêu chặn đòn. | Engine trả về `lastCounter`, UI hiển thị con số đó. |
| R13 | Thấp | [main.js:399-402](../js/main.js#L399-L402) + [battle-ui.js:184-191](../js/battle/battle-ui.js#L184-L191) | (2) `pauseWorld()` chạy trước. Nếu `openBattle` trả về `null` (id quái lạ hoặc thiếu container) thì không gọi `onEnd`, thế giới bị dừng vĩnh viễn và input bị tắt. | Nếu `openBattle(...) === null` thì gọi `resumeWorld()`. |
| R14 | Thấp | [battle-ui.js:125-130](../js/battle/battle-ui.js#L125-L130), [L338](../js/battle/battle-ui.js#L338) | Regex che từ không bắt dạng `-d`/`-ied`/phụ âm gấp đôi (ví dụ `raise` → `raised`), nên gợi ý Lv2 lộ đáp án. Gợi ý Lv1 còn hiện cả IPA, vượt design ("chữ cái đầu"). | Dùng chung bộ so khớp với `words.test`. Bỏ IPA khỏi Lv1. |
| R15 | Thấp | [engine.js:16](../js/battle/engine.js#L16) | (5) Code làm đúng công thức design `10 + 5×box`, nhưng hộp 5 là từ đã thuộc, nên từ dễ lại đánh mạnh hơn, ngược với chú thích "từ khó đánh mạnh hơn". Bản thân design mâu thuẫn. | Huy chốt: giữ nguyên, hoặc đổi thành `10 + 5×(6−box)`. Ghi quyết định vào commit. |
| R16 | Thấp | [monsters.js:14](../data/monsters.js#L14), [questions.js:44](../js/battle/questions.js#L44) | (5) Slime lấy cả chủ đề `battle` (design 6.5: làng → 城鎮). Thẻ 自創 (topic `custom`) gần như không bao giờ được hỏi trong câu nghĩa, vì luôn có ít nhất 4 thẻ khớp chủ đề. | Bỏ `battle` khỏi slime. Thêm tỉ lệ nhỏ chọn thẻ tự tạo. |
| R17 | Thấp | [main.js:435-483](../js/main.js#L435-L483), [battle-ui.js:135-149](../js/battle/battle-ui.js#L135-L149), [battle-ui.js:349-376](../js/battle/battle-ui.js#L349-L376), [status.js:148](../js/screens/status.js#L148), [grimoire.js:368](../js/screens/grimoire.js#L368), [grimoire.js:609](../js/screens/grimoire.js#L609) | Chuỗi UI viết thẳng, không gom vào `TEXT` (vi phạm AGENTS.md). Grimoire còn nhãn tiếng Anh `B1`/`NEW`. | Gom vào `TEXT`. Đổi `NEW` → 「新」, `B` → 「盒」. |
| R18 | Thấp | [battle-ui.js:78](../js/battle/battle-ui.js#L78), [grimoire.js:38](../js/screens/grimoire.js#L38), [status.js:36](../js/screens/status.js#L36), [title.js:62](../js/screens/title.js#L62), [title.js:23](../js/screens/title.js#L23) | (5) Thuật ngữ không thống nhất: 熟練度盒 / 熟練盒 / 盒; 冒險公會 / 冒險者公會. Câu 「請於右側建立」 sai ở 375px vì khi đó bố cục xếp dọc. | Thống nhất một từ cho mỗi khái niệm. Đổi 「右側」 → 「下方／旁邊」. |
| R19 | Thấp | [profile.js:101](../js/core/profile.js#L101), [profile.js:321-322](../js/core/profile.js#L321-L322) | `id` khi nhập save là chuỗi bất kỳ: trùng id thì ghi đè hồ sơ cũ không hỏi; `__proto__` làm hồ sơ biến mất. | Kiểm bằng regex `^p_[a-z0-9_]+$`. Trùng id thì hỏi lại hoặc cấp id mới. |
| R20 | Thấp | [storage.js:29-37](../js/core/storage.js#L29-L37) | `save()` lỗi (hết bộ nhớ) thì bỏ qua im lặng. `config.TEXT.storageError` có sẵn mà chưa dùng ở đâu. | Hiện `toast(storageError)` khi `save` trả về false. |
| R21 | Thấp | [title.js:214](../js/screens/title.js#L214), [main.js:145](../js/main.js#L145), [status.js:141](../js/screens/status.js#L141) | (1) Phòng thủ thêm: `xp`/`hintScrolls` chèn vào innerHTML không qua `esc()`. `listProfiles` không kiểm kiểu, chỉ rủi ro khi chính localStorage bị sửa tay. | Dùng `Number(x) \|\| 0` hoặc `esc()`. |
| R22 | Thấp | [grimoire.js:87-99](../js/screens/grimoire.js#L87-L99) | Mỗi lần render gọi `getCardStat` khoảng 120 lần, mỗi lần parse lại toàn bộ cardStats. | Nạp map một lần cho mỗi lần render. |
| R23 | Thấp | [hud.css:343](../css/hud.css#L343) | Thanh trượt âm lượng cao 36px, dưới mức 44px theo design mục 12. | Đặt `min-height: 44px`. |
| R24 | Thấp | design mục 5.2 | Lên cấp/hạng chưa có lễ tân chúc mừng, mới chỉ có banner ở màn kết quả. | Làm ở task AI/lễ tân, nhớ có câu dự phòng. |

## Việc cần quyết định / ưu tiên

- **Huy quyết định:** R15 — công thức sát thương nên giữ nguyên hay đảo lại.
- **Nên sửa trước khi gộp vào `main`:** R1, R2 (mức Cao) và R3 (phím Space trong 魔導書).
