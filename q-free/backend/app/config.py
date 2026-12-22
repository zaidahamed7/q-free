"""Settings from environment variables (or backend/.env)."""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def _env(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


DB_PATH = _env("DB_PATH", str(Path(__file__).resolve().parents[1] / "qfree.db"))

# Public base URL, used in SMS messages and QR codes, e.g. https://qfree.onrender.com
PUBLIC_URL = _env("PUBLIC_URL", "http://localhost:5173").rstrip("/")

# Seed a public demo clinic on startup (slug "demo", staff key "demo").
DEMO = _env("DEMO", "true").lower() == "true"

# Optional SMS through Twilio (for patients with basic phones).
TWILIO_ACCOUNT_SID = _env("TWILIO_ACCOUNT_SID")
TWILIO_AUTH_TOKEN = _env("TWILIO_AUTH_TOKEN")
TWILIO_FROM = _env("TWILIO_FROM")  # your Twilio number, E.164

# When to warn a patient that their turn is close.
ALERT_WHEN_AHEAD = int(_env("ALERT_WHEN_AHEAD", "3"))

# Wait-time model
PRIOR_SERVICE_MIN = float(_env("PRIOR_SERVICE_MIN", "5"))  # guess before any data
PRIOR_WEIGHT = float(_env("PRIOR_WEIGHT", "3"))            # how many 'virtual' visits the guess counts for

# Abuse protection
JOIN_LIMIT_PER_MIN = int(_env("JOIN_LIMIT_PER_MIN", "10"))
CREATE_LIMIT_PER_HOUR = int(_env("CREATE_LIMIT_PER_HOUR", "10"))

STATIC_DIR = _env("STATIC_DIR", str(Path(__file__).resolve().parents[2] / "frontend" / "dist"))
CORS_ORIGINS = [o for o in _env("CORS_ORIGINS", "http://localhost:5173").split(",") if o]


def sms_enabled() -> bool:
    return bool(TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN and TWILIO_FROM)
