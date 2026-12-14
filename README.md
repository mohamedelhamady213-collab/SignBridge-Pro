# 🤖 SignBridge Pro - ML Edition

**AI-Powered Sign Language Translator with Real ML Backend**

Same beautiful UI, now with real machine learning predictions!

---

## 📁 Project Structure

```
signbridge_pro_ml/
├── app.py                    # Flask backend with ML model
├── download_dataset.py       # Dataset downloader
├── train_model.py           # Model training script
├── requirements.txt         # Python dependencies
├── README.md               # This file
│
├── dataset/                # Dataset folder (auto-created)
│   ├── train.csv
│   └── test.csv
│
├── models/                 # Trained models (auto-created)
│   ├── asl_model.keras
│   ├── asl_model_saved/
│   ├── asl_model.tflite
│   ├── best_model.h5
│   ├── label_mapping.json
│   └── training_history.png
│
├── static/                 # Frontend assets
│   ├── style.css          # Same beautiful styling
│   ├── main.js            # Updated with ML integration
│   └── sign-bg.mp4        # Background video
│
└── templates/
    └── index.html         # Same UI
```

---

## 🚀 Quick Start

### Step 1: Install Dependencies

```bash
pip install -r requirements.txt
```

### Step 2: Download Dataset

```bash
python download_dataset.py
```

This will download the **Sign Language MNIST** dataset or create a synthetic one for testing.

### Step 3: Train the Model

```bash
python train_model.py
```

This will:
- Load and preprocess the dataset
- Train a CNN model
- Save the model in multiple formats
- Generate training history plots

**Training takes:** 10-30 minutes depending on your hardware

### Step 4: Run the Server

```bash
python app.py
```

Open your browser: **http://localhost:5000**

---

## 🎯 How It Works

### Without Model (Demo Mode)
- Uses local hand tracking (MediaPipe)
- Rule-based letter detection
- Works immediately without training

### With Model (ML Mode)
1. Camera captures hand gesture
2. Frame is sent to Flask backend
3. CNN model processes the image
4. Returns predicted letter + confidence
5. Results displayed in real-time

---

## 📊 Model Architecture

```
Input: 28x28x1 (grayscale hand image)

Conv2D (32 filters) → BatchNorm → ReLU
Conv2D (32 filters) → BatchNorm → ReLU
MaxPool → Dropout(0.25)

Conv2D (64 filters) → BatchNorm → ReLU
Conv2D (64 filters) → BatchNorm → ReLU
MaxPool → Dropout(0.25)

Conv2D (128 filters) → BatchNorm → ReLU
Conv2D (128 filters) → BatchNorm → ReLU
MaxPool → Dropout(0.25)

Flatten
Dense(512) → BatchNorm → ReLU → Dropout(0.5)
Dense(256) → BatchNorm → ReLU → Dropout(0.5)
Dense(27) → Softmax

Output: 27 classes (A-Z + space)
```

---

## 🔧 Configuration

### Adjust Detection Settings
- **Confidence Threshold**: 0.3 - 0.95
- **Letter Cooldown**: 500ms - 3000ms
- **Frame Buffer Size**: Number of frames to average

### Backend API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/status` | GET | Check model status |
| `/api/predict` | POST | Predict single frame |
| `/api/batch_predict` | POST | Predict multiple frames |
| `/api/save` | POST | Save translation |
| `/api/health` | GET | Health check |

---

## 📈 Improving Accuracy

1. **Better Dataset**: Use real ASL dataset with more samples
2. **Data Augmentation**: Already included (rotation, shift, zoom)
3. **More Epochs**: Increase training epochs
4. **Larger Model**: Add more layers/filters
5. **Hand Cropping**: Crop hand region before prediction

---

## 🐛 Troubleshooting

### "No module named 'tensorflow'"
```bash
pip install tensorflow
```

### "Model not found"
Run training first:
```bash
python train_model.py
```

### "Camera not working"
- Allow camera permissions in browser
- Use HTTPS or localhost

### Slow predictions
- Reduce `bufferSize` in main.js
- Use lighter model
- Enable GPU acceleration

---

## 🎨 Same UI Features

✅ Real-time hand tracking  
✅ Beautiful glassmorphism design  
✅ Particle effects & animations  
✅ Text-to-speech  
✅ Sign language guide  
✅ Common sentences  
✅ Text-to-sign converter  
✅ Settings panel  
✅ Toast notifications  

---

## 👨‍💻 Developer

**Y&M** - Software Developer

---

## 📜 License

© 2024 SignBridge Pro. All rights reserved.

---

## 🪟 Running on Windows (Premium Edition)

### Step 1 — Install Python
Install **Python 3.10 – 3.12** from [python.org](https://www.python.org/downloads/).
On the first installer screen, tick **"Add python.exe to PATH"** — this is essential.

### Step 2 — Open the project
Unzip the project, open a **Command Prompt** (or PowerShell) in the project folder
(the one containing `app.py` and `requirements.txt`):

```bat
cd C:\path\to\signbridge_pro_ml
```

### Step 3 — Create a virtual environment (recommended)

```bat
python -m venv venv
venv\Scripts\activate
```

> If PowerShell refuses to activate with "running scripts is disabled", run instead:
> `venv\Scripts\activate.bat` (in Command Prompt) or execute
> `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser` once in PowerShell.

### Step 4 — Install dependencies

```bat
pip install -r requirements.txt
```

On Python 3.12 the requirements file automatically selects `tensorflow>=2.16`
(TensorFlow 2.15 does not ship wheels for 3.12). Installation may take a few minutes.

### Step 5 — Start the server

```bat
python app.py
```

The console shows `* Running on http://127.0.0.1:5000`.

### Step 6 — Open in your browser
Open **http://localhost:5000** in Chrome or Edge.
Allow the **camera** when prompted (click the padlock icon in the address bar →
Camera → Allow, if you previously denied it).

### Troubleshooting
| Problem | Fix |
|---|---|
| `python` is not recognized | Re-run the Python installer and tick "Add to PATH", or use `py -m venv venv` |
| Camera is blocked | Browsers only allow camera on **HTTPS or localhost** — use `http://localhost:5000` |
| Predictions say "Demo mode" | The model weight shard (`models/asl_model_saved/variables/variables.data-00000-of-00001`) is missing from this archive — restore it from the original training machine and restart. See TRANSFORMATION_NOTES.md |
| Port 5000 already in use | Close the other app, or edit the last line of `app.py` to `app.run(..., port=5001)` |
| Antivirus slows first start | TensorFlow import is heavy on first run — this is normal |
