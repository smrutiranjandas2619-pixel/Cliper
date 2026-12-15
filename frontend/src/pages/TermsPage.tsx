export function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900/70">
        <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
          Terms of Service & Privacy Policy
        </h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Last updated: December 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              1. Content Ownership & Permitted Use
            </h2>
            <p>
              Cliper is a technical trimming tool intended solely for videos you own, created yourself,
              fall under Creative Commons licensing, or for which you hold explicit written permission
              from the copyright holder. Downloading third-party videos without permission may violate
              YouTube&apos;s Terms of Service and applicable copyright laws.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              2. Paid Passes, Fair Use & Expiry
            </h2>
            <p>
              Cliper operates as a paid-only service. Active passes grant access to all features subject
              to daily fair-use caps (100 clips/day by default). When a pass expires, your account and
              clip history remain preserved, while creating or downloading clips requires renewing a pass.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              3. Temporary Storage & Automatic Deletion
            </h2>
            <p>
              Generated clips and optional subtitle files are stored temporarily strictly for preview and
              download and are automatically deleted after 60 minutes.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              4. Copyright & DMCA Compliance
            </h2>
            <p>
              Rights holders may submit a takedown request via our Contact / DMCA page, and we will
              promptly block unauthorized URLs or remove cached temporary artifacts.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
