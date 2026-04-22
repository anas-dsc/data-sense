"""SQLAlchemy setup for SQLite (datasense.db)."""

import os

from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


def init_app(app):
    """Attach database to Flask app and configure SQLite URI."""
    base_dir = os.path.abspath(os.path.dirname(__file__))
    db_path = os.path.join(base_dir, "datasense.db")
    app.config["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{db_path}"
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
        "connect_args": {"check_same_thread": False},
    }
    db.init_app(app)
