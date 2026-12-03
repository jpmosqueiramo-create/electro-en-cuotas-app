import type { ComponentPropsWithoutRef } from "react";

type HomeSectionLinkProps = Omit<ComponentPropsWithoutRef<"a">, "href"> & {
  section: "modelo" | "soluciones" | "contacto";
};

export default function HomeSectionLink({ section, ...props }: HomeSectionLinkProps) {
  // Native fragment navigation avoids Next.js duplicating the hash.
  return <a {...props} href={`/#${section}`} />;
}
