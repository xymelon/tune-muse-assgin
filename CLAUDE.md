# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TuneMuse — AI music recommendation via vocal analysis. Users record/upload audio, system analyzes vocal traits (melody, rhythm, mood, timbre), and recommends song directions using Anthropic Claude API.

## Architecture

- **Frontend** (`frontend/`): React 19 + TypeScript + Vite + React Router
- **Backend** (`backend/`): Python FastAPI + SQLite (aiosqlite) + librosa + Anthropic SDK
- API routes mounted at `/api/v1` (see `backend/app/main.py`)
- Frontend proxies `/api` to `http://localhost:8000` in dev (vite.config.ts)

### Backend structure (`backend/app/`)
- `api/` — Route handlers: `analyze.py` (audio analysis), `auth.py` (JWT auth), `sessions.py` (history)
- `services/` — Business logic: `audio_extractor.py`, `vocal_analyzer.py`, `recommendation.py`, `llm_client.py`, `auth.py`
- `models/schemas.py` — Pydantic request/response models
- `db/` — SQLite init and queries
- `config.py` — Pydantic Settings (loads from `.env`)

### Frontend structure (`frontend/src/`)
- `pages/` — HomePage, AnalysisPage, HistoryPage, ComparePage
- `components/` — AudioRecorder, AudioUploader, VocalProfile, Recommendations
- `services/` — `api.ts`, `audioRecorder.ts`, `audioAnalyzer.ts`, `qualityChecker.ts`

## Commands

### Backend
```bash
cd backend
source venv/bin/activate
uvicorn app.main:app --reload          # dev server on :8000
pytest                                  # all tests
pytest tests/unit/                      # unit tests only
pytest tests/unit/test_foo.py::test_bar # single test
ruff check .                            # lint
```

### Frontend
```bash
cd frontend
npm run dev              # dev server on :5173
npm run build            # typecheck + production build
npm run test             # vitest (single run)
npm run test:watch       # vitest (watch mode)
npm run lint             # eslint
npm run format           # prettier write
npm run format:check     # prettier check
```

## Environment

Backend requires `backend/.env` (copy from `.env.example`). Key var: `ANTHROPIC_API_KEY`.
