import { expect, test } from "@playwright/test";

test("home page renders SwishWMS and health endpoint returns ok", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "SwishWMS" }),
  ).toBeVisible();

  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  const body = (await health.json()) as { status: string; service: string };
  expect(body.status).toBe("ok");
  expect(body.service).toBe("swish-wms");
});
