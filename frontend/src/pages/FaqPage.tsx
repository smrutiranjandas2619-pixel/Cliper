const FAQS = [
  {
    q: "Is there a free plan or free trial?",
    a: "No. Cliper is a paid-only studio with no free tier or guest usage. Our ₹49 ($0.99) 1-Day Pass is designed as a low-risk entry pass, and you can preview any video's thumbnail, title, and duration before choosing a plan.",
  },
  {
    q: "What happens if I buy a new pass while my current plan is active?",
    a: "Your existing end date is automatically extended by the duration of the new pass — you never lose remaining days.",
  },
  {
    q: "What happens when my plan expires?",
    a: "You keep your account and clip history list, while creating new clips and downloading files remain paused until you renew.",
  },
  {
    q: "Do all paid plans include 4K, multi-language audio, and zero watermarks?",
    a: "Yes. Every paid duration (1 Day through Yearly) unlocks identical features: up to 4K quality, all available audio tracks, multi-clip auto-split, zero watermarks, and priority queue.",
  },
  {
    q: "What is the refund policy?",
    a: "We offer a full refund within 24 hours of purchase if no clip was downloaded under that pass.",
  },
  {
    q: "Are there fair-use limits?",
    a: "Yes. To keep processing fast for all subscribers, accounts follow a fair-use policy (default 100 clips per day and a single-clip length cap, configurable by the site admin).",
  },
];

export function FaqPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
      <div className="text-center">
        <h1 className="text-3xl font-extrabold text-slate-900 sm:text-4xl dark:text-white">
          Frequently Asked Questions
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Answers about passes, billing, refunds, audio tracks, and usage rights.
        </p>
      </div>

      <div className="space-y-4">
        {FAQS.map((item) => (
          <details
            key={item.q}
            open
            className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70"
          >
            <summary className="cursor-pointer list-none text-base font-bold text-slate-900 dark:text-white">
              {item.q}
            </summary>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{item.a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
