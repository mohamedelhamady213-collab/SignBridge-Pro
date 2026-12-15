# SignBridge Pro — AI Sign Language Translator

Real-time ASL letter recognition in the browser: a Flask app serving a full web UI
(landing page, translator, learning center, alphabet, phrases, help) with a trained
CNN behind the camera.

The recognition model ships with the app (`models/asl_model.tflite`, 1.7 MB). It is a
TFLite CNN trained on the public **Sign Language MNIST** dataset mixed with 425 real
hand photographs, and it takes 28×28 grayscale hand tiles.

Measured on 2026-12-15 against these weights:

| Test | Top-1 |
| --- | --- |
| Official Sign Language MNIST test split (7,172 images) | **98.77%** |
| 131 real photographs it never trained on, hand cropped and square-padded | **51.1%** |
| The same photographs as whole camera frames | **32.8%** |

Read those together. The dataset figure describes 28×28 tiles of a hand that already
fills the frame; a camera delivers a whole scene, and accuracy on real photographs is
much lower. The translator crops to the detected hand and square-pads that crop before
sending a frame, which is the middle row, not the first. Do not quote 98.77% as
camera accuracy.

It recognises the **24 static ASL letters**. J and Z are motion letters and are not
recognised by a single-frame model — the UI marks them as motion signs.

---

## Run it on your laptop

You need **Python 3.10 or 3.11** (TensorFlow 2.15, which Windows installs, does not
support 3.12+). Check with `python --version`.

**1. Install (once)**

```bash
python -m venv .venv
```

Windows:
```bash
.venv\Scripts\activate
```
macOS / Linux:
```bash
source .venv/bin/activate
```

Then:
```bash
pip install -r requirements.txt
```

**2. Run**

```bash
python app.py
```

Open **http://localhost:5000** in your browser.

**3. Use the translator**

Go to *Live Translator*, press *Start Camera*, allow camera access, and hold a letter
sign steady in front of the camera. The browser needs `localhost` or HTTPS for camera
access — `http://localhost:5000` is fine.

---

## Notes

- On Linux/macOS the app uses `tflite-runtime`; on Windows `pip` installs
  `tensorflow-cpu` and the app uses its built-in TFLite interpreter. Both paths are
  already handled in `app.py`.
- `GET /api/status` shows whether the model loaded (`model_loaded: true`).
  `POST /api/predict` takes `{"image": "<base64 image>", "language": "en"}`.
  Arabic (`"language": "ar"`) is served by a second model: TFLite MobileNetV2-0.35
  at 96×96, trained on **ArASL** (32 classes, 54,049 images) with an extra
  "not a letter" class, scoring 97.6% top-1 on 10,808 held-out images. The training
  script is `train_ar_arasl.py`. It refuses a hand that is not an Arabic letter
  rather than guessing.
- Confidence is the model's real softmax output. A hand that is not clearly a letter
  comes back with low confidence — that is the model being honest, not a bug.
- `requirements-train.txt` adds the training-only packages (TensorFlow, pandas,
  scikit-learn, matplotlib) if you want to retrain with `train_model.py`.
- The site is also deployed at https://signbridge-pro.onrender.com (free tier, so the
  first visit after a quiet period can take up to a minute to wake).

---

## Repository notes

`legacy/synthetic-run/` holds the dataset sample and training plots from an
abandoned synthetic run (commit a01085f). They are leftovers, not the shipped
weights, and nothing at runtime reads them.
