# EllipsisProse
### Autonomous AI Storywriting, Series & Audio Drama Studio

EllipsisProse is an open-source, AI-powered writing studio that takes a story from an initial concept to a finished novel, multi-book series, serial, or full-cast audio drama. It runs a structured pipeline of planning, writing, continuity, and editorial agents—while giving you full control to step in, edit passages, review lore, or let Autopilot run on its own.

[![Watch the EllipsisProse v2.3.0 Release Tour](docs/media/release_video_poster.png)](https://pacmanincarnate.github.io/WriteforMe/tour/)

> **Watch the 2-Minute Release Tour:** Click the image above to [watch in your browser](https://pacmanincarnate.github.io/WriteforMe/tour/) (or download the full 1080p MP4 from the [v2.3.0 Release](https://github.com/pacmanincarnate/WriteforMe/releases/tag/v2.3.0)).

---

## Opening & Installing EllipsisProse

EllipsisProse now runs best as a **local application**. If you want to use local text, image, or speech generation, use the **Desktop App** or **`Launch EllipsisProse.bat`** instead of the hosted web page.

### Option 1: Windows Desktop App (Recommended)
- Download the installer (`EllipsisProse-Setup-<version>.exe`) or the portable build (`EllipsisProse-<version>-portable.exe`) from the [Releases](https://github.com/pacmanincarnate/WriteforMe/releases) page.
- Includes a built-in **Backends** window that manages **KoboldCPP** (local text), **ComfyUI** (local images), **Audio.cpp** (local voices), and **built-in CPU embeddings** for lore search. Pick or paste a `.gguf` model link and use one-click packs for voice models.
- Stories, settings, and generated audio are saved on disk under `%APPDATA%\EllipsisProse\data`.
- Supports automatic in-app updates (the installer downloads and verifies updates; the portable build swaps itself in place).
- *Note:* The app is not code-signed yet, so Windows SmartScreen may show an "unknown publisher" prompt on first launch—click **More info → Run anyway**. See [docs/DESKTOP.md](docs/DESKTOP.md) for details.

### Option 2: Local Folder Launcher (`Launch EllipsisProse.bat`)
- Download or clone the repository and double-click **`Launch EllipsisProse.bat`**.
- Requires [Node.js](https://nodejs.org) 20.19 or newer (Node 22 recommended). On first launch it installs dependencies, builds the app whenever the source code is newer than the build, starts the local servers and audio bridge, and opens EllipsisProse at `http://localhost:3000/`.
- Run **`Download Audio Models.bat`** once to download the Audio.cpp voice server, voice models, and optional ACE-Step background music pack.
- You can also launch headless **ComfyUI** and **built-in embeddings** directly from **Settings**.
- Run **`Stop All.bat`** when finished to cleanly close every background service started by the launcher.

### Option 3: Hosted Web Page (Cloud APIs Only)
- Visit https://pacmanincarnate.github.io/WriteforMe/
- All data is stored in your browser's local cache with zero installation.
- Because a browser page cannot start local programs on your PC, features like managed local backends, built-in embeddings, ComfyUI launching, and the local Audio.cpp voice server are not available here. It is best suited for trying the app or using cloud APIs.

> **Moving stories between the web page and the desktop app/launcher:** Stories saved in the browser stay in that browser's cache, while the desktop app and launcher store stories on disk. To transfer a story, export it as an **EPUB** from the **Overview** page and use **Import** on the **Bookshelf**.

---

## Getting Started

1. **Configure your backends in Settings:**
   - **Text Generation:** Supports **Gemini**, **OpenRouter**, **NanoGPT**, **Anthropic** (direct API key), **Claude Code** (see [ClaudeCodeUse.md](ClaudeCodeUse.md)), **Codex** (see [CodexUse.md](CodexUse.md)), or a local **KoboldCPP** instance. You can also give text and characters, or checks and memory, a model of their own, and choose how long the model thinks before it answers.
   - **Pictures (Covers & Scene Art):** Supports **Gemini**, **OpenRouter**, **OpenAI GPT Image**, or a local **ComfyUI** instance (with a curated 14-style prompt library and optional character portrait references).
   - **Audio & Voices:** Uses **Audio.cpp** locally for multi-voice narration, **Drama-3** per-line audio drama synthesis, and optional **ACE-Step** background music under exported MP3s.
   - **Search by meaning:** Uses built-in CPU embeddings (llama.cpp) or KoboldCPP when available.

2. **Create a story in New Story:**
   - Enter your **Story Prompt** (as brief or detailed as you like) and an optional **Author's Note** that guides every step of generation.
   - Choose your **Writing Mode**:
     - **Novel:** Standard prose manuscript.
     - **Full-Cast Novel:** Novel prose paired with a per-line performance sheet so every character voices their own dialogue in audio.
     - **Audio Drama:** Scripted format built for multi-voice audio production.
   - Set your target **Length**, **Point of View & Tense**, **Content Dial** (per-category levels and fade-to-black topics), and optionally enable **Book Series** or **Serial Fiction** mode.

3. **Generate & Guide:**
   - Click **Initiate Story** to generate the concept and story arc, then pause for review—or start **Autopilot** (or **Audio Autopilot**) to run through drafting and audio production automatically.
   - Set **Autopilot pause points** (after any scene, sequence, or act) and **token or spend caps**. Pressing **Stop** cancels the active model call immediately.

4. **Read, Edit & Export:**
   - Read your manuscript in the **Reading Room** with synchronized audio playback, keyboard shortcuts, and customizable typography, color schemes, and interface sizing.
   - Select any passage in the read view to **Edit** or **Rewrite** just that selection (with redline diffs, change tracking, and undo).
   - Export your finished work from the **Overview** page's **Export** menu in **EPUB** (portable archive including sequence audio, with or without the cast and lore), **PDF** (print-ready), **Markdown**, **MP3**, or **Script** format.

---

## Screenshots

### Story Overview
Reader-first Overview with live progress, folded sections, and a unified Export menu:

![EllipsisProse Story Overview](docs/screenshots/overview.png)

### New Story Setup
A sentence is enough to start. Set the length, and under **More options** choose **Novel**, **Full-Cast Novel** or **Audio Drama**, and a **Book Series** or **Serial Fiction**:

![New Story Setup](docs/screenshots/new-story.png)

### Outline & Scenes
Plan acts, sequences and scenes in the **Outline**, then open any scene in **Scenes** to read and change its plan and its text side by side:

![Outline](docs/screenshots/structure.png)

![Scenes](docs/screenshots/writer.png)

### Cast
Meet everyone in the story on short cards, **Open** one to read and edit their profile, backstory, interview, voice and what the story has made of them, and check the cast on the **Cast board**:

![Cast](docs/screenshots/cast.png)

### Reading Room
Read your finished chapters in a distraction-free literary layout with typography controls and integrated **Audio Playback**:

![Reading Room](docs/screenshots/reader.png)

### Settings & Author's Log
Configure cloud or local text, image, audio, and embedding backends in **Settings**, and see every call with its prompt, answer, tokens and cost in the **Author's Log**:

![Settings](docs/screenshots/settings.png)

![Author's Log](docs/screenshots/logs.png)

---

## Key Capabilities

- **Book Series & Serial Fiction:** Plan multi-book arcs with the Series Architect, track threads and layered secrets across books without early reveals, seed sequels, or run episodic serials with rotating casts.
- **Continuity & Quality Guardrails:**
  - **Telescoping Story Memory** and verified "Story So Far" summaries keep long novels coherent.
  - **Secret-Leak Protection** scrubs unrevealed secrets from prompts and checks finished scenes for accidental leaks.
  - **Dead-Character Check** prevents deceased characters from reappearing unannounced.
  - **Slop Audit & Name Banks** catch repetitive phrasing, AI clichés, and dialogue ping-pong, while suggesting grounded, era-appropriate names.
  - **Restore Points & Daily Backups** automatically snapshot your story before major rewrites, re-plans, or resets.
- **Cast & World Tools:** Genre-based **Cast Board** templates, a **World Builder** that turns a pitch into structured lore, opt-in lore review, and import support for **Character Cards** (V1/V2/V3 JSON/PNG, CHARX, Pygmalion, Backyard), **Markdown character sheets**, and **Lorebooks** (SillyTavern, NovelAI, Agnai, RisuAI).
- **Cost & Pipeline Visibility:** Track per-call token usage, cache hits, and estimated costs (including image and audio generation) in the **Author's Log**, and customize or export core system prompts with built-in guard rails in **Settings → Prompts**.

---

## What is this madness?!
EllipsisProse runs many LLM calls to draft your story from start to finished prose. The system relies on a series of distinct agents, each tasked with crafting part of the narrative structure, reviewing that structure, or polishing the generated content. Additional checks run throughout to ensure coherence, guard secrets, reduce "AI-isms," and track lore, events, and relationships. The end result is a story that fits your concept in a creative way, including complex characters, narrative threads, and reveals.

## Shut up and take my money!
I won't take your money—this is fully open source and freely offered. I wanted to see if I could make it, and I wanted cheap, personalized content to listen to on transit or when working out. I'm offering it here for anyone who wants to try it out, since I've spent a long time getting it to the quality it's at now.

As for the APIs, cost varies significantly depending on what you choose. **KoboldCPP** runs locally (I recommend `Qwen3.6-35B-A3B-Uncensored-HauhauCS-Aggressive`, personally) and is completely free and pretty fast if you have a dedicated GPU. When using cloud models, **DeepSeek Flash** via OpenRouter can generate a full novel for under \$2, **DeepSeek Pro** is closer to \$5–10, and **Claude** models cost more per token (with higher nuance and quality). Prompt caching is enabled automatically to keep repeat context costs down. Because EllipsisProse breaks the process down so thoroughly and guides each step with focused context, even smaller or local models produce genuinely enjoyable reading material.

---

## Working on the code

Run `npm ci` once, then `npm run check` before you commit. It runs every test layer (including unit tests, build, and responsive overflow audits) and ends with `ALL GOOD` or `FAILED`. `npm run check:quick` is the fast version for while you are editing.

- Testing guide: [docs/TESTING.md](docs/TESTING.md)
- Desktop build & packaging (`npm run dist`): [docs/DESKTOP.md](docs/DESKTOP.md)
