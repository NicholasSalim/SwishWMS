import { Alert } from "@/components/ui/alert";
import { translateServerMessage } from "@/i18n/server-en";
import { getRequestLocale } from "@/server/http/route";

export async function ServerAlert({
  message,
  variant = "error",
}: {
  message: string;
  variant?: "default" | "error" | "success";
}) {
  const locale = await getRequestLocale();
  return <Alert variant={variant}>{translateServerMessage(message, locale)}</Alert>;
}
