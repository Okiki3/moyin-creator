<p align="center">
  <img src="build/icon.png" width="120" alt="Moyin Creator Logo" />
</p>

<h1 align="center">Moyin Creator</h1>

<p align="center">
  <strong>🎬 AI-Powered Film & Anime Production Tool · Seedance 2.5 · MAGI-2 · Script-to-Film Batch Pipeline</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue.svg" alt="License" /></a>
  <a href="https://github.com/MemeCalculate/moyin-creator/releases"><img src="https://img.shields.io/github/v/release/MemeCalculate/moyin-creator" alt="Release" /></a>
  <a href="https://github.com/MemeCalculate/moyin-creator/stargazers"><img src="https://img.shields.io/github/stars/MemeCalculate/moyin-creator" alt="Stars" /></a>
</p>



<p align="center">
  <a href="#features">Features</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#license">License</a> •
  <a href="#contributing">Contributing</a>
</p>

---

## Overview

**Moyin Creator** is a production-grade tool for AI film & anime creators. Five interconnected modules cover the entire pipeline from script to final video:

> **📝 Script → 🎭 Characters → 🌄 Scenes → 🎬 Director → ⭐ S-Class (Seedance 2.5 / MAGI-2)**

Each stage's output automatically flows into the next — no manual glue required. Supports multiple mainstream AI models, ideal for batch production of short dramas, anime series, trailers, and more.

## Web edition (English)

This fork adds a browser/iPad production workspace while preserving the existing desktop editor.

### Run locally

```bash
npm ci --ignore-scripts --legacy-peer-deps
npm run build:web
npm run start:web
```

Open http://localhost:8080. Docker and Railway use the included Dockerfile and health check. The original desktop commands still work separately.

### Relay.fast production workflow

1. Open **Production** from the main sidebar (or inside any project).
2. Enter your Relay.fast key for this session, or use the provider configured in Settings. Verify the connection without purchasing a generation.
3. Create or edit the eight-scene plan. Attach character references and custom voice files to the local continuity library. Import completed clips with **Attach completed clip**, review each and approve in order.
4. Enter the original scene prompt and exact dialogue. Confirm the text-only limitation and submit a single job.
5. The workspace requests 15 seconds and 720 × 1280 (9:16) using Gemini Omni 1.2 Flash. Check the actual metadata, audio, acting and continuity before approval. If a request is interrupted, recover its existing job ID instead of automatically spending credits again.

Relay.fast documents the `gemini-omni-1.2-flash` model, JSON `POST /v1/videos` and `GET /v1/videos/{id}` for job polling. The published catalog lists text input and video output. Duration, size, image references and custom voice inputs have not been verified for this specific model; the app requests the first two and does not send unsupported reference files. See https://relay.fast/pricing/gemini-omni-1.2-flash.

The browser stores project data, reference media and clips in IndexedDB on the current device. Export the plan and download clips separately for backups. Production session keys are not written to disk. Keys entered in the original Settings panel remain stored locally by that panel. The server forwards only authorized requests to explicitly allowed relay.fast paths and does not store or provide a shared key. Other providers need browser CORS support or the desktop app.

English localization covers navigation, dashboard, major settings and many editor controls; specialised legacy prompts, presets and text remain to be translated. Original API protocol tokens and attribution are preserved.

## Features

### ⭐ S-Class Module — Seedance 2.5, MAGI-2 and SkyReels-V4 Multimodal Creation
- **Multi-shot merged narrative video generation**: group storyboard scenes into coherent narrative videos
- @Image / @Video / @Audio multimodal references (character refs, scene images, first-frame auto-collection)
- Smart prompt builder: automatic 3-layer fusion (action + cinematography + dialogue lip-sync)
- First-frame grid stitching (N×N strategy)
- Seedance 2.0 constraint auto-validation (≤9 images + ≤3 videos + ≤3 audio, prompt ≤5000 chars)

<img width="578" height="801" alt="S-Class Module 1" src="https://github.com/user-attachments/assets/34b623a3-9be9-4eb5-ae52-a6a9553598ea" />
<img width="584" height="802" alt="S-Class Module 2" src="https://github.com/user-attachments/assets/54c6036b-c545-45c0-a32b-de71b8138484" />
<img width="1602" height="835" alt="S-Class Module 3" src="https://github.com/user-attachments/assets/2b5af973-98c9-4708-bf53-02d11321d86d" />

### 🎬 Script Parsing Engine
- Intelligently breaks scripts into scenes, storyboards, and dialogue
- Auto-detects characters, locations, emotions, and camera language
- Supports multi-episode / multi-act script structures

<img width="1384" height="835" alt="Script Parsing" src="https://github.com/user-attachments/assets/e42266c2-aaeb-4cc3-a734-65516774d495" />

### 🎭 Character Consistency System
- **6-layer identity anchoring**: helps maintain consistent character appearance across different shots
- Character Bible management
- Character reference image binding

<img width="1384" height="835" alt="Character System" src="https://github.com/user-attachments/assets/763e6ced-43e2-4c7b-a5ea-b13535af5b2e" />

### 🖼️ Scene Generation
- Multi-viewpoint joint image generation
- Auto-conversion from scene descriptions to visual prompts

<img width="1384" height="835" alt="Scene Generation" src="https://github.com/user-attachments/assets/f301d91e-c826-499f-b3dd-79e69613a5e8" />

### 🎞️ Professional Storyboard System
- Cinematic camera parameters (shot size, angle, movement)
- Auto layout and export
- One-click visual style switching (2D / 3D / realistic / stop-motion, etc.)

<img width="1602" height="835" alt="Storyboard System" src="https://github.com/user-attachments/assets/94562cee-3827-4645-82fe-2123fdd86897" />

### 🚀 Batch Production Workflow
- **One-click full pipeline**: script parsing → character/scene generation → storyboard splitting → batch image generation → batch video generation
- Multi-task parallel queue with automatic retry on failure
- Designed for short drama / anime series batch production

### 🤖 Multi-Provider AI Orchestration
- Supports multiple AI image/video generation providers
- API key rotation with load balancing
- Task queue management with automatic retry

## Sponsor

The upstream project is sponsored by [Memefast API](https://api.memefast.cc/), an AI model API aggregation service.

## Quick Start

### Requirements

- **Node.js** >= 18
- **npm** >= 9

### Install & Run

```bash
# Clone the repository
git clone https://github.com/Okiki3/moyin-creator.git
cd moyin-creator

# Install dependencies
npm install

# Start development mode
npm run dev
```

### Configure API Key

After launching, go to **Settings → API Configuration** and enter your AI provider API key to start using the tool.

### Build

```bash
# Compile + package Windows installer
npm run build

# Compile only (no packaging)
npx electron-vite build
```

## Architecture

| Layer | Technology |
|-------|-----------|
| Desktop Framework | Electron 30 |
| Frontend | React 18 + TypeScript |
| Build Tool | electron-vite (Vite 5) |
| State Management | Zustand 5 |
| UI Components | Radix UI + Tailwind CSS 4 |
| AI Core | `@opencut/ai-core` (prompt compilation, character bible, task polling) |

### Project Structure

```
moyin-creator/
├── electron/              # Electron main process + Preload
│   ├── main.ts            # Main process (storage, file system, protocol handling)
│   └── preload.ts         # Security bridge layer
├── src/
│   ├── components/        # React UI components
│   │   ├── panels/        # Main panels (Script, Character, Scene, Storyboard, Director)
│   │   └── ui/            # Base UI component library
│   ├── stores/            # Zustand global state
│   ├── lib/               # Utilities (AI orchestration, image management, routing)
│   ├── packages/          # Internal packages
│   │   └── ai-core/       # AI core engine
│   └── types/             # TypeScript type definitions
├── build/                 # Build resources (icons)
└── scripts/               # Utility scripts
```

## License

This project uses a **dual licensing** model:

### Open Source — AGPL-3.0

This project is open-sourced under the [GNU AGPL-3.0](LICENSE) license. You are free to use, modify, and distribute it, but any modified code must be open-sourced under the same license.

### Commercial Use

If you need closed-source usage or integration into commercial products, please contact us for a [Commercial License](COMMERCIAL_LICENSE.md).

## Contributing

Contributions are welcome! Please read the [Contributing Guide](CONTRIBUTING.md) for details.

## Contact

- 📧 Email: [memecalculate@gmail.com](mailto:memecalculate@gmail.com)
- 🐙 GitHub: [https://github.com/MemeCalculate/moyin-creator](https://github.com/MemeCalculate/moyin-creator)

---

<p align="center">Made with ❤️ by <a href="https://github.com/MemeCalculate">MemeCalculate</a></p>
