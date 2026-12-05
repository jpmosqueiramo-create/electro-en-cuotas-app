"use client";
import { CuentaHogarLogo } from '@/components/CuentaHogarLogo';

import { isAdminEmail } from "@/lib/adminIdentity";

import { useAuth } from "@/components/AuthProvider";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  getAuth,
  getMultiFactorResolver,
  sendEmailVerification,
  signInWithEmailAndPassword,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type MultiFactorResolver,
} from "firebase/auth";
import Link from "next/link";
import { app } from "@/lib/firebase";

export default function LoginPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [dni, setDni] = useState("");
  const [challenge, setChallenge] = useState<MultiFactorResolver | null>(null);
  const [code, setCode] = useState("");

  function cancelChallenge() {
    setChallenge(null);
    setCode("");
    setError("");
  }

  async function verifyCode(event: React.FormEvent) {
    event.preventDefault();
    const factor = challenge?.hints.find(hint => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID);
    if (!challenge || !factor || !/^\d{6}$/.test(code) || cargando) return;

    setCargando(true);
    setError("");
    try {
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(factor.uid, code);
      await challenge.resolveSignIn(assertion);
      cancelChallenge();
    } catch (cause) {
      const errorCode = (cause as { code?: string })?.code;
      if (errorCode === "auth/invalid-multi-factor-session" || errorCode === "auth/multi-factor-session-expired") {
        cancelChallenge();
        setError("La verificación venció. Volvé a ingresar tu contraseña.");
      } else {
        setError("No pudimos verificar el código. Probá con el código vigente de Authenticator.");
      }
    } finally {
      setCode("");
      setCargando(false);
    }
  }
  

  useEffect(() => {
    if (user && !loading) {
      if (isAdminEmail(user.email)) {
        router.push("/admin");
      } else {
        // Si ya está logueado y entra a esta URL, forzamos el rol a cliente
        try {
          localStorage.setItem("userRole", "cliente");
        } catch (e) {
          console.error("LocalStorage error:", e);
        }
        router.push("/cliente");
      }
    }
  }, [user, loading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setCargando(true);
    const auth = getAuth(app);

    try {
      if (isLogin) {
        // Modo Ingresar
        await signInWithEmailAndPassword(auth, email, password);
        if (isAdminEmail(email.trim().toLowerCase())) {
          router.push("/admin");
          return;
        }
        try {
          localStorage.setItem("userRole", "cliente");
        } catch (e) {
          console.error("LocalStorage error:", e);
        }
        // Force immediate routing to avoid useEffect race conditions
        router.push("/cliente");
        return;
      } else {
        // Modo Registro
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        auth.languageCode = "es";
        await sendEmailVerification(userCredential.user);
        
        // Auto-link solicitudes where email and DNI match
        try {
          const { collection, getDocs, query, where, updateDoc, doc } = await import("firebase/firestore");
          const { db } = await import("@/lib/firebase");
          
          const q = query(collection(db, "solicitudes"), where("clienteEmail", "==", email));
          const snap = await getDocs(q);
          for (const d of snap.docs) {
             const data = d.data();
             const requestDni = (data.datosPersonales?.numeroDni || data.numeroDni || "").toString().replace(/\D/g, "");
             const inputDniClean = dni.replace(/\D/g, "");
             if (requestDni === inputDniClean) {
                await updateDoc(doc(db, "solicitudes", d.id), {
                   clienteId: userCredential.user.uid
                });
             }
          }
        } catch (linkErr) {
          console.error("Error auto-linking requests on signup:", linkErr);
        }
        
        alert("¡Cuenta creada exitosamente! Por favor, debes revisar tu correo electrónico (incluyendo SPAM) y hacer clic en el enlace para validar tu cuenta antes de solicitar un crédito.");
      }
    } catch (cause) {
      const errorCode = (cause as { code?: string })?.code;
      if (isLogin && errorCode === "auth/multi-factor-auth-required") {
        const resolver = getMultiFactorResolver(auth, cause as MultiFactorError);
        setPassword("");
        if (resolver.hints.some(hint => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID)) {
          setChallenge(resolver);
        } else {
          setError("Esta cuenta requiere un segundo factor que este portal no admite.");
        }
      } else if (errorCode === "auth/invalid-credential" || errorCode === "auth/user-not-found" || errorCode === "auth/wrong-password") {
        setError("Las credenciales son incorrectas.");
      } else if (errorCode === "auth/email-already-in-use") {
        setError("Este correo ya está registrado. Intenta iniciar sesión.");
      } else if (errorCode === "auth/weak-password") {
        setError("La contraseña debe tener al menos 6 caracteres.");
      } else {
        setError("No pudimos completar la autenticación. Intentá nuevamente.");
      }
    } finally {
      setCargando(false);
    }
  };

  if (loading) return <div className="min-h-screen bg-[#111318] text-white flex items-center justify-center font-sans">Cargando...</div>;

  return (
    <div className="min-h-screen bg-[#111318] text-white flex items-center justify-center p-4 font-sans"> 
 <Link href="/" className="absolute top-8 left-6 md:left-12 text-[#9CA3AF] hover:text-[#FFD21A] flex items-center gap-2 text-sm font-bold transition-colors z-50">← Volver al Catálogo</Link>

      <div className="bg-[#161922] border border-[#222530] p-8 sm:p-10 rounded-3xl w-full max-w-md shadow-xl">
        
        <div className="text-center mb-8">
          <CuentaHogarLogo className="h-24 w-auto mx-auto mb-6 object-contain shadow-2xl rounded-2xl" />
          <h1 className="text-3xl font-bold text-[#FFD21A] mb-2 font-heading">{challenge ? "Verificación en dos pasos" : "Portal de Clientes"}</h1>
          <p className="text-[#9CA3AF] font-normal">{challenge ? "Ingresá el código de tu aplicación Authenticator." : isLogin ? "Accede a tu cuenta" : "Únete y solicita tu crédito hoy"}</p>
        </div>

        {error && (
          <div role="alert" className="bg-red-500/5 border border-red-500 text-red-500 p-3 rounded mb-6 text-sm text-center">
            {error}
          </div>
        )}

        {challenge ? (
          <form onSubmit={verifyCode} className="space-y-4">
            <label htmlFor="authenticator-code" className="block font-bold">Código de 6 dígitos</label>
            <input id="authenticator-code" inputMode="numeric" autoComplete="one-time-code"
              required pattern="[0-9]{6}" maxLength={6} value={code}
              onChange={event => setCode(event.target.value.replace(/\D/g, ""))}
              className="w-full rounded-xl border border-[#222530] bg-[#111318] p-3.5" />
            <button type="submit" disabled={cargando} className="w-full rounded-xl bg-[#123230] p-4 font-bold disabled:opacity-50">
              {cargando ? "Verificando…" : "Verificar código"}
            </button>
            <button type="button" disabled={cargando} onClick={cancelChallenge} className="text-sm text-[#FFD21A]">
              Volver al inicio de sesión
            </button>
          </form>
        ) : <>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-sm mb-1 text-white font-bold">Correo Electrónico</label>
            <input 
              type="email" 
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full bg-[#111318] border border-[#222530] focus:bg-[#161922] focus:border-[#173E3B] focus:ring-2 focus:ring-[#173E3B]/20 rounded-xl p-3.5 text-white placeholder-[#9CA3AF] focus:outline-none font-medium text-base shadow-sm transition-all"
              placeholder="tu@correo.com"
            />
          </div>

          <div>
            <label className="block text-sm mb-1 text-white font-bold">Contraseña</label>
            <input 
              type="password" 
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full bg-[#111318] border border-[#222530] focus:bg-[#161922] focus:border-[#173E3B] focus:ring-2 focus:ring-[#173E3B]/20 rounded-xl p-3.5 text-white placeholder-[#9CA3AF] focus:outline-none font-medium text-base shadow-sm transition-all"
              placeholder="••••••••"
            />
          </div>

          {!isLogin && (
            <div>
              <label className="block text-sm mb-1 text-white font-bold">DNI del Cliente</label>
              <input 
                type="text" 
                required
                value={dni}
                onChange={e => setDni(e.target.value.replace(/\D/g, ""))}
                className="w-full bg-[#111318] border border-[#222530] focus:bg-[#161922] focus:border-[#173E3B] focus:ring-2 focus:ring-[#173E3B]/20 rounded-xl p-3.5 text-white placeholder-[#9CA3AF] focus:outline-none font-mono font-medium text-base shadow-sm transition-all"
                placeholder="Solo números"
              />
            </div>
          )}

          

          <button 
            type="submit" 
            disabled={cargando}
            className="w-full bg-[#111318] hover:bg-[#123230] text-white py-4 rounded-xl font-bold text-base uppercase tracking-wider transition-all disabled:opacity-50 mt-4 shadow-md shadow-[#173E3B]/20 active:scale-95"
          >
            {cargando ? "Autenticando..." : (isLogin ? "Ingresar" : "Registrarme Ahora")}
          </button>
        </form>

        <div className="mt-8 text-center border-t border-[#222530] pt-6">
          <p className="text-sm text-[#9CA3AF]">
            {isLogin ? "¿Eres un cliente nuevo?" : "¿Ya tienes una cuenta validada?"}
          </p>
          <button 
            onClick={() => { setIsLogin(!isLogin); setError(""); }} 
            className="text-[#FFD21A] font-bold hover:underline mt-2 text-sm"
          >
            {isLogin ? "Crear una cuenta gratis" : "Iniciar Sesión"}
          </button>
        </div>
        </>}
      </div>
    </div>
  );
}
