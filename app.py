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

MODEL_PATHS = [
    'models/asl_model.tflite',
]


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
                'model_loaded': False,
                'recognition': 'unavailable'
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
            return jsonify({
                'success': False,
                'error': 'recognition_unavailable',
                'message': 'Arabic sign recognition is not available yet.',
                'model_loaded': False,
                'language': 'ar'
            })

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

    print(f"\n📊 Model Status: {'✅ Loaded' if model_loaded else '⚠️  Mock Mode'}")
    print("=" * 60)
    print("🌐 Open: http://localhost:5000")
    print("=" * 60)

    app.run(debug=os.environ.get('FLASK_DEBUG', '0') == '1',
            host='0.0.0.0',
            port=int(os.environ.get('PORT', '5000')),
            threaded=True)
