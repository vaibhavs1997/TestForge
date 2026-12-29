import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center text-text">
      <p className="text-sm font-semibold text-text-secondary">404</p>
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="text-text-secondary">The page you requested could not be found.</p>
      <Link to="/" className="landing-primary-action rounded-xl px-5 py-3 text-sm font-semibold text-white">Back to home</Link>
    </main>
  );
}
