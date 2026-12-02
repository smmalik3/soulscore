import { isAuthConfigured, signInUrl, signUpUrl } from "../lib/api";

/**
 * Auth gate for leaderboard submission.
 * When Cognito is configured, the buttons go to the Hosted UI.
 * When it isn't, the panel says so plainly instead of faking a sign-in.
 */
export default function AuthPanel({ onClose }) {
  const configured = isAuthConfigured();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div
        className="parchment paper-grain w-full max-w-md p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.25em] text-seal">
              Court of Agent Affairs
            </p>
            <h3 className="mt-1 font-display text-2xl font-black text-ink-on-paper">
              Sign in to take the stand
            </h3>
          </div>
          <button onClick={onClose} className="px-2 text-xl leading-none text-ink-on-paper-soft hover:text-seal" aria-label="Close">
            ×
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-ink-on-paper">
          The docket stores your handle and scores only — never your file text. Analysis itself
          stays anonymous; only ranking needs an account.
        </p>

        {configured ? (
          <div className="mt-5 space-y-3">
            <a
              href={signInUrl()}
              className="block bg-brass px-5 py-3 text-center font-mono text-sm font-bold uppercase tracking-widest text-ink transition hover:bg-brass-bright"
            >
              Sign in
            </a>
            <a
              href={signUpUrl()}
              className="block border border-ink-on-paper/40 px-5 py-3 text-center font-mono text-sm font-bold uppercase tracking-widest text-ink-on-paper transition hover:border-ink-on-paper"
            >
              Create an account
            </a>
            <p className="text-center font-mono text-xs text-ink-on-paper-soft">
              You&apos;ll be sent to the secure sign-in page and back here.
            </p>
          </div>
        ) : (
          <div className="mt-5 border border-seal/40 bg-seal/10 p-4">
            <p className="font-display text-lg font-black text-seal">Authentication isn&apos;t connected yet</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-on-paper">
              Sign-in runs on AWS Cognito, which deploys with the backend. Until then, you can
              analyze files and see the demo docket, but taking the stand stays local to this
              browser.
            </p>
            <p className="mt-2 font-mono text-xs text-ink-on-paper-soft">
              Deploy: <code className="bg-ink-on-paper/10 px-1">terraform apply</code> in{" "}
              <code className="bg-ink-on-paper/10 px-1">infra/</code>, then set the VITE_COGNITO_*
              variables — see README.md.
            </p>
          </div>
        )}

        <button
          onClick={onClose}
          className="mt-5 w-full border border-ink-on-paper/30 px-5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-ink-on-paper transition hover:border-ink-on-paper"
        >
          Keep browsing
        </button>
      </div>
    </div>
  );
}
