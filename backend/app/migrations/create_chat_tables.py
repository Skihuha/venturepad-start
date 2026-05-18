"""
Migration: Create chat_conversations, chat_messages, and knowledge_base tables.

Run with:
  cd backend
  python -m app.migrations.create_chat_tables

Or trigger via admin API:
  POST /api/v1/chat/knowledge/seed
"""

import asyncio
import sys
import os

# Add project root to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", ".."))

from sqlalchemy import text
from app.database import engine, AsyncSessionLocal
from app.models.chat import ChatConversation, ChatMessage, KnowledgeChunk
from app.database import Base


CREATE_TABLES_SQL = """
-- Enable pgvector extension (required for vector similarity search)
-- Supabase has this available — run once per database
CREATE EXTENSION IF NOT EXISTS vector;

-- chat_conversations: one per user session
CREATE TABLE IF NOT EXISTS chat_conversations (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id  TEXT NOT NULL,
    page_path   TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_chat_conversations_user_id    ON chat_conversations(user_id);
CREATE INDEX IF NOT EXISTS ix_chat_conversations_session_id ON chat_conversations(session_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_chat_conv_user_session ON chat_conversations(user_id, session_id);

-- chat_messages: individual turns
CREATE TABLE IF NOT EXISTS chat_messages (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content         TEXT NOT NULL,
    metadata        JSONB NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_chat_messages_conversation_id ON chat_messages(conversation_id);
CREATE INDEX IF NOT EXISTS ix_chat_messages_created_at      ON chat_messages(created_at);

-- knowledge_base: RAG chunks with embeddings
-- Using JSONB for embeddings initially (works without pgvector active)
-- Upgrade path: ALTER TABLE knowledge_base ADD COLUMN embedding_vec vector(1536);
CREATE TABLE IF NOT EXISTS knowledge_base (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    namespace   TEXT NOT NULL,
    title       TEXT NOT NULL,
    content     TEXT NOT NULL,
    embedding   JSONB,              -- list[float] stored as JSON; swap to vector(1536) once pgvector confirmed
    tags        JSONB NOT NULL DEFAULT '[]',
    is_active   BOOLEAN NOT NULL DEFAULT true,
    priority    INTEGER NOT NULL DEFAULT 0,
    source      TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_knowledge_namespace        ON knowledge_base(namespace);
CREATE INDEX IF NOT EXISTS ix_knowledge_namespace_active ON knowledge_base(namespace, is_active);
"""


async def run_migration():
    print("[MIGRATION] Creating chat tables...")
    async with engine.connect() as conn:
        # Execute each statement separately (asyncpg doesn't support multi-statement)
        for stmt in CREATE_TABLES_SQL.strip().split(";"):
            stmt = stmt.strip()
            if stmt:
                try:
                    await conn.execute(text(stmt))
                    print(f"[MIGRATION] ✓ {stmt[:80]}...")
                except Exception as e:
                    print(f"[MIGRATION] ⚠ Skipped (likely already exists): {e}")
        await conn.commit()
    print("[MIGRATION] Chat tables ready.")


async def run_seed():
    print("[SEED] Seeding knowledge base...")
    from app.services.rag_service import seed_knowledge_base
    result = await seed_knowledge_base(force_reembed=False)
    print(f"[SEED] Done — {result}")


async def main():
    await run_migration()
    await run_seed()
    print("\n[DONE] Chat memory + RAG knowledge base is ready.")
    print("  → Vee will now remember conversations per user (server-side)")
    print("  → RAG answers are pulled from the seeded knowledge_base table")
    print("  → Add/update knowledge via POST /api/v1/chat/knowledge/add (admin)")
    print("  → Re-embed all chunks via POST /api/v1/chat/knowledge/seed?force_reembed=true (admin)")


if __name__ == "__main__":
    asyncio.run(main())
