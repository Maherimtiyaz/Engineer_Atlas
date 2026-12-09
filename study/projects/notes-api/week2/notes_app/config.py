"""config.py — settings come from the environment or a .env file, never from the code."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")

    app_name: str = "Notes API"     # .env: APP_NAME=My Notes
    max_notes: int = 100            # .env: MAX_NOTES=3


settings = Settings()
