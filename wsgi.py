"""Production WSGI entry point.

Gunicorn imports ``app`` from here, so the trained model is loaded once at
startup (``app.py`` only loads it in its ``__main__`` block).
"""
from app import app, load_model  # noqa: F401

load_model()
