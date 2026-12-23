import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function LoginForm({
  signIn,
  logo = "/bibliotheca.svg",
  description = "Sign in to manage private files and sharing.",
  label = "Admin password",
  initialPassword = "",
}: {
  signIn: (password: string) => void | Promise<void>;
  logo?: string;
  description?: ReactNode;
  label?: string;
  initialPassword?: string;
}) {
  const [password, setPassword] = useState(initialPassword);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await signIn(password);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Sign-in failed",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <Card className="w-full max-w-md border-slate-300/80 bg-white/90 shadow-2xl backdrop-blur">
        <CardHeader className="space-y-4 text-center">
          <img src={logo} alt="" className="mx-auto size-16" />
          <div>
            <CardTitle className="text-2xl">Bibliotheca</CardTitle>
            <CardDescription className="mt-2">{description}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            <label className="field-label">
              {label}
              <Input
                type="password"
                autoComplete={initialPassword ? "off" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                autoFocus
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
