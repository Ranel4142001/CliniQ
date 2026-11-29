"use client";

import { useEffect } from "react";
import { ROUTES } from "@/constants/routes";

/**
 * Emailed sign-in links (invites, resets, email confirmations) normally open the
 * create-password page directly. If one lands on another page instead (e.g. when the auth
 * provider falls back to the site's home page), forward it there with its tokens intact.
 */
export function AuthLinkForwarder() {
  useEffect(() => {
    const { hash, pathname } = window.location;
    if (pathname === ROUTES.ACCEPT_INVITE) return;
    const params = new URLSearchParams(hash.slice(1));
    if (params.has("access_token") || params.has("error_description")) {
      window.location.replace(`${ROUTES.ACCEPT_INVITE}${hash}`);
    }
  }, []);
  return null;
}
