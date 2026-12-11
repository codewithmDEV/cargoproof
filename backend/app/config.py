from datetime import timedelta
import os
from dotenv import load_dotenv

load_dotenv()


def get_database_uri() -> str:
    url = os.environ.get("DATABASE_URL", "sqlite:///logistics.db")
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+psycopg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret")
    SQLALCHEMY_DATABASE_URI = get_database_uri()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }
    JWT_SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "dev-jwt-secret")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=12)
    TRACKING_PREFIX = os.environ.get("TRACKING_PREFIX", "BL")
    CORS_ORIGINS = os.environ.get("CORS_ORIGINS", "*")
    MAX_CONTENT_LENGTH = 10 * 1024 * 1024


class TestConfig:
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
