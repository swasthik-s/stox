"use client";

import { useState } from "react";
import { Button, Card, Input, Label } from "@heroui/react";
import { LogIn } from "lucide-react";

type Props = {
  onLogin: (username: string, password: string) => Promise<void>;
  onOffline?: () => void;
  error: string | null;
};

export function LoginView({ onLogin, onOffline, error }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onLogin(username.trim(), password);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm p-6">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <LogIn className="size-5" aria-hidden />
          </div>
          <div>
            <h1 className="text-lg font-bold text-foreground">STOX</h1>
            <p className="text-[11px] text-muted">Sign in to continue</p>
          </div>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div>
            <Label>Username</Label>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="admin" autoFocus />
          </div>
          <div>
            <Label>Password</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
          <Button type="submit" isDisabled={!username || !password || busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          {onOffline && (
            <Button type="button" variant="ghost" onPress={onOffline}>
              Continue in offline mode
            </Button>
          )}
          <p className="text-[11px] text-muted">
            Default bootstrap account: <span className="font-mono">admin</span> / <span className="font-mono">ChangeMe!2026</span>
            (change on first login).
          </p>
        </form>
      </Card>
    </div>
  );
}