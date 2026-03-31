"""
TuneMuse API main entry point.

FastAPI application setup including CORS middleware, database initialization,
route mounting, and health check endpoint.

How to start:
    uvicorn app.main:app --reload

Environment variables:
    CORS_ORIGINS: Allowed cross-origin sources, comma-separated (default "http://localhost:5173")
"""

import logging
import os
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRouter

from app.db.init import init_database
from app.models.schemas import HealthResponse
from app.api.analyze import router as analyze_router
from app.api.auth import router as auth_router
from app.api.sessions import router as sessions_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan management: initialize database on startup."""
    await init_database()
    yield


app = FastAPI(
    title="TuneMuse API",
    description="AI Music Recommendation via Vocal Analysis",
    version="0.1.0",
    lifespan=lifespan,
)

# ---------------------------------------------------------------------------
# CORS configuration
# ---------------------------------------------------------------------------
# Read allowed cross-origin sources from environment variable, supports comma-separated domains
# Default allows Vite dev server address
cors_origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in cors_origins],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Request logging middleware
# ---------------------------------------------------------------------------
# Configure structured logging, record method, path, status code, and duration for each request
# Note: In FastAPI/Starlette, middleware registered later executes first (onion model),
# so this middleware is registered after CORS to capture all requests (including CORS preflight)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("tunemuse")


@app.middleware("http")
async def log_requests(request: Request, call_next):
    """Log each API request's method, path, response status, and duration."""
    start_time = time.time()
    try:
        response = await call_next(request)
        duration_ms = (time.time() - start_time) * 1000
        logger.info(
            "%s %s → %d (%.1fms)",
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
        )
        return response
    except Exception as exc:
        duration_ms = (time.time() - start_time) * 1000
        logger.error(
            "%s %s → ERROR (%.1fms): %s",
            request.method,
            request.url.path,
            duration_ms,
            str(exc),
            exc_info=True,
        )
        raise


# ---------------------------------------------------------------------------
# API v1 routes
# ---------------------------------------------------------------------------
api_router = APIRouter(prefix="/api/v1")


@api_router.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint for monitoring and load balancer probing."""
    return HealthResponse()


api_router.include_router(analyze_router)
api_router.include_router(auth_router)
api_router.include_router(sessions_router)

app.include_router(api_router)
