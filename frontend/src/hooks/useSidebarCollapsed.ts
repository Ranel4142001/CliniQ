"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "clinicbase.sidebar-collapsed";

function saveCollapsed(value: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // Not remembered, but the toggle still works for this visit.
  }
}

/** Desktop sidebar collapsed to icons, remembered per browser. */
export function useSidebarCollapsed() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  // False until the saved state is applied: the sidebar opens in its remembered state
  // without animating there on every page load.
  const [canAnimate, setCanAnimate] = useState(false);

  useEffect(() => {
    try {
      setIsCollapsed(window.localStorage.getItem(STORAGE_KEY) === "true");
    } catch {
      // Storage blocked (private mode, etc.): start expanded.
    }
    const frame = requestAnimationFrame(() => setCanAnimate(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const toggle = useCallback(() => {
    setIsCollapsed((current) => {
      saveCollapsed(!current);
      return !current;
    });
  }, []);

  return { isCollapsed, toggle, canAnimate };
}
