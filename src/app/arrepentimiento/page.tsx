"use client";
import { CuentaHogarLogo } from '@/components/CuentaHogarLogo';

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Send, Sparkles } from "lucide-react";
import { db } from "@/lib/firebase";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";

export default function ArrepentimientoPage() {
  const router = useRouter();
  const [nombreCompleto, setNombreCompleto] = useState("");
  const [dni, setDni] = useState("");
  const [email, setEmail] = useState("");
  const [telefono, setTelefono] = useState("");
  const [producto, setProducto] = useState("");
  const [fechaCompra, setFechaCompra] = useState("");
  const [mensaje, setMensaje] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombreCompleto || !dni || !email || !telefono || !producto) {
      alert("Por favor completa todos los campos obligatorios.");
      return;
    }

    setSubmitting(true);
    try {
      const docRef = await addDoc(collection(db, "arrepentimientos"), {
        nombreCompleto,
        dni: dni.replace(/\D/g, ""),
        email: email.trim().toLowerCase(),
        telefono: telefono.trim(),
        producto,
        fechaCompra,
        mensaje,
        estado: "PENDIENTE",
        fechaCreacion: serverTimestamp(),
      });
      setTicketId(docRef.id);
    } catch (err) {
      console.error(err);
      alert("Ocurrió un error al procesar tu solicitud. Por favor intenta de nuevo.");
    } finally {
      setSubmitting(false);
    }
  };

  if (ticketId) {
    return (
      <div className="min-h-screen bg-[#111318] text-white flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-[#161922] border border-[#222530] p-8 rounded-3xl text-center space-y-6 shadow-xl">
          <div className="text-6xl">📥</div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-[#FFD21A] uppercase tracking-wide font-heading">
              Solicitud Recibida
            </h2>
            <p className="text-[#9CA3AF] text-xs leading-relaxed">
              De conformidad con el Art. 34 de la Ley N° 24.240 de Defensa del Consumidor, se ha registrado formalmente tu revocación de aceptación.
            </p>
          </div>

          <div className="bg-[#111318] p-4 rounded-xl border border-[#222530] font-mono text-xs text-left space-y-2.5">
            <div className="flex justify-between border-b border-zinc-900 pb-2">
              <span className="text-[#9CA3AF]">Nro. de Gestión:</span>
              <span className="text-[#FFD21A] font-bold">{ticketId}</span>
            </div>
            <div className="flex justify-between border-b border-zinc-900 pb-2">
              <span className="text-[#9CA3AF]">Cliente:</span>
              <span className="text-white font-bold">{nombreCompleto}</span>
            </div>
            <div className="flex justify-between border-b border-zinc-900 pb-2">
              <span className="text-[#9CA3AF]">DNI:</span>
              <span className="text-white font-bold">{dni}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9CA3AF]">Producto:</span>
              <span className="text-white font-bold truncate max-w-[180px]">{producto}</span>
            </div>
          </div>

          <div className="text-xs text-[#9CA3AF] italic bg-[#111318]/10 p-3.5 rounded-lg border border-[#173E3B]/20 text-left">
            Guardá el número de gestión que figura arriba. Cuenta Hogar recibió tu solicitud y coordinará con vos la devolución sin cargo cuando corresponda.
          </div>

          <button
            onClick={() => router.push("/")}
            className="w-full bg-[#111318] hover:bg-[#123230] text-white py-3.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-md"
          >
            Volver al inicio
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-zinc-900 font-sans">
      
      {/* NAVBAR */}
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur-xl border-b border-zinc-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <Link href="/" className="text-zinc-600 hover:text-[#fe5000] flex items-center gap-2 text-sm transition-colors font-bold">
            <ArrowLeft className="w-5 h-5" /> Volver al inicio
          </Link>
          <div className="flex items-center gap-2">
            <CuentaHogarLogo className="h-10 w-auto object-contain" />
            <span className="font-mono text-xs uppercase tracking-widest font-black text-zinc-500 hidden sm:inline">Portal Legal</span>
          </div>
        </div>
      </nav>

      {/* HEADER SECTION */}
      <div className="max-w-3xl mx-auto px-6 pt-12 pb-24 space-y-12">
        <div className="text-center space-y-4">
          <div className="inline-flex items-center gap-2 bg-yellow-500/15 text-[#fe5000] px-3.5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" /> Defensa del Consumidor
          </div>
          <h1 className="text-4xl sm:text-5xl font-black uppercase tracking-tight text-zinc-900 leading-none">
            Botón de <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-[#fe5000] to-amber-500">Arrepentimiento</span>
          </h1>
          <p className="text-zinc-600 text-sm max-w-xl mx-auto leading-relaxed font-medium">
            De acuerdo con la legislación argentina, podés revocar la aceptación del servicio dentro de los 10 días corridos contados desde la celebración del contrato o la entrega del producto, lo que ocurra después. Si el plazo termina un día inhábil, se extiende hasta el primer día hábil siguiente.
          </p>
        </div>

        {/* FORM */}
        <div className="bg-white border border-zinc-200/90 rounded-3xl p-6 sm:p-10 shadow-2xl space-y-8">
          <div>
            <h2 className="text-lg font-black text-zinc-900 uppercase tracking-wider">Formulario de Revocación</h2>
            <p className="text-zinc-500 text-xs mt-1">Completá los datos para identificar la operación. Al enviar la solicitud vas a recibir el número de gestión en esta página.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label className="block text-[10px] font-bold text-zinc-700 font-bold uppercase tracking-wider mb-2">Nombre y Apellido *</label>
                <input
                  type="text"
                  required
                  value={nombreCompleto}
                  onChange={e => setNombreCompleto(e.target.value)}
                  className="w-full bg-slate-50 border border-zinc-300 rounded-xl p-3.5 text-zinc-900 placeholder-zinc-400 focus:bg-white focus:border-[#fe5000] focus:ring-2 focus:ring-[#fe5000]/20 outline-none text-base font-medium shadow-sm transition-all"
                  placeholder="Ej: Juan Pérez"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-700 font-bold uppercase tracking-wider mb-2">Número de DNI / CUIL *</label>
                <input
                  type="text"
                  required
                  value={dni}
                  onChange={e => setDni(e.target.value.replace(/\D/g, ""))}
                  className="w-full bg-[#121316] border border-zinc-800 rounded-xl p-3.5 text-white focus:border-[#fe5000] outline-none text-sm font-bold transition-all font-mono"
                  placeholder="Solo números"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-700 font-bold uppercase tracking-wider mb-2">Correo Electrónico *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full bg-slate-50 border border-zinc-300 rounded-xl p-3.5 text-zinc-900 placeholder-zinc-400 focus:bg-white focus:border-[#fe5000] focus:ring-2 focus:ring-[#fe5000]/20 outline-none text-base font-medium shadow-sm transition-all"
                  placeholder="tu@correo.com"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-700 font-bold uppercase tracking-wider mb-2">Teléfono de Contacto (WhatsApp) *</label>
                <input
                  type="tel"
                  required
                  value={telefono}
                  onChange={e => setTelefono(e.target.value)}
                  className="w-full bg-slate-50 border border-zinc-300 rounded-xl p-3.5 text-zinc-900 placeholder-zinc-400 focus:bg-white focus:border-[#fe5000] focus:ring-2 focus:ring-[#fe5000]/20 outline-none text-base font-medium shadow-sm transition-all"
                  placeholder="Ej: +54 9 11 2345 6789"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-700 font-bold uppercase tracking-wider mb-2">Producto o Plan *</label>
                <input
                  type="text"
                  required
                  value={producto}
                  onChange={e => setProducto(e.target.value)}
                  className="w-full bg-slate-50 border border-zinc-300 rounded-xl p-3.5 text-zinc-900 placeholder-zinc-400 focus:bg-white focus:border-[#fe5000] focus:ring-2 focus:ring-[#fe5000]/20 outline-none text-base font-medium shadow-sm transition-all"
                  placeholder="Ej: Samsung Galaxy S23"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-700 font-bold uppercase tracking-wider mb-2">Fecha Aproximada de Compra</label>
                <input
                  type="date"
                  value={fechaCompra}
                  onChange={e => setFechaCompra(e.target.value)}
                  className="w-full bg-slate-50 border border-zinc-300 rounded-xl p-3.5 text-zinc-900 placeholder-zinc-400 focus:bg-white focus:border-[#fe5000] focus:ring-2 focus:ring-[#fe5000]/20 outline-none text-base font-medium shadow-sm transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-zinc-700 font-bold uppercase tracking-wider mb-2">Comentarios Adicionales (Opcional)</label>
              <textarea
                value={mensaje}
                onChange={e => setMensaje(e.target.value)}
                className="w-full bg-[#121316] border border-zinc-800 rounded-xl p-4 text-white focus:border-[#fe5000] outline-none text-sm font-bold transition-all h-28 resize-none"
                placeholder="Indica cualquier detalle adicional relevante..."
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-yellow-500 hover:bg-yellow-400 disabled:opacity-50 text-black py-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all duration-300 hover:shadow-lg hover:-translate-y-0.5"
              >
                <Send className="w-4 h-4" />
                {submitting ? "Procesando..." : "Confirmar Arrepentimiento"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
