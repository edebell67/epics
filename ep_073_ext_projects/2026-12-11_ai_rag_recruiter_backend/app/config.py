"""Settings. Keys come from environment variables, or from a `.env` file in the
repo root (copy `.env.example` to `.env` and fill it in).

AI_MODE:
  auto  (default) live models when DeepSeek AND Google credentials are set, else fake
  live  always call DeepSeek + Vertex AI (fails loudly if keys are missing)
  fake  deterministic offline stand-ins (tests, demos, no keys needed)
"""
import os
from functools import lru_cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path = ROOT / ".env") -> None:
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        v = v.split(" #", 1)[0].strip().strip('"').strip("'")
        if v:
            os.environ.setdefault(k.strip(), v)   # real env vars win over .env


_load_dotenv()


def env(name: str, default: str | None = None) -> str | None:
    v = os.environ.get(name)
    return v if v not in (None, "") else default


@lru_cache
def models() -> dict:
    return yaml.safe_load((ROOT / "config" / "models.yaml").read_text())


def site(name: str) -> dict:
    return models()["call_sites"][name]


def limit(name: str) -> int:
    return models()["limits"][name]


def deepseek_ready() -> bool:
    return bool(env("DEEPSEEK_API_KEY"))


def google_ready() -> bool:
    return bool(env("GCP_PROJECT") and (env("GCP_SERVICE_ACCOUNT_JSON") or env("GOOGLE_APPLICATION_CREDENTIALS")
                                        or env("GCP_ACCESS_TOKEN")))


def ai_mode() -> str:
    m = (env("AI_MODE", "auto") or "auto").lower()
    if m == "auto":
        return "live" if deepseek_ready() and google_ready() else "fake"
    return m


DATABASE_URL = env("DATABASE_URL", "postgresql://postgres@localhost:5432/talent")
