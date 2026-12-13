import os
from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Edition: `free` (Firebase Spark, no billing, no paid models) is the default; `full` re-enables parked paid paths (FUTURE.md).
    # Any other value fails validation, so the app does not start.
    edition: Literal["free", "full"] = "free"
    # Fail closed: anything not explicitly 'dev' is production.
    app_env: Literal["dev", "prod"] = "prod"
    # Empty domain denies every user (fail closed).
    college_domain: str = ""
    cors_origins: list[str] = []
    gcp_project: str = ""
    scheduler_sa_email: str = ""
    internal_audience: str = ""
    # Cloud Storage bucket for packs (empty = not configured; the emulator host selects the Storage emulator).
    packs_bucket: str = ""
    # audit:allow setting name only; free refuses a set key
    # Transactional email (Brevo). Empty key = email off; in-app and push notices still go out.
    # audit:allow setting name only; free refuses a set key
    brevo_api_key: str = ""
    mail_sender: str = ""

    @model_validator(mode="after")
    def _free_edition_has_no_paid_config(self):
        if self.edition == "free":
            # audit:allow setting name only; free refuses a set key
            paid = [n for n, v in (("BREVO_API_KEY", self.brevo_api_key), ("PACKS_BUCKET", self.packs_bucket)) if v]
            if os.environ.get("ASSISTANT_MODEL_DIR"):
                paid.append("ASSISTANT_MODEL_DIR")
            if paid:
                raise ValueError(f"EDITION=free must not set {', '.join(paid)} (paid or Blaze-only service)")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
