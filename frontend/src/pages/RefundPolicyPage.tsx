import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";

export function RefundPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-4 w-4" />
          <span>24-Hour No-Download Guarantee</span>
        </div>

        <h1 className="mt-3 text-3xl font-extrabold text-slate-900 dark:text-white">Refund Policy</h1>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <p>
            Because Cliper is a paid-only service with no free trial, we offer a clear{" "}
            <strong className="text-slate-900 dark:text-white">
              24-hour full refund guarantee if no clip was downloaded
            </strong>{" "}
            after your pass was activated.
          </p>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Eligibility</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Request submitted within 24 hours of payment confirmation.</li>
              <li>Zero clip or ZIP files downloaded under the purchased pass.</li>
              <li>Applies to all passes (1 Day, Weekly, Monthly, 6 Months, Yearly).</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">How to Request a Refund</h2>
            <p>
              Send your account email and payment/order reference via our{" "}
              <Link to="/contact" className="font-bold text-violet-600 hover:underline dark:text-violet-400">
                Contact page
              </Link>
              . Verified requests are refunded back to the original Razorpay or Stripe payment method within
              5–7 business days.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
