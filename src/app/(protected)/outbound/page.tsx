import { redirect } from "next/navigation";
import { ServerAlert } from "@/components/ui/server-alert";
import { getOutboundDefaultHref } from "@/lib/navigation-access";
import { requirePageSession } from "@/server/http/page";

export default async function OutboundIndexPage() {
  const session = await requirePageSession();
  const target = getOutboundDefaultHref(session.actor.permissions);
  if (!target) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses modul Outbound." />
    );
  }
  redirect(target);
}
