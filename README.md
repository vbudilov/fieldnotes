# Smart Notepad

A desktop notetaking app for sales engineers with AI-powered live suggestions and deal analysis. Built with Tauri 2, React, and TypeScript.

## Features

- **3-panel layout** with collapsible side panels
  - **Left panel** — Notes list, search, tags
  - **Middle panel** — Rich note editor with formatting toolbar
  - **Right panel** — AI assistant with deal health scoring, smart suggestions, and quick actions
- **Live AI analysis** — Detects action items, pain points, stakeholders, pricing discussions, and technical requirements as you type
- **Deal health scoring** — Sentiment-based metric to gauge deal progress
- **Dark theme** optimized for long work sessions

## Prerequisites

- [Rust](https://www.rust-lang.org/tools/install) (latest stable)
- [Node.js](https://nodejs.org/) >= 20.19 or >= 22.12
- [mise](https://mise.jdx.dev/) (recommended) or any Node version manager

### macOS additional requirements

- Xcode Command Line Tools: `xcode-select --install`

### Linux additional requirements

- System dependencies for Tauri: https://v2.tauri.app/start/prerequisites/#linux

## Installation

```bash
# Clone the repository
git clone <repo-url>
cd notepad

# Install Node.js dependencies
npm install
```

## Development

```bash
# Start the app in development mode (hot-reload enabled)
npm run tauri dev
```

This launches both the Vite dev server (frontend) and the Tauri/Rust backend with hot-reloading.

## Amazon Bedrock

Open Settings, choose OpenAI or Claude, and select **AWS Bedrock**. Enter:

- A long-term or short-term Amazon Bedrock API key
- The AWS Region where the selected model is available
- A preset model or a custom foundation model/inference profile ID

The app uses the Bedrock Runtime Converse API. OpenAI models available through
Bedrock are the GPT OSS models; OpenAI GPT-5 and Codex API model IDs are not
Amazon Bedrock model IDs.

## Building for Production

```bash
# Build the distributable desktop app
npm run tauri build
```

The built application will be in `src-tauri/target/release/bundle/`:
- **macOS**: `.dmg` and `.app` in `bundle/dmg/` and `bundle/macos/`
- **Linux**: `.deb` and `.AppImage` in `bundle/deb/` and `bundle/appimage/`
- **Windows**: `.msi` and `.exe` in `bundle/msi/` and `bundle/nsis/`

## Project Structure

```
notepad/
├── src/                    # React frontend
│   ├── components/
│   │   ├── LeftPanel.tsx   # Notes navigation & search
│   │   ├── NoteEditor.tsx  # Main note editing area
│   │   └── RightPanel.tsx  # AI suggestions & analysis
│   ├── App.tsx             # Main app layout
│   └── main.tsx            # Entry point
├── src-tauri/              # Tauri/Rust backend
│   ├── src/
│   │   ├── main.rs
│   │   └── lib.rs
│   └── tauri.conf.json     # Tauri configuration
├── mise.toml               # Node.js version pinning
└── package.json
```

## Troubleshooting

**Port 1420 already in use:**
```bash
lsof -ti :1420 | xargs kill -9
npm run tauri dev
```

**Wrong Node.js version:**
The project uses mise to pin Node.js 22. If you see Vite errors about Node version:
```bash
mise install
mise exec -- npm run tauri dev
```

## License

MIT
