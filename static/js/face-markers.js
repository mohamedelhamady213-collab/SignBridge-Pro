/**
 * SignBridge Pro — non-manual markers (facial expression layer).
 *
 * In sign language the face carries grammar: raised brows turn a statement
 * into a question, a head shake or lowered brows negate it, a strong jaw and
 * brow movement add emphasis. This module reads those coarse markers from
 * MediaPipe's Face Landmarker (blendshapes + head pose), entirely in the
 * browser, and exposes a small, stable marker with hysteresis.
 *
 * It is deliberately honest: coarse markers only, not full grammar, and not
 * trained on Arabic sign language signers.
 */
(function () {
    const SB = window.SB = window.SB || {};

    const VISION_VERSION = '0.10.14';
    const VISION_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}`;
    const MODEL_URL = '/static/vendor/mediapipe/face_landmarker.task';

    const TICK_MS = 70;          // ~14 samples a second
    const ENTER_FRAMES = 5;      // ~350ms of a stable condition to fire
    const EXIT_FRAMES = 3;       // and this many clear frames to drop it

    const state = {
        running: false,
        faceVisible: false,
        marker: 'none',           // question | negation | emphasis | neutral | none
        reason: '',               // which cues fired, in English keys
        scores: {},               // last blendshape scores we used
        pose: { yaw: 0, pitch: 0, roll: 0 },
        since: 0
    };

    let landmarker = null;
    let videoEl = null;
    let timer = null;
    let loadPromise = null;
    let listeners = [];
    const counters = { question: 0, negation: 0, emphasis: 0, clear: 0 };
    const yawHistory = [];

    const isAr = () => (document.documentElement.getAttribute('lang') || 'en').toLowerCase().indexOf('ar') === 0;
    const say = (en, ar) => (isAr() ? ar : en);

    function score(categories, name) {
        const found = categories.find(c => c.categoryName === name);
        return found ? found.score : 0;
    }

    async function load() {
        if (loadPromise) return loadPromise;
        loadPromise = (async () => {
            const vision = await import(`${VISION_BASE}/vision_bundle.mjs`);
            const fileset = await vision.FilesetResolver.forVisionTasks(`${VISION_BASE}/wasm`);
            return vision.FaceLandmarker.createFromOptions(fileset, {
                baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
                runningMode: 'VIDEO',
                numFaces: 1,
                outputFaceBlendshapes: true,
                outputFacialTransformationMatrixes: true
            });
        })();
        return loadPromise;
    }

    function poseFromMatrix(data) {
        if (!data || data.length < 16) return { yaw: 0, pitch: 0, roll: 0 };
        // column-major 4x4: element (row, col) = data[col * 4 + row]
        const r00 = data[0], r10 = data[4], r20 = data[8];
        const r21 = data[6], r22 = data[10];
        const pitch = Math.atan2(-r21, r22);
        const yaw = Math.atan2(r20, Math.sqrt(r00 * r00 + r10 * r10));
        const roll = Math.atan2(r10, r00);
        return { yaw, pitch, roll };
    }

    function headShake() {
        // Two direction changes of meaningful size inside the recent window.
        if (yawHistory.length < 6) return false;
        let changes = 0;
        let dir = 0;
        for (let i = 1; i < yawHistory.length; i++) {
            const delta = yawHistory[i] - yawHistory[i - 1];
            if (Math.abs(delta) < 0.012) continue;
            const d = delta > 0 ? 1 : -1;
            if (dir !== 0 && d !== dir) changes++;
            dir = d;
        }
        const span = Math.max(...yawHistory) - Math.min(...yawHistory);
        return changes >= 2 && span > 0.05;
    }

    function evaluate(blendshapes, pose) {
        const s = {
            browInnerUp: score(blendshapes, 'browInnerUp'),
            browDown: Math.max(score(blendshapes, 'browDownLeft'), score(blendshapes, 'browDownRight')),
            jawOpen: score(blendshapes, 'jawOpen'),
            smile: (score(blendshapes, 'mouthSmileLeft') + score(blendshapes, 'mouthSmileRight')) / 2
        };
        state.scores = s;
        state.pose = pose;

        yawHistory.push(pose.yaw);
        if (yawHistory.length > 12) yawHistory.shift();

        const question = s.browInnerUp > 0.32 && s.browDown < 0.28 && s.jawOpen < 0.35;
        const negation = headShake() || (s.browDown > 0.42 && s.smile < 0.25);
        const emphasis = (s.jawOpen > 0.40 && (s.browInnerUp > 0.22 || s.browDown > 0.28)) || (s.smile > 0.5 && s.browInnerUp > 0.3);

        // Priority: negation is the strongest claim, then a strong jaw/brow
        // emphasis, then raised brows on a closed mouth as a question.
        if (negation) return { marker: 'negation', cues: ['headShake', 'browDown'].filter(c => (c === 'headShake' ? headShake() : s.browDown > 0.42)) };
        if (emphasis) return { marker: 'emphasis', cues: s.jawOpen > 0.40 ? ['jawOpen'] : ['mouthSmile'] };
        if (question) return { marker: 'question', cues: ['browInnerUp'] };
        return { marker: 'neutral', cues: [] };
    }

    function applyHysteresis(candidate) {
        const current = state.marker;
        if (candidate.marker === current) {
            counters[candidate.marker] = 0;
            counters.clear = 0;
            state.reason = candidate.cues.join(',');
            return false;
        }
        if (candidate.marker !== 'neutral' || current !== 'none') {
            counters[candidate.marker] = (counters[candidate.marker] || 0) + 1;
        }
        // Leaving a real marker needs a few clear frames, entering needs more.
        const needed = current === 'neutral' || current === 'none' ? ENTER_FRAMES : ENTER_FRAMES;
        const clearing = candidate.marker === 'neutral' && current !== 'neutral';
        if (clearing) {
            counters.clear += 1;
            if (counters.clear < EXIT_FRAMES) return false;
        }
        if (!clearing && counters[candidate.marker] < needed) return false;

        Object.keys(counters).forEach(k => { counters[k] = 0; });
        state.marker = candidate.marker;
        state.reason = candidate.cues.join(',');
        state.since = Date.now();
        return true;
    }

    function emit() {
        listeners.forEach(fn => { try { fn(publicState()); } catch (e) { /* ignore */ } });
    }

    function publicState() {
        return {
            running: state.running,
            faceVisible: state.faceVisible,
            marker: state.marker,
            reason: state.reason,
            scores: state.scores,
            pose: state.pose
        };
    }

    function faceLost() {
        if (state.faceVisible) {
            state.faceVisible = false;
            state.marker = 'none';
            state.reason = 'no-face';
            Object.keys(counters).forEach(k => { counters[k] = 0; });
            yawHistory.length = 0;
            emit();
        }
    }

    function tick() {
        if (!state.running || !landmarker || !videoEl || videoEl.readyState < 2) return;
        let result = null;
        try {
            result = landmarker.detectForVideo(videoEl, performance.now());
        } catch (e) {
            return;
        }
        const shapes = result && result.faceBlendshapes && result.faceBlendshapes[0];
        if (!shapes || !shapes.categories || !shapes.categories.length) { faceLost(); return; }

        const pose = poseFromMatrix(result.facialTransformationMatrixes && result.facialTransformationMatrixes[0]
            ? result.facialTransformationMatrixes[0].data : null);

        state.faceVisible = true;
        const candidate = evaluate(shapes.categories, pose);
        const changed = applyHysteresis(candidate);
        if (changed || state.marker === 'neutral') emit();
    }

    function loop() {
        if (!state.running) return;
        tick();
        timer = setTimeout(loop, TICK_MS);
    }

    const api = {
        get state() { return publicState(); },
        /**
         * Test/demo hook: push a synthetic frame through the same marker logic
         * as a real one. Used by the verification script and by the demo pages;
         * it never touches the camera or the network.
         */
        simulateFrame(blendshapes, pose) {
            if (!blendshapes) { faceLost(); return publicState(); }
            const cats = Object.keys(blendshapes || {}).map(k => ({ categoryName: k, score: blendshapes[k] }));
            state.faceVisible = true;
            state.running = true;
            const candidate = evaluate(cats, pose || { yaw: 0, pitch: 0, roll: 0 });
            const changed = applyHysteresis(candidate);
            if (changed) emit();
            return publicState();
        },
        onChange(fn) { listeners.push(fn); return () => { listeners = listeners.filter(f => f !== fn); }; },
        async start(video) {
            if (state.running) return;
            videoEl = video;
            try {
                landmarker = await load();
            } catch (e) {
                state.reason = 'model-failed';
                state.marker = 'none';
                emit();
                return;
            }
            state.running = true;
            state.marker = 'neutral';
            state.reason = '';
            loop();
        },
        stop() {
            state.running = false;
            clearTimeout(timer);
            state.faceVisible = false;
            state.marker = 'none';
            state.reason = '';
            yawHistory.length = 0;
            Object.keys(counters).forEach(k => { counters[k] = 0; });
            emit();
        }
    };

    SB.faceMarkers = api;
})();
