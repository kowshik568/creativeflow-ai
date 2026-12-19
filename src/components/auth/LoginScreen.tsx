import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { BrandMark } from '../ui/BrandMark';

interface LoginScreenProps {
  setupRequired: boolean;
  isSubmitting: boolean;
  error: string | null;
  onClearError: () => void;
  onLogin: (email: string, password: string) => Promise<boolean>;
  onRegister: (email: string, password: string, name?: string) => Promise<boolean>;
  onSetup: (email: string, password: string, name?: string) => Promise<boolean>;
}

export function LoginScreen({
  setupRequired,
  isSubmitting,
  error,
  onClearError,
  onLogin,
  onRegister,
  onSetup,
}: LoginScreenProps) {
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const isCreatingAccount = setupRequired || authTab === 'signup';

  const handleTabChange = (nextTab: 'signin' | 'signup') => {
    if (nextTab === authTab) return;
    onClearError();
    setAuthTab(nextTab);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (setupRequired) {
      await onSetup(email, password, name.trim() || undefined);
    } else if (authTab === 'signup') {
      await onRegister(email, password, name.trim() || undefined);
    } else {
      await onLogin(email, password);
    }
  };

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-y-auto bg-[#09090B] px-4 py-10 text-[#F4F4F5] space-starfield space-celestial-grid">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 space-horizon-glow"
      />

      <main className="relative z-10 w-full max-w-[420px]">
        {/* Brand Header */}
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.08] bg-[#111114] shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
            <BrandMark size={28} />
          </div>
          <p className="text-[12px] font-semibold tracking-[0.14em] text-[#E4E4E7]">
            CREATIVEFLOW
          </p>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-[#F4F4F5]">
            {setupRequired
              ? 'Initialize studio access'
              : authTab === 'signup'
                ? 'Create your studio account'
                : 'Sign in to CREATIVEFLOW'}
          </h1>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
            {setupRequired
              ? 'Create the first evaluator session account to protect all AI generation and media endpoints.'
              : authTab === 'signup'
                ? 'Set up a creator account in seconds to generate images and videos powered by fal.ai.'
                : 'Sign in with your studio credentials or create a new account to access AI creative workflows.'}
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-xl border border-white/[0.08] bg-[#111114]/95 p-6 shadow-[0_24px_72px_rgba(0,0,0,0.7)] backdrop-blur-xl">
          {!setupRequired && (
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="mb-5 grid grid-cols-2 rounded-full border border-white/[0.08] bg-[#09090B] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'signin'}
                onClick={() => handleTabChange('signin')}
                className={`rounded-full py-1.5 text-xs font-medium transition-colors duration-150 ${
                  authTab === 'signin'
                    ? 'bg-white/[0.1] text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'signup'}
                onClick={() => handleTabChange('signup')}
                className={`rounded-full py-1.5 text-xs font-medium transition-colors duration-150 ${
                  authTab === 'signup'
                    ? 'bg-white/[0.1] text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Sign up
              </button>
            </div>
          )}

          {setupRequired && (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-3 py-2.5 text-[11.5px] leading-relaxed text-[#E4E4E7]">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
              <span>
                Environment credentials (<span className="font-mono">EVALUATOR_EMAIL</span> /{' '}
                <span className="font-mono">EVALUATOR_PASSWORD</span>) are not set. Initializing here locks access to your account until server restart.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-lg border border-[#F07878]/35 bg-[#F07878]/10 px-3 py-2.5 text-xs leading-relaxed text-[#F7BDBD]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F07878]" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {isCreatingAccount && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="mb-1.5 block text-xs font-medium text-[#E4E4E7]"
                >
                  Display name <span className="text-[#71717A]">(optional)</span>
                </label>
                <input
                  id="auth-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => {
                    onClearError();
                    setName(e.target.value);
                  }}
                  placeholder={setupRequired ? 'Studio Evaluator' : 'Your name'}
                  className="w-full rounded-lg border border-white/[0.08] bg-[#09090B] px-3 py-2.5 text-sm text-[#F4F4F5] placeholder-[#71717A] transition-colors duration-150 hover:border-white/[0.16] focus:border-[#3B82F6] focus:outline-none focus:ring-1 focus:ring-[#3B82F6]/40"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium text-[#E4E4E7]"
              >
                Email address
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  onClearError();
                  setEmail(e.target.value);
                }}
                placeholder={
                  authTab === 'signup' && !setupRequired
                    ? 'you@studio.dev'
                    : 'evaluator@studio.dev'
                }
                className="w-full rounded-lg border border-white/[0.08] bg-[#09090B] px-3 py-2.5 text-sm text-[#F4F4F5] placeholder-[#71717A] transition-colors duration-150 hover:border-white/[0.16] focus:border-[#3B82F6] focus:outline-none focus:ring-1 focus:ring-[#3B82F6]/40"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-medium text-[#E4E4E7]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={isCreatingAccount ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => {
                    onClearError();
                    setPassword(e.target.value);
                  }}
                  placeholder={
                    isCreatingAccount
                      ? 'Minimum 8 characters'
                      : 'Enter studio password'
                  }
                  className="w-full rounded-lg border border-white/[0.08] bg-[#09090B] py-2.5 pl-3 pr-10 text-sm text-[#F4F4F5] placeholder-[#71717A] transition-colors duration-150 hover:border-white/[0.16] focus:border-[#3B82F6] focus:outline-none focus:ring-1 focus:ring-[#3B82F6]/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#71717A] hover:text-[#F4F4F5] transition-colors duration-150"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {isCreatingAccount && (
                <p className="mt-1.5 text-[11px] text-[#71717A]">
                  Use at least 8 characters. Hashed securely on the server.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !email.trim() || !password}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#2563EB] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111114] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {setupRequired
                      ? 'Initializing session…'
                      : authTab === 'signup'
                        ? 'Creating account…'
                        : 'Signing in…'}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {setupRequired || authTab === 'signup'
                      ? 'Create account & enter studio'
                      : 'Sign in'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <div className="mt-4 flex items-center justify-center gap-2 text-center text-[11px] text-[#71717A]">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#5CC99A]" />
          <span>
            Signed HTTP-only session cookies protect all AI and media API routes.
          </span>
        </div>
      </main>
    </div>
  );
}
