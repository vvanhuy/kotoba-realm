# 開發筆記與待補資源（NOTES）

## Task 5：待下載的音效與背景音樂檔案（`assets/audio/`）

目前 `js/core/audio.js` 透過 `assets/audio/manifest.json` 決定是否載入實體音檔：
- 欄位為 `null` 時**不會發送任何音檔請求**（避免瀏覽器主控台出現 404 紅字錯誤）。
- 解鎖音訊後（按下「開始冒險」），若 SFX 欄位為 `null`，會自動以瀏覽器內建 Web Audio API 合成柔和音效備援；BGM 欄位為 `null` 時保持靜音。

### 1. Kenney CC0 音效（必備／建議）

下載來源（CC0）：
- Kenney **RPG Audio** (`50 RPG Sound Effects`): https://kenney.nl/assets/rpg-audio
- Kenney **Interface Sounds**: https://kenney.nl/assets/interface-sounds

請將挑選後的 `.ogg`（或 `.mp3`）檔案放進 `assets/audio/`，建議重新命名為以下檔名，再於 `assets/audio/manifest.json` 的 `sfx` 區塊把 `null` 改成對應檔名（例如 `"hit": "hit.ogg"`）：

| Key | 建議檔名 | 用途 | 建議挑選方向（Kenney） |
|---|---|---|---|
| `click` | `click.ogg` | 按鈕點擊、拼句片語點選 | Interface Sounds (`click_001.ogg` / `select_001.ogg`) |
| `hit` | `hit.ogg` | 一般答對攻擊命中 | RPG Audio (`knifeSlice.ogg` / `chop.ogg`) |
| `crit` | `crit.ogg` | 快速作答暴擊（前 40% 時間） | Interface Sounds (`confirmation_001.ogg`) 或清脆斬擊音 |
| `weak` | `weak.ogg` | 命中 Boss 弱點（×3 傷害） | Interface Sounds (`maximize_004.ogg`) |
| `counter` | `counter.ogg` | 答錯或逾時，受魔物反擊 | RPG Audio (`impactMining_000.ogg` / `handleSmallLeather.ogg`) |
| `heal` | `heal.ogg` | 每 4 連擊觸發補血咒語 +15 HP | Interface Sounds (`glass_004.ogg` / `pluck_002.ogg`) |
| `hint` | `hint.ogg` | 使用提示卷 | Interface Sounds (`bong_001.ogg` / `switch_002.ogg`) |
| `levelup` | `levelup.ogg` | 角色升級或冒險者階級晉升 | Interface Sounds (`confirmation_002.ogg`) |
| `win` | `win.ogg` | 戰鬥勝利 | Interface Sounds (`confirmation_004.ogg`) |
| `lose` | `lose.ogg` | 體力耗盡撤回村莊 | Interface Sounds (`error_006.ogg`) |

### 2. 背景音樂（選用，DOVA-SYNDROME / OpenTracks）

下載前請確認 DOVA-SYNDROME／OpenTracks 遊戲使用條款，下載後放入 `assets/audio/`，於 `assets/audio/manifest.json` 的 `bgm` 區塊填入檔名，並將曲名與作者補上 `CREDITS.md`：

| Key | 建議檔名 | 用途 |
|---|---|---|
| `village` | `bgm-village.mp3`（或 `.ogg`） | 起始之村背景音樂 |
| `battle` | `bgm-battle.mp3`（或 `.ogg`） | 一般魔物戰鬥音樂 |
| `boss` | `bgm-boss.mp3`（或 `.ogg`） | 沉默魔王的使徒 Boss 戰音樂 |
