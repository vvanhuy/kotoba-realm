# 製作名單與授權（Credits & Licenses）

## 程式庫（Vendored Libraries）

| 名稱 | 版本 | 用途 | 授權 | 來源 |
|---|---|---|---|---|
| Three.js (`three`) | 0.160.0 | 3D 場景與角色繪製 | MIT | https://threejs.org/ |
| wllama (`@wllama/wllama`) | 3.13.0 | 瀏覽器內 WASM LLM 推論 | MIT | https://github.com/ngxson/wllama |
| @pixiv/three-vrm | 3.6.1 | 載入 VRM 3D 角色 | MIT | https://github.com/pixiv/three-vrm |
| three.js addons（GLTFLoader、BufferGeometryUtils、OrbitControls） | 0.160.0 | 載入 glTF／VRM、鏡頭控制 | MIT | https://threejs.org/ |

## 語言模型（In-Browser AI Models）

- **主模型**：`Qwen3.5-0.8B-Q4_K_M.gguf`（Unsloth 量化版，原模型 Qwen 團隊）— https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF
- **備援模型**：`Qwen3-0.6B-Q4_K_M.gguf`（Unsloth 量化版，原模型 Qwen 團隊）— https://huggingface.co/unsloth/Qwen3-0.6B-GGUF

## 詞彙資料（Vocabulary Data）

- `data/words.js`：本專題自編英語詞彙、IPA 音標、繁體中文釋義與例句（由作者審校）。

## 音效與音樂（Audio Assets）

- **介面與戰鬥音效（SFX）**：Kenney「RPG Audio」／「Interface Sounds」（CC0 1.0 Public Domain）— https://kenney.nl/assets
  - 尚未放入實體 `.ogg` 音檔時，由內建 Web Audio API 合成提示音備援（見 `assets/audio/manifest.json` 與 `docs/NOTES.md`）。

## Âm nhạc

| 檔案（`assets/audio/`） | 用途 | 曲名 | 作者／來源 | 授權 |
|---|---|---|---|---|
| `village.mp3` | 村莊背景音樂（無縫循環） | "The Britons" | kmacleod — https://pixabay.com/music/acoustic-group-the-britons-127687/ | Pixabay Content License |
| `battle.mp3` | 一般戰鬥背景音樂（無縫循環） | "The Tournament" | Emmraan — https://pixabay.com/music/upbeat-the-tournament-280277/ | Pixabay Content License |
| `boss.mp3` | 首領戰背景音樂（無縫循環） | "Battle Of The Dragons" | Pixabay — https://pixabay.com/music/main-title-battle-of-the-dragons-8037/ | Pixabay Content License |
| `victory.mp3` | 勝利結算曲（播放一次） | "Majestic Brass Fanfare" | Luis_Humanoide — https://pixabay.com/music/marching-band-majestic-brass-fanfare-293125/ | Pixabay Content License |

## 語音朗讀（TTS）

- 瀏覽器內建 Web Speech API（`window.speechSynthesis`，`en-US`）。

## 3D 角色模型（3D Models）

- **主角**：AvatarSample_R（pixiv VRoid Project，VRoid Studio 範例模型，依其使用條款使用；髮色、瞳色、服裝由作者調整）— https://vroid.com/
- **魔物**：Quaternius「Ultimate Monsters Bundle」（CC0 1.0 Public Domain）— https://poly.pizza/bundle/Ultimate-Monsters-Bundle-5oyGWAmOB6
  - `assets/models/monsters/boss1.glb`（Demon）、`assets/models/monsters/slime.glb`（Green Blob）