/**
 * SignBridge Pro — one MediaPipe runtime for the whole page.
 *
 * MediaPipe ships two worlds: the legacy "solutions" (@mediapipe/hands) and
 * the newer Tasks API (@mediapipe/tasks-vision). Each brings its own
 * Emscripten wasm build, and both expect to own the global `Module`. Put them
 * on one page and the second runtime to boot aborts with
 * "RuntimeError: Aborted(Module.arguments has been replaced with plain
 * arguments_)" — hand tracking died silently and never came back.
 *
 * So the page loads exactly one runtime: tasks-vision, vendored under
 * /static/vendor/mediapipe/tasks-vision (bundle + wasm, no CDN). The hand
 * landmarker (translator.js) and the face landmarker (face-markers.js) both
 * ask this module for it, and the import + fileset are created once.
 */
(function () {
    const SB = window.SB = window.SB || {};

    const VERSION = '0.10.14';
    const BASE = '/static/vendor/mediapipe/tasks-vision';
    let pending = null;

    SB.vision = {
        version: VERSION,
        base: BASE,
        /** Resolves to { vision, fileset } — one wasm fileset for every task. */
        load() {
            if (!pending) {
                pending = (async () => {
                    const vision = await import(`${BASE}/vision_bundle.mjs`);
                    const fileset = await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
                    return { vision, fileset };
                })().catch((err) => {
                    pending = null;   // a failed load may be retried
                    throw err;
                });
            }
            return pending;
        }
    };
})();
