import { useState, useEffect } from "react";
import { useAuth } from "../lib/AuthContext";
import AuthModal from "./AuthModal";

const ENGAGEMENT_SECONDS_THRESHOLD = 300; // 5 minutes
const TIME_STORAGE_KEY = "pb_engaged_seconds";
const DISMISS_STORAGE_KEY = "pb_engagement_popup_dismissed";

function GoogleIcon() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

/**
 * Displays a dismissible marketing Google Sign-In modal after a visitor spends
 * 5 active minutes (300 seconds) exploring the website without signing in.
 */
export default function EngagementSignInModal() {
  const { isLoggedIn, loading, signInWithGoogle } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (loading || isLoggedIn) {
      setIsOpen(false);
      return;
    }

    // Never show on personal rental agreement e-sign links
    if ((window.location.hash || "").startsWith("#/sign/")) return;

    try {
      if (window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === "1") return;
    } catch {}

    let elapsed = 0;
    try {
      elapsed = parseInt(window.sessionStorage.getItem(TIME_STORAGE_KEY) || "0", 10) || 0;
    } catch {}

    if (elapsed >= ENGAGEMENT_SECONDS_THRESHOLD) {
      setIsOpen(true);
      return;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      elapsed += 1;
      try {
        window.sessionStorage.setItem(TIME_STORAGE_KEY, String(elapsed));
      } catch {}
      if (elapsed >= ENGAGEMENT_SECONDS_THRESHOLD) {
        window.clearInterval(timer);
        try {
          if (window.sessionStorage.getItem(DISMISS_STORAGE_KEY) !== "1") {
            setIsOpen(true);
          }
        } catch {
          setIsOpen(true);
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isLoggedIn, loading]);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e) {
      if (e.key === "Escape") handleDismiss();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  function handleDismiss() {
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {}
    setIsOpen(false);
  }

  async function handleGoogleSignIn() {
    setError("");
    setGoogleLoading(true);
    const { error: authErr } = await signInWithGoogle("5-Min Marketing Popup");
    if (authErr) {
      setGoogleLoading(false);
      setError(authErr.message || "Google sign-in could not be started. Please try again.");
    }
  }

  return (
    <>
      {isOpen && !isLoggedIn && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs"
          onClick={handleDismiss}
        >
          <div
            className="relative w-full max-w-md rounded-3xl overflow-hidden bg-white shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close button */}
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close sign in popup"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-500 hover:text-slate-800 flex items-center justify-center shadow-xs z-10 transition cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Marketing Banner Header */}
            <div
              className="px-6 pt-7 pb-6 text-white relative overflow-hidden"
              style={{ background: "linear-gradient(135deg, #0D47A1 0%, #1565C0 60%, #1E40AF 100%)" }}
            >
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-bold mb-3">
                <span>✨</span> Exclusive Insider Access Unlocked
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold leading-tight text-white">
                Don&apos;t Just Browse — Own Smarter with Insider Access.
              </h2>
              <p className="text-xs sm:text-sm text-blue-100 mt-2 leading-relaxed">
                Get off-market builder deals, instant price-drop alerts &amp; priority RERA-verified site visits — free in one click.
              </p>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              <div className="space-y-2.5">
                {[
                  { icon: "💎", title: "Pre-Launch & Off-Market Inventory", desc: "First access to high-ROI towers & prime plots" },
                  { icon: "📉", title: "Price Alerts & Saved Shortlist", desc: "Compare & track price movements across devices" },
                  { icon: "🛡️", title: "Free RERA & Title Guidance", desc: "1-on-1 legal & home loan support from experts" },
                ].map((perk) => (
                  <div key={perk.title} className="flex items-start gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-base shrink-0 mt-0.5">{perk.icon}</span>
                    <div>
                      <p className="text-xs font-bold text-slate-900">{perk.title}</p>
                      <p className="text-[11px] text-slate-500">{perk.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              {error && (
                <div className="text-xs font-semibold px-3.5 py-2.5 rounded-xl bg-red-50 text-red-700 border border-red-200">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading}
                className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-xl text-sm font-bold text-slate-900 bg-white border-2 border-slate-200 hover:border-[#1565C0] hover:bg-blue-50/40 shadow-sm transition cursor-pointer disabled:opacity-60"
              >
                <GoogleIcon />
                <span>{googleLoading ? "Connecting to Google..." : "Continue with Google"}</span>
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => { handleDismiss(); setAuthModalOpen(true); }}
                  className="font-semibold text-[#1565C0] hover:underline cursor-pointer"
                >
                  Use email instead
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  Maybe later
                </button>
              </div>

              <p className="text-[10px] text-center text-slate-400">
                100% Free · Zero spam · Instant priority access across PropertyBrands
              </p>
            </div>
          </div>
        </div>
      )}

      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} initialMode="signup" />
    </>
  );
}
