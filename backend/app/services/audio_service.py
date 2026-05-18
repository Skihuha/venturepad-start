from app.services.stt_service import stt_service

class AudioService:
    async def transcribe_audio_file(self, file_bytes: bytes, mime_type: str = "audio/wav") -> str:
        """
        Transcribe an uploaded audio buffer using OpenAI Whisper.
        """
        return await stt_service.transcribe_audio(file_bytes)

audio_service = AudioService()
