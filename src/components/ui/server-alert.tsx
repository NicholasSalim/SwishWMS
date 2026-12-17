import { LocalizedAlert } from "@/components/ui/localized-alert";
import { translateServerMessage } from "@/i18n/server-en";

export async function ServerAlert({
  message,
  variant = "error",
}: {
  message: string;
  variant?: "default" | "error" | "success";
}) {
  const enMessage = translateServerMessage(message, "en");
  return (
    <LocalizedAlert
      idMessage={message}
      enMessage={enMessage}
      variant={variant}
    />
  );
}
