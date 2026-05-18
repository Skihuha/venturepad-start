"""
Chat Models — Persistent Conversation Memory + Knowledge Base

Tables:
  chat_conversations  — one per user session (groups messages)
  chat_messages       — individual turns in a conversation
  knowledge_base      — RAG chunks with pgvector embeddings
"""

import uuid
from datetime import datetime
from sqlalchemy import (
    Column, String, Text, Boolean, DateTime,
    ForeignKey, Integer, Index, text
)
from sqlalchemy.dialects.postgresql import UUID, JSONB, ARRAY
from sqlalchemy.orm import relationship
from app.database import Base


class ChatConversation(Base):
    """Groups messages into a logical session for a user."""
    __tablename__ = "chat_conversations"

    id         = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id    = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = Column(String, nullable=False, index=True)   # client-generated UUID per tab/session
    page_path  = Column(String, nullable=True)                # page user was on when session started
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

    messages = relationship("ChatMessage", back_populates="conversation", cascade="all, delete-orphan",
                            order_by="ChatMessage.created_at")


class ChatMessage(Base):
    """A single turn (user or assistant) in a conversation."""
    __tablename__ = "chat_messages"

    id              = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    conversation_id = Column(UUID(as_uuid=True), ForeignKey("chat_conversations.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    role            = Column(String, nullable=False)          # "user" | "assistant"
    content         = Column(Text, nullable=False)
    msg_metadata    = Column("metadata", JSONB, server_default="{}")  # page, escalated_to_whatsapp
    created_at      = Column(DateTime(timezone=True), server_default=text("now()"))

    conversation = relationship("ChatConversation", back_populates="messages")


class KnowledgeChunk(Base):
    """
    RAG knowledge base — platform docs, FAQs, pricing, feature guides.
    Embeddings stored as JSONB float arrays (pgvector-compatible without needing pgvector extension active).
    In Supabase, upgrade to vector(1536) after running: CREATE EXTENSION IF NOT EXISTS vector;
    """
    __tablename__ = "knowledge_base"

    id          = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    namespace   = Column(String, nullable=False, index=True)  # "agent0", "deck", "general", etc.
    title       = Column(String, nullable=False)              # short label for admin UI
    content     = Column(Text, nullable=False)                # the actual knowledge text
    # Embedding stored as JSONB float array — swap to vector(1536) once pgvector is confirmed active
    embedding   = Column(JSONB, nullable=True)                # list[float] length 1536
    tags        = Column(JSONB, server_default="[]")          # e.g. ["pricing", "credits"]
    is_active   = Column(Boolean, default=True)
    priority    = Column(Integer, default=0)                  # higher = returned first when scores are equal
    source      = Column(String, nullable=True)               # "seed_script", "admin_ui", "auto"
    created_at  = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at  = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

    __table_args__ = (
        Index("ix_knowledge_namespace_active", "namespace", "is_active"),
    )
