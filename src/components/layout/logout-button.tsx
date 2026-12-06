"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSubmitLock } from "@/hooks/use-submit-lock";

export function LogoutButton() {
  const router = useRouter();
  const { submitting: loading, run: runLogout } = useSubmitLock();

  async function handleLogout() {
    await runLogout(
      async () => {
        await fetch("/api/v1/auth/logout", { method: "POST" });
        router.push("/login");
        router.refresh();
        return true;
      },
      { keepLockedOnSuccess: true },
    );
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleLogout}
      disabled={loading}
    >
      <LogOut className="h-4 w-4" />
      <span>{loading ? "Keluar..." : "Keluar"}</span>
    </Button>
  );
}
