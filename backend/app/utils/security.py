from fastapi import UploadFile, HTTPException

ALLOWED_MAGIC_BYTES = {
    b"%PDF-": "application/pdf",
    b"\xFF\xD8\xFF": "image/jpeg",
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"PK\x03\x04": "application/zip", # Used for docx, pptx, xlsx
    b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1": "application/vnd.ms-office", # Old PPT/DOC
}

async def validate_file_security(file: UploadFile) -> None:
    """
    Validates file magic bytes to prevent malicious uploads.
    """
    header = await file.read(2048)
    await file.seek(0)
    
    if not header:
        raise HTTPException(status_code=400, detail="Empty file uploaded")
        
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
