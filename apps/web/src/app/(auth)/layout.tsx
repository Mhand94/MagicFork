export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-muted px-4 py-12">
      <div className="mb-8 flex items-center gap-2">
        <span
          aria-hidden
          className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground shadow-sm"
        >
          R
        </span>
        <span className="text-base font-semibold tracking-tight">Restaurant SaaS</span>
      </div>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
