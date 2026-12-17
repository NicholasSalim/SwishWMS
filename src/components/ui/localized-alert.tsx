"use client";

import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";

export function LocalizedAlert({
  idMessage,
  enMessage,
  variant = "error",
}: {
  idMessage: string;
  enMessage: string;
  variant?: "default" | "error" | "success";
}) {
  const { locale } = useAppPreferences();
  return (
    <Alert variant={variant}>{locale === "en" ? enMessage : idMessage}</Alert>
  );
}
