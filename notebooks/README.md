# notebooks/ — superseded

`train.ipynb` trains the old 28x28 CNN on Sign Language MNIST. The app does not load
that model any more: the weights that serve today come from `train_asl_mnv3_128.py`
(MobileNetV3-small, 128x128, ASL Alphabet plus real hand photographs). Running this
notebook will not reproduce the app. It is kept for history only.

It is also not valid JSON: several cells contain unescaped double quotes inside the
`source` strings (for example `print(f"TensorFlow version: {tf.__version__}")`), so
Jupyter cannot open it as it stands. Nothing in the app depends on it.
