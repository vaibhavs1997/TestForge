import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../components/ui/Card';
import { LoginForm } from '../../auth/components/LoginForm';
import { RegisterForm } from '../../auth/components/RegisterForm';
import { authStore } from '../../../store/authStore';

export type LandingAuthMode = 'login' | 'register';

export type LandingAuthModalProps = {
  mode: LandingAuthMode;
  sessionExpired?: boolean;
  redirectTo?: string;
  onClose: () => void;
  onSwitchMode: (mode: LandingAuthMode) => void;
};

export const LandingAuthModal: React.FC<LandingAuthModalProps> = ({
  mode,
  sessionExpired,
  redirectTo,
  onClose,
  onSwitchMode,
}) => {
  const loginRequired = authStore((s) => s.loginRequired);
  const isHydrated = authStore((s) => s.isHydrated);
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? redirectTo ?? '/projects';

  const dialogRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () => Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
    ) ?? []).filter(element => element.getClientRects().length > 0);
    focusable()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.key === 'Tab') {
        const items = focusable(), first = items[0], last = items[items.length - 1];
        if (!first) { e.preventDefault(); return; }
        if (e.shiftKey && (document.activeElement === first || !dialogRef.current?.contains(document.activeElement))) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      previousFocus?.focus();
    };
  }, [onClose]);

  const title = mode === 'login' ? 'Sign in' : 'Create your account';
  const subtitle =
    mode === 'login'
      ? 'Access your organization\'s projects and test data.'
      : 'Set up your organization. All projects and data stay isolated to your team.';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="landing-auth-title"
      onClick={onClose}
    >
      <Card
        className="landing-auth-modal landing-surface flex max-h-[90vh] w-full max-w-md flex-col border text-text shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <CardHeader className="shrink-0 border-b border-white/[0.06] pb-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle id="landing-auth-title" className="text-xl text-text">
                {title}
              </CardTitle>
              <CardDescription className="mt-1 text-text-secondary">{subtitle}</CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-8 shrink-0 p-0 text-text-secondary hover:text-primary"
              onClick={onClose}
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-6 scrollbar-none">
          {!isHydrated || loginRequired === null ? (
            <p className="text-center text-sm text-text-secondary">Loading…</p>
          ) : !loginRequired ? (
            <div className="space-y-4 text-sm text-text-secondary">
              <p>
                This workspace is available without an account. For account-based access, configure{' '}
                <code className="text-xs text-primary">MONGODB_URI</code> and{' '}
                <code className="text-xs text-primary">TESTFORGE_JWT_SECRET</code> on the backend to
                enable enterprise accounts.
              </p>
              <Link
                to="/projects"
                className="landing-primary-action inline-flex h-10 w-full items-center justify-center rounded-lg text-sm font-medium text-white"
                onClick={onClose}
              >
                Continue to projects
              </Link>
            </div>
          ) : mode === 'login' ? (
            <LoginForm
              redirectTo={from}
              sessionExpired={sessionExpired}
              onSuccess={onClose}
              onSwitchToRegister={() => onSwitchMode('register')}
              footerClassName="text-text-secondary"
            />
          ) : (
            <RegisterForm
              redirectTo={from}
              onSuccess={onClose}
              onSwitchToLogin={() => onSwitchMode('login')}
              footerClassName="text-text-secondary"
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default LandingAuthModal;
