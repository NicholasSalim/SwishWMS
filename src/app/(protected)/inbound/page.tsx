import { redirect } from "next/navigation";
import { ServerAlert } from "@/components/ui/server-alert";
import { getInboundDefaultHref } from "@/lib/navigation-access";
import { requirePageSession } from "@/server/http/page";

export default async function InboundIndexPage() {
  const session = await requirePageSession();
  const target = getInboundDefaultHref(session.actor.permissions);
  if (!target) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses modul Inbound." />
    );
  }
  redirect(target);
}
