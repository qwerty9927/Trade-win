"""CORS policy: explicit origins only, no credentials."""

from collections.abc import Sequence

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config.settings import validate_cors_origins

ALLOWED_METHODS = ["GET", "POST", "PATCH", "DELETE"]
ALLOWED_HEADERS = ["Content-Type", "Authorization"]


def configure_cors(app: FastAPI, origins: Sequence[str]) -> None:
    """Validate allowed origins and attach Starlette CORSMiddleware."""
    origin_list = validate_cors_origins(origins)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origin_list,
        allow_credentials=False,
        allow_methods=ALLOWED_METHODS,
        allow_headers=ALLOWED_HEADERS,
    )
