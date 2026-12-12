import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiFetch } from '../api/client.js';
import BrandLogo from '../components/BrandLogo.jsx';
import { ErrorBanner, InlineError } from '../components/UiPrimitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';

/** S1: Welcome & Login */
export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-slate-200">
        <div className="mb-3">
          <BrandLogo />
        </div>
        <h1 className="text-xl font-bold text-slate-900">{strings.auth.loginTitle}</h1>
        <p className="mt-1 text-sm text-slate-600">{strings.auth.loginSub}</p>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <ErrorBanner message={error} />
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1">
              {strings.auth.email}
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1">
              {strings.auth.password}
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Signing in…' : strings.auth.signIn}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-600">
          New to your community?{' '}
          <Link to="/register" className="font-semibold text-emerald-700 hover:underline">
            {strings.auth.createAccount}
          </Link>
        </p>
      </div>
    </div>
  );
}

/** S2: Register & Verify Email */
export function RegisterPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [resentMsg, setResentMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const reg = await apiFetch('/auth/register', {
        method: 'POST',
        body: { name, email, password },
        retry: false,
      });
      if (reg?.verified) {
        await login(email, password);
        navigate('/profile');
      } else {
        setStep('verify');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setResentMsg('');
    setBusy(true);
    try {
      await apiFetch('/auth/verify', {
        method: 'POST',
        body: { email, code },
        retry: false,
      });
      await login(email, password);
      navigate('/profile');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setResentMsg('');
    try {
      await apiFetch('/auth/resend', { method: 'POST', body: { email }, retry: false });
      setResentMsg('Verification code resent.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-slate-200">
        <div className="mb-3">
          <BrandLogo />
        </div>
        {step === 'register' ? (
          <>
            <h1 className="text-xl font-bold text-slate-900">{strings.auth.createAccount}</h1>
            <form onSubmit={handleRegister} className="mt-4 space-y-3.5">
              <ErrorBanner message={error} />
              <div>
                <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1">
                  {strings.auth.name}
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1">
                  {strings.auth.email}
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <p className="mt-1 text-xs text-slate-500">{strings.auth.emailHint}</p>
              </div>
              <div>
                <label htmlFor="reg-pw" className="block text-xs font-medium text-slate-700 mb-1">
                  {strings.auth.password}
                </label>
                <input
                  id="reg-pw"
                  type="password"
                  required
                  minLength={8}
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {password && password.length < 8 && (
                  <InlineError message="At least 8 characters required." />
                )}
              </div>
              <div>
                <label htmlFor="reg-confirm" className="block text-xs font-medium text-slate-700 mb-1">
                  {strings.auth.confirmPassword}
                </label>
                <input
                  id="reg-confirm"
                  type="password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Creating…' : strings.auth.createAccount}
              </button>
            </form>
            <p className="mt-4 text-center text-xs text-slate-600">
              {strings.auth.haveAccount}{' '}
              <Link to="/login" className="font-semibold text-emerald-700 hover:underline">
                {strings.auth.signIn}
              </Link>
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-slate-900">{strings.auth.checkEmailTitle}</h1>
            <p className="mt-1 text-sm text-slate-600">Enter the 6-digit code sent to {email}.</p>
            <form onSubmit={handleVerify} className="mt-4 space-y-4">
              <ErrorBanner message={error} />
              {resentMsg && <p className="text-xs font-medium text-emerald-800">{resentMsg}</p>}
              <div>
                <label htmlFor="verify-code" className="block text-xs font-medium text-slate-700 mb-1">
                  {strings.auth.verifyCodeLabel}
                </label>
                <input
                  id="verify-code"
                  type="text"
                  required
                  maxLength={6}
                  minLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center tracking-widest text-lg font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {strings.auth.verifyBtn}
              </button>
              <button
                type="button"
                onClick={handleResend}
                className="w-full text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
              >
                {strings.auth.resendBtn}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
