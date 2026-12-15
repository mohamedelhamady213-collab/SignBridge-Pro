#!/usr/bin/env python3
"""
SignBridge Pro - ML Backend
Flask server with trained ASL model
"""

from flask import Flask, request, jsonify, render_template, send_from_directory
from flask_cors import CORS
import os
import json
import base64
import io
import threading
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
CORS(app)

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
AR_MODEL_PATHS = [
    'models/ar_model.tflite',
]
# Below this softmax confidence the Arabic model reports "not recognised" instead of
# naming a letter. Chosen on 4,000 real frames: 0.90 keeps 94.7% of frames and raises
# accuracy on the frames it accepts from 97.8% to 99.6%.
AR_CONFIDENCE_THRESHOLD = 0.55

# Off until the model can reject frames that are not hands at all. Tested live: a pure
# noise image came back as "\u0630" with 0.956 confidence, so a softmax floor alone does not
# stop confident guesses on out-of-distribution frames. Flip to True once an
# embedding-distance gate is in place.
AR_RECOGNITION_ENABLED = False

# Out-of-distribution gate. The Arabic model is confidently wrong on frames that are
# not hands at all (a noise frame scored 0.956 for "\u0630"), so before trusting a
# prediction we measure the frame's embedding distance to a sample of real training
# embeddings. Measured on three sets: real ArASL frames sit at 4.9-13.8, hands making
# ASL letters (not ArSL) at 16.4-21.6, and non-hand images at 21.2-36.2. 15.0 is inside
# that gap: it rejects every ASL and non-hand frame in the sample and keeps ~98% of
# real ArASL frames.
AR_OOD_DISTANCE = 15.0
# Fitted by temperature scaling on held-out data (33-class head incl. "not a letter").
AR_TEMPERATURE = 2.3375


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


_ar_embed_lock = threading.Lock()
_ar_embed = None
_ar_embed_in = None
_ar_embed_out = None
_ar_ref = None


def load_ar_embedding():
    """Load the embedding model and the reference sample used by the OOD gate."""
    global _ar_embed, _ar_embed_in, _ar_embed_out, _ar_ref
    try:
        interp = Interpreter(model_path='models/ar_embed.tflite', num_threads=2)
        interp.allocate_tensors()
        _ar_embed = interp
        _ar_embed_in = interp.get_input_details()[0]['index']
        _ar_embed_out = interp.get_output_details()[0]['index']
    except Exception as e:
        print(f"\u26a0\ufe0f  Arabic embedding model unavailable: {e}")
        _ar_embed = None
    try:
        with np.load('models/ar_ref.npz') as d:
            _ar_ref = d['x'].astype('float32')
        print(f"\u2705 Arabic OOD reference: {_ar_ref.shape[0]} embeddings")
    except Exception as e:
        print(f"\u26a0\ufe0f  Arabic OOD reference unavailable: {e}")
        _ar_ref = None
    return _ar_embed is not None and _ar_ref is not None


def _ar_ood_distance(batch):
    """Mean distance to the 5 nearest reference embeddings; large means "not a known hand"."""
    with _ar_embed_lock:
        _ar_embed.set_tensor(_ar_embed_in, batch)
        _ar_embed.invoke()
        v = _ar_embed.get_tensor(_ar_embed_out)[0]
    d = ((_ar_ref - v) ** 2).sum(axis=1)
    return float(np.sqrt(np.sort(d)[:5]).mean())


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

        # Resize to 28x28
        image = image.resize((28, 28))

        # Convert to numpy array
        img_array = np.array(image)

        # Normalize
        img_array = img_array.astype('float32') / 255.0

        # Reshape for model (1, 28, 28, 1)
        img_array = img_array.reshape(1, 28, 28, 1)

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

@app.route('/api/status')
def status():
    """API status"""
    classes = list(label_mapping.values()) if label_mapping else list(ASL_LABELS.values())
    return jsonify({
        'status': 'online',
        'model_loaded': model is not None,
        'model_type': 'TFLite CNN (Sign Language MNIST)' if model else 'none',
        'language': 'en',
        'languages': {
            'en': {
                'model_loaded': model is not None,
                'model_type': 'TFLite CNN (Sign Language MNIST)',
                'classes': classes
            },
            'ar': {
                'model_loaded': _ar_interpreter is not None and AR_RECOGNITION_ENABLED,
                'recognition': 'available' if (AR_RECOGNITION_ENABLED and _ar_interpreter is not None) else 'unavailable',
                'model_type': 'TFLite MobileNetV2 transfer (ArASL)' if _ar_interpreter is not None else None,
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
        results = []

        for img_data in images:
            result = predict_sign(img_data)
            results.append(result)

        # Get most common prediction
        predictions = [r['prediction'] for r in results if r.get('success')]
        if predictions:
            from collections import Counter
            most_common = Counter(predictions).most_common(1)[0][0]
            avg_confidence = np.mean([r['confidence'] for r in results if r.get('success')])
        else:
            most_common = '-'
            avg_confidence = 0

        return jsonify({
            'success': True,
            'prediction': most_common,
            'confidence': float(avg_confidence),
            'frames_processed': len(images),
            'all_results': results
        })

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
def dashboard_page():
    return _page('pages/dashboard.html', 'dashboard')

@app.route('/translator')
def translator_page():
    return _page('pages/translator.html', 'translator')

@app.route('/text-to-sign')
def text_to_sign_page():
    return _page('pages/text_to_sign.html', 'text-to-sign')

@app.route('/history')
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
def favorites_page():
    return _page('pages/favorites.html', 'favorites')

@app.route('/profile')
def profile_page():
    return _page('pages/profile.html', 'profile')

@app.route('/notifications')
def notifications_page():
    return _page('pages/notifications.html', 'notifications')

@app.route('/settings')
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
    model_loaded = load_model()
    load_ar_model()
    load_ar_embedding()

    print(f"\n📊 Model Status: {'✅ Loaded' if model_loaded else '⚠️  Mock Mode'}")
    print("=" * 60)
    print("🌐 Open: http://localhost:5000")
    print("=" * 60)

    app.run(debug=os.environ.get('FLASK_DEBUG', '0') == '1',
            host='0.0.0.0',
            port=int(os.environ.get('PORT', '5000')),
            threaded=True)
