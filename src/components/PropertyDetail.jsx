import ProjectHighlights from "./ProjectHighlights";
import FormattedContent from "./FormattedContent";
import { useState, useEffect, useRef } from "react";
import { useSavedItems } from "../lib/SavedItemsContext";
import { useAuth } from "../lib/AuthContext";
import { submitLead } from "../lib/leads";
import { fetchListingById, fetchPriceHistory, fetchComparableListings, fetchProjectListings, LANDMARK_LAYERS, LANDMARK_LAYER_GROUPS, AMENITY_CATEGORIES, groupedAmenities } from "../lib/listings";
import { fetchSiteSettings } from "../lib/siteContent";
import { useCompare } from "../lib/CompareContext";
import LocationMap from "./LocationMap";
import AdvertisementBanner from "./AdvertisementBanner";
import { printElement, downloadFromUrl, fileExtensionOf, isImageUrl, isGoogleDriveUrl, toGoogleDrivePreviewUrl } from "../lib/printUtil";
import { inSameCity } from "../lib/searchFilters";
import { isLandType, formatPlotArea } from "../lib/landListing";

// ── Request Brochure form options ──
const BROCHURE_PURPOSES = {
  Buy: ["Buying to live in it myself", "Buying as an investment", "Not sure yet"],
  Rent: ["Renting for myself / my family", "Renting for shared stay / co-living", "Renting for a company / business"],
};
const BROCHURE_TIMELINES = {
  Buy: ["Immediately", "Within 1 month", "1–3 months", "3–6 months", "Just exploring"],
  Rent: ["Immediately", "Within 1 month", "1–3 months", "3–6 months", "Just exploring"],
};
const BROCHURE_CONTACT_TIMES = ["Anytime", "Morning (9 AM – 12 PM)", "Afternoon (12 – 4 PM)", "Evening (4 – 8 PM)"];

// Converts a YouTube/Vimeo share link into an embeddable iframe URL. Returns
// null for anything else (Google Drive links, direct .mp4 links, etc.) so
// those just render as a plain "Watch Video" link instead of a broken embed.
function toEmbeddableVideoUrl(url) {
  if (!url) return null;
  const youtubeMatch = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([a-zA-Z0-9_-]{6,})/);
  if (youtubeMatch) return `https://www.youtube.com/embed/${youtubeMatch[1]}`;
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  return null;
}

// YouTube gives every video a preview image; other hosts don't.
function videoThumbUrl(url) {
  const m = String(url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([a-zA-Z0-9_-]{6,})/);
  return m ? `https://img.youtube.com/vi/${m[1]}/hqdefault.jpg` : null;
}

// Prefers an explicit share link (e.g. pointing at a specific building
// entrance/Street View) — travel mode can't be applied on top of a saved
// link, so mode is ignored in that case; otherwise builds a directions URL
// straight from the pinned coordinates; otherwise falls back to a text
// search on the location string. Always returns *something* usable as long
// as either a pin or a location string exists.
function directionsUrl(property, mode = "driving") {
  if (property.googleMapsLink) return property.googleMapsLink;
  if (property.latitude != null && property.longitude != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${property.latitude},${property.longitude}&travelmode=${mode}`;
  }
  if (!property.location) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(property.location)}`;
}

const ROUTE_MODES = [
  { mode: "driving", label: "Drive" },
  { mode: "walking", label: "Walk" },
  { mode: "transit", label: "Transit" },
  { mode: "bicycling", label: "Bike" },
];

// Rough "what would this cost me a month" estimate for Buy listings, shown
// so price/monthly-cost is understandable within the first screen without
// forcing a trip to the full EMI Calculator. Uses the listing's own EMI
// assumptions (Section 2B — set per-listing in the admin form, defaulting to
// 20% down / 8.5% p.a. / 20-year tenure if the listing predates that field).
// priceRaw is in rupees; returns a formatted string like "₹68,432" or null if
// we don't have a usable price.
function estimatedMonthlyEmi(property) {
  if (property.transactionType === "Rent" || !property.priceRaw) return null;
  const downPct = property.emiDownPaymentPercent ?? 20;
  const rate = property.emiInterestRate ?? 8.5;
  const years = property.emiTenureYears ?? 20;
  const principal = property.priceRaw * (1 - downPct / 100);
  const monthlyRate = rate / 100 / 12;
  const months = years * 12;
  const factor = Math.pow(1 + monthlyRate, months);
  const emi = (principal * monthlyRate * factor) / (factor - 1);
  if (!isFinite(emi) || emi <= 0) return null;
  return `₹${Math.round(emi).toLocaleString("en-IN")}`;
}

// The assumptions behind estimatedMonthlyEmi(), spelled out for transparency
// (spec asks for the EMI estimate to be shown "with interest-rate and tenure
// assumptions", not just the number on its own).
function emiAssumptionsText(property) {
  const downPct = property.emiDownPaymentPercent ?? 20;
  const rate = property.emiInterestRate ?? 8.5;
  const years = property.emiTenureYears ?? 20;
  return `Assumes ${downPct}% down payment, ${rate}% p.a. interest, ${years}-year tenure.`;
}

function downPaymentEstimate(property) {
  if (property.transactionType === "Rent" || !property.priceRaw) return null;
  const downPct = property.emiDownPaymentPercent ?? 20;
  return `₹${Math.round(property.priceRaw * (downPct / 100)).toLocaleString("en-IN")}`;
}

// Used by the hero gallery's Video/360°/Floor Plan quick shortcuts (Section 4)
// to jump straight to that content further down the page.
function scrollToSection(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ── Section 2H: Seller / Agent Information ──
// Unifies the two possible sources of contact info into one shape: a linked
// agents-directory profile (richer — rating, RERA, areas served...), or the
// plain poster_* fallback fields (mainly private Owners). Returns null if
// the listing predates this feature and has neither.
const CONTACT_METHOD_ORDER = ["Call", "WhatsApp", "Chat", "Email"];
function resolvePoster(property) {
  if (property.agent) {
    const a = property.agent;
    return {
      name: a.name, company: a.agency, photoUrl: a.photoUrl, phone: a.phone, email: a.email,
      verified: a.status === "Verified", rating: a.rating, experience: a.experience, reraNumber: a.reraNumber,
      areasServed: a.areasServed, responseTime: a.responseTime,
      preferredContactMethods: a.preferredContactMethods?.length ? a.preferredContactMethods : CONTACT_METHOD_ORDER,
      availabilityNotes: a.availabilityNotes, phoneMaskingEnabled: a.phoneMaskingEnabled, isProfile: true,
    };
  }
  if (property.posterName || property.posterPhone) {
    return {
      name: property.posterName || property.postedBy || "Owner", company: null, photoUrl: property.posterPhotoUrl,
      phone: property.posterPhone, email: property.posterEmail, verified: false, rating: null, experience: null, reraNumber: null,
      areasServed: [], responseTime: null,
      preferredContactMethods: property.posterPreferredContactMethods?.length ? property.posterPreferredContactMethods : CONTACT_METHOD_ORDER,
      availabilityNotes: property.posterAvailabilityNotes, phoneMaskingEnabled: property.posterPhoneMaskingEnabled, isProfile: false,
    };
  }
  return null;
}

// Keeps roughly the first half of the digits visible, masks the rest —
// display-level privacy, not real telephony call-masking (see
// migration_021 for why: no telephony API is configured in this project).
function maskPhone(phone) {
  if (!phone) return "";
  const digitCount = (phone.match(/\d/g) || []).length;
  const visibleCount = Math.max(2, Math.ceil(digitCount / 2));
  let seen = 0;
  return phone.replace(/\d/g, (d) => (seen++ < visibleCount ? d : "•"));
}

// ── Mini card used in the "Similar Properties" strip ─────────────────────────
function SimilarCard({ property, onOpen }) {
  const { isComparing, toggleCompare } = useCompare();
  const comparing = isComparing(property.dbId || property.id);
  return (
    <div
      className="text-left rounded-2xl overflow-hidden shrink-0 w-64 transition-all duration-200 group relative"
      style={{ background: "#FFFFFF", border: "1px solid #E2E8F0" }}
      onMouseEnter={(e) => e.currentTarget.style.borderColor = "#1565C0"}
      onMouseLeave={(e) => e.currentTarget.style.borderColor = "#E2E8F0"}
    >
      <button onClick={(e) => { e.stopPropagation(); toggleCompare(property); }}
        className="absolute top-2.5 right-2.5 z-10 text-[9px] font-bold px-2 py-1 rounded-full"
        style={comparing ? { background: "#1565C0", color: "#FFFFFF" } : { background: "rgba(255,255,255,0.9)", color: "#1F2937" }}>
        {comparing ? "✓ Comparing" : "+ Compare"}
      </button>
      <button onClick={() => onOpen(property)} className="text-left w-full">
        <div className="relative h-36 overflow-hidden">
          <img src={property.images?.[0]} alt={property.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
          {property.badge && (
            <span className="absolute top-2.5 left-2.5 text-[9px] font-bold px-2 py-0.5 rounded-full" style={{ background: property.badgeColor || "#1565C0", color: "#FFFFFF" }}>
              {property.badge}
            </span>
          )}
        </div>
        <div className="p-3.5">
          <p className="text-sm font-bold truncate" style={{ color: "#1F2937" }}>{property.title}</p>
          <p className="text-base font-extrabold mt-0.5" style={{ color: "#1565C0" }}>{property.price}</p>
          <p className="text-xs truncate mt-1" style={{ color: "#6B7280" }}>{property.location}</p>
        </div>
      </button>
    </div>
  );
}

// ── Main Export ───────────────────────────────────────────────────────────────
export default function PropertyDetail({ property: initialProperty, pool = [], onNavigate, onBackToResults }) {
  const [property, setProperty] = useState(initialProperty);

  useEffect(() => {
    setProperty(initialProperty);
    const id = initialProperty?.dbId || initialProperty?.id;
    if (!id) return;
    let cancelled = false;
    fetchListingById(id).then(({ data }) => {
      if (!cancelled && data) {
        setProperty((prev) => ({ ...(prev || {}), ...data }));
      }
    });
    return () => { cancelled = true; };
  }, [initialProperty?.dbId, initialProperty?.id]);
  const { isPropertySaved, toggleSaveProperty } = useSavedItems();
  const { items: compareItems, isComparing, toggleCompare, maxCompare } = useCompare();
  const [activeImage, setActiveImage] = useState(0);
  const [priceHistory, setPriceHistory] = useState([]);
  const [comparable, setComparable] = useState(null);
  const [activeLandmarkLayer, setActiveLandmarkLayer] = useState(null); // null = show all layers
  const [legalDisclaimer, setLegalDisclaimer] = useState("");
  const [phoneRevealed, setPhoneRevealed] = useState(false);
  // Section 4: sticky top bar shows once you've scrolled past the hero.
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [showLocationVideoModal, setShowLocationVideoModal] = useState(false);
  const [showBrochureModal, setShowBrochureModal] = useState(false);
  const [projectListings, setProjectListings] = useState([]);
  const brochureSheetRef = useRef(null);
  const [brochureNote, setBrochureNote] = useState("");

  // ── Request Brochure form ──
  // The brochure is released after the visitor leaves their contact details;
  // that submission is saved as a lead in the admin panel tagged as a brochure request.
  const { profile } = useAuth();
  const [showBrochureForm, setShowBrochureForm] = useState(false);
  const [brochureUnlocked, setBrochureUnlocked] = useState(false);
  const [brochureForm, setBrochureForm] = useState({
    name: "", phone: "", email: "", purpose: "", timeline: "", contactTime: "Anytime", message: "", consent: false,
  });
  const [brochureFormError, setBrochureFormError] = useState("");
  const [brochureSubmitting, setBrochureSubmitting] = useState(false);

  function openBrochureRequest() {
    if (brochureUnlocked) { setShowBrochureModal(true); return; }
    // Pre-fill from the signed-in client's profile, without overwriting what they've already typed
    setBrochureForm((f) => ({
      ...f,
      name: f.name || profile?.full_name || "",
      phone: f.phone || profile?.phone || "",
    }));
    setBrochureFormError("");
    setShowBrochureForm(true);
  }

  async function submitBrochureRequest(e) {
    e.preventDefault();
    if (brochureSubmitting) return;
    const name = brochureForm.name.trim();
    const digits = brochureForm.phone.replace(/\D/g, "").slice(-10); // accepts +91 / spaces / dashes
    const email = brochureForm.email.trim();
    if (name.length < 2) { setBrochureFormError("Please enter your name."); return; }
    if (!/^[6-9]\d{9}$/.test(digits)) { setBrochureFormError("Please enter a valid 10-digit mobile number."); return; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setBrochureFormError("That email address doesn't look right."); return; }
    if (!brochureForm.consent) { setBrochureFormError("Please tick the box to agree to be contacted about this property."); return; }

    setBrochureFormError("");
    setBrochureSubmitting(true);
    const { error } = await submitLead({
      name,
      phone: digits,
      email,
      interest: [
        `[BROCHURE REQUEST] Requested the brochure for ${property.title}, ${property.location}${property.price ? `, ${property.price}` : ""}`,
        brochureForm.purpose && `Looking for: ${brochureForm.purpose}`,
        brochureForm.timeline && `Timeline: ${brochureForm.timeline}`,
        `Best time to call: ${brochureForm.contactTime}`,
        brochureForm.message.trim() && `Message: ${brochureForm.message.trim()}`,
      ].filter(Boolean).join(" | "),
      budget: property.price,
      listingId: property.dbId || property.id,
      // Feeds the structured buyer fields the admin Leads page already shows
      buyerPreferences: property.transactionType === "Rent" ? undefined : {
        purpose: brochureForm.purpose || undefined,
        purchaseTimeline: brochureForm.timeline || undefined,
      },
    });
    setBrochureSubmitting(false);
    if (error) {
      console.warn("submitBrochureRequest error (queued locally as fallback):", error);
      // Cache lead in localStorage so it is never lost during temporary database downtime
      try {
        const queue = JSON.parse(localStorage.getItem("pb_queued_brochure_leads") || "[]");
        queue.push({
          name,
          phone: digits,
          email,
          interest: `[BROCHURE REQUEST] Requested brochure for ${property.title}, ${property.location}`,
          listingId: property.dbId || property.id,
          savedAt: new Date().toISOString(),
        });
        localStorage.setItem("pb_queued_brochure_leads", JSON.stringify(queue));
      } catch (_) {}
    }

    setBrochureUnlocked(true);
    setShowBrochureForm(false);
    setShowBrochureModal(true);

    // If listing has an official brochure URL (e.g. Google Drive or PDF link), automatically redirect / open it
    if (property.brochureUrl) {
      try {
        window.open(property.brochureUrl, "_blank", "noopener,noreferrer");
      } catch (_) {}
    }
  }

  // Download Brochure: the uploaded file is saved to the device; a listing
  // with no uploaded brochure gets its auto-generated property sheet, which
  // opens in the print dialog (choose "Save as PDF" to keep it as a file).
  async function handleBrochureDownload() {
    setBrochureNote("");
    if (property.brochureUrl) {
      if (isGoogleDriveUrl(property.brochureUrl)) {
        window.open(property.brochureUrl, "_blank", "noopener,noreferrer");
        setBrochureNote("Opening brochure in a new tab…");
        return;
      }
      const ext = fileExtensionOf(property.brochureUrl) || "pdf";
      const name = `${(property.title || "Property").replace(/[^a-zA-Z0-9_-]+/g, "_")}_Brochure.${ext}`;
      const { method } = await downloadFromUrl(property.brochureUrl, name);
      if (method === "opened") setBrochureNote("Your browser opened the brochure in a new tab — use its Save / Download button to keep a copy.");
    } else if (!printElement(brochureSheetRef.current, `${property.title || "Property"} — Brochure`)) {
      setBrochureNote("Your browser blocked the print window. Allow pop-ups for this site and try again.");
    }
  }
  function handleBrochurePrint() {
    setBrochureNote("");
    if (property.brochureUrl) {
      window.open(property.brochureUrl, "_blank", "noopener,noreferrer");
    } else if (!printElement(brochureSheetRef.current, `${property.title || "Property"} — Brochure`)) {
      setBrochureNote("Your browser blocked the print window. Allow pop-ups for this site and try again.");
    }
  }
  useEffect(() => {
    const onScroll = () => setShowStickyBar(window.scrollY > 480);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Both hooks below must stay above the `if (!property)` early return —
  // React requires hooks to run in the same order on every render.
  useEffect(() => {
    fetchSiteSettings().then(({ data }) => { if (data?.legalDisclaimer) setLegalDisclaimer(data.legalDisclaimer); });
  }, []);

  useEffect(() => {
    if (!property) return;
    let cancelled = false;
    const listingId = property.dbId || property.id;
    fetchPriceHistory(listingId).then(({ data }) => { if (!cancelled) setPriceHistory(data || []); });
    fetchComparableListings(property.location, listingId).then(({ data }) => { if (!cancelled) setComparable(data); });
    if (property.projectId || property.projectName) {
      fetchProjectListings({ projectId: property.projectId, projectName: property.projectName }).then(({ data }) => {
        if (!cancelled && data) {
          const others = data.filter((item) => (item.dbId || item.id) !== listingId);
          setProjectListings(others);
        }
      });
    }
    return () => { cancelled = true; };
  }, [property?.dbId, property?.id, property?.location, property?.projectId, property?.projectName]);

  if (!property) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
        <p className="text-lg font-bold" style={{ color: "#1F2937" }}>Property not found</p>
        <button onClick={() => (onBackToResults ? onBackToResults() : onNavigate && onNavigate("search"))} className="mt-4 text-sm font-bold" style={{ color: "#1565C0" }}>
          ← Back to Search
        </button>
      </div>
    );
  }

  const images = property.images?.length ? property.images : [];
  // The one video list: walkthrough videos + location tour + drone view, shown in the photo slider.
  const galleryVideos = Array.from(new Set([...(property.videoUrls || []), property.locationVideoUrl, property.droneViewUrl].filter(Boolean)));
  const contactSubject = property.transactionType === "Rent" ? "rent" : "buy";
  const saved = isPropertySaved(property.dbId || property.id);
  const poster = resolvePoster(property); // used by both new sticky bars below
  const comparingThis = isComparing(property.dbId || property.id);

  const similar = pool
    .filter((p) => p.id !== property.id && p.type === property.type && inSameCity(p, property))
    .slice(0, 4);

  function openSimilar(p) {
    onNavigate && onNavigate("property-detail", { property: p, pool });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div style={{ background: "#FFFFFF" }} className="pb-20 lg:pb-16">
      {/* ── Sticky top bar (Section 4) — condensed title/verified/location/
          price/key specs/primary CTA, shown once scrolled past the hero.
          Desktop only; mobile gets its own bottom action bar instead. ── */}
      {showStickyBar && (
        <div className="fixed top-0 left-0 right-0 z-40 hidden lg:block" style={{ background: "#FFFFFF", borderBottom: "1px solid #E2E8F0", boxShadow: "0 2px 10px rgba(31,41,55,0.06)" }}>
          <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-6">
            <div className="min-w-0 flex items-center gap-2">
              <p className="text-sm font-bold truncate" style={{ color: "#1F2937" }}>{property.title}</p>
              {property.posterVerified && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0" style={{ background: "#EFF6FF", color: "#1565C0" }}>✓ Verified</span>
              )}
              <span className="text-xs truncate shrink-0" style={{ color: "#6B7280" }}>· {property.location}</span>
            </div>
            <div className="flex items-center gap-5 shrink-0">
              {property.bhkLabel && <span className="text-xs font-semibold hidden xl:block" style={{ color: "#6B7280" }}>{property.bhkLabel}</span>}
              <span className="text-base font-extrabold" style={{ color: "#1565C0" }}>{property.price}</span>
              <button onClick={() => onNavigate && onNavigate("contact", { property, intent: "contact" })}
                className="text-xs font-bold px-4 py-2 rounded-lg" style={{ background: "#1565C0", color: "#FFFFFF" }}>
                Contact {property.postedBy || "Owner"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 pt-6">

        {/* ── Breadcrumb ── */}
        <div className="flex items-center gap-1.5 text-xs mb-5 flex-wrap" style={{ color: "#6B7280" }}>
          <button onClick={() => onNavigate && onNavigate("home")} className="hover:underline" style={{ color: "#1565C0" }}>Home</button>
          <span>/</span>
          <button onClick={() => (onBackToResults ? onBackToResults() : onNavigate && onNavigate("search"))} className="hover:underline" style={{ color: "#1565C0" }}>
            {property.transactionType === "Rent" ? "Rent" : "Buy"}
          </button>
          {property.type && (<><span>/</span><span>{property.type}</span></>)}
          <span>/</span>
          <span className="truncate" style={{ color: "#1F2937" }}>{property.title}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

          {/* ══════════ LEFT: Gallery + Details ══════════ */}
          <div className="lg:col-span-2">

            {/* Hero gallery — Section 4: photo count badge + quick shortcuts to
                video, 360° tour, and floor plan (all still live in their own
                fuller sections further down; these just jump there). */}
            {(() => {
              // Video(s) sit in the same slider as the photos (after the last photo).
              const videoSlides = galleryVideos.map((url) => ({ type: "video", url, embed: toEmbeddableVideoUrl(url), thumb: videoThumbUrl(url) }));
              const slides = [...images.map((url) => ({ type: "image", url })), ...videoSlides];
              const slide = slides[activeImage] || slides[0];
              const firstVideoIdx = images.length;
              return (
                <>
                  <div className="relative rounded-2xl overflow-hidden mb-2" style={{ border: "1px solid #E2E8F0", background: "#F1F5F9" }} data-testid="gallery-main">
                    {!slide ? (
                      <div className="w-full h-[320px] sm:h-[440px] flex items-center justify-center text-sm" style={{ color: "#6B7280" }}>
                        No photos available yet
                      </div>
                    ) : slide.type === "image" ? (
                      <img src={slide.url} alt={property.title} className="w-full h-[320px] sm:h-[440px] object-cover" />
                    ) : slide.embed ? (
                      <iframe src={slide.embed} title="Property video" className="w-full h-[320px] sm:h-[440px] bg-black" allowFullScreen />
                    ) : (
                      <a href={slide.url} target="_blank" rel="noopener noreferrer" className="w-full h-[320px] sm:h-[440px] flex flex-col items-center justify-center gap-2 text-sm font-bold" style={{ color: "#1565C0" }}>
                        <span className="text-4xl">▶</span> Watch video
                      </a>
                    )}
                    {slide && (
                      <span className="absolute bottom-3 right-3 text-xs font-bold px-2.5 py-1 rounded-full" style={{ background: "rgba(31,41,55,0.75)", color: "#FFFFFF" }}>
                        {slide.type === "video" ? "▶ Video" : `${activeImage + 1} / ${images.length} photos`}
                      </span>
                    )}
                    {slide?.type === "image" && videoSlides.length > 0 && (
                      <button type="button" onClick={() => setActiveImage(firstVideoIdx)} aria-label="Play video"
                        className="absolute bottom-3 left-3 text-xs font-bold px-3 py-1.5 rounded-full flex items-center gap-1.5" style={{ background: "#FFFFFF", color: "#1F2937", boxShadow: "0 1px 4px rgba(0,0,0,0.25)" }}>
                        ▶ Watch video
                      </button>
                    )}
                  </div>
                  {slide?.type === "image" && (() => {
                    const detail = (property.imageDetails || []).find((d) => d.url === slide.url);
                    if (!detail || (!detail.caption && !detail.roomLabel)) return null;
                    return (
                      <p className="text-xs mb-3" style={{ color: "#6B7280" }}>
                        {detail.roomLabel && <span className="font-semibold" style={{ color: "#1F2937" }}>{detail.roomLabel}</span>}
                        {detail.roomLabel && detail.caption && " · "}
                        {detail.caption}
                      </p>
                    );
                  })()}
                  {slides.length > 1 && (
                    <div className="flex gap-2 mb-4 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }} data-testid="gallery-thumbs">
                      {slides.map((sl, i) => (
                        <button
                          key={i}
                          onClick={() => setActiveImage(i)}
                          aria-label={sl.type === "video" ? "Video" : `Photo ${i + 1}`}
                          className="shrink-0 w-20 h-16 rounded-lg overflow-hidden transition-all relative"
                          style={{ border: activeImage === i ? "2px solid #1565C0" : "2px solid transparent", opacity: activeImage === i ? 1 : 0.7, background: "#1F2937" }}
                        >
                          {sl.type === "image" || sl.thumb ? <img src={sl.type === "image" ? sl.url : sl.thumb} alt="" className="w-full h-full object-cover" /> : null}
                          {sl.type === "video" && (
                            <span className="absolute inset-0 flex items-center justify-center text-white text-lg" style={{ background: "rgba(0,0,0,0.35)" }}>▶</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
            {(property.virtualTourUrl || property.floorPlanUrl) && (
              <div className="flex flex-wrap gap-2 mb-8">
                {property.virtualTourUrl && (
                  <button onClick={() => scrollToSection("virtual-experience-section")}
                    className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", color: "#1F2937" }}>
                    360° Tour
                  </button>
                )}
                {property.floorPlanUrl && (
                  <button onClick={() => scrollToSection("virtual-experience-section")}
                    className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", color: "#1F2937" }}>
                    Floor Plan
                  </button>
                )}
              </div>
            )}

            {/* Title block (mobile-visible here, desktop shown in right rail too) */}
            <div className="mb-6 lg:hidden">
              <h1 className="text-xl font-extrabold" style={{ color: "#1F2937" }}>{property.title}</h1>
              <div className="flex items-center gap-2 mt-1">
                <p className="text-sm" style={{ color: "#6B7280" }}>{property.location}</p>
                {directionsUrl(property) && property.addressVisibility !== "Locality Only" && (
                  <a href={directionsUrl(property)} target="_blank" rel="noopener noreferrer"
                    className="text-xs font-semibold shrink-0 hover:underline" style={{ color: "#1565C0" }}>
                    Get Directions
                  </a>
                )}
              </div>
            </div>
            {/* Virtual Experience, Floor Plan & Construction Progress (Section 2G) */}
            {(() => {
              const hasVirtual = property.virtualTourUrl;
              const hasFloorPlan = property.floorPlanUrl;
              const progressPhotos = property.project?.constructionProgressPhotos || [];
              if (!hasVirtual && !hasFloorPlan && progressPhotos.length === 0) return null;

              // Matterport/Kuula-style links are directly iframe-embeddable;
              // anything else just gets a plain "open" link instead.
              const tourEmbeddable = property.virtualTourUrl && /matterport|kuula|cloudpano/.test(property.virtualTourUrl);

              return (
                <div id="virtual-experience-section" className="mb-8 space-y-5">
                  <h2 className="text-base font-bold" style={{ color: "#1F2937" }}>Virtual Experience</h2>

                  {property.virtualTourUrl && (
                    tourEmbeddable ? (
                      <div className="aspect-video rounded-xl overflow-hidden" style={{ border: "1px solid #E2E8F0" }}>
                        <iframe src={property.virtualTourUrl} title="360° virtual tour" className="w-full h-full" allowFullScreen />
                      </div>
                    ) : (
                      <a href={property.virtualTourUrl} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-2 text-sm font-semibold px-4 py-3 rounded-xl hover:underline w-fit"
                        style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", color: "#1565C0" }}>
                        Open 360° Virtual Tour →
                      </a>
                    )
                  )}

                  {property.floorPlanUrl && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Floor Plan</p>
                      <a href={property.floorPlanUrl} target="_blank" rel="noopener noreferrer" className="block rounded-xl overflow-hidden max-w-md" style={{ border: "1px solid #E2E8F0" }}>
                        <img src={property.floorPlanUrl} alt="Floor plan" className="w-full h-auto" onError={(e) => { e.target.style.display = "none"; }} />
                      </a>
                      {property.floorPlanCaption && <p className="text-xs mt-1.5" style={{ color: "#6B7280" }}>{property.floorPlanCaption}</p>}
                    </div>
                  )}

                  {progressPhotos.length > 0 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Construction Progress</p>
                      <div className="flex gap-3 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
                        {[...progressPhotos].sort((a, b) => new Date(a.date) - new Date(b.date)).map((p, i) => (
                          <div key={i} className="shrink-0 w-40 rounded-xl overflow-hidden" style={{ border: "1px solid #E2E8F0" }}>
                            <img src={p.url} alt={p.caption || "Construction progress"} className="w-full h-28 object-cover" />
                            <div className="p-2">
                              {p.date && <p className="text-[10px] font-bold" style={{ color: "#1565C0" }}>{new Date(p.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>}
                              {p.caption && <p className="text-xs mt-0.5" style={{ color: "#6B7280" }}>{p.caption}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Joint Development Opportunity Banner */}
            {property.openForJda && (
              <div className="mb-6 rounded-2xl p-5 bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-bold mb-1.5">
                    <span>🤝</span> Joint Development (JDA) Opportunity
                  </div>
                  <h4 className="text-base font-bold text-gray-900">Landowner Open for Developer Joint Development</h4>
                  <p className="text-xs text-gray-600 mt-0.5">
                    {property.jdaTerms ? `Terms / Sharing: ${property.jdaTerms}` : "Suitable for residential, commercial or mixed-use builder partnership."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("land-develop")}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white whitespace-nowrap shadow-sm transition"
                >
                  JDA Advisory & Matching →
                </button>
              </div>
            )}

            {/* Quick facts — Section 4's spec'd set: BHK, carpet area, floor,
                possession, furnishing, facing, parking, age. (Posted By /
                Listed-days-ago moved to the byline under the title instead.) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
              {[
                ...(isLandType(property.type)
                  ? [
                      (property.plotArea || property.area) && { label: "Plot Area", value: property.plotArea ? (formatPlotArea(property.plotArea) || `${property.plotArea} sqft`) : property.area },
                      (property.plotDimensions || (property.plotLength && property.plotWidth)) && { label: "Plot Dimensions", value: property.plotDimensions || `${property.plotLength} × ${property.plotWidth} ft` },
                      property.plotFrontage && { label: "Frontage", value: `${property.plotFrontage} ft` },
                      property.roadWidth && { label: "Road Width", value: `${property.roadWidth} ft` },
                      property.plotOpenSides && { label: "Open Sides", value: `${property.plotOpenSides} Side${property.plotOpenSides === 1 ? "" : "s"}` },
                      property.landUse && { label: "Land-Use Type", value: property.landUse },
                      property.plotOrientation && { label: "Plot Orientation", value: property.plotOrientation },
                      property.plotApproval && { label: "Approval", value: property.plotApproval },
                      property.cornerPlot && { label: "Corner Plot", value: "Yes" },
                      property.boundaryWall && { label: "Boundary Wall", value: "Built" },
                      property.waterConnection && { label: "Water Connection", value: property.waterConnection },
                      property.electricityConnection && { label: "Electricity", value: property.electricityConnection },
                      property.soilType && { label: "Soil Type", value: property.soilType },
                      property.openForJda && { label: "JDA Option", value: property.jdaTerms || "Open for JDA" },
                      property.titleVerified && { label: "Title Check", value: "Verified 30-Yr" },
                      property.zoningDone && { label: "Zoning / CLU", value: "Done" },
                    ]
                  : [
                      property.bhkLabel && { label: "Configuration", value: property.bhkLabel },
                      property.carpetArea && { label: "Carpet Area (CA)", value: `${property.carpetArea} sqft` },
                      property.builtUpArea && { label: "Built-up (BUA)", value: `${property.builtUpArea} sqft` },
                      (property.superBuiltUpArea || (!property.carpetArea && property.area)) && { label: "Sale Area (SA)", value: property.superBuiltUpArea ? `${property.superBuiltUpArea} sqft` : property.area },
                      property.floor && { label: "Floor", value: property.floor },
                    ]),
                property.status && { label: "Possession", value: property.status },
                property.furnishing && { label: "Furnishing", value: property.furnishing },
                property.facing && { label: "Facing", value: property.facing },
                property.parkingType && { label: "Parking", value: `${property.parkingType}${property.parkingSlots ? ` (${property.parkingSlots})` : ""}` },
                property.age && { label: "Age", value: property.age },
              ].filter(Boolean).map((f) => (
                <div key={f.label} className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                  <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>{f.label}</p>
                  <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{f.value}</p>
                </div>
              ))}
            </div>

            {/* ── Land Due Diligence & Legal Verification Banner (for Plots / Land) ── */}
            {isLandType(property.type) && (
              <div className="mb-8 p-5 rounded-2xl bg-gradient-to-r from-blue-50/90 to-indigo-50/80 border border-blue-200/90 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-[#1565C0] text-white uppercase tracking-wider">
                      ⚖️ Land Due Diligence
                    </span>
                    <span className="text-xs font-bold text-blue-950">
                      30-Year Title Search, Encumbrance & Boundary Verification
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 max-w-xl leading-relaxed">
                    Protect your capital before token advance: verified revenue extract (Patta / RoR), Nil-Encumbrance Certificate (EC), Master Plan conversion zoning status, and physical GPS boundary demarcation.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("land-develop")}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[#1565C0] hover:bg-[#0D47A1] shadow transition shrink-0 cursor-pointer"
                >
                  Request Due Diligence Report →
                </button>
              </div>
            )}

            {/* ── Project Unit Configurations & Price Ranges (Section 4 & Requirement 7 & 8) ── */}
            <ProjectHighlights property={property} comparable={comparable} onEnquire={(u) => onNavigate && onNavigate("contact", { property, intent: "contact", unit: u })} />

            {/* ── Available Units & Other Listings in this Project (Requirement 8) ── */}
            {projectListings.length > 0 && (
              <div className="mb-8 rounded-2xl p-5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Available Units in this Project</h3>
                    <p className="text-xs text-slate-500">Other active listings available in {property.projectName || property.title}</p>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
                    {projectListings.length} {projectListings.length === 1 ? "Other Unit" : "Other Units"} Available
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {projectListings.map((unit) => (
                    <div key={unit.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900 line-clamp-1">{unit.title}</h4>
                          <span className="text-xs font-bold text-blue-700 shrink-0">{unit.price}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 truncate">{unit.location}</p>
                        <div className="flex flex-wrap gap-1.5 mt-3 text-[11px] font-semibold text-slate-600">
                          {unit.bhkLabel && <span className="px-2 py-0.5 rounded bg-slate-100">{unit.bhkLabel}</span>}
                          {unit.carpetArea && <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800">CA: {unit.carpetArea} sqft</span>}
                          {unit.builtUpArea && <span className="px-2 py-0.5 rounded bg-slate-100">BUA: {unit.builtUpArea} sqft</span>}
                          {unit.superBuiltUpArea && <span className="px-2 py-0.5 rounded bg-slate-100">SA: {unit.superBuiltUpArea} sqft</span>}
                          {unit.status && <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">{unit.status}</span>}
                        </div>
                      </div>
                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openSimilar(unit)}
                          className="text-xs font-bold text-blue-600 hover:underline"
                        >
                          View Unit →
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate && onNavigate("contact", { property: unit, intent: "contact" })}
                          className="text-xs font-bold px-3 py-1.5 rounded-lg bg-[#1565C0] text-white hover:bg-[#0D47A1]"
                        >
                          Enquire
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Price & Financial Details (Section 2B) */}
            {(() => {
              const costRows = [
                property.costBase && { label: "Base Cost", value: property.costBase },
                property.costFloorRise && { label: "Floor Rise", value: property.costFloorRise },
                property.costParking && { label: "Parking", value: property.costParking },
                property.costClubhouse && { label: "Clubhouse", value: property.costClubhouse },
                property.costPlc && { label: "PLC", value: property.costPlc },
                property.costGst && { label: "GST", value: property.costGst },
                property.costRegistration && { label: "Registration", value: property.costRegistration },
                property.costMaintenanceDeposit && { label: "Maintenance Deposit", value: property.costMaintenanceDeposit },
                property.costOther && { label: property.costOtherLabel || "Other Charges", value: property.costOther },
              ].filter(Boolean);

              const hasLoanInfo = property.approvedBanks?.length > 0 || property.loanEligibilityNotes;
              const hasInvestmentInfo = property.estimatedMonthlyRent || property.rentalYieldPercent || property.appreciationPotential || property.recommendedHoldingPeriod;

              if (costRows.length === 0 && !hasLoanInfo && !hasInvestmentInfo && !comparable && priceHistory.length <= 1) return null;

              return (
                <div className="mb-8 space-y-6">
                  <h2 className="text-base font-bold" style={{ color: "#1F2937" }}>Price &amp; Financial Details</h2>

                  {costRows.length > 0 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Cost Breakup</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {costRows.map((r) => (
                          <div key={r.label} className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                            <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>{r.label}</p>
                            <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>₹{r.value.toLocaleString("en-IN")}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {comparable && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Comparable Pricing in {property.location}</p>
                      <p className="text-sm" style={{ color: "#1F2937" }}>
                        <span className="font-bold">₹{comparable.min.toLocaleString("en-IN")} – ₹{comparable.max.toLocaleString("en-IN")}</span> per sqft
                        <span style={{ color: "#6B7280" }}> (avg ₹{comparable.avg.toLocaleString("en-IN")}/sqft, based on {comparable.count} other listing{comparable.count === 1 ? "" : "s"} nearby)</span>
                      </p>
                    </div>
                  )}

                  {hasInvestmentInfo && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Investment Indicators</p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {property.estimatedMonthlyRent && (
                          <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                            <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Est. Monthly Rent</p>
                            <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>₹{property.estimatedMonthlyRent.toLocaleString("en-IN")}</p>
                          </div>
                        )}
                        {property.rentalYieldPercent != null && (
                          <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                            <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Rental Yield</p>
                            <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.rentalYieldPercent}%/yr</p>
                          </div>
                        )}
                        {property.appreciationPotential && (
                          <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                            <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Appreciation Potential</p>
                            <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.appreciationPotential}</p>
                          </div>
                        )}
                        {property.recommendedHoldingPeriod && (
                          <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                            <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Recommended Holding Period</p>
                            <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.recommendedHoldingPeriod}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {hasLoanInfo && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Loan Eligibility</p>
                      {property.approvedBanks?.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-2">
                          {property.approvedBanks.map((b) => (
                            <span key={b} className="text-xs font-semibold px-3 py-1 rounded-full" style={{ background: "#F1F5F9", color: "#1F2937" }}>{b}</span>
                          ))}
                        </div>
                      )}
                      {property.loanEligibilityNotes && (
                        <div className="mt-1">
                          <FormattedContent text={property.loanEligibilityNotes} textColor="text-slate-600" />
                        </div>
                      )}
                    </div>
                  )}

                  {priceHistory.length > 1 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Price History</p>
                      <div className="space-y-1.5">
                        {priceHistory.map((h, i) => (
                          <div key={i} className="flex items-center justify-between text-sm">
                            <span style={{ color: "#1F2937" }} className="font-semibold">{h.priceLabel}</span>
                            <span style={{ color: "#6B7280" }}>{new Date(h.changedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="text-[11px]" style={{ color: "#9CA3AF" }}>
                    Last updated {new Date(property.updatedAt || property.createdAt || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                </div>
              );
            })()}

            {/* Why This Property? (Section 4 — new) */}
            {property.keyHighlights?.length > 0 && (
              <div className="mb-8 rounded-2xl p-5" style={{ background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
                <h2 className="text-base font-bold mb-3" style={{ color: "#1F2937" }}>Why This Property?</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                  {property.keyHighlights.map((h, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <svg className="w-4 h-4 mt-0.5 shrink-0" fill="none" stroke="#1565C0" strokeWidth={2.5} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      <p className="text-sm font-medium" style={{ color: "#1F2937" }}>{h}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Location */}
            {(property.latitude != null || property.locality || property.city) && (
              <div className="mb-8">
                <h2 className="text-base font-bold mb-3" style={{ color: "#1F2937" }}>Location &amp; Connectivity</h2>

                {property.addressVisibility === "Locality Only" ? (
                  <div className="rounded-xl p-4 mb-3" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                    <p className="text-sm font-semibold" style={{ color: "#1F2937" }}>
                      {[property.locality, property.city].filter(Boolean).join(", ") || property.location}
                    </p>
                    <p className="text-xs mt-1" style={{ color: "#6B7280" }}>Exact address is shared once you get in touch.</p>
                  </div>
                ) : (
                  <LocationMap
                    latitude={property.latitude}
                    longitude={property.longitude}
                    label={property.title}
                    locationQuery={[property.locality, property.city].filter(Boolean).join(", ") || property.location}
                    addressVisibility={property.addressVisibility}
                    listingId={property.dbId || property.id}
                  />
                )}

                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <p className="text-sm" style={{ color: "#6B7280" }}>
                    {[property.landmark && `Near ${property.landmark}`, property.locality, property.city, property.pincode].filter(Boolean).join(" · ") || property.location}
                  </p>
                </div>

                {directionsUrl(property) && property.addressVisibility !== "Locality Only" && (
                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    <a
                      href={directionsUrl(property)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-full transition hover:opacity-90"
                      style={{ background: "#1565C0", color: "#FFFFFF" }}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      Open in Google Maps
                    </a>
                    {ROUTE_MODES.map((r) => (
                      <a key={r.mode} href={directionsUrl(property, r.mode)} target="_blank" rel="noopener noreferrer"
                        className="text-xs font-semibold px-3 py-1.5 rounded-full hover:opacity-80" style={{ background: "#EFF6FF", color: "#1565C0" }}>
                        {r.label}
                      </a>
                    ))}
                  </div>
                )}

                {(property.locationVideoUrl || property.videoUrls?.length > 0) && (
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const targetUrl = property.locationVideoUrl || property.videoUrls?.[0];
                        if (targetUrl) {
                          setShowLocationVideoModal(true);
                        } else {
                          scrollToSection("videos-section");
                        }
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-full hover:opacity-85 transition cursor-pointer"
                      style={{ background: "#F1F5F9", color: "#1F2937", border: "1px solid #E2E8F0" }}
                    >
                      ▶ Watch Location Video in Popup
                    </button>
                  </div>
                )}

                {/* Inline Location Video Player (Requirement 4) */}
                {property.locationVideoUrl && toEmbeddableVideoUrl(property.locationVideoUrl) && (
                  <div className="mt-4 rounded-xl overflow-hidden border border-slate-200 shadow-xs">
                    <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        📍 Neighborhood &amp; Location Video Tour
                      </span>
                      <a href={property.locationVideoUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] text-blue-600 font-semibold hover:underline">
                        Open in YouTube ↗
                      </a>
                    </div>
                    <iframe
                      src={toEmbeddableVideoUrl(property.locationVideoUrl)}
                      title="Location and neighborhood video tour"
                      className="w-full aspect-video bg-black"
                      allowFullScreen
                    />
                  </div>
                )}

                {(property.roadWidth || property.approachRoadDetails || property.publicTransportNotes || property.neighbourhoodProfile) && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
                    {property.roadWidth && (
                      <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                        <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Road Width</p>
                        <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.roadWidth}</p>
                      </div>
                    )}
                    {property.neighbourhoodProfile && (
                      <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                        <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Neighbourhood</p>
                        <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.neighbourhoodProfile}</p>
                      </div>
                    )}
                    {property.approachRoadDetails && (
                      <div className="rounded-xl p-3.5 col-span-2" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                        <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Approach Road</p>
                        <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.approachRoadDetails}</p>
                      </div>
                    )}
                    {property.publicTransportNotes && (
                      <div className="rounded-xl p-3.5 col-span-2 sm:col-span-4" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                        <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Public Transport</p>
                        <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.publicTransportNotes}</p>
                      </div>
                    )}
                  </div>
                )}

                {property.nearbyLandmarks?.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>What's Nearby</p>
                    <div className="flex flex-wrap gap-2 mb-3">
                      <button onClick={() => setActiveLandmarkLayer(null)}
                        className="text-xs font-bold px-3 py-1.5 rounded-full"
                        style={activeLandmarkLayer === null ? { background: "#1565C0", color: "#FFFFFF" } : { background: "#F1F5F9", color: "#1F2937" }}>
                        All
                      </button>
                      {LANDMARK_LAYERS.filter((layer) => property.nearbyLandmarks.some((l) => LANDMARK_LAYER_GROUPS[l.category] === layer)).map((layer) => (
                        <button key={layer} onClick={() => setActiveLandmarkLayer(layer)}
                          className="text-xs font-bold px-3 py-1.5 rounded-full"
                          style={activeLandmarkLayer === layer ? { background: "#1565C0", color: "#FFFFFF" } : { background: "#F1F5F9", color: "#1F2937" }}>
                          {layer}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {property.nearbyLandmarks
                        .filter((l) => activeLandmarkLayer === null || LANDMARK_LAYER_GROUPS[l.category] === activeLandmarkLayer)
                        .map((l, i) => (
                          <div key={i} className="flex items-center justify-between text-sm rounded-lg px-3.5 py-2.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                            <div>
                              <span className="font-semibold" style={{ color: "#1F2937" }}>{l.name || l.category}</span>
                              <span className="text-xs ml-1.5" style={{ color: "#6B7280" }}>({l.category})</span>
                            </div>
                            <span className="text-xs shrink-0 ml-2" style={{ color: "#6B7280" }}>
                              {[l.distance, l.travelTime].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Project & Developer Information (Section 2D) */}
            {(property.developer || property.developerName || property.project || property.projectDescription || property.developerPositioning || property.constructionStage || property.constructionPercent != null || property.constructionUpdates || property.communityType || property.residentProfile || (property.videoReviews && property.videoReviews.length > 0)) && (
              <div className="mb-8 space-y-6">
                <h2 className="text-base font-bold" style={{ color: "#1F2937" }}>Project &amp; Developer</h2>

                {(property.communityType || property.residentProfile || property.project?.communityType || property.project?.residentProfile) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(property.communityType || property.project?.communityType) && (
                      <div className="rounded-xl p-3.5 bg-indigo-50/70 border border-indigo-200 flex items-center gap-3">
                        <span className="w-9 h-9 rounded-lg bg-white border border-indigo-100 flex items-center justify-center text-base shrink-0">🏘️</span>
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Community Type</p>
                          <p className="text-sm font-bold text-slate-900">{property.communityType || property.project?.communityType}</p>
                        </div>
                      </div>
                    )}
                    {(property.residentProfile || property.project?.residentProfile) && (
                      <div className="rounded-xl p-3.5 bg-emerald-50/70 border border-emerald-200 flex items-center gap-3">
                        <span className="w-9 h-9 rounded-lg bg-white border border-emerald-100 flex items-center justify-center text-base shrink-0">👨‍👩‍👧‍👦</span>
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Resident Profile</p>
                          <p className="text-sm font-bold text-slate-900">{property.residentProfile || property.project?.residentProfile}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Developer Profile & Brand Positioning (Item 2) */}
                {(property.developer || property.developerName || property.developerPositioning) && (
                  <div className="rounded-xl p-4" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold" style={{ color: "#1F2937" }}>
                        {property.developer?.name || property.developerName || "Verified Developer"}
                      </p>
                      {(property.developer?.verified || property.verified) && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: "#EFF6FF", color: "#1565C0" }}>✓ Verified Developer</span>
                      )}
                    </div>

                    {(property.developerPositioning || property.developer?.positioning) && (
                      <div className="mt-2.5 p-3.5 rounded-xl bg-blue-50/80 border border-blue-100 flex items-start gap-2.5">
                        <span className="text-blue-600 text-lg font-bold select-none leading-none mt-0.5">“</span>
                        <div className="flex-1 min-w-0">
                          <FormattedContent
                            text={property.developerPositioning || property.developer?.positioning}
                            textColor="text-blue-950 font-medium"
                          />
                        </div>
                      </div>
                    )}

                    {property.developer && (property.developer.experienceYears || property.developer.completedProjectsCount || property.developer.currentProjectsCount) && (
                      <p className="text-xs mt-2" style={{ color: "#6B7280" }}>
                        {[
                          property.developer.experienceYears && `${property.developer.experienceYears}+ years' experience`,
                          property.developer.completedProjectsCount && `${property.developer.completedProjectsCount} completed projects`,
                          property.developer.currentProjectsCount && `${property.developer.currentProjectsCount} ongoing`,
                        ].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {property.developer?.description && (
                      <div className="mt-2.5">
                        <FormattedContent
                          text={property.developer.description}
                          textColor="text-slate-600"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Project Description & Narrative Overview (Item 1) */}
                {(property.projectDescription || property.project?.description) && (
                  <div className="rounded-xl p-5 bg-gradient-to-br from-slate-50 to-white border border-slate-200 shadow-xs">
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-base">🏢</span>
                      <h3 className="text-sm font-bold text-slate-900">Project Overview &amp; Vision</h3>
                    </div>
                    <FormattedContent
                      text={property.projectDescription || property.project?.description}
                      textColor="text-slate-700"
                    />
                  </div>
                )}

                {/* Construction Updates, Progress Bar & Milestones (Item 3) */}
                {((property.constructionPercent != null) || property.constructionStage || property.constructionUpdates || property.project?.constructionStage || property.project?.constructionUpdates || property.status === "Under Construction") && (
                  <div className="rounded-xl p-4 bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Current Construction Stage</span>
                        {(property.constructionStage || property.project?.constructionStage || property.status) && (
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800">
                            {property.constructionStage || property.project?.constructionStage || property.status}
                          </span>
                        )}
                      </div>
                      {property.constructionPercent != null && (
                        <span className="text-sm font-extrabold text-blue-700">
                          {property.constructionPercent}% Completed
                        </span>
                      )}
                    </div>
                    {property.constructionPercent != null && (
                      <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                        <div
                          className="bg-gradient-to-r from-blue-600 to-emerald-500 h-3 rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(0, property.constructionPercent))}%` }}
                        />
                      </div>
                    )}
                    {property.project?.constructionStageVerifiedAt && (
                      <p className="text-[11px] text-slate-500">
                        Stage verified as of {new Date(property.project.constructionStageVerifiedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                      </p>
                    )}
                    {(property.constructionUpdates || property.project?.constructionUpdates) && (
                      <div className="pt-2 border-t border-slate-200/80">
                        <p className="text-xs font-bold text-slate-700 mb-1.5">Latest On-Site Progress Update:</p>
                        <FormattedContent
                          text={property.constructionUpdates || property.project?.constructionUpdates}
                          textColor="text-slate-600"
                        />
                      </div>
                    )}
                    {property.project?.handoverTimeline && (
                      <p className="text-xs text-slate-500 italic">Timeline: {property.project.handoverTimeline}</p>
                    )}
                  </div>
                )}

                {property.project && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {property.project.landAreaAcres && (
                        <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Land Area</p>
                          <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.landAreaAcres} acres</p>
                        </div>
                      )}
                      {property.project.totalTowers && (
                        <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Towers</p>
                          <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.totalTowers}</p>
                        </div>
                      )}
                      {property.project.totalFloors && (
                        <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Floors</p>
                          <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.totalFloors}</p>
                        </div>
                      )}
                      {property.project.totalUnits && (
                        <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Total Units</p>
                          <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.totalUnits}</p>
                        </div>
                      )}
                      {property.project.unitsPerAcre && (
                        <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Density</p>
                          <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.unitsPerAcre} units/acre</p>
                        </div>
                      )}
                      {property.project.homesPerFloor && (
                        <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Homes / Floor</p>
                          <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.homesPerFloor}</p>
                        </div>
                      )}
                      {property.project.openSpacePercent && (
                        <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Open / Green Space</p>
                          <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.openSpacePercent}%</p>
                        </div>
                      )}
                      {property.project.expectedPossessionDate && (
                        <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Expected Possession</p>
                          <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>
                            {new Date(property.project.expectedPossessionDate).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}
                          </p>
                        </div>
                      )}
                    </div>

                    {(property.project.constructionStage || property.project.handoverTimeline) && (
                      <div className="rounded-xl p-4" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                        {property.project.constructionStage && (
                          <p className="text-sm font-bold" style={{ color: "#1F2937" }}>
                            {property.project.constructionStage}
                            {property.project.constructionStageVerifiedAt && (
                              <span className="text-xs font-normal ml-1.5" style={{ color: "#6B7280" }}>
                                · verified {new Date(property.project.constructionStageVerifiedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                              </span>
                            )}
                          </p>
                        )}
                        {property.project.handoverTimeline && (
                          <p className="text-xs mt-1" style={{ color: "#6B7280" }}>{property.project.handoverTimeline}</p>
                        )}
                      </div>
                    )}

                    {property.project.reraNumber && (
                      <div className="rounded-xl p-4" style={{ background: "#F0FDF4", border: "1px solid #BBF7D0" }}>
                        <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#16A34A" }}>RERA Registered</p>
                        <p className="text-sm font-bold mt-1" style={{ color: "#1F2937" }}>
                          {property.project.reraNumber}{property.project.reraState ? ` · ${property.project.reraState}` : ""}
                        </p>
                        {property.project.reraProjectName && (
                          <p className="text-xs mt-0.5" style={{ color: "#6B7280" }}>Registered as: {property.project.reraProjectName}</p>
                        )}
                        {property.project.reraVerificationLink && (
                          <a href={property.project.reraVerificationLink} target="_blank" rel="noopener noreferrer"
                            className="text-xs font-semibold hover:underline inline-block mt-1.5" style={{ color: "#16A34A" }}>
                            Verify on state RERA portal →
                          </a>
                        )}
                      </div>
                    )}

                    {property.project.approvals?.length > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Approvals</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {property.project.approvals.map((a, i) => (
                            <div key={i} className="flex items-center justify-between text-sm rounded-lg px-3.5 py-2.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                              <span className="font-semibold" style={{ color: "#1F2937" }}>{a.name}</span>
                              <span className="text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ml-2"
                                style={a.status === "Approved" ? { background: "#F0FDF4", color: "#16A34A" } : { background: "#FFFBEB", color: "#B45309" }}>
                                {a.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {property.project.documents?.length > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Documents</p>
                        <div className="flex flex-wrap gap-2">
                          {property.project.documents.filter((d) => d.url).map((d, i) => (
                            <a key={i} href={d.url} target="_blank" rel="noopener noreferrer"
                              className="text-xs font-semibold px-3 py-1.5 rounded-full hover:opacity-80" style={{ background: "#EFF6FF", color: "#1565C0" }}>
                              {d.label || d.type} ↓
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {(property.project.structureType || property.project.constructionQuality || property.project.keyMaterials) && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>Construction Quality</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-2">
                          {property.project.structureType && (
                            <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                              <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Structure Type</p>
                              <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.structureType}</p>
                            </div>
                          )}
                          {property.project.constructionQuality && (
                            <div className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                              <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>Quality</p>
                              <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{property.project.constructionQuality}</p>
                            </div>
                          )}
                        </div>
                        {property.project.keyMaterials && (
                          <p className="text-sm" style={{ color: "#6B7280" }}>{property.project.keyMaterials}</p>
                        )}
                      </div>
                    )}

                    {/* YouTube / Video Reviews & Walkthroughs (Item 5) */}
                    {((property.videoReviews && property.videoReviews.length > 0) || (property.project?.videoReviews && property.project.videoReviews.length > 0)) && (
                      <div className="space-y-3 pt-3" style={{ borderTop: "1px solid #E2E8F0" }}>
                        <div className="flex items-center gap-2">
                          <span className="text-base">🎥</span>
                          <h3 className="text-sm font-bold text-slate-900">YouTube &amp; Video Reviews</h3>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {(property.videoReviews?.length ? property.videoReviews : property.project?.videoReviews || []).map((rev, i) => {
                            const embed = toEmbeddableVideoUrl(rev.url);
                            return (
                              <div key={i} className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-xs flex flex-col">
                                {embed ? (
                                  <iframe src={embed} title={rev.title || `Review ${i+1}`} className="w-full aspect-video bg-black" allowFullScreen />
                                ) : (
                                  <a href={rev.url} target="_blank" rel="noopener noreferrer" className="w-full aspect-video bg-slate-900 flex flex-col items-center justify-center text-white text-xs font-bold gap-2 hover:bg-slate-800">
                                    <span className="text-3xl text-red-500">▶</span>
                                    <span>Watch on YouTube ↗</span>
                                  </a>
                                )}
                                <div className="p-3">
                                  <p className="text-xs font-bold text-slate-900 line-clamp-2">{rev.title || "Video Review & Walkthrough"}</p>
                                  {rev.reviewer && <p className="text-[11px] text-slate-500 mt-1 font-medium">By {rev.reviewer}</p>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Specifications — Section 4: merges the old "Property Details"
                facts (Section 2A) with the single-value facts that used to
                sit in "Lifestyle & Convenience" (Section 2F) — parking, EV
                charging, power backup, water source, internet, mobile
                network, pet policy. Checklist-style features from that same
                section (unit features, security, etc.) moved to the
                Amenities section below instead, where they're grouped by
                category alongside everything else. */}
            {(() => {
              const unitLine = [property.projectName, property.towerBlock, property.unitNumberPublic ? property.unitNumber : null]
                .filter(Boolean).join(", ");
              const rows = [
                property.listingCode && { label: "Listing ID", value: property.listingCode },
                unitLine && { label: "Project / Unit", value: unitLine },
                property.listingType && { label: "Listing Type", value: property.listingType },
                property.bathrooms != null && { label: "Bathrooms", value: property.bathrooms },
                property.balconies != null && { label: "Balconies", value: property.balconies },
                property.servantRoom && { label: "Servant Room", value: "Yes" },
                property.carpetArea && { label: "Carpet Area (CA)", value: `${property.carpetArea} sqft` },
                property.builtUpArea && { label: "Built-up Area (BUA)", value: `${property.builtUpArea} sqft` },
                property.superBuiltUpArea && { label: "Sale Area (SA)", value: `${property.superBuiltUpArea} sqft` },
                property.plotArea && { label: "Plot Area", value: formatPlotArea(property.plotArea) || `${property.plotArea} sqft` },
                (property.plotDimensions || (property.plotLength && property.plotWidth)) && { label: "Plot Dimensions", value: property.plotDimensions || `${property.plotLength} ft × ${property.plotWidth} ft` },
                property.plotFrontage && { label: "Frontage", value: `${property.plotFrontage} ft` },
                property.roadWidth && { label: "Road Width", value: `${property.roadWidth} ft` },
                property.plotOpenSides && { label: "Open Sides", value: `${property.plotOpenSides}` },
                property.cornerPlot && { label: "Corner Plot", value: "Yes" },
                property.boundaryWall && { label: "Boundary Wall", value: "Built" },
                property.landUse && { label: "Land-Use Type", value: property.landUse },
                property.plotOrientation && { label: "Plot Orientation", value: property.plotOrientation },
                property.soilType && { label: "Soil Type", value: property.soilType },
                property.waterConnection && { label: "Water Connection", value: property.waterConnection },
                property.electricityConnection && { label: "Electricity Connection", value: property.electricityConnection },
                property.plotApproval && { label: "Approval / Layout", value: property.plotApproval },
                (property.constructionStage || property.project?.constructionStage) && { label: "Construction Stage", value: property.constructionStage || property.project?.constructionStage },
                (property.communityType || property.project?.communityType) && { label: "Community Type", value: property.communityType || property.project?.communityType },
                (property.residentProfile || property.project?.residentProfile) && { label: "Resident Profile", value: property.residentProfile || property.project?.residentProfile },
                property.totalFloors && { label: "Total Floors", value: property.totalFloors },
                property.totalUnits && { label: "Total Units", value: property.totalUnits },
                property.entranceDirection && { label: "Entrance Direction", value: property.entranceDirection },
                property.vastuStatus && property.vastuStatus !== "Not Specified" && { label: "Vastu Status", value: property.vastuStatus },
                property.furnishing && { label: "Furnishing", value: property.furnishing },
                property.condition && { label: "Condition", value: property.condition },
                property.parkingType && { label: "Parking", value: `${property.parkingType}${property.parkingSlots ? ` · ${property.parkingSlots} slot${property.parkingSlots === 1 ? "" : "s"}` : ""}` },
                property.evChargingStatus && { label: "EV Charging", value: property.evChargingStatus },
                property.powerBackupType && { label: "Power Backup", value: property.powerBackupType },
                property.waterSource && { label: "Water Source", value: property.waterSource },
                property.internetReadiness && { label: "Internet", value: property.internetReadiness },
                property.mobileNetworkQuality && { label: "Mobile Network", value: property.mobileNetworkQuality },
                property.petPolicy && { label: "Pet Policy", value: property.petPolicy },
                property.idealFor?.length > 0 && { label: "Ideal For", value: property.idealFor.join(", ") },
                property.investmentCorridor && { label: "Investment Corridor", value: property.investmentCorridor },
              ].filter(Boolean);
              return (
                <div className="mb-8">
                  <h2 className="text-base font-bold mb-3" style={{ color: "#1F2937" }}>About this property</h2>
                  <div className="mb-4">
                    <FormattedContent
                      text={property.description || `This ${property.bhkLabel ? property.bhkLabel + " " : ""}${property.type?.toLowerCase() || "property"} in ${property.location} is listed ${property.transactionType === "Rent" ? "for rent" : "for sale"} by a ${property.postedBy?.toLowerCase() || "verified"} on PropertyBrands${property.area ? `, spanning ${property.area}` : ""}. Reach out below to schedule a visit or speak with our team for more details.`}
                      textColor="text-slate-600"
                    />
                  </div>
                  {property.petPolicyNotes && (
                    <div className="mb-4 p-3 rounded-xl bg-amber-50/60 border border-amber-200/60 text-xs text-amber-900">
                      <p className="font-bold mb-1">🐾 Pet Policy Notes:</p>
                      <FormattedContent text={property.petPolicyNotes} textColor="text-amber-900" />
                    </div>
                  )}

                  {property.investmentCorridor && (
                    <div className="mb-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold">
                      <span>📈</span>
                      <span>Part of <strong>{property.investmentCorridor}</strong> Investment Corridor</span>
                    </div>
                  )}

                  {property.idealFor?.length > 0 && (
                    <div className="mb-5 p-4 rounded-xl" style={{ background: "#F0F9FF", border: "1px solid #BAE6FD" }}>
                      <p className="text-xs font-bold uppercase tracking-wider text-sky-800 mb-2">🎯 Ideal For</p>
                      <div className="flex flex-wrap gap-2">
                        {property.idealFor.map((item) => (
                          <span
                            key={item}
                            className="text-xs font-semibold px-3 py-1 rounded-full bg-white text-sky-700 border border-sky-300 shadow-xs"
                          >
                            ✓ {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {rows.length > 0 && (
                    <>
                      <h3 className="text-sm font-bold mb-3" style={{ color: "#1F2937" }}>Specifications</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {rows.map((r) => (
                          <div key={r.label} className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                            <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>{r.label}</p>
                            <p className="text-sm font-bold mt-0.5" style={{ color: "#1F2937" }}>{r.value}</p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {/* Amenities — Section 4: grouped into Security, Convenience,
                Wellness, Recreation, Sustainability, Accessibility. Pulls
                from the base amenities checklist plus every Section 2F
                feature array via groupedAmenities() (see listings.js), so
                nothing that used to show in the old flat list or the old
                "Lifestyle & Convenience" checklists is lost — just regrouped. */}
            {(() => {
              const groups = groupedAmenities(property);
              const detailsByName = Object.fromEntries((property.amenityDetails || []).map((d) => [d.name, d]));
              const nonEmpty = AMENITY_CATEGORIES.filter((c) => groups[c].length > 0);
              if (nonEmpty.length === 0) return null;
              return (
                <div className="mb-8">
                  <h2 className="text-base font-bold mb-4" style={{ color: "#1F2937" }}>Amenities</h2>
                  <div className="space-y-5">
                    {nonEmpty.map((category) => (
                      <div key={category}>
                        <p className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: "#6B7280" }}>{category}</p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {groups[category].map((a) => {
                            const d = detailsByName[a];
                            return (
                              <div key={a} className="flex items-center gap-2 text-sm px-3 py-2 rounded-lg" style={{ background: "#EFF6FF", color: "#1F2937" }}>
                                <svg className="w-4 h-4 shrink-0" fill="none" stroke="#1565C0" strokeWidth={2.5} viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                </svg>
                                <span>
                                  {a}
                                  {d && (d.status || d.condition) && (
                                    <span className="block text-[10px] font-normal" style={{ color: "#6B7280" }}>
                                      {[d.status, d.condition].filter(Boolean).join(" · ")}
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Legal & Verification Information (Section 2E) */}
            {(() => {
              const rows = [
                property.reraStatus && { label: "RERA Status", value: property.reraStatus },
                property.ownershipType && { label: "Ownership Type", value: property.ownershipType },
                property.titleStatus && { label: "Title Status", value: property.titleStatus },
                property.encumbranceStatus && { label: "Encumbrance", value: property.encumbranceStatus },
                property.occupancyCertificateStatus && { label: "Occupancy Certificate", value: property.occupancyCertificateStatus },
                property.completionCertificateStatus && { label: "Completion Certificate", value: property.completionCertificateStatus },
                property.possessionCertificateStatus && { label: "Possession Certificate", value: property.possessionCertificateStatus },
                property.buildingPlanStatus && { label: "Building Plan", value: property.buildingPlanStatus },
                property.propertyTaxStatus && { label: "Property Tax", value: property.propertyTaxStatus },
                property.utilityConnectionStatus && { label: "Utility Connections", value: property.utilityConnectionStatus },
              ].filter(Boolean);

              if (rows.length === 0 && !property.posterVerified && !legalDisclaimer) return null;

              // Good/warning/neutral color coding for the more common statuses.
              const POSITIVE = new Set(["Registered", "Clear Title", "Verified", "No Encumbrance", "Available", "Approved", "Paid Up to Date", "Connected"]);
              const WARNING = new Set(["Disputed", "Under Litigation", "Not Verified", "Not Available", "Dues Pending", "Not Connected"]);

              return (
                <div className="mb-8 space-y-4">
                  <h2 className="text-base font-bold" style={{ color: "#1F2937" }}>Legal &amp; Verification</h2>

                  {property.posterVerified && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full" style={{ background: "#EFF6FF", color: "#1565C0" }}>
                        ✓ Verified {property.postedBy || "Owner"}
                      </span>
                      {(property.verificationDate || property.verificationSource) && (
                        <span className="text-xs" style={{ color: "#6B7280" }}>
                          {[
                            property.verificationDate && new Date(property.verificationDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
                            property.verificationSource,
                          ].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </div>
                  )}

                  {rows.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {rows.map((r) => (
                        <div key={r.label} className="rounded-xl p-3.5" style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                          <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "#6B7280" }}>{r.label}</p>
                          <p className="text-sm font-bold mt-0.5" style={POSITIVE.has(r.value) ? { color: "#16A34A" } : WARNING.has(r.value) ? { color: "#B45309" } : { color: "#1F2937" }}>
                            {r.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {(property.encumbranceNotes || property.utilityConnectionNotes) && (
                    <p className="text-xs" style={{ color: "#6B7280" }}>
                      {[property.encumbranceNotes, property.utilityConnectionNotes].filter(Boolean).join(" · ")}
                    </p>
                  )}

                  {legalDisclaimer && (
                    <div className="rounded-xl p-4" style={{ background: "#FFFBEB", border: "1px solid #FDE68A" }}>
                      <p className="text-xs leading-relaxed" style={{ color: "#92400E" }}>{legalDisclaimer}</p>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Tags */}
            {property.tags?.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {property.tags.map((t) => (
                  <span key={t} className="text-xs font-semibold px-3 py-1 rounded-full" style={{ background: "#FEF3C7", color: "#F59E0B" }}>{t}</span>
                ))}
              </div>
            )}
          </div>

          {/* ══════════ RIGHT: Sticky buy-box ══════════ */}
          <div className="lg:col-span-1">
            <div className="lg:sticky lg:top-24 rounded-2xl p-6" style={{ border: "1px solid #E2E8F0", background: "#FFFFFF" }}>

              <div className="hidden lg:block mb-3">
                <div className="flex items-start justify-between gap-2">
                  <h1 className="text-lg font-extrabold leading-tight" style={{ color: "#1F2937" }}>{property.title}</h1>
                  {property.verified && (
                    <span className="flex items-center gap-1 text-[10px] font-bold shrink-0" style={{ color: "#1565C0" }}>
                      <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                      Verified
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <p className="text-sm" style={{ color: "#6B7280" }}>{property.location}</p>
                  {directionsUrl(property) && property.addressVisibility !== "Locality Only" && (
                    <a href={directionsUrl(property)} target="_blank" rel="noopener noreferrer"
                      className="text-xs font-semibold shrink-0 hover:underline" style={{ color: "#1565C0" }}>
                      Get Directions
                    </a>
                  )}
                </div>
              </div>

              <div className="flex items-baseline gap-2 mb-1 flex-wrap">
                <span className="text-3xl font-extrabold" style={{ color: "#1565C0" }}>{property.price}</span>
                {property.priceNegotiable && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ background: "#F0FDF4", color: "#16A34A" }}>Negotiable</span>
                )}
              </div>
              {property.pricePerSqft && (
                <p className="text-xs mb-1" style={{ color: "#6B7280" }}>
                  ₹{property.pricePerSqft.toLocaleString("en-IN")}/sqft{property.priceType ? ` · ${property.priceType}` : ""}
                </p>
              )}
              {property.transactionType === "Rent" && (
                <p className="text-xs mb-4" style={{ color: "#6B7280" }}>
                  {property.securityDeposit
                    ? `+ ₹${property.securityDeposit.toLocaleString("en-IN")} security deposit`
                    : "+ security deposit"}
                  {property.maintenanceAmount ? ` & ₹${property.maintenanceAmount.toLocaleString("en-IN")}/${(property.maintenanceFrequency || "month").toLowerCase()} maintenance` : " & maintenance, as applicable"}
                </p>
              )}
              {property.transactionType !== "Rent" && (
                estimatedMonthlyEmi(property) ? (
                  <div className="mb-4">
                    <p className="text-xs" style={{ color: "#6B7280" }}>
                      Est. EMI <span className="font-bold" style={{ color: "#1F2937" }}>{estimatedMonthlyEmi(property)}/mo</span>
                      {downPaymentEstimate(property) && <> · Down payment <span className="font-bold" style={{ color: "#1F2937" }}>{downPaymentEstimate(property)}</span></>}
                      {" "}·{" "}
                      <button onClick={() => onNavigate && onNavigate("investment-advisory", "emi-calculator")} className="font-semibold hover:underline" style={{ color: "#1565C0" }}>
                        Calculate exactly
                      </button>
                    </p>
                    <p className="text-[11px] mt-0.5" style={{ color: "#9CA3AF" }}>{emiAssumptionsText(property)}</p>
                  </div>
                ) : (
                  <div className="mb-4" />
                )
              )}

              <div className="flex flex-col gap-2.5">
                <button
                  onClick={() => onNavigate && onNavigate("contact", { subject: contactSubject, property, intent: "contact" })}
                  className="w-full py-3 rounded-xl text-sm font-bold transition-all"
                  style={{ background: "#1565C0", color: "#FFFFFF" }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "#0D47A1"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "#1565C0"}
                >
                  Contact {property.postedBy || "Owner"}
                </button>
                <button
                  onClick={() => onNavigate && onNavigate("contact", { subject: contactSubject, property, intent: "site-visit" })}
                  className="w-full py-3 rounded-xl text-sm font-bold transition-all"
                  style={{ background: "#FFFFFF", color: "#1565C0", border: "1.5px solid #1565C0" }}
                >
                  Schedule a Site Visit
                </button>
                <button
                  type="button"
                  onClick={openBrochureRequest}
                  className="w-full py-3 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm hover:shadow"
                  style={{ background: "#FFFFFF", color: "#1565C0", border: "1.5px solid #1565C0" }}
                >
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" />
                  </svg>
                  Download Brochure
                </button>
                <button
                  onClick={() => onNavigate && onNavigate("contact", { subject: contactSubject, property, intent: "callback" })}
                  className="text-xs font-semibold hover:underline text-center"
                  style={{ color: "#6B7280" }}
                >
                  Prefer a callback instead? Request one →
                </button>
                <button
                  onClick={() => toggleSaveProperty(property)}
                  className="w-full py-3 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2"
                  style={{ background: "#F8FAFC", color: saved ? "#1565C0" : "#1F2937", border: "1px solid #E2E8F0" }}
                >
                  <svg className="w-4 h-4" fill={saved ? "#1565C0" : "none"} stroke={saved ? "#1565C0" : "#1F2937"} strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                  </svg>
                  {saved ? "Saved" : "Save Property"}
                </button>
                <button
                  onClick={() => toggleCompare(property)}
                  disabled={!comparingThis && compareItems.length >= maxCompare}
                  className="w-full py-3 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 disabled:opacity-40"
                  style={{ background: "#F8FAFC", color: comparingThis ? "#1565C0" : "#1F2937", border: "1px solid #E2E8F0" }}
                >
                  {comparingThis ? "✓ Added to Compare" : "Add to Compare"}
                </button>

                {(() => {
                  const poster = resolvePoster(property);
                  if (!poster) return null;
                  const showMethod = (m) => poster.preferredContactMethods.includes(m);
                  const waMessage = encodeURIComponent(`Hi, I'm interested in ${property.title} (${property.location}, ${property.price}). Is it still available?`);
                  const waDigits = (poster.phone || "").replace(/\D/g, "");

                  return (
                    <div className="pt-4 mt-1" style={{ borderTop: "1px solid #E2E8F0" }}>
                      <div className="flex items-center gap-3 mb-3">
                        {poster.photoUrl ? (
                          <img src={poster.photoUrl} alt="" className="w-11 h-11 rounded-full object-cover shrink-0" />
                        ) : (
                          <div className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold shrink-0" style={{ background: "#EFF6FF", color: "#1565C0" }}>
                            {poster.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-bold truncate" style={{ color: "#1F2937" }}>{poster.name}</p>
                            {poster.verified && (
                              <svg className="w-3.5 h-3.5 fill-current shrink-0" style={{ color: "#1565C0" }} viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                              </svg>
                            )}
                          </div>
                          <p className="text-xs truncate" style={{ color: "#6B7280" }}>{poster.company || property.postedBy || "Owner"}</p>
                        </div>
                      </div>

                      {(poster.rating > 0 || poster.experience || poster.responseTime) && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs mb-2" style={{ color: "#6B7280" }}>
                          {poster.rating > 0 && <span>★ {poster.rating.toFixed(1)}</span>}
                          {poster.experience && <span>{poster.experience} experience</span>}
                          {poster.responseTime && <span>Responds {poster.responseTime}</span>}
                        </div>
                      )}
                      {poster.reraNumber && <p className="text-xs mb-1" style={{ color: "#6B7280" }}>RERA: {poster.reraNumber}</p>}
                      {poster.areasServed?.length > 0 && (
                        <p className="text-xs mb-1" style={{ color: "#6B7280" }}>Serves {poster.areasServed.slice(0, 3).join(", ")}{poster.areasServed.length > 3 ? " +more" : ""}</p>
                      )}
                      {poster.availabilityNotes && <p className="text-xs mb-3" style={{ color: "#6B7280" }}>🕐 {poster.availabilityNotes}</p>}

                      <div className="flex flex-wrap gap-2">
                        {poster.phone && showMethod("Call") && (
                          phoneRevealed || !poster.phoneMaskingEnabled ? (
                            <a href={`tel:${poster.phone}`} className="text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "#EFF6FF", color: "#1565C0" }}>
                              📞 {poster.phone}
                            </a>
                          ) : (
                            <button onClick={() => setPhoneRevealed(true)} className="text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "#EFF6FF", color: "#1565C0" }}>
                              📞 {maskPhone(poster.phone)} · Reveal
                            </button>
                          )
                        )}
                        {poster.phone && showMethod("WhatsApp") && (
                          <a href={`https://wa.me/${waDigits}?text=${waMessage}`} target="_blank" rel="noopener noreferrer"
                            className="text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "#F0FDF4", color: "#16A34A" }}>
                            WhatsApp
                          </a>
                        )}
                        {poster.email && showMethod("Email") && (
                          <a href={`mailto:${poster.email}?subject=${encodeURIComponent(`Enquiry: ${property.title}`)}`}
                            className="text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "#F8FAFC", color: "#1F2937", border: "1px solid #E2E8F0" }}>
                            Email
                          </a>
                        )}
                        {showMethod("Chat") && (
                          <button onClick={() => onNavigate && onNavigate("contact", { subject: contactSubject, property, intent: "contact" })}
                            className="text-xs font-bold px-3 py-2 rounded-lg" style={{ background: "#F8FAFC", color: "#1F2937", border: "1px solid #E2E8F0" }}>
                            Chat / Send Message
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="mt-5 pt-5 flex items-center justify-between text-xs" style={{ borderTop: "1px solid #E2E8F0", color: "#6B7280" }}>
                <span>Posted by <span className="font-semibold" style={{ color: "#1F2937" }}>{property.postedBy || "—"}</span></span>
                <span>{property.postedDays === 0 ? "Today" : `${property.postedDays}d ago`}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Advertisement Banner ── */}
        <div className="mt-12">
          <AdvertisementBanner placement="detail" onNavigate={onNavigate} />
        </div>

        {/* ── Similar Properties ── */}
        {similar.length > 0 && (
          <div className="mt-14">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <h2 className="text-lg font-bold" style={{ color: "#1F2937" }}>Similar Properties</h2>
              <p className="text-xs" style={{ color: "#6B7280" }}>
                Tap "+ Compare" on up to {maxCompare} properties{compareItems.length > 0 && (
                  <> — <button onClick={() => onNavigate && onNavigate("compare")} className="font-bold hover:underline" style={{ color: "#1565C0" }}>view comparison ({compareItems.length}) →</button></>
                )}
              </p>
            </div>
            <div className="flex gap-4 overflow-x-auto pb-2" style={{ scrollbarWidth: "none" }}>
              {similar.map((p) => <SimilarCard key={p.id} property={p} onOpen={openSimilar} />)}
            </div>
          </div>
        )}

        {/* ── Report listing ── */}
        <div className="mt-10 text-center">
          <button onClick={() => onNavigate && onNavigate("contact", "other")} className="text-xs hover:underline" style={{ color: "#6B7280" }}>
            Something wrong with this listing? Report it
          </button>
        </div>
      </div>

      {/* ── Sticky mobile CTA bar (Section 4): Call, WhatsApp, Schedule
          Visit, Save — always reachable without hunting through the page. ── */}
      <div className="fixed bottom-0 left-0 right-0 z-40 lg:hidden" style={{ background: "#FFFFFF", borderTop: "1px solid #E2E8F0", boxShadow: "0 -2px 10px rgba(31,41,55,0.08)" }}>
        <div className="grid grid-cols-4 gap-1 px-2 py-2">
          {poster?.phone ? (
            (phoneRevealed || !poster.phoneMaskingEnabled) ? (
              <a href={`tel:${poster.phone}`} className="flex flex-col items-center gap-0.5 py-1.5 rounded-lg">
                <span className="text-base leading-none">📞</span>
                <span className="text-[10px] font-bold" style={{ color: "#1565C0" }}>Call</span>
              </a>
            ) : (
              <button onClick={() => setPhoneRevealed(true)} className="flex flex-col items-center gap-0.5 py-1.5 rounded-lg">
                <span className="text-base leading-none">📞</span>
                <span className="text-[10px] font-bold" style={{ color: "#1565C0" }}>Call</span>
              </button>
            )
          ) : (
            <button onClick={() => onNavigate && onNavigate("contact", { property, intent: "contact" })} className="flex flex-col items-center gap-0.5 py-1.5 rounded-lg">
              <span className="text-base leading-none">📞</span>
              <span className="text-[10px] font-bold" style={{ color: "#1565C0" }}>Call</span>
            </button>
          )}
          {poster?.phone ? (
            <a href={`https://wa.me/${poster.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi, I'm interested in ${property.title} (${property.location}, ${property.price}). Is it still available?`)}`}
              target="_blank" rel="noopener noreferrer" className="flex flex-col items-center gap-0.5 py-1.5 rounded-lg">
              <span className="text-base leading-none">💬</span>
              <span className="text-[10px] font-bold" style={{ color: "#16A34A" }}>WhatsApp</span>
            </a>
          ) : (
            <div />
          )}
          <button onClick={() => onNavigate && onNavigate("contact", { property, intent: "site-visit" })} className="flex flex-col items-center gap-0.5 py-1.5 rounded-lg">
            <span className="text-base leading-none">📅</span>
            <span className="text-[10px] font-bold" style={{ color: "#1F2937" }}>Visit</span>
          </button>
          <button onClick={() => toggleSaveProperty(property)} className="flex flex-col items-center gap-0.5 py-1.5 rounded-lg">
            <svg className="w-[18px] h-[18px]" fill={saved ? "#1565C0" : "none"} stroke={saved ? "#1565C0" : "#1F2937"} strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
            <span className="text-[10px] font-bold" style={{ color: saved ? "#1565C0" : "#1F2937" }}>{saved ? "Saved" : "Save"}</span>
          </button>
        </div>
      </div>

      {/* ── Location Video Modal ── */}
      {showLocationVideoModal && (() => {
        const videoSrc = property.locationVideoUrl || property.videoUrls?.[0];
        const embedUrl = toEmbeddableVideoUrl(videoSrc);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in" onClick={() => setShowLocationVideoModal(false)}>
            <div className="relative w-full max-w-3xl bg-black rounded-2xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-4 py-3 bg-neutral-900 border-b border-neutral-800 text-white">
                <p className="text-sm font-bold truncate">Location Video · {property.title}</p>
                <button
                  type="button"
                  onClick={() => setShowLocationVideoModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-white transition"
                >
                  ✕
                </button>
              </div>
              <div className="aspect-video w-full bg-black">
                {embedUrl ? (
                  <iframe src={`${embedUrl}?autoplay=1`} title="Location Video" className="w-full h-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full p-6 text-center text-white">
                    <p className="text-sm mb-4">Click below to open the video in an external player:</p>
                    <a href={videoSrc} target="_blank" rel="noopener noreferrer" className="px-6 py-2.5 rounded-xl font-bold bg-[#1565C0] text-white hover:bg-[#0D47A1] transition">
                      Open Video ↗
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Request Brochure form ── */}
      {showBrochureForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm animate-fade-in" onClick={() => setShowBrochureForm(false)}>
          <form
            onSubmit={submitBrochureRequest}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md max-h-[92vh] overflow-y-auto bg-white rounded-3xl shadow-2xl"
            noValidate
          >
            <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <p className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-[#1565C0] uppercase tracking-wider inline-block">Request Brochure</p>
                <p className="text-sm font-bold text-slate-800 mt-1.5 truncate">{property.title}</p>
                <p className="text-xs text-slate-500 truncate">{property.location}</p>
              </div>
              <button type="button" onClick={() => setShowBrochureForm(false)} aria-label="Close"
                className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 transition">✕</button>
            </div>

            <div className="px-6 py-5 space-y-3.5">
              <p className="text-xs text-slate-600">Tell us a little about what you're looking for and the brochure opens right away. Our team may follow up with details about this property.</p>
              <div>
                <label htmlFor="brochure-name" className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
                <input id="brochure-name" type="text" autoComplete="name" value={brochureForm.name}
                  onChange={(e) => setBrochureForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none" />
              </div>
              <div>
                <label htmlFor="brochure-phone" className="block text-xs font-bold text-slate-700 mb-1">Mobile Number *</label>
                <input id="brochure-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile number" value={brochureForm.phone}
                  onChange={(e) => setBrochureForm((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none" />
              </div>
              <div>
                <label htmlFor="brochure-email" className="block text-xs font-bold text-slate-700 mb-1">Email <span className="font-normal text-slate-400">(optional)</span></label>
                <input id="brochure-email" type="email" autoComplete="email" value={brochureForm.email}
                  onChange={(e) => setBrochureForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none" />
              </div>
              <div className="grid grid-cols-1 gap-3.5">
                <div>
                  <label htmlFor="brochure-purpose" className="block text-xs font-bold text-slate-700 mb-1">I'm interested in</label>
                  <select id="brochure-purpose" value={brochureForm.purpose}
                    onChange={(e) => setBrochureForm((f) => ({ ...f, purpose: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none">
                    <option value="">Select (optional)</option>
                    {(BROCHURE_PURPOSES[property.transactionType] || BROCHURE_PURPOSES.Buy).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="brochure-timeline" className="block text-xs font-bold text-slate-700 mb-1">{property.transactionType === "Rent" ? "Planning to move in" : "Planning to buy"}</label>
                    <select id="brochure-timeline" value={brochureForm.timeline}
                      onChange={(e) => setBrochureForm((f) => ({ ...f, timeline: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none">
                      <option value="">Select (optional)</option>
                      {(BROCHURE_TIMELINES[property.transactionType] || BROCHURE_TIMELINES.Buy).map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="brochure-time" className="block text-xs font-bold text-slate-700 mb-1">Best time to call</label>
                    <select id="brochure-time" value={brochureForm.contactTime}
                      onChange={(e) => setBrochureForm((f) => ({ ...f, contactTime: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none">
                      {BROCHURE_CONTACT_TIMES.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="brochure-message" className="block text-xs font-bold text-slate-700 mb-1">Message <span className="font-normal text-slate-400">(optional)</span></label>
                  <textarea id="brochure-message" rows={3} maxLength={500} value={brochureForm.message}
                    placeholder="Anything you'd like to know — price negotiation, site visit, payment plan, loan help…"
                    onChange={(e) => setBrochureForm((f) => ({ ...f, message: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none resize-none" />
                </div>
              </div>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input type="checkbox" checked={brochureForm.consent}
                  onChange={(e) => setBrochureForm((f) => ({ ...f, consent: e.target.checked }))}
                  className="mt-0.5 w-4 h-4 rounded shrink-0" />
                <span className="text-[11px] leading-snug text-slate-600">
                  I agree to be contacted by PropertyBrands about this property by phone, SMS, WhatsApp or email.
                </span>
              </label>
              {brochureFormError && <p role="alert" className="text-xs font-semibold text-red-600">{brochureFormError}</p>}
              <button type="submit" disabled={brochureSubmitting}
                className="w-full py-3 rounded-xl text-sm font-bold text-white bg-[#1565C0] hover:bg-[#0D47A1] disabled:opacity-60 transition">
                {brochureSubmitting ? "Sending…" : "Get Brochure"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Brochure Viewer & Downloader Modal ── */}
      {showBrochureModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm animate-fade-in" onClick={() => setShowBrochureModal(false)}>
          <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col bg-white rounded-3xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="min-w-0 pr-4">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-[#1565C0] uppercase tracking-wider">
                    Official Brochure
                  </span>
                  <p className="text-sm font-bold text-slate-800 truncate">{property.title}</p>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 truncate">{property.location}</p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {property.brochureUrl ? (
                  <a
                    href={property.brochureUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#1565C0] hover:bg-[#0D47A1] shadow-sm transition cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                    Open Full Brochure ↗
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={handleBrochureDownload}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#1565C0] hover:bg-[#0D47A1] shadow-sm transition cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" />
                    </svg>
                    Download PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleBrochurePrint}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition cursor-pointer"
                >
                  🖨️ Print
                </button>
                <button
                  type="button"
                  onClick={() => setShowBrochureModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 transition"
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>
            </div>

            {brochureNote && (
              <p className="px-6 py-2 text-xs font-semibold bg-amber-50 text-amber-800 border-b border-amber-200 shrink-0">{brochureNote}</p>
            )}

            {/* Modal Content / Preview */}
            <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
              {property.brochureUrl ? (
                <div className="w-full h-[68vh] bg-white rounded-2xl overflow-hidden shadow-inner border border-slate-200">
                  {isImageUrl(property.brochureUrl) ? (
                    <img src={property.brochureUrl} alt="Brochure preview" className="w-full h-full object-contain p-2" />
                  ) : (
                    <iframe
                      src={toGoogleDrivePreviewUrl(property.brochureUrl)}
                      title="Property Brochure"
                      className="w-full h-full border-0"
                      allow="autoplay"
                    />
                  )}
                </div>
              ) : (
                /* Beautiful Property Factsheet Brochure */
                <div ref={brochureSheetRef} className="max-w-3xl mx-auto bg-white rounded-2xl p-8 border border-slate-200 shadow-md print:shadow-none print:border-0">
                  {/* Brand header */}
                  <div className="flex items-center justify-between pb-6 border-b border-slate-200">
                    <img src="/cropped_logo.png" alt="PropertyBrands" className="h-10 w-auto object-contain" />
                    <div className="text-right">
                      <span className="text-[10px] font-bold tracking-widest text-[#1565C0] uppercase block">Verified Property Sheet</span>
                      <span className="text-xs text-slate-500">ID: {property.dbId?.slice(0, 8) || property.id}</span>
                    </div>
                  </div>

                  {/* Title & Cover */}
                  <div className="py-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                      <div>
                        <h2 className="text-2xl font-extrabold text-slate-900">{property.title}</h2>
                        <p className="text-sm text-slate-600 mt-1">📍 {property.location}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-black text-[#1565C0]">{property.price}</p>
                        {property.pricePerSqft && <p className="text-xs text-slate-500">₹{Math.round(property.pricePerSqft).toLocaleString("en-IN")}/sq.ft</p>}
                      </div>
                    </div>

                    {property.images?.[0] && (
                      <div className="h-64 sm:h-80 rounded-2xl overflow-hidden mb-6 shadow-sm">
                        <img src={property.images[0]} alt={property.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                  </div>

                  {/* Key Highlights Table */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6 p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase">{isLandType(property.type) ? "Property Type" : "Configuration"}</p>
                      <p className="text-sm font-bold text-slate-800">{property.bhkLabel || property.type}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase">Super Area</p>
                      <p className="text-sm font-bold text-slate-800">{property.area || "On Request"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase">Possession</p>
                      <p className="text-sm font-bold text-slate-800">{property.status || "Ready"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase">Facing</p>
                      <p className="text-sm font-bold text-slate-800">{property.facing || "North-East"}</p>
                    </div>
                  </div>

                  {/* Amenities */}
                  {property.amenities?.length > 0 && (
                    <div className="mb-6">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Key Features &amp; Amenities</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {property.amenities.slice(0, 9).map((amenity) => (
                          <div key={amenity} className="flex items-center gap-1.5 text-xs text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                            <span className="text-[#1565C0] font-bold">✓</span> {amenity}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Developer & Legal */}
                  <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-100 text-xs text-slate-700 space-y-1">
                    <p className="font-bold text-[#1565C0]">Developer: {property.developer?.name || property.developerName || "Verified Partner Developer"}</p>
                    {property.project?.reraNumber && <p>RERA Registration Number: <span className="font-semibold">{property.project.reraNumber}</span></p>}
                    <p className="text-[11px] text-slate-500 pt-1">For site visits &amp; inquiries: contact info@propertybrands.in | +91 99372 91200</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
