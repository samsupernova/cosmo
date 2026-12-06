import { useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { Check, Eye, EyeOff, LogOut, Mail, Pencil, X } from "lucide-react";

import { Input } from "@/components/ui/input";
import {
  sendMagicLinkEmail,
  signInWithPassword,
  signOutAuth,
  signUpWithPassword,
} from "../backend/cosmoBackend";

export function AuthModal({
  user,
  callsign,
  savedCount,
  observerSiteLabel,
  bortleLevel,
  onUpdateCallsign,
  onOpenProfile,
  onClose,
}: {
  user: User | null;
  callsign: string;
  savedCount: number;
  observerSiteLabel: string;
  bortleLevel: number;
  onUpdateCallsign: (nextCallsign: string) => void;
  onOpenProfile?: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup" | "magic">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [nameInput, setNameInput] = useState(callsign === "Wanderer" ? "" : callsign);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(callsign);

  useEffect(() => {
    setDraftName(callsign);
  }, [callsign]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setFeedback(null);

    try {
      if (mode === "magic") {
        const res = await sendMagicLinkEmail(email.trim());
        if (res.ok) {
          setFeedback({
            kind: "ok",
            text: "Sign-in link sent. Check your email inbox to continue.",
          });
        } else {
          setFeedback({ kind: "error", text: res.error ?? "Could not send sign-in link." });
        }
      } else if (mode === "signin") {
        const res = await signInWithPassword(email.trim(), password);
        if (res.ok) {
          onClose();
        } else {
          setFeedback({ kind: "error", text: res.error ?? "Invalid email or password." });
        }
      } else {
        const res = await signUpWithPassword(email.trim(), password, nameInput || "Wanderer");
        if (res.ok) {
          if (res.data?.emailConfirmationRequired) {
            setFeedback({
              kind: "ok",
              text: "Account created. Check your inbox to confirm your email address.",
            });
          } else {
            onClose();
          }
        } else {
          setFeedback({ kind: "error", text: res.error ?? "Could not create account." });
        }
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSaveName(e: FormEvent) {
    e.preventDefault();
    const cleaned = draftName.trim();
    if (cleaned) {
      onUpdateCallsign(cleaned.slice(0, 24));
    }
    setEditingName(false);
  }

  const initial = (callsign.trim() || user?.email || "O").slice(0, 1).toUpperCase();
  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString("en-US", { month: "short", year: "numeric" })
    : "Current";

  const heading = user
    ? "Account"
    : mode === "signin"
      ? "Welcome back"
      : mode === "signup"
        ? "Create your account"
        : "Email sign-in link";

  const subtitle = user
    ? "Manage your observer profile and preferences."
    : mode === "signin"
      ? "Sign in to access saved objects, observation logs, and star systems."
      : mode === "signup"
        ? "Save celestial bookmarks, log sightings, and publish star systems."
        : "Enter your email and we will send a one-click sign-in link.";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="COSMO Account"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-md"
    >
      <div className="w-full max-w-[400px] overflow-hidden rounded-2xl border border-white/[0.1] bg-[#090b10] p-7 shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="font-wordmark text-xs font-bold tracking-[0.24em] text-zinc-300 uppercase">
            COSMO
          </span>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-full text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-5">
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-white">
            {heading}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">{subtitle}</p>
        </div>

        {user ? (
          <div className="mt-6 space-y-5">
            <div className="flex items-center gap-3.5 rounded-xl border border-white/[0.08] bg-[#0d1016] p-4">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-white/[0.14] bg-white/[0.06] font-wordmark text-base font-bold text-white">
                {initial}
              </div>

              <div className="min-w-0 flex-1">
                {editingName ? (
                  <form onSubmit={handleSaveName} className="flex items-center gap-1.5">
                    <Input
                      autoFocus
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      maxLength={24}
                      className="h-8 rounded-md border-white/[0.14] bg-[#090b10] px-2.5 text-xs text-white"
                    />
                    <button
                      type="submit"
                      aria-label="Save name"
                      className="grid size-8 shrink-0 place-items-center rounded-md bg-white text-zinc-950 transition-colors hover:bg-zinc-200"
                    >
                      <Check className="size-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2">
                    <p className="truncate font-display text-base font-semibold text-white">
                      {callsign}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(callsign);
                        setEditingName(true);
                      }}
                      title="Edit display name"
                      aria-label="Edit display name"
                      className="grid size-6 shrink-0 place-items-center rounded text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
                    >
                      <Pencil className="size-3" />
                    </button>
                  </div>
                )}
                <p className="mt-0.5 truncate text-xs text-zinc-400">{user.email}</p>
              </div>
            </div>

            <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#0d1016] text-xs">
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-zinc-400">Saved objects</span>
                <span className="font-mono text-zinc-100 tabular-nums">{savedCount}</span>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="shrink-0 text-zinc-400">Observing site</span>
                <span className="truncate text-right text-zinc-100">
                  {observerSiteLabel} · Bortle {bortleLevel}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-zinc-400">Member since</span>
                <span className="text-zinc-100">{memberSince}</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              {onOpenProfile ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenProfile();
                  }}
                  className="h-10 flex-1 rounded-lg bg-white text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200"
                >
                  Open Profile
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 flex-1 rounded-lg border border-white/[0.09] bg-white/[0.03] text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/[0.07] hover:text-white"
                >
                  Done
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await signOutAuth();
                  onClose();
                }}
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-transparent text-xs font-medium text-zinc-300 transition-colors hover:border-rose-400/35 hover:bg-rose-500/[0.08] hover:text-rose-200"
              >
                <LogOut className="size-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-2 rounded-lg border border-white/[0.08] bg-[#0e1117] p-1">
              {[
                { id: "signin" as const, label: "Sign in" },
                { id: "signup" as const, label: "Create account" },
              ].map((tab) => {
                const active = mode === tab.id || (mode === "magic" && tab.id === "signin");
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id);
                      setFeedback(null);
                    }}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-white/[0.1] text-white"
                        : "text-zinc-500 hover:text-zinc-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === "signup" ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="cosmo-auth-name"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Display name
                  </label>
                  <Input
                    id="cosmo-auth-name"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Your name or callsign"
                    maxLength={24}
                    className="h-10 rounded-lg border-white/[0.1] bg-[#0e1117] px-3.5 text-[13px] text-white placeholder:text-zinc-600 focus:border-white/30"
                  />
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="cosmo-auth-email"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Email
                </label>
                <Input
                  id="cosmo-auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="h-10 rounded-lg border-white/[0.1] bg-[#0e1117] px-3.5 text-[13px] text-white placeholder:text-zinc-600 focus:border-white/30"
                />
              </div>

              {mode !== "magic" ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="cosmo-auth-password"
                      className="block text-xs font-medium text-zinc-300"
                    >
                      Password
                    </label>
                    {mode === "signin" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("magic");
                          setFeedback(null);
                        }}
                        className="text-[11.5px] text-zinc-400 transition-colors hover:text-white"
                      >
                        Use magic link
                      </button>
                    ) : null}
                  </div>
                  <div className="relative">
                    <Input
                      id="cosmo-auth-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="h-10 rounded-lg border-white/[0.1] bg-[#0e1117] pl-3.5 pr-10 text-[13px] text-white placeholder:text-zinc-600 focus:border-white/30"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 transition-colors hover:text-zinc-200"
                    >
                      {showPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setFeedback(null);
                    }}
                    className="text-xs text-zinc-400 transition-colors hover:text-white"
                  >
                    Sign in with password instead
                  </button>
                </div>
              )}

              {feedback ? (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                    feedback.kind === "ok"
                      ? "border-white/[0.14] bg-white/[0.04] text-zinc-200"
                      : "border-rose-500/25 bg-rose-500/[0.08] text-rose-200"
                  }`}
                >
                  {feedback.text}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-white text-[13px] font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-50"
              >
                {mode === "magic" ? <Mail className="size-3.5" /> : null}
                <span>
                  {busy
                    ? mode === "signin"
                      ? "Signing in..."
                      : mode === "signup"
                        ? "Creating account..."
                        : "Sending link..."
                    : mode === "signin"
                      ? "Sign in"
                      : mode === "signup"
                        ? "Create account"
                        : "Send sign-in link"}
                </span>
              </button>
            </form>

            {onOpenProfile ? (
              <div className="mt-4 border-t border-white/[0.07] pt-3.5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenProfile();
                  }}
                  className="text-xs text-zinc-400 transition-colors hover:text-white"
                >
                  Open observer settings &amp; saved page &rarr;
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
