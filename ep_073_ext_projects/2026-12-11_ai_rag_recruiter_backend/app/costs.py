"""Cost of each AI call, from the prices in config/models.yaml."""
from datetime import datetime, timezone

from . import config


def is_peak(at: datetime | None = None) -> bool:
    at = (at or datetime.now(timezone.utc)).astimezone(timezone.utc)
    if at.weekday() >= 5:
        return False
    return any(start <= at.hour < end for start, end in config.models()["peak_hours_utc"])


def chat_cost(model: str, cache_hit: int, cache_miss: int, output: int, peak: bool) -> float:
    p = config.models()["prices"][model]
    factor = 1.0 if peak else p["offpeak_factor"]
    usd = (cache_hit * p["cache_hit"] + cache_miss * p["cache_miss"] + output * p["output"]) / 1_000_000
    return round(usd * factor, 8)


def embed_cost(model: str, chars: int) -> float:
    return round(chars / 1000 * config.models()["prices"][model]["per_1k_chars"], 8)


def log_call(conn, *, session_id, employer_id, call_site, provider, model,
             cache_hit=0, cache_miss=0, output=0, chars=0, peak=False, cost=0.0, latency_ms=None):
    if conn is None:
        return
    conn.execute(
        """insert into ai_calls (session_id, employer_id, call_site, provider, model,
             input_cache_hit, input_cache_miss, output_tokens, input_chars, peak, cost_usd, latency_ms)
           values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (session_id, employer_id, call_site, provider, model,
         cache_hit, cache_miss, output, chars, peak, cost, latency_ms),
    )
