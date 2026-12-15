/**
 * SignBridge Pro — Live Translator
 *
 * This module is a faithful port of the original SignBridge Pro ML pipeline
 * (static/main.js). The prediction workflow is preserved EXACTLY:
 *   camera → MediaPipe HandLandmarker (tasks-vision) → hand-bbox crop
 *   (128×128 grayscale JPEG)
 *   → 5-frame buffer → POST /api/batch_predict  → stability×3 + threshold
 *   + cooldown → translation. The local heuristic fallback (letters &
 *   sentences modes) is also preserved for when the backend model is offline.
 *
 * Enhancements are display/UX only: stop-camera, settings persistence,
 * history saving, status indicators.
 */
document.addEventListener('DOMContentLoaded', function () {
    const SB = window.SB, Store = window.SBStore, Data = window.SBData;

    /* ===== DOM ELEMENTS (IDs preserved from the original app) ===== */
    const els = {
        video: document.getElementById('inputVideo'),
        cameraWrapper: document.getElementById('cameraWrapper'),
        canvas: document.getElementById('outputCanvas'),
        startBtn: document.getElementById('startBtn'),
        stopBtn: document.getElementById('stopBtn'),
        loadingOverlay: document.getElementById('loadingOverlay'),
        progressFill: document.getElementById('progressFill'),
        loadingText: document.getElementById('loadingText'),
        startOverlay: document.getElementById('startOverlay'),
        cameraFailure: document.getElementById('cameraFailure'),
        retryCameraBtn: document.getElementById('retryCameraBtn'),
        currentPrediction: document.getElementById('currentPrediction'),
        badgeConfidence: document.getElementById('badgeConfidence'),
        confidenceFill: document.getElementById('confidenceFill'),
        confidenceText: document.getElementById('confidenceText'),
        topPredictions: document.getElementById('topPredictions'),
        translationOutput: document.getElementById('translationOutput'),
        detectionValue: document.getElementById('detectionValue'),
        sentencesGrid: document.getElementById('sentencesGrid'),
        textInput: document.getElementById('textInput'),
        convertBtn: document.getElementById('convertBtn'),
        speakTextBtn: document.getElementById('speakTextBtn'),
        signDisplay: document.getElementById('signDisplay'),
        settingsModal: document.getElementById('settingsModal'),
        thresholdRange: document.getElementById('thresholdRange'),
        thresholdValue: document.getElementById('thresholdValue'),
        cooldownRange: document.getElementById('cooldownRange'),
        cooldownValue: document.getElementById('cooldownValue'),
        skeletonToggle: document.getElementById('skeletonToggle'),
        autoSpeakToggle: document.getElementById('autoSpeakToggle'),
        modeLetters: document.getElementById('modeLetters'),
        modeSentences: document.getElementById('modeSentences'),
        modeIndicator: document.getElementById('modeIndicator'),
        sentencesSection: document.getElementById('sentencesSection'),
        pipelineBadge: document.getElementById('pipelineBadge'),
        fpsIndicator: document.getElementById('fpsIndicator'),
        saveBtn: document.getElementById('saveBtn'),
        resetSettings: document.getElementById('resetSettings'),
        recogSwitch: document.getElementById('recogSwitch'),
        recogNote: document.getElementById('recogNote'),
        recogStatus: document.getElementById('recogStatus'),
        detectLabel: document.getElementById('detectLabel'),
        translationTitle: document.getElementById('translationTitle'),
        cameraError: document.getElementById('cameraError'),
        faceChip: document.getElementById('faceChip'),
        faceChipLabel: document.getElementById('faceChipLabel'),
        faceChipReason: document.getElementById('faceChipReason'),
        faceApplied: document.getElementById('faceApplied')
    };

    if (!els.video || !els.canvas) {
        console.error('Critical translator elements missing!');
        SB.toast('Application error: critical elements missing', 'error');
        return;
    }

    /* ===== APPLICATION STATE (original shape, unchanged) ===== */
    const state = {
        isRunning: false,
        stream: null,
        hands: null,
        currentMode: 'letters',
        currentWord: '',
        detectedLetters: [],
        lastLetter: '',
        lastDetectionTime: 0,
        stableCount: 0,
        confidenceThreshold: 0.7,
        showSkeleton: true,
        autoSpeak: true,   // on unless the user turns it off
        letterCooldown: 1500,
        isSpeaking: false,
        lastDetectedSentence: '',
        sentenceCooldown: 3000,
        // ML Backend state (original)
        mlBackend: true,
        apiUrl: window.location.origin,
        modelLoaded: false,
        frameBuffer: [],
        bufferSize: 5,
        isProcessing: false,
        frameCount: 0,
        // Recognition language: 'en' (ASL letters) or 'ar'.
        // The Arabic model is being added by the model task; until the server
        // reports it, Arabic is offered but clearly marked unavailable.
        recogLang: 'en',
        arabicAvailable: null,
        // 'letters' (model output) or 'phrase' (gesture card) — never mixed
        outputKind: 'letters',
        looping: false,
        camAspect: null,   // width / height of the stream that is running
        backendConfirmed: false,   // a batch prediction has come back this session
        retryMode: 'camera',   // 'camera' | 'hands' — what the retry button restarts
        face: { running: false, faceVisible: false, marker: 'none', reason: '' }
    };

    /* Restore persisted settings (same knobs, now saved across visits) */
    const savedSettings = Store.get('settings');
    state.confidenceThreshold = savedSettings.confidenceThreshold;
    state.letterCooldown = savedSettings.letterCooldown;
    state.showSkeleton = savedSettings.showSkeleton;
    /* Speech is on unless the user turned it off. Older builds saved
       autoSpeak:false as the default, so the app stayed silent even though the
       page promises speech; autoSpeakUserSet records a real choice, and only
       that overrides the default. */
    state.autoSpeak = savedSettings.autoSpeakUserSet === true
        ? savedSettings.autoSpeak !== false
        : true;

    const RECOG_KEY = 'signbridge.pro.recogLang';
    try {
        const savedRecog = localStorage.getItem(RECOG_KEY);
        if (savedRecog === 'ar' || savedRecog === 'en') state.recogLang = savedRecog;
    } catch (e) { /* private mode */ }

    /* ===== INIT SEQUENCE ===== */
    function init() {
        // Loading overlay (short, honest — mirrors original behavior)
        els.loadingOverlay.classList.remove('hidden');
        els.loadingText.textContent = 'Connecting to ML backend…';
        let progress = 0;
        const loadInterval = setInterval(() => {
            progress += Math.random() * 18;
            if (progress >= 100) {
                progress = 100;
                clearInterval(loadInterval);
                setTimeout(() => els.loadingOverlay.classList.add('hidden'), 350);
            }
            if (els.progressFill) els.progressFill.style.width = progress + '%';
        }, 150);

        setupSentences();
        setupEventListeners();
        bindFaceMarkers();
        bindRecogSwitch();
        applyRecogLang();
        initSpeech();
        checkBackendStatus();
        applySettingsToControls();

        SB.toast('Live Translator ready — start your camera to begin', 'success');
    }

    function applySettingsToControls() {
        if (els.thresholdRange) {
            els.thresholdRange.value = state.confidenceThreshold;
            els.thresholdValue.textContent = Math.round(state.confidenceThreshold * 100) + '%';
        }
        if (els.cooldownRange) {
            els.cooldownRange.value = state.letterCooldown;
            els.cooldownValue.textContent = state.letterCooldown + 'ms';
        }
        if (els.skeletonToggle) {
            els.skeletonToggle.classList.toggle('active', state.showSkeleton);
            els.skeletonToggle.setAttribute('aria-checked', state.showSkeleton);
        }
        if (els.autoSpeakToggle) {
            els.autoSpeakToggle.classList.toggle('active', state.autoSpeak);
            els.autoSpeakToggle.setAttribute('aria-checked', state.autoSpeak);
        }
    }

    /* ===== SPEECH (Web Speech API) ===== */
    function initSpeech() {
        if (!('speechSynthesis' in window)) {
            console.warn('Speech synthesis not supported');
            return;
        }
        window.SB.getVoices();
        if (window.speechSynthesis.onvoiceschanged !== undefined) {
            window.speechSynthesis.onvoiceschanged = () => window.SB.getVoices();
        }
    }

    function speechLang() {
        return state.recogLang === 'ar' ? 'ar-EG' : 'en-US';
    }

    function markSpeaking(on) {
        if (!els.speakBtn) return;
        els.speakBtn.classList.toggle('speaking', !!on);
        els.speakBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        els.speakBtn.setAttribute('aria-label', on ? 'Stop speaking' : 'Speak translation');
        els.speakBtn.setAttribute('title', on ? 'Stop speaking' : 'Speak translation');
    }

    function textSpeechLang(text) {
        /* Phrases are English, Arabic letters are Arabic: the voice follows
           the text, not the recognition switch. */
        return /[\u0600-\u06FF]/.test(text || '') ? 'ar-EG' : 'en-US';
    }

    function speakText(text) {
        if (!text) return;
        state.isSpeaking = true;
        markSpeaking(true);
        SB.speak(text, {
            rate: Store.get('settings').speechRate,
            lang: textSpeechLang(text),
            onend: () => { state.isSpeaking = false; markSpeaking(false); }
        });
    }

    function stopSpeaking() {
        SB.stopSpeaking();
        state.isSpeaking = false;
        markSpeaking(false);
    }

    function toggleSpeak() {
        if (state.isSpeaking) { stopSpeaking(); return; }
        if (!state.currentWord.trim()) { SB.toast('Nothing to speak yet', 'warning'); return; }
        speakText(state.currentWord);
    }

    /* ===== BACKEND STATUS ===== */
    async function checkBackendStatus(attempt = 1) {
        try {
            const response = await fetch(`${state.apiUrl}/api/status`);
            const data = await response.json();
            state.modelLoaded = data.model_loaded;
            state.arabicAvailable = readArabicAvailability(data);
            applyRecogLang();
            if (data.model_loaded) {
                SB.toast('🤖 ML model loaded — real-time predictions active.', 'success');
                console.log('✅ ML Backend connected - Model loaded');
            } else {
                SB.toast('⚠️ Model weights not found — running in demo mode (mock predictions).', 'warning', 5000);
                console.log('⚠️ ML Backend connected - Model not loaded');
            }
        } catch (error) {
            console.warn('Backend not available:', error);
            if (state.backendConfirmed) {
                /* A real prediction already came back on this page, so the
                   model is up. The status probe is the thing that is wrong;
                   ask again later instead of downgrading the pipeline. */
                setTimeout(() => checkBackendStatus(1), 8000);
                return;
            }
            /* A free Render instance can take ~50s to wake. Four tries was
               about twelve seconds, which is exactly when the page gave up and
               dropped to the local heuristics before the first prediction. */
            if (attempt < 12) {
                if (els.loadingText) els.loadingText.textContent = 'Waking the server… this can take up to a minute.';
                setTimeout(() => checkBackendStatus(attempt + 1), 4000);
                return;
            }
            state.mlBackend = false;
            state.modelLoaded = false;
            SB.toast('⚠️ Backend not available — using local heuristic detection.', 'warning', 5000);
        }
    }

    /* ===== HAND TRACKING (MediaPipe Tasks Vision) =====
       One MediaPipe runtime per page: static/js/vision.js loads tasks-vision
       once, and both the hand landmarker here and the face landmarker in
       face-markers.js use it. The legacy @mediapipe/hands solution that used
       to live here brought a second Emscripten runtime, and the two collided:
       hands aborted with "Module.arguments has been replaced with plain
       arguments_" and never recovered. Same version as the face layer. */
    const HAND_MODEL_URL = '/static/vendor/mediapipe/hand_landmarker.task';
    const TRACKING_WATCHDOG_MS = 8000;

    let handLandmarker = null;
    let handsLoading = false;
    let lastVideoTime = -1;
    let lastDetectAt = 0;
    let trackingFrames = 0;
    /* Detection is synchronous and heavy. Twelve frames a second is plenty for
       a held letter and leaves the page responsive; every animation frame at
       640x480 pegs the main thread and starves the UI on a phone. */
    const DETECT_INTERVAL_MS = 80;
    let trackingWatchdog = null;

    function setBadge(text) {
        if (els.pipelineBadge) els.pipelineBadge.textContent = text;
    }

    /* The one retry button restarts the camera or hand tracking, depending on
       what failed. Its label has to say which, or it tells the user the camera
       stopped when the camera is still running. */
    function setRetryLabel(mode) {
        if (!els.retryCameraBtn) return;
        els.retryCameraBtn.textContent = mode === 'hands'
            ? say('Restart hand tracking', 'إعادة تشغيل تتبع اليد')
            : say('Try the camera again', 'جرّب الكاميرا تاني');
    }

    function createHandLandmarker(vision, fileset, delegate) {
        return vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: delegate },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5
        });
    }

    /* Hand tracking loads on its own clock; the camera never waits for it. */
    async function ensureHands() {
        if (handLandmarker) { startProcessLoop(); return; }
        if (handsLoading) return;
        handsLoading = true;
        setBadge(say('loading hand tracking…', 'جارٍ تحميل تتبع اليد…'));
        try {
            if (!window.SB || !SB.vision) throw new Error('vision runtime missing');
            const loaded = await SB.vision.load();
            try {
                handLandmarker = await createHandLandmarker(loaded.vision, loaded.fileset, 'GPU');
            } catch (gpuErr) {
                console.warn('GPU delegate unavailable, falling back to CPU:', gpuErr);
                handLandmarker = await createHandLandmarker(loaded.vision, loaded.fileset, 'CPU');
            }
            state.hands = handLandmarker;
            handsLoading = false;
            state.retryMode = 'camera';
            setRetryLabel('camera');
            setBadge('ready');
            console.log('✅ MediaPipe HandLandmarker (tasks-vision) ready');
            startProcessLoop();
        } catch (err) {
            handsLoading = false;
            handTrackingFailed(err);
        }
    }

    /* Every hand-tracking failure ends here: an Arabic message with a retry,
       never a "ready" badge and 0% confidence that never changes again. */
    function handTrackingFailed(err) {
        console.error('Hand tracking failed:', err);
        stopTrackingWatchdog();
        state.looping = false;
        handLandmarker = null;
        state.hands = null;
        state.retryMode = 'hands';
        setRetryLabel('hands');
        state.frameBuffer = [];
        setBadge(say('hand tracking stopped', 'تتبع اليد متوقف'));
        if (els.detectionValue) els.detectionValue.textContent = '-';
        updateUI('-', 0, []);
        showCameraNotice(say(
            'Hand tracking stopped, so letters cannot be read right now. The camera is still on. Press the button below to restart hand tracking.',
            'تتبع اليد وقف، فالحروف مش هتتقرأ دلوقتي. الكاميرا لسه شغالة. اضغط الزرار اللي تحت لإعادة تشغيل تتبع اليد.'), 'error');
    }

    /* A runtime can die without throwing (a wasm abort inside a frame callback
       is easy to swallow). If no frame comes back in time, say so. */
    function startTrackingWatchdog() {
        stopTrackingWatchdog();
        trackingWatchdog = setTimeout(() => {
            if (state.isRunning && handLandmarker && trackingFrames === 0) {
                handTrackingFailed(new Error('no frame processed in ' + TRACKING_WATCHDOG_MS + 'ms'));
            }
        }, TRACKING_WATCHDOG_MS);
    }

    function stopTrackingWatchdog() {
        if (trackingWatchdog) { clearTimeout(trackingWatchdog); trackingWatchdog = null; }
    }

    /* ===== CAPTURE THE HAND FOR THE MODEL =====
       The English model takes a 128×128 greyscale tile of the hand, cropped the
       way its training data was: the landmark box grown by 18% of its longer
       side, centred, square, padded with black where that square runs off the
       video, then resized bilinearly to the input size. Sending the whole frame
       is what made every letter come back as H. */
    const CROP_GROW = 0.18;     // longer hand side + 18%
    const MODEL_INPUT = 128;    // side of the tile the English weights take

    function handCropBox(landmarks, vw, vh) {
        let minX = 1, minY = 1, maxX = 0, maxY = 0;
        for (const p of landmarks) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
        const x0 = minX * vw, y0 = minY * vh, x1 = maxX * vw, y1 = maxY * vh;
        const side = Math.max(Math.max(x1 - x0, y1 - y0) * (1 + CROP_GROW), 16);
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        return { sx: cx - side / 2, sy: cy - side / 2, side: side };
    }

    function captureFrame(landmarks) {
        const video = els.video;
        const vw = video.videoWidth, vh = video.videoHeight;
        if (!vw || !vh || !landmarks || !landmarks.length) return null;
        const box = handCropBox(landmarks, vw, vh);

        /* The square can hang off the edge of the video. Whatever is off-frame
           stays black, which is what the model saw in training. */
        const square = document.createElement('canvas');
        square.width = MODEL_INPUT;
        square.height = MODEL_INPUT;
        const sctx = square.getContext('2d');
        sctx.fillStyle = '#000';
        sctx.fillRect(0, 0, MODEL_INPUT, MODEL_INPUT);
        const ix0 = Math.max(box.sx, 0), iy0 = Math.max(box.sy, 0);
        const ix1 = Math.min(box.sx + box.side, vw), iy1 = Math.min(box.sy + box.side, vh);
        if (ix1 > ix0 && iy1 > iy0) {
            const scale = MODEL_INPUT / box.side;
            sctx.drawImage(video, ix0, iy0, ix1 - ix0, iy1 - iy0,
                (ix0 - box.sx) * scale, (iy0 - box.sy) * scale,
                (ix1 - ix0) * scale, (iy1 - iy0) * scale);
        }

        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = MODEL_INPUT;
        tempCanvas.height = MODEL_INPUT;
        const ctx = tempCanvas.getContext('2d');
        ctx.filter = 'grayscale(100%)';
        ctx.drawImage(square, 0, 0);
        return tempCanvas.toDataURL('image/jpeg', 0.92);
    }

    /* ===== SEND TO BACKEND (original API contract, unchanged) ===== */
    async function predictWithBackend(imageData) {
        try {
            const response = await fetch(`${state.apiUrl}/api/predict`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: imageData, language: state.recogLang })
            });
            return await response.json();
        } catch (error) {
            console.error('Backend prediction error:', error);
            return null;
        }
    }

    async function predictBatch(frames) {
        try {
            const response = await fetch(`${state.apiUrl}/api/batch_predict`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ images: frames, language: state.recogLang })
            });
            return await response.json();
        } catch (error) {
            console.error('Batch prediction error:', error);
            return null;
        }
    }

    /* ===== RESULTS HANDLER (original flow; display mirroring fixed) ===== */
    function onResults(result) {
        /* tasks-vision result: { landmarks: [[{x,y,z}, …]], worldLandmarks, … } */
        const landmarks = (result && result.landmarks && result.landmarks[0]) || null;
        const results = { multiHandLandmarks: landmarks ? [landmarks] : [] };
        const ctx = els.canvas.getContext('2d');
        if (els.video.videoWidth && els.canvas.width !== els.video.videoWidth) {
            els.canvas.width = els.video.videoWidth;
            els.canvas.height = els.video.videoHeight;
        }
        ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
        // Mirror the frame (selfie view) — landmarks are drawn inside the same
        // mirrored context so the skeleton aligns with the displayed video.
        ctx.save();
        ctx.translate(els.canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(els.video, 0, 0, els.canvas.width, els.canvas.height);

        state.frameCount++;
        if (state.frameCount % 15 === 0 && els.fpsIndicator) {
            els.fpsIndicator.textContent = `tracking ${state.currentMode}`;
        }

        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            const landmarks = results.multiHandLandmarks[0];
            state.missCount = 0;
            if (state.showSkeleton) drawSkeleton(ctx, landmarks);
            drawHandBox(ctx, landmarks);

            // ML Backend Prediction (original path)
            /* The model path stays the model path while a batch is in flight.
               `!state.isProcessing` used to be part of this condition, so every
               frame that landed mid-request fell into the heuristic branch
               below, printed "local heuristics" and overwrote the model's
               letter with a finger-shape guess. */
            if (state.currentMode === 'sentences') {
                /* Sentences mode reads whole gestures. The model branch below
                   used to run in both modes, so Phrases kept producing
                   letters. */
                if (els.pipelineBadge) els.pipelineBadge.textContent = 'gesture';
                handleSentenceDetection(detectSentence(landmarks));
            } else if (state.mlBackend && state.modelLoaded) {
                if (!state.isProcessing) {
                    const frame = captureFrame(landmarks);
                    if (frame) {
                        state.frameBuffer.push(frame);
                        if (els.pipelineBadge) els.pipelineBadge.textContent = 'buffering';
                        if (state.frameBuffer.length >= state.bufferSize) {
                            processFrameBuffer();
                        }
                    }
                }
            } else {
                // Fallback to local detection (original heuristics)
                if (els.pipelineBadge) els.pipelineBadge.textContent = 'local heuristics';
                if (state.currentMode === 'letters') {
                    const detection = detectLetter(landmarks);
                    handleDetection(detection);
                } else {
                    const sentenceDetection = detectSentence(landmarks);
                    handleSentenceDetection(sentenceDetection);
                }
            }
        } else {
            updateUI('-', 0, []);
            if (els.detectionValue) els.detectionValue.textContent = '-';
            if (els.pipelineBadge) els.pipelineBadge.textContent = 'no hand';
            /* One missed frame is not "no hand": a moving hand drops out of the
               tracker for a frame or two. Clearing on every miss meant the
               five-frame buffer almost never filled. */
            state.missCount = (state.missCount || 0) + 1;
            if (state.missCount >= 3) { state.frameBuffer = []; state.missCount = 0; }
        }
        ctx.restore();
    }

    async function processFrameBuffer() {
        state.isProcessing = true;
        if (els.pipelineBadge) els.pipelineBadge.textContent = 'predicting…';
        const result = await predictBatch([...state.frameBuffer]);
        state.frameBuffer = []; // Clear buffer (original behavior)

        if (result && result.success) {
            /* The model endpoint answered, so the backend is up whatever
               /api/status said while the free instance was still cold. Without
               this the page finished a real round trip and then quietly went
               back to the local finger heuristics. backendConfirmed keeps the
               late status failure below from undoing it. */
            state.backendConfirmed = true;
            state.mlBackend = true;
            state.modelLoaded = true;
            const letter = result.prediction;
            const confidence = result.confidence;
            const top3 = result.all_results ? result.all_results[0]?.top3 || [] : [];

            if (!letter) {
                /* Arabic says "not a letter" instead of guessing; show that
                   rather than appending an empty detection. */
                updateUI('-', 0, []);
                if (els.detectionValue) els.detectionValue.textContent = '-';
                if (els.badgeConfidence) els.badgeConfidence.textContent = '—';
                if (els.pipelineBadge) els.pipelineBadge.textContent = 'not a letter';
            } else {
                const detection = {
                    letter: letter,
                    confidence: confidence,
                    alternatives: top3.slice(1).map(t => ({ letter: t.letter, conf: t.confidence })),
                    type: 'letter'
                };
                handleDetection(detection);
            }
        } else if (result && languageUnavailable(result)) {
            state.arabicAvailable = false;
            applyRecogLang();
            if (els.pipelineBadge) els.pipelineBadge.textContent = 'unavailable';
        } else if (els.pipelineBadge) {
            els.pipelineBadge.textContent = 'error';
        }
        state.isProcessing = false;
    }

    function drawHandBox(ctx, landmarks) {
        let minX = 1, minY = 1, maxX = 0, maxY = 0;
        landmarks.forEach(p => {
            minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
            maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
        });
        const pad = 24;
        ctx.strokeStyle = 'rgba(6, 182, 212, 0.85)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(minX * els.canvas.width - pad, minY * els.canvas.height - pad,
            (maxX - minX) * els.canvas.width + pad * 2, (maxY - minY) * els.canvas.height + pad * 2);
        ctx.setLineDash([]);
    }

    /* ===== SKELETON (original connection set & colors) ===== */
    function drawSkeleton(ctx, landmarks) {
        const w = els.canvas.width;
        const h = els.canvas.height;
        const connections = [
            [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],
            [0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],
            [0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]
        ];
        ctx.strokeStyle = '#00ff88';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#00ff88';
        for (const [start, end] of connections) {
            const p1 = landmarks[start];
            const p2 = landmarks[end];
            ctx.beginPath();
            ctx.moveTo(p1.x * w, p1.y * h);
            ctx.lineTo(p2.x * w, p2.y * h);
            ctx.stroke();
        }
        ctx.shadowBlur = 15;
        for (let i = 0; i < landmarks.length; i++) {
            const p = landmarks[i];
            ctx.beginPath();
            ctx.arc(p.x * w, p.y * h, i % 4 === 0 ? 8 : 5, 0, 2 * Math.PI);
            ctx.fillStyle = i === 0 ? '#00ffff' : '#ff0066';
            ctx.fill();
        }
        ctx.shadowBlur = 0;
    }

    /* ===== LOCAL LETTER DETECTION (original heuristic, preserved) ===== */
    function detectLetter(landmarks) {
        const wrist = landmarks[0];
        function getFinger(tipIdx, pipIdx, mcpIdx) {
            const tip = landmarks[tipIdx];
            const pip = landmarks[pipIdx];
            const mcp = landmarks[mcpIdx];
            const tipDist = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
            const pipDist = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
            return {
                extended: tipDist > pipDist * 1.15,
                tip: tip, pip: pip, mcp: mcp,
                x: tip.x, y: tip.y
            };
        }
        const thumb = getFinger(4, 3, 2);
        const index = getFinger(8, 6, 5);
        const middle = getFinger(12, 10, 9);
        const ring = getFinger(16, 14, 13);
        const pinky = getFinger(20, 18, 17);
        const fingers = [index, middle, ring, pinky];
        const extendedCount = fingers.filter(f => f.extended).length;
        const upCount = fingers.filter(f => f.extended && f.y < wrist.y - 0.05).length;
        const indexMiddleSpread = Math.hypot(index.x - middle.x, index.y - middle.y);

        let letter = '-';
        let confidence = 0;

        if (extendedCount === 0 && !thumb.extended) { letter = 'A'; confidence = 0.95; }
        else if (upCount === 4 && !thumb.extended) { letter = 'B'; confidence = 0.95; }
        else if (extendedCount === 4 && thumb.extended && index.y > wrist.y - 0.1 && index.y < wrist.y + 0.1) { letter = 'C'; confidence = 0.85; }
        else if (index.extended && !middle.extended && !ring.extended && !pinky.extended) {
            if (index.y < wrist.y) { letter = 'D'; confidence = 0.92; }
        }
        else if (extendedCount === 0 && thumb.extended) {
            const avgTipY = (index.tip.y + middle.tip.y + ring.tip.y + pinky.tip.y) / 4;
            if (avgTipY > wrist.y) { letter = 'E'; confidence = 0.88; }
        }
        else if (!index.extended && middle.extended && ring.extended && pinky.extended) {
            const thumbIndexDist = Math.hypot(thumb.x - index.x, thumb.y - index.y);
            if (thumbIndexDist < 0.1) { letter = 'F'; confidence = 0.85; }
        }
        else if (index.extended && Math.abs(index.y - wrist.y) < 0.1 && !middle.extended && !ring.extended && !pinky.extended) { letter = 'G'; confidence = 0.88; }
        else if (index.extended && middle.extended && !ring.extended && !pinky.extended && indexMiddleSpread < 0.08) { letter = 'H'; confidence = 0.87; }
        else if (!index.extended && !middle.extended && !ring.extended && pinky.extended) { letter = 'I'; confidence = 0.92; }
        else if (index.extended && middle.extended && !ring.extended && !pinky.extended && thumb.extended) {
            if (indexMiddleSpread > 0.06) { letter = 'K'; confidence = 0.88; }
        }
        else if (index.extended && !middle.extended && !ring.extended && !pinky.extended && thumb.extended) {
            if (Math.abs(thumb.x - index.x) > 0.05) { letter = 'L'; confidence = 0.90; }
        }
        else if (!index.extended && !middle.extended && !ring.extended && !pinky.extended && thumb.extended) {
            const tipsToThumb = [index, middle, ring, pinky].every(f => {
                const d = Math.hypot(f.tip.x - thumb.x, f.tip.y - thumb.y);
                return d < 0.15;
            });
            if (tipsToThumb) { letter = 'O'; confidence = 0.87; }
        }
        else if (index.extended && middle.extended && !ring.extended && !pinky.extended) {
            if (Math.abs(index.x - middle.x) < 0.03) { letter = 'R'; confidence = 0.85; }
        }
        else if (extendedCount === 0 && thumb.extended && thumb.x > wrist.x) { letter = 'S'; confidence = 0.88; }
        else if (upCount === 2 && !ring.extended && !pinky.extended) {
            if (indexMiddleSpread < 0.05) { letter = 'U'; confidence = 0.90; }
            else { letter = 'V'; confidence = 0.92; }
        }
        else if (upCount === 3 && !pinky.extended) { letter = 'W'; confidence = 0.90; }
        else if (!index.extended && !middle.extended && !ring.extended && pinky.extended && thumb.extended) { letter = 'Y'; confidence = 0.90; }

        const alphabet = Data ? Data.LETTERS : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
        const alternatives = alphabet
            .filter(l => l !== letter)
            .map(l => ({ letter: l, conf: Math.random() * 0.4 + 0.2 }))
            .sort((a, b) => b.conf - a.conf)
            .slice(0, 2);

        return { letter, confidence, alternatives, type: 'letter' };
    }

    /* ===== SENTENCE DETECTION (original heuristic, preserved) ===== */
    function detectSentence(landmarks) {
        const wrist = landmarks[0];
        function getFinger(tipIdx, pipIdx) {
            const tip = landmarks[tipIdx];
            const pip = landmarks[pipIdx];
            const tipDist = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
            const pipDist = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
            return { extended: tipDist > pipDist * 1.2, tip: tip, x: tip.x, y: tip.y };
        }
        const thumb = getFinger(4, 2);
        const index = getFinger(8, 6);
        const middle = getFinger(12, 10);
        const ring = getFinger(16, 14);
        const pinky = getFinger(20, 18);
        const fingers = [index, middle, ring, pinky];
        const extendedFingers = fingers.filter(f => f.extended);
        const extendedCount = extendedFingers.length;
        const pointingUp = extendedFingers.every(f => f.y < wrist.y);

        let detectedId = null;
        let confidence = 0;
        let sentenceText = '';

        if (extendedCount === 4 && thumb.extended && pointingUp) { detectedId = 'hello'; confidence = 0.90; sentenceText = 'Hello'; }
        else if (index.extended && !middle.extended && !ring.extended && pinky.extended && thumb.extended) { detectedId = 'love'; confidence = 0.95; sentenceText = 'I Love You'; }
        else if (!index.extended && !middle.extended && !ring.extended && !pinky.extended && thumb.extended && thumb.y < wrist.y) { detectedId = 'awesome'; confidence = 0.92; sentenceText = 'This is Awesome'; }
        else if (index.extended && !middle.extended && !ring.extended && !pinky.extended && !thumb.extended) { detectedId = 'you'; confidence = 0.93; sentenceText = 'You'; }
        else if (index.extended && middle.extended && ring.extended && pinky.extended && thumb.extended) {
            const thumbIndexDist = Math.hypot(thumb.x - index.x, thumb.y - index.y);
            if (thumbIndexDist < 0.08) { detectedId = 'ok'; confidence = 0.88; sentenceText = 'OK'; }
        }

        return { id: detectedId, text: sentenceText, confidence: confidence, type: 'sentence' };
    }

    /* ===== DETECTION HANDLING (original stability logic, preserved) ===== */
    function handleDetection(detection) {
        const { letter, confidence } = detection;
        const now = Date.now();
        updateUI(letter, confidence, detection.alternatives);
        if (els.detectionValue) els.detectionValue.textContent = letter;
        if (els.badgeConfidence) els.badgeConfidence.textContent = Math.round(confidence * 100) + '%';

        if (letter !== '-' && letter === state.lastLetter) {
            if (now - state.lastDetectionTime < state.letterCooldown) return;
        }
        if (letter !== '-') {
            if (letter === state.lastLetter) { state.stableCount++; }
            else { state.stableCount = 1; state.lastLetter = letter; }
            if (state.stableCount >= 3 && confidence > state.confidenceThreshold) {
                addLetter(letter);
                state.lastDetectionTime = now;
                state.stableCount = 0;
            }
        }
    }

    function handleSentenceDetection(detection) {
        const { id, text, confidence } = detection;
        const now = Date.now();

        if (id) {
            if (els.currentPrediction) {
                els.currentPrediction.textContent = text;
                els.currentPrediction.style.color = '#10B981';
            }
            if (els.confidenceFill) els.confidenceFill.style.width = Math.round(confidence * 100) + '%';
            if (els.confidenceText) els.confidenceText.textContent = `${Math.round(confidence * 100)}% confidence`;
            const sentence = Data.SENTENCES.find(s => s.id === id);
            if (els.detectionValue) els.detectionValue.textContent = sentence ? sentence.text.charAt(0) : '📝';

            if (id === state.lastDetectedSentence) {
                if (now - state.lastDetectionTime < state.sentenceCooldown) return;
            }
            if (id === state.lastDetectedSentence) { state.stableCount++; }
            else { state.stableCount = 1; state.lastDetectedSentence = id; }

            if (state.stableCount >= 3 && confidence > 0.75) {
                if (state.outputKind !== 'phrase') state.currentWord = '';
                setOutputKind('phrase');
                state.currentWord = text;
                updateTranslation();
                selectSentenceById(id, true);
                state.lastDetectionTime = now;
                state.stableCount = 0;
                if (state.autoSpeak && !state.isSpeaking) speakText(text);
                SB.toast(`Detected: "${text}"`, 'success');
                saveToHistory(text, 'live-sentence');
            }
        } else {
            if (els.currentPrediction) { els.currentPrediction.textContent = '-'; els.currentPrediction.style.color = ''; }
            if (els.confidenceFill) els.confidenceFill.style.width = '0%';
            if (els.confidenceText) els.confidenceText.textContent = '0% confidence';
            if (els.detectionValue) els.detectionValue.textContent = '-';
            if (els.badgeConfidence) els.badgeConfidence.textContent = '—';
            state.lastDetectedSentence = '';
            state.stableCount = 0;
        }
    }

    function addLetter(letter) {
        if (letter === 'space') letter = ' ';
        if (state.outputKind !== 'letters') { state.currentWord = ''; setOutputKind('letters'); }
        state.currentWord += letter;
        state.detectedLetters.push({ letter: letter, time: Date.now() });
        updateTranslation();
        if (els.currentPrediction) {
            els.currentPrediction.classList.add('detected');
            setTimeout(() => els.currentPrediction.classList.remove('detected'), 500);
        }
        if (els.detectionValue) {
            els.detectionValue.classList.add('detected');
            setTimeout(() => els.detectionValue.classList.remove('detected'), 500);
        }
        if (state.autoSpeak && !state.isSpeaking) speakLetter(letter);
        SB.toast(`Detected: ${letter === ' ' ? 'space' : letter}`, 'success', 1800);
    }

    function setOutputKind(kind) {
        if (state.outputKind === kind) return;
        state.outputKind = kind;
        if (els.detectLabel) els.detectLabel.textContent = kind === 'phrase' ? 'Detected phrase' : 'Detected letter';
        if (els.translationTitle) els.translationTitle.textContent = kind === 'phrase' ? 'Phrase translation' : 'Letter translation';
    }

    function updateTranslation() {
        const text = state.currentWord;
        if (text) {
            const affix = markerAffixes();
            const marked = affix.prefix + text + affix.suffix;
            const html = marked.split('').map((char, i) => {
                if (i === marked.length - 1) return `<span class="char-new">${char === ' ' ? '␣' : char}</span>`;
                return `<span>${char === ' ' ? '&nbsp;' : char}</span>`;
            }).join('');
            if (els.translationOutput) els.translationOutput.innerHTML = html;
            updateFaceApplied();
        } else {
            if (els.translationOutput) els.translationOutput.innerHTML = '<span class="placeholder">Start signing to translate…</span>';
            updateFaceApplied();
        }
    }

    /* ===== UI UPDATES (original logic) ===== */
    function updateUI(letter, confidence, alternatives) {
        if (els.currentPrediction) els.currentPrediction.textContent = letter;
        const confPercent = Math.round(confidence * 100);
        if (els.confidenceFill) els.confidenceFill.style.width = Math.max(confPercent, 5) + '%';
        if (els.confidenceText) els.confidenceText.textContent = `${confPercent}% confidence`;

        if (confidence > 0.85) {
            if (els.confidenceFill) els.confidenceFill.style.background = 'linear-gradient(90deg, #10B981, #34D399)';
            if (els.currentPrediction) els.currentPrediction.style.color = '#10B981';
        } else if (confidence > 0.6) {
            if (els.confidenceFill) els.confidenceFill.style.background = 'linear-gradient(90deg, #F59E0B, #FBBF24)';
            if (els.currentPrediction) els.currentPrediction.style.color = '#F59E0B';
        } else {
            if (els.confidenceFill) els.confidenceFill.style.background = 'linear-gradient(90deg, #3B82F6, #8B5CF6)';
            if (els.currentPrediction) els.currentPrediction.style.color = '';
        }

        const allPredictions = [{ letter, conf: confidence }, ...alternatives]
            .filter(p => p.letter !== '-').slice(0, 3);

        if (els.topPredictions) {
            els.topPredictions.innerHTML = allPredictions.map((p, i) => `
                <div class="prediction-row ${i === 0 ? 'winner' : ''}">
                    <div class="rank-badge">${i + 1}</div>
                    <div class="prediction-name">${p.letter}</div>
                    <div class="prediction-prob">${Math.round(p.conf * 100)}%</div>
                </div>
            `).join('') || '<div class="prediction-row"><div class="prediction-name" style="color:var(--text-muted)">Waiting for hand…</div></div>';
        }
    }

    /* ===== SPEECH ===== */
    function speakLetter(letter) {
        if (!('speechSynthesis' in window)) return;
        /* The spoken word follows the recognition language: an Arabic letter
           read by an English voice was one of the "Arabic is not right"
           symptoms. */
        const spoken = letter === ' '
            ? (state.recogLang === 'ar' ? 'مسافة' : 'space')
            : letter;
        SB.speak(spoken, { rate: Store.get('settings').speechRate, lang: speechLang() });
    }

    /* ===== HISTORY ===== */
    function saveToHistory(text, source) {
        if (!text) return;
        Store.addHistory({ text: text, source: source, mode: state.currentMode });
    }

    /* ===== CAMERA CONTROLS ===== */
    const CAMERA_TIMEOUT_MS = 12000;      // permission prompt + device open
    const FIRST_FRAME_TIMEOUT_MS = 9000;  // stream granted, waiting for a picture

    const say = (en, ar) => {
        const lang = (document.documentElement.getAttribute('lang') || 'en').toLowerCase();
        return lang.indexOf('ar') === 0 ? ar : en;
    };

    function showCameraNotice(text, kind) {
        if (!els.cameraError) return;
        els.cameraError.textContent = text;
        els.cameraError.className = 'camera-error' + (kind ? ' ' + kind : '');
        els.cameraError.hidden = false;
        /* The start overlay sits on top of the video card. If it stays, the
           message is there but nobody can see it, so it gets out of the way. */
        if (els.cameraFailure) els.cameraFailure.hidden = false;
        if (els.retryCameraBtn) els.retryCameraBtn.hidden = false;
    }
    function clearCameraNotice() {
        if (els.cameraFailure) els.cameraFailure.hidden = true;
        if (els.retryCameraBtn) els.retryCameraBtn.hidden = true;
        if (!els.cameraError) return;
        els.cameraError.hidden = true;
        els.cameraError.textContent = '';
        els.cameraError.className = 'camera-error';
    }

    function withTimeout(promise, ms, code) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), ms);
            promise.then(
                (value) => { clearTimeout(timer); resolve(value); },
                (err) => { clearTimeout(timer); reject(err); }
            );
        });
    }

    /* Resolves when the video element actually has a picture. Rejects with
       code 'no-frames' when the stream was granted but nothing arrives, which
       is what a blocked, busy or virtual camera looks like from here. */
    function waitForVideoFrames(video, ms) {
        const hasFrames = () => video.videoWidth > 0 && video.readyState >= 2;
        if (hasFrames()) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const events = ['loadedmetadata', 'loadeddata', 'canplay', 'playing', 'resize', 'timeupdate'];
            let settled = false;
            const cleanup = () => {
                events.forEach(ev => video.removeEventListener(ev, check));
                clearInterval(poll);
                clearTimeout(timer);
            };
            const finish = () => {
                if (settled) return;
                settled = true;
                cleanup();
                resolve();
            };
            const check = () => { if (hasFrames()) finish(); };
            events.forEach(ev => video.addEventListener(ev, check));
            const poll = setInterval(check, 200);
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                cleanup();
                reject(Object.assign(new Error('no-frames'), { code: 'no-frames' }));
            }, ms);
        });
    }

    function cameraErrorCode(err) {
        if (err && typeof err.code === 'string') return err.code;   // our own codes
        const name = (err && err.name) || '';
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'permission';
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'no-camera';
        if (name === 'NotReadableError' || name === 'TrackStartError') return 'busy';
        return 'unknown';
    }

    function cameraMessage(code) {
        switch (code) {
            case 'unsupported':
                return say('This browser cannot open a camera on this page. Use Chrome or Safari over HTTPS (or localhost).',
                    'المتصفح ده مش قادر يفتح الكاميرا على الصفحة دي. استخدم Chrome أو Safari على HTTPS (أو localhost).');
            case 'permission':
                return say('The browser refused camera permission. Click the padlock in the address bar, set Camera to Allow, then press Start Camera again.',
                    'المتصفح رفض إذن الكاميرا. اضغط أيقونة القفل في شريط العنوان، واضبط الكاميرا على «السماح»، وبعدين اضغط تشغيل الكاميرا تاني.');
            case 'no-camera':
                return say('No camera was found on this device.',
                    'مفيش كاميرا متاحة على الجهاز ده.');
            case 'busy':
                return say('The camera is held by another app. Close it (Zoom, Teams, OBS, another browser tab) and press Start Camera again.',
                    'الكاميرا مشغولة بتطبيق تاني. اقفله (Zoom أو Teams أو OBS أو تاب تاني) واضغط تشغيل الكاميرا تاني.');
            case 'timeout':
                return say('The browser did not answer the camera request. Press Start Camera and try again.',
                    'المتصفح مردّش على طلب الكاميرا. اضغط تشغيل الكاميرا وجرّب تاني.');
            case 'no-frames':
                return say('The camera opened but sent no picture. Close any other app using it, check that no privacy shutter is covering it, then press Start Camera again.',
                    'الكاميرا فتحت بس مش بتبعت صورة. اقفل أي تطبيق تاني بيستخدمها، وتأكد إن مفيش غطاء على الكاميرا، وبعدين اضغط تشغيل الكاميرا تاني.');
            default:
                return say('The camera could not start. Press Start Camera to try again.',
                    'الكاميرا مش قادرة تبدأ. اضغط تشغيل الكاميرا للمحاولة تاني.');
        }
    }

    /* The camera box takes the shape of the picture that actually arrives and
       never grows taller than the viewport allows. Before this the box was
       locked to 4:3 and the video was object-fit:cover, so a 16:9 webcam lost
       its left and right edges and the bottom of the page fell off a laptop
       screen. */
    function fitCameraWrapper() {
        const wrap = els.cameraWrapper;
        if (!wrap || !wrap.parentElement) return;
        const ar = state.camAspect || 4 / 3;
        const availW = wrap.parentElement.clientWidth || wrap.clientWidth;
        const maxH = Math.min(Math.round(window.innerHeight * 0.58), 560);
        let w = availW;
        let h = w / ar;
        if (h > maxH) { h = maxH; w = h * ar; }
        wrap.style.width = Math.round(w) + 'px';
        wrap.style.height = Math.round(h) + 'px';
        wrap.style.marginInline = 'auto';
    }

    /* Chrome only allows speech after a real user gesture in the page. The
       Start Camera click is one, so the engine is primed there and every
       later letter is spoken instead of being dropped as "not-allowed". */
    function unlockSpeech() {
        if (!('speechSynthesis' in window)) return;
        try {
            const primer = new SpeechSynthesisUtterance(' ');
            primer.volume = 0;
            speechSynthesis.speak(primer);
        } catch (e) { /* nothing to unlock */ }
    }

    async function startCamera() {
        unlockSpeech();
        clearCameraNotice();
        setRetryLabel('camera');
        if (els.loadingOverlay) {
            els.loadingOverlay.classList.remove('hidden');
            els.loadingText.textContent = say('Starting camera…', 'جارٍ تشغيل الكاميرا…');
        }
        try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw Object.assign(new Error('unsupported'), { code: 'unsupported' });
            }
            const stream = await withTimeout(
                navigator.mediaDevices.getUserMedia({
                    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
                    audio: false
                }),
                CAMERA_TIMEOUT_MS, 'timeout');

            state.stream = stream;
            els.video.muted = true;          // iOS only autoplays a muted video
            els.video.playsInline = true;
            els.video.srcObject = stream;
            /* play() can stay pending forever when no picture arrives, so it is
               bounded too; the frame wait below is what actually decides. */
            try {
                await withTimeout(Promise.resolve(els.video.play()).catch(() => {}), 4000, 'play-timeout');
            } catch (e) { /* keep going: waitForVideoFrames reports the real state */ }
            await waitForVideoFrames(els.video, FIRST_FRAME_TIMEOUT_MS);

            state.camAspect = (els.video.videoWidth && els.video.videoHeight)
                ? els.video.videoWidth / els.video.videoHeight
                : (state.camAspect || 4 / 3);
            fitCameraWrapper();
            els.startOverlay.classList.add('hidden');
            state.isRunning = true;
            els.startBtn.disabled = true;
            if (els.stopBtn) els.stopBtn.disabled = false;
            ensureHands();   // deliberately not awaited: the camera never waits on MediaPipe or a CDN
            if (window.SB && SB.faceMarkers) {
                try { SB.faceMarkers.start(els.video); } catch (e) { console.warn('Marker layer unavailable:', e); }
            }
            SB.toast(say('Camera started 📷 — hold each letter steady for ~1 second',
                'الكاميرا اشتغلت 📷 — ثبّت كل حرف حوالي ثانية'), 'success');
        } catch (err) {
            console.error('Camera error:', err);
            const code = cameraErrorCode(err);
            if (state.stream) {
                state.stream.getTracks().forEach(t => t.stop());
                state.stream = null;
            }
            els.video.srcObject = null;
            state.isRunning = false;
            state.looping = false;
            if (els.startBtn) {
                els.startBtn.disabled = false;
                els.startBtn.setAttribute('aria-disabled', 'false');
            }
            if (els.stopBtn) els.stopBtn.disabled = true;
            if (els.startOverlay) els.startOverlay.classList.add('hidden');
            const message = cameraMessage(code);
            showCameraNotice(message, 'error');
            SB.toast(message, 'error', 8000);
        } finally {
            /* The spinner must never outlive the attempt, whatever happened. */
            if (els.loadingOverlay) els.loadingOverlay.classList.add('hidden');
        }
    }

    function stopCamera() {
        if (window.SB && SB.faceMarkers) SB.faceMarkers.stop();
        state.isRunning = false;
        state.looping = false;
        state.retryMode = 'camera';
        setRetryLabel('camera');
        stopTrackingWatchdog();
        clearCameraNotice();
        if (state.stream) {
            state.stream.getTracks().forEach(t => t.stop());
            state.stream = null;
        }
        els.video.srcObject = null;
        const ctx = els.canvas.getContext('2d');
        ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
        els.startOverlay.classList.remove('hidden');
        if (els.startBtn) els.startBtn.disabled = false;
        if (els.retryCameraBtn) els.retryCameraBtn.hidden = true;
        if (els.cameraFailure) els.cameraFailure.hidden = true;
        if (els.stopBtn) els.stopBtn.disabled = true;
        state.frameBuffer = [];
        state.isProcessing = false;
        if (els.pipelineBadge) els.pipelineBadge.textContent = 'idle';
        updateUI('-', 0, []);
        SB.toast('Camera stopped', 'info');
    }

    function startProcessLoop() {
        if (!state.isRunning || !handLandmarker || state.looping) return;
        state.looping = true;
        trackingFrames = 0;
        startTrackingWatchdog();
        const step = () => {
            if (!state.isRunning || !handLandmarker) { state.looping = false; return; }
            try {
                const now = performance.now();
                if (els.video.readyState >= 2 && els.video.currentTime !== lastVideoTime
                        && now - lastDetectAt >= DETECT_INTERVAL_MS) {
                    lastVideoTime = els.video.currentTime;
                    lastDetectAt = now;
                    const result = handLandmarker.detectForVideo(els.video, now);
                    trackingFrames++;
                    stopTrackingWatchdog();
                    onResults(result);
                }
            } catch (err) {
                /* the wasm runtime threw or aborted: surface it instead of looping */
                handTrackingFailed(err);
                return;
            }
            if (state.isRunning && handLandmarker) requestAnimationFrame(step);
            else state.looping = false;
        };
        requestAnimationFrame(step);
    }

    /* ===== SENTENCES MODE PANEL ===== */
    function setupSentences() {
        if (!els.sentencesGrid) return;
        els.sentencesGrid.innerHTML = Data.SENTENCES.map((s, i) => `
            <div class="glass-card hoverable phrase-card" data-id="${s.id}" role="button" tabindex="0" style="animation-delay:${i * 0.08}s">
                <div style="display:flex; align-items:center; gap:12px">
                    <h3 style="margin:0">${s.text}</h3>
                </div>
                ${SB.signStrip(s.text, { compact: true, max: 10 })}
                <p class="phrase-desc">${s.desc}</p>
                <div class="phrase-tip"><strong>Gesture:</strong> ${s.gesture}</div>
                ${SB.favButtonHTML('sentence', s.id, 'fav-star')}
            </div>
        `).join('');
        els.sentencesGrid.querySelectorAll('[data-id]').forEach(card => {
            const select = () => selectSentenceById(card.dataset.id);
            card.addEventListener('click', (e) => { if (!e.target.closest('[data-fav-type]')) select(); });
            card.addEventListener('keydown', (e) => { if (e.key === 'Enter') select(); });
        });
        SB.bindFavorites(els.sentencesGrid);
    }

    function selectSentenceById(id, silent) {
        const sentence = Data.SENTENCES.find(s => s.id === id);
        if (!sentence) return;
        if (state.outputKind !== 'phrase') state.currentWord = '';
        setOutputKind('phrase');
        state.currentWord = sentence.text;
        updateTranslation();
        document.querySelectorAll('#sentencesGrid [data-id]').forEach(card => {
            card.classList.toggle('active', card.dataset.id === id);
            card.style.borderColor = card.dataset.id === id ? 'rgba(6,182,212,0.6)' : '';
        });
        if (!silent) {
            SB.toast(`Selected: "${sentence.text}"`, 'success');
            speakText(sentence.text);
        }
    }

    /* ===== MODE SWITCHING ===== */
    function switchMode(mode) {
        state.currentMode = mode;
        els.modeLetters?.classList.toggle('active', mode === 'letters');
        els.modeSentences?.classList.toggle('active', mode === 'sentences');
        els.modeLetters?.setAttribute('aria-pressed', mode === 'letters');
        els.modeSentences?.setAttribute('aria-pressed', mode === 'sentences');
        if (els.modeIndicator) {
            els.modeIndicator.innerHTML = `<span class="dot"></span> ${mode === 'letters' ? 'Letters' : 'Sentences'} mode`;
        }
        if (els.sentencesSection) els.sentencesSection.style.display = mode === 'sentences' ? '' : 'none';
        setOutputKind(mode === 'sentences' ? 'phrase' : 'letters');
        if (mode === 'letters') state.currentWord = '';
        state.lastLetter = '';
        state.lastDetectedSentence = '';
        state.stableCount = 0;
        state.currentWord = '';
        state.frameBuffer = [];
        updateTranslation();
        SB.toast(`Switched to ${mode === 'letters' ? 'Letters' : 'Sentences'} mode`, 'success');
    }



    /* ===== NON-MANUAL MARKERS (facial expression) ===== */
    const CUE_TEXT = {
        browInnerUp: ['raised brows', 'الحواجب مرفوعة'],
        browDown: ['lowered brows', 'الحواجب مقطبة'],
        jawOpen: ['jaw open', 'الفم مفتوح'],
        mouthSmile: ['smile', 'ابتسامة'],
        headShake: ['head shake', 'هز الرأس'],
        'no-face': ['face not visible', 'الوش مش ظاهر']
    };

    function cueLabel(cue) {
        const t = CUE_TEXT[cue];
        return t ? (isArabicUI() ? t[1] : t[0]) : '';
    }

    function isArabicUI() {
        return (document.documentElement.getAttribute('lang') || 'en').toLowerCase().indexOf('ar') === 0;
    }

    function renderFaceChip() {
        const f = state.face;
        if (!els.faceChip) return;
        const chip = els.faceChip;
        chip.className = 'face-chip';
        let label = '';
        let reason = '';

        if (!f.running) {
            label = isArabicUI() ? 'تتبع الوجه متوقف' : 'Face tracking off';
            chip.classList.add('is-off');
        } else if (!f.faceVisible) {
            label = isArabicUI() ? 'الوش مش ظاهر' : 'Face not visible';
            chip.classList.add('is-off');
        } else {
            const map = {
                question: ['Question', 'سؤال', 'is-question'],
                negation: ['Negation', 'نفي', 'is-negation'],
                emphasis: ['Emphasis', 'تأكيد', 'is-emphasis'],
                neutral: ['Neutral', 'محايد', 'is-neutral']
            };
            const m = map[f.marker] || map.neutral;
            label = isArabicUI() ? m[1] : m[0];
            chip.classList.add(m[2]);
            reason = f.reason ? cueLabel(f.reason.split(',')[0]) : '';
        }
        if (els.faceChipLabel) els.faceChipLabel.textContent = label;
        if (els.faceChipReason) els.faceChipReason.textContent = reason ? `· ${reason}` : '';
    }

    function markerAffixes() {
        const f = state.face;
        const ar = isArabicUI();
        if (!f.running || !f.faceVisible) return { prefix: '', suffix: '', note: '' };
        const why = f.reason ? cueLabel(f.reason.split(',')[0]) : '';
        const build = (nameEn, nameAr, prefix, suffix) => ({
            prefix,
            suffix,
            note: ar
                ? `العلامة المطبقة: ${nameAr}${why ? ' — ' + why : ''}`
                : `Applied marker: ${nameEn}${why ? ' — ' + why : ''}`
        });
        switch (f.marker) {
            case 'question': return build('question', 'استفهام', '', ar ? '؟' : '?');
            case 'negation': return build('negation', 'نفي', ar ? 'لا ' : 'not ', '');
            case 'emphasis': return build('emphasis', 'تأكيد', '', '!');
            default: return { prefix: '', suffix: '', note: '' };
        }
    }

    function updateFaceApplied() {
        if (!els.faceApplied) return;
        const { note } = markerAffixes();
        if (note && state.currentWord.trim()) {
            els.faceApplied.hidden = false;
            els.faceApplied.textContent = note;
        } else {
            els.faceApplied.hidden = true;
            els.faceApplied.textContent = '';
        }
    }

    function bindFaceMarkers() {
        if (!window.SB || !SB.faceMarkers) return;
        SB.faceMarkers.onChange((st) => {
            state.face = st;
            renderFaceChip();
            updateTranslation();
        });
    }

    /* ===== RECOGNITION LANGUAGE (English/ASL vs Arabic) ===== */
    function readArabicAvailability(data) {
        if (!data || typeof data !== 'object') return false;
        if (typeof data.arabic_available === 'boolean') return data.arabic_available;
        if (typeof data.arabic === 'boolean') return data.arabic;
        const langs = data.languages || data.models || null;
        if (Array.isArray(langs)) {
            return langs.map(x => String(x).toLowerCase()).some(x => x === 'ar' || x === 'arabic');
        }
        if (langs && typeof langs === 'object') {
            const ar = langs.ar !== undefined ? langs.ar : langs.arabic;
            if (typeof ar === 'boolean') return ar;
            if (ar && typeof ar === 'object') {
                if (typeof ar.model_loaded === 'boolean') return ar.model_loaded;
                if (typeof ar.available === 'boolean') return ar.available;
                if (typeof ar.recognition === 'string') return ar.recognition !== 'unavailable';
            }
        }
        return false;
    }

    function languageUnavailable(result) {
        if (!result || typeof result !== 'object') return false;
        if (result.available === false) return true;
        const err = String(result.error || '').toLowerCase();
        if (err === 'recognition_unavailable' || err.includes('unavailable')) return true;
        return result.success === false && (err.includes('arabic') || err.includes('language'));
    }

    function applyRecogLang() {
        const isAr = state.recogLang === 'ar';
        const ready = state.arabicAvailable === true && state.modelLoaded;
        const unavailable = isAr && !ready;

        els.recogSwitch?.querySelectorAll('[data-recog]').forEach(btn => {
            const on = btn.getAttribute('data-recog') === state.recogLang;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });

        if (els.recogNote) els.recogNote.hidden = !unavailable;

        if (els.recogStatus) {
            if (!isAr) els.recogStatus.textContent = '24 letters · A–Y (no J/Z)';
            else if (ready) els.recogStatus.textContent = 'Arabic letters';
            else els.recogStatus.textContent = 'Arabic not available';
        }

        if (els.startBtn) {
            const blocked = unavailable;
            els.startBtn.disabled = blocked;
            els.startBtn.setAttribute('aria-disabled', blocked ? 'true' : 'false');
        }
    }

    function setRecogLang(next) {
        if (next !== 'ar' && next !== 'en') return;
        if (state.recogLang === next) return;
        state.recogLang = next;
        try { localStorage.setItem(RECOG_KEY, next); } catch (e) { /* private mode */ }
        // Recognition output belongs to one language; start clean on a switch.
        state.currentWord = '';
        state.detectedLetters = [];
        state.lastLetter = '';
        state.stableCount = 0;
        state.frameBuffer = [];
        updateTranslation();
        applyRecogLang();
        if (next === 'ar' && state.arabicAvailable !== true) {
            SB.toast('Arabic recognition is not available on this server yet', 'warning', 4200);
        } else {
            SB.toast(next === 'ar' ? 'Recognition language: Arabic' : 'Recognition language: English (ASL)', 'success', 2200);
        }
    }

    function bindRecogSwitch() {
        els.recogSwitch?.querySelectorAll('[data-recog]').forEach(btn => {
            btn.addEventListener('click', () => setRecogLang(btn.getAttribute('data-recog')));
        });
    }

    /* ===== EVENT LISTENERS ===== */
    function setupEventListeners() {
        els.startBtn?.addEventListener('click', startCamera);
        els.retryCameraBtn?.addEventListener('click', () => {
            const mode = state.retryMode;
            state.retryMode = 'camera';
            clearCameraNotice();
            if (mode === 'hands' && state.isRunning) {
                ensureHands();      // the camera is fine; only hand tracking needs a restart
                return;
            }
            if (els.startOverlay) els.startOverlay.classList.remove('hidden');
            startCamera();
        });
        els.stopBtn?.addEventListener('click', stopCamera);

        els.modeLetters?.addEventListener('click', () => switchMode('letters'));
        els.modeSentences?.addEventListener('click', () => switchMode('sentences'));

        document.getElementById('spaceBtn')?.addEventListener('click', () => {
            state.currentWord += ' ';
            updateTranslation();
            SB.toast('Space added', 'success', 1500);
        });

        document.getElementById('deleteBtn')?.addEventListener('click', () => {
            if (state.currentWord) {
                state.currentWord = state.currentWord.slice(0, -1);
                updateTranslation();
            }
        });

        document.getElementById('clearBtn')?.addEventListener('click', () => {
            if (state.currentWord.trim()) saveToHistory(state.currentWord, 'live');
            state.currentWord = '';
            state.detectedLetters = [];
            updateTranslation();
            SB.toast('Translation cleared', 'success', 1800);
        });

        document.getElementById('copyBtn')?.addEventListener('click', () => SB.copyText(state.currentWord, 'Translation copied 📋'));

        els.saveBtn?.addEventListener('click', () => {
            if (!state.currentWord.trim()) { SB.toast('Nothing to save yet', 'warning'); return; }
            saveToHistory(state.currentWord, 'live');
            SB.toast('Saved to Translation History', 'success');
        });

        document.getElementById('speakBtn')?.addEventListener('click', toggleSpeak);

        document.getElementById('speakAllBtn')?.addEventListener('click', () => {
            if (!state.currentWord) { SB.toast('Nothing to speak', 'warning'); return; }
            speakText(state.currentWord);
        });

        // Settings modal
        document.getElementById('settingsBtn')?.addEventListener('click', () => {
            els.settingsModal?.classList.add('active');
        });
        document.getElementById('closeSettings')?.addEventListener('click', () => {
            els.settingsModal?.classList.remove('active');
        });
        document.getElementById('saveSettings')?.addEventListener('click', () => {
            els.settingsModal?.classList.remove('active');
        });
        els.settingsModal?.addEventListener('click', (e) => {
            if (e.target === els.settingsModal) els.settingsModal.classList.remove('active');
        });
        els.resetSettings?.addEventListener('click', () => {
            state.confidenceThreshold = 0.7;
            state.letterCooldown = 1500;
            state.showSkeleton = true;
            state.autoSpeak = false;
            applySettingsToControls();
            persistSettings();
            SB.toast('Settings restored to defaults', 'success');
        });

        els.thresholdRange?.addEventListener('input', (e) => {
            state.confidenceThreshold = parseFloat(e.target.value);
            if (els.thresholdValue) els.thresholdValue.textContent = Math.round(state.confidenceThreshold * 100) + '%';
            persistSettings();
        });

        els.cooldownRange?.addEventListener('input', (e) => {
            state.letterCooldown = parseInt(e.target.value);
            if (els.cooldownValue) els.cooldownValue.textContent = state.letterCooldown + 'ms';
            persistSettings();
        });

        els.skeletonToggle?.addEventListener('click', () => {
            state.showSkeleton = !state.showSkeleton;
            els.skeletonToggle.classList.toggle('active', state.showSkeleton);
            els.skeletonToggle.setAttribute('aria-checked', state.showSkeleton);
            persistSettings();
        });
        els.autoSpeakToggle?.addEventListener('click', () => {
            state.autoSpeak = !state.autoSpeak;
            els.autoSpeakToggle.classList.toggle('active', state.autoSpeak);
            els.autoSpeakToggle.setAttribute('aria-checked', state.autoSpeak);
            persistSettings();
            Store.update('settings', { autoSpeakUserSet: true });
            SB.toast(state.autoSpeak ? 'Auto-speak enabled' : 'Auto-speak disabled', 'success', 1800);
        });

        document.getElementById('flipBtn')?.addEventListener('click', () => {
            SB.toast('Tip: the front camera works best. Back cameras are supported on mobile via the browser picker.', 'info', 4200);
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') els.settingsModal?.classList.remove('active');
        });
    }

    function persistSettings() {
        Store.update('settings', {
            confidenceThreshold: state.confidenceThreshold,
            letterCooldown: state.letterCooldown,
            showSkeleton: state.showSkeleton,
            autoSpeak: state.autoSpeak
        });
    }

    window.addEventListener('resize', () => { if (state.isRunning) fitCameraWrapper(); });

    /* cleanup when leaving the page */
    window.addEventListener('pagehide', () => {
        if (state.stream) state.stream.getTracks().forEach(t => t.stop());
    });

    init();
    console.log('✅ SignBridge Pro Live Translator ready (ML pipeline preserved)');
});
