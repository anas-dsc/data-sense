"""Build SQLAlchemy database URLs from user-provided connection details."""

from __future__ import annotations

from urllib.parse import quote_plus

SUPPORTED_TYPES = frozenset({"postgresql", "mysql", "sqlserver"})


def build_connection_string(
    db_type: str,
    host: str,
    database: str,
    username: str,
    password: str,
) -> str:
    """
    Build a SQLAlchemy database URL.

    Credentials are URL-encoded. No credentials are persisted — use per-request only.
    """
    t = (db_type or "").strip().lower()
    if t not in SUPPORTED_TYPES:
        raise ValueError(f"Unsupported database type: {db_type!r}")

    u = quote_plus(username)
    p = quote_plus(password)
    h = host.strip()
    db = quote_plus(database.strip())

    if t == "postgresql":
        # psycopg2 driver (psycopg2-binary)
        return f"postgresql+psycopg2://{u}:{p}@{h}/{db}"

    if t == "mysql":
        return f"mysql+pymysql://{u}:{p}@{h}/{db}"

    # SQL Server — requires ODBC driver installed (e.g. "ODBC Driver 17 for SQL Server")
    driver = quote_plus("ODBC Driver 17 for SQL Server")
    return f"mssql+pyodbc://{u}:{p}@{h}/{db}?driver={driver}"
