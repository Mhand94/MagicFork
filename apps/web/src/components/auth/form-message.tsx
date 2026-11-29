import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";

type FormMessageProps = {
  variant: "error" | "success";
  children: React.ReactNode;
};

/** Message global d'un formulaire (annoncé aux lecteurs d'écran). */
export function FormMessage({ variant, children }: FormMessageProps) {
  const Icon = variant === "error" ? TriangleAlertIcon : CircleCheckIcon;

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm",
        variant === "error"
          ? "border-destructive/20 bg-destructive/5 text-destructive"
          : "border-primary/20 bg-accent text-accent-foreground",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>{children}</p>
    </div>
  );
}
