import { isAuthConfigured, signInUrl, signUpUrl } from "../lib/api";

/**
 * Auth gate for leaderboard submission.
 * When Cognito is configured, the buttons go to the Hosted UI.
 * When it isn't, the panel says so plainly instead of faking a sign-in.
 */
export default function AuthPanel({ onClose }) {
  const configured = isAuthConfigured();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-3xl border border-violet-400/25 bg-[#17102a] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <h3 className="text-2xl font-extrabold">Sign in to join the board</h3>
          <button onClick={onClose} className="text-violet-200/60 hover:text-white text-xl leading-none px-2" aria-label="Close">
            ×
          </button>
        </div>
        <p className="mt-2 text-sm text-violet-200/70">
          The leaderboard stores your handle and scores only — never your file text. Analysis itself
          stays anonymous; only ranking needs an account.
        </p>

        {configured ? (
          <div className="mt-5 space-y-3">
            <a
              href={signInUrl()}
              className="block text-center rounded-full bg-lime-300 px-5 py-3 text-sm font-bold text-[#0b0812] hover:bg-lime-200 transition"
            >
              Sign in
            </a>
            <a
              href={signUpUrl()}
              className="block text-center rounded-full bg-white/10 px-5 py-3 text-sm font-bold text-white hover:bg-white/20 transition"
            >
              Create an account
            </a>
            <p className="text-xs text-violet-200/50 text-center">
              You&apos;ll be sent to the secure sign-in page and back here.
            </p>
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border border-amber-300/30 bg-amber-300/10 p-4">
            <p className="font-bold text-amber-200">Authentication isn&apos;t connected yet</p>
            <p className="mt-1 text-sm text-amber-100/80">
              Sign-in runs on AWS Cognito, which deploys with the backend. Until then, you can
              analyze files and see the demo board, but leaderboard submissions stay local to this
              browser.
            </p>
            <p className="mt-2 text-xs text-amber-100/60">
              Deploy: <code className="bg-black/30 px-1 rounded">terraform apply</code> in{" "}
              <code className="bg-black/30 px-1 rounded">infra/</code>, then set the VITE_COGNITO_*
              variables — see README.md.
            </p>
          </div>
        )}

        <button
          onClick={onClose}
          className="mt-5 w-full rounded-full bg-white/10 px-5 py-2.5 text-sm font-bold text-white hover:bg-white/20 transition"
        >
          Keep browsing
        </button>
      </div>
    </div>
  );
}
