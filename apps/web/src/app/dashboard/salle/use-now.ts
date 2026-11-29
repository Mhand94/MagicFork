"use client";

import { useEffect, useState } from "react";

/** Horloge partagée : renvoie Date.now() rafraîchi à intervalle régulier (minuteurs en direct). */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
