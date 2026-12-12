# 言靈之境 Kotoba Realm — Vùng Đất Ngôn Linh

> **繁體中文（台灣）** · **Tiếng Việt** — 瀏覽器端 3D 動漫風格英文學習 RPG ／ Game RPG 3D phong cách anime học tiếng Anh chạy hoàn toàn trên trình duyệt.

專案作者：武文輝（YZU 115-1 Web 程式設計期末專題）

---

## 繁體中文簡介

**言靈之境（Kotoba Realm）** 是一款讓玩家在 RPG 冒險與戰鬥中「自然學會英文」的純前端 3D 遊戲。單字不再是單調的測驗題，而是驅動法術與戰術的**言靈符文**：

- **四種言靈技能**：**火球**（選擇詞義）、**拼字斬**（拼寫單字，傷害 ×2）、**聆聽**（聽音選義）、**重組**（排列英文例句）。前 40% 時間快速作答觸發**暴擊 ×2** 與動漫 Cut-in，答錯時還能在 3 秒內靠詞義閃避化險為夷。
- **符文與主題弱點**：學過的單字會自動解鎖為 1 枚符文（等級＝Leitner 熟練度盒 1–5），最多裝備 4 枚，命中該單字增加 `+5%/級` 傷害；對準魔物的**主題弱點**再享 `×1.5` 傷害加成。
- **SRS 複習與自適應難度**：優先抽取到期複習詞 → 已裝備符文 → 新單字，並依近 20 題作答維持約 85% 成就感區間。
- **三大主題區域與 2D 世界地圖**：**新手村** → **黃昏市集** → **星夜圖書館**，擊敗區域 Boss 解鎖下一區並切換場地天色與魔物。
- **每日複習地城（無懲罰設計）**：3 場連戰僅考到期複習詞，每日通關獲得「符文塵」強化符文顯示等級（不影響真實熟練度盒）；跳過天數絕不扣分、無賭博抽箱。
- **世界裡的英文**：3D 村莊木質英文招牌（滑鼠懸停／點擊即時翻譯發音）與公會櫃檯情境英文對話。
- **繁中／越南語雙語切換**：標題畫面與設定皆可一鍵切換 `繁體中文` / `Tiếng Việt`，依使用者檔案保存偏好。

---

## Giới thiệu bằng Tiếng Việt

**Vùng Đất Ngôn Linh (Kotoba Realm)** là game RPG 3D học tiếng Anh thuần HTML/CSS/JS chạy trực tiếp trên trình duyệt (không cần framework hay backend). Từ vựng chính là **sức mạnh chiến đấu** giúp bạn vượt qua quái vật và mở khóa vùng đất mới:

- **4 kỹ năng ngôn linh**: **Cầu Lửa** (chọn nghĩa), **Chém Chính Tả** (gõ từ, sát thương ×2), **Lắng Nghe** (nghe phát âm chọn nghĩa), **Sắp Xếp Câu** (ghép câu ví dụ). Trả lời nhanh trong 40% thời gian đầu kích hoạt **Chí Mạng ×2** kèm Cut-in anime; lỡ sai vẫn có cơ hội né đòn trong 3 giây để không mất HP.
- **Hệ thống Rune & Điểm yếu chủ đề**: Mỗi từ đã học mở khóa 1 Rune (cấp 1–5 theo hộp Leitner), trang bị tối đa 4 Rune (+5% sát thương/cấp khi câu hỏi dùng đúng từ đó). Đánh trúng **điểm yếu chủ đề** của quái gây **×1.5 sát thương**.
- **Ngân hàng câu hỏi SRS & Độ khó thích ứng**: Ưu tiên từ đến hạn ôn → Rune đang trang bị → từ mới, tự điều chỉnh theo cửa sổ 20 câu gần nhất để giữ tỉ lệ đúng lành mạnh ~85%.
- **3 vùng đất chủ đề & Bản đồ 2D**: **Làng Tân Thủ** → **Chợ Phiên Hoàng Hôn** → **Thư Viện Đêm Sao**, mở khóa tuần tự khi đánh bại Boss vùng trước.
- **Hầm Ngục Mỗi Ngày (~5 phút, không phạt bỏ ngày)**: 3 trận liên tiếp chỉ dùng từ đến hạn ôn, thưởng **Bụi Rune** nâng cấp hiển thị cho Rune (không làm sai lệch hộp Leitner thật). Không phạt mất chuỗi, không cơ chế cờ bạc.
- **Tiếng Anh ngay trong thế giới 3D**: Biển hiệu gỗ tiếng Anh vẽ bằng Canvas (rê chuột/chạm để xem nghĩa + phát âm) và hội thoại chọn câu tiếng Anh đúng ngữ cảnh tại Quầy Công Hội.
- **Song ngữ 繁體中文 / Tiếng Việt**: Tự nhận diện ngôn ngữ trình duyệt lần đầu, chuyển đổi linh hoạt tại màn hình chính hoặc phần Cài đặt.

---

## 快速啟動 ／ Khởi chạy nhanh

請勿直接雙擊開啟 `file://`，請以本機 HTTP 伺服器啟動（或部署至 GitHub Pages）：
Không mở trực tiếp bằng `file://`; hãy chạy HTTP server cục bộ:

```bash
python -m http.server 8765
```

接著用 Chrome / Edge 開啟 `http://localhost:8765/`（除錯模式：`http://localhost:8765/?debug=1`）。

---

## 單元測試 ／ Chạy Unit Test

需要 Node.js ≥ 20：

```bash
npm test
```

---

## 專案結構 ／ Cấu trúc dự án

- `data/` — 120 詞雙語詞庫（`words.js`）、魔物與 Boss 定義（`monsters.js`）、區域設定（`zones.js`）、會話題庫（`dialogues.js`）
- `js/core/` — `i18n.js`（繁中／越語）、版本化存檔遷移 `profile.js`、安全 `storage.js`、Leitner 進度 `progression.js`、圖鑑 `bestiary.js`、區域 `zones.js`、本機統計 `analytics.js`
- `js/battle/` — 純戰鬥引擎 `engine.js`、符文 `runes.js`、SRS 適應選題 `srs.js`、每日地城 `daily-dungeon.js`、60 秒教學 `tutorial.js`、戰鬥介面 `battle-ui.js`
- `js/screens/` — 標題與角色建立 `title.js`、符文頁 `runes.js`、魔物圖鑑 `bestiary.js`、2D 世界地圖 `map.js`、魔導書 `grimoire.js`、冒險者卡 `status.js`
- `js/world/` — Three.js 3D 村莊場景、英文招牌與角色互動
- `js/three-d/` — 3D 戰鬥場地、VRM 主角動畫器與佈局數學
- `vendor/` — 本機打包 `three@0.160.0`、`@pixiv/three-vrm`、`@wllama/wllama@3.13.0`（支援 USB 離線執行）
- `docs/` — 規格書（`SPEC-UPGRADE.md`）、部署指南（`DEPLOY.md`）、測試與執行紀錄（`UPGRADE-RUN.md`）

---

## 部署與授權 ／ Deploy & Credits

- GitHub Pages 部署步驟請見 [`docs/DEPLOY.md`](docs/DEPLOY.md)（完全不需 `.gguf` 模型即可運作）。
- 第三方程式庫與素材授權請見 [`CREDITS.md`](CREDITS.md)（全數使用合法 CC0 / MIT 授權資源，不使用任何受版權保護之動漫角色）。
