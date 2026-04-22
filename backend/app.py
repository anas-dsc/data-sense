"""DataSense API — authentication and external database helpers."""

import os
import re

from flask import Flask, request
from flask_cors import CORS

import bcrypt

from blueprints.external_db import external_db_bp
from blueprints.alignment import alignment_bp
from blueprints.quality import quality_bp
from database import db, init_app
from http_helpers import err, ok
from models import User

EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _cors_origins():
    raw = os.environ.get("FLASK_CORS_ORIGINS", "http://localhost:5173")
    return [o.strip() for o in raw.split(",") if o.strip()]


def create_app():
    app = Flask(__name__)
    app.config["JSON_SORT_KEYS"] = False

    CORS(app, resources={r"/*": {"origins": _cors_origins()}})

    app.register_blueprint(external_db_bp)
    app.register_blueprint(quality_bp)
    app.register_blueprint(alignment_bp)

    init_app(app)

    with app.app_context():
        db.create_all()

    @app.post("/register")
    def register():
        data = request.get_json(silent=True) or {}
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""

        if not name or not email or not password:
            return err("Missing required fields: name, email, password", 400)

        if not EMAIL_REGEX.match(email):
            return err("Invalid email format", 400)

        if len(password) < 8:
            return err("Password must be at least 8 characters", 400)

        if User.query.filter_by(email=email).first():
            return err("User already exists", 409)

        password_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

        user = User(name=name, email=email, password_hash=password_hash)
        db.session.add(user)
        db.session.commit()

        return ok("Registration successful", {"user": user.to_public_dict()}, 201)

    @app.post("/login")
    def login():
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""

        if not email or not password:
            return err("Missing required fields: email, password", 400)

        user = User.query.filter_by(email=email).first()
        if not user:
            return err("Invalid email or password", 401)

        try:
            ok_pw = bcrypt.checkpw(password.encode("utf-8"), user.password_hash.encode("utf-8"))
        except ValueError:
            ok_pw = False

        if not ok_pw:
            return err("Invalid email or password", 401)

        return ok("Login successful", {"user": user.to_public_dict()}, 200)

    @app.get("/health")
    def health():
        return ok(
            "Service healthy",
            {"status": "ok", "service": "datasense-auth"},
            200,
        )

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
