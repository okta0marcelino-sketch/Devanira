"""Settings from the environment. Nothing here has a usable secret as default."""

from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PROSPECTRA_", extra="ignore")

    env: Literal["development", "test", "production"] = "development"
    # The app role must not own the tables and must not be a superuser: row
    # level security does not apply to superusers.
    database_url: str = "postgresql+psycopg:///prospectra"
    migration_url: str = ""
    redis_url: str = "redis://127.0.0.1:6379/0"
    origin: str = "http://127.0.0.1:3000"
    secret: str = "development-only-secret-not-for-production"  # noqa: S105
    # Encrypts stored credentials. Rotating it makes them unreadable.
    data_key: str = ""

    # Hard switch for real email. Off means the SMTP adapter cannot be created,
    # whatever the database says.
    outbound_live: bool = False
    signup_open: bool = False
    # Transactional mail (account verification, password reset).
    mail_host: str = ""
    mail_port: int = 587
    mail_user: str = ""
    mail_password: str = ""
    mail_from: str = ""

    google_client_ids: str = ""
    apple_client_ids: str = ""

    ai_enabled: bool = False
    ai_url: str = "https://api.kilatin.store/v1"
    ai_key: str = ""
    ai_model: str = ""
    ai_backup_model: str = ""
    # Micro-USD per million tokens, so that no price is guessed in code.
    ai_input_price: int = 0
    ai_output_price: int = 0
    ai_global_monthly: int = 20_000_000

    search_brave_key: str = ""
    overpass_url: str = ""

    webhook_email_secret: str = ""
    stripe_key: str = ""
    stripe_webhook_secret: str = ""
    apple_bundle_id: str = ""
    apple_root_pem: str = ""
    play_package: str = ""
    play_service_account: str = ""
    # Google signs Pub/Sub pushes as this service account.
    play_push_account: str = ""
    fcm_service_account: str = ""

    @model_validator(mode="after")
    def _production_is_strict(self):
        if self.env == "production":
            if len(self.secret) < 32 or self.secret.startswith("development"):
                raise ValueError("PROSPECTRA_SECRET must be a random value of 32+ characters")
            if len(self.data_key) < 32:
                raise ValueError("PROSPECTRA_DATA_KEY must be a random value of 32+ characters")
            if not self.origin.startswith("https://"):
                raise ValueError("PROSPECTRA_ORIGIN must use https")
        return self

    @property
    def mail_ready(self) -> bool:
        return bool(self.mail_host and self.mail_from)


@lru_cache
def settings() -> Settings:
    return Settings()
