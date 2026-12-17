import { PrismaClient } from "@prisma/client";
import { hashPassword, validatePasswordPolicy } from "../src/server/security/password";
import { INITIAL_ROLES, PERMISSION_CATALOG } from "../src/server/security/permissions";
import { seedMasterData } from "./seed-master-data";
import { seedInventory } from "./seed-inventory";
import { seedInbound } from "./seed-inbound";
import { seedOutbound } from "./seed-outbound";
import { seedInventoryControl } from "./seed-inventory-control";

const prisma = new PrismaClient();

async function seedRbacAndDefaults() {
  const permissionIdByKey = new Map<string, string>();

  for (const perm of PERMISSION_CATALOG) {
    const record = await prisma.permission.upsert({
      where: { key: perm.key },
      create: {
        key: perm.key,
        resource: perm.resource,
        action: perm.action,
        description: perm.description,
      },
      update: {
        resource: perm.resource,
        action: perm.action,
        description: perm.description,
      },
    });
    permissionIdByKey.set(record.key, record.id);
  }

  const roleIdByCode = new Map<string, string>();

  for (const roleDef of INITIAL_ROLES) {
    const role = await prisma.role.upsert({
      where: { code: roleDef.code },
      create: {
        code: roleDef.code,
        name: roleDef.name,
        description: roleDef.description,
        isSystem: true,
      },
      update: {
        name: roleDef.name,
        description: roleDef.description,
        isSystem: true,
      },
    });
    roleIdByCode.set(role.code, role.id);

    const desiredPermissionIds: string[] = [];
    for (const permKey of roleDef.permissions) {
      const permissionId = permissionIdByKey.get(permKey);
      if (!permissionId) {
        throw new Error(`Unknown permission key in role seed: ${permKey}`);
      }
      desiredPermissionIds.push(permissionId);
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId,
          },
        },
        create: {
          roleId: role.id,
          permissionId,
        },
        update: {},
      });
    }

    await prisma.rolePermission.deleteMany({
      where: {
        roleId: role.id,
        permissionId: { notIn: desiredPermissionIds },
      },
    });
  }

  const defaultWarehouse = await prisma.warehouse.upsert({
    where: { code: "WH01" },
    create: {
      code: "WH01",
      name: "Gudang Utama",
      timezone: "Asia/Jakarta",
      isActive: true,
    },
    update: {},
  });

  // Optional initial SYSTEM_ADMIN bootstrap via environment variables (never hardcoded)
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const adminName = process.env.SEED_ADMIN_NAME?.trim() || "System Administrator";
  const adminCode = process.env.SEED_ADMIN_EMPLOYEE_CODE?.trim() || "EMP-0001";

  if (adminEmail && adminPassword) {
    const policy = validatePasswordPolicy(adminPassword);
    if (!policy.valid) {
      throw new Error(
        `SEED_ADMIN_PASSWORD violates password policy: ${policy.errors.join(" ")}`,
      );
    }

    const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existing) {
      const passwordHash = await hashPassword(adminPassword);
      const sysAdminRoleId = roleIdByCode.get("SYSTEM_ADMIN");
      if (!sysAdminRoleId) {
        throw new Error("SYSTEM_ADMIN role missing after seed.");
      }

      const adminUser = await prisma.user.create({
        data: {
          employeeCode: adminCode,
          email: adminEmail,
          fullName: adminName,
          passwordHash,
          status: "ACTIVE",
          activatedAt: new Date(),
          roles: {
            create: { roleId: sysAdminRoleId },
          },
          warehouses: {
            create: { warehouseId: defaultWarehouse.id },
          },
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: adminUser.id,
          action: "EMPLOYEE_BOOTSTRAP_CREATED",
          entityType: "User",
          entityId: adminUser.id,
          warehouseId: defaultWarehouse.id,
          metadataJson: { employeeCode: adminUser.employeeCode },
        },
      });

      console.log(`Bootstrapped SYSTEM_ADMIN account: ${adminUser.employeeCode}`);
    }
  }

  await seedMasterData(prisma, defaultWarehouse.id);

  if (process.env.SEED_DEMO_TRANSACTIONS === "true") {
    await seedInventory(prisma);
    await seedInbound(prisma);
    await seedOutbound(prisma);
    await seedInventoryControl(prisma);
  }

  console.log(
    `Seeded ${PERMISSION_CATALOG.length} permissions, ${INITIAL_ROLES.length} roles, and default warehouse ${defaultWarehouse.code}.`,
  );
}

seedRbacAndDefaults()
  .catch((error) => {
    console.error("Failed to seed database:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
