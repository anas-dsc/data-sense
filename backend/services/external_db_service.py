"""Stateless external database operations (no credential storage)."""

from __future__ import annotations

import json
import re
from typing import Any

import pandas as pd
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError

from utils.connection_builder import build_connection_string

MAX_PREVIEW_ROWS = 100
MAX_ANALYSIS_ROWS = 15_000
CONNECT_TIMEOUT_SEC = 15
HOST_MAX_LEN = 512
NAME_MAX_LEN = 256
PASSWORD_MAX_LEN = 2048


class ExternalDbError(Exception):
    """User-safe database operation error."""

    def __init__(self, message: str, code: str = "db_error"):
        super().__init__(message)
        self.code = code


def _validate_connection_payload(data: dict[str, Any]) -> dict[str, str]:
    """Validate and normalize connection fields from JSON body."""
    t = (data.get("type") or data.get("db_type") or "").strip().lower()
    host = (data.get("host") or "").strip()
    database = (data.get("database") or "").strip()
    username = (data.get("username") or "").strip()
    password = data.get("password")
    if password is None:
        password = ""
    if not isinstance(password, str):
        raise ExternalDbError("Invalid password field.", "validation")
    if len(password) > PASSWORD_MAX_LEN:
        raise ExternalDbError("Password is too long.", "validation")

    if not all([t, host, database, username]):
        raise ExternalDbError(
            "Missing required fields: type, host, database, username, password",
            "validation",
        )
    if len(host) > HOST_MAX_LEN or len(database) > NAME_MAX_LEN or len(username) > NAME_MAX_LEN:
        raise ExternalDbError("Field length exceeded.", "validation")

    return {
        "type": t,
        "host": host,
        "database": database,
        "username": username,
        "password": password,
    }


def _create_engine_from_payload(payload: dict[str, str]) -> Engine:
    uri = build_connection_string(
        payload["type"],
        payload["host"],
        payload["database"],
        payload["username"],
        payload["password"],
    )
    connect_args: dict[str, Any] = {}
    if payload["type"] == "postgresql":
        connect_args["connect_timeout"] = CONNECT_TIMEOUT_SEC
    elif payload["type"] == "mysql":
        connect_args["connect_timeout"] = CONNECT_TIMEOUT_SEC
    # pyodbc: timeout often via connection string; keep pool settings only

    return create_engine(
        uri,
        pool_pre_ping=True,
        pool_recycle=300,
        pool_timeout=CONNECT_TIMEOUT_SEC,
        connect_args=connect_args,
    )


def list_tables(connection: dict[str, Any]) -> list[str]:
    """Connect, return sorted table names, dispose engine."""
    payload = _validate_connection_payload(connection)
    engine = _create_engine_from_payload(payload)
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        insp = inspect(engine)
        names = insp.get_table_names()
        return sorted(names)
    except SQLAlchemyError as e:
        raise ExternalDbError(
            "Connection failed. Verify credentials, host, database name, and network access.",
            "connection",
        ) from e
    finally:
        engine.dispose()


def _assert_safe_table_name(name: str) -> None:
    if not name or len(name) > 256:
        raise ExternalDbError("Invalid table name.", "validation")
    if not re.match(r"^[A-Za-z0-9_\.]+$", name):
        raise ExternalDbError(
            "Table name may only contain letters, digits, underscore, and dot.",
            "validation",
        )


def _quote_table_identifier(dialect: str, name: str) -> str:
    """Quote schema.table for SQL generation (name already validated)."""
    parts = name.split(".")
    if dialect == "mysql":
        return ".".join(f"`{p}`" for p in parts)
    if dialect == "sqlserver":
        return ".".join(f"[{p}]" for p in parts)
    return ".".join(f'"{p}"' for p in parts)


def fetch_table_preview(connection: dict[str, Any], table: str) -> dict[str, Any]:
    """Return up to MAX_PREVIEW_ROWS rows and column names."""
    payload = _validate_connection_payload(connection)
    table = (table or "").strip()
    _assert_safe_table_name(table)

    engine = _create_engine_from_payload(payload)
    try:
        insp = inspect(engine)
        allowed = set(insp.get_table_names())
        if table not in allowed:
            raise ExternalDbError("Table not found in this database.", "not_found")

        quoted = _quote_table_identifier(payload["type"], table)
        lim = int(MAX_PREVIEW_ROWS)

        with engine.connect() as conn:
            if payload["type"] == "sqlserver":
                stmt = text(f"SELECT TOP ({lim}) * FROM {quoted}")
            elif payload["type"] == "mysql":
                stmt = text(f"SELECT * FROM {quoted} LIMIT {lim}")
            else:
                stmt = text(f"SELECT * FROM {quoted} LIMIT {lim}")
            df = pd.read_sql(stmt, conn)

        columns = [str(c) for c in df.columns.tolist()]
        records = json.loads(df.to_json(orient="records", date_format="iso"))
        return {"columns": columns, "rows": records, "row_count": len(records)}
    except ExternalDbError:
        raise
    except SQLAlchemyError as e:
        raise ExternalDbError(
            "Query failed. Check table access and permissions.",
            "query",
        ) from e
    except Exception as e:
        raise ExternalDbError(
            "Query failed. Check table access and permissions.",
            "query",
        ) from e
    finally:
        engine.dispose()


def fetch_table_full(connection: dict[str, Any], table: str) -> dict[str, Any]:
    """Return up to MAX_ANALYSIS_ROWS rows for client-side validation (full dataset)."""
    df = fetch_table_sample(connection, table, limit=None)
    columns = [str(c) for c in df.columns.tolist()]
    records = json.loads(df.to_json(orient="records", date_format="iso"))
    return {"columns": columns, "rows": records, "row_count": len(records)}


def _dataframe_cells_as_strings(df: pd.DataFrame) -> pd.DataFrame:
    """Coerce each cell to str, empty string for SQL NULL — no dtype inference for compare."""
    out = df.copy()
    for col in out.columns:
        out[col] = out[col].map(lambda x: "" if pd.isna(x) else str(x))
    return out


def fetch_table_sample(
    connection: dict[str, Any], table: str, limit: int | None = None, *, stringify_cells: bool = False
) -> pd.DataFrame:
    """Load up to MAX_ANALYSIS_ROWS rows into a DataFrame for offline analysis."""
    payload = _validate_connection_payload(connection)
    table = (table or "").strip()
    _assert_safe_table_name(table)
    lim = int(limit) if limit is not None else int(MAX_ANALYSIS_ROWS)
    lim = max(1, min(lim, MAX_ANALYSIS_ROWS))

    engine = _create_engine_from_payload(payload)
    try:
        insp = inspect(engine)
        allowed = set(insp.get_table_names())
        if table not in allowed:
            raise ExternalDbError("Table not found in this database.", "not_found")

        quoted = _quote_table_identifier(payload["type"], table)

        with engine.connect() as conn:
            if payload["type"] == "sqlserver":
                stmt = text(f"SELECT TOP ({lim}) * FROM {quoted}")
            elif payload["type"] == "mysql":
                stmt = text(f"SELECT * FROM {quoted} LIMIT {lim}")
            else:
                stmt = text(f"SELECT * FROM {quoted} LIMIT {lim}")
            df = pd.read_sql(stmt, conn)
        if stringify_cells:
            df = _dataframe_cells_as_strings(df)
        return df
    except ExternalDbError:
        raise
    except SQLAlchemyError as e:
        raise ExternalDbError(
            "Query failed. Check table access and permissions.",
            "query",
        ) from e
    except Exception as e:
        raise ExternalDbError(
            "Query failed. Check table access and permissions.",
            "query",
        ) from e
    finally:
        engine.dispose()


def analyze_table_profile(connection: dict[str, Any], table: str) -> dict[str, Any]:
    """Lightweight profiling on a preview (same row cap as fetch)."""
    preview = fetch_table_preview(connection, table)
    rows = preview["rows"]
    columns = preview["columns"]
    if not rows:
        return {
            "columns": columns,
            "row_count": 0,
            "column_profiles": [],
        }

    df = pd.DataFrame(rows)
    profiles: list[dict[str, Any]] = []
    for col in df.columns:
        s = df[col]
        nulls = int(s.isnull().sum())
        prof: dict[str, Any] = {
            "name": str(col),
            "dtype": str(s.dtype),
            "null_count": nulls,
            "non_null_count": int(len(s) - nulls),
        }
        try:
            nu = s.nunique(dropna=True)
            prof["unique_count"] = int(nu) if pd.notna(nu) else None
        except Exception:
            prof["unique_count"] = None
        if pd.api.types.is_numeric_dtype(s):
            try:
                prof["min"] = _json_scalar(s.min())
                prof["max"] = _json_scalar(s.max())
                m = s.mean()
                prof["mean"] = _json_scalar(float(m)) if pd.notna(m) else None
            except Exception:
                pass
        profiles.append(prof)

    return {
        "columns": columns,
        "row_count": len(rows),
        "column_profiles": profiles,
    }


def _json_scalar(v: Any) -> Any:
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    if hasattr(v, "item"):
        return v.item()
    return v


def replace_table_data(
    connection: dict[str, Any],
    table: str,
    columns: list[str],
    rows: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Delete all rows from the table, then insert the provided rows (full replacement of data).

    Caller must supply the same column order as used when reading the table. Intended for
    pushing cleaned datasets after validation (no primary-key diffing).
    """
    payload = _validate_connection_payload(connection)
    table = (table or "").strip()
    _assert_safe_table_name(table)

    if not columns or not isinstance(columns, list):
        raise ExternalDbError("Invalid 'columns' list.", "validation")
    if not all(isinstance(c, str) and c.strip() for c in columns):
        raise ExternalDbError("Invalid column name in list.", "validation")
    if not isinstance(rows, list):
        raise ExternalDbError("Invalid 'rows' array.", "validation")
    if len(rows) > int(MAX_ANALYSIS_ROWS):
        raise ExternalDbError(
            f"At most {MAX_ANALYSIS_ROWS} rows allowed.",
            "validation",
        )

    engine = _create_engine_from_payload(payload)
    try:
        insp = inspect(engine)
        allowed = set(insp.get_table_names())
        if table not in allowed:
            raise ExternalDbError("Table not found in this database.", "not_found")

        quoted = _quote_table_identifier(payload["type"], table)
        normalized: list[dict[str, Any]] = []
        for rec in rows:
            if not isinstance(rec, dict):
                raise ExternalDbError("Each row must be an object.", "validation")
            row_out = {c: rec.get(c) for c in columns}
            normalized.append(row_out)

        df = pd.DataFrame(normalized, columns=columns)

        table_parts = table.split(".")
        if len(table_parts) == 2:
            schema_part = table_parts[0]
            name_part = table_parts[1]
        else:
            schema_part = None
            name_part = table

        dialect = payload["type"]
        with engine.begin() as conn:
            conn.execute(text(f"DELETE FROM {quoted}"))

        if dialect == "mysql":
            df.to_sql(
                name_part,
                con=engine,
                if_exists="append",
                index=False,
                chunksize=500,
                method="multi",
            )
        else:
            df.to_sql(
                name_part,
                con=engine,
                schema=schema_part,
                if_exists="append",
                index=False,
                chunksize=500,
                method="multi",
            )

        return {"row_count": int(len(df))}
    except ExternalDbError:
        raise
    except SQLAlchemyError as e:
        raise ExternalDbError(
            "Failed to update table. Check permissions and constraints.",
            "query",
        ) from e
    except Exception as e:
        raise ExternalDbError(
            "Failed to update table.",
            "query",
        ) from e
    finally:
        engine.dispose()
