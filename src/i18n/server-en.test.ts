import { describe, expect, it } from "vitest";
import { enMessages } from "./en";
import { idMessages } from "./id";
import {
  localizeErrorPayload,
  localizeResponseMessage,
  translateServerMessage,
} from "./server-en";

function flattenKeys(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null) return [];
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") keys.push(next);
    else if (typeof v === "object" && v !== null) keys.push(...flattenKeys(v, next));
  }
  return keys;
}

describe("i18n parity and server message localization", () => {
  it("keeps idMessages and enMessages 100% in key parity", () => {
    const idKeys = flattenKeys(idMessages).sort();
    const enKeys = flattenKeys(enMessages).sort();
    expect(enKeys).toEqual(idKeys);
  });

  it("preserves Indonesian messages when locale is id", () => {
    const msg =
      "Produk yang sama tidak boleh muncul lebih dari satu kali pada satu Purchase Order.";
    expect(translateServerMessage(msg, "id")).toBe(msg);
  });

  it("translates exact server error, permission, and success messages to English", () => {
    expect(
      translateServerMessage(
        "Produk yang sama tidak boleh muncul lebih dari satu kali pada satu Purchase Order.",
        "en",
      ),
    ).toBe("The same product cannot appear more than once in a single Purchase Order.");

    expect(
      translateServerMessage(
        "Anda tidak memiliki izin untuk mengakses Purchase Order.",
        "en",
      ),
    ).toBe("You do not have permission to access Purchase Orders.");

    expect(translateServerMessage("Gudang berhasil dibuat.", "en")).toBe(
      "Warehouse created successfully.",
    );
  });

  it("translates dynamic template error messages to English", () => {
    expect(
      translateServerMessage(
        "Satuan BOX tidak terdaftar untuk produk SKU-001 (satuan dasar: PCS).",
        "en",
      ),
    ).toBe("Unit BOX is not registered for product SKU-001 (base unit: PCS).");

    expect(
      translateServerMessage(
        "Produk SKU-009 tidak aktif dan tidak dapat dipesan.",
        "en",
      ),
    ).toBe("Product SKU-009 is inactive and cannot be ordered.");

    expect(
      translateServerMessage(
        "Jumlah pesanan untuk satuan PCS harus berupa bilangan bulat (tidak boleh desimal).",
        "en",
      ),
    ).toBe(
      "Order quantity for unit PCS must be a whole number (decimals not allowed).",
    );

    expect(
      translateServerMessage(
        "Pemisahan tugas: Anda tidak dapat menyetujui Penyesuaian Stok yang Anda ajukan sendiri.",
        "en",
      ),
    ).toBe(
      "Separation of duties: You cannot approve a Stock Adjustment that you submitted yourself.",
    );
  });

  it("localizes API error payloads including nested Zod issues and top-level response messages", () => {
    const localizedErr = localizeErrorPayload(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Purchase Order minimal harus memiliki 1 baris produk.",
          details: {
            issues: [
              {
                path: "items",
                message: "Purchase Order minimal harus memiliki 1 baris produk.",
              },
            ],
          },
        },
      },
      "en",
    );
    expect(localizedErr.error.message).toBe(
      "Purchase Order must have at least 1 product line.",
    );
    expect(
      (localizedErr.error.details as { issues: Array<{ message: string }> })
        .issues[0]?.message,
    ).toBe("Purchase Order must have at least 1 product line.");

    expect(
      localizeResponseMessage(
        { warehouse: { id: "wh-1" }, message: "Gudang berhasil dibuat." },
        "en",
      ),
    ).toEqual({
      warehouse: { id: "wh-1" },
      message: "Warehouse created successfully.",
    });
  });

  it("ignores Object.prototype keys in exact and label lookups", () => {
    expect(translateServerMessage("toString", "en")).toBe("toString");
    expect(translateServerMessage("constructor", "en")).toBe("constructor");
    expect(translateServerMessage("valueOf", "en")).toBe("valueOf");
    expect(
      translateServerMessage(
        "constructor harus berupa angka yang valid.",
        "en",
      ),
    ).toBe("constructor must be a valid number.");
  });
});
