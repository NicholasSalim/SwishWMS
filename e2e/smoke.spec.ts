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
  const body = (await health.json()) as { status: string; service: string };
  expect(body.status).toBe("ok");
  expect(body.service).toBe("swish-wms");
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

  await page.goto("/settings/account");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/admin/employees");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/admin/employees/new");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/admin/audit-logs");
  await expect(page).toHaveURL(/\/login$/);
});
