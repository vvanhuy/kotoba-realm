# Kotoba Realm — Test & Demo Checklist

## 1. Automated Unit Tests (`npm test`)

- [ ] Task 1: `words.test.js`, `data.test.js`, `storage.test.js`, `ui.test.js`
- [ ] Task 2: `profile.test.js`, `progression.test.js`
- [ ] Task 3: `engine.test.js`, `questions.test.js`
- [ ] Task 7: `prompts.test.js`, `quests.test.js`
- [ ] Task 8: `stats.test.js`, `data.test.js` (`addUserCard`)

## 2. Browser UI Checks (Playwright 375×812 & 1280×800)

- [ ] Console 0 red errors
- [ ] No horizontal overflow (`document.documentElement.scrollWidth <= innerWidth`)
- [ ] Touch targets ≥ 44px
- [ ] XSS payload (`<img src=x onerror=alert(1)>`) renders as literal text

## 3. Demo Laptop AI Benchmark (Task 4 & Task 7)

| 項目 | 實測數值 | 備註 |
|---|---|---|
| 裝置 / 瀏覽器 | — | |
| 模型檔案 | `Qwen3.5-0.8B-Q4_K_M.gguf` | 若 < 3 token/s 改用備援模型 |
| 首次載入時間 | — | |
| 快取載入時間（第 2 次） | — | |
| 生成速度（token/s） | — | |
| 10 題答錯導師解說：正確 / 錯誤 / 混簡體 | — / — / — | 記錄 AI 限制供展示說明 |

## 4. 3D Performance & Full Flow (Task 6 & Task 9)

- [ ] 起始之村移動 FPS ≥ 30（未開 AI 時）
- [ ] 開啟戰鬥 / 魔導書 / 冒險者卡時 3D 停止繪製
- [ ] 完整流程耗時（建角 → 史萊姆 → E → 石像 → D → Boss → B）：— 分鐘

## 5. USB Offline Verification (Task 11)

- [ ] 關閉 Wi-Fi 雙擊 `index.html` 顯示開啟說明
- [ ] 雙擊 `啟動遊戲.bat` 正常啟動，AI 可回應，Network 無外部請求
