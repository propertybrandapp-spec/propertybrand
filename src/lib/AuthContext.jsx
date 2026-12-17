import { createContext, useContext, useState, useEffect } from "react";
import { supabase, safeQuery } from "./supabaseClient";
import { submitLead } from "./leads";

// ── Auth Context ─────────────────────────────────────────────────────────────
// Wraps the entire public site (see App.jsx wiring instructions). Any
// component can call useAuth() to read the logged-in client's session/profile
// or trigger sign in / sign up / sign out — without prop-drilling through
// every layer of Navbar → Hero → etc.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check for an existing session on first load (so refresh doesn't log you out)
    safeQuery(supabase.auth.getSession()).then(async ({ data }) => {
      const session = data?.session || null;
      setSession(session);
      if (session) {
        const prof = await fetchProfile(session.user.id);
        await recordVisitorSignIn(session, prof);
      }
      setLoading(false);
    });

    // Keep state in sync with login/logout events fired anywhere in the app
    const { data: listener } = supabase.auth.onAuthStateChange(async (event, session) => {
      setSession(session);
      if (session) {
        const prof = await fetchProfile(session.user.id);
        if (event === "SIGNED_IN") {
          await recordVisitorSignIn(session, prof);
        }
      } else {
        setProfile(null);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function fetchProfile(userId) {
    const { data } = await safeQuery(
      supabase.from("client_profiles").select("*").eq("id", userId).single()
    );
    setProfile(data);
    return data;
  }

  // Captures Google / visitor sign-in details into client_profiles and notifies
  // the Admin Panel (Admin Leads & Notifications bell) once per sign-in session.
  async function recordVisitorSignIn(activeSession, existingProfile) {
    const user = activeSession?.user;
    if (!user?.id) return;

    const provider = user.app_metadata?.provider || (user.identities?.[0]?.provider) || "email";
    const meta = user.user_metadata || {};
    const fullName =
      existingProfile?.full_name && existingProfile.full_name !== "New User"
        ? existingProfile.full_name
        : meta.full_name || meta.name || user.email?.split("@")[0] || "Website Visitor";
    const avatarUrl = existingProfile?.avatar_url || meta.avatar_url || meta.picture || null;
    const phone = existingProfile?.phone || meta.phone || "";
    const email = user.email || existingProfile?.email || "";

    let signinSource = "Website Sign-In";
    let visitedPage = "";
    try {
      signinSource = window.sessionStorage.getItem("pb_signin_source") || signinSource;
      visitedPage = window.sessionStorage.getItem("pb_signin_page") || window.location.hash || "#/home";
    } catch {}

    // Skip duplicating if we already logged this signed-in user on this browser session
    const logKey = `pb_visitor_signin_logged_${user.id}`;
    try {
      if (window.localStorage.getItem(logKey)) return;
      window.localStorage.setItem(logKey, String(Date.now()));
    } catch {}

    // Best-effort sync of richer fields on client_profiles (safe even before migration_042)
    try {
      await safeQuery(
        supabase
          .from("client_profiles")
          .upsert(
            {
              id: user.id,
              full_name: fullName,
              phone: phone || null,
              avatar_url: avatarUrl,
              email: email || null,
              signin_provider: provider,
              signin_source: signinSource,
              last_seen_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          )
      );
    } catch {}

    const tagPrefix = provider === "google" ? "[GOOGLE SIGN-IN]" : "[VISITOR SIGN-IN]";
    await submitLead({
      name: fullName,
      phone: phone || (provider === "google" ? "Google Sign-In" : "Not provided"),
      email: email || null,
      interest: [
        `${tagPrefix} Signed in via ${signinSource}`,
        email && `Email: ${email}`,
        `Provider: ${provider === "google" ? "Google" : provider}`,
        visitedPage && `Page: ${visitedPage}`,
      ]
        .filter(Boolean)
        .join(" | "),
      source: "Website",
    }).catch(() => {});

    try {
      window.sessionStorage.removeItem("pb_signin_source");
      window.sessionStorage.removeItem("pb_signin_page");
    } catch {}
  }

  // ── Sign up: creates the auth.users row; the DB trigger (see schema.sql)
  // automatically creates the matching client_profiles row.
  async function signUp({ email, password, fullName, phone }) {
    const { data, error } = await safeQuery(
      supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, phone },
        },
      })
    );
    return { data, error };
  }

  async function signIn({ email, password }) {
    const { data, error } = await safeQuery(supabase.auth.signInWithPassword({ email, password }));
    return { data, error };
  }

  async function signInWithGoogle(sourceLabel = "Auth Modal") {
    try {
      window.sessionStorage.setItem("pb_signin_source", sourceLabel);
      window.sessionStorage.setItem("pb_signin_page", window.location.hash || "#/home");
    } catch {}
    const { data, error } = await safeQuery(
      supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      })
    );
    return { data, error };
  }

  async function signOut() {
    const uid = session?.user?.id;
    await safeQuery(supabase.auth.signOut());
    if (uid) {
      try { window.localStorage.removeItem(`pb_visitor_signin_logged_${uid}`); } catch {}
    }
    setSession(null);
    setProfile(null);
  }

  async function updateProfile(updates) {
    if (!session) return { error: new Error("Not logged in") };
    const { data, error } = await safeQuery(
      supabase
        .from("client_profiles")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", session.user.id)
        .select()
        .single()
    );
    if (!error) setProfile(data);
    return { data, error };
  }

  const value = {
    session,
    profile,
    loading,
    isLoggedIn: !!session,
    signUp,
    signIn,
    signInWithGoogle,
    signOut,
    updateProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
