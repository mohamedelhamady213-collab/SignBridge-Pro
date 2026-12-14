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

            const account = Store.findAccount(email.value.trim());
            if (!account) {
                btn.classList.remove('is-loading');
                btn.textContent = 'Sign In';
                SB.toast('No local account found for this email. Try registering first, or continue as guest.', 'warning', 4200);
                return;
            }
            if (account.password && account.password !== pw.value) {
                btn.classList.remove('is-loading');
                btn.textContent = 'Sign In';
                SB.toast('Incorrect password for this local account.', 'error', 3600);
                return;
            }
            Store.login({ name: account.name, email: account.email });
            btn.classList.remove('is-loading');
            btn.textContent = 'Signed in ✓';
            SB.toast(`Welcome back, ${account.name.split(' ')[0]}!`, 'success');
            setTimeout(() => window.location.href = '/dashboard', 700);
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

            const res = Store.register(name.value.trim(), email.value.trim(), pw.value);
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
    const forgotForm = document.getElementById('forgotForm');
    if (forgotForm) {
        const emailInput = document.getElementById('forgotEmail');
        const resetFields = document.getElementById('resetFields');
        const submitBtn = document.getElementById('forgotSubmit');
        let stage = 0;
        forgotForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const errEl = document.getElementById('forgotEmailError');
            if (stage === 0) {
                if (!EMAIL_RE.test(emailInput.value.trim())) { setError(emailInput, errEl, true); return; }
                setError(emailInput, errEl, false);
                submitBtn.classList.add('is-loading');
                submitBtn.textContent = 'Checking…';
                await new Promise(r => setTimeout(r, 700));
                submitBtn.classList.remove('is-loading');
                const account = Store.findAccount(emailInput.value.trim());
                if (account) {
                    // Local demo reset: reveal password fields
                    stage = 1;
                    resetFields.style.display = '';
                    submitBtn.textContent = 'Reset local password';
                    SB.toast('Local account found — set a new password below (demo reset, no email is sent).', 'info', 4500);
                } else {
                    submitBtn.textContent = 'Send reset link';
                    SB.toast('No local account for this email. A real reset needs an email service in the backend — you can register instead.', 'warning', 5000);
                }
            } else {
                const newPw = document.getElementById('newPassword');
                if (newPw.value.length < 8) { setError(newPw, document.getElementById('newPasswordError'), true); return; }
                setError(newPw, document.getElementById('newPasswordError'), false);
                const accounts = JSON.parse(localStorage.getItem('signbridge.pro.accounts') || '[]');
                const acc = accounts.find(a => a.email.toLowerCase() === emailInput.value.trim().toLowerCase());
                if (acc) { acc.password = newPw.value; localStorage.setItem('signbridge.pro.accounts', JSON.stringify(accounts)); }
                SB.toast('Local demo password updated. You can sign in now.', 'success');
                setTimeout(() => window.location.href = '/login', 900);
            }
        });
    }
});
