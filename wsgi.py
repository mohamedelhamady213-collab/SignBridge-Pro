"""Production WSGI entry point.

Gunicorn imports ``app`` from here, so the database schema is created and both
models are loaded once at startup (``app.py`` only does that in its ``__main__``
block).
"""
from app import app, load_model, load_ar_model, init_db  # noqa: F401

init_db()
load_model()
load_ar_model()
