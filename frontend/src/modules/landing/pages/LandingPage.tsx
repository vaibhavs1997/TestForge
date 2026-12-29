import React, { useEffect, useCallback } from 'react';

import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { LandingBackground } from '../components/LandingBackground';

import { LandingNav } from '../components/LandingNav';

import { HeroSection } from '../components/HeroSection';

import { LandingFeatures } from '../components/LandingFeatures';
import { LandingOverviewSections } from '../components/LandingOverviewSections';
import { authStore } from '../../../store/authStore';

import { getLandingCtaPaths } from '../utils/landingCta';

import { LandingAuthProvider, type LandingAuthMode } from '../context/LandingAuthContext';

import { useLandingAuth } from '../context/LandingAuthContext';



function LandingCtaButton() {

  const user = authStore((s) => s.user);
  const cta = getLandingCtaPaths(user);
  const { openRegister } = useLandingAuth();



  if (cta.signedIn) {

    return (

      <Link

        to={cta.primary}

        className="landing-primary-action mt-8 inline-flex rounded-2xl px-8 py-3.5 text-sm font-semibold text-white"
      >

        {cta.primaryLabel}

      </Link>

    );

  }



  return (

    <button

      type="button"

      onClick={openRegister}

      className="landing-primary-action mt-8 inline-flex rounded-2xl px-8 py-3.5 text-sm font-semibold text-white"
    >

      Create free account

    </button>

  );

}



export const LandingPage: React.FC = () => {

  const user = authStore((s) => s.user);
  const [searchParams, setSearchParams] = useSearchParams();

  const location = useLocation();
  const navigate = useNavigate();
  const authParam = searchParams.get('auth');

  const sessionExpired = searchParams.get('expired') === '1';

  const authMode: LandingAuthMode | null =

    authParam === 'login' || authParam === 'register' ? authParam : null;



  const setAuthMode = useCallback(

    (mode: LandingAuthMode | null) => {

      setSearchParams(

        (prev) => {

          const next = new URLSearchParams(prev);

          if (mode) {

            next.set('auth', mode);

          } else {

            next.delete('auth');

            next.delete('expired');

          }

          return next;

        },

        { replace: true, state: location.state },

      );

    },

    [setSearchParams, location.state],

  );



  useEffect(() => {

    document.documentElement.classList.add('dark');

    return () => {

      // Leave theme as user preference when navigating to app

    };

  }, []);



  useEffect(() => {
    if (user && authMode) {
      setAuthMode(null);
    }
  }, [user, authMode, setAuthMode]);

  useEffect(() => {
    if (user) {
      navigate('/projects', { replace: true });
    }
  }, [user, navigate]);

  return (

    <LandingAuthProvider

      authMode={user ? null : authMode}

      sessionExpired={sessionExpired}

      onAuthModeChange={setAuthMode}

    >

      <div className="relative min-h-screen bg-background text-text antialiased">
        <LandingBackground />

        <LandingNav />

        <main>

          <HeroSection />

          <LandingFeatures />

          <LandingOverviewSections />
          {false && <section className="relative z-10 border-t border-border py-20">
            <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">

              <h2 className="text-2xl font-semibold text-text sm:text-3xl">
                Ready to engineer quality with AI?

              </h2>

              <p className="mt-4 text-text-secondary">
                Import your APIs, let TestForge build the strategy, and run validations in minutes.
              </p>

              <LandingCtaButton />

            </div>

          </section>}
        </main>

        <div className="relative z-10 border-t border-border px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-stretch">
        <section className="lg:col-start-2">
          <div className="landing-surface mx-auto h-full rounded-3xl border border-border p-6 shadow-glass sm:p-7">
            <h2 className="text-2xl font-semibold text-text">Ready to test your APIs?</h2>
            <p className="mt-3 text-sm leading-6 text-text-secondary">
              Open a workspace to import contracts, plan tests and review execution results.
            </p>
            <LandingCtaButton />
          </div>
        </section>

        <footer className="relative z-10 h-full rounded-3xl border border-border bg-background/50 px-6 py-7 shadow-glass sm:px-7 sm:py-8 lg:col-start-1 lg:row-start-1">
          <div className="mx-auto grid max-w-7xl gap-6 md:grid-cols-2">
            <div>
              <Link to="/" className="text-xl font-semibold text-text">TestForge</Link>
              <p className="mt-3 max-w-xs text-sm leading-6 text-text-secondary">AI-powered API quality engineering for teams building reliable digital experiences.</p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-3 py-1.5 text-xs text-text-secondary"><span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" /> API quality workspace</div>
            </div>
            <div><h3 className="text-sm font-semibold text-text">Product</h3><nav className="mt-4 flex flex-col gap-3 text-sm text-text-secondary"><a href="#features" className="transition-colors hover:text-primary">Features</a><a href="#solutions" className="transition-colors hover:text-primary">Solutions</a><a href="#pricing" className="transition-colors hover:text-primary">Pricing</a></nav></div>
            <div><h3 className="text-sm font-semibold text-text">Resources</h3><nav className="mt-4 flex flex-col gap-3 text-sm text-text-secondary"><a href="#docs" className="transition-colors hover:text-primary">Guide</a><a href="#blog" className="transition-colors hover:text-primary">Insights</a></nav></div>
            <div><h3 className="text-sm font-semibold text-text">Company</h3><nav className="mt-4 flex flex-col gap-3 text-sm text-text-secondary"><a href="#solutions" className="transition-colors hover:text-primary">About TestForge</a><Link to="/privacy" className="transition-colors hover:text-primary">Privacy Policy</Link><Link to="/terms" className="transition-colors hover:text-primary">Terms &amp; Conditions</Link></nav></div>
          </div>
          <div className="mx-auto mt-6 flex max-w-7xl flex-col gap-2 border-t border-border pt-5 text-xs text-text-secondary sm:flex-row sm:items-center sm:justify-between"><span>© {new Date().getFullYear()} TestForge. All rights reserved.</span><span>Built for confident releases.</span></div>
          
        </footer>
          </div>
        </div>
      </div>

    </LandingAuthProvider>

  );

};



export default LandingPage;
