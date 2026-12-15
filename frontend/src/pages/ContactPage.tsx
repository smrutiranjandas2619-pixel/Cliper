import React, { useState } from "react";
import { CheckCircle2, Mail, ShieldAlert } from "lucide-react";

export function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("dmca");
  const [targetUrl, setTargetUrl] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
      <div className="grid gap-6 md:grid-cols-12">
        <div className="space-y-4 md:col-span-5">
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
            Contact & DMCA Takedown
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Need support, want to report abuse, or submitting a DMCA copyright takedown notice?
            Use this form or reach our compliance team directly.
          </p>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              <span>DMCA Agent Notice</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Please include the specific YouTube URL(s), proof of copyright ownership, and your
              contact details so we can permanently block those URLs from processing.
            </p>
            <p className="mt-3 flex items-center gap-2 text-xs font-semibold text-violet-600 dark:text-violet-400">
              <Mail className="h-4 w-4" />
              <span>dmca@cliper.example</span>
            </p>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:col-span-7 dark:border-slate-800 dark:bg-slate-900/70">
          {submitted ? (
            <div className="py-10 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Request Recorded</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Thank you, {name}. Our team will review your {topic === "dmca" ? "DMCA notice" : "message"} and respond at {email}.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setMessage("");
                  setTargetUrl("");
                }}
                className="mt-2 min-h-[44px] rounded-xl brand-gradient px-5 text-sm font-bold text-white"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400">
                  Inquiry Type
                </label>
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="dmca">DMCA / Copyright Takedown Request</option>
                  <option value="support">Technical Support</option>
                  <option value="abuse">Abuse Report</option>
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400">
                  Video / Clip URL (if applicable)
                </label>
                <input
                  type="url"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400">
                  Details
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your request or copyright claim..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <button
                type="submit"
                className="min-h-[48px] w-full rounded-2xl brand-gradient px-6 text-sm font-extrabold text-white shadow-md"
              >
                Submit Request
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
