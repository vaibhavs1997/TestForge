// External libraries
import React from 'react';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Shared constants
import { QUERY_STALE_TIME_MS, DEFAULT_QUERY_RETRY_COUNT } from '../constants/timeouts';

// Components
import { AppRoutes } from '../routes';
import { AuthBootstrap } from '../components/auth/AuthBootstrap';
import { authStore } from '../store/authStore';
import { setUnauthorizedHandler } from '../services/authSession';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: QUERY_STALE_TIME_MS,
      retry: DEFAULT_QUERY_RETRY_COUNT,
      refetchOnWindowFocus: false,
    },
  },
});

function UserScopedQueryCache() {
  const userId = authStore((state) => state.user?.id ?? null);
  const previousUserId = React.useRef(userId);

  React.useEffect(() => {
    if (previousUserId.current !== userId) {
      queryClient.clear();
      previousUserId.current = userId;
    }
  }, [userId]);

  return null;
}

function RouteMetadata() {
  const { pathname } = useLocation();
  React.useEffect(() => {
    const path = pathname.replace(/\/$/, '') || '/';
    const pages: Record<string, { title: string; description: string }> = {
      '/': { title: 'Qualyntra | AI-Powered API Quality Engineering', description: 'Plan, automate and review API tests with Qualyntra. Connect contracts, test data, execution and quality insights in one workspace.' },
      '/privacy': { title: 'Privacy Policy | Qualyntra', description: 'Learn how Qualyntra handles account and workspace information.' },
      '/terms': { title: 'Terms & Conditions | Qualyntra', description: 'Read the terms for using the Qualyntra workspace.' },
    };
    const page = pages[path];
    document.title = page?.title ?? 'Qualyntra Workspace';
    const setMeta = (name: string, content: string) => {
      let element = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
      if (!element) {
        element = document.createElement('meta');
        element.name = name;
        document.head.appendChild(element);
      }
      element.content = content;
    };
    setMeta('description', page?.description ?? 'Qualyntra quality engineering workspace.');
    setMeta('robots', page ? 'index, follow' : 'noindex, nofollow');
  }, [pathname]);
  return null;
}

export const App: React.FC = () => {
  React.useEffect(() => {
    setUnauthorizedHandler(() => {
      const { isHydrated, user, loginRequired, manualLogoutUntil } = authStore.getState();
      if (!isHydrated || Date.now() < manualLogoutUntil) {
        return;
      }
      if (user) authStore.getState().logout();
      // A protected API can be reached before RequireAuth finishes resolving
      // the session. Always recover an unauthenticated 401 through login.
      if (loginRequired || !user) window.location.assign('/?auth=login&expired=1');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <UserScopedQueryCache />
      <BrowserRouter>
        <RouteMetadata />
        {import.meta.env.VITE_PREVIEW_BACKEND_MISSING === 'true' && (
          <div role="status" className="border-b border-yellow-200 bg-yellow-50 px-4 py-2 text-center text-sm text-yellow-800 dark:border-yellow-800 dark:bg-yellow-950 dark:text-yellow-200">
            Preview mode. Connect the Qualyntra API to sign in, save projects and run tests.
          </div>
        )}
        <AuthBootstrap>
          <AppRoutes />
        </AuthBootstrap>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
