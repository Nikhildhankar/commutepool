import time
from collections import defaultdict, deque

from fastapi import HTTPException, status


class SlidingWindowRateLimiter:
    """In-memory sliding-window rate limiter keyed by action+identifier with stale key pruning."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 60) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def _prune_if_needed(self, now: float) -> None:
        if len(self._hits) <= 512:
            return
        stale_keys = [
            k
            for k, bucket in self._hits.items()
            if not bucket or (now - bucket[-1]) > self.window_seconds * 5
        ]
        for k in stale_keys:
            self._hits.pop(k, None)

    def check(
        self,
        key: str,
        max_attempts: int | None = None,
        window_seconds: int | None = None,
    ) -> None:
        """Record an attempt and raise HTTP 429 if limit is exceeded."""
        limit = max_attempts if max_attempts is not None else self.max_attempts
        window = window_seconds if window_seconds is not None else self.window_seconds
        now = time.monotonic()
        self._prune_if_needed(now)
        cutoff = now - window
        bucket = self._hits[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "rate_limited",
                    "message": "Too many attempts. Try again in a minute.",
                },
            )
        bucket.append(now)

    def reset(self) -> None:
        """Clear all recorded hits (for test isolation)."""
        self._hits.clear()


rate_limiter = SlidingWindowRateLimiter(max_attempts=5, window_seconds=60)
