"""
Auth service.

Provides user registration, login and JWT token verification functionalities.
Uses passlib[bcrypt] for password hashing, python-jose for JWT processing.

Core functionalities:
    - hash_password / verify_password: Password hashing and verification based on bcrypt
    - create_token / verify_token: JWT token generation and verification
    - register_user / login_user: Complete registration and login business flow

Usage examples:
    from app.services.auth import register_user, login_user, verify_token

    # Register new user
    result = await register_user("user@example.com", "securepass123")
    # result = {"user_id": "...", "token": "...", "email": "...", "display_name": None}

    # Login
    result = await login_user("user@example.com", "securepass123")

    # Verify token
    user_id = verify_token(result["token"])  # Returns user_id or None
"""

from datetime import datetime, timezone, timedelta
from typing import Optional

from passlib.context import CryptContext
from jose import jwt, JWTError

from app.config import get_settings
from app.db.init import get_connection
from app.db import queries

# bcrypt context: uses bcrypt as the only hashing scheme, automatically handles salt and iterations
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    """
    Hash plaintext password using bcrypt.

    Automatically generates random salt internally, defaults to 12 iterations (bcrypt standard).

    Args:
        password: Plaintext password input by user

    Returns:
        bcrypt hash string, format is '$2b$12$...'
    """
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    """
    Verify if plaintext password matches the hash.

    Args:
        plain: Plaintext password input by user
        hashed: bcrypt hash stored in database

    Returns:
        True if password matches, False otherwise
    """
    return pwd_context.verify(plain, hashed)


def create_token(user_id: str) -> str:
    """
    Generate JWT token for specified user.

    Token payload contains:
        - sub: User ID (UUID string)
        - exp: Expiration time (UTC, controlled by settings.token_expire_days, default 7 days)

    Args:
        user_id: User's UUID string

    Returns:
        Encoded JWT token string
    """
    settings = get_settings()
    expire = datetime.now(timezone.utc) + timedelta(days=settings.token_expire_days)
    payload = {"sub": user_id, "exp": expire}
    return jwt.encode(payload, settings.secret_key, algorithm="HS256")


def verify_token(token: str) -> Optional[str]:
    """
    Verify JWT token and return user_id.

    Decodes token and checks signature and expiration time. If token is invalid, expired, or signature doesn't match,
    returns None uniformly (does not distinguish specific failure reasons to avoid information leakage).

    Args:
        token: JWT token string to verify

    Returns:
        user_id (string) if token is valid, None if invalid
    """
    try:
        settings = get_settings()
        payload = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
        return payload.get("sub")
    except JWTError:
        return None


async def register_user(
    email: str,
    password: str,
    display_name: Optional[str] = None,
    locale: str = "en",
) -> dict:
    """
    Register new user.

    Business flow:
    1. Check if email is already registered (uniqueness constraint)
    2. Hash password with bcrypt
    3. Write to users table
    4. Generate JWT token

    Args:
        email: User email address
        password: Plaintext password (min 8 chars, validated by Pydantic schema)
        display_name: Optional display name
        locale: UI language preference, 'en' or 'zh-CN'

    Returns:
        Dictionary containing registration result:
        {
            "user_id": "uuid-string",
            "token": "jwt-token-string",
            "email": "user@example.com",
            "display_name": "User Name" | None
        }

    Raises:
        ValueError: Email already registered
    """
    db = await get_connection()
    try:
        # Check email uniqueness
        existing = await queries.get_user_by_email(db, email)
        if existing:
            raise ValueError("Email already registered")

        # Hash password and create user
        password_hash = hash_password(password)
        user_id = await queries.create_user(db, email, password_hash, display_name, locale)

        # Generate auth token
        token = create_token(user_id)
        return {
            "user_id": user_id,
            "token": token,
            "email": email,
            "display_name": display_name,
        }
    finally:
        await db.close()


async def login_user(email: str, password: str) -> dict:
    """
    Verify user credentials and login.

    Business flow:
    1. Query user by email
    2. Verify password hash
    3. Generate new JWT token

    Security design: Returns the same "Invalid credentials" error whether
    email doesn't exist or password is wrong, preventing user enumeration attacks.

    Args:
        email: User email address
        password: Plaintext password

    Returns:
        Dictionary containing login result:
        {
            "user_id": "uuid-string",
            "token": "jwt-token-string",
            "display_name": "User Name" | None
        }

    Raises:
        ValueError: Email not found or wrong password (unified "Invalid credentials" error)
    """
    db = await get_connection()
    try:
        user = await queries.get_user_by_email(db, email)
        if not user or not verify_password(password, user["password_hash"]):
            raise ValueError("Invalid credentials")
        token = create_token(user["id"])
        return {
            "user_id": user["id"],
            "token": token,
            "display_name": user.get("display_name"),
        }
    finally:
        await db.close()
