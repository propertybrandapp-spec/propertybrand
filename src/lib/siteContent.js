import { supabase, safeQuery } from "./supabaseClient";

// ── Site Content (public, read-only) ─────────────────────────────────────────
// Powers four marketing sections that used to be hardcoded constants:
// Channel Partner tiers, client reviews, subscription/property-management
// plans, and investment opportunities. Each fetch function below returns
// whatever's active in the database — the calling component decides whether
// to fall back to bundled demo content if the table is still empty (see
// ChannelPartner.jsx, Testimonials.jsx, PropertyManagement.jsx,
// InvestmentAdvisory.jsx), the same way listings do until you've added real
// ones.

function normalizePartnerTier(row) {
  return {
    id: row.id,
    name: row.name,
    color: row.tier_color,
    borderColor: row.border_color,
    deals: row.deals_range,
    commission: row.commission,
    perks: Array.isArray(row.perks) ? row.perks : [],
    cta: row.cta_label,
    popular: row.is_popular,
  };
}

export async function fetchPartnerTiers() {
  const { data, error } = await safeQuery(
    supabase.from("partner_tiers").select("*").eq("is_active", true).order("display_order", { ascending: true })
  );
  if (error) return { data: [], error };
  return { data: (data || []).map(normalizePartnerTier), error: null };
}

function normalizeClientReview(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    location: row.location,
    avatar: row.avatar_initials || row.name?.slice(0, 2).toUpperCase(),
    avatarBg: row.avatar_gradient,
    rating: row.rating,
    category: row.category,
    text: row.review_text,
    property: row.property_label,
    date: row.review_date
      ? new Date(row.review_date).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
      : "",
    verified: row.is_verified,
  };
}

export async function fetchClientReviews() {
  const { data, error } = await safeQuery(
    supabase.from("client_reviews").select("*").eq("is_active", true).order("display_order", { ascending: true })
  );
  if (error) return { data: [], error };
  return { data: (data || []).map(normalizeClientReview), error: null };
}

export async function submitPublicClientReview({ name, role, location, rating, category, text, property }) {
  const initials = (name || "PB")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "PB";

  const gradients = [
    "from-blue-500 to-blue-700",
    "from-emerald-500 to-emerald-700",
    "from-indigo-500 to-indigo-700",
    "from-purple-500 to-purple-700",
    "from-sky-500 to-sky-700",
    "from-teal-500 to-teal-700",
  ];
  const randomGradient = gradients[Math.floor(Math.random() * gradients.length)];

  const row = {
    name: name.trim(),
    role: role?.trim() || "Client",
    location: location?.trim() || "Bhubaneswar",
    avatar_initials: initials,
    avatar_gradient: randomGradient,
    rating: Math.max(1, Math.min(5, parseInt(rating) || 5)),
    category: category?.trim() || "Home Buyers",
    review_text: text.trim(),
    property_label: property?.trim() || null,
    review_date: new Date().toISOString().slice(0, 10),
    is_verified: false,
    is_active: false, // Pending admin approval
    display_order: 99,
  };

  const { data, error } = await safeQuery(
    supabase.from("client_reviews").insert(row).select().single()
  );
  return { data, error };
}

function normalizeSubscriptionPlan(row) {
  return {
    id: row.id,
    name: row.name,
    price: row.price_label,
    period: row.billing_period,
    idealFor: row.ideal_for,
    color: row.plan_color,
    borderColor: row.border_color,
    features: Array.isArray(row.features) ? row.features : [],
    popular: row.is_popular,
  };
}

export async function fetchSubscriptionPlans() {
  const { data, error } = await safeQuery(
    supabase.from("subscription_plans").select("*").eq("is_active", true).order("display_order", { ascending: true })
  );
  if (error) return { data: [], error };
  return { data: (data || []).map(normalizeSubscriptionPlan), error: null };
}

function normalizeInvestmentOpportunity(row) {
  return {
    id: row.id,
    city: row.city,
    area: row.area,
    tag: row.tag,
    tagColor: row.tag_color,
    appreciation: row.appreciation,
    rentalYield: row.rental_yield,
    priceRange: row.price_range,
    type: row.property_type,
    image: row.image_url,
    linkedListingIds: Array.isArray(row.linked_listing_ids) ? row.linked_listing_ids : [],
  };
}

export async function fetchInvestmentOpportunities() {
  const { data, error } = await safeQuery(
    supabase.from("investment_opportunities").select("*").eq("is_active", true).order("display_order", { ascending: true })
  );
  if (error) return { data: [], error };
  return { data: (data || []).map(normalizeInvestmentOpportunity), error: null };
}

function normalizeHeroContent(row) {
  if (!row) return null;
  return {
    headlinePrefix: row.headline_prefix,
    headlineHighlight: row.headline_highlight,
    headlineSuffix: row.headline_suffix,
    subtext: row.subtext,
    searchTabs: Array.isArray(row.search_tabs) ? row.search_tabs : [],
    quickCtas: Array.isArray(row.quick_ctas) ? row.quick_ctas : [],
    promoBadge: row.promo_badge,
    promoImage: row.promo_image,
    promoEyebrow: row.promo_eyebrow,
    promoHeading: row.promo_heading,
    promoCtaLabel: row.promo_cta_label,
    promoCtaLinkType: row.promo_cta_link_type,
    promoCtaLinkValue: row.promo_cta_link_value,
  };
}

// Singleton — always at most one row. Returns null if the migration hasn't
// been run yet, so the caller falls back to its own hardcoded defaults
// (see Hero.jsx), same pattern as fetchSiteSettings() below.
export async function fetchHeroContent() {
  const { data, error } = await safeQuery(supabase.from("hero_content").select("*").limit(1));
  if (error || !data || data.length === 0) return { data: null, error };
  return { data: normalizeHeroContent(data[0]), error: null };
}

function normalizeHeroCard(row) {
  return {
    id: row.id,
    image: row.image_url,
    backgroundColor: row.background_color,
    title: row.title,
    subtitle: row.subtitle,
    cta: row.cta_label,
    linkType: row.link_type,
    linkValue: row.link_value,
  };
}

export async function fetchHeroCards() {
  const { data, error } = await safeQuery(
    supabase.from("hero_cards").select("*").eq("is_active", true).order("display_order", { ascending: true })
  );
  if (error) return { data: [], error };
  return { data: (data || []).map(normalizeHeroCard), error: null };
}

function normalizeSiteSettings(row) {
  if (!row) return null;
  return {
    phone: row.phone,
    whatsapp: row.whatsapp,
    email: row.email,
    website: row.website_url,
    address: row.corporate_address,
    businessHours: row.business_hours,
    facebook: row.facebook_url,
    instagram: row.instagram_url,
    linkedin: row.linkedin_url,
    youtube: row.youtube_url,
    legalDisclaimer: row.legal_disclaimer || "",
    rentalAgreementPdfUrl: row.rental_agreement_pdf_url || "",
    rentalAgreementTitle: row.rental_agreement_title || "Standard Residential Rent Agreement",
    rentalAgreementNotes: row.rental_agreement_notes || "",
    rentalAgreementUpdatedAt: row.rental_agreement_updated_at || null,
  };
}

// Singleton — always at most one row. Returns null if the migration hasn't
// been run yet or the row was somehow deleted; callers fall back to their
// own hardcoded defaults in that case (see Footer.jsx, ContactUs.jsx).
export async function fetchSiteSettings() {
  const { data, error } = await safeQuery(supabase.from("site_settings").select("*").limit(1));
  if (error || !data || data.length === 0) return { data: null, error };
  return { data: normalizeSiteSettings(data[0]), error: null };
}

function normalizeOfficeLocation(row) {
  return { id: row.id, city: row.city, address: row.address, phone: row.phone };
}

export async function fetchOfficeLocations() {
  const { data, error } = await safeQuery(
    supabase.from("office_locations").select("*").eq("is_active", true).order("display_order", { ascending: true })
  );
  if (error) return { data: [], error };
  return { data: (data || []).map(normalizeOfficeLocation), error: null };
}

// ── Advertisement Banners ──────────────────────────────────────────────────
const LOCAL_BANNERS_KEY = "propertybrands_ad_banners";

export const DEFAULT_AD_BANNERS = [
  {
    id: "banner-1",
    title: "Exclusive Launch: Luxury Golf Penthouses & Apartments",
    subtitle: "Direct booking discounts up to ₹5,00,000 + 0% processing fee on partner bank loans.",
    badge: "Featured Developer",
    image: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200&auto=format&fit=crop&q=80",
    cta: "Explore Featured Deals",
    linkType: "page",
    linkValue: "search",
    placement: "home",
    active: true,
    order: 1,
  },
  {
    id: "banner-2",
    title: "Advertise Your Real Estate Project on PropertyBrands",
    subtitle: "Get featured in front of 50,000+ verified home buyers and serious investors every month.",
    badge: "Partner Spotlight",
    image: "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=1200&auto=format&fit=crop&q=80",
    cta: "Partner with Us",
    linkType: "page",
    linkValue: "channel-partner",
    placement: "search",
    active: true,
    order: 2,
  },
];

function normalizeBanner(row) {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle || "",
    badge: row.badge || "Sponsored",
    image: row.image_url || "",
    cta: row.cta_label || "Explore Now",
    linkType: row.link_type || "page",
    linkValue: row.link_value || "search",
    placement: row.placement || "home",
    active: row.is_active !== false,
    order: row.display_order || 0,
  };
}

export async function fetchBanners(placement = "home") {
  const { data, error } = await safeQuery(
    supabase.from("advertisement_banners").select("*").eq("is_active", true).order("display_order", { ascending: true })
  );
  if (!error && data && data.length > 0) {
    const list = data.map(normalizeBanner).filter((b) => b.placement === placement || b.placement === "all");
    if (list.length > 0) return { data: list, error: null };
  }
  const local = typeof window !== "undefined" ? localStorage.getItem(LOCAL_BANNERS_KEY) : null;
  if (local) {
    try {
      const parsed = JSON.parse(local).filter((b) => (b.placement === placement || b.placement === "all") && b.active);
      if (parsed.length > 0) return { data: parsed, error: null };
    } catch {}
  }
  return { data: DEFAULT_AD_BANNERS.filter((b) => b.placement === placement || b.placement === "all"), error: null };
}

// ── Grihapravesh Sub-Services & Packages ─────────────────────────────────────
export const DEFAULT_GRIHAPRAVESH_SERVICES = [
  {
    id: "gp-1",
    title: "Vedic Pandit & Complete Grihapravesh Havan",
    category: "Puja & Rituals",
    description: "Vastu Shanti, Navagraha Puja, Ganesh Pujan, and sacred cow entry coordination conducted by senior certified Vedic Pandits.",
    price: "Starts at ₹5,100",
    inclusions: [
      "Vastu Shanti & Navagraha Havan",
      "Ganesh & Kuldevta Pujan",
      "Vedic Astrologer Muhurat calculation",
      "Havan Kund & ritual fire materials setup",
      "Prasadam sanctification",
    ],
    icon: "🪔",
    image: "https://images.unsplash.com/photo-1609137144822-0d65942475a8?w=600&auto=format&fit=crop&q=80",
    popular: true,
    active: true,
    order: 1,
  },
  {
    id: "gp-2",
    title: "Complete Organic Puja Samagri & Essentials Kit",
    category: "Puja & Rituals",
    description: "All-in-one pre-packaged, authenticated 108 sacred puja items delivered to your doorstep 24 hours prior to muhurat.",
    price: "Starts at ₹2,499",
    inclusions: [
      "Pure cow ghee & dry wood for havan",
      "Navadhanya, Gangajal & Kalash kit",
      "Toran, Rangoli powders & Diyas",
      "Camphor, Loban & Guggal incense",
      "Handmade cotton wicks & brass thali kit",
    ],
    icon: "✨",
    image: "https://images.unsplash.com/photo-1544816155-12df9643f363?w=600&auto=format&fit=crop&q=80",
    popular: false,
    active: true,
    order: 2,
  },
  {
    id: "gp-3",
    title: "Traditional Floral Decor & Doorway Toran",
    category: "Decor & Ambience",
    description: "Fresh marigold and mango leaf doorway entrance arches, handcrafted floral rangolis, and fragrant brass urli water bowls.",
    price: "Starts at ₹4,500",
    inclusions: [
      "Fresh marigold doorway toran & pillars",
      "Hand-crafted flower rangoli at entrance",
      "Living room focal puja altar backdrop",
      "Aromatic jasmine & rose petal bowl styling",
      "Eco-friendly natural setup & post-event cleanup",
    ],
    icon: "🌸",
    image: "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?w=600&auto=format&fit=crop&q=80",
    popular: true,
    active: true,
    order: 3,
  },
  {
    id: "gp-4",
    title: "Pre-Muhurat Deep Cleaning & Sanitization",
    category: "Deep Cleaning & Moving",
    description: "Intensive single-day deep cleaning of floors, windows, kitchen cabinets, bathrooms, and high ceilings before sacred entry.",
    price: "Starts at ₹3,999",
    inclusions: [
      "Single-disc rotary floor scrub & buff",
      "Kitchen degreasing & cabinet vacuuming",
      "Bathroom descaling & sanitization",
      "Glass window & sliding door track cleaning",
      "Aromatic organic herbal smoke fumigation",
    ],
    icon: "🧹",
    image: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?w=600&auto=format&fit=crop&q=80",
    popular: false,
    active: true,
    order: 4,
  },
  {
    id: "gp-5",
    title: "Sattvic Feast Catering & Custom Sweet Boxes",
    category: "Catering & Prasad",
    description: "Freshly cooked traditional vegetarian feast (no onion/garlic options available) and custom-packed gift boxes for your guests.",
    price: "Starts at ₹350 / plate",
    inclusions: [
      "Authentic sattvic vegetarian menu",
      "Special Panchamrit & Mahaprasad preparation",
      "Live counter for hot puris and delicacies",
      "Personalized sweet boxes with custom thank-you tags",
      "Professional eco-friendly service crew",
    ],
    icon: "🍲",
    image: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=600&auto=format&fit=crop&q=80",
    popular: false,
    active: true,
    order: 5,
  },
  {
    id: "gp-6",
    title: "Muhurat Day Shifting & Essentials Relocation",
    category: "Deep Cleaning & Moving",
    description: "Punctual transportation of your sacred deity, puja mandir, and essential first-night household baggage right on muhurat hour.",
    price: "Starts at ₹4,999",
    inclusions: [
      "Dedicated closed vehicle on muhurat hour",
      "Special protective velvet crating for Puja Mandir",
      "Careful handling of first milk-boiling vessel & stove",
      "Priority loading/unloading assistance",
      "Zero delay commitment",
    ],
    icon: "🚚",
    image: "https://images.unsplash.com/photo-1600518464441-9154a4dea21b?w=600&auto=format&fit=crop&q=80",
    popular: false,
    active: true,
    order: 6,
  },
];

function normalizeGrihapraveshService(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category || "Puja & Rituals",
    description: row.description || "",
    price: row.price_label || "",
    inclusions: Array.isArray(row.inclusions) ? row.inclusions : [],
    icon: row.icon || "🪔",
    image: row.image_url || "",
    popular: !!row.is_popular,
    active: row.is_active !== false,
    order: row.display_order || 0,
  };
}

export async function fetchGrihapraveshServices() {
  const { data, error } = await safeQuery(
    supabase
      .from("grihapravesh_services")
      .select("*")
      .eq("is_active", true)
      .order("display_order", { ascending: true })
  );
  if (!error && data && data.length > 0) {
    return { data: data.map(normalizeGrihapraveshService), error: null };
  }
  return { data: DEFAULT_GRIHAPRAVESH_SERVICES, error: null };
}
