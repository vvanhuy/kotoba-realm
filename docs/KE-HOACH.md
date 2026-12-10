# KẾ HOẠCH — 言靈之境 (làm một mình) · 10/12 → 17/12/2026

> Ngân sách ~2 giờ/ngày, cuối tuần cố gắng 3 giờ → tổng ≈ 16 giờ.
> Tài liệu: `CLAUDE.md` · design `docs/superpowers/specs/2026-12-10-kotoba-realm-design.md` · plan `docs/superpowers/plans/2026-12-10-kotoba-realm.md`.

---

## 0. Đã chốt với thầy (10/12)

- Làm một mình ✅. Chỉ chấm **demo web**; **không cần** PDF, slide, AI-LOG.
- Nộp: **link web hoặc USB** đều được → nộp **link GitHub Pages** là chính, mang **USB** làm dự phòng (Task 11).
- Việc còn lại hôm nay: tải vào dự án (cần VPN) `opencode/english-2000-data.js` → `data/`; `llm-tutorial.html`, `opencode/english-tutor.html` → `ref/`; tạo repo GitHub, chép `CLAUDE.md` + `docs/`, commit đầu.
- Repo: để **public** cho đơn giản (GitHub Pages miễn phí). Muốn private thì cần GitHub Pro (có trong Student Developer Pack).

---

## 1. Chia việc giữa 2 gói AI

| Loại việc | Viết bằng | Review bằng |
|---|---|---|
| Giao diện, màn hình, 3D (Task 1, 2, 5, 6, 8) | Antigravity · Gemini 4 Hydrogen/Carbon | Claude (Claude Code hoặc Opus 5.5 trong Antigravity) |
| Logic khó, AI, boss (Task 3, 4, 7, 9) | Claude Code · Opus/Sonnet 5.5 | Gemini |
| Đặc tả, sửa plan | Claude (claude.ai, Project này) | Bạn đọc lại |

- Mỗi lúc **chỉ một agent** sửa code. Xong task → commit → đổi sang công cụ kia để review diff.
- Bấm **View Usage** trong Antigravity để xem Claude trong Antigravity tính vào gói nào, trước khi dùng nhiều.
- Tránh **Orchestrator** (nhiều agent cùng lúc) trừ khi thật cần, vì tốn hạn mức.

**Prompt mở đầu mỗi task (dán cho agent):**
```
Đọc CLAUDE.md. Làm Task <N> trong docs/superpowers/plans/2026-12-10-kotoba-realm.md bằng superpowers:executing-plans.
Chỉ làm Task <N>, chỉ sửa file trong mục Files. Logic: test trước. Giao diện: kiểm playwright 375 và 1280.
Kết thúc: dán output npm test + ảnh + console, rồi commit.
```
**Prompt review chéo:**
```
Review diff của commit vừa rồi so với design doc và CLAUDE.md. Chỉ báo lỗi, xếp theo mức nghiêm trọng:
1) AI quyết định kết quả ở đâu không; 2) innerHTML chưa escape; 3) render 3D không dừng khi có lớp phủ;
4) key localStorage sai tiền tố; 5) thiếu test cho trường hợp trong mục Review Focus của plan. Chưa sửa.
```

---

## 2. Lịch từng ngày

| Ngày | Việc (≈ giờ) | Xong khi |
|---|---|---|
| **T5 10/12** | Mục 0: tải file của thầy, tạo repo (0,5h) | Repo có docs + data |
| **T6 11/12** | **Task 4** trên laptop demo (0,5h) → **Task 1** (1,5h) | AI stream được trên máy demo; `npm test` PASS Task 1 |
| **T7 12/12** | **Task 2** (1,5h) + **Task 3** (1,5h) | Tạo nhân vật, xuất/nhập save; engine trận đánh có test |
| **CN 13/12** | **Task 5** (1,5h) + bắt đầu **Task 6** (1,5h) | Đánh được slime trong lớp phủ |
| **T2 14/12** | Xong **Task 6** (1h) + **Task 7** (1h) | Đi trong làng 3D, chạm quái → đánh → sai thì sư phụ giải thích |
| **T3 15/12** | **Task 8** (1h) + **Task 9** (1h) | Đủ luồng F → B; flashcard và lịch sử chạy |
| **T4 16/12** | **Task 10** (1h) + **Task 11** USB (1h); **đóng băng code 12:00**; thử link trên máy khác + thử USB tắt Wi-Fi; tập kịch bản demo 2 lần, tập mục 4b | Link Pages chạy trên máy lạ; USB chạy offline |
| **T5 17/12** | Mở sẵn link trên laptop demo (model đã cache), tắt cập nhật Windows/Chrome; mang USB; demo 5–8 phút | |

**Quy tắc cắt** (theo thứ tự, khi chậm > nửa ngày):
1. Nhiệm vụ AI hằng ngày → chỉ dùng 10 nhiệm vụ viết sẵn.
2. 聽力護盾 → bỏ.
3. Nhạc nền → chỉ giữ hiệu ứng Kenney.
4. Golem ngoài bản đồ → bỏ (câu xếp chữ vẫn có trong phase 2 của boss, đủ 2 loại game).
5. Thế giới 3D không kịp → làng 2D nhìn từ trên xuống bằng Canvas; trận đánh và hệ RPG giữ nguyên.

Giờ dư (vì bỏ PDF/slide): dùng làm **đệm** cho Task 6 (3D, rủi ro nhất) trước, sau đó mới tới 言靈技/聽力護盾.

**Không bao giờ cắt:** Task 11 (bản USB, vì có thể không có mạng lúc demo), Task 4 + sư phụ AI (20% điểm), 魔導書 (flashcard bắt buộc), 冒險者卡 (lịch sử bắt buộc), dự phòng khi AI lỗi.

---

## 3. Kịch bản demo 5–8 phút

1. (30s) Vấn đề: web học từ thường là "bông cải phủ socola"; ý tưởng: tiếng Anh **là** phép thuật.
2. (60s) Tạo nhân vật → làng 3D → chạm slime.
3. (90s) Trận đánh: đúng → combo, chí mạng; cố ý sai → sư phụ AI giải thích; XP theo hộp Leitner (giải thích vì sao cày từ dễ không lên cấp).
4. (45s) 魔導書 + 冒險者卡 (đáp ứng flashcard và lịch sử).
5. (60s) Boss phase 3: boss AI khiêu khích, code chấm câu đáp (nguyên tắc "AI nói, code chấm").
6. (60s) Kiến trúc: JS thuần + Three.js + wllama; đo được trên máy demo: <số liệu>; giới hạn AI: <tỉ lệ đúng trên 10 câu>.
7. (45s) Khảo sát dự án tương tự và điểm khác; dùng 2 công cụ AI thế nào, kiểm ra sao (nói miệng, không cần slide).

---

## 4. Câu thầy có thể hỏi

| Câu hỏi | Đáp ngắn |
|---|---|
| Vì sao không có đăng nhập? | Đề yêu cầu chạy trên trình duyệt; backend phải xin phép. Hồ sơ lưu localStorage + file save JSON để chuyển máy, không phải lưu mật khẩu. |
| Sao không cày từ dễ để lên cấp? | XP nhân theo hộp Leitner: hộp 1 ×2, hộp 5 ×0,1. 100 câu từ đã thuộc = 100 XP, ít hơn 10 câu từ yếu = 200 XP. |
| AI làm gì, có thể sai không? | Qwen3.5-0.8B chạy trong trình duyệt bằng wllama (WASM). AI chỉ viết lời giải thích, nhiệm vụ, câu khiêu khích; đúng/sai và sát thương do code tính. Đã đo 10 câu: <số liệu>. |
| Model chưa tải xong thì sao? | Mọi chỗ dùng AI có câu dự phòng; game chơi được không cần AI. |
| Vì sao Three.js không bị chậm khi chạy AI? | Render theo yêu cầu, dừng render khi mở lớp phủ, giới hạn pixelRatio. |
| Sát thương tính sao? | `min(base × combo × weakness × crit, 30% HP tối đa)`; có test cho từng hệ số và cho trần. |
| Chống XSS? | Chuỗi ngoài vào DOM bằng `textContent`/`esc()`; đã thử `<img src=x onerror=…>` ở tên nhân vật, thẻ tự tạo, đầu ra AI. |
| Tài nguyên lấy ở đâu? | Âm thanh Kenney (CC0), nhạc DOVA/OpenTracks (cho phép dùng trong bài tập), mô hình tự dựng bằng code; liệt kê trong CREDITS. |
| Dùng AI viết code thế nào? | Gemini (Antigravity) viết giao diện, Claude viết logic và AI; model này review code của model kia; mọi task có test. Có thể mở `git log` để chỉ từng task. |

### 4b. Chuẩn bị "giải thích 1 hàm + sửa nhỏ tại chỗ"
Giáo trình bài 12 trên server thầy yêu cầu mỗi sinh viên giải thích một hàm trong 2 phút rồi sửa code nhỏ ngay tại chỗ. Chọn 3 hàm ngắn, tự đọc kỹ và tập sửa trước 16/12 (thầy chỉ chấm demo, nên phần hỏi–sửa tại chỗ càng quan trọng):

| Hàm | File | Tập sửa thử |
|---|---|---|
| `xpFor` | `js/core/progression.js` | Đổi hộp 1 từ ×2 thành ×3 → chạy `npm test`, xem test nào đỏ, giải thích vì sao |
| `damageFor` | `js/battle/engine.js` | Đổi trần 30% thành 50% |
| `stripThinking` | `js/ai/prompts.js` | Giải thích vì sao phải xử lý trường hợp thẻ `<think>` chưa đóng khi đang stream |

---

## 5. Nộp bài

- **Link:** `https://<user>.github.io/kotoba-realm/` — gửi thầy trước buổi demo; thử ẩn danh trên máy khác.
- **USB:** `言靈之境/` (kèm `models/`), `啟動遊戲.bat`, `start.command`, `說明.txt`. Tổng ~550 MB, USB 1 GB là đủ.
- Không cần AI-LOG, nhưng commit rõ ràng (`feat(battle): …`) để trả lời được "phần này làm thế nào".
