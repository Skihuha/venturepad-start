"""
Thin Redis cache utility.
Usage:
    from app.services.cache_service import cache
    data = await cache.get("key")
    await cache.set("key", json_serializable_value, ttl=300)
    await cache.delete("key")
"""
import json
import logging
from typing import Any, Optional

logger = logging.getLogger(__name__)

_redis_client = None
_redis_unavailable = False   # avoid hammering a down Redis on every request


async def _get_redis():
    global _redis_client, _redis_unavailable
    if _redis_unavailable:
        return None
    if _redis_client is not None:
        return _redis_client
    try:
        import redis.asyncio as aioredis
        from app.config import settings
        client = aioredis.from_url(settings.REDIS_URL, decode_responses=True, socket_connect_timeout=2)
        await client.ping()
        _redis_client = client          # only set AFTER successful ping
        logger.info("[CACHE] Redis connected")
        return _redis_client
    except Exception as e:
        _redis_unavailable = True       # stop retrying until process restart
        logger.warning(f"[CACHE] Redis unavailable — caching disabled: {e}")
        return None


class CacheService:
    async def get(self, key: str) -> Optional[Any]:
        try:
            r = await _get_redis()
            if not r:
                return None
            raw = await r.get(key)
            if raw is None:
                return None
            return json.loads(raw)
        except Exception as e:
            logger.debug(f"[CACHE] get({key}) failed: {e}")
            return None

    async def set(self, key: str, value: Any, ttl: int = 300) -> None:
        try:
            r = await _get_redis()
            if not r:
                return
            await r.setex(key, ttl, json.dumps(value, default=str))
        except Exception as e:
            logger.debug(f"[CACHE] set({key}) failed: {e}")

    async def delete(self, key: str) -> None:
        try:
            r = await _get_redis()
            if not r:
                return
            await r.delete(key)
        except Exception as e:
            logger.debug(f"[CACHE] delete({key}) failed: {e}")

    async def delete_prefix(self, prefix: str) -> None:
        """Delete every key starting with `prefix`. Uses SCAN (not KEYS) so it doesn't
        block a shared Redis instance while iterating a potentially large keyspace."""
        try:
            r = await _get_redis()
            if not r:
                return
            async for key in r.scan_iter(match=f"{prefix}*"):
                await r.delete(key)
        except Exception as e:
            logger.debug(f"[CACHE] delete_prefix({prefix}) failed: {e}")

    async def ping(self) -> bool:
        """Live check for /health — bypasses the sticky _redis_unavailable
        flag so a health probe reflects current reality, not a connection
        blip from minutes ago that never gets retried until process restart."""
        try:
            import redis.asyncio as aioredis
            from app.config import settings
            client = aioredis.from_url(settings.REDIS_URL, decode_responses=True, socket_connect_timeout=2)
            try:
                await client.ping()
                return True
            finally:
                await client.aclose()
        except Exception:
            return False


cache = CacheService()
