import { style } from "@react-spectrum/s2/style" with { type: "macro" };

import { LogoIcon } from "@/components/dashboard/icons";
import { FadeIn } from "@/components/motion/fade-in";

import brand from "./brand.module.css";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main
      className={style({
        flexGrow: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        paddingX: 16,
        paddingY: 48,
      })}
      style={{ backgroundColor: "var(--ds-canvas)" }}
    >
      <FadeIn
        className={style({
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          marginBottom: 32,
        })}
      >
        <LogoIcon className={brand.logo} />
        <span className={brand.wordmark}>Magic Fork</span>
      </FadeIn>
      <FadeIn delay={0.08} className={style({ width: "full", maxWidth: 400 })}>
        {children}
      </FadeIn>
    </main>
  );
}
