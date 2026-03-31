"""
Auth API routes.

Provides user registration and login endpoints:
    - POST /api/v1/auth/register: Create new user account
    - POST /api/v1/auth/login: Verify credentials and return JWT token

All endpoints return unified AuthResponse format, error responses follow ErrorResponse specification.

Usage examples:
    # Register
    POST /api/v1/auth/register
    {"email": "user@example.com", "password": "securepass", "display_name": "Alice"}
    -> 201 {"user_id": "...", "token": "...", "email": "...", "display_name": "Alice"}

    # Login
    POST /api/v1/auth/login
    {"email": "user@example.com", "password": "securepass"}
    -> 200 {"user_id": "...", "token": "...", "display_name": "Alice"}
"""

from fastapi import APIRouter, HTTPException

from app.models.schemas import AuthRequest, RegisterRequest, AuthResponse
from app.services.auth import register_user, login_user

router = APIRouter(prefix="/auth")


@router.post("/register", response_model=AuthResponse, status_code=201)
async def register(request: RegisterRequest):
    """
    Register new user.

    Returns 201 and AuthResponse containing JWT token on success.
    Returns 409 Conflict if email already exists.
    """
    try:
        result = await register_user(
            request.email,
            request.password,
            request.display_name,
            request.locale or "en",
        )
        return AuthResponse(**result)
    except ValueError as e:
        if "already registered" in str(e):
            raise HTTPException(
                status_code=409,
                detail={"error": "conflict", "message": str(e)},
            )
        raise HTTPException(
            status_code=400,
            detail={"error": "bad_request", "message": str(e)},
        )


@router.post("/login", response_model=AuthResponse)
async def login(request: AuthRequest):
    """
    User login.

    Returns 200 and AuthResponse containing JWT token on success.
    Returns 401 Unauthorized if credentials invalid (does not distinguish between non-existent email and incorrect password).
    """
    try:
        result = await login_user(request.email, request.password)
        return AuthResponse(**result)
    except ValueError:
        raise HTTPException(
            status_code=401,
            detail={
                "error": "unauthorized",
                "message": "Invalid email or password.",
            },
        )
