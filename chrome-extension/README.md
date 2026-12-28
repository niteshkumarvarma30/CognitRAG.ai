# Cognitrag Chrome Extension (Manifest V3)

Local & Production Side Panel for asking your Cognitrag workspace via **Voice or Text** directly beside GitHub, Jira, Slack, and Notion.

## How to Load Locally (3 Steps)
1. Start the backend locally:
   ```powershell
   & "c:\AI\Projects\RAG SaaS\.venv\Scripts\python.exe" -m uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload
   ```
2. Open **`chrome://extensions`** in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select `c:\AI\Projects\RAG SaaS\chrome-extension`.

## Features Included
- **Environment Switcher:** Toggle between **Localhost (`http://localhost:8000`)** and **Production Cloud Run**.
- **Active Tab Context:** Automatically reads ticket/PR IDs (`PR #4512`, `BILL-101`, `RFC-101`, `#channel`) from GitHub, Jira, Slack, and Notion.
- **Voice Fast-Path Integration:** Streams SSE answers from `POST /api/v1/voice/query` with live `TTFT`, `TTFS`, and `Total` metrics + clickable Citation Cards.
- **Zero-Cost Local Voice:** Uses browser `SpeechRecognition` (`en-IN`) + `speechSynthesis` with barge-in cancel (ready to swap in Pipecat WebRTC).
