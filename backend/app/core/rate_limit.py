import time
from collections import defaultdict
from threading import Lock
from fastapi import HTTPException, Request, status

_BUCKETS: dict = defaultdict(list)
_LOCK = Lock()


def rate_limit(max_requests: int = 8, window_seconds: int = 300):
    """Sliding-window rate limiter dependency to protect login & PIN endpoints against brute-force attacks."""
    def _checker(request: Request):
        ip = request.client.host if request.client else "unknown"
        key = f"{ip}:{request.url.path}"
        now = time.time()
        cutoff = now - window_seconds
        with _LOCK:
            timestamps = [t for t in _BUCKETS[key] if t > cutoff]
            if len(timestamps) >= max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many attempts. Please wait a few minutes and try again.",
                    headers={"Retry-After": str(window_seconds)},
                )
            timestamps.append(now)
            _BUCKETS[key] = timestamps
    return _checker


def reset_rate_limits():
    """Helper for test isolation."""
    with _LOCK:
        _BUCKETS.clear()
