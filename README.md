# TuneMuse 🎵

> 💡 **Note**: This project uses the [spec-kit](https://github.com/github/spec-kit) standard process to generate `tasks.md`, but is implemented using the extension feature [spec-kit-agent-assign](https://github.com/xymelon/spec-kit-agent-assign). For comparison, you can check out the implementation using the standard spec-kit process here: [tune-muse](https://github.com/xymelon/tune-muse).

![TuneMuse App](./home.png)

TuneMuse is an AI-powered music recommendation application that analyzes your vocal profile and suggests songs tailored to your unique voice. By extracting audio features and analyzing dimensions like pitch, rhythm, mood, timbre, and expression, TuneMuse provides personalized song directions and matching confidences.

## Features

- **Live Recording & Analysis**: Record your singing directly in the browser and get an instant vocal profile.
- **Audio Upload**: Upload existing audio files (MP3, WAV, M4A, OGG) for analysis.
- **Visual Vocal Profile**: Discover your unique vocal characteristics including melody range, rhythm patterns, mood tendency, and timbre type.
- **Personalized Recommendations**: Receive explainable song directions (genres, tempo ranges, vocal difficulty) tailored to your voice.
- **History & Comparison**: Track your vocal development and compare past analysis sessions.
- **Privacy-First**: Minimal audio data processing; raw audio is not stored on the servers.

## Tech Stack

- **Frontend**: React, TypeScript, Vite
- **Backend**: Python, FastAPI, SQLite, Anthropic API

## Project Structure

- `frontend/`: React application containing UI components, audio recording/upload services, and visualizations.
- `backend/`: FastAPI application handling audio extraction, LLM-based recommendations, and user session storage.
- `specs/`: Product specifications, agent assignments, and feature requirements.

## Configuration Files

The application requires specific configurations to connect the frontend and backend, as well as external APIs.

### Backend Configuration (`backend/.env`)

The backend relies on environment variables. You must copy `backend/.env.example` to `backend/.env` and fill in the required values:

- `ANTHROPIC_API_KEY`: **Required**. Your Anthropic API key for generating AI music recommendations.
- `DATABASE_URL`: Database connection string (default: `sqlite:///./tunemuse.db`).
- `CORS_ORIGINS`: Allowed CORS origins for frontend communication (default: `http://localhost:5173`).
- `SECRET_KEY`: JWT signing key for user sessions (must be changed in production).
- `TOKEN_EXPIRE_DAYS`: JWT token validity duration in days (default: `7`).
- `LLM_TIMEOUT`: Timeout for Anthropic API calls in seconds (default: `5`).
- `MIN_SIGNAL_QUALITY`: Minimum threshold for acceptable audio quality (0.0 to 1.0, default: `0.3`).

*Related file: `backend/app/config.py` uses Pydantic Settings to load and validate these variables.*

### Frontend Configuration (`frontend/vite.config.ts`)

The Vite configuration manages the frontend development server and testing environment:

- **API Proxy**: In development, all requests to `/api` are automatically proxied to `http://localhost:8000` to bypass CORS restrictions and connect seamlessly to the local backend.
- **Testing**: Configured with Vitest and `jsdom` to simulate the browser environment for Web Audio API testing.

## Getting Started

### 1. Prerequisites

- Node.js (v18 or higher)
- Python (v3.10 or higher)

### 2. Backend Setup

```bash
cd backend

# Create and activate a virtual environment
python -m venv venv
source venv/bin/activate  # On Windows use: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Set up environment variables
cp .env.example .env
# Important: Open backend/.env and add your ANTHROPIC_API_KEY

# Run the backend development server
uvicorn app.main:app --reload
```
The backend API will be available at `http://localhost:8000`.

### 3. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Run the frontend development server
npm run dev
```
The frontend application will be available at `http://localhost:5173`.

## License

This project is licensed under the MIT License.
