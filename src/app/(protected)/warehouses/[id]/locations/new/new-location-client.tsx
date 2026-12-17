"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import {
  LOCATION_LEVELS,
  LOCATION_TYPES,
  type LocationLevelValue,
  type LocationTypeValue,
} from "@/server/modules/warehouses/warehouse.schema";

const LEVEL_RANK: Record<LocationLevelValue, number> = {
  ZONE: 0,
  AISLE: 1,
  RACK: 2,
  SHELF: 3,
  BIN: 4,
};

interface ParentOption {
  id: string;
  code: string;
  name: string;
  level: LocationLevelValue;
}

export function NewLocationClient({ warehouseId }: { warehouseId: string }) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const [candidates, setCandidates] = useState<ParentOption[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [level, setLevel] = useState<LocationLevelValue>("ZONE");
  const [type, setType] = useState<LocationTypeValue>("STORAGE");
  const [parentId, setParentId] = useState("");
  const { submitting, run: runSubmit } = useSubmitLock();

  useEffect(() => {
    let active = true;
    fetch(
      `/api/v1/warehouses/${warehouseId}/locations?pageSize=100&isActive=true`,
    )
      .then((res) => res.json())
      .then((json: { locations?: ParentOption[] }) => {
        if (!active) return;
        setCandidates(json.locations ?? []);
      })
      .catch(() => {
        if (!active) return;
        toast.error(messagesRef.current.locations.loadError);
      })
      .finally(() => {
        if (active) setMetaLoading(false);
      });
    return () => {
      active = false;
    };
  }, [warehouseId, toast]);

  const validParents = useMemo(
    () =>
      candidates.filter((loc) => LEVEL_RANK[loc.level] < LEVEL_RANK[level]),
    [candidates, level],
  );

  // Clear parentId if the selected level makes the chosen parent invalid
  useEffect(() => {
    if (parentId && !validParents.some((p) => p.id === parentId)) {
      setParentId("");
    }
  }, [parentId, validParents]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async (idempotencyKey) => {
        try {
          const res = await fetch(`/api/v1/warehouses/${warehouseId}/locations`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              code,
              name,
              level,
              type,
              parentId: parentId || null,
            }),
          });
          const json = (await res.json()) as {
            message?: string;
            error?: { message?: string };
          };
          if (!res.ok) {
            toast.error(json.error?.message ?? messages.locations.createError);
            return false;
          }
          toast.success(json.message ?? messages.toasts.locationCreated);
          router.push(`/warehouses/${warehouseId}/locations`);
          router.refresh();
          return true;
        } catch {
          toast.error(messages.common.networkError);
          return false;
        }
      },
      { keepLockedOnSuccess: true },
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          href={`/warehouses/${warehouseId}/locations`}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{messages.locations.backToLocations}</span>
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.locations.addLocation}
        </h1>
      </div>


      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="code">{messages.locations.fieldCode}</Label>
                <Input
                  id="code"
                  placeholder="Z-A"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="name">{messages.locations.fieldName}</Label>
                <Input
                  id="name"
                  placeholder="Zona Penyimpanan A"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="level">{messages.locations.fieldLevel}</Label>
                  <select
                    id="level"
                    value={level}
                    onChange={(e) =>
                      setLevel(e.target.value as LocationLevelValue)
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
                  >
                    {LOCATION_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {messages.locations.levelLabels[lvl]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="type">{messages.locations.fieldType}</Label>
                  <select
                    id="type"
                    value={type}
                    onChange={(e) =>
                      setType(e.target.value as LocationTypeValue)
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
                  >
                    {LOCATION_TYPES.map((tp) => (
                      <option key={tp} value={tp}>
                        {messages.locations.typeLabels[tp]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="parentId">
                  {messages.locations.fieldParent}
                </Label>
                {metaLoading ? (
                  <Skeleton className="h-9 w-full" />
                ) : (
                  <select
                    id="parentId"
                    value={parentId}
                    onChange={(e) => setParentId(e.target.value)}
                    disabled={level === "ZONE"}
                    className="flex h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground disabled:opacity-50"
                  >
                    <option value="">{messages.locations.noParent}</option>
                    {validParents.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name} (
                        {messages.locations.levelLabels[p.level]})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-border pt-5">
            <Button type="submit" disabled={submitting || metaLoading}>
              {submitting
                ? messages.common.saving
                : messages.locations.submitCreate}
            </Button>
            <Link
              href={`/warehouses/${warehouseId}/locations`}
              className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              {messages.common.cancel}
            </Link>
          </div>
        </form>
      </Card>
    </div>
  );
}
