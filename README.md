# SignBridge Pro — AI Sign Language Translator

Real-time ASL letter recognition in the browser: a Flask app serving a full web UI
(landing page, translator, learning center, alphabet, phrases, help) with a trained
CNN behind the camera.

The recognition model is trained on the public **Sign Language MNIST** dataset and
ships with the app (`models/asl_model.tflite`, 573 KB). Held-out accuracy on the
official 7,172-image test split: **98.93%** top-1, measured against these weights on
2026-12-15.

That figure describes the dataset, not a webcam. Sign Language MNIST images are
pre-cropped 28×28 grayscale hand tiles, while a camera delivers a whole scene, so
accuracy on real photographs is much lower. The translator now crops to the detected
hand before sending a frame, which closes part of that gap and not all of it.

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
  Arabic (`"language": "ar"`) currently answers `recognition_unavailable`: there is
  no Arabic recognition model, only the Arabic interface and fingerspelling reference.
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
