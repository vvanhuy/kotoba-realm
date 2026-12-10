# 言靈之境 Kotoba Realm

Browser-based 3D anime-style English learning RPG built with vanilla HTML, CSS, and ES modules (YZU 115-1 Web 程式設計 Final Project).

## Quick Start

Serve the project over HTTP (do **not** open via `file://`):

```bash
python -m http.server 8765
```

Then open `http://localhost:8765/` in Chrome or Edge.

## Tests

Requires Node.js ≥ 20:

```bash
npm test
```

## Project Structure

- `data/` — Curated vocabulary (`words.js`), monster definitions, and dialogues
- `js/core/` — Config, safe localStorage & Leitner stats, card helpers, UI utilities
- `js/battle/` — Pure battle engine, question builders, and battle UI overlay
- `js/world/` — Three.js toon village scene, actors, and tap-to-move input
- `js/ai/` — In-browser wllama client, prompts, quests, and mentor panel
- `js/screens/` — Title, Grimoire, Status, Settings, Credits
- `vendor/` — Locally vendored `three@0.160.0` and `@wllama/wllama@3.13.0` (for offline USB support)
- `tests/` — Unit tests (`node --test`)
- `docs/` — Design spec, implementation plan, and test checklist

## License & Credits

See `CREDITS.md` for third-party libraries, models, and asset licenses.
