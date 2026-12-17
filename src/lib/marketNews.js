import { supabase, safeQuery } from "./supabaseClient";
import { submitLead } from "./leads";

export const DEFAULT_NEWS_ITEMS = [
  {
    id: "news-1",
    tag: "Policy",
    tagColor: "bg-blue-100 text-[#1565C0]",
    headline: "Govt extends PMAY urban housing credit subsidy support through 2026–27",
    summary:
      "Eligible first-time homebuyers across EWS, LIG, and MIG categories can continue claiming interest subvention benefits on home loans. Developers across Tier-2 cities expect stronger demand in affordable and mid-segment housing corridors.",
    time: "2 hours ago",
    source: "Economic Times",
    sourceUrl: "",
  },
  {
    id: "news-2",
    tag: "Infrastructure",
    tagColor: "bg-green-100 text-emerald-700",
    headline: "Ring Road & Metro Feeder Phase 2 approved — 18 emerging localities to benefit",
    summary:
      "With improved arterial road connectivity and faster transit commute times, peripheral residential and plotted development belts are projected to see steady land appreciation and improved livability over the next 24 months.",
    time: "5 hours ago",
    source: "Times of India",
    sourceUrl: "",
  },
  {
    id: "news-3",
    tag: "Market",
    tagColor: "bg-purple-100 text-purple-700",
    headline: "Residential property registrations rise 22% YoY led by 3 BHK & plotted developments",
    summary:
      "End-user demand remains resilient across gated communities and plotted layouts, with buyers prioritizing RERA-verified titles, spacious balconies, and ready civic infrastructure.",
    time: "Yesterday",
    source: "PropertyBrands Research",
    sourceUrl: "",
  },
  {
    id: "news-4",
    tag: "RERA",
    tagColor: "bg-orange-100 text-orange-700",
    headline: "State RERA enforces stricter quarterly construction progress & escrow audits",
    summary:
      "Homebuyers now gain clearer milestone visibility on pre-launch and under-construction projects, strengthening confidence in verified builder timelines.",
    time: "2 days ago",
    source: "State RERA Desk",
    sourceUrl: "",
  },
  {
    id: "news-5",
    tag: "Rates",
    tagColor: "bg-[#FEE2E2] text-[#DC2626]",
    headline: "Major banks introduce festive & green-home home loan rate concessions from 8.35%",
    summary:
      "Leading public and private sector lenders are offering lower spreads for high-credit-score borrowers and IGBC-certified residential projects.",
    time: "3 days ago",
    source: "RBI / Banking Bureau",
    sourceUrl: "",
  },
];

function normalizeNewsItem(row) {
  return {
    id: row.id,
    dbId: row.id,
    tag: row.tag || "Market",
    tagColor: row.tag_color || "bg-blue-100 text-[#1565C0]",
    headline: row.headline || "",
    summary: row.summary || "",
    source: row.source || "PropertyBrands Research",
    time: row.published_label || "Recently",
    sourceUrl: row.source_url || "",
    active: row.is_active !== false,
    order: row.display_order || 0,
  };
}

export async function fetchPublicMarketNews() {
  const { data, error } = await safeQuery(
    supabase
      .from("market_news")
      .select("*")
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false })
  );
  if (!error && data && data.length > 0) {
    return { data: data.map(normalizeNewsItem), error: null };
  }
  return { data: DEFAULT_NEWS_ITEMS, error: null };
}

export async function subscribeNewsletter(email, source = "blog") {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  // Try newsletter_subscribers table first (created by migration_041)
  const { error: subError } = await safeQuery(
    supabase.from("newsletter_subscribers").insert({ email: cleanEmail, source })
  );

  // Also record as a lightweight lead / notification for the admin panel
  // (or as primary storage if migration_041 hasn't been executed yet).
  const isDuplicate = subError && /duplicate|unique|23505/i.test(`${subError.message || ""} ${subError.code || ""}`);
  if (!isDuplicate) {
    await submitLead({
      name: cleanEmail.split("@")[0] || "Market Subscriber",
      phone: "Not provided",
      email: cleanEmail,
      interest: `[NEWSLETTER SUBSCRIPTION] Daily Market Updates & Blog Newsletter (${source})`,
    }).catch(() => {});
  }

  if (subError && isDuplicate) {
    return { ok: true, alreadySubscribed: true, email: cleanEmail };
  }

  return { ok: true, alreadySubscribed: false, email: cleanEmail };
}
