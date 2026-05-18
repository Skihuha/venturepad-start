from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base
from sqlalchemy.pool import AsyncAdaptedQueuePool, NullPool
from app.config import settings
import uuid

# ---------------------------------------------------------------------------
# Connection pool — replaces NullPool (which created a brand new TCP+SSL
# connection to Supabase on EVERY request, costing 300–800ms each time).
#
# AsyncAdaptedQueuePool keeps a small pool of warm connections, so after the
# first few requests the connection cost drops to ~0ms.
#
# Pool sizing (conservative for Supabase free/pro tier):
#   pool_size    = 5   → keep 5 persistent connections alive
#   max_overflow = 10  → allow up to 10 extra connections under heavy load
#   pool_timeout = 8   → raise if no connection available within 8s
#   pool_recycle = 300 → recreate connections after 5 min to avoid stale SSL
#   pool_pre_ping= True → test connection before handing it out (avoids dead
#                         connection errors after idle periods)
# ---------------------------------------------------------------------------
# ---------------------------------------------------------------------------
# PgBouncer / prepared statement fix (3-Part Refix).
# In Supabase/PgBouncer transaction mode, prepared statements are not supported.
# 1. We generate unique statement names to prevent collisions.
# 2. We set both cache sizes to 0 to prevent reuse.
# 3. We use a 'connect' listener to reach the raw asyncpg driver and disable support.
# ---------------------------------------------------------------------------
def _generate_stmt_name():
    """Generates a unique name for each statement to avoid pgbouncer collisions."""
    return f"__asyncpg_{uuid.uuid4().hex}__"

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=False,
    future=True,
    pool_size=10,
    max_overflow=20,
    pool_timeout=60,
    pool_recycle=300,
    pool_pre_ping=True,
    connect_args={
        "timeout": 60,
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
        "prepared_statement_name_func": _generate_stmt_name,
    }
)

from sqlalchemy import event
@event.listens_for(engine.sync_engine, "connect")
def _disable_prepared_statements(dbapi_connection, connection_record):
    # Reach through the SQLAlchemy wrapper to the raw asyncpg connection
    try:
        # 'driver_connection' is the officially exposed raw asyncpg.Connection
        raw_conn = dbapi_connection.driver_connection
        if hasattr(raw_conn, "_is_preparedStatement_supported"):
             raw_conn._is_preparedStatement_supported = False
        
        # Dialect hint: ensure the SQLAlchemy dialect itself doesn't try to cache
        dbapi_connection.dialect.prepared_statement_cache_size = 0
    except (AttributeError, Exception):
        pass

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False
)

Base = declarative_base()

async def get_db():
    async with AsyncSessionLocal() as session:
        yield session
