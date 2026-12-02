export const idMessages = {
  app: {
    badge: "Sistem Manajemen Gudang",
    title: "SwishWMS",
    description:
      "Sistem manajemen gudang internal untuk penerimaan, penyimpanan, inventaris, pemenuhan pesanan, dan pelaporan operasional.",
  },
} as const;

export type AppMessages = typeof idMessages;
