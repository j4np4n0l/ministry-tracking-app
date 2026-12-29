"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

export default function UserPresence() {
  useEffect(() => {
    const client = createClient();
    let pending = false;
    const touch = async () => {
      if (document.visibilityState !== "visible" || pending) return;
      pending = true;
      try {
        // Supabase RPC builders execute only when awaited.
        const { error } = await client.rpc("touch_user_presence").abortSignal(AbortSignal.timeout(15000));
        if (error) console.warn("Could not update online presence:", error.message);
      } catch {
        // Retry on the next heartbeat or when the app becomes visible.
      } finally {
        pending = false;
      }
    };
    void touch();
    const timer = window.setInterval(() => void touch(), 60000);
    document.addEventListener("visibilitychange", touch);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", touch); };
  }, []);
  return null;
}
