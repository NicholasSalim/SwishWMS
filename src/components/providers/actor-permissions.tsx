"use client";

import { createContext, useContext, useMemo } from "react";
import type { PermissionKey } from "@/server/security/permissions";

const ActorPermissionsContext = createContext<ReadonlySet<PermissionKey>>(
  new Set(),
);

export function ActorPermissionsProvider({
  permissions,
  children,
}: {
  permissions: readonly PermissionKey[];
  children: React.ReactNode;
}) {
  const permissionSet = useMemo(() => new Set(permissions), [permissions]);

  return (
    <ActorPermissionsContext.Provider value={permissionSet}>
      {children}
    </ActorPermissionsContext.Provider>
  );
}

export function useActorPermissions(): ReadonlySet<PermissionKey> {
  return useContext(ActorPermissionsContext);
}
