"use client";

import { useEffect, useState } from "react";
import { Button, Card, Input, Label } from "@heroui/react";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";

type Props = {
  onLogin: (username: string, password: string) => Promise<void>;
  onOffline?: () => void;
  error: string | null;
};

export function LoginView({ onLogin, onOffline, error }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [shaking, setShaking] = useState(false);

  const usernameValue = username.trim();
  const usernameIssue = attempted && !usernameValue ? "Enter your username." : null;
  const passwordIssue = attempted && !password ? "Enter your password." : null;

  // Shake the card whenever a new failure arrives from the sign-in service.
  useEffect(() => {
    if (!error) return;
    setShaking(true);
    const timer = window.setTimeout(() => setShaking(false), 460);
    return () => window.clearTimeout(timer);
  }, [error]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (!usernameValue || !password) {
      setShaking(true);
      window.setTimeout(() => setShaking(false), 460);
      return;
    }
    setBusy(true);
    try {
      await onLogin(usernameValue, password);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="login-orb login-orb--accent" />
        <div className="login-orb login-orb--warm" />
        <div className="login-grid absolute inset-0" />
      </div>

      <div className="w-full max-w-[420px]">
        <header className="login-rise mb-6 flex flex-col items-center gap-3 text-center">
          <div className="flex size-14 items-center justify-center rounded-xl bg-accent text-accent-foreground shadow-md">
            <Sparkles className="size-7" aria-hidden />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">STOX</h1>
            <p className="mt-1 text-xs font-medium text-muted">
              AI Retail Intelligence · Al Madina
            </p>
          </div>
        </header>

        <Card className={`login-rise login-rise-1 p-6 ${shaking ? "login-shake" : ""}`}>
          <div className="mb-5 flex flex-col gap-1 text-center">
            <h2 className="text-base font-bold text-foreground">Welcome back</h2>
            <p className="text-[12px] text-muted">Sign in with your Al Madina workspace account.</p>
          </div>

          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-4 flex items-start gap-2 rounded-md border border-danger/30 bg-danger-soft/50 px-3 py-2.5"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
              <p className="text-[12px] font-medium leading-relaxed text-foreground">{error}</p>
            </div>
          )}

          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="stox-username"
                className="flex items-center gap-1.5 text-xs text-muted"
              >
                <User className="size-3.5" aria-hidden /> Username
              </Label>
              <Input
                id="stox-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                autoComplete="username"
                autoCapitalize="off"
                spellCheck={false}
                autoFocus
                aria-describedby={usernameIssue ? "stox-username-error" : undefined}
              />
              {usernameIssue && (
                <p id="stox-username-error" className="login-help">
                  {usernameIssue}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="stox-password"
                  className="flex items-center gap-1.5 text-xs text-muted"
                >
                  <Lock className="size-3.5" aria-hidden /> Password
                </Label>
                <button
                  type="button"
                  onClick={() => setRevealed((value) => !value)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted transition-colors hover:text-foreground"
                  aria-label={revealed ? "Hide password" : "Show password"}
                  aria-pressed={revealed}
                >
                  {revealed ? (
                    <EyeOff className="size-3.5" aria-hidden />
                  ) : (
                    <Eye className="size-3.5" aria-hidden />
                  )}
                  {revealed ? "Hide" : "Show"}
                </button>
              </div>
              <Input
                id="stox-password"
                type={revealed ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                aria-describedby={passwordIssue ? "stox-password-error" : undefined}
              />
              {passwordIssue && (
                <p id="stox-password-error" className="login-help">
                  {passwordIssue}
                </p>
              )}
            </div>

            <Button
              type="submit"
              isDisabled={busy}
              className="mt-1 w-full justify-center gap-2"
              aria-busy={busy}
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Signing in…
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="size-4" aria-hidden />
                </>
              )}
            </Button>
          </form>

          <div className="mt-5 flex flex-col items-center gap-3 border-t border-separator pt-4 text-center">
            <p className="text-[11px] text-muted">
              Default bootstrap account: <span className="mono text-foreground">admin</span> /{" "}
              <span className="mono text-foreground">ChangeMe!2026</span> — change it on first login.
            </p>
            {onOffline && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onPress={onOffline}
                className="text-[11px] font-medium text-muted"
              >
                Continue without a workspace connection
              </Button>
            )}
            <p className="flex items-center gap-1.5 text-[10px] text-muted">
              <ShieldCheck className="size-3" aria-hidden />
              Credentials are checked server-side; this window stores only a session ticket.
            </p>
          </div>
        </Card>
      </div>
    </main>
  );
}
