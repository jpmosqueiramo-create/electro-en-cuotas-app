"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download, EllipsisVertical, Share, X } from "lucide-react";
import { CuentaHogarLogo } from "@/components/CuentaHogarLogo";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };

const standaloneMode = "(display-mode: standalone)";

function subscribeToDisplayMode(onChange: () => void) {
  const mode = window.matchMedia(standaloneMode);
  mode.addEventListener("change", onChange);
  return () => mode.removeEventListener("change", onChange);
}

function isStandalone() {
  return window.matchMedia(standaloneMode).matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export default function MobileAppInstall() {
  const standalone = useSyncExternalStore(subscribeToDisplayMode, isStandalone, () => false);
  const prompt = useRef<InstallPrompt | null>(null);
  const guide = useRef<HTMLDialogElement>(null);
  const [installed, setInstalled] = useState(false);
  const [platform, setPlatform] = useState<"ios" | "android" | "other">("other");

  useEffect(() => {
    if (standalone || installed) return;

    function onPrompt(event: Event) {
      if (!window.matchMedia("(width < 64rem)").matches) return;
      event.preventDefault();
      prompt.current = event as InstallPrompt;
    }

    function onInstalled() {
      prompt.current = null;
      setInstalled(true);
    }

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [standalone, installed]);

  async function install() {
    const pending = prompt.current;
    if (pending) {
      prompt.current = null;
      try {
        await pending.prompt();
        return;
      } catch {
        // An expired browser prompt can still be replaced by manual instructions.
      }
    }

    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setPlatform(ios ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "other");
    guide.current?.showModal();
  }

  if (standalone || installed) return null;

  return (
    <>
      <button
        type="button"
        onClick={install}
        className="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#FFD21A] px-3 text-sm font-bold text-[#111318]"
      >
        <Download aria-hidden="true" className="size-4" />
        Instalar Cuenta Hogar
      </button>
      <dialog
        ref={guide}
        aria-labelledby="install-title"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto overscroll-contain rounded-2xl bg-[#161922] p-6 text-white shadow-xl backdrop:bg-black/65"
      >
        <form method="dialog" className="absolute right-2 top-2">
          <button type="submit" className="grid size-11 place-items-center rounded-full" aria-label="Cerrar guía de instalación">
            <X aria-hidden="true" className="size-5" />
          </button>
        </form>
        <CuentaHogarLogo className="h-14" />
        <h3 id="install-title" className="mt-4 text-xl font-bold">Instalar Cuenta Hogar</h3>
        <p className="mt-1 text-sm text-[#D1D5DB]">Abrí la app desde la pantalla de inicio de tu celular.</p>
        {platform !== "android" && (
          <section className="mt-5">
            <h4 className="flex items-center gap-2 font-bold text-[#FFD21A]">
              <Share aria-hidden="true" className="size-4" /> iPhone y iPad
            </h4>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-base">
              <li>En Safari, tocá <strong>Compartir</strong>.</li>
              <li>Elegí <strong>Agregar a Inicio</strong>.</li>
              <li>Si aparece <strong>Abrir como app web</strong>, activalo. Tocá <strong>Agregar</strong>.</li>
            </ol>
          </section>
        )}
        {platform !== "ios" && (
          <section className="mt-5">
            <h4 className="flex items-center gap-2 font-bold text-[#FFD21A]">
              <EllipsisVertical aria-hidden="true" className="size-4" /> Android
            </h4>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-base">
              <li>En Chrome, abrí el menú de los tres puntos.</li>
              <li>Elegí <strong>Instalar y crear acceso directo</strong> o <strong>Agregar a la pantalla principal</strong>.</li>
              <li>Tocá <strong>Instalar</strong> y confirmá.</li>
            </ol>
          </section>
        )}
      </dialog>
    </>
  );
}
