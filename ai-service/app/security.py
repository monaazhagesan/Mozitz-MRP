from fastapi import Header, HTTPException, status

from app.config import settings


async def verify_internal_key(x_internal_api_key: str = Header(default="")) -> None:
    """Requires the caller (Laravel) to present the shared secret.

    If no key is configured (local dev with AI_COUNT_INTERNAL_API_KEY unset),
    the check is skipped so the POC can run without extra setup.
    """
    if not settings.internal_api_key:
        return

    if x_internal_api_key != settings.internal_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal API key.",
        )
