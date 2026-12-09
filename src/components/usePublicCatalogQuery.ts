"use client";

import { useSyncExternalStore } from "react";
import { catalogQuery, type CatalogFilterKey } from "@/lib/publicCatalogFilters";

const queryChange = "public-catalog-query-change";
function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener(queryChange, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(queryChange, callback);
  };
}
const getSearch = () => window.location.search;
const getServerSearch = () => "";

export function usePublicCatalogQuery() {
  const params = new URLSearchParams(useSyncExternalStore(subscribe, getSearch, getServerSearch));

  function changeFilter(key?: CatalogFilterKey, value?: string) {
    const url = new URL(window.location.href);
    url.hash = "productos";
    if (key && value) url.searchParams.set(key, value);
    else if (key) url.searchParams.delete(key);
    else for (const field of new URLSearchParams(catalogQuery(url.searchParams)).keys()) url.searchParams.delete(field);
    // Keep filter updates in the current history entry, without reloading the catalog.
    window.history.replaceState(null, "", url);
    window.dispatchEvent(new Event(queryChange));
  }

  return { params, changeFilter };
}
