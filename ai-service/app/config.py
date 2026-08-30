from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    internal_api_key: str = ""
    confidence_threshold: float = 0.5
    max_image_dimension: int = 1600

    class Config:
        env_prefix = "AI_COUNT_"


settings = Settings()
