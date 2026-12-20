import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { api, ApiError, setAuthToken } from '../lib/api';
import type { AuthUser } from '../types/domain';
import { SakuraMark } from './SakuraMark';

interface LoginScreenProps {
  needsSetup: boolean;
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginScreen({ needsSetup, onAuthenticated }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid owner email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    if (needsSetup) {
      if (password.length < 8) {
        setError('Please choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = needsSetup
        ? await api.setupOwner(trimmedEmail, password)
        : await api.login(trimmedEmail, password);
      setAuthToken(response.token);
      onAuthenticated(response.user);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to sign in right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-sakura-canvas lg:grid lg:grid-cols-12 lg:items-stretch">
      {/* Left calm Sakura visual panel on desktop */}
      <div className="relative hidden overflow-hidden bg-sakura-blush lg:col-span-5 lg:block">
        {!imgFailed ? (
          <img
            src="/src/assets/images/sakura_login_branch_1797609028936.jpg"
            alt="Delicate cherry blossom branch against warm off-white plaster"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-sakura-petal via-sakura-blush to-sakura-surface">
            <SakuraMark className="h-24 w-24 opacity-80" />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1F1C1D]/75 via-[#1F1C1D]/35 to-transparent p-10 text-white">
          <p className="font-display text-2xl font-medium leading-snug">
            Quiet clarity for your studio finances.
          </p>
          <p className="mt-2 text-sm text-white/85">
            Sakura Design Agency · Karachi, Pakistan · PKR
          </p>
        </div>
      </div>

      {/* Right Login / First-Run Setup Form */}
      <div className="flex min-h-screen flex-col justify-between px-6 py-10 sm:px-12 lg:col-span-7 lg:px-20 lg:py-14">
        <div className="flex items-center gap-2.5">
          <SakuraMark className="h-7 w-7" />
          <span className="font-display text-xl font-medium tracking-tight text-sakura-ink whitespace-nowrap">
            Sakura Design Agency
          </span>
        </div>

        <div className="mx-auto my-12 w-full max-w-md">
          <div className="mb-8">
            <p className="text-xs font-medium text-sakura-muted">
              Private Owner Workspace · Karachi, Pakistan
            </p>
            <h1 className="mt-2 font-display text-3xl font-medium tracking-tight text-sakura-ink">
              {needsSetup ? 'Set up your owner account' : 'Sign in to Sakura'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-sakura-muted">
              {needsSetup
                ? 'Create your private owner email and password to protect your services, sales history, and revenue reports. Your password is encrypted before saving.'
                : 'Enter your authorised owner credentials to manage services, record sales, and view revenue reports.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="owner-email" className="block text-sm font-medium text-sakura-ink">
                Owner Email
              </label>
              <input
                id="owner-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@sakuradesign.pk"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3.5 py-2.5 text-sm text-sakura-ink placeholder:text-sakura-muted/65"
              />
            </div>

            <div>
              <label htmlFor="owner-password" className="block text-sm font-medium text-sakura-ink">
                {needsSetup ? 'Create Password' : 'Password'}
              </label>
              <div className="relative mt-1.5">
                <input
                  id="owner-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={needsSetup ? 'Minimum 8 characters' : 'Enter your password'}
                  className="min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface py-2.5 pl-3.5 pr-11 text-sm text-sakura-ink placeholder:text-sakura-muted/65"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-sakura-muted hover:bg-sakura-blush hover:text-sakura-ink"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div>
                <label
                  htmlFor="owner-password-confirm"
                  className="block text-sm font-medium text-sakura-ink"
                >
                  Confirm Password
                </label>
                <input
                  id="owner-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3.5 py-2.5 text-sm text-sakura-ink placeholder:text-sakura-muted/65"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-sakura-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sakura-accent-hover disabled:opacity-60"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {submitting
                ? needsSetup
                  ? 'Creating Owner Account…'
                  : 'Signing In…'
                : needsSetup
                  ? 'Create Owner Account'
                  : 'Sign In'}
            </button>
          </form>
        </div>

        <p className="text-xs text-sakura-muted">
          Authorised access only · Timezone: Asia/Karachi · Currency: PKR
        </p>
      </div>
    </div>
  );
}
