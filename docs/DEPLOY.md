# 部署指南 — GitHub Pages / Hướng dẫn Deploy lên GitHub Pages

本專案採用純靜態 HTML + CSS + ES Modules（無需 bundler 或 Node 伺服器），所有第三方程式庫皆已打包於 `vendor/`，且全部資源路徑皆為相對路徑（`./`），可直接部署至 GitHub Pages（子路徑 `https://<username>.github.io/<repo>/` 亦可正常運作）。

Dự án sử dụng hoàn toàn HTML + CSS + ES Modules tĩnh (không cần build tool hay server Node), mọi thư viện đã được đặt trong `vendor/` và 100% đường dẫn là tương đối (`./`), sẵn sàng chạy trực tiếp trên GitHub Pages.

---

## 1. 上傳前檢查清單 / Checklist trước khi deploy

- [x] **相對路徑檢查**：`index.html`、`arena-check.html`、`js/`、`css/` 全數使用 `./assets/...`、`./vendor/...`、`./css/...`，無任何以 `/` 開頭的根路徑。
- [x] **無 `.gguf` 模型也能完整遊玩**：
  - 遊戲預設以「基本模式（`idle`）」啟動，完全不會自動下載或要求 `models/*.gguf`。
  - 戰鬥答錯解析、冒險者卡破損頁複習、Boss 會話挑釁皆內建繁中／越南語完整預備文本。
  - 若於 AI 測試頁手動初始化 AI 且 `models/*.gguf` 不存在，`js/ai/ai-client.js` 會安全捕獲 `HEAD` 請求錯誤並回退，不會造成未處理例外或阻斷遊戲。
- [x] **忽略大型模型檔**：確認 `.gitignore` 已排除 `models/`、`*.gguf`、`*.bin`、`node_modules/`（GitHub 單檔上限 100 MB）。
- [x] **本機測試全數通過**：執行 `npm test` 確認 0 錯誤。

---

## 2. 部署到 GitHub Pages 步驟 / Các bước đưa lên GitHub Pages

1. 將完成的分支合併並推送至 GitHub 遠端倉庫的 `main` 分支（本機開發期間請先完成審查再 merge/push）。
2. 進入 GitHub Repository → **Settings** → 左側選單 **Pages**。
3. 在 **Build and deployment** 區段：
   - **Source**：選擇 `Deploy from a branch`。
   - **Branch**：選擇 `main`，資料夾選擇 `/ (root)`，點擊 **Save**。
4. 等待 1–2 分鐘，頁面頂部會顯示網址：
   `https://<your-username>.github.io/kotoba-realm/`
5. 開啟網址驗證：
   - 正常開啟標題畫面，切換 `繁體中文` / `Tiếng Việt`。
   - 建立角色進入 3D 村莊、挑戰魔物、開啟符文／圖鑑／地圖／每日地城。
   - 開啟瀏覽器 DevTools Console，確認 **0 個紅字錯誤**（即使倉庫內沒有 `models/*.gguf`）。
   - 開啟布局檢查頁確認 1280×800 與 375×812 皆達標：
     - `https://<your-username>.github.io/kotoba-realm/arena-check.html?monster=slime&w=1280&h=800&lang=zh-TW`
     - `https://<your-username>.github.io/kotoba-realm/arena-check.html?monster=slime&w=375&h=812&lang=vi`

---

## 3. 常見問題排查 / Xử lý sự cố thường gặp

- **開啟 `file://` 出現提醒畫面**：瀏覽器安全政策禁止 `file://` 載入 ES Modules，本機請透過 `python -m http.server 8765` 或 GitHub Pages HTTPS 網址開啟。
- **語音朗讀（TTS）沒聲音**：部分無頭或精簡瀏覽器未內建英文語音包；本遊戲的「聆聽／Lắng Nghe」技能會自動顯示單字提示文字，絕不會卡關。
- **本機學習統計與存檔**：所有進度與本機統計（`kr.v1.*`）僅儲存在瀏覽器的 `localStorage`，支援於「設定 → 匯出角色存檔」備份 JSON 並於標題畫面匯入。
