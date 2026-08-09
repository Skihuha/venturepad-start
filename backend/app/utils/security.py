from fastapi import UploadFile, HTTPException

ALLOWED_MAGIC_BYTES = {
    b"%PDF-": "application/pdf",
    b"\xFF\xD8\xFF": "image/jpeg",
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"PK\x03\x04": "application/zip", # Used for docx, pptx, xlsx
    b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1": "application/vnd.ms-office", # Old PPT/DOC
}

MAX_UPLOAD_SIZE_BYTES = 30 * 1024 * 1024  # 30 MB — generous for pitch decks/vault docs, bounds disk/memory per upload
MAX_AUDIO_SIZE_BYTES = 25 * 1024 * 1024   # 25 MB — generous for a few minutes of pitch audio


def enforce_max_size(data: bytes, max_size_bytes: int = MAX_AUDIO_SIZE_BYTES) -> None:
    """Rejects an already-read in-memory payload that exceeds the size cap (for STT/media uploads not run through validate_file_security)."""
    if len(data) > max_size_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File too large — max {max_size_bytes // (1024 * 1024)}MB allowed",
        )

async def validate_file_security(file: UploadFile, max_size_bytes: int = MAX_UPLOAD_SIZE_BYTES) -> None:
    """
    Validates file size and magic bytes to prevent malicious or oversized uploads.
    """
    header = await file.read(2048)
    await file.seek(0)

    if not header:
        raise HTTPException(status_code=400, detail="Empty file uploaded")

    file.file.seek(0, 2)  # seek to end
    size = file.file.tell()
    file.file.seek(0)
    if size > max_size_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File too large — max {max_size_bytes // (1024 * 1024)}MB allowed",
        )

    for magic, mime in ALLOWED_MAGIC_BYTES.items():
        if header.startswith(magic):
            return
            
    # For text files or markdown, check if it decodes as UTF-8 without null bytes
    try:
        header.decode('utf-8')
        if b'\x00' not in header:
            return
    except UnicodeDecodeError:
        pass
        
    raise HTTPException(status_code=400, detail="File type not allowed or corrupted (invalid magic bytes)")
