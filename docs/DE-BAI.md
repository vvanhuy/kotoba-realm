# TỔNG HỢP ĐỀ BÀI: PROJECT CUỐI KÌ – WEB PROGRAMMING (1151 Web 程式設計)

> Tài liệu này tổng hợp từ trang đề chính thức của thầy, để dán vào Claude chat trong Project lập trình web.
> Nguồn gốc: http://140.138.155.226/~yien/webprog/2026web/course1119/opencode/project-description.html
> Tiêu đề trang: 期末專題｜整合英文學習環境 · 元智大學資訊工程學系 · 2026/11
> Lưu ý của chính trang đề: phần điểm số và hạn nộp là "đề xuất", **thông báo của thầy trên lớp mới là chính thức**.

---

## 1. Đề bài một câu

Làm **một website học tiếng Anh chạy trực tiếp trên trình duyệt**, trong đó người học: (1) học từ bằng flashcard, (2) chơi mini game tiếng Anh, (3) dùng **AI chạy ngay trên trình duyệt** để ra đề / hội thoại / giải thích câu sai / gợi ý học, và (4) xem lịch sử học tập.

**Yêu cầu cốt lõi (nhấn mạnh trong đề):** game và AI đều phải phục vụ nội dung **từ vựng / hội thoại / ngữ pháp**. Không được là các công cụ rời rạc hay chỉ để khoe kĩ thuật.

Lý do thầy chọn chủ đề: bao phủ hầu hết kĩ năng web cốt lõi (giao diện tương tác, xử lý sự kiện, trạng thái game, lưu dữ liệu, AI trên trình duyệt) và dễ demo, dễ chấm.

---

## 2. Mốc thời gian (hôm nay là 2026-12-04)

| Mốc | Ngày | Nội dung cần có |
|---|---|---|
| **Demo lần 1** | **Thứ Năm 10/12/2026** | Web chạy được; flashcard thao tác được; **ít nhất 1 game chơi được**; **AI có bản sơ khai hiển thị được kết quả**; nói rõ kế hoạch tiếp theo |
| **Demo cuối** | **Thứ Năm 17/12/2026** | Trình diễn đầy đủ (flashcard + mini game + AI + lịch sử học) và thuyết trình **5–8 phút**: ý tưởng, kiến trúc, chức năng, cách tích hợp AI, khó khăn và bài học |
| Nộp báo cáo | Trước buổi demo cuối | **PDF** (ý tưởng, kiến trúc hệ thống, chức năng, tích hợp AI và giới hạn, khó khăn và cảm nhận) |
| Nộp source code | Theo thông báo của thầy | Dự án chạy được, kèm hướng dẫn ngắn; nộp qua **GitHub** hoặc **file nén** |
| Video demo | Tùy chọn | Dùng cho kiểm tra lại / học bù, theo thông báo của thầy |

Nhóm tối đa **3 người**. Đề gợi ý từ tháng 11 nên đã lập nhóm, chốt đề tài, làm sẵn khung web.

---

## 3. Yêu cầu bắt buộc (mỗi nhóm đều phải có)

1. **Hệ thống flashcard từ vựng:** thêm thẻ, duyệt thẻ, lật thẻ. Mỗi thẻ tối thiểu có: **từ tiếng Anh, phát âm, nghĩa tiếng Trung**.
2. **Mini game tiếng Anh: ít nhất 2 loại.** Mỗi loại phải gắn với từ vựng, hội thoại hoặc ngữ pháp. Làm nhiều hơn 2 loại sẽ được phản ánh ở mục "sáng tạo và độ hoàn thiện".
3. **AI chạy trên trình duyệt: ít nhất 1 chức năng** (ra đề, hội thoại, giải thích câu sai, hoặc gợi ý học). Phải **gắn vào quy trình học**, không được "nhét thêm một khung chat".
4. **Lịch sử học tập:** xem được kết quả làm bài, tiến độ hoặc thống kê cơ bản (lưu bằng `localStorage` hoặc tương tự).
5. **Giao diện và chất lượng:** gọn, dễ dùng, **RWD (dùng được trên điện thoại)**, có xử lý lỗi cơ bản.

### Phần nâng cao / cộng điểm (tự chọn, càng nhiều và càng hoàn chỉnh càng tốt)
- 3 loại game trở lên, hoặc một game kết hợp từ 2 chủ đề trở lên
- AI hội thoại theo tình huống (Roleplay); AI chấm câu / bài luận
- AI tự ra bài ôn từ các câu sai; gợi ý học cá nhân hóa
- Dùng offline (cache model), bảng xếp hạng, giao diện đa ngôn ngữ
- Trực quan hóa dữ liệu (biểu đồ cột, thanh tiến độ, báo cáo học)
- Dùng framework (React / Vue) hoặc backend (trong phạm vi lớp cho phép)

### Quy định kĩ thuật
- Sản phẩm phải **chạy trực tiếp trên trình duyệt** (website tĩnh, hoặc framework/backend được cho phép).
- AI theo nguyên tắc **chạy phía trình duyệt** (WebGPU / WASM hoặc API có sẵn trong trình duyệt).
- Nếu dùng **cloud API cần key** (như OpenAI): **phải xin thầy đồng ý trước** và nêu rõ luồng dữ liệu trong báo cáo.
- Code phải đọc được, chạy được, kèm hướng dẫn sử dụng ngắn.

---

## 4. Tiêu chí chấm (đề xuất; tổng 100%)

| Hạng mục | Tỉ trọng | Mức "Xuất sắc" |
|---|---|---|
| **Chức năng hoàn chỉnh** | **35%** | Mọi chức năng bắt buộc xong, chạy ổn định, xử lí tốt các trường hợp biên |
| **Tích hợp & ứng dụng AI** | **20%** | AI hữu ích, tích hợp tự nhiên, thiết kế prompt tốt, **nêu được giới hạn** |
| **Demo & thuyết trình** | **20%** | Trình bày mượt, giải thích rõ, trả lời được câu hỏi, **phản biện được các đánh đổi** |
| **UI/UX & dễ dùng** | **15%** | Bố cục rõ, thao tác trực quan, RWD tốt, phản hồi rõ ràng |
| **Sáng tạo & độ hoàn thiện** | **10%** | Nhiều game, có ý tưởng riêng, độ khó kĩ thuật cao, hoàn thiện tốt |

Mức thấp: chức năng thiếu nhiều / AI chỉ gắn bề mặt (không giúp ích cho việc học) / giao diện rối, trên điện thoại khó dùng / demo không chuẩn bị.

---

## 5. Phân nhóm và phân công

Tối đa 3 người. Gợi ý chia 4 vai:
- **Giao diện & tương tác:** UI/UX, RWD, luồng trang, component
- **Logic game & ngân hàng câu hỏi:** code các game, cân bằng độ khó, câu hỏi, âm thanh
- **Tích hợp AI:** tải model, thiết kế prompt, streaming output, xử lí lỗi
- **Dữ liệu & kiểm thử:** lịch sử học, thống kê, nghiệm thu, viết báo cáo

Nhóm 2 người: gộp "AI" và "Dữ liệu & kiểm thử". **Nhóm 1 người: nên giảm số game nhưng giữ đủ luồng hoàn chỉnh.**

---

## 6. Danh mục game gợi ý (mỗi game phải gắn với từ vựng / hội thoại / ngữ pháp)

**Từ vựng:** Nghe âm chọn từ; Ghép/gõ chính tả; Rơi từ (nghĩa tiếng Trung rơi xuống, bấm đúng từ tiếng Anh); Đập chuột chũi (địa chuột); Đua tốc độ 30 giây.
**Ngữ pháp / câu:** Sắp xếp (scramble); Đúng/Sai (câu Anh + nghĩa Trung); Ghép lại câu từ các từ bị xáo; Phân loại từ loại; Đổi thì (time tense); Thi đặt câu (giới hạn thời gian, câu hỏi từ ngân hàng hoặc AI); Đọc hiểu (đoạn ngắn + trắc nghiệm, AI có thể ra đề).
**Hội thoại:** Điền chỗ trống trong đoạn hội thoại; Nối tiếp hội thoại (cho câu mở đầu, AI/ngân hàng đưa câu tiếp theo, nhiều lượt).

### 10 ví dụ cụ thể trong đề (kèm nền tảng tham khảo)
| # | Game | Kết hợp | Ví dụ |
|---|---|---|---|
| 1 | Nghe âm chọn từ | Từ vựng | Nghe /ˈbjuːtɪfʊl/ → beautiful (nhiễu: beauty / beautifully / beautify) |
| 2 | Bão chính tả | Từ vựng | Gợi ý "圖書館": rarylib → library |
| 3 | Rơi ghép cặp | Từ vựng | "環境" → bấm environment (nhiễu: equipment) |
| 4 | Điền câu ví dụ | Từ vựng + ngữ pháp | She ___ to school every day. → goes |
| 5 | Sắp xếp câu | Ngữ pháp + từ vựng | yesterday / went / I / park / the / to → I went to the park yesterday. |
| 6 | Biến đổi thì | Ngữ pháp | eat → ate (quá khứ); have eaten (hiện tại hoàn thành) |
| 7 | Phân loại từ loại | Ngữ pháp | quick → adj.; quickly → adv.; beauty → n. |
| 8 | Điền hội thoại | Hội thoại + ngữ pháp | A: Where ___ you yesterday? B: I ___ at home. → were / was |
| 9 | Nối tiếp hội thoại | Hội thoại | Chọn câu đáp tự nhiên nhất sau "How was your weekend?" |
| 10 | Đọc hiểu | Từ vựng + ngữ pháp | "Tom gets up at 7. Yesterday he got up at 9." → Hôm qua mấy giờ dậy? At 9. |

Nền tảng tham khảo thầy nêu: ESLeSchool, TalkDrill, ESLDesk, Vocabulary Ninja, Wordwall, GameEnglish.
Gợi ý quy trình: viết câu hỏi vào ngân hàng trước, sau đó để AI trong trình duyệt sinh câu mới theo thời gian thực.

---

## 7. AI chạy trong trình duyệt: các phương án thầy liệt kê

Chạy trực tiếp trên máy người dùng, dữ liệu không rời máy; tải lần đầu rồi cache, dùng offline được.

| Phương án | Điểm chính | Model tiêu biểu (dung lượng) | Phù hợp |
|---|---|---|---|
| **WebLLM** | WebGPU tăng tốc, API tương thích OpenAI, cache offline | SmolLM2 360M (~204MB) → Llama 2 13B | Chat, ra đề, tóm tắt |
| **Transformers.js** | WebGPU + WASM dự phòng, ONNX; có cả giọng nói / hình ảnh | SmolLM2 135M (~100MB), Qwen 2.5 0.5B (~390MB) | Đa năng, linh hoạt |
| **Chrome Prompt API** | Có sẵn trong Chrome 148+ (Gemini Nano; Edge dùng Phi-4-mini), không cần cài package | Cần tải model lần đầu (yêu cầu >4GB VRAM, 16GB RAM) | Lên nhanh, ít bảo trì |
| **wllama** | llama.cpp biên dịch sang WASM, dùng GGUF từ Hugging Face | Gemma 3 270M, Qwen 3.5 2B | Tự chọn GGUF |
| **MediaPipe LLM Inference** | Giải pháp Google, đa phương thức | Gemma 3n, Gemma 3 4B | Ứng dụng đa phương thức |
| **Kokoro TTS** | Tổng hợp giọng nói trên trình duyệt (không phải LLM) | Kokoro-82M (~90MB) | **Phát âm từ, bài nghe** |

Gợi ý của đề: `llm-apps.html` đã là ví dụ khởi đầu WebGPU/WASM; dữ liệu từ vựng dùng `english-2000.js` / `english-2000-data.js`.

---

## 8. Hỏi đáp (FAQ trên trang đề)

- **Bắt buộc có AI không?** Có, ít nhất 1 chức năng (ra đề, hội thoại, giải thích câu sai, gợi ý học). Quan trọng là gắn vào quy trình học.
- **Dùng cloud API (OpenAI…) được không?** Nguyên tắc là AI trên trình duyệt. Nếu lớp cho phép có thể dùng backend/cloud API, nhưng **phải được thầy đồng ý trước** và nêu rõ luồng dữ liệu trong báo cáo.
- **Làm mấy loại game?** Tối thiểu 2; làm nhiều hơn được phản ánh ở "sáng tạo và độ hoàn thiện". Mỗi game phải gắn với từ vựng / hội thoại / ngữ pháp.
- **Tự làm bộ câu hỏi hay dùng dữ liệu có sẵn?** Cả hai đều được (ví dụ `english-2000-data.js`). Phải xác nhận giấy phép và **ghi rõ nguồn** trong báo cáo.
- **Dùng React / Vue được không?** Được, nhưng phải chạy được trên trình duyệt và bạn phải **giải thích được lợi ích và đánh đổi** của framework. **Dùng framework không tự động được cộng điểm.**
- **Model quá lớn, máy chạy không nổi?** Ưu tiên model nhỏ (SmolLM2 135M / 360M) hoặc Chrome Prompt API. Trước demo phải thử tải và suy luận trên **đúng thiết bị sẽ dùng để demo**.
- **Ngày demo cần chuẩn bị gì?** Bản chạy được (model đã cache sẵn), quy trình thuyết minh 5–8 phút, và **phương án dự phòng** (video quay sẵn hoặc ảnh chụp màn hình) để tránh sự cố mạng / hiệu năng.

---

## 9. Lưu ý quan trọng

- **Nguyên bản:** sản phẩm phải do nhóm tự làm; đạo văn xử lí theo quy định của trường và lớp.
- **Dùng công cụ AI:** được dùng cho code, lên ý tưởng, tài liệu, nhưng **phải ghi rõ phạm vi sử dụng trong báo cáo**, và chịu trách nhiệm kiểm tra nội dung AI sinh ra.
- **Bản quyền tài nguyên:** ảnh, font, âm thanh phải dùng nguồn hợp pháp (CC0, tự làm, hoặc có giấy phép).
- **Chuẩn bị demo:** lần đầu tải model AI cần tải vài chục đến vài trăm MB, phải thử thiết bị và mạng từ trước.

---

## 10. Tài nguyên có sẵn trên server của thầy (Base: `http://140.138.155.226/~yien/webprog/2026web/`)

| Đường dẫn | Nội dung |
|---|---|
| `course1119/opencode/project-description.html` | Trang đề bài (nguồn của tài liệu này) |
| `course1119/opencode/english-2000-data.js` | Dữ liệu 2000 từ tiếng Anh (1.7MB) |
| `course1119/opencode/english-tutor.html` | Ví dụ gia sư tiếng Anh (104KB) — *chưa đọc nội dung* |
| `course1119/opencode/english-drama-generator.html`, `short-drama-generator.html` | Ví dụ tạo kịch bản/đoạn hội thoại ngắn — *chưa đọc nội dung* |
| `course1119/flashcard/` | Flashcard: `english-2000.html`, `hs6000.html` (6000 từ cấp 3), `app.js`, `english-2000.js`, `english-2000-reviewed.csv/json` |
| `course1119/llm-apps.html` | Khung 6 ứng dụng LLM trên trình duyệt (tóm tắt, dịch, cảm xúc, việc cần làm, **gia sư từ vựng, bạn hội thoại tiếng Anh**); hỗ trợ CPU (WASM) và WebGPU |
| `course1119/llm-tutorial.html`, `course1119/course1119/` | Giáo trình LLM trên trình duyệt 3 tiếng (Wllama/WebLLM, streaming, JSON có cấu trúc, chống XSS, quản lí trạng thái); có `starter.html` làm khung |
| `english-grammar-check.html` | Kiểm tra ngữ pháp (Regex nhanh + AI WebLLM Qwen3) |
| `web_programming_12_lessons_v2/lesson_12_final_project.html` | Giáo trình 12 bài (chủ đề JS cuối kì chung: cách kiểm thử, README, đóng gói) — hữu ích cho cách tổ chức và nghiệm thu |

Kĩ thuật hữu ích rút ra từ giáo trình `course1119` (có thể áp dụng vào dự án):
- Chạy model trong **Web Worker** để UI không bị đơ; stream kết quả bằng `for await...of`; nút dừng bằng `AbortController`.
- Bắt AI **trả về JSON** (temperature thấp ~0.1, đưa khung JSON cụ thể trong prompt, dùng bộ parse cân bằng ngoặc `parseJSON()`) để render câu hỏi trắc nghiệm / flashcard tương tác.
- **Mọi đầu ra AI đều là dữ liệu không tin cậy:** phải escape (`esc()`) trước khi đưa vào `innerHTML` để chống XSS.
- Model nhỏ hay "rơi" sang tiếng Anh khi cần tiếng Trung: viết prompt bằng tiếng Trung và thêm câu lệnh cuối cùng ở cuối user message.
- Model chỉ tiếng Anh (SmolLM2, LFM2.5-350M) không phù hợp để sinh tiếng Trung; Qwen3.5-0.8B (~508MB) cân bằng nhất.
- Hội thoại nhiều lượt: AI không có trạng thái, front-end phải giữ mảng `history[]` (chỉ giữ ~8 tin gần nhất với model nhỏ).

---

## 11. Những điều chưa xác định (cần Huy điền / hỏi thầy)

- [x] Nhóm **3 người**: Huy, 1 bạn Việt, 1 bạn Đài Loan (đã chốt 04/12).
- [x] Không dùng cloud API → không cần xin phép (AI chạy bằng wllama trên CPU).
- [ ] Dữ liệu không có phiên âm: giọng đọc trình duyệt có đủ yêu cầu 「發音」 không? (hỏi thầy)
- [ ] Được dùng `english-2000-data.js` + code mẫu của thầy làm nền không, ghi nguồn thế nào? (hỏi thầy)
- [ ] Hình thức nộp source: GitHub hay file nén?
- [ ] Rubric cuối cùng có đúng như mục 4 không (đề ghi "theo thông báo của thầy")?
- [ ] Thiết bị sẽ dùng để demo (laptop nào, trình duyệt gì, có WebGPU / GPU không)?

## 12. Ràng buộc thực tế của người làm

- Đi làm khoảng 8 tiếng mỗi ngày đến nửa đêm; còn **6 ngày** tới demo lần 1 (10/12) và 13 ngày tới demo cuối (17/12), nên cần phạm vi vừa sức.
- Giao diện có thể làm bằng tiếng Trung phồn thể (TOCFL C1), phần giải thích kĩ thuật tiếng Việt.
- Phiên bản demo 1 tối thiểu cần: flashcard (dùng `english-2000-data.js`) + 1 game + AI sơ khai hiển thị kết quả.

## 13. Đã kiểm trên server thầy (04/12/2026)

- `opencode/english-2000-data.js` → `window.ENGLISH_2000_DATA.words` (2029 mục). Không có phiên âm; 1321 câu ví dụ là câu sinh tự động vô nghĩa; 63% không ghi từ loại; 1260 nghĩa là dịch máy; 105 từ trùng; 90 mục là cụm từ.
- Code mẫu thầy (`llm-apps.html`, `llm-tutorial.html`, `opencode/english-tutor.html`) dùng `@wllama/wllama@3.13.0` + `Qwen3.5-0.8B-Q4_K_M.gguf`.
- Chi tiết xử lí: xem `docs/superpowers/specs/2026-12-10-english-dojo-design.md` mục 3.1.
