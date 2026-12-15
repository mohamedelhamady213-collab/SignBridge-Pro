# Legacy synthetic run — not the shipped weights

The files here are leftovers from an abandoned synthetic training run (commit
a01085f): a 2,000-row sample of the Sign Language MNIST CSVs and that run's
training plots. They are kept only so older commits still make sense.

They are **not** the weights the app ships. The shipped model is
`models/asl_model.tflite`, a MobileNetV3-small trained separately on ASL Alphabet
and real hand photographs; see the root README for what it scores.

Nothing at runtime reads this folder. `train_model.py` expects the dataset at
`dataset/train.csv` and `dataset/test.csv`; run `download_dataset.py` to
regenerate it there before training.
