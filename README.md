# SignBridge Pro — AI Sign Language Translator

Real-time ASL letter recognition in the browser: a Flask app serving a full web UI
(landing page, translator, learning center, alphabet, phrases, help) with a trained
CNN behind the camera.

**English — MobileNetV3-small at 128×128.** ImageNet-pretrained, then fine-tuned at
128×128 on the public **ASL Alphabet** dataset plus **425 real hand photographs**. It
recognises the 24 static ASL letters (A-I and K-Y; J and Z are motion letters) and
ships as `models/asl_model.tflite`, 6.2 MB, input `(1,128,128,1)` float32 in [0,1].
Greyscale is replicated to three channels and ImageNet-normalised inside the exported
graph, so the page sends one channel. J and Z are motion letters and are not recognised
by a single-frame model; the UI marks them as motion signs.

| Test | Top-1 |
| --- | --- |
| 3,000 held-out ASL Alphabet images | **98.6%** |
| 131 held-out real photos, hand-cropped (same collection as the training photos) | **72.5%** |
| The same 131 photos, cross-collection | **25.2%** |

Read those together. The first row describes pre-cropped tiles of a hand that already
fills the frame; a camera delivers a whole scene. The translator crops to the detected
hand, grows that box by 18% and pads it black before sending it, which is the second
row, not the first. Do not quote 98.6% as camera accuracy.

The **720 real photographs are not in this repository**. They come from
<https://huggingface.co/datasets/EitanG98/asl_letters> (unlicense). `train_asl_mnv3_128.py`
needs both data roots (see its header); without the photographs it reproduces the
cross-collection model (25.2%), not the mixed weights that ship. The script writes
`models/asl_model_mnv3_128.tflite`, which is shipped here as `models/asl_model.tflite`.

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
- `requirements-train.txt` holds the training-only packages for
  `train_asl_mnv3_128.py` (torch, torchvision, numpy, pillow, plus the ONNX/TFLite
  export chain). `train_model.py` and `notebooks/train.ipynb` are **superseded**: they
  train the old 28x28 CNN and no longer reproduce the app.
- The site is also deployed at https://signbridge-pro.onrender.com (free tier, so the
  first visit after a quiet period can take up to a minute to wake).

---

## Repository notes

`legacy/synthetic-run/` holds the dataset sample and training plots from an
abandoned synthetic run (commit a01085f). They are leftovers, not the shipped
weights, and nothing at runtime reads them.
