import os
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    # Database
    DATABASE_URL: str
    REDIS_URL: str
    
    # Supabase
    SUPABASE_URL: str
    SUPABASE_ANON_KEY: str = ""          # Project anon/public key — needed for ES256 JWKS fetch
    SUPABASE_SERVICE_ROLE_KEY: str = ""  # Admin key — only needed for account deletion etc.
    SUPABASE_JWT_SECRET: str
    
    # LLM
    ANTHROPIC_API_KEY: str
    OPENAI_API_KEY: str
    GEMINI_API_KEY: str = ""
    DEEPSEEK_API_KEY: str = ""
    GROQ_API_KEY: str = ""

    # Pinecone
    PINECONE_API_KEY: str
    PINECONE_ENV: str
    PINECONE_INDEX: str = "ventureprep"
    
    # Media Services
    DEEPGRAM_API_KEY: str
    
    # Payments — Paystack
    PAYSTACK_SECRET_KEY: str = ""
    PAYSTACK_PUBLIC_KEY: str = ""
    PAYSTACK_CURRENCY: str = "NGN"
    PAYSTACK_CONVERSION_RATE: float = 1500.0
    
    # Payments — M-Pesa
    MPESA_CONSUMER_KEY: str = ""
    MPESA_CONSUMER_SECRET: str = ""
    MPESA_SHORTCODE: str = ""
    MPESA_PASSKEY: str = ""
    MPESA_CALLBACK_URL: str = ""
    MPESA_ENV: str = "sandbox"  # sandbox or production
    
    # Email — Resend
    # When False, login skips the 6-digit email OTP (re-enable after sender domain is verified in Resend).
    EMAIL_OTP_ENABLED: bool = False
    RESEND_API_KEY: str = ""
    RESEND_FROM_EMAIL: str = "onboarding@resend.dev"
    RESEND_FROM_NAME: str = "Vee from VenturePrep"
    # Optional: where "Reply" in the mail client goes (cannot use @gmail.com as From on Resend).
    RESEND_REPLY_TO_EMAIL: str = ""
    FRONTEND_URL: str = "https://ventureprep.ai"

    # Email — SMTP / Gmail Fallback
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASS: str = ""
    SMTP_FROM: str = "noreply@ventureprep.com"

    # Presenton (https://github.com/presenton/presenton) — optional themed PPTX export
    PRESENTON_BASE_URL: str = ""  # e.g. http://localhost:5000 (Docker maps 5000:80)
    PRESENTON_API_KEY: str = ""   # Bearer sk-presenton-… for Presenton Cloud; optional for local

    # Monitoring — Sentry
    SENTRY_DSN: str = ""
    SENTRY_ENVIRONMENT: str = "production"

    # Firecrawl — web scraping/crawling API (https://firecrawl.dev)
    FIRECRAWL_API_KEY: str = ""

    model_config = SettingsConfigDict(
        env_file=os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env"),
        env_file_encoding="utf-8", 
        extra="ignore"
    )

settings = Settings()

# SQLite guard to prevent accidental production run on SQLite
if "sqlite" in settings.DATABASE_URL.lower() and not os.getenv("TESTING"):
    raise AssertionError("SQLite database is not permitted in production or development. Please configure DATABASE_URL to a PostgreSQL instance.")

