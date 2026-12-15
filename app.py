#!/usr/bin/env python3
"""
SignBridge Pro - ML Backend
Flask server with trained ASL model
"""

from flask import Flask, request, jsonify, render_template, send_from_directory, session, redirect, url_for
from werkzeug.security import generate_password_hash, check_password_hash
from flask_cors import CORS
import os
import json
import base64
import io
import threading
import sqlite3
import secrets
import math
import numpy as np
from datetime import datetime
from pathlib import Path
from PIL import Image

# TFLite runtime: small and fast. Falls back to TensorFlow's bundled interpreter
# if tflite-runtime is not installed.
try:
    from tflite_runtime.interpreter import Interpreter
except ImportError:  # pragma: no cover
    from tensorflow.lite.python.interpreter import Interpreter

# Suppress TensorFlow warnings
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '2'

app = Flask(__name__, static_folder='static', template_folder='templates')
app.secret_key = os.environ.get('SECRET_KEY') or secrets.token_hex(32)
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE='Lax',
                  SESSION_COOKIE_SECURE=os.environ.get('FLASK_ENV') == 'production')
CORS(app)

# ---- accounts ----
# DATABASE_URL (a managed Postgres) wins when it is set, so accounts survive a
# redeploy. Without it the app uses a SQLite file next to app.py: fine locally, but
# on Render's free tier the filesystem is ephemeral, so accounts would live only as
# long as the container.
DATABASE_URL = os.environ.get('DATABASE_URL', '').strip()
USE_PG = DATABASE_URL.startswith(('postgres://', 'postgresql://'))
DB_PATH = os.environ.get('SIGNBRIDGE_DB', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'signbridge.db'))

DDL_SQLITE = """CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
)"""

DDL_PG = """CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
)"""


class _PgResult:
    """Small shim so the sqlite-style call sites keep working on Postgres."""

    def __init__(self, cur):
        self.lastrowid = None
        if cur.description is None:
            self._rows = []
        else:
            self._rows = cur.fetchall()
            if self._rows and 'id' in self._rows[0]:
                self.lastrowid = self._rows[0]['id']

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return self._rows


class _PgConn:
    """sqlite3-shaped connection over psycopg2: `?` placeholders, dict rows,
    INSERT ... RETURNING id for lastrowid, commit/rollback on context exit."""

    def __init__(self, url):
        import psycopg2
        import psycopg2.extras
        self._conn = psycopg2.connect(url, connect_timeout=10)
        self._cur = self._conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

    def execute(self, sql, params=()):
        q = sql.replace('?', '%s')
        low = q.lstrip().lower()
        if low.startswith('insert') and 'returning' not in low:
            q = q.rstrip().rstrip(';') + ' RETURNING id'
        self._cur.execute(q, params)
        return _PgResult(self._cur)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type is not None:
            self._conn.rollback()
        else:
            self._conn.commit()
        self._cur.close()
        self._conn.close()
        return False


def _db():
    if USE_PG:
        return _PgConn(DATABASE_URL)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Create the accounts table. If Postgres is configured but unreachable, log it
    and fall back to SQLite rather than taking the whole site down."""
    global USE_PG
    if USE_PG:
        try:
            with _db() as conn:
                conn.execute(DDL_PG)
            _ensure_face_column()
            print('[db] using Postgres from DATABASE_URL', flush=True)
            return
        except Exception as exc:  # noqa: BLE001 - never let the DB take the site down
            print('[db] Postgres unavailable (%s); falling back to SQLite' % exc.__class__.__name__, flush=True)
            USE_PG = False
    with _db() as conn:
        conn.execute(DDL_SQLITE)
    _ensure_face_column()


def _ensure_face_column():
    """Add the face descriptor column to databases created before it existed."""
    ddl = ('ALTER TABLE users ADD COLUMN IF NOT EXISTS face_descriptor TEXT'
           if USE_PG else 'ALTER TABLE users ADD COLUMN face_descriptor TEXT')
    try:
        with _db() as conn:
            conn.execute(ddl)
    except Exception as exc:  # noqa: BLE001 - a duplicate column is the normal path
        print('[db] face column migration skipped (%s)' % exc.__class__.__name__, flush=True)


def current_user():
    uid = session.get('uid')
    if not uid:
        return None
    with _db() as conn:
        row = conn.execute('SELECT id, name, email FROM users WHERE id = ?', (uid,)).fetchone()
    return dict(row) if row else None


def login_required(view):
    from functools import wraps

    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get('uid'):
            return redirect(url_for('login_page', next=request.path))
        return view(*args, **kwargs)
    return wrapped

# Global model variable
model = None
label_mapping = None

# ASL Labels (fallback)
ASL_LABELS = {
    0: 'A', 1: 'B', 2: 'C', 3: 'D', 4: 'E', 5: 'F', 6: 'G', 7: 'H',
    8: 'I', 9: 'J', 10: 'K', 11: 'L', 12: 'M', 13: 'N', 14: 'O', 15: 'P',
    16: 'Q', 17: 'R', 18: 'S', 19: 'T', 20: 'U', 21: 'V', 22: 'W', 23: 'X',
    24: 'Y', 25: 'Z', 26: 'space'
}

_model_lock = threading.Lock()
_input_size = 128   # side of the square grayscale tile the English model takes
_interpreter = None
_input_index = None
_output_index = None

# Arabic (ArASL) model: MobileNetV2 transfer-learning backbone, 96x96 RGB input
_ar_model_lock = threading.Lock()
_ar_interpreter = None
_ar_input_index = None
_ar_output_index = None
ar_label_mapping = None

MODEL_PATHS = [
    'models/asl_model.tflite',
]
# What /api/status tells the page it is serving. One constant, so the two places
# that describe the English model cannot drift apart.
MODEL_DESCRIPTION = 'TFLite MobileNetV3-small 128x128 greyscale hand-crop (ASL Alphabet + real photos), 24 static letters'
AR_MODEL_PATHS = [
    'models/ar_model.tflite',
]
# Last-resort floor on the temperature-scaled confidence. The model refuses non-letters
# itself through its 33rd class; this only catches a genuinely unsure real frame.
AR_CONFIDENCE_THRESHOLD = 0.55

# Arabic recognition is served. The model has an explicit "not a letter" class, so it
# refuses non-ArSL hands and non-hand frames itself instead of guessing at them.
AR_RECOGNITION_ENABLED = True

# What /api/status reports for the Arabic model.
AR_MODEL_DESCRIPTION = ('TFLite MobileNetV2-0.35 96x96 · ArASL 32 Arabic letters · '
                        '97.6% top-1 on 10,808 held-out images')

# Fitted by temperature scaling on held-out data (33-class head incl. "not a letter").
AR_TEMPERATURE = 1.5661


def load_model():
    """Load the trained TFLite model once at startup (never per request)."""
    global model, label_mapping, _interpreter, _input_index, _output_index

    model_path = next((p for p in MODEL_PATHS if os.path.exists(p)), None)

    if model_path is None:
        print("\u26a0\ufe0f  No trained model found at models/asl_model.tflite")
    else:
        try:
            interp = Interpreter(model_path=model_path, num_threads=2)
            interp.allocate_tensors()
            _interpreter = interp
            _input_index = interp.get_input_details()[0]['index']
            _output_index = interp.get_output_details()[0]['index']
            global _input_size
            _input_size = int(interp.get_input_details()[0]['shape'][1])
            model = interp
            print(f"\u2705 Model loaded from: {model_path}")
        except Exception as e:
            print(f"\u26a0\ufe0f  Failed to load {model_path}: {e}")
            model = None

    if os.path.exists('models/label_mapping.json'):
        with open('models/label_mapping.json', 'r') as f:
            label_mapping = {int(k): v for k, v in json.load(f).items()}
    else:
        label_mapping = ASL_LABELS

    if model is None:
        print("\u26a0\ufe0f  Running without a model: predictions report model_not_loaded.")

    return model is not None


def load_ar_model():
    """Load the Arabic letter model once at startup."""
    global ar_label_mapping, _ar_interpreter, _ar_input_index, _ar_output_index
    path = next((p for p in AR_MODEL_PATHS if os.path.exists(p)), None)
    if path is None:
        print("\u26a0\ufe0f  No Arabic model found at models/ar_model.tflite")
        return False
    try:
        interp = Interpreter(model_path=path, num_threads=2)
        interp.allocate_tensors()
        _ar_interpreter = interp
        _ar_input_index = interp.get_input_details()[0]['index']
        _ar_output_index = interp.get_output_details()[0]['index']
        print(f"\u2705 Arabic model loaded from: {path}")
    except Exception as e:
        print(f"\u26a0\ufe0f  Failed to load {path}: {e}")
        _ar_interpreter = None
    if os.path.exists('models/ar_labels.json'):
        with open('models/ar_labels.json', 'r') as f:
            ar_label_mapping = {int(k): v for k, v in json.load(f).items()}
    return _ar_interpreter is not None


def _run_ar_model(batch):
    with _ar_model_lock:
        _ar_interpreter.set_tensor(_ar_input_index, batch)
        _ar_interpreter.invoke()
        return _ar_interpreter.get_tensor(_ar_output_index)


def _run_model(batch):
    """Run one batch through the shared TFLite interpreter (thread-safe)."""
    with _model_lock:
        _interpreter.set_tensor(_input_index, batch)
        _interpreter.invoke()
        return _interpreter.get_tensor(_output_index)


def preprocess_image(image_data):
    """Preprocess image for model prediction"""
    try:
        # Decode base64 image
        if ',' in image_data:
            image_data = image_data.split(',')[1]

        image_bytes = base64.b64decode(image_data)
        image = Image.open(io.BytesIO(image_bytes))

        # Convert to RGB if needed
        if image.mode != 'RGB':
            image = image.convert('RGB')

        # Convert to grayscale
        image = image.convert('L')

        # Resize to the side the loaded weights declare (128 for MobileNetV3-small,
        # 28 for the old CNN). Bilinear is PIL's default resample.
        image = image.resize((_input_size, _input_size))

        # Convert to numpy array
        img_array = np.array(image)

        # Normalize
        img_array = img_array.astype('float32') / 255.0

        # Reshape for model (1, side, side, 1)
        img_array = img_array.reshape(1, _input_size, _input_size, 1)

        return img_array

    except Exception as e:
        print(f"❌ Preprocessing error: {e}")
        return None

def preprocess_image_ar(image_data):
    """96x96 grayscale -> RGB in [-1, 1], the pipeline the Arabic model was trained on."""
    try:
        if ',' in image_data:
            image_data = image_data.split(',')[1]
        image_bytes = base64.b64decode(image_data)
        image = Image.open(io.BytesIO(image_bytes)).convert('L').resize((96, 96))
        arr = np.asarray(image, dtype='float32') / 255.0
        arr = np.repeat(arr[None, ..., None], 3, axis=3) * 2.0 - 1.0
        return arr.astype('float32')
    except Exception as e:
        print(f"Arabic preprocessing error: {e}")
        return None


def predict_sign_ar(image_data, diagnose=False):
    """Predict an Arabic letter from an image."""
    if _ar_interpreter is None:
        return {
            'success': False,
            'error': 'model_not_loaded',
            'message': 'No Arabic model is loaded on this server.',
            'model_loaded': False,
            'language': 'ar'
        }
    processed = preprocess_image_ar(image_data)
    if processed is None:
        return {'success': False, 'error': 'Failed to preprocess image', 'language': 'ar'}
    raw = _run_ar_model(processed)[0].astype('float64')
    # temperature scaling (T fitted on held-out data) so the shown confidence means something
    probs = raw ** (1.0 / AR_TEMPERATURE)
    probs = probs / probs.sum()
    predictions = np.array([probs])
    pred_idx = int(np.argmax(probs))
    top3_idx = np.argsort(predictions[0])[-3:][::-1]
    labels = ar_label_mapping or {}
    top3 = [{'letter': labels.get(int(i), {}).get('ar', '?'),
             'name': labels.get(int(i), {}).get('name', ''),
             'confidence': float(predictions[0][i])} for i in top3_idx]
    label = labels.get(pred_idx, {})
    confidence = float(predictions[0][pred_idx])
    # 32 is the trained "not a letter" class: the model says so itself
    if pred_idx == 32 and not diagnose:
        return {
            'success': True,
            'recognized': False,
            'prediction': None,
            'confidence': confidence,
            'message': '\u062f\u0647 \u0645\u0634 \u062d\u0631\u0641 \u0645\u0646 \u062d\u0631\u0648\u0641 \u0627\u0644\u0625\u0634\u0627\u0631\u0629 \u0627\u0644\u0639\u0631\u0628\u064a\u0629',
            'top3': top3,
            'model_loaded': True,
            'language': 'ar'
        }
    # Never guess: below the threshold the app says it is not sure instead of naming a letter.
    if confidence < AR_CONFIDENCE_THRESHOLD:
        return {
            'success': True,
            'recognized': False,
            'prediction': None,
            'confidence': confidence,
            'message': 'مش واضح — جرّب تثبّت الإيد في الكادر',
            'top3': top3,
            'model_loaded': True,
            'language': 'ar'
        }
    return {
        'success': True,
        'recognized': True,
        'prediction': label.get('ar', '?'),
        'name': label.get('name', ''),
        'confidence': confidence,
        'top3': top3,
        'model_loaded': True,
        'language': 'ar'
    }


def predict_sign(image_data):
    """Predict ASL sign from image"""

    if model is None:
        # No trained model on this server: say so instead of returning random letters.
        return {
            'success': False,
            'error': 'model_not_loaded',
            'message': 'No trained model is loaded on this server.',
            'model_loaded': False
        }

    # Preprocess image
    processed = preprocess_image(image_data)

    if processed is None:
        return {
            'success': False,
            'error': 'Failed to preprocess image'
        }

    # Predict
    predictions = _run_model(processed)
    pred_idx = np.argmax(predictions[0])
    confidence = float(predictions[0][pred_idx])

    # Get top-3 predictions
    top3_indices = np.argsort(predictions[0])[-3:][::-1]
    top3 = []
    for idx in top3_indices:
        top3.append({
            'letter': label_mapping.get(int(idx), ASL_LABELS.get(int(idx), '?')),
            'confidence': float(predictions[0][idx])
        })

    return {
        'success': True,
        'prediction': label_mapping.get(int(pred_idx), ASL_LABELS.get(int(pred_idx), '?')),
        'confidence': confidence,
        'top3': top3,
        'model_loaded': True
    }

# ===== ROUTES =====

@app.route('/')
def index():
    """Serve main page"""
    return render_template('index.html')

@app.route('/static/<path:path>')
def send_static(path):
    """Serve static files"""
    return send_from_directory('static', path)


@app.route('/static/vendor/mediapipe/tasks-vision/<path:path>')
def send_vision_runtime(path):
    """The vendored MediaPipe tasks-vision runtime.

    An ES module has to arrive as JavaScript or the browser refuses to import
    it, and the wasm has to arrive as application/wasm for the streaming
    compile path. Flask's guess for .mjs is not dependable, so it is set here.
    """
    resp = send_from_directory('static/vendor/mediapipe/tasks-vision', path)
    if path.endswith('.mjs'):
        resp.mimetype = 'text/javascript'
    elif path.endswith('.wasm'):
        resp.mimetype = 'application/wasm'
    return resp

@app.route('/api/auth/register', methods=['POST'])
def auth_register():
    data = request.get_json(silent=True) or request.form
    name = (data.get('name') or '').strip()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    if len(name) < 2 or '@' not in email or len(password) < 8:
        return jsonify({'ok': False, 'error': 'invalid_input'}), 400
    with _db() as conn:
        exists = conn.execute('SELECT 1 FROM users WHERE email = ?', (email,)).fetchone()
        if exists:
            # same shape as any other failure: never reveal whether the email exists
            return jsonify({'ok': False, 'error': 'could_not_create'}), 400
        cur = conn.execute('INSERT INTO users (name, email, password_hash, created_at) VALUES (?,?,?,?)',
                           (name, email, generate_password_hash(password), datetime.now().isoformat()))
        uid = cur.lastrowid
    session.clear()
    session['uid'] = uid
    return jsonify({'ok': True, 'user': {'id': uid, 'name': name, 'email': email}})


@app.route('/api/auth/login', methods=['POST'])
def auth_login():
    data = request.get_json(silent=True) or request.form
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    with _db() as conn:
        row = conn.execute('SELECT id, name, email, password_hash FROM users WHERE email = ?', (email,)).fetchone()
    if not row or not check_password_hash(row['password_hash'], password):
        return jsonify({'ok': False, 'error': 'invalid_credentials'}), 401
    session.clear()
    session['uid'] = row['id']
    return jsonify({'ok': True, 'user': {'id': row['id'], 'name': row['name'], 'email': row['email']}})


@app.route('/api/auth/logout', methods=['POST'])
def auth_logout():
    session.clear()
    return jsonify({'ok': True})


# ---- face sign-in (browser-side descriptor, never an image) ----
# The browser computes a 128-number descriptor from the camera and sends only that.
# A descriptor identifies a face, so it is stored like a secret and compared with a
# tight threshold: 0.5 euclidean. 0.6 is loose enough to match the wrong person.
FACE_MATCH_THRESHOLD = 0.5
FACE_DESCRIPTOR_LENGTH = 128


def _clean_descriptor(value):
    """Return a list of 128 finite floats, or None if the payload is not one."""
    if not isinstance(value, list) or len(value) != FACE_DESCRIPTOR_LENGTH:
        return None
    out = []
    for item in value:
        if isinstance(item, bool) or not isinstance(item, (int, float)):
            return None
        num = float(item)
        if math.isnan(num) or math.isinf(num):
            return None
        out.append(num)
    return out


def _face_enrolled(uid):
    with _db() as conn:
        row = conn.execute('SELECT face_descriptor FROM users WHERE id = ?', (uid,)).fetchone()
    return bool(row and row['face_descriptor'])


@app.route('/api/auth/face', methods=['GET', 'POST', 'DELETE'])
@login_required
def auth_face():
    user = current_user()
    if not user:
        return jsonify({'ok': False, 'error': 'not_signed_in'}), 401
    uid = user['id']

    if request.method == 'GET':
        return jsonify({'ok': True, 'enrolled': _face_enrolled(uid)})

    if request.method == 'DELETE':
        with _db() as conn:
            conn.execute('UPDATE users SET face_descriptor = NULL WHERE id = ?', (uid,))
        return jsonify({'ok': True, 'enrolled': False})

    data = request.get_json(silent=True) or {}
    if 'descriptor' not in data:
        # the page also uses POST with no body to ask whether a face is enrolled
        return jsonify({'ok': True, 'enrolled': _face_enrolled(uid)})
    descriptor = _clean_descriptor(data.get('descriptor'))
    if descriptor is None:
        return jsonify({'ok': False, 'error': 'invalid_descriptor'}), 400
    with _db() as conn:
        conn.execute('UPDATE users SET face_descriptor = ? WHERE id = ?',
                     (json.dumps(descriptor), uid))
    return jsonify({'ok': True, 'enrolled': True})


@app.route('/api/auth/face/login', methods=['POST'])
def auth_face_login():
    """Sign in by face. Same failure answer for no match and no enrolment, so the
    response never says whether a given face belongs to an account."""
    data = request.get_json(silent=True) or {}
    descriptor = _clean_descriptor(data.get('descriptor'))
    if descriptor is None:
        return jsonify({'ok': False, 'error': 'invalid_descriptor'}), 400

    best = None
    best_distance = None
    with _db() as conn:
        rows = conn.execute(
            'SELECT id, name, email, face_descriptor FROM users WHERE face_descriptor IS NOT NULL'
        ).fetchall()
    for row in rows:
        try:
            stored = json.loads(row['face_descriptor'])
        except (TypeError, ValueError):
            continue
        if len(stored) != FACE_DESCRIPTOR_LENGTH:
            continue
        distance = math.dist([float(x) for x in stored], descriptor)
        if best_distance is None or distance < best_distance:
            best_distance = distance
            best = row

    if best is None or best_distance is None or best_distance >= FACE_MATCH_THRESHOLD:
        return jsonify({'ok': False, 'error': 'no_match'}), 401

    session.clear()
    session['uid'] = best['id']
    return jsonify({'ok': True, 'redirect': '/dashboard'})


@app.route('/api/auth/me')
def auth_me():
    user = current_user()
    return jsonify({'ok': True, 'user': user})


@app.route('/api/status')
def status():
    """API status"""
    classes = list(label_mapping.values()) if label_mapping else list(ASL_LABELS.values())
    return jsonify({
        'status': 'online',
        'model_loaded': model is not None,
        'model_type': MODEL_DESCRIPTION if model else 'none',
        'language': 'en',
        'languages': {
            'en': {
                'model_loaded': model is not None,
                'model_type': MODEL_DESCRIPTION,
                'classes': classes
            },
            'ar': {
                'model_loaded': _ar_interpreter is not None and AR_RECOGNITION_ENABLED,
                'recognition': 'available' if (AR_RECOGNITION_ENABLED and _ar_interpreter is not None) else 'unavailable',
                'model_type': AR_MODEL_DESCRIPTION if _ar_interpreter is not None else None,
                'classes': [v['ar'] for _, v in sorted((ar_label_mapping or {}).items())]
            }
        },
        'classes': classes,
        'timestamp': datetime.now().isoformat()
    })

@app.route('/api/predict', methods=['POST'])
def predict():
    """Predict ASL sign from image"""
    try:
        data = request.get_json(silent=True) or {}
        language = str(data.get('language') or request.args.get('language') or 'en').lower()

        if 'image' not in data:
            return jsonify({
                'success': False,
                'error': 'No image provided',
                'language': language
            }), 400

        if language.startswith('ar'):
            diagnose = str(data.get('diagnose') or request.args.get('diagnose') or '') in ('1', 'true')
            if not AR_RECOGNITION_ENABLED and not diagnose:
                return jsonify({
                    'success': False,
                    'error': 'recognition_unavailable',
                    'message': 'Arabic sign recognition is not available yet.',
                    'model_loaded': False,
                    'language': 'ar'
                })
            return jsonify(predict_sign_ar(data['image'], diagnose=diagnose))

        result = predict_sign(data['image'])
        result['language'] = 'en'

        return jsonify(result)

    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/batch_predict', methods=['POST'])
def batch_predict():
    """Predict multiple frames"""
    try:
        data = request.get_json()

        if not data or 'images' not in data:
            return jsonify({
                'success': False,
                'error': 'No images provided'
            }), 400

        images = data['images']
        # The live camera loop uses this endpoint, so the recognition language
        # has to be honoured here too. It used to be ignored, which is why
        # switching to Arabic kept answering with ASL letters.
        language = str(data.get('language') or request.args.get('language') or 'en').lower()
        is_ar = language.startswith('ar')

        if is_ar and not AR_RECOGNITION_ENABLED:
            return jsonify({
                'success': False,
                'error': 'recognition_unavailable',
                'message': 'Arabic sign recognition is not available yet.',
                'model_loaded': False,
                'language': 'ar'
            })

        results = []
        for img_data in images:
            results.append(predict_sign_ar(img_data) if is_ar else predict_sign(img_data))

        # Most common answer across the buffered frames
        predictions = [r['prediction'] for r in results
                       if r.get('success') and r.get('prediction')]
        if predictions:
            from collections import Counter
            most_common = Counter(predictions).most_common(1)[0][0]
            confidences = [r['confidence'] for r in results
                           if r.get('success') and r.get('prediction') == most_common]
            avg_confidence = float(np.mean(confidences)) if confidences else 0.0
        else:
            most_common = None
            avg_confidence = 0.0

        payload = {
            'success': True,
            'prediction': most_common,
            'confidence': avg_confidence,
            'frames_processed': len(images),
            'all_results': results,
            'language': 'ar' if is_ar else 'en'
        }
        if is_ar:
            # Arabic answers "not a letter" rather than guessing a letter, and
            # the server's own wording travels with the batch result.
            payload['recognized'] = most_common is not None
            if most_common is None:
                message = next((r.get('message') for r in results if r.get('message')), None)
                if message:
                    payload['message'] = message
        return jsonify(payload)

    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/save', methods=['POST'])
def save_translation():
    """Save translation to file"""
    try:
        data = request.get_json()
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

        os.makedirs('translations', exist_ok=True)
        filename = f"translations/translation_{timestamp}.json"

        with open(filename, 'w') as f:
            json.dump(data, f, indent=2)

        return jsonify({
            'success': True,
            'filename': filename
        })

    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/health')
def health():
    """Health check"""
    return jsonify({
        'status': 'healthy',
        'model_loaded': model is not None,
        'timestamp': datetime.now().isoformat()
    })

# ===== PAGE ROUTES (frontend only — all /api/* endpoints above are unchanged) =====

def _page(template, page_id, **ctx):
    return render_template(template, page_id=page_id, **ctx)

@app.route('/login')
def login_page():
    return _page('pages/login.html', 'login')

@app.route('/register')
def register_page():
    return _page('pages/register.html', 'register')

@app.route('/forgot-password')
def forgot_password_page():
    return _page('pages/forgot_password.html', 'forgot-password')

@app.route('/dashboard')
@login_required
def dashboard_page():
    return _page('pages/dashboard.html', 'dashboard')

@app.route('/translator')
@login_required
def translator_page():
    return _page('pages/translator.html', 'translator')

@app.route('/text-to-sign')
@login_required
def text_to_sign_page():
    return _page('pages/text_to_sign.html', 'text-to-sign')

@app.route('/history')
@login_required
def history_page():
    return _page('pages/history.html', 'history')

@app.route('/learning')
def learning_page():
    return _page('pages/learning.html', 'learning')

@app.route('/alphabet')
def alphabet_page():
    return _page('pages/alphabet.html', 'alphabet')

@app.route('/phrases')
def phrases_page():
    return _page('pages/phrases.html', 'phrases')

@app.route('/favorites')
@login_required
def favorites_page():
    return _page('pages/favorites.html', 'favorites')

@app.route('/profile')
@login_required
def profile_page():
    return _page('pages/profile.html', 'profile')

@app.route('/settings')
@login_required
def settings_page():
    return _page('pages/settings.html', 'settings')

@app.route('/help')
def help_page():
    return _page('pages/help.html', 'help')

@app.route('/about')
def about_page():
    return _page('pages/about.html', 'about')

@app.route('/accessibility')
def accessibility_page():
    return _page('pages/accessibility.html', 'accessibility')

@app.route('/onboarding')
def onboarding_page():
    return _page('pages/onboarding.html', 'onboarding')

if __name__ == '__main__':
    print("=" * 60)
    print("🤖 SignBridge Pro - ML Server")
    print("=" * 60)

    # Load model
    init_db()
    model_loaded = load_model()
    load_ar_model()

    print(f"\n📊 Model Status: {'✅ Loaded' if model_loaded else '⚠️  Mock Mode'}")
    print("=" * 60)
    print("🌐 Open: http://localhost:5000")
    print("=" * 60)

    app.run(debug=os.environ.get('FLASK_DEBUG', '0') == '1',
            host='0.0.0.0',
            port=int(os.environ.get('PORT', '5000')),
            threaded=True)
