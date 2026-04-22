"""External database connection & preview API (stateless — no credential storage)."""

from __future__ import annotations

from flask import Blueprint, request

from http_helpers import err, ok
from services.external_db_service import (
    ExternalDbError,
    analyze_table_profile,
    fetch_table_full,
    fetch_table_preview,
    list_tables,
    replace_table_data,
)

external_db_bp = Blueprint("external_db", __name__)


@external_db_bp.post("/connect-db")
def connect_db():
    """
    Validate connection and return table names.

    Body: { "type": "postgresql"|"mysql"|"sqlserver", "host", "database", "username", "password" }
    """
    body = request.get_json(silent=True) or {}
    try:
        tables = list_tables(body)
        return ok("Connected successfully", {"tables": tables}, 200)
    except ExternalDbError as e:
        status = 400 if e.code == "validation" else 502
        return err(str(e), status)


@external_db_bp.post("/fetch-table")
def fetch_table():
    """
    Preview rows from a table (max 100).

    Body: { "connection": { ... }, "table": "users" }
    """
    body = request.get_json(silent=True) or {}
    conn = body.get("connection")
    table = body.get("table")
    if not isinstance(conn, dict):
        return err("Missing or invalid 'connection' object.", 400)
    if not table or not isinstance(table, str):
        return err("Missing or invalid 'table'.", 400)
    try:
        data = fetch_table_preview(conn, table)
        return ok("Data loaded", data, 200)
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)


@external_db_bp.post("/fetch-table-full")
def fetch_table_full_route():
    """
    Load up to MAX_ANALYSIS_ROWS rows for validation (full dataset for the pipeline).

    Body: { "connection": { ... }, "table": "users" }
    """
    body = request.get_json(silent=True) or {}
    conn = body.get("connection")
    table = body.get("table")
    if not isinstance(conn, dict):
        return err("Missing or invalid 'connection' object.", 400)
    if not table or not isinstance(table, str):
        return err("Missing or invalid 'table'.", 400)
    try:
        data = fetch_table_full(conn, table)
        return ok("Data loaded", data, 200)
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)


@external_db_bp.post("/replace-table-data")
def replace_table_data_route():
    """
    Replace all rows in a table with the provided dataset (after local cleaning).

    Body: {
      "connection": { ... },
      "table": "name",
      "columns": ["a", "b"],
      "rows": [ { "a": 1, "b": "x" }, ... ]
    }
    """
    body = request.get_json(silent=True) or {}
    conn = body.get("connection")
    table = body.get("table")
    columns = body.get("columns")
    rows = body.get("rows")
    if not isinstance(conn, dict):
        return err("Missing or invalid 'connection' object.", 400)
    if not table or not isinstance(table, str):
        return err("Missing or invalid 'table'.", 400)
    if not isinstance(columns, list):
        return err("Missing or invalid 'columns'.", 400)
    if not isinstance(rows, list):
        return err("Missing or invalid 'rows'.", 400)
    try:
        data = replace_table_data(conn, table, columns, rows)
        return ok("Table updated", data, 200)
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)


@external_db_bp.post("/analyze-table")
def analyze_table():
    """
    Basic profiling (nulls, dtypes, simple stats) on a preview sample.
    """
    body = request.get_json(silent=True) or {}
    conn = body.get("connection")
    table = body.get("table")
    if not isinstance(conn, dict):
        return err("Missing or invalid 'connection' object.", 400)
    if not table or not isinstance(table, str):
        return err("Missing or invalid 'table'.", 400)
    try:
        data = analyze_table_profile(conn, table)
        return ok("Profile generated", data, 200)
    except ExternalDbError as e:
        status = 400 if e.code in ("validation", "not_found") else 502
        return err(str(e), status)
