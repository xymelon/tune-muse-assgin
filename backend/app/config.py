"""
Application configuration module.

Uses Pydantic Settings to load configuration from environment variables, with .env file support.
"""

from functools import lru_cache
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """
    TuneMuse application configuration.

    All configuration values are read from environment variables, with automatic .env file loading support.
    """

    # Anthropic API key (used for LLM recommendation refinement)
    anthropic_api_key: str = ""

    # Database connection URL
    database_url: str = "sqlite:///./tunemuse.db"

    # CORS allowed origins (comma-separated)
    cors_origins: str = "http://localhost:5173"

    # JWT signing key
    secret_key: str = "dev-secret-key-change-in-production"

    # JWT token expiration time (days)
    token_expire_days: int = 7

    # LLM call timeout (seconds)
    llm_timeout: int = 5

    # Minimum signal quality score threshold
    min_signal_quality: float = 0.3

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": False,
    }

    @property
    def db_path(self) -> str:
        """Extract the actual file path from database_url."""
        if self.database_url.startswith("sqlite:///"):
            return self.database_url[len("sqlite:///"):]
        return "./tunemuse.db"


@lru_cache
def get_settings() -> Settings:
    """Get the global configuration singleton (cached)."""
    return Settings()
