from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row

from . import config


@contextmanager
def connect():
    with psycopg.connect(config.env("DATABASE_URL", config.DATABASE_URL), row_factory=dict_row) as conn:
        yield conn


def get_conn():
    """FastAPI dependency: one transaction per request."""
    with connect() as conn:
        yield conn


def vec(values) -> str:
    """pgvector literal."""
    return "[" + ",".join(f"{v:.6f}" for v in values) + "]"
