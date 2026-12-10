# 製作名單與授權（Credits & Licenses）

## 程式庫（Vendored Libraries）

| 名稱 | 版本 | 用途 | 授權 | 來源 |
|---|---|---|---|---|
| Three.js (`three`) | 0.160.0 | 3D 場景與角色繪製 | MIT | https://threejs.org/ |
| wllama (`@wllama/wllama`) | 3.13.0 | 瀏覽器內 WASM LLM 推論 | MIT | https://github.com/ngxson/wllama |

## 語言模型（In-Browser AI Models）

- **主模型**：`Qwen3.5-0.8B-Q4_K_M.gguf`（Unsloth 量化版，原模型 Qwen 團隊）— https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF
- **備援模型**：`Qwen3-0.6B-Q4_K_M.gguf`（Unsloth 量化版，原模型 Qwen 團隊）— https://huggingface.co/unsloth/Qwen3-0.6B-GGUF

## 詞彙資料（Vocabulary Data）

- `data/words.js`：本專題自編英語詞彙、IPA 音標、繁體中文釋義與例句（由作者審校）。

## 音效與音樂（Audio Assets）

- *（待 Task 5 補齊實際採用的 Kenney CC0 音效與背景音樂來源）*

## 語音朗讀（TTS）

- 瀏覽器內建 Web Speech API (`window.speechSynthesis`, `en-US`)。
