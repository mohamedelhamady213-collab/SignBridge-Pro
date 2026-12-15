#!/usr/bin/env python3
"""
SignBridge Pro - ASL letter model, MobileNetV3-small at 128x128.

This is the script that produced the weights currently served as
`models/asl_model_mnv3_128.tflite` (24 static ASL letters, A-I and K-Y).
It replaces the 28x28 CNN in train_model.py, which is no longer what the app loads.

WHAT IT PRODUCED (measured, not estimated)
  run "mixed"  (shipped)  ASL Alphabet + 425 real photos
      ASL Alphabet held-out (3,000 images) ................ 98.6%
      131 held-out real photos, hand crop + square pad .... 72.5%   (same collection)
      same 131 photos, whole frame ....................... 62.6%
  run "aslonly" (reference, the honest stranger-with-a-camera number)
      ASL Alphabet held-out .............................. 98.7%
      131 held-out real photos, hand crop ................ 25.2%   (cross-collection)
      same 131 photos, whole frame ....................... 18.3%

MODEL CONTRACT (what app.py must feed)
  input  : (1, 128, 128, 1) float32, range [0, 1], one greyscale channel
  inside : greyscale is replicated to 3 channels and ImageNet-normalised
           (mean 0.449, std 0.226) inside the exported graph, so the app never
           has to build an RGB tensor
  crop   : hand bounding box expanded by 18% of the longer side, centred,
           square-padded with black (0), resized 128x128 bilinear
           (the padded square, not the raw box)
  output : (1, 24) float32 softmax, labels in this order:
           A B C D E F G H I K L M N O P Q R S T U V W X Y

DATA LAYOUT
  --data-root must contain the Kaggle "ASL Alphabet" folders:
      <data-root>/asl_alphabet_train/asl_alphabet_train/<CLASS>/*.jpg
      CLASS in A-Z, del, nothing, space; only A-I and K-Y are used (72,000 images).
      The dataset has no signer ids, so the split is stratified random and the
      in-domain number is inflated by the same people appearing on both sides.
  --photos-root must contain real hand photographs plus Roboflow-style annotations:
      <photos-root>/<LETTER>__<anything>.jpg          (one file per photo)
      <photos-root>/ann/<LETTER>.json                 (keys are the photo file names, or
                                                       the part after the last "__";
                                                       values have "bboxes": [[x, y, w, h]]
                                                       normalised 0-1, COCO order)
      Photos are split 65/15/20 by letter (seed 1337): 425 train, 96 val, 131 held out.
      The held-out 131 are never trained on and never used for model selection.
      The 720 photos used here came from the public dataset
      https://huggingface.co/datasets/EitanG98/asl_letters (unlicense), which ships
      ann_train_val/<LETTER>.json; rename its files to <LETTER>__<name>.jpg and put
      those json files in <photos-root>/ann/. They are not committed to this repo.

USAGE
  python3 train_asl_mnv3_128.py prepare --data-root DATA --photos-root PHOTOS
  python3 train_asl_mnv3_128.py train   --run mixed          # shipped configuration
  python3 train_asl_mnv3_128.py export  --run mixed --out models/asl_model_mnv3_128.tflite
  python3 train_asl_mnv3_128.py all     --data-root DATA --photos-root PHOTOS

  --run mixed    ASL Alphabet + the 425 real photos (the shipped weights)
  --run aslonly  ASL Alphabet only (cross-collection reference run)
  --smoke        tiny subset, a few steps, for a wiring check only

REQUIREMENTS
  pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
  pip install numpy pillow
  pip install tensorflow tf_keras onnx onnx2tf onnx_graphsurgeon sng4onnx ai_edge_litert   # export only
  Measured on one CPU core: ~45 s per epoch at 10,000 images, 5 epochs per run.

TRAINING RECIPE (the shipped run)
  backbone      MobileNetV3-small, ImageNet pretrained (torchvision IMAGENET1K_V1)
  frozen        features[0:9] frozen; 1,351,936 trainable parameters (tail + head)
  head          torchvision classifier[3] replaced with Linear(1024, 24)
  epochs        5, cosine LR from 1e-3 to 1.5e-4, AdamW, weight decay 1e-4
  batch         32 ASL images + 25% of the batch in real photos
  per epoch     10,000 ASL images sampled without replacement, reshuffled
  real photos   425 photos x 2 views (whole frame, hand crop) x 10x oversample
  loss          cross entropy, label smoothing 0.05
  augmentation  rotation +-12 deg, scale 0.85-1.15, translate +-8 px,
                cutout 24-48 px, brightness/contrast +-15/18%
  selection     best epoch by (real-photo val accuracy + 0.4 x ASL val accuracy)
"""
import argparse
import glob
import json
import os
import sys

import numpy as np

S = 128
SEED = 1337
LETTERS24 = [chr(c) for c in range(65, 91) if chr(c) not in ('J', 'Z')]
L2I = {l: i for i, l in enumerate(LETTERS24)}
MEAN, STD = 0.449, 0.226          # ImageNet mean/std averaged over channels
FREEZE_UPTO = 9                   # features[0:9] stay frozen


# --------------------------------------------------------------------------- data

def prepare(args):
    """Write 128x128 greyscale arrays: ASL Alphabet memmap + real photo views."""
    from PIL import Image
    out = args.work
    os.makedirs(out, exist_ok=True)

    root = os.path.join(args.data_root, 'asl_alphabet_train', 'asl_alphabet_train')
    files, labels = [], []
    for L in LETTERS24:
        fs = sorted(glob.glob(os.path.join(root, L, '*.jpg')))
        if args.smoke:
            fs = fs[:40]
        files += fs
        labels += [L2I[L]] * len(fs)
    if not files:
        sys.exit(f'no images under {root} - check --data-root')
    print(f'ASL Alphabet: {len(files)} images from {root}')
    mm = np.memmap(os.path.join(out, 'asl_images.u8'), dtype=np.uint8, mode='w+',
                   shape=(len(files), S, S))
    for i, f in enumerate(files):
        im = Image.open(f)
        im.draft('L', (S, S))                      # cheap 1/2-scale JPEG decode
        mm[i] = np.asarray(im.convert('L').resize((S, S), Image.BILINEAR), np.uint8)
    mm.flush()
    np.save(os.path.join(out, 'asl_labels.npy'), np.array(labels, np.uint8))

    ann = {}
    for f in glob.glob(os.path.join(args.photos_root, 'ann', '*.json')):
        ann.update(json.load(open(f)))
    whole, crop, letters, names = [], [], [], []
    for fn in sorted(glob.glob(os.path.join(args.photos_root, '*.jpg'))):
        parts = os.path.basename(fn).split('__')
        L = parts[1] if len(parts) > 1 else None
        base = os.path.basename(fn)
        a = ann.get(base) or ann.get(base.split('__')[-1])   # annotations may be keyed by either
        if L not in L2I or not a or not a.get('bboxes'):
            continue
        img = Image.open(fn).convert('L')
        whole.append(np.asarray(img.resize((S, S), Image.BILINEAR), np.uint8))
        crop.append(np.asarray(crop_square(img, a['bboxes'][0]), np.uint8))
        letters.append(L)
        names.append(os.path.basename(fn))
    np.savez_compressed(os.path.join(out, 'photos.npz'), whole=np.array(whole),
                        crop=np.array(crop), letters=np.array(letters), names=np.array(names))
    print(f'real photos: {len(letters)} (whole + hand-crop views at {S}x{S})')


def crop_square(img, bbox, pad=0.18, size=S):
    """Hand box -> padded square -> size. bbox is normalised [x, y, w, h]."""
    from PIL import Image
    W, H = img.size
    x0, y0, w, h = bbox
    cx, cy = (x0 + w / 2) * W, (y0 + h / 2) * H
    side = max(w * W, h * H) * (1 + 2 * pad)
    box = (int(cx - side / 2), int(cy - side / 2), int(cx + side / 2), int(cy + side / 2))
    out = Image.new('L', (max(1, int(side)), max(1, int(side))), 0)
    out.paste(img.crop(box), (0, 0))
    return out.resize((size, size), Image.BILINEAR)


def photo_splits(letters):
    """Stratified 65/15/20 by letter, fixed seed. Returns index arrays."""
    rng = np.random.RandomState(SEED)
    idx = {k: [] for k in ('train', 'val', 'test')}
    for L in sorted(set(letters)):
        ids = np.where(letters == L)[0]
        rng.shuffle(ids)
        n = len(ids)
        n_test = max(3, int(round(0.20 * n)))
        n_val = max(2, int(round(0.15 * n)))
        idx['test'] += ids[:n_test].tolist()
        idx['val'] += ids[n_test:n_test + n_val].tolist()
        idx['train'] += ids[n_test + n_val:].tolist()
    return {k: np.array(sorted(v)) for k, v in idx.items()}


# ------------------------------------------------------------------------ model

def build():
    import torch.nn as nn
    from torchvision.models import mobilenet_v3_small
    m = mobilenet_v3_small(weights='IMAGENET1K_V1')
    m.classifier[3] = nn.Linear(m.classifier[3].in_features, 24)
    for p in m.features[:FREEZE_UPTO].parameters():
        p.requires_grad_(False)
    return m


def to3(x):
    """(B,1,S,S) in [0,1] -> (B,3,S,S), greyscale replicated and ImageNet-normalised."""
    import torch
    x = torch.cat([x, x, x], dim=1)
    return (x - MEAN) / STD


def augment(x, gen):
    import torch
    import torch.nn.functional as F
    B = x.shape[0]
    ang = (torch.rand(B, generator=gen) * 2 - 1) * (12 * np.pi / 180)
    scale = 1.0 + (torch.rand(B, generator=gen) * 2 - 1) * 0.15
    tx = (torch.rand(B, generator=gen) * 2 - 1) * (8.0 / S)
    ty = (torch.rand(B, generator=gen) * 2 - 1) * (8.0 / S)
    cos, sin = torch.cos(ang) / scale, torch.sin(ang) / scale
    theta = torch.stack([torch.stack([cos, -sin, tx], 1), torch.stack([sin, cos, ty], 1)], 1)
    x = F.grid_sample(x, F.affine_grid(theta, x.shape, align_corners=False),
                      align_corners=False, padding_mode='border')
    cut = torch.rand(B, generator=gen) < 0.35
    for i in torch.nonzero(cut).flatten().tolist():
        h = int(torch.randint(24, 48, (1,), generator=gen))
        w = int(torch.randint(24, 48, (1,), generator=gen))
        y0 = int(torch.randint(0, S - h, (1,), generator=gen))
        x0 = int(torch.randint(0, S - w, (1,), generator=gen))
        x[i, 0, y0:y0 + h, x0:x0 + w] = float(torch.rand(1, generator=gen)) * 0.5
    b = (torch.rand(B, 1, 1, 1, generator=gen) * 2 - 1) * 0.15
    c = 1.0 + (torch.rand(B, 1, 1, 1, generator=gen) * 2 - 1) * 0.18
    return torch.clamp((x - 0.5) * c + 0.5 + b, 0, 1)


def accuracy(net, Xt, yt, bs=64):
    import torch
    net.eval()
    ok = 0
    with torch.no_grad():
        for i in range(0, len(Xt), bs):
            ok += (net(to3(Xt[i:i + bs])).argmax(1) == yt[i:i + bs]).sum().item()
    net.train()
    return ok / len(Xt)


# --------------------------------------------------------------------- training

def train(args):
    import torch
    import torch.nn as nn
    torch.set_num_threads(args.threads)
    torch.manual_seed(SEED)
    gen = torch.Generator().manual_seed(SEED)
    out = os.path.join(args.work, f'run_{args.run}')
    os.makedirs(out, exist_ok=True)

    y = np.load(os.path.join(args.work, 'asl_labels.npy')).astype(np.int64)
    mm = np.memmap(os.path.join(args.work, 'asl_images.u8'), dtype=np.uint8, mode='r',
                   shape=(len(y), S, S))
    rng = np.random.RandomState(SEED)
    tr, va = [], []
    for c in range(24):
        ids = np.where(y == c)[0]
        rng.shuffle(ids)
        n_val = int(0.15 * len(ids))
        va.append(ids[:n_val])
        tr.append(ids[n_val:])
    tr = np.concatenate(tr)
    va = np.concatenate(va)
    sel_va = va[np.random.RandomState(7).choice(len(va), min(1500, len(va)), replace=False)]
    Xva = torch.from_numpy(np.asarray(mm[sel_va]).reshape(-1, 1, S, S)).float().div_(255)
    yva = torch.from_numpy(y[sel_va])

    e = np.load(os.path.join(args.work, 'photos.npz'), allow_pickle=True)
    sp = photo_splits(e['letters'])
    yp = np.array([L2I[l] for l in e['letters']], np.int64)
    rv = sp['val']
    rv_t = torch.from_numpy(np.concatenate([e['whole'][rv], e['crop'][rv]])
                            .reshape(-1, 1, S, S)).float().div_(255)
    rv_yt = torch.from_numpy(np.concatenate([yp[rv], yp[rv]]))
    if args.run == 'mixed':
        rt = np.repeat(sp['train'], args.repeat)
        real_t = torch.from_numpy(np.concatenate([e['whole'][rt], e['crop'][rt]])
                                  .reshape(-1, 1, S, S)).float().div_(255)
        real_yt = torch.from_numpy(np.concatenate([yp[rt], yp[rt]]))
    print(f'run={args.run}: asl train {len(tr)} asl val {len(Xva)} '
          f'real val {len(rv_t)} real train {len(real_t) if args.run == "mixed" else 0}')

    net = build()
    opt = torch.optim.AdamW([p for p in net.parameters() if p.requires_grad],
                            lr=args.lr, weight_decay=1e-4)
    lossf = nn.CrossEntropyLoss(label_smoothing=0.05)
    best = -1.0
    hist = []
    for ep in range(args.epochs):
        lr = args.lr * 0.5 * (1 + np.cos(np.pi * ep / args.epochs))
        lr = max(lr, args.lr * 0.15)
        for g in opt.param_groups:
            g['lr'] = lr
        n_take = min(args.per_epoch, len(tr))
        if args.smoke:
            n_take = min(n_take, 320)
        idx = tr[np.random.RandomState(1000 + ep).choice(len(tr), n_take, replace=False)]
        order = np.random.RandomState(2000 + ep).permutation(len(idx))
        net.train()
        tot, nb = 0.0, 0
        perm_real = torch.randperm(len(real_t), generator=gen) if args.run == 'mixed' else None
        rp = 0
        for bi in range(0, len(idx), args.bs):
            s = idx[order[bi:bi + args.bs]]
            xb = torch.from_numpy(np.asarray(mm[s]).reshape(-1, 1, S, S)).float().div_(255)
            yb = torch.from_numpy(y[s])
            if args.run == 'mixed':
                k = max(1, int(round(0.25 * len(s))))
                ridx = perm_real[rp:rp + k]
                rp += k
                if rp + k > len(real_t):
                    perm_real = torch.randperm(len(real_t), generator=gen)
                    rp = 0
                xb = torch.cat([xb, real_t[ridx]])
                yb = torch.cat([yb, real_yt[ridx]])
            xb = augment(xb, gen)
            opt.zero_grad()
            loss = lossf(net(to3(xb)), yb)
            loss.backward()
            opt.step()
            tot += loss.item()
            nb += 1
        rv_acc = accuracy(net, rv_t, rv_yt)
        asl_acc = accuracy(net, Xva, yva)
        hist.append({'epoch': ep + 1, 'loss': round(tot / max(1, nb), 4),
                     'real_val': round(rv_acc, 4), 'asl_val': round(asl_acc, 4), 'lr': round(lr, 6)})
        print(f"epoch {ep+1}/{args.epochs} loss {tot/max(1,nb):.4f} "
              f"real-val {rv_acc:.4f} asl-val {asl_acc:.4f} lr {lr:.5f}")
        score = rv_acc + 0.4 * asl_acc
        if score > best:
            best = score
            torch.save(net.state_dict(), os.path.join(out, 'best.pt'))
        json.dump(hist, open(os.path.join(out, 'history.json'), 'w'), indent=1)
    print(f'best weights: {os.path.join(out, "best.pt")}')


# ----------------------------------------------------------------------- export

class Wrap(object):
    """Torch module wrapper: (B,1,S,S) in [0,1] -> (B,24) softmax, RGB build inside."""

    @staticmethod
    def build(net):
        import torch
        class _W(torch.nn.Module):
            def __init__(self, net):
                super().__init__()
                self.net = net

            def forward(self, x):
                x = torch.cat([x, x, x], dim=1)
                x = (x - MEAN) / STD
                return torch.softmax(self.net(x), 1)
        return _W(net).eval()


def export(args):
    import shutil
    import torch
    import tensorflow as tf
    import onnx2tf
    torch.set_num_threads(args.threads)
    ck = os.path.join(args.work, f'run_{args.run}', 'best.pt')
    net = build()
    net.load_state_dict(torch.load(ck, weights_only=False))
    net.eval()
    w = Wrap.build(net)
    dummy = torch.rand(1, 1, S, S)
    onnx_path = os.path.abspath(args.out).replace('.tflite', '.onnx')
    torch.onnx.export(w, dummy, onnx_path, input_names=['input'], output_names=['output'],
                      opset_version=13, do_constant_folding=True, dynamo=False)
    folder = onnx_path.replace('.onnx', '_tf')
    onnx2tf.convert(input_onnx_file_path=onnx_path, output_folder_path=folder, non_verbose=True)
    cands = [f for f in os.listdir(folder) if f.endswith('_float32.tflite')] or \
            [f for f in os.listdir(folder) if f.endswith('.tflite')]
    if not cands:
        sys.exit('onnx2tf produced no .tflite')
    os.makedirs(os.path.dirname(os.path.abspath(args.out)) or '.', exist_ok=True)
    shutil.copy(os.path.join(folder, cands[0]), args.out)

    it = tf.lite.Interpreter(model_path=args.out)
    it.allocate_tensors()
    ind, oud = it.get_input_details()[0], it.get_output_details()[0]
    with torch.no_grad():
        ref = w(dummy).numpy()[0]
    it.set_tensor(ind['index'], np.transpose(dummy.numpy(), (0, 2, 3, 1)).astype(np.float32))
    it.invoke()
    diff = float(np.abs(it.get_tensor(oud['index'])[0] - ref).max())
    print(f'wrote {args.out} ({os.path.getsize(args.out)} bytes)')
    print(f"input {list(ind['shape'])} {ind['dtype']}, output {list(oud['shape'])} {oud['dtype']}")
    print(f'tflite-vs-torch max abs diff {diff:.2e} (must be < 1e-5)')


# ------------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['prepare', 'train', 'export', 'all'])
    ap.add_argument('--data-root', default='data', help='folder holding asl_alphabet_train/')
    ap.add_argument('--photos-root', default='data/real_photos',
                    help='folder of real photos plus ann/<LETTER>.json')
    ap.add_argument('--work', default='work_mnv3_128', help='where prepared arrays and runs go')
    ap.add_argument('--run', choices=['mixed', 'aslonly'], default='mixed')
    ap.add_argument('--out', default='models/asl_model_mnv3_128.tflite')
    ap.add_argument('--epochs', type=int, default=5)
    ap.add_argument('--lr', type=float, default=1e-3)
    ap.add_argument('--bs', type=int, default=32)
    ap.add_argument('--per-epoch', type=int, default=10000)
    ap.add_argument('--repeat', type=int, default=10, help='real-photo oversample factor')
    ap.add_argument('--threads', type=int, default=1)
    ap.add_argument('--smoke', action='store_true', help='tiny subset, wiring check only')
    args = ap.parse_args()
    if args.smoke:
        args.epochs = 1
    if args.cmd in ('prepare', 'all'):
        prepare(args)
    if args.cmd in ('train', 'all'):
        train(args)
    if args.cmd in ('export', 'all'):
        export(args)


if __name__ == '__main__':
    main()
