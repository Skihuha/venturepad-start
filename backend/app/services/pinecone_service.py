import asyncio
from typing import List, Optional
from openai import AsyncOpenAI
from pinecone import Pinecone

from app.config import settings


class PineconeService:
    """
    Wrapper around Pinecone vector search.

    Uses LAZY initialisation — no network call happens at import time.
    The Pinecone index connection is only attempted the first time a search
    is actually requested.  This keeps startup fast and prevents a 404 (index
    not yet created) from printing errors on every backend restart.
    """

    def __init__(self):
        self._pc: Optional[Pinecone] = None
        self._index = None
        self._index_ready: Optional[bool] = None   # None = not attempted yet

        self.openai_client = None
        if settings.OPENAI_API_KEY and settings.OPENAI_API_KEY != "placeholder":
            self.openai_client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)

    # ------------------------------------------------------------------
    # Lazy index accessor
    # ------------------------------------------------------------------
    def _get_index(self):
        """Return the Pinecone index, connecting on first call. Returns None if unavailable."""
        if self._index_ready is True:
            return self._index
        if self._index_ready is False:
            return None  # already tried and failed — don't retry every call

        # First attempt
        api_key = settings.PINECONE_API_KEY
        if not api_key or api_key == "placeholder":
            self._index_ready = False
            return None

        try:
            self._pc = Pinecone(api_key=api_key)
            index_name = settings.PINECONE_INDEX or "ventureprep"
            self._index = self._pc.Index(index_name)
            self._index_ready = True
            return self._index
        except Exception as e:
            self._index_ready = False
            # Only log once — not on every request
            print(f"[PineconeService] Index unavailable ('{e}'). Semantic search disabled.")
            return None

    # ------------------------------------------------------------------
    # Embeddings
    # ------------------------------------------------------------------
    async def get_embedding(self, text: str) -> List[float]:
        """Generate an OpenAI text embedding asynchronously."""
        if not self.openai_client:
            return [0.0] * 1536  # zero vector fallback

        response = await self.openai_client.embeddings.create(
            input=text,
            model="text-embedding-3-small",
        )
        return response.data[0].embedding

    # ------------------------------------------------------------------
    # Search
    # ------------------------------------------------------------------
    def _sync_query(self, vector: List[float], top_k: int, filter_args: Optional[dict]) -> List[str]:
        """Synchronous Pinecone query (run in thread executor)."""
        index = self._get_index()
        if not index:
            return []

        res = index.query(
            vector=vector,
            top_k=top_k,
            include_metadata=False,
            filter=filter_args if filter_args else None,
        )
        return [match.id for match in res.matches]

    async def search_investors(
        self, query: str, top_k: int = 20, filters: Optional[dict] = None
    ) -> List[str]:
        """
        Embed the query and search Pinecone.
        Returns a list of matching investor UUIDs (empty list if unavailable).
        """
        if not query:
            return []

        vector = await self.get_embedding(query)
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(None, self._sync_query, vector, top_k, filters)


pinecone_service = PineconeService()
