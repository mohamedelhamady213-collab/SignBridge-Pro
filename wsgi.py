"""Production WSGI entry point.

Gunicorn imports ``app`` from here, so both trained models are loaded once at
startup (``app.py`` only loads them in its ``__main__`` block).
"""
from app import app, load_model, load_ar_model  # noqa: F401

load_model()
load_ar_model()
