/**
 * SignBridge Pro — face login (browser-side demo layer).
 *
 * Everything runs on the device: face-api.js and its weights are served from
 * /static/vendor/face-api, frames are drawn to a canvas in the page, and only
 * a 128-number descriptor is sent to the account API. The image never leaves
 * the browser.
 *
 * It is a convenience layer on top of the password account, never a
 * replacement, and it is labelled as a demo.
 *
 * API contract (owned by the account backend):
 *   GET    /api/auth/face          -> { enrolled: bool }
 *   POST   /api/auth/face          { descriptor: number[128] }   (signed in)
 *   DELETE /api/auth/face                                        (signed in)
 *   POST   /api/auth/face/login    { descriptor: number[128] }   (public)
 *                                  -> { ok: true, redirect?: str } | { ok: false }
 */
(function () {
    const SB = window.SB = window.SB || {};
    const BASE = '/static/vendor/face-api';
    const MODEL_DIR = `${BASE}/models`;
    const MATCH_THRESHOLD = 0.5;   // face-api euclidean distance: < 0.5 is a match
    const SAMPLES = 3;

    const isAr = () => {
        const lang = (document.documentElement.getAttribute('lang') || 'en').toLowerCase();
        return lang.indexOf('ar') === 0;
    };
    const say = (en, ar) => (isAr() ? ar : en);

    const CAMERA_TIMEOUT_MS = 12000;      // permission prompt + device open
    const FIRST_FRAME_TIMEOUT_MS = 9000;  // stream granted, waiting for a picture

    let modelsPromise = null;
    let stream = null;

    function withTimeout(promise, ms, code) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), ms);
            promise.then(
                (value) => { clearTimeout(timer); resolve(value); },
                (err) => { clearTimeout(timer); reject(err); }
            );
        });
    }

    /* A granted camera that never delivers a picture would otherwise leave the
       modal on "starting the camera" forever. This turns that into an error. */
    function waitForFrames(video, ms) {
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

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error('script'));
            document.head.appendChild(s);
        });
    }

    async function loadModels(onStatus) {
        if (modelsPromise) return modelsPromise;
        modelsPromise = (async () => {
            onStatus && onStatus(say('Loading the face models…', 'جارٍ تحميل موديلات الوجه…'));
            await loadScript(`${BASE}/face-api.min.js`);
            if (!window.faceapi) throw new Error('lib');
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_DIR),
                faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_DIR),
                faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_DIR)
            ]);
            return window.faceapi;
        })();
        return modelsPromise;
    }

    async function openCamera(video) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('unsupported');
        }
        closeCamera();   // never stack a second stream on the same device
        stream = await withTimeout(navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false
        }), CAMERA_TIMEOUT_MS, 'timeout');
        video.muted = true;          // iOS only autoplays a muted video
        video.playsInline = true;
        video.srcObject = stream;
        try {
            await withTimeout(Promise.resolve(video.play()).catch(() => {}), 4000, 'play-timeout');
        } catch (e) { /* keep going: waitForFrames reports the real state */ }
        await waitForFrames(video, FIRST_FRAME_TIMEOUT_MS);
    }

    function closeCamera() {
        if (stream) {
            stream.getTracks().forEach(t => t.stop());
            stream = null;
        }
    }

    async function describe(video) {
        if (!video || !video.videoWidth) throw new Error('no-frames');
        const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 });
        const results = await faceapi
            .detectAllFaces(video, options)
            .withFaceLandmarks()
            .withFaceDescriptors();
        if (!results.length) throw new Error('no-face');
        if (results.length > 1) throw new Error('multi-face');
        return Array.from(results[0].descriptor);
    }

    function messageFor(err) {
        switch (err && err.message) {
            case 'unsupported':
                return say('This browser cannot open a camera. Try Chrome or Safari over HTTPS.',
                    'المتصفح ده مش قادر يفتح الكاميرا. جرّب Chrome أو Safari على HTTPS.');
            case 'permission':
                return say('Camera permission was refused. Allow the camera from the address bar and try again.',
                    'تم رفض إذن الكاميرا. اسمح بالكاميرا من شريط العنوان وجرّب تاني.');
            case 'no-face':
                return say('No face found. Face the camera in good light and keep your whole face in the frame.',
                    'مفيش وش ظاهر. اتجه للكاميرا في إضاءة كويسة وخلي وشك كله في الكادر.');
            case 'no-camera':
                return say('No camera was found on this device. Use the password instead.',
                    'مفيش كاميرا متاحة على الجهاز ده. استخدم كلمة المرور بدالها.');
            case 'busy':
                return say('The camera is held by another app. Close it and try again, or use the password.',
                    'الكاميرا مشغولة بتطبيق تاني. اقفله وجرّب تاني، أو استخدم كلمة المرور.');
            case 'timeout':
                return say('The browser did not answer the camera request. Try again, or use the password.',
                    'المتصفح مردّش على طلب الكاميرا. جرّب تاني، أو استخدم كلمة المرور.');
            case 'no-frames':
                return say('The camera opened but sent no picture. Close any other app using it and try again, or use the password.',
                    'الكاميرا فتحت بس مش بتبعت صورة. اقفل أي تطبيق تاني بيستخدمها وجرّب تاني، أو استخدم كلمة المرور.');
            case 'multi-face':
                return say('More than one face is in the frame. Only one person should be in front of the camera.',
                    'في أكتر من وش في الكادر. لازم يكون شخص واحد بس قدام الكاميرا.');
            case 'lib':
            case 'models':
                return say('The face models could not be loaded on this device.',
                    'موديلات الوجه مش قادرة تتحمّل على الجهاز ده.');
            case 'offline':
                return say('The server did not answer. Face login needs the account server.',
                    'السيرفر مردّش. دخول الوش محتاج سيرفر الحسابات.');
            case 'not-enrolled':
                return say('No face is enrolled on this account yet. Sign in with your password first, then enrol from your profile.',
                    'مفيش وش مسجّل على الحساب ده. سجّل الدخول بكلمة المرور الأول، وبعدها سجّل وشك من صفحة الملف الشخصي.');
            case 'no-match':
                return say('This face does not match the one enrolled on the account.',
                    'الوش ده مش مطابق للوش المسجّل على الحساب.');
            default:
                return say('Something went wrong. Try again, or sign in with your password.',
                    'حصلت مشكلة. جرّب تاني، أو سجّل الدخول بكلمة المرور.');
        }
    }

    function classifyError(err) {
        if (err && err.code === 'models-timeout') return new Error('models');
        if (err && (err.code === 'timeout' || err.code === 'no-frames')) return new Error(err.code);
        const name = err && (err.name || '');
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return new Error('permission');
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return new Error('no-camera');
        if (name === 'NotReadableError' || name === 'TrackStartError') return new Error('busy');
        return err instanceof Error ? err : new Error('unknown');
    }

    async function postJSON(url, body) {
        let res;
        try {
            res = await fetch(url, {
                method: body === undefined ? 'GET' : 'POST',
                headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
                body: body === undefined ? undefined : JSON.stringify(body),
                credentials: 'same-origin'
            });
        } catch (e) {
            throw new Error('offline');
        }
        let data = null;
        try { data = await res.json(); } catch (e) { data = null; }
        return { status: res.status, ok: res.ok, data };
    }

    /* ------------------------------------------------------------------ */
    /* Modal shell                                                         */
    /* ------------------------------------------------------------------ */
    function buildModal(title, note) {
        const overlay = document.createElement('div');
        overlay.className = 'face-overlay';
        overlay.innerHTML = `
            <div class="face-modal" role="dialog" aria-modal="true" aria-label="${title}">
                <div class="face-modal-head">
                    <h3>${title}</h3>
                    <button type="button" class="face-close" aria-label="${say('Close', 'إغلاق')}">&times;</button>
                </div>
                <div class="face-stage">
                    <video class="face-video" playsinline muted autoplay></video>
                    <div class="face-guide" aria-hidden="true"></div>
                </div>
                <p class="face-status" role="status"></p>
                <p class="face-privacy">${note}</p>
                <div class="face-actions"></div>
            </div>`;
        document.body.appendChild(overlay);
        const close = () => { closeCamera(); overlay.remove(); };
        overlay.querySelector('.face-close').addEventListener('click', close);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        return { overlay, close, video: overlay.querySelector('.face-video'), status: overlay.querySelector('.face-status'), actions: overlay.querySelector('.face-actions') };
    }

    function setStatus(ui, text, kind) {
        ui.status.textContent = text;
        ui.status.className = `face-status${kind ? ' ' + kind : ''}`;
    }

    function button(label, cls) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `btn ${cls || 'btn-secondary'} btn-sm`;
        b.textContent = label;
        return b;
    }

    /* ------------------------------------------------------------------ */
    /* Enrolment (profile page, signed in)                                 */
    /* ------------------------------------------------------------------ */
    async function openEnrol() {
        const ui = buildModal(
            say('Enrol your face', 'تسجيل الوش'),
            say('The image is processed on this device and never uploaded. This is a demo convenience layer, not a security guarantee.',
                'الصورة بتتعالج على الجهاز ومش بتترفع. دي نسخة تجريبية للتسهيل، ومش ضمان أمني.')
        );
        setStatus(ui, say('Starting the camera…', 'جارٍ تشغيل الكاميرا…'));

        const cancel = button(say('Cancel', 'إلغاء'), 'btn-ghost');
        cancel.addEventListener('click', ui.close);
        ui.actions.appendChild(cancel);

        try {
            await withTimeout(loadModels((s) => setStatus(ui, s)), 25000, 'models-timeout');
            await openCamera(ui.video);
            setStatus(ui, say('Put your whole face inside the frame, then capture.', 'خلّي وشك كله جوه الإطار وبعدين اضغط التقط.'));
        } catch (e) {
            setStatus(ui, messageFor(classifyError(e)), 'error');
            return;
        }

        const capture = button(say('Capture and save', 'التقط واحفظ'), 'btn-primary');
        capture.addEventListener('click', async () => {
            capture.disabled = true;
            try {
                setStatus(ui, say('Reading your face…', 'جارٍ قراءة الوش…'));
                const descriptors = [];
                for (let i = 0; i < SAMPLES; i++) {
                    descriptors.push(await describe(ui.video));
                    setStatus(ui, say(`Sample ${i + 1} of ${SAMPLES}…`, `العينة ${i + 1} من ${SAMPLES}…`));
                    await new Promise(r => setTimeout(r, 350));
                }
                const avg = descriptors[0].map((_, i) => descriptors.reduce((s, d) => s + d[i], 0) / descriptors.length);
                const { status } = await postJSON('/api/auth/face', { descriptor: avg });
                if (status === 404) {
                    setStatus(ui, say('Face enrolment is not available on this server yet.', 'تسجيل الوش مش متاح على السيرفر ده لسه.'), 'error');
                } else if (status >= 400) {
                    setStatus(ui, say('The server refused the enrolment. Sign in again and retry.', 'السيرفر رفض التسجيل. سجّل الدخول تاني وجرّب.'), 'error');
                } else {
                    setStatus(ui, say('Saved. You can now sign in with your face.', 'تم الحفظ. تقدر تدخل بوشك من دلوقتي.'), 'success');
                    ui.actions.innerHTML = '';
                    const done = button(say('Done', 'تم'), 'btn-primary');
                    done.addEventListener('click', () => { ui.close(); location.reload(); });
                    ui.actions.appendChild(done);
                }
            } catch (e) {
                setStatus(ui, messageFor(classifyError(e)), 'error');
            } finally {
                capture.disabled = false;
            }
        });
        ui.actions.appendChild(capture);
    }

    /* ------------------------------------------------------------------ */
    /* Face login (login page, signed out)                                 */
    /* ------------------------------------------------------------------ */
    async function openLogin() {
        const ui = buildModal(
            say('Sign in with your face', 'الدخول بالوش'),
            say('The image is processed on this device and never uploaded. This is a demo convenience layer, not a security guarantee.',
                'الصورة بتتعالج على الجهاز ومش بتترفع. دي نسخة تجريبية للتسهيل، ومش ضمان أمني.')
        );
        setStatus(ui, say('Starting the camera…', 'جارٍ تشغيل الكاميرا…'));

        const cancel = button(say('Cancel', 'إلغاء'), 'btn-ghost');
        cancel.addEventListener('click', ui.close);
        ui.actions.appendChild(cancel);

        try {
            await withTimeout(loadModels((s) => setStatus(ui, s)), 25000, 'models-timeout');
            await openCamera(ui.video);
            setStatus(ui, say('Look straight at the camera, then sign in.', 'بص للكاميرا على طول وبعدين اضغط دخول.'));
        } catch (e) {
            setStatus(ui, messageFor(classifyError(e)), 'error');
            return;
        }

        const signIn = button(say('Sign in with this face', 'دخول بالوش ده'), 'btn-primary');
        signIn.addEventListener('click', async () => {
            signIn.disabled = true;
            try {
                setStatus(ui, say('Checking your face…', 'جارٍ التحقق من الوش…'));
                const descriptor = await describe(ui.video);
                const { status, data } = await postJSON('/api/auth/face/login', { descriptor });
                if (status === 404) {
                    setStatus(ui, say('Face login is not available on this server yet.', 'الدخول بالوش مش متاح على السيرفر ده لسه.'), 'error');
                } else if (status === 401 || (data && data.ok === false)) {
                    setStatus(ui, messageFor(new Error('no-match')), 'error');
                } else if (!data || data.ok !== true) {
                    setStatus(ui, messageFor(new Error('unknown')), 'error');
                } else {
                    setStatus(ui, say('Welcome back. Signing you in…', 'أهلًا بعودتك. بنسجّل دخولك…'), 'success');
                    closeCamera();
                    setTimeout(() => { window.location.href = (data && data.redirect) || '/dashboard'; }, 500);
                }
            } catch (e) {
                setStatus(ui, messageFor(classifyError(e)), 'error');
            } finally {
                signIn.disabled = false;
            }
        });
        ui.actions.appendChild(signIn);
    }

    /* ------------------------------------------------------------------ */
    /* Mounting                                                            */
    /* ------------------------------------------------------------------ */
    function faceButton(label, onClick, extraClass) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `btn btn-secondary face-btn ${extraClass || ''}`.trim();
        b.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M8.5 14.5c1 1.2 2.2 1.8 3.5 1.8s2.5-.6 3.5-1.8"/></svg>
            <span>${label}</span>`;
        b.addEventListener('click', onClick);
        return b;
    }

    async function mountLogin() {
        if (!/^\/(login)?$/.test(location.pathname)) return;
        const slot = document.getElementById('faceAuthSlot');
        const card = document.querySelector('.auth-card');
        if (!slot && !card) return;

        // Only offer the button when the server actually knows about a face.
        let enrolled = false;
        try {
            const { status, data } = await postJSON('/api/auth/face', undefined);
            if (status === 404) return;                       // feature not on this server
            if (status === 200 && data && typeof data.enrolled === 'boolean') {
                enrolled = data.enrolled;
            } else {
                // Endpoint exists but answered with a redirect or HTML: offer the
                // button anyway and let the match endpoint decide.
                enrolled = true;
            }
        } catch (e) {
            return; // no account server: stay silent, password still works
        }
        if (!enrolled) return;

        const target = slot || card;
        const wrap = document.createElement('div');
        wrap.className = 'face-login-block';
        wrap.appendChild(faceButton(say('Sign in with your face', 'الدخول بالوش'), openLogin));
        const hint = document.createElement('p');
        hint.className = 'face-hint';
        hint.textContent = say('Optional. Your password still works.', 'اختياري. كلمة المرور لسه شغالة.');
        wrap.appendChild(hint);
        target.appendChild(wrap);
    }

    function mountEnrol() {
        const slot = document.getElementById('faceEnrollSlot');
        if (!slot) return;
        const wrap = document.createElement('div');
        wrap.className = 'face-enrol-block';
        const btn = faceButton(say('Enrol face for quick sign-in', 'سجّل وشك للدخول السريع'), openEnrol, 'btn-violet');
        wrap.appendChild(btn);
        const note = document.createElement('p');
        note.className = 'face-hint';
        note.textContent = say('Demo only, and not a security guarantee. The image is processed on this device and never uploaded.',
            'نسخة تجريبية، ومش ضمان أمني. الصورة بتتعالج على الجهاز ومش بتترفع.');
        wrap.appendChild(note);
        slot.appendChild(wrap);

        postJSON('/api/auth/face', undefined).then(({ status, data }) => {
            if (status === 200 && data && data.enrolled) {
                btn.querySelector('span').textContent = say('Update your enrolled face', 'حدّث الوش المسجّل');
            }
        }).catch(() => {});
    }

    SB.faceAuth = { openLogin, openEnrol, threshold: MATCH_THRESHOLD };

    document.addEventListener('DOMContentLoaded', () => {
        mountLogin();
        mountEnrol();
    });
})();
