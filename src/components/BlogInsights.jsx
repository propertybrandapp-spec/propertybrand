import { useState, useEffect } from "react";
import { fetchPublicPosts } from "../lib/blogPosts";
import { fetchPublicMarketNews, subscribeNewsletter } from "../lib/marketNews";
import { useSavedItems } from "../lib/SavedItemsContext";
import FormattedContent from "./FormattedContent";
import { Home, Key, TrendingUp, Building2, Sofa, BarChart3, ClipboardList, Landmark, PenLine, Search, DollarSign, Newspaper, Inbox, X, Share2, Check, ArrowRight, Bookmark, ExternalLink } from "lucide-react";

// ── Static content (categories for the filter UI, market news ticker) ───────

const BLOG_CATEGORIES = [
  { label: "All", icon: Home },
  { label: "Buying Guide", icon: Key },
  { label: "Investment Insights", icon: TrendingUp },
  { label: "Project Reviews", icon: Building2 },
  { label: "Home & Lifestyle", icon: Sofa },
  { label: "Market Reports", icon: BarChart3 },
];

const QUICK_GUIDES = [
  { icon: ClipboardList, label: "How to Buy a Property", page: "faq" },
  { icon: Landmark, label: "Apply for Home Loan", page: "faq" },
  { icon: PenLine, label: "Property Registration Process", page: "faq" },
  { icon: Search, label: "What is RERA?", page: "faq" },
  { icon: DollarSign, label: "How to Calculate EMI", page: "faq" },
  { icon: Home, label: "How to Rent a Property", page: "faq" },
];

// ── Blog Card ─────────────────────────────────────────────────────────────────
function BlogCard({ post, onOpen }) {
  const { isPostSaved, toggleSavePost } = useSavedItems();
  const bookmarked = isPostSaved(post.dbId || post.id);
  const authorName = post.author || "PropertyBrands";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen && onOpen(post)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen && onOpen(post); } }}
      className="bg-[#FFFFFF] rounded-xl border border-[#E2E8F0] overflow-hidden hover:shadow-lg transition-shadow duration-200 cursor-pointer group flex flex-col text-left"
    >
      {/* Image */}
      <div className="relative h-44 overflow-hidden">
        <img
          src={post.image}
          alt={post.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
        <span className={`absolute top-3 left-3 ${post.categoryColor} text-white text-[10px] font-bold px-2.5 py-1 rounded-full`}>
          {post.category}
        </span>
        <button
          onClick={(e) => { e.stopPropagation(); toggleSavePost(post); }}
          className="absolute top-3 right-3 w-7 h-7 rounded-full bg-[#FFFFFF]/90 flex items-center justify-center hover:scale-110 transition"
        >
          <svg
            className={`w-3.5 h-3.5 ${bookmarked ? "fill-[#1565C0] text-[#1565C0]" : "fill-none text-[#6B7280]"}`}
            stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div className="p-4 flex flex-col flex-1">
        <h3 className="text-sm font-bold text-[#1F2937] leading-snug mb-2 group-hover:text-[#1565C0] transition-colors line-clamp-2">
          {post.title}
        </h3>
        <p className="text-xs text-[#6B7280] leading-relaxed mb-3 line-clamp-2 flex-1">
          {post.excerpt}
        </p>

        {/* Tags */}
        <div className="flex flex-wrap gap-1.5 mb-3">
          {(post.tags || []).slice(0, 2).map((tag) => (
            <span key={tag} className="text-[10px] bg-[#F1F5F9] text-[#6B7280] px-2 py-0.5 rounded-full font-medium">
              #{tag}
            </span>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-[#E2E8F0]">
          <div className="flex items-center gap-1.5">
            <div className="w-5 h-5 rounded-full bg-gradient-to-br from-[#1565C0] to-[#1565C0] flex items-center justify-center text-white text-[8px] font-bold">
              {authorName.charAt(0).toUpperCase()}
            </div>
            <span className="text-[10px] text-[#6B7280] font-medium">{authorName}</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-[#6B7280]">
            <span className="flex items-center gap-0.5">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {post.readTime}
            </span>
            <span className="flex items-center gap-0.5">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              {post.views}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Featured Article ──────────────────────────────────────────────────────────
function FeaturedArticle({ article, onOpen }) {
  const authorName = article.author || "PropertyBrands";
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen && onOpen(article)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen && onOpen(article); } }}
      className="relative h-72 overflow-hidden rounded-3xl border border-slate-200 shadow-lg cursor-pointer group bg-white"
    >
      
      {/* Image */}
      <img
        src={article.image}
        alt={article.title}
        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
      />

      {/* Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#1F2937]/95 via-[#1F2937]/55 to-transparent" />

      {/* Content */}
      <div className="absolute inset-x-0 bottom-0 p-6">
        
        {/* Meta */}
        <div className="flex items-center gap-2 mb-3">
          <span
            className={`${article.categoryColor} text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-sm`}
          >
            {article.category}
          </span>

          <span className="text-slate-300 text-[10px]">
            {article.date}
          </span>

          <span className="text-slate-400 text-[10px]">•</span>

          <span className="text-slate-300 text-[10px]">
            {article.readTime}
          </span>
        </div>

        {/* Title */}
        <h2 className="text-white text-xl font-extrabold leading-snug mb-2 line-clamp-2 transition-colors duration-300 group-hover:text-[#1565C0]">
          {article.title}
        </h2>

        {/* Excerpt */}
        <p className="text-slate-300 text-xs leading-relaxed line-clamp-2 mb-4">
          {article.excerpt}
        </p>

        {/* Footer */}
        <div className="flex items-center justify-between gap-4">
          
          {/* Author */}
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#1565C0] to-[#F59E0B] flex items-center justify-center text-white text-[10px] font-bold shadow-md">
              {authorName.charAt(0).toUpperCase()}
            </div>

            <div>
              <p className="text-white text-xs font-semibold">
                {authorName}
              </p>

              <p className="text-slate-400 text-[10px]">
                {article.authorRole || "Contributor"}
              </p>
            </div>
          </div>

          {/* CTA */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onOpen && onOpen(article); }}
            className="flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur-sm transition-all duration-300 hover:border-[#1565C0] hover:bg-[#1565C0] cursor-pointer"
          >
            Read Full Article

            <svg
              className="w-3 h-3"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>

        </div>
      </div>
    </div>
  );
}

// ── News Reader Modal ─────────────────────────────────────────────────────────
function NewsReaderModal({ item, allNews, onClose, onSelectNews, onNavigate }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (!item) return null;
  const others = (allNews || []).filter((n) => n.id !== item.id).slice(0, 3);

  function handleShare() {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(`${item.headline} — ${window.location.href}`).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => {});
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-white sticky top-0 z-10 shrink-0">
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${item.tagColor || "bg-blue-100 text-[#1565C0]"}`}>
              {item.tag}
            </span>
            <span className="text-xs text-slate-500">{item.time} · {item.source}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copied ? "Copied" : "Share"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close news"
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-7 overflow-y-auto space-y-5">
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
            {item.headline}
          </h2>

          <div className="text-slate-700 leading-relaxed">
            <FormattedContent
              text={item.summary || `${item.headline}. Reported by ${item.source} (${item.time}). Contact PropertyBrands Advisory for localized investment guidance on how this development affects property values in your target micro-market.`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {item.sourceUrl && (
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#1565C0] text-white hover:bg-[#0D47A1] transition"
              >
                <span>Read Original Source</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => { onClose(); onNavigate && onNavigate("search"); }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-50 text-[#1565C0] border border-blue-200 hover:bg-blue-100 transition cursor-pointer"
            >
              <span>Browse Matching Properties</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {others.length > 0 && (
            <div className="pt-5 border-t border-slate-100 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">More Market News</p>
              {others.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onSelectNews(o)}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-[#1565C0] hover:bg-blue-50/40 transition flex items-start justify-between gap-3 cursor-pointer group"
                >
                  <div className="min-w-0">
                    <span className={`inline-block text-[9px] font-bold px-2 py-0.5 rounded-full mb-1 ${o.tagColor || "bg-blue-100 text-[#1565C0]"}`}>{o.tag}</span>
                    <p className="text-xs font-bold text-slate-900 group-hover:text-[#1565C0] line-clamp-2">{o.headline}</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1565C0] shrink-0 mt-1" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── News Feed ─────────────────────────────────────────────────────────────────
function NewsFeed({ newsItems = [], onOpenNews, onViewAll }) {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function handleSubscribe(e) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await subscribeNewsletter(email, "market-news-sidebar");
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: "error", text: res.error });
      return;
    }
    setFeedback({
      type: "success",
      text: res.alreadySubscribed ? "You are already subscribed for daily updates." : "Subscribed! Daily updates will arrive in your inbox.",
    });
    setEmail("");
  }

  return (
    <div className="bg-[#FFFFFF] rounded-2xl border border-[#E2E8F0] overflow-hidden h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 bg-[#1565C0] rounded-full animate-pulse" />
          <h3 className="text-sm font-bold text-[#1F2937]">Live Market News</h3>
        </div>
        <button
          type="button"
          onClick={() => onViewAll && onViewAll()}
          className="text-xs font-semibold text-[#1565C0] hover:underline cursor-pointer"
        >
          View all
        </button>
      </div>

      {/* News items */}
      <div className="divide-y divide-gray-50 flex-1">
        {newsItems.slice(0, 5).map((item) => (
          <button
            type="button"
            key={item.id}
            onClick={() => onOpenNews && onOpenNews(item)}
            className="w-full text-left px-5 py-3.5 hover:bg-blue-50/40 transition cursor-pointer group block"
          >
            <div className="flex items-start gap-3">
              <span className={`shrink-0 text-[9px] font-bold px-2 py-0.5 rounded-full mt-0.5 ${item.tagColor || "bg-blue-100 text-[#1565C0]"}`}>
                {item.tag}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1F2937] leading-snug group-hover:text-[#1565C0] transition line-clamp-2">
                  {item.headline}
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] text-[#6B7280]">{item.time}</span>
                  <span className="text-[#6B7280] text-[10px]">·</span>
                  <span className="text-[10px] text-[#6B7280] font-medium">{item.source}</span>
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Subscribe */}
      <form onSubmit={handleSubscribe} className="px-5 py-4 bg-[#FFFFFF] border-t border-[#E2E8F0]">
        <p className="text-xs font-semibold text-[#1F2937] mb-2">Get daily market updates</p>
        <div className="flex gap-2">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="your@email.com"
            className="flex-1 text-xs border border-[#E2E8F0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1565C0] bg-[#FFFFFF]"
            required
          />
          <button
            type="submit"
            disabled={submitting}
            className="bg-[#1565C0] text-white text-xs font-bold px-3 py-2 rounded-lg hover:bg-[#0D47A1] transition shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? "..." : "Subscribe"}
          </button>
        </div>
        {feedback && (
          <p className={`text-[11px] font-semibold mt-1.5 ${feedback.type === "success" ? "text-emerald-700" : "text-red-600"}`}>
            {feedback.text}
          </p>
        )}
      </form>
    </div>
  );
}

// ── Article Reader Modal ─────────────────────────────────────────────────────
function ArticleReaderModal({ post, allPosts, onClose, onSelectPost }) {
  const { isPostSaved, toggleSavePost } = useSavedItems();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (!post) return null;
  const bookmarked = isPostSaved(post.dbId || post.id);
  const authorName = post.author || "PropertyBrands Advisory";
  const related = (allPosts || []).filter((p) => p.id !== post.id).slice(0, 2);

  function handleShare() {
    const url = window.location.href;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => {});
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-white sticky top-0 z-10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`${post.categoryColor || "bg-blue-600"} text-white text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0`}>
              {post.category}
            </span>
            <span className="text-xs text-slate-500 truncate">{post.date} · {post.readTime}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => toggleSavePost(post)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                bookmarked
                  ? "bg-blue-50 text-[#1565C0] border-blue-200"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${bookmarked ? "fill-[#1565C0]" : ""}`} />
              <span>{bookmarked ? "Saved" : "Save"}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copied ? "Copied" : "Share"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close article"
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto flex-1">
          {post.image && (
            <div className="h-56 sm:h-72 w-full overflow-hidden bg-slate-100">
              <img src={post.image} alt={post.title} className="w-full h-full object-cover" />
            </div>
          )}

          <div className="p-6 sm:p-8 space-y-5">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
              {post.title}
            </h1>

            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#1565C0] to-[#0D47A1] text-white flex items-center justify-center text-xs font-bold">
                  {authorName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">{authorName}</p>
                  <p className="text-[11px] text-slate-500">{post.authorRole || "PropertyBrands Editorial"}</p>
                </div>
              </div>
              {post.tags?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {post.tags.map((t) => (
                    <span key={t} className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {post.excerpt && (
              <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-100 text-sm text-blue-950 font-medium leading-relaxed">
                {post.excerpt}
              </div>
            )}

            <div className="text-slate-700 leading-relaxed">
              <FormattedContent text={post.content || post.excerpt || "Full article content will be available shortly."} />
            </div>

            {related.length > 0 && (
              <div className="pt-6 mt-6 border-t border-slate-200">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">More Articles You May Like</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {related.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelectPost(r)}
                      className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:border-[#1565C0] hover:bg-blue-50/40 transition text-left cursor-pointer group"
                    >
                      <img src={r.image} alt={r.title} className="w-14 h-14 rounded-lg object-cover shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-bold text-[#1565C0]">{r.category}</p>
                        <p className="text-xs font-bold text-slate-900 line-clamp-2 group-hover:text-[#1565C0]">{r.title}</p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1565C0] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Export ───────────────────────────────────────────────────────────────
export default function BlogInsights({ onNavigate }) {
  const [activeCategory, setActiveCategory] = useState("All");
  const [dbPosts, setDbPosts] = useState(null); // null = still loading, [] = loaded but empty
  const [newsItems, setNewsItems] = useState([]);
  const [selectedPost, setSelectedPost] = useState(null);
  const [selectedNews, setSelectedNews] = useState(null);
  const [showAllNews, setShowAllNews] = useState(false);
  const [ctaEmail, setCtaEmail] = useState("");
  const [ctaSubmitting, setCtaSubmitting] = useState(false);
  const [ctaFeedback, setCtaFeedback] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchPublicPosts().then(({ data }) => {
      if (!cancelled) setDbPosts(data);
    });
    fetchPublicMarketNews().then(({ data }) => {
      if (!cancelled && data) setNewsItems(data);
    });
    return () => { cancelled = true; };
  }, []);

  async function handleCtaSubscribe(e) {
    e.preventDefault();
    if (ctaSubmitting) return;
    setCtaSubmitting(true);
    setCtaFeedback(null);
    const res = await subscribeNewsletter(ctaEmail, "blog-newsletter-cta");
    setCtaSubmitting(false);
    if (!res.ok) {
      setCtaFeedback({ type: "error", text: res.error });
      return;
    }
    setCtaFeedback({
      type: "success",
      text: res.alreadySubscribed ? "You are already subscribed to our weekly market newsletter." : "✓ Subscribed! Weekly property insights will be sent to your email.",
    });
    setCtaEmail("");
  }

  const isLoading = dbPosts === null;
  const posts = dbPosts || [];
  const featuredArticle = posts[0] || null;
  const gridPosts = posts.length > 1 ? posts.slice(1) : posts;

  const filtered =
    activeCategory === "All"
      ? (posts.length > 1 ? posts.slice(1) : posts)
      : posts.filter((p) => p.category === activeCategory);

  return (
    <section className="bg-[#FFFFFF] py-10 px-4">
      <div className="max-w-7xl mx-auto space-y-8">

        {/* ── Section Header ── */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#1F2937]">
              Latest Insights & Trends
            </h2>
            <div className="w-10 h-0.5 bg-[#1565C0] rounded-full mt-1" />
            <p className="text-[#6B7280] text-sm mt-1">
              Stay updated with real estate news, guides & market intelligence
            </p>
          </div>
          <button onClick={() => onNavigate && onNavigate("blog")} className="flex items-center gap-1 text-sm font-semibold text-[#1565C0] hover:underline">
            View all articles
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        {/* ── Category Filter ── */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
          {BLOG_CATEGORIES.map((cat) => (
            <button
              key={cat.label}
              onClick={() => setActiveCategory(cat.label)}
              className={`shrink-0 flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-semibold border transition-all ${
                activeCategory === cat.label
                  ? "bg-[#1565C0] text-white border-[#1565C0] shadow-sm"
                  : "bg-[#FFFFFF] text-[#6B7280] border-[#E2E8F0] hover:border-[#1565C0] hover:text-[#1565C0]"
              }`}
            >
              <cat.icon className="w-3.5 h-3.5" strokeWidth={2.5} />
              {cat.label}
            </button>
          ))}
        </div>

        {/* ── Featured Article + News Feed ── */}
        {isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 h-80 rounded-2xl animate-pulse" style={{ background: "#F1F5F9" }} />
            <div className="lg:col-span-1 h-80 rounded-2xl animate-pulse" style={{ background: "#F1F5F9" }} />
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-2xl flex flex-col items-center justify-center py-20 text-center" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
            <span className="w-16 h-16 rounded-full flex items-center justify-center mb-3" style={{ background: "#EFF6FF" }}>
              <Newspaper className="w-7 h-7" style={{ color: "#1565C0" }} strokeWidth={2} />
            </span>
            <p className="text-sm font-bold" style={{ color: "#1F2937" }}>No articles published yet</p>
            <p className="text-xs mt-1" style={{ color: "#6B7280" }}>Check back soon for real estate news, guides & market insights.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <FeaturedArticle article={featuredArticle} onOpen={setSelectedPost} />
              </div>
              <div className="lg:col-span-1">
                <NewsFeed
                  newsItems={newsItems}
                  onOpenNews={(item) => setSelectedNews(item)}
                  onViewAll={() => setShowAllNews(true)}
                />
              </div>
            </div>

            {/* ── Blog Grid ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filtered.map((post) => (
                <BlogCard key={post.id} post={post} onOpen={setSelectedPost} />
              ))}
            </div>

            {filtered.length === 0 && (
              <div className="text-center py-16 text-[#6B7280]">
                <Inbox className="w-10 h-10 mx-auto mb-3" strokeWidth={1.5} />
                <p className="text-sm font-medium">No articles in this category yet.</p>
              </div>
            )}
          </>
        )}

        {/* ── Quick Guides Strip ── */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#E2E8F0] p-6">
          <h3 className="text-base font-bold text-[#1F2937] mb-4">
            Quick Guides — Common Questions
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {QUICK_GUIDES.map((g) => (
              <button
                key={g.label}
                onClick={() => onNavigate && onNavigate(g.page)}
                className="flex items-center gap-3 p-3 rounded-xl border border-[#E2E8F0] hover:border-[#1565C0] hover:bg-[#EFF6FF] transition group text-left w-full"
              >
                <span className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: "#EFF6FF" }}>
                  <g.icon className="w-[18px] h-[18px]" style={{ color: "#1565C0" }} strokeWidth={2} />
                </span>
                <span className="text-sm font-semibold text-[#1F2937] group-hover:text-[#1565C0] transition leading-snug">
                  {g.label}
                </span>
                <svg className="w-4 h-4 text-[#6B7280] group-hover:text-[#1565C0] ml-auto shrink-0 transition" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ))}
          </div>
        </div>

        {/* ── Newsletter CTA ── */}
        <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-[radial-gradient(circle_at_top_right,_rgba(21,101,192,0.08),_transparent_35%),linear-gradient(to_bottom_right,#ffffff,#f8fafc)] p-8 shadow-lg">

  {/* Decorative Glow */}
  <div className="absolute -top-16 -right-16 w-48 h-48 bg-sky-100 rounded-full blur-3xl opacity-40 pointer-events-none" />

  <div className="relative flex flex-col md:flex-row items-center justify-between gap-6">
    
    {/* Content */}
    <div className="max-w-xl">
      <span className="text-[#1565C0] text-xs font-bold uppercase tracking-widest">
        Newsletter
      </span>

      <p className="text-[#1F2937] font-extrabold text-2xl leading-tight mt-2 mb-2">
        Stay Ahead of the Market
      </p>

      <p className="text-slate-600 text-sm leading-relaxed">
        Get weekly insights on property trends, investment opportunities,
        market analysis, and new project launches delivered directly to your
        inbox.
      </p>
    </div>

    {/* Form */}
    <form onSubmit={handleCtaSubscribe} className="w-full md:w-auto shrink-0">
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="email"
          value={ctaEmail}
          onChange={(e) => setCtaEmail(e.target.value)}
          placeholder="Enter your email"
          required
          className="w-full md:w-72 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-[#1F2937] shadow-sm transition-all focus:border-[#1565C0] focus:outline-none focus:ring-4 focus:ring-sky-100"
        />

        <button
          type="submit"
          disabled={ctaSubmitting}
          className="rounded-xl bg-[#1565C0] px-6 py-3 text-sm font-semibold text-white shadow-md transition-all duration-300 hover:bg-[#0D47A1] hover:shadow-lg disabled:opacity-60 cursor-pointer"
        >
          {ctaSubmitting ? "Subscribing..." : "Subscribe"}
        </button>
      </div>
      {ctaFeedback && (
        <p className={`text-xs font-semibold mt-2 ${ctaFeedback.type === "success" ? "text-emerald-700" : "text-red-600"}`}>
          {ctaFeedback.text}
        </p>
      )}
    </form>
  </div>
</div>

      </div>

      {selectedPost && (
        <ArticleReaderModal
          post={selectedPost}
          allPosts={posts}
          onClose={() => setSelectedPost(null)}
          onSelectPost={(p) => setSelectedPost(p)}
        />
      )}

      {selectedNews && (
        <NewsReaderModal
          item={selectedNews}
          allNews={newsItems}
          onClose={() => setSelectedNews(null)}
          onSelectNews={(n) => setSelectedNews(n)}
          onNavigate={onNavigate}
        />
      )}

      {showAllNews && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowAllNews(false)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1565C0] animate-pulse" />
                <h3 className="text-base font-bold text-slate-900">All Live Market News</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAllNews(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 overflow-y-auto">
              {newsItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { setShowAllNews(false); setSelectedNews(item); }}
                  className="w-full text-left px-6 py-4 hover:bg-blue-50/40 transition cursor-pointer group flex items-start justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${item.tagColor || "bg-blue-100 text-[#1565C0]"}`}>{item.tag}</span>
                      <span className="text-xs text-slate-500">{item.time} · {item.source}</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 group-hover:text-[#1565C0]">{item.headline}</p>
                    {item.summary && <p className="text-xs text-slate-600 mt-1 line-clamp-2">{item.summary}</p>}
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1565C0] shrink-0 mt-1" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
