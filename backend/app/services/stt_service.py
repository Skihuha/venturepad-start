import os
from io import BytesIO
from typing import Optional
import openai
from app.config import settings

class STTService:
    def __init__(self):
        self.client = None
        self.model = "whisper-1"
        if settings.GROQ_API_KEY and settings.GROQ_API_KEY not in ("", "placeholder"):
            self.client = openai.AsyncOpenAI(api_key=settings.GROQ_API_KEY, base_url="https://api.groq.com/openai/v1")
            self.model = "whisper-large-v3"
        elif settings.OPENAI_API_KEY and settings.OPENAI_API_KEY not in ("", "placeholder"):
            self.client = openai.AsyncOpenAI(api_key=settings.OPENAI_API_KEY)

    async def transcribe_audio(self, audio_bytes: bytes, filename: str = "audio.webm") -> Optional[str]:
        """
        Transcribes audio using OpenAI Whisper (v1).
        Supports webm, mp3, m4a, wav, etc.
        """
        if not self.client:
            print("[STT] OpenAI Client not configured — Whisper transcription skipped.")
            return None

        try:
            # Create a file-like object for the OpenAI SDK
            audio_file = ("audio.webm", audio_bytes, "audio/webm")
            
            # Use configured model
            response = await self.client.audio.transcriptions.create(
                model=self.model,
                file=audio_file,
                response_format="text"
            )
            return response
        except Exception as e:
            print(f"[STT] Whisper transcription failed: {e}")
            return None

stt_service = STTService()
