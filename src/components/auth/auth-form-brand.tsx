"use client";

import Link from "next/link";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { SwishLogo } from "@/components/ui/swish-logo";

export function AuthFormBrand() {
  const { messages } = useAppPreferences();

  return (
    <div className="mb-6 flex items-center justify-start sm:mb-8">
      <Link
        href="/"
        className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground md:text-base"
      >
        <SwishLogo className="h-7 w-7 shrink-0 text-foreground md:h-8 md:w-8" />
        <span>{messages.app.title}</span>
      </Link>
    </div>
  );
}
