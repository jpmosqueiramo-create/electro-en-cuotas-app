"use client";

import {
  EmailAuthProvider,
  multiFactor,
  reauthenticateWithCredential,
  signOut,
  TotpMultiFactorGenerator,
  type TotpSecret,
} from "firebase/auth";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { auth } from "@/lib/firebase";

export default function AdminSecurityPage() {
  const { user, isAdmin } = useAuth();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [secret, setSecret] = useState<TotpSecret | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [enrolled, setEnrolled] = useState(false);
  const [error, setError] = useState("");

  if (!isAdmin || !user?.email || !user.emailVerified) {
    return <p className="mx-auto max-w-xl p-6">Para configurar Authenticator, ingresá con la cuenta administradora y verificá su correo.</p>;
  }

  const account = user;
  const email = user.email;
  const factor = multiFactor(account);
  const active = enrolled || factor.enrolledFactors.some(item => item.factorId === TotpMultiFactorGenerator.FACTOR_ID);

  async function start(event: React.FormEvent) {
    event.preventDefault();
    if (busy || auth.currentUser?.uid !== account.uid) return;
    setBusy(true);
    setError("");
    setPassword("");
    try {
      await reauthenticateWithCredential(account, EmailAuthProvider.credential(email, password));
      setSecret(await TotpMultiFactorGenerator.generateSecret(await factor.getSession()));
    } catch (cause) {
      const reason = (cause as { code?: string })?.code;
      setError(reason === "auth/operation-not-allowed" || reason === "auth/unsupported-first-factor"
        ? "Firebase todavía no permite configurar Authenticator para esta cuenta."
        : "No pudimos iniciar la configuración. Verificá tu contraseña e intentá nuevamente.");
    } finally {
      setBusy(false);
    }
  }

  async function finish(event: React.FormEvent) {
    event.preventDefault();
    if (!secret || busy || auth.currentUser?.uid !== account.uid || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setError("");
    try {
      await factor.enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code), "Authenticator");
      setSecret(null);
      setEnrolled(true);
    } catch {
      setError("No pudimos vincular el código. Probá con un código vigente o reiniciá la configuración.");
    } finally {
      setCode("");
      setBusy(false);
    }
  }

  async function restartSession() {
    setBusy(true);
    setError("");
    try {
      await signOut(auth);
      router.replace("/login");
    } catch {
      setError("No pudimos cerrar la sesión. Intentá nuevamente.");
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto mt-6 max-w-xl space-y-4 rounded-2xl border border-border-color bg-surface p-6">
      <h1 className="font-heading text-2xl font-bold">Verificación en dos pasos</h1>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {active ? (
        <>
          <p>Authenticator está vinculado a tu cuenta.</p>
          {enrolled && <button type="button" disabled={busy} onClick={restartSession} className="rounded-lg bg-brand-primary px-4 py-2 text-white">Volver a iniciar sesión para probarlo</button>}
        </>
      ) : secret ? (
        <form onSubmit={finish} className="space-y-4">
          <p>En Authenticator, elegí agregar una cuenta con clave de configuración y seleccioná «Basada en tiempo».</p>
          <p>Clave de configuración <code className="block select-all break-all">{secret.secretKey}</code></p>
          <label className="block">
            Código de 6 dígitos
            <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
              value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ""))}
              className="mt-1 block w-full rounded-lg border border-border-color p-2" />
          </label>
          <button type="submit" disabled={busy} className="rounded-lg bg-brand-primary px-4 py-2 text-white">Vincular Authenticator</button>
          <button type="button" disabled={busy} onClick={() => { setSecret(null); setCode(""); setError(""); }} className="ml-4 underline">Cancelar</button>
        </form>
      ) : (
        <form onSubmit={start} className="space-y-4">
          <p>Confirmá tu contraseña para vincular tu aplicación Authenticator.</p>
          <label className="block">
            Contraseña actual
            <input type="password" required autoComplete="current-password" value={password}
              onChange={event => setPassword(event.target.value)} className="mt-1 block w-full rounded-lg border border-border-color p-2" />
          </label>
          <button type="submit" disabled={busy} className="rounded-lg bg-brand-primary px-4 py-2 text-white">Configurar Authenticator</button>
        </form>
      )}
    </section>
  );
}
