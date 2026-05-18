import asyncio
import os
import sys

# Add backend to path
sys.path.append(os.path.abspath("backend"))

async def test_email():
    from app.services.resend_service import send_login_otp_email
    from app.config import settings
    
    print(f"Testing Resend with key: {settings.RESEND_API_KEY[:10]}...")
    email = "admin@ventureprep.com" # Change to a real email for testing if needed
    code = "123456"
    
    try:
        success = await send_login_otp_email(email, code)
        print(f"Send result: {success}")
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    asyncio.run(test_email())
