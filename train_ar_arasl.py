#!/usr/bin/env python3
"""
SignBridge Pro - Arabic letter model (ArASL), reproducible training run.

This is the script that produced ar_model_v2.tflite. It trains the same architecture
family the app already loads and keeps the app's exact input/output contract:

    input  : [1, 96, 96, 3] float32   (grayscale replicated to 3 channels, scaled to [-1, 1])
    output : [1, 33] float32 softmax  (0-31 letters in models/ar_labels.json order, 32 = "not a letter")

Recipe
    dataset     ArASL, 54,049 images, 32 classes (DOI 10.17632/y7pckrw6z2.1)
    split       stratified 80/20 per class, seed 1337 -> 43,241 train / 10,808 test
    backbone    MobileNetV2 alpha=0.35, 96x96, ImageNet weights, frozen
    head        GAP -> Dense(256) -> BatchNorm -> ReLU -> Dropout(0.5) -> Dense(33, softmax)
    negatives   ~3.3k non-letter frames feed the 33rd class (ASL digit photos, degraded
                letters, background crops, flat/noise frames) - see build_negatives()
    measured    97.59% top-1 / 97.60% macro recall on the 10,808 held-out images

Usage
    python train_ar_arasl.py --data parquet     # downloads/reads the HF mirror parquet
    python train_ar_arasl.py --data /path/to/ArASL_Database_54K_Final  # class-subfolder tree

Dataset
    ArASL (DOI 10.17632/y7pckrw6z2.1), 54,049 images in 32 class subfolders. Nothing is
    committed to this repo: pass its location with --data, or use --data parquet for the
    Hugging Face mirror, which reads a local arasl.parquet from the working directory.

Dependencies (not in requirements.txt, which is the runtime image)
    numpy, Pillow, tensorflow 2.15, scipy (temperature fit), duckdb (parquet mode only).
    Training wants a GPU; the frozen MobileNetV2-0.35 head trains in a few minutes on one.

Output
    models/ar_model.tflite by default (--out), plus the temperature value it prints for
    AR_TEMPERATURE in app.py. The app's contract is fixed: 96x96 RGB in [-1,1], 33 classes.
"""
import argparse, io, json, os, time
import numpy as np
from PIL import Image, ImageFilter

IMG = 96
SEED = 1337
CLASS_ORDER = ['ain','al','aleff','bb','dal','dha','dhad','fa','gaaf','ghain','ha','haa','jeem','kaaf','khaa',
               'la','laam','meem','nun','ra','saad','seen','sheen','ta','taa','thaa','thal','toot','waw','ya','yaa','zay']


def load_arasl(source):
    """Return (uint8 array [N,96,96], int labels [N]) with the app's preprocessing applied."""
    xs, ys = [], []
    if source == 'parquet':
        import duckdb
        con = duckdb.connect()
        rows = con.execute("SELECT image.bytes, label FROM read_parquet('arasl.parquet')").fetchall()
        for blob, lab in rows:
            xs.append(np.asarray(Image.open(io.BytesIO(blob)).convert('L').resize((IMG, IMG))))
            ys.append(int(lab))
    else:  # one subfolder per class, as the official archive ships it
        for lab, name in enumerate(CLASS_ORDER):
            d = os.path.join(source, name)
            for fn in sorted(os.listdir(d)):
                xs.append(np.asarray(Image.open(os.path.join(d, fn)).convert('L').resize((IMG, IMG))))
                ys.append(lab)
    return np.stack(xs).astype(np.uint8), np.array(ys, dtype=np.int64)


def split_stratified(y, frac=0.2, seed=SEED):
    rng = np.random.RandomState(seed); test = []
    for c in range(32):
        idx = np.where(y == c)[0]; idx = idx[rng.permutation(len(idx))]
        test.append(idx[:int(round(frac * len(idx)))])
    test = np.sort(np.concatenate(test)); mask = np.ones(len(y), bool); mask[test] = False
    return np.where(mask)[0], test


def build_negatives(x96, seed=7):
    """Frames that are not an ArASL letter: real non-Arabic hand photos, damaged letters,
    background crops, flat and noise frames. These train the 33rd 'not a letter' class."""
    rng = np.random.RandomState(seed); neg = []
    for p in sorted(__import__('glob').glob('asl_digits/**/Dataset/**/*', recursive=True)):
        if p.lower().endswith(('.jpg', '.jpeg', '.png')):
            try: neg.append(np.asarray(Image.open(p).convert('L').resize((IMG, IMG))))
            except Exception: pass
    for i in rng.choice(len(x96), 700, replace=False):
        im = Image.fromarray(x96[i]); k = rng.randint(0, 5)
        if k == 0: im = im.filter(ImageFilter.GaussianBlur(rng.uniform(4, 9)))
        elif k == 1: im = im.resize((12, 12)).resize((IMG, IMG))
        elif k == 2: im = im.rotate(rng.uniform(35, 90))
        elif k == 3:
            a = np.asarray(im).astype(np.float32) / 255.0
            im = Image.fromarray(np.clip((a ** rng.uniform(0.15, 0.4)) * 255, 0, 255).astype(np.uint8))
        else:
            a = np.asarray(im).astype(np.int16)
            im = Image.fromarray(np.clip(a + rng.normal(0, 60, a.shape), 0, 255).astype(np.uint8))
        neg.append(np.asarray(im))
    for i in rng.choice(len(x96), 900, replace=False):
        s = rng.randint(28, 40); yy = rng.choice([0, IMG - s]); xx = rng.choice([0, IMG - s])
        neg.append(np.asarray(Image.fromarray(x96[i][yy:yy+s, xx:xx+s]).resize((IMG, IMG))))
    for v in (0, 32, 64, 128, 192, 255): neg += [np.full((IMG, IMG), v, np.uint8)] * 2
    for s in (5, 20, 60, 120):
        for _ in range(75): neg.append(np.clip(rng.normal(128, s, (IMG, IMG)), 0, 255).astype(np.uint8))
    for _ in range(200): neg.append(rng.randint(0, 256, (IMG, IMG)).astype(np.uint8))
    return np.stack(neg).astype(np.uint8)


def to_input(x):
    a = x.astype(np.float32) / 255.0
    return (np.repeat(a[..., None], 3, axis=3) * 2.0 - 1.0).astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='parquet', help="'parquet' or a path to the class-subfolder tree")
    ap.add_argument('--out', default='models/ar_model.tflite')
    args = ap.parse_args()
    os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3'
    import tensorflow as tf
    from tensorflow import keras
    from tensorflow.keras import layers
    tf.random.set_seed(SEED); np.random.seed(SEED)

    x, y = load_arasl(args.data)
    tr, te = split_stratified(y)
    print('train %d  test %d' % (len(tr), len(te)))

    base = keras.applications.MobileNetV2(alpha=0.35, input_shape=(IMG, IMG, 3), include_top=False,
                                          weights='imagenet', pooling='avg')
    base.trainable = False
    @tf.function(input_signature=[tf.TensorSpec([512, IMG, IMG, 3], tf.float32)], reduce_retracing=True)
    def fwd(t): return base(t, training=False)

    def feats(xs):
        out = np.zeros((len(xs), 1280), np.float32)
        for s in range(0, len(xs), 512):
            a = to_input(xs[s:s+512])
            if len(a) < 512: a = np.concatenate([a, np.zeros((512 - len(a), IMG, IMG, 3), np.float32)])
            out[s:s+len(xs[s:s+512])] = fwd(a).numpy()[:len(xs[s:s+512])]
        return out

    print('backbone features...', flush=True); t0 = time.time()
    F = feats(x); print('%.0fs' % (time.time() - t0), flush=True)
    NF = feats(build_negatives(x))
    rn = np.random.RandomState(11); perm = rn.permutation(len(NF)); ncut = int(0.8 * len(NF))

    rv = np.random.RandomState(23); vp = rv.permutation(len(tr)); nv = int(0.1 * len(tr))
    fit_i, val_i = tr[vp[nv:]], tr[vp[:nv]]
    Xfit = np.concatenate([F[fit_i], NF[perm[:ncut]]])
    yfit = np.concatenate([y[fit_i], np.full(ncut, 32)])
    Xval = np.concatenate([F[val_i], NF[perm[ncut:]]])
    yval = np.concatenate([y[val_i], np.full(len(NF) - ncut, 32)])

    head = keras.Sequential([layers.Input((1280,)), layers.Dense(256), layers.BatchNormalization(),
                             layers.Activation('relu'), layers.Dropout(0.5), layers.Dense(33, activation='softmax')])
    head.compile(keras.optimizers.Adam(1e-3), 'sparse_categorical_crossentropy', metrics=['accuracy'])
    head.fit(Xfit, yfit, validation_data=(Xval, yval), epochs=150, batch_size=512, verbose=2, shuffle=True,
             callbacks=[keras.callbacks.EarlyStopping(monitor='val_accuracy', patience=15, restore_best_weights=True)])

    p = head.predict(F[te], batch_size=1024, verbose=0); pred = p.argmax(1)
    acc = float((pred == y[te]).mean())
    per = {int(c): float((pred[y[te] == c] == c).mean()) for c in range(32)}
    print('TEST top-1 %.4f  macro recall %.4f' % (acc, np.mean(list(per.values()))))

    # temperature scaling on the validation slice, so the confidence the app shows means something
    pv = head.predict(Xval, batch_size=1024, verbose=0).astype(np.float64)
    from scipy.optimize import minimize_scalar
    def nll(T):
        z = np.log(np.clip(pv, 1e-12, None)) / T; z -= z.max(1, keepdims=True)
        return -(z - np.log(np.exp(z).sum(1, keepdims=True)))[np.arange(len(yval)), yval].mean()
    T = float(minimize_scalar(nll, bounds=(0.5, 8.0), method='bounded').x)
    print('temperature T = %.4f  -> set AR_TEMPERATURE in app.py' % T)

    inp = layers.Input((IMG, IMG, 3), name='input'); z = base(inp, training=False)
    for l in head.layers:
        if not isinstance(l, layers.InputLayer): z = l(z)
    tfl = tf.lite.TFLiteConverter.from_keras_model(keras.Model(inp, z)).convert()
    open(args.out, 'wb').write(tfl)
    json.dump({'top1': acc, 'macro_recall': float(np.mean(list(per.values()))), 'per_class': per,
               'temperature': T, 'n_test': int(len(te)), 'split_seed': SEED,
               'preprocessing': 'convert L -> resize 96 -> /255 -> 3ch -> [-1,1]'},
              open(os.path.splitext(args.out)[0] + '_metrics.json', 'w'), indent=1)
    print('wrote %s (%d bytes)' % (args.out, len(tfl)))


if __name__ == '__main__':
    main()
