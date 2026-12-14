# SignBridge Pro — Premium Frontend Transformation Notes

This build is the **Premium Edition** of SignBridge Pro: the original single-page app was transformed
into a 19-page SaaS-style platform while **fully preserving the original AI model, backend API contracts
and the camera prediction pipeline**.

## What changed

- **Design system**: `static/css/design-system.css` (tokens: #0B1020 / #111827 / #172033 surfaces,
  #3B82F6 / #06B6D4 / #8B5CF6 accents) + `static/css/app.css` (shell, pages, responsive, accessibility modes).
- **Pages (19)**: `/` landing, `/login`, `/register`, `/forgot-password`, `/dashboard`, `/translator`,
  `/text-to-sign`, `/history`, `/learning`, `/alphabet`, `/phrases`, `/favorites`, `/profile`,
  `/notifications`, `/settings`, `/help`, `/about`, `/accessibility`, `/onboarding`.
- **JS modules**: `icons.js`, `data.js`, `store.js`, `ui.js`, `app.js`, `translator.js`, `text-to-sign.js`,
  `history.js`, `learning.js`, `dashboard.js`, `auth.js`, `pages.js`.
- **ASL image library**: `static/assets/signs/asl/asl_A.png … asl_Z.png` — 26 verified authentic
  handshape tiles extracted from a professionally illustrated reference chart (credited: Anysign, via
  image search; educational use). J and Z include movement step sequences and SVG motion paths.
- **Background video**: `static/assets/video/background.mp4` (the uploaded video re-encoded to 1.2 MB,
  muted, loopable) — full-screen, fixed, adjustable opacity/blur, disabled by reduced-motion.

## Backend changes (disclosed in full)

1. `app.py`: 18 new page routes (`render_template` only) — **no AI logic touched**.
2. `app.py` `load_model()`: the shipped TensorFlow SavedModel directory was added to the loader with a
   `tf.saved_model.load` fallback + minimal `.predict()` shim (the original loader only looked for
   `.keras/.h5` files and could never load this format on Keras 3). Prediction math unchanged.
3. `requirements.txt`: repaired malformed lines (stray backslash, typo `treamlit`, duplicated headers)
   that broke `pip install -r requirements.txt`. Pinned versions unchanged.

## IMPORTANT — model weights missing from the uploaded archive

`models/asl_model_saved/variables/variables.data-00000-of-00001` (the trained weight shard) was **not
included in the uploaded zip**. The graph and metadata are present, but TensorFlow cannot restore
variables without it, so the app starts in the original *mock/demo* prediction mode. The interface
labels this state honestly (sidebar pill, dashboard, toasts).

**To restore real predictions**: copy the weight file from the original training machine into
`models/asl_model_saved/variables/` and restart Flask. No other change is needed (verified against
both TF 2.15-style and TF 2.16+/Keras 3 loading).

## Local data (honest labeling)

Accounts, history, favorites, progress, settings and notifications are **browser-local**
(localStorage, `signbridge.pro.*` keys) because the backend has no account/storage/email services.
History supports JSON/CSV export; the profile page can erase all local data.
