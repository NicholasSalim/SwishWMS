import { forbiddenError, unauthorizedError } from "@/lib/errors";
import type { PermissionKey, RoleCode } from "./permissions";

export interface AuthenticatedActor {
  userId: string;
  employeeCode: string;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
  roles: readonly RoleCode[];
  permissions: ReadonlySet<PermissionKey>;
  warehouseIds: ReadonlySet<string>;
}

export interface AuthorizationCheck {
  permission: PermissionKey;
  warehouseId?: string;
}

export function hasPermission(
  actor: AuthenticatedActor,
  permission: PermissionKey,
): boolean {
  return actor.permissions.has(permission);
}

export function hasWarehouseAccess(
  actor: AuthenticatedActor,
  warehouseId: string,
): boolean {
  return actor.warehouseIds.has(warehouseId);
}

export function resolveAllowedWarehouseIds(
  actor: AuthenticatedActor,
  requestedWarehouseId?: string,
): string[] {
  if (requestedWarehouseId) {
    if (!hasWarehouseAccess(actor, requestedWarehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang yang dipilih.");
    }
    return [requestedWarehouseId];
  }
  return Array.from(actor.warehouseIds);
}

export function assertAnyPermission(
  actor: AuthenticatedActor,
  permissions: readonly PermissionKey[],
  message = "Anda tidak memiliki izin untuk melakukan tindakan ini.",
): void {
  if (!permissions.some((permission) => hasPermission(actor, permission))) {
    throw forbiddenError(message);
  }
}

export function assertAuthorized(
  actor: AuthenticatedActor | null | undefined,
  check: AuthorizationCheck,
): asserts actor is AuthenticatedActor {
  if (!actor) {
    throw unauthorizedError();
  }

  if (!hasPermission(actor, check.permission)) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk melakukan tindakan ini.",
    );
  }

  if (check.warehouseId && !hasWarehouseAccess(actor, check.warehouseId)) {
    throw forbiddenError(
      "Anda tidak memiliki akses ke gudang yang dipilih.",
    );
  }
}

/**
 * Non-overridable separation-of-duties invariant:
 * An employee who performed a count or requested an adjustment/discrepancy
 * resolution can never approve that same request, regardless of role.
 */
export function assertSeparationOfDuties(
  approverId: string,
  requesterId: string,
  operationLabel = "permintaan ini",
): void {
  if (approverId === requesterId) {
    throw forbiddenError(
      `Pemisahan tugas: Anda tidak dapat menyetujui ${operationLabel} yang Anda ajukan sendiri.`,
    );
  }
}
