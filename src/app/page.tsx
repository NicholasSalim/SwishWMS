import { idMessages } from "@/i18n/id";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-md rounded-xl border border-[var(--border)] p-8">
        <p className="text-xs font-medium tracking-widest uppercase text-[var(--muted-foreground)]">
          {idMessages.app.badge}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {idMessages.app.title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted-foreground)]">
          {idMessages.app.description}
        </p>
      </div>
    </main>
  );
}
