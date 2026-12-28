
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { normalizeLoginName } from "@/lib/login-name";

async function getPinAuthEmail(loginName: string) {
  const normalized = normalizeLoginName(loginName);
  if (normalized.includes("@")) return normalized;
  const slug = normalized.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9.-]+/g, "-").replace(/^-+|-+$/g, "");
  const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  const suffix = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 10);
  return `publisher.${slug.slice(0, 30) || "user"}.${suffix}@publisher.invalid`;
}

export default function LoginForm({ initialMode, congregationName }: { initialMode: "pin" | "existing"; congregationName: string | null }) {
  const router = useRouter();
  const supabase = createClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginName, setLoginName] = useState("");
  const [pin, setPin] = useState("");
  const mode = initialMode;
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  async function handlePinLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: await getPinAuthEmail(loginName),
        password: `ministry-publisher-pin:${pin}:v1`,
      });
      if (signInError) {
        setError("Login name or PIN is incorrect.");
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      const { data: profile, error: profileError } = user
        ? await supabase.from("profiles").select("is_active").eq("id", user.id).maybeSingle()
        : { data: null, error: null };
      if (profileError || !profile?.is_active) {
        await supabase.auth.signOut();
        setError("This account is inactive or not linked to a publisher profile.");
        return;
      }
      router.replace("/");
    } catch {
      setError("Could not reach the sign-in service. Check that the app is running and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordReset() {
    setError("");
    setMessage("");

    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }

    setResetLoading(true);

    const { error } = await supabase.auth.resetPasswordForEmail(
      email,
      {
        redirectTo: `${window.location.origin}/auth/callback?next=/update-password`,
      }
    );

    if (error) {
      setError(error.message);
    } else {
      setMessage(
        "If your account is eligible, a password recovery email will be sent. Check your inbox."
      );
    }

    setResetLoading(false);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-100 px-4 py-6">
      <div className="w-full min-w-0 max-w-md rounded-2xl bg-white p-5 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-gray-900">
          JW Ministry Tracker
        </h1>

        {congregationName && <p className="mt-1 break-words text-base font-semibold text-blue-700">{congregationName}</p>}

        <p className="mt-2 text-sm text-gray-500">
          Sign in to access your congregation workspace.
        </p>

        <nav aria-label="Sign-in method" className="mt-8 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
          <a href="/login" aria-current={mode === "pin" ? "page" : undefined} className={`flex min-h-11 items-center justify-center rounded-lg px-2 text-center text-sm font-medium touch-manipulation ${mode === "pin" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"}`}>Publisher PIN</a>
          <a href="/login?mode=existing" aria-current={mode === "existing" ? "page" : undefined} className={`flex min-h-11 items-center justify-center rounded-lg px-2 text-center text-sm font-medium touch-manipulation ${mode === "existing" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"}`}>Existing Account</a>
        </nav>

        <p className="mt-3 text-xs text-gray-600">
          You’ll stay signed in on this device until you log out or your session expires. Use a trusted device.
        </p>

        {mode === "pin" ? <form onSubmit={handlePinLogin} className="mt-5 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">Login name</label>
            <input autoComplete="username" required value={loginName} onChange={(e) => setLoginName(e.target.value)} className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-blue-500" placeholder="Your login name or email" />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">4-digit PIN</label>
            <input autoComplete="current-password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="w-full rounded-lg border border-gray-300 px-4 py-3 font-mono tracking-[0.3em] text-gray-900 outline-none focus:border-blue-500" placeholder="••••" />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50">{loading ? "Signing in..." : "Sign in"}</button>
        </form> : <form onSubmit={handleLogin} className="mt-5 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Email address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-blue-500"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-blue-500"
              placeholder="Enter your password"
            />
          </div>

          <div className="text-right">
            <button
              type="button"
              onClick={handlePasswordReset}
              disabled={resetLoading}
              className="text-sm font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50"
            >
              {resetLoading ? "Sending email..." : "Forgot password?"}
            </button>
          </div>

          {error && (
            <p className="text-sm text-red-600">{error}</p>
          )}

          {message && (
            <p className="text-sm text-green-700">{message}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>}
      </div>
    </main>
  );
}
