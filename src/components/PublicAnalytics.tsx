"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { trackPublicPage } from "@/lib/publicAnalytics";

export function PublicAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname) trackPublicPage(pathname);
  }, [pathname]);

  return null;
}
