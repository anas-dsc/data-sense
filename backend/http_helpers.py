"""Standard JSON API responses."""

import math
from flask import jsonify


def _json_safe(value, _seen=None):
    """
    Recursively convert values into JSON-serializable types.

    Handles numpy/pandas scalars by using `.item()` when available.
    """
    if _seen is None:
        _seen = set()

    vid = id(value)
    if vid in _seen:
        return None

    # numpy / pandas scalar (e.g. numpy.int64) -> python native
    item = getattr(value, "item", None)
    if callable(item):
        try:
            return _json_safe(item(), _seen)
        except Exception:
            pass

    if value is None or isinstance(value, (str, int, float, bool)):
        if isinstance(value, float):
            # JSON does not support NaN / Infinity (breaks JSON.parse in browsers).
            if math.isnan(value) or math.isinf(value):
                return None
        return value

    # pandas Timestamp -> datetime (jsonify handles ISO via default encoder? keep as string)
    iso = getattr(value, "isoformat", None)
    if callable(iso):
        try:
            return iso()
        except Exception:
            pass

    if isinstance(value, dict):
        _seen.add(vid)
        out = {}
        for k, v in value.items():
            # JSON object keys must be strings.
            out[str(_json_safe(k, _seen))] = _json_safe(v, _seen)
        _seen.remove(vid)
        return out

    if isinstance(value, (list, tuple)):
        _seen.add(vid)
        out = [_json_safe(v, _seen) for v in value]
        _seen.remove(vid)
        return out

    if isinstance(value, set):
        _seen.add(vid)
        out = [_json_safe(v, _seen) for v in value]
        _seen.remove(vid)
        return out

    # Fallback: stringify unknown objects
    try:
        return str(value)
    except Exception:
        return None


def ok(message: str, data=None, status: int = 200):
    payload = {"success": True, "message": message, "data": data if data is not None else {}}
    return jsonify(_json_safe(payload)), status


def err(message: str, status: int = 400, data=None):
    payload = {"success": False, "message": message}
    if data is not None:
        payload["data"] = data
    return jsonify(_json_safe(payload)), status
