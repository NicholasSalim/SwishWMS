import { ThemeToggle } from "@/components/layout/theme-toggle";

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-background px-5 pt-20 pb-12 text-foreground sm:px-8 sm:py-16 md:px-10 md:py-20">
      <div className="absolute top-4 right-4 z-10 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-[400px] sm:max-w-[460px] md:max-w-[520px]">
        {children}
      </div>
    </div>
  );
}
