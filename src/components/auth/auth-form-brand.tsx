"use client";

import Link from "next/link";
import { useAppPreferences } from "@/components/providers/app-preferences";

export function AuthFormBrand() {
  const { messages } = useAppPreferences();

  return (
    <div className="mb-6 flex items-center justify-start sm:mb-8">
      <Link
        href="/"
        className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground md:text-base"
      >
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground md:h-8 md:w-8 md:text-sm">
          S
        </span>
        <span>{messages.app.title}</span>
      </Link>
    </div>
  );
}
