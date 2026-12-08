import { expect, test } from "@playwright/test";

test("root path redirects unauthenticated visitors to /login and health endpoint returns ok", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Email Terdaftar")).toBeVisible();

  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(health.headers()["x-content-type-options"]).toBe("nosniff");
  expect(health.headers()["x-frame-options"]).toBe("DENY");
  expect(health.headers()["cache-control"]).toContain("no-store");
  const body = (await health.json()) as { status: string; service: string };
  expect(body.status).toBe("ok");
  expect(body.service).toBe("swish-wms");

  const deepHealth = await request.get("/api/health?deep=true");
  expect(deepHealth.status()).toBe(200);
  const deepBody = (await deepHealth.json()) as {
    status: string;
    database: string;
  };
  expect(deepBody.status).toBe("ok");
  expect(deepBody.database).toBe("ok");
});

test("auth pages render cleanly, toggle password visibility, and block token pages without valid tokens", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByLabel("Email Terdaftar")).toBeVisible();
  const passwordField = page.getByLabel("Kata Sandi", { exact: true });
  await expect(passwordField).toBeVisible();
  await expect(passwordField).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Tampilkan kata sandi" }).click();
  await expect(passwordField).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Sembunyikan kata sandi" }).click();
  await expect(passwordField).toHaveAttribute("type", "password");

  await expect(
    page.getByRole("link", { name: "Lupa kata sandi?" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /daftar|register/i })).toHaveCount(
    0,
  );

  // Theme toggle switches dark class on documentElement
  const toggleBtn = page.getByRole("button", { name: /mode (gelap|terang)/i });
  const beforeDark = await page.evaluate(() =>
    document.documentElement.classList.contains("dark"),
  );
  await toggleBtn.click();
  const afterDark = await page.evaluate(() =>
    document.documentElement.classList.contains("dark"),
  );
  expect(afterDark).toBe(!beforeDark);

  await page.goto("/forgot-password");
  await expect(
    page.getByRole("heading", { name: "Pemulihan Kata Sandi" }),
  ).toBeVisible();

  for (const path of ["/activate", "/reset-password"]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: "Tautan Tidak Valid" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Kembali ke Beranda" }),
    ).toHaveAttribute("href", "/");
  }
});

test("protected pages redirect unauthenticated users to /login and protected APIs return 401", async ({
  page,
  request,
}) => {
  expect((await request.get("/api/v1/auth/me")).status()).toBe(401);
  expect((await request.get("/api/v1/auth/sessions")).status()).toBe(401);
  expect((await request.get("/api/v1/employees")).status()).toBe(401);
  expect((await request.get("/api/v1/audit-logs")).status()).toBe(401);
  expect((await request.get("/api/v1/inventory/balances")).status()).toBe(401);
  expect((await request.get("/api/v1/inventory/movements")).status()).toBe(401);
  expect((await request.get("/api/v1/purchase-orders")).status()).toBe(401);
  expect((await request.get("/api/v1/inbound-deliveries")).status()).toBe(401);
  expect((await request.get("/api/v1/receivings")).status()).toBe(401);
  expect((await request.get("/api/v1/discrepancies")).status()).toBe(401);
  expect((await request.get("/api/v1/putaway-tasks")).status()).toBe(401);
  expect((await request.get("/api/v1/sales-orders")).status()).toBe(401);
  expect((await request.get("/api/v1/delivery-orders")).status()).toBe(401);
  expect((await request.get("/api/v1/picking-tasks")).status()).toBe(401);
  expect((await request.get("/api/v1/shipments")).status()).toBe(401);
  expect((await request.get("/api/v1/adjustments")).status()).toBe(401);
  expect((await request.get("/api/v1/stock-counts")).status()).toBe(401);
  expect((await request.get("/api/v1/transfers")).status()).toBe(401);
  expect((await request.get("/api/v1/returns")).status()).toBe(401);
  expect((await request.get("/api/v1/reports/stock")).status()).toBe(401);
  expect((await request.get("/api/v1/reports/movements")).status()).toBe(401);
  expect((await request.get("/api/v1/reports/performance")).status()).toBe(401);
  expect((await request.get("/api/v1/reports/exceptions")).status()).toBe(401);
  expect((await request.get("/api/v1/reports/user-activity")).status()).toBe(401);
  expect(
    (
      await request.post("/api/v1/barcode/lookup", {
        data: { code: "TEST", warehouseId: "wh-1" },
      })
    ).status(),
  ).toBe(401);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inbound/purchase-orders");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inbound/deliveries");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inbound/receiving");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inbound/putaway");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inbound/discrepancies");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inventory");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inventory/movements");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/outbound/sales-orders");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/outbound/delivery-orders");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/outbound/picking");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/outbound/shipments");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inventory/adjustments");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inventory/stock-counts");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inventory/transfers");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/inventory/returns");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/reports");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/reports/movements");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/reports/performance");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/reports/exceptions");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/reports/user-activity");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/settings/account");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/admin/employees");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/admin/employees/new");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/admin/audit-logs");
  await expect(page).toHaveURL(/\/login$/);
});
