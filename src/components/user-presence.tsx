"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

export default function UserPresence() {
  useEffect(() => {
    const client = createClient();
    const touch = () => {
      if (document.visibilityState === "visible") void client.rpc("touch_user_presence");
    };
    touch();
    const timer = window.setInterval(touch, 45000);
    document.addEventListener("visibilitychange", touch);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", touch); };
  }, []);
  return null;
}
