from typing import Any, Dict, Optional


class OpenSkyAPIError(Exception):
    """API-level error with optional status code and metadata."""

    def __init__(self, message: str, status_code: Optional[int] = None, payload: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.status_code = status_code
        self.payload = payload or {}
