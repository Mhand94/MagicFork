"use client";

import { motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect } from "react";

const round = (value: number) => String(Math.round(value));

/**
 * Nombre qui « roule » jusqu'à sa nouvelle valeur quand elle change (ressort amorti).
 * Le rendu serveur affiche directement la valeur : aucun écart d'hydratation.
 * Respecte « réduire les animations » du système.
 */
export function AnimatedNumber({
  value,
  format = round,
  className,
}: {
  value: number;
  format?: (value: number) => string;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const spring = useSpring(value, { stiffness: 160, damping: 24, mass: 0.6 });
  const display = useTransform(spring, format);

  useEffect(() => {
    if (reduceMotion) spring.jump(value);
    else spring.set(value);
  }, [value, reduceMotion, spring]);

  return <motion.span className={className}>{display}</motion.span>;
}
