from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    database_url: str = "postgresql+asyncpg://commutepool:commutepool@localhost:5432/commutepool"
    database_url_sync: str = "postgresql+psycopg://commutepool:commutepool@localhost:5432/commutepool"
    osrm_url: str = "http://localhost:5000"
    secret_key: str = "dev-secret-key-change-me"
    allowed_origin: str = "http://localhost:5173"
    cost_per_km_paise: int = 500
    door_radius_m: int = 1500
    tz: str = "Asia/Kolkata"
    use_fake_routing: bool = False
    env: str = "development"
    require_email_verification: bool = False
    access_token_expire_minutes: int = 15
    refresh_token_expire_minutes: int = 14 * 24 * 60
    refresh_token_expire_days: int = 14
    verification_code_expire_minutes: int = 30
    otp_expire_minutes: int = 10
    otp_max_attempts: int = 5
    otp_resend_cooldown_seconds: int = 30
    allow_dev_otp: bool = True
    sms_provider: str = "console"
    sms_api_key: str = ""
    sms_sender_id: str = "CMPOOL"
    msg91_template_id: str = ""
    twilio_account_sid: str = ""
    twilio_from_number: str = ""
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    # Default supported area bounding box (India / Chhattisgarh corridor)
    min_lat: float = 6.0
    max_lat: float = 36.0
    min_lng: float = 68.0
    max_lng: float = 98.0


settings = Settings()
