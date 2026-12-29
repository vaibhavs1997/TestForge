import { Link } from 'react-router-dom';

export function PublicInformationPage({ page }: { page: 'privacy' | 'terms' }) {
  const privacy = page === 'privacy';
  return (
    <main className="min-h-screen bg-background px-5 py-12 text-text">
      <article className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-border bg-surface p-6 sm:p-10">
        <Link to="/" className="text-sm font-semibold text-primary underline">Back to Qualyntra</Link>
        <h1 className="text-3xl font-semibold">{privacy ? 'Privacy Policy' : 'Terms & Conditions'}</h1>
        {privacy ? (
          <div className="space-y-5 leading-relaxed text-text-secondary">
            <p>This policy describes how the Qualyntra workspace handles information when you use it.</p>
            <section><h2 className="mb-2 text-xl font-semibold text-text">Information used</h2>
              <p>Account registration uses your name, email, organization and password. The workspace also stores project content you enter or import, such as API contracts, test data, requirements and execution results.</p>
            </section>
            <section><h2 className="mb-2 text-xl font-semibold text-text">How information is used</h2>
              <p>Account information supports sign-in and account notifications. Project information supports testing, reporting and collaboration. If your organization enables an external AI provider, selected information may be sent to that provider under its configuration.</p>
            </section>
            <section><h2 className="mb-2 text-xl font-semibold text-text">Browser storage</h2>
              <p>Qualyntra uses browser storage for sign-in and workspace preferences. Signing out clears the session and sensitive workspace state. The default site does not include advertising or analytics trackers.</p>
            </section>
            <section><h2 className="mb-2 text-xl font-semibold text-text">Questions and requests</h2>
              <p>Contact your workspace administrator about access, deletion or other privacy requests. Your organization controls its deployment and retention settings.</p>
            </section>
          </div>
        ) : (
          <div className="space-y-5 leading-relaxed text-text-secondary">
            <p>These terms apply to your use of the Qualyntra workspace. If you use a workspace on behalf of an organization, follow its policies and any agreement governing that deployment.</p>
            <section><h2 className="mb-2 text-xl font-semibold text-text">Authorized use</h2>
              <p>Use Qualyntra only with accounts, systems and data you are authorized to access. Keep credentials secure and respect the permissions assigned to your project.</p>
            </section>
            <section><h2 className="mb-2 text-xl font-semibold text-text">Testing and generated results</h2>
              <p>Review generated tests and AI suggestions before use. Confirm that the target environment permits the planned requests. You are responsible for deciding whether results are suitable for a release.</p>
            </section>
            <section><h2 className="mb-2 text-xl font-semibold text-text">Account responsibilities</h2>
              <p>Provide accurate account information and report suspected unauthorized access to your workspace administrator. Your organization may manage access according to its policies.</p>
            </section>
          </div>
        )}
        <Link to={privacy ? '/terms' : '/privacy'} className="inline-block text-sm text-primary underline">
          {privacy ? 'Terms & Conditions' : 'Privacy Policy'}
        </Link>
      </article>
    </main>
  );
}
