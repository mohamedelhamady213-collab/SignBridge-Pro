/**
 * SignBridge Pro — Auth pages (login / register / forgot password)
 * Client-side demo authentication, clearly labeled as local-only.
 * The backend has no account server; these flows validate and store
 * accounts in the browser via SBStore.
 */
document.addEventListener('DOMContentLoaded', function () {
    const SB = window.SB, Store = window.SBStore;
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    function setError(input, errEl, show) {
        input.classList.toggle('is-invalid', show);
        errEl.classList.toggle('visible', show);
    }
    function bindShowHide(btnId, inputId) {
        const btn = document.getElementById(btnId);
        const input = document.getElementById(inputId);
        if (!btn || !input) return;
        btn.addEventListener('click', () => {
            input.type = input.type === 'password' ? 'text' : 'password';
        });
    }

    /* ---- LOGIN ---- */
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        bindShowHide('toggleLoginPw', 'loginPassword');
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('loginEmail');
            const pw = document.getElementById('loginPassword');
            const emailErr = document.getElementById('loginEmailError');
            const pwErr = document.getElementById('loginPasswordError');
            let ok = true;
            if (!EMAIL_RE.test(email.value.trim())) { setError(email, emailErr, true); ok = false; } else setError(email, emailErr, false);
            if (pw.value.length < 6) { setError(pw, pwErr, true); ok = false; } else setError(pw, pwErr, false);
            if (!ok) return;

            const btn = document.getElementById('loginSubmit');
            btn.classList.add('is-loading');
            btn.textContent = 'Signing in…';
            await new Promise(r => setTimeout(r, 700)); // simulated network delay for the demo experience

            try {
                const res = await fetch('/api/auth/login', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: email.value.trim(), password: pw.value })
                });
                const data = await res.json();
                btn.classList.remove('is-loading');
                btn.textContent = 'Sign In';
                if (!data.ok) {
                    SB.toast('Email or password is incorrect.', 'error', 3600);
                    return;
                }
                Store.login({ name: data.user.name, email: data.user.email });
                btn.textContent = 'Signed in ✓';
                SB.toast(`Welcome back, ${data.user.name.split(' ')[0]}!`, 'success');
                const next = new URLSearchParams(window.location.search).get('next') || '/dashboard';
                setTimeout(() => window.location.href = next, 500);
            } catch (err) {
                btn.classList.remove('is-loading');
                btn.textContent = 'Sign In';
                SB.toast('Could not reach the server. Try again.', 'error', 3600);
            }
        });
    }

    /* ---- REGISTER ---- */
    const registerForm = document.getElementById('registerForm');
    if (registerForm) {
        bindShowHide('toggleRegPw', 'regPassword');
        const pw = document.getElementById('regPassword');
        const segs = [1, 2, 3, 4].map(n => document.getElementById('seg' + n));
        const label = document.getElementById('pwStrengthLabel');
        pw.addEventListener('input', () => {
            const v = pw.value;
            let score = 0;
            if (v.length >= 8) score++;
            if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
            if (/\d/.test(v)) score++;
            if (/[^A-Za-z0-9]/.test(v)) score++;
            segs.forEach((s, i) => {
                s.className = 'seg' + (i < score ? [' on-weak', ' on-mid', ' on-strong', ' on-strong'][Math.max(score - 1, 0)] : '');
            });
            label.textContent = ['Weak', 'Fair', 'Good', 'Strong'][Math.max(score - 1, 0)] || 'Strength';
        });

        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('regName');
            const email = document.getElementById('regEmail');
            const confirm = document.getElementById('regConfirm');
            const terms = document.getElementById('regTerms');
            let ok = true;
            if (name.value.trim().length < 2) { setError(name, document.getElementById('regNameError'), true); ok = false; } else setError(name, document.getElementById('regNameError'), false);
            if (!EMAIL_RE.test(email.value.trim())) { setError(email, document.getElementById('regEmailError'), true); ok = false; } else setError(email, document.getElementById('regEmailError'), false);
            if (pw.value.length < 8) { setError(pw, document.getElementById('regPasswordError'), true); ok = false; } else setError(pw, document.getElementById('regPasswordError'), false);
            if (confirm.value !== pw.value || !confirm.value) { setError(confirm, document.getElementById('regConfirmError'), true); ok = false; } else setError(confirm, document.getElementById('regConfirmError'), false);
            if (!terms.checked) { document.getElementById('regTermsError').classList.add('visible'); ok = false; } else document.getElementById('regTermsError').classList.remove('visible');
            if (!ok) return;

            const btn = document.getElementById('registerSubmit');
            btn.classList.add('is-loading');
            btn.textContent = 'Creating account…';
            await new Promise(r => setTimeout(r, 700));

            let res;
            try {
                const r = await fetch('/api/auth/register', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: name.value.trim(), email: email.value.trim(), password: pw.value })
                });
                const data = await r.json();
                res = data.ok ? { ok: true, account: data.user } : { ok: false, error: 'Could not create the account. Check the details and try again.' };
            } catch (e) {
                res = { ok: false, error: 'Could not reach the server. Try again.' };
            }
            btn.classList.remove('is-loading');
            if (!res.ok) {
                btn.textContent = 'Create Account';
                SB.toast(res.error, 'error', 4200);
                return;
            }
            Store.login({ name: name.value.trim(), email: email.value.trim() });
            btn.textContent = 'Account created ✓';
            SB.toast('Account created locally — welcome to SignBridge Pro!', 'success');
            setTimeout(() => window.location.href = '/onboarding', 800);
        });
    }

    /* ---- FORGOT PASSWORD ---- */
});
