import type { Locale } from "./id";

const ENTITY_LABEL_EN: Record<string, string> = {
  Pemasok: "Supplier",
  pemasok: "supplier",
  Pelanggan: "Customer",
  pelanggan: "customer",
  "Purchase Order": "Purchase Order",
  "Sales Order": "Sales Order",
  "Penyesuaian Stok": "Stock Adjustment",
  "Penyesuaian Stok dari Stock Opname": "Stock Adjustment from Stock Count",
  "laporan selisih penerimaan": "receiving discrepancy report",
  "permintaan ini": "this request",
  produk: "product",
  "lokasi gudang": "warehouse location",
  "retur barang": "return order",
  "Stock Opname": "Stock Count",
};

const FIELD_LABEL_EN: Record<string, string> = {
  Jumlah: "Quantity",
  "Jumlah Delivery Order": "Delivery Order quantity",
  "Jumlah aktual": "Actual quantity",
  "Jumlah barang baik": "Good quantity",
  "Jumlah diharapkan": "Expected quantity",
  "Jumlah hitung ulang": "Recount quantity",
  "Jumlah hitungan": "Counted quantity",
  "Jumlah karantina/rusak": "Quarantine/damaged quantity",
  "Jumlah kemas": "Pack quantity",
  "Jumlah pesanan": "Order quantity",
  "Jumlah pesanan (satuan dasar)": "Order quantity (base unit)",
  "Jumlah picking": "Picking quantity",
  "Jumlah putaway": "Putaway quantity",
  "Jumlah retur": "Return quantity",
  "Jumlah transfer": "Transfer quantity",
  "Jumlah verifikasi": "Verification quantity",
};

const SERVER_EXACT_EN: Record<string, string> = {
  // --- Auth, Session, Password & Security ---
  "Anda harus mengubah kata sandi terlebih dahulu sebelum melanjutkan.":
    "You must change your password before continuing.",
  "Anda tidak dapat mencabut peran SYSTEM_ADMIN dari akun Anda sendiri.":
    "You cannot revoke the SYSTEM_ADMIN role from your own account.",
  "Anda tidak dapat menonaktifkan akun Anda sendiri.":
    "You cannot deactivate your own account.",
  "Akun berhasil diaktifkan. Silakan masuk menggunakan email dan kata sandi Anda.":
    "Account activated successfully. Please sign in with your email and password.",
  "Akun diaktifkan kembali dan tautan aktivasi telah dikirim ke email terdaftar.":
    "Account reactivated and an activation link has been sent to the registered email.",
  "Akun karyawan berhasil dibuat dan tautan aktivasi telah dikirim ke email terdaftar.":
    "Employee account created and an activation link has been sent to the registered email.",
  "Akun karyawan dinonaktifkan dan seluruh sesi aktifnya segera dicabut.":
    "Employee account deactivated and all active sessions have been revoked.",
  "Akun karyawan tidak ditemukan.": "Employee account not found.",
  "Akun yang dinonaktifkan tidak dapat dipulihkan dengan reset tautan.":
    "Deactivated accounts cannot be recovered with a reset link.",
  "Alamat email baru sudah digunakan oleh akun lain.":
    "The new email address is already in use by another account.",
  "Alamat email tersebut sudah digunakan.":
    "That email address is already in use.",
  "Berhasil keluar.": "Signed out successfully.",
  "Email atau kata sandi salah.": "Invalid email or password.",
  "Email terlalu panjang.": "Email is too long.",
  "Email wajib diisi.": "Email is required.",
  "Format email tidak valid.": "Invalid email format.",
  "Gunakan tombol Keluar untuk mengakhiri sesi perangkat ini.":
    "Use the Sign Out button to end this device's session.",
  "Hanya akun nonaktif yang dapat diaktifkan kembali.":
    "Only deactivated accounts can be reactivated.",
  "Jika email terdaftar dan aktif, tautan pemulihan kata sandi telah dikirim ke alamat email terdaftar.":
    "If the email is registered and active, a password reset link has been sent.",
  "Kata sandi baru harus berbeda dari kata sandi saat ini.":
    "New password must be different from your current password.",
  "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.":
    "Password updated successfully. Please sign in with your new password.",
  "Kata sandi berhasil diubah. Sesi perangkat lain telah dicabut.":
    "Password changed successfully. Other device sessions have been revoked.",
  "Kata sandi harus mengandung minimal satu angka.":
    "Password must contain at least one number.",
  "Kata sandi harus mengandung minimal satu huruf besar.":
    "Password must contain at least one uppercase letter.",
  "Kata sandi harus mengandung minimal satu huruf kecil.":
    "Password must contain at least one lowercase letter.",
  "Kata sandi harus mengandung minimal satu simbol.":
    "Password must contain at least one symbol.",
  "Kata sandi saat ini tidak sesuai.": "Current password is incorrect.",
  "Kata sandi saat ini wajib diisi.": "Current password is required.",
  "Kata sandi wajib diisi.": "Password is required.",
  "Seluruh sesi aktif karyawan telah dicabut.":
    "All active employee sessions have been revoked.",
  "Sesi berhasil dicabut.": "Session revoked successfully.",
  "Sesi tidak ditemukan atau sudah dicabut.":
    "Session not found or already revoked.",
  "Sesi tidak valid atau telah berakhir.": "Session is invalid or has expired.",
  "Tautan aktivasi tidak valid atau akun sudah tidak berstatus menunggu aktivasi.":
    "Activation link is invalid or the account is no longer pending activation.",
  "Tautan aktivasi tidak valid atau sudah digunakan.":
    "Activation link is invalid or has already been used.",
  "Tautan aktivasi tidak valid atau sudah kedaluwarsa.":
    "Activation link is invalid or has expired.",
  "Tautan reset kata sandi tidak valid atau akun sudah tidak aktif.":
    "Password reset link is invalid or the account is no longer active.",
  "Tautan reset kata sandi tidak valid atau sudah digunakan.":
    "Password reset link is invalid or has already been used.",
  "Tautan reset kata sandi tidak valid atau sudah kedaluwarsa.":
    "Password reset link is invalid or has expired.",
  "Token aktivasi tidak valid.": "Invalid activation token.",
  "Token reset kata sandi tidak valid.": "Invalid password reset token.",

  // --- HTTP, CSRF, Idempotency, Rate Limit & Generic Errors ---
  "Anda tidak memiliki izin untuk mengakses modul Inbound.":
    "You do not have permission to access the Inbound module.",
  "Anda tidak memiliki izin untuk mengakses modul Outbound.":
    "You do not have permission to access the Outbound module.",
  "Anda tidak memiliki izin untuk mengakses stasiun pengecekan & pengemasan.":
    "You do not have permission to access the checking & packing station.",
  "Anda tidak memiliki izin untuk mengonfirmasi transfer stok.":
    "You do not have permission to confirm stock transfers.",
  "Anda tidak memiliki izin untuk melaksanakan transfer stok internal.":
    "You do not have permission to execute internal stock transfers.",
  "Stok berstatus STAGED atau IN_TRANSIT tidak dapat dipindahkan melalui transfer manual.":
    "STAGED or IN_TRANSIT stock cannot be moved via manual transfer.",
  "Anda tidak memiliki izin untuk membatalkan sesi penerimaan barang.":
    "You do not have permission to cancel receiving sessions.",
  "Hanya sesi penerimaan berstatus IN_PROGRESS yang belum memiliki GRN yang dapat dibatalkan.":
    "Only IN_PROGRESS receiving sessions without a GRN can be cancelled.",
  "Gudang tidak dapat dinonaktifkan karena masih memiliki saldo stok aktif.":
    "Warehouse cannot be deactivated while it still has active stock balances.",
  "Gudang tidak dapat dinonaktifkan karena masih memiliki dokumen atau tugas operasional yang aktif.":
    "Warehouse cannot be deactivated while it still has active operational documents or tasks.",
  "Nonaktifkan seluruh lokasi aktif di gudang ini terlebih dahulu.":
    "Deactivate all active locations in this warehouse first.",
  "Aktifkan gudang terlebih dahulu sebelum mengaktifkan lokasi.":
    "Activate the warehouse first before activating this location.",
  "Lokasi tidak dapat dinonaktifkan karena masih memiliki saldo stok aktif.":
    "Location cannot be deactivated while it still has active stock balances.",
  "Lokasi tidak dapat dinonaktifkan karena masih digunakan oleh tugas atau dokumen operasional yang aktif.":
    "Location cannot be deactivated while it is referenced by active operational tasks or documents.",
  "Produk tidak dapat dinonaktifkan karena masih memiliki saldo stok aktif.":
    "Product cannot be deactivated while it still has active stock balances.",
  "Produk tidak dapat dinonaktifkan karena masih memiliki reservasi stok aktif.":
    "Product cannot be deactivated while it still has active stock reservations.",
  "Produk tidak dapat dinonaktifkan karena masih digunakan oleh pesanan atau tugas operasional yang aktif.":
    "Product cannot be deactivated while it is referenced by active orders or operational tasks.",
  "Hanya penyetuju stock opname yang dapat meminta hitung ulang pada sesi blind count.":
    "Only a stock count approver can request a recount on a blind count session.",
  "Anda tidak memiliki izin untuk melihat data pemasok atau pelanggan.":
    "You do not have permission to view supplier or customer records.",
  "Anda tidak memiliki izin untuk mengelola lokasi gudang.":
    "You do not have permission to manage warehouse locations.",
  "Anda tidak memiliki izin untuk mengakses laporan aktivitas pengguna.":
    "You do not have permission to access the user activity report.",
  "Alasan pembalikan GRN minimal 3 karakter.":
    "GRN reversal reason must be at least 3 characters.",
  "Alasan pembalikan GRN maksimal 500 karakter.":
    "GRN reversal reason must be at most 500 characters.",
  "Hanya GRN berstatus CONFIRMED yang dapat dibalikkan (reversal).":
    "Only CONFIRMED GRNs can be reversed.",
  "GRN tidak dapat dibalikkan karena tugas putaway sudah diproses atau selesai.":
    "GRN cannot be reversed because putaway tasks have already been started or completed.",
  "Anda tidak memiliki izin untuk mencatat penerimaan retur pelanggan.":
    "You do not have permission to register customer return receipts.",
  "Anda tidak memiliki izin untuk menyelesaikan retur barang.":
    "You do not have permission to complete return orders.",
  "Penyelesaian retur ke pemasok atau pemusnahan (DISPOSAL) memerlukan persetujuan Warehouse Manager.":
    "Completing supplier returns or DISPOSAL dispositions requires Warehouse Manager approval.",
  "Anda tidak memiliki izin untuk membatalkan sesi stock opname.":
    "You do not have permission to cancel stock count sessions.",
  "Anda tidak memiliki izin untuk mengubah Purchase Order.":
    "You do not have permission to edit Purchase Orders.",
  "Hanya sesi stock opname berstatus DRAFT atau IN_PROGRESS yang dapat dibatalkan.":
    "Only DRAFT or IN_PROGRESS stock count sessions can be cancelled.",
  "Pemasok tidak dapat dinonaktifkan karena masih memiliki pesanan atau retur yang aktif.":
    "Supplier cannot be deactivated while it still has active orders or returns.",
  "Pelanggan tidak dapat dinonaktifkan karena masih memiliki pesanan atau retur yang aktif.":
    "Customer cannot be deactivated while it still has active orders or returns.",
  "Satuan ini masih digunakan pada Purchase Order atau Sales Order yang aktif.":
    "This unit of measure is still used on an active Purchase Order or Sales Order.",
  "Anda tidak dapat menjalankan pemulihan admin pada akun Anda sendiri.":
    "You cannot run administrator recovery on your own account.",
  "Anda tidak dapat mencabut sesi akun Anda sendiri dari menu admin. Gunakan tombol Keluar.":
    "You cannot revoke your own sessions from the admin menu. Use the Sign Out button instead.",
  "Data tidak ditemukan.": "Record not found.",
  "Data tidak valid.": "Invalid data.",
  "Format ID parameter tidak valid.": "Invalid parameter ID format.",
  "Format ID tidak valid.": "Invalid ID format.",
  "Format JSON permintaan tidak valid.": "Invalid JSON request format.",
  "Format tanggal tidak valid.": "Invalid date format.",
  "Header Idempotency-Key tidak valid.": "Invalid Idempotency-Key header.",
  "ID tidak valid.": "Invalid ID.",
  "Idempotency-Key sudah digunakan untuk data permintaan yang berbeda.":
    "Idempotency-Key was already used with a different request payload.",
  "Permintaan lintas-origin tidak diizinkan.":
    "Cross-origin requests are not allowed.",
  "Permintaan yang sama sedang diproses. Mohon tunggu sebentar.":
    "An identical request is already in progress. Please wait a moment.",
  "Prefix nomor dokumen tidak valid.": "Invalid document number prefix.",
  "Terjadi kesalahan pada server.": "An internal server error occurred.",
  "Terlalu banyak percobaan. Silakan coba lagi beberapa saat lagi.":
    "Too many attempts. Please try again later.",
  "Terlalu banyak permintaan pemeriksaan kesehatan.":
    "Too many health check requests.",
  "Terlalu banyak permintaan. Silakan coba lagi nanti.":
    "Too many requests. Please try again later.",
  "Ukuran payload permintaan melebihi batas maksimum.":
    "Request payload exceeds the maximum allowed size.",

  // --- Query & Filter Parameter Validation ---
  "Parameter filter log audit tidak valid.": "Invalid audit log filter parameters.",
  "Parameter laporan aktivitas pengguna tidak valid.":
    "Invalid user activity report parameters.",
  "Parameter laporan pengecualian tidak valid.":
    "Invalid exceptions report parameters.",
  "Parameter laporan performa tidak valid.":
    "Invalid performance report parameters.",
  "Parameter laporan pergerakan stok tidak valid.":
    "Invalid stock movement report parameters.",
  "Parameter laporan stok tidak valid.": "Invalid stock report parameters.",
  "Parameter pencarian gudang tidak valid.": "Invalid warehouse search parameters.",
  "Parameter pencarian kategori tidak valid.": "Invalid category search parameters.",
  "Parameter pencarian lokasi tidak valid.": "Invalid location search parameters.",
  "Parameter pencarian pelanggan tidak valid.": "Invalid customer search parameters.",
  "Parameter pencarian pemasok tidak valid.": "Invalid supplier search parameters.",
  "Parameter pencarian produk tidak valid.": "Invalid product search parameters.",
  "Parameter pencarian tidak valid.": "Invalid search parameters.",

  // --- RBAC & Protected Page Access Alerts ---
  "Anda tidak memiliki akses ke gudang Delivery Order ini.":
    "You do not have access to this Delivery Order's warehouse.",
  "Anda tidak memiliki akses ke gudang Purchase Order ini.":
    "You do not have access to this Purchase Order's warehouse.",
  "Anda tidak memiliki akses ke gudang Sales Order ini.":
    "You do not have access to this Sales Order's warehouse.",
  "Anda tidak memiliki akses ke gudang ini.":
    "You do not have access to this warehouse.",
  "Anda tidak memiliki akses ke gudang kedatangan barang ini.":
    "You do not have access to this inbound delivery's warehouse.",
  "Anda tidak memiliki akses ke gudang laporan selisih ini.":
    "You do not have access to this discrepancy report's warehouse.",
  "Anda tidak memiliki akses ke gudang penerimaan ini.":
    "You do not have access to this receiving session's warehouse.",
  "Anda tidak memiliki akses ke gudang pengiriman ini.":
    "You do not have access to this shipment's warehouse.",
  "Anda tidak memiliki akses ke gudang penyesuaian ini.":
    "You do not have access to this adjustment's warehouse.",
  "Anda tidak memiliki akses ke gudang retur ini.":
    "You do not have access to this return's warehouse.",
  "Anda tidak memiliki akses ke gudang stock opname ini.":
    "You do not have access to this stock count's warehouse.",
  "Anda tidak memiliki akses ke gudang transfer ini.":
    "You do not have access to this transfer's warehouse.",
  "Anda tidak memiliki akses ke gudang tugas picking ini.":
    "You do not have access to this picking task's warehouse.",
  "Anda tidak memiliki akses ke gudang tugas putaway ini.":
    "You do not have access to this putaway task's warehouse.",
  "Anda tidak memiliki akses ke gudang yang dipilih.":
    "You do not have access to the selected warehouse.",
  "Anda tidak memiliki izin untuk melakukan tindakan ini.":
    "You do not have permission to perform this action.",
  "Anda tidak memiliki izin untuk melihat Delivery Order.":
    "You do not have permission to view Delivery Orders.",
  "Anda tidak memiliki izin untuk melihat Purchase Order ini.":
    "You do not have permission to view this Purchase Order.",
  "Anda tidak memiliki izin untuk melihat Sales Order ini.":
    "You do not have permission to view this Sales Order.",
  "Anda tidak memiliki izin untuk melihat data penerimaan barang.":
    "You do not have permission to view receiving records.",
  "Anda tidak memiliki izin untuk melihat data selisih (discrepancy).":
    "You do not have permission to view discrepancy records.",
  "Anda tidak memiliki izin untuk melihat kedatangan barang masuk.":
    "You do not have permission to view inbound deliveries.",
  "Anda tidak memiliki izin untuk melihat laporan selisih penerimaan.":
    "You do not have permission to view receiving discrepancy reports.",
  "Anda tidak memiliki izin untuk melihat pengiriman.":
    "You do not have permission to view shipments.",
  "Anda tidak memiliki izin untuk melihat penyesuaian stok.":
    "You do not have permission to view stock adjustments.",
  "Anda tidak memiliki izin untuk melihat retur barang.":
    "You do not have permission to view returns.",
  "Anda tidak memiliki izin untuk melihat stock opname.":
    "You do not have permission to view stock counts.",
  "Anda tidak memiliki izin untuk melihat transfer stok.":
    "You do not have permission to view stock transfers.",
  "Anda tidak memiliki izin untuk melihat tugas picking.":
    "You do not have permission to view picking tasks.",
  "Anda tidak memiliki izin untuk melihat tugas putaway.":
    "You do not have permission to view putaway tasks.",
  "Anda tidak memiliki izin untuk membatalkan Purchase Order.":
    "You do not have permission to cancel Purchase Orders.",
  "Anda tidak memiliki izin untuk membatalkan Sales Order.":
    "You do not have permission to cancel Sales Orders.",
  "Anda tidak memiliki izin untuk membuat Delivery Order.":
    "You do not have permission to create Delivery Orders.",
  "Anda tidak memiliki izin untuk membuat Purchase Order.":
    "You do not have permission to create Purchase Orders.",
  "Anda tidak memiliki izin untuk membuat Sales Order.":
    "You do not have permission to create Sales Orders.",
  "Anda tidak memiliki izin untuk membuat akun karyawan.":
    "You do not have permission to create employee accounts.",
  "Anda tidak memiliki izin untuk membuat pengiriman.":
    "You do not have permission to create shipments.",
  "Anda tidak memiliki izin untuk membuat sesi stock opname.":
    "You do not have permission to create stock count sessions.",
  "Anda tidak memiliki izin untuk membuat transfer stok.":
    "You do not have permission to create stock transfers.",
  "Anda tidak memiliki izin untuk memulai sesi penerimaan barang.":
    "You do not have permission to start receiving sessions.",
  "Anda tidak memiliki izin untuk meminta hitung ulang.":
    "You do not have permission to request recounts.",
  "Anda tidak memiliki izin untuk memulihkan akun karyawan.":
    "You do not have permission to recover employee accounts.",
  "Anda tidak memiliki izin untuk mencadangkan stok Sales Order.":
    "You do not have permission to reserve Sales Order stock.",
  "Anda tidak memiliki izin untuk mencatat retur barang.":
    "You do not have permission to record returns.",
  "Anda tidak memiliki izin untuk mendaftarkan kedatangan barang masuk.":
    "You do not have permission to register inbound deliveries.",
  "Anda tidak memiliki izin untuk mengajukan penyesuaian stok.":
    "You do not have permission to submit stock adjustments.",
  "Anda tidak memiliki izin untuk mengakses Delivery Order.":
    "You do not have permission to access Delivery Orders.",
  "Anda tidak memiliki izin untuk mengakses Purchase Order.":
    "You do not have permission to access Purchase Orders.",
  "Anda tidak memiliki izin untuk mengakses Sales Order.":
    "You do not have permission to access Sales Orders.",
  "Anda tidak memiliki izin untuk mengakses antrean Cek & Kemas.":
    "You do not have permission to access the Check & Pack queue.",
  "Anda tidak memiliki izin untuk mengakses data gudang.":
    "You do not have permission to access warehouse data.",
  "Anda tidak memiliki izin untuk mengakses data inventaris.":
    "You do not have permission to access inventory data.",
  "Anda tidak memiliki izin untuk mengakses data pelanggan.":
    "You do not have permission to access customer data.",
  "Anda tidak memiliki izin untuk mengakses data pemasok.":
    "You do not have permission to access supplier data.",
  "Anda tidak memiliki izin untuk mengakses katalog produk.":
    "You do not have permission to access the product catalog.",
  "Anda tidak memiliki izin untuk mengakses kategori produk.":
    "You do not have permission to access product categories.",
  "Anda tidak memiliki izin untuk mengakses laporan operasional.":
    "You do not have permission to access operational reports.",
  "Anda tidak memiliki izin untuk mengakses log audit sistem.":
    "You do not have permission to access system audit logs.",
  "Anda tidak memiliki izin untuk mengakses manajemen karyawan.":
    "You do not have permission to access employee management.",
  "Anda tidak memiliki izin untuk mengakses pengiriman.":
    "You do not have permission to access shipments.",
  "Anda tidak memiliki izin untuk mengakses penyesuaian stok.":
    "You do not have permission to access stock adjustments.",
  "Anda tidak memiliki izin untuk mengakses retur barang.":
    "You do not have permission to access returns.",
  "Anda tidak memiliki izin untuk mengakses stock opname.":
    "You do not have permission to access stock counts.",
  "Anda tidak memiliki izin untuk mengakses transfer stok.":
    "You do not have permission to access stock transfers.",
  "Anda tidak memiliki izin untuk mengakses tugas picking.":
    "You do not have permission to access picking tasks.",
  "Anda tidak memiliki izin untuk mengelola data pelanggan.":
    "You do not have permission to manage customer data.",
  "Anda tidak memiliki izin untuk mengelola data pemasok.":
    "You do not have permission to manage supplier data.",
  "Anda tidak memiliki izin untuk mengelola gudang.":
    "You do not have permission to manage warehouses.",
  "Anda tidak memiliki izin untuk mengelola kategori produk.":
    "You do not have permission to manage product categories.",
  "Anda tidak memiliki izin untuk mengelola master data produk.":
    "You do not have permission to manage product master data.",
  "Anda tidak memiliki izin untuk mengubah Sales Order.":
    "You do not have permission to edit Sales Orders.",
  "Anda tidak memiliki izin untuk mengubah data karyawan.":
    "You do not have permission to edit employee data.",

  // --- Employees ---
  "Catat hasil verifikasi identitas karyawan (minimal 5 karakter).":
    "Record employee identity verification notes (at least 5 characters).",
  "Data karyawan berhasil diperbarui.": "Employee data updated successfully.",
  "ID karyawan atau alamat email sudah terdaftar.":
    "Employee ID or email address is already registered.",
  "ID karyawan hanya boleh berisi huruf, angka, tanda hubung, atau garis bawah.":
    "Employee ID may only contain letters, numbers, hyphens, or underscores.",
  "ID karyawan maksimal 32 karakter.": "Employee ID may be at most 32 characters.",
  "ID karyawan minimal 2 karakter.": "Employee ID must be at least 2 characters.",
  "ID karyawan tersebut sudah terdaftar.": "That employee ID is already registered.",
  "Karyawan harus memiliki minimal satu gudang.":
    "Employee must be assigned to at least one warehouse.",
  "Karyawan harus memiliki minimal satu peran.":
    "Employee must have at least one role.",
  "Nama lengkap maksimal 120 karakter.": "Full name may be at most 120 characters.",
  "Nama lengkap minimal 2 karakter.": "Full name must be at least 2 characters.",
  "Pilih minimal satu gudang untuk karyawan.":
    "Select at least one warehouse for the employee.",
  "Pilih minimal satu peran untuk karyawan.":
    "Select at least one role for the employee.",
  "Satu atau lebih gudang tidak valid.": "One or more warehouses are invalid.",
  "Satu atau lebih gudang yang dipilih tidak valid.":
    "One or more selected warehouses are invalid.",
  "Satu atau lebih peran tidak valid.": "One or more roles are invalid.",
  "Satu atau lebih peran yang dipilih tidak valid.":
    "One or more selected roles are invalid.",

  // --- Warehouses & Locations ---
  "Aktifkan lokasi induk terlebih dahulu.":
    "Activate the parent location first.",
  "Alamat maksimal 300 karakter.": "Address may be at most 300 characters.",
  "Data gudang berhasil diperbarui.": "Warehouse updated successfully.",
  "Data lokasi berhasil diperbarui.": "Location updated successfully.",
  "Gudang berhasil diaktifkan kembali.": "Warehouse reactivated successfully.",
  "Gudang berhasil dibuat.": "Warehouse created successfully.",
  "Gudang berhasil dinonaktifkan.": "Warehouse deactivated successfully.",
  "Gudang sudah aktif.": "Warehouse is already active.",
  "Gudang sudah nonaktif.": "Warehouse is already inactive.",
  "Gudang tidak aktif tidak dapat ditambahkan lokasi baru.":
    "Cannot add a new location to an inactive warehouse.",
  "Gudang tidak ditemukan atau tidak aktif.":
    "Warehouse not found or inactive.",
  "Gudang tidak ditemukan.": "Warehouse not found.",
  "Gudang wajib dipilih.": "Warehouse is required.",
  "Hierarki lokasi tidak boleh membentuk siklus.":
    "Location hierarchy cannot contain a cycle.",
  "Kode gudang hanya boleh berisi huruf, angka, tanda hubung, atau garis bawah.":
    "Warehouse code may only contain letters, numbers, hyphens, or underscores.",
  "Kode gudang maksimal 24 karakter.": "Warehouse code may be at most 24 characters.",
  "Kode gudang minimal 2 karakter.": "Warehouse code must be at least 2 characters.",
  "Kode gudang tersebut sudah terdaftar.": "That warehouse code is already registered.",
  "Kode gudang wajib diisi untuk penomoran dokumen.":
    "Warehouse code is required for document numbering.",
  "Kode lokasi hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.":
    "Location code may only contain letters, numbers, dots, hyphens, or underscores.",
  "Kode lokasi maksimal 32 karakter.": "Location code may be at most 32 characters.",
  "Kode lokasi tersebut sudah digunakan di gudang ini.":
    "That location code is already in use in this warehouse.",
  "Kode lokasi wajib diisi.": "Location code is required.",
  "Level lokasi harus tetap lebih tinggi dari seluruh lokasi anak.":
    "Location level must remain higher than all child locations.",
  "Level lokasi induk harus lebih tinggi dari level lokasi ini.":
    "Parent location level must be higher than this location's level.",
  "Lokasi berhasil diaktifkan kembali.": "Location reactivated successfully.",
  "Lokasi berhasil dibuat.": "Location created successfully.",
  "Lokasi berhasil dinonaktifkan.": "Location deactivated successfully.",
  "Lokasi induk tidak aktif.": "Parent location is inactive.",
  "Lokasi induk tidak ditemukan di gudang ini.":
    "Parent location not found in this warehouse.",
  "Lokasi sudah aktif.": "Location is already active.",
  "Lokasi sudah nonaktif.": "Location is already inactive.",
  "Lokasi tidak dapat menjadi induk bagi dirinya sendiri.":
    "A location cannot be its own parent.",
  "Lokasi tidak ditemukan atau tidak termasuk dalam gudang yang dipilih.":
    "Location not found or does not belong to the selected warehouse.",
  "Lokasi tidak ditemukan.": "Location not found.",
  "Nama gudang maksimal 120 karakter.": "Warehouse name may be at most 120 characters.",
  "Nama gudang minimal 2 karakter.": "Warehouse name must be at least 2 characters.",
  "Nama lokasi maksimal 120 karakter.": "Location name may be at most 120 characters.",
  "Nama lokasi minimal 2 karakter.": "Location name must be at least 2 characters.",
  "Nonaktifkan seluruh lokasi anak yang aktif terlebih dahulu.":
    "Deactivate all active child locations first.",

  // --- Partners, Products, Categories, UoM & Barcodes ---
  "Barcode berhasil didaftarkan.": "Barcode registered successfully.",
  "Barcode berhasil dihapus.": "Barcode deleted successfully.",
  "Barcode tidak ditemukan.": "Barcode not found.",
  "Data produk berhasil diperbarui.": "Product updated successfully.",
  "Faktor konversi harus lebih besar dari 0.":
    "Conversion factor must be greater than 0.",
  "Format kode satuan tidak valid.": "Invalid unit code format.",
  "Format satuan dasar tidak valid.": "Invalid base unit format.",
  "Kategori berhasil diaktifkan kembali.": "Category reactivated successfully.",
  "Kategori berhasil dinonaktifkan.": "Category deactivated successfully.",
  "Kategori produk berhasil dibuat.": "Product category created successfully.",
  "Kategori produk berhasil diperbarui.": "Product category updated successfully.",
  "Kategori produk tidak ditemukan.": "Product category not found.",
  "Kategori produk tidak valid atau nonaktif.":
    "Product category is invalid or inactive.",
  "Kategori sudah aktif.": "Category is already active.",
  "Kategori sudah nonaktif.": "Category is already inactive.",
  "Kode barcode hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.":
    "Barcode may only contain letters, numbers, dots, hyphens, or underscores.",
  "Kode barcode maksimal 64 karakter.": "Barcode may be at most 64 characters.",
  "Kode barcode minimal 3 karakter.": "Barcode must be at least 3 characters.",
  "Kode barcode tersebut sudah terdaftar pada produk lain.":
    "That barcode is already registered to another product.",
  "Kode barcode tersebut sudah terdaftar.": "That barcode is already registered.",
  "Kode barcode tidak boleh kosong.": "Barcode cannot be empty.",
  "Kode hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.":
    "Code may only contain letters, numbers, dots, hyphens, or underscores.",
  "Kode kategori hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.":
    "Category code may only contain letters, numbers, dots, hyphens, or underscores.",
  "Kode kategori maksimal 24 karakter.": "Category code may be at most 24 characters.",
  "Kode kategori minimal 2 karakter.": "Category code must be at least 2 characters.",
  "Kode kategori tersebut sudah terdaftar.": "That category code is already registered.",
  "Kode maksimal 32 karakter.": "Code may be at most 32 characters.",
  "Kode minimal 2 karakter.": "Code must be at least 2 characters.",
  "Kode satuan konversi tidak boleh sama dengan satuan dasar produk.":
    "Conversion unit code cannot be the same as the product's base unit.",
  "Kode satuan wajib diisi.": "Unit code is required.",
  "Konversi satuan berhasil dihapus.": "Unit conversion deleted successfully.",
  "Konversi satuan berhasil ditambahkan.": "Unit conversion added successfully.",
  "Konversi satuan tidak ditemukan.": "Unit conversion not found.",
  "Konversi untuk satuan tersebut sudah ada.":
    "A conversion for that unit already exists.",
  "Nama kategori minimal 2 karakter.": "Category name must be at least 2 characters.",
  "Nama minimal 2 karakter.": "Name must be at least 2 characters.",
  "Nama produk minimal 2 karakter.": "Product name must be at least 2 characters.",
  "Pelanggan referensi tidak ditemukan.": "Referenced customer not found.",
  "Pelanggan tidak ditemukan atau tidak aktif.": "Customer not found or inactive.",
  "Pelanggan wajib dipilih.": "Customer is required.",
  "Pemasok referensi tidak ditemukan.": "Referenced supplier not found.",
  "Pemasok tidak ditemukan atau tidak aktif.": "Supplier not found or inactive.",
  "Produk berhasil diaktifkan kembali.": "Product reactivated successfully.",
  "Produk berhasil dibuat.": "Product created successfully.",
  "Produk berhasil dinonaktifkan.": "Product deactivated successfully.",
  "Produk sudah aktif.": "Product is already active.",
  "Produk sudah nonaktif.": "Product is already inactive.",
  "Produk tidak ditemukan.": "Product not found.",
  "Produk wajib dipilih.": "Product is required.",
  "SKU hanya boleh berisi huruf, angka, titik, tanda hubung, atau garis bawah.":
    "SKU may only contain letters, numbers, dots, hyphens, or underscores.",
  "SKU maksimal 48 karakter.": "SKU may be at most 48 characters.",
  "SKU minimal 2 karakter.": "SKU must be at least 2 characters.",
  "SKU tersebut sudah terdaftar.": "That SKU is already registered.",
  "Satuan (UoM) wajib diisi.": "Unit (UoM) is required.",
  "Satuan barcode harus berupa satuan dasar atau satuan konversi terdaftar.":
    "Barcode unit must be the base unit or a registered conversion unit.",
  "Satuan dasar maksimal 16 karakter.": "Base unit may be at most 16 characters.",
  "Satuan dasar wajib diisi.": "Base unit is required.",
  "Satuan ini masih digunakan oleh barcode terdaftar. Hapus atau ubah barcode terkait terlebih dahulu.":
    "This unit is still used by a registered barcode. Delete or update the barcode first.",
  "Satuan wajib diisi.": "Unit is required.",

  // --- Inbound (PO, Delivery, Receiving, GRN, Putaway, Discrepancies) ---
  "Baris produk tidak ditemukan pada sesi penerimaan ini.":
    "Product line not found in this receiving session.",
  "Deskripsi selisih minimal 3 karakter.":
    "Discrepancy description must be at least 3 characters.",
  "GRN tidak dapat dikonfirmasi karena masih ada selisih (discrepancy) yang belum diselesaikan/disetujui.":
    "GRN cannot be confirmed while there are unresolved or unapproved discrepancies.",
  "Hanya Purchase Order berstatus DRAFT yang dapat disetujui.":
    "Only DRAFT Purchase Orders can be approved.",
  "Hanya Purchase Order berstatus DRAFT yang dapat diubah.":
    "Only DRAFT Purchase Orders can be edited.",
  "Hanya pengguna dengan izin persetujuan PO yang dapat membatalkan PO berstatus APPROVED.":
    "Only users with PO approval permission can cancel an APPROVED Purchase Order.",
  "Hanya sesi penerimaan berstatus IN_PROGRESS yang dapat dikonfirmasi menjadi GRN.":
    "Only IN_PROGRESS receiving sessions can be confirmed as a GRN.",
  "Harga satuan tidak boleh negatif.": "Unit price cannot be negative.",
  "Harga satuan tidak valid.": "Invalid unit price.",
  "Jumlah barang baik harus berupa angka valid.": "Good quantity must be a valid number.",
  "Jumlah barang baik tidak boleh negatif.": "Good quantity cannot be negative.",
  "Jumlah karantina/rusak harus berupa angka valid.":
    "Quarantine/damaged quantity must be a valid number.",
  "Jumlah karantina/rusak tidak boleh negatif.":
    "Quarantine/damaged quantity cannot be negative.",
  "Jumlah penerimaan hanya dapat diubah saat sesi berstatus IN_PROGRESS.":
    "Received quantities can only be edited while the session is IN_PROGRESS.",
  "Jumlah pesanan harus berupa angka valid.": "Order quantity must be a valid number.",
  "Jumlah pesanan harus lebih besar dari nol.": "Order quantity must be greater than zero.",
  "Jumlah pesanan harus lebih dari 0.": "Order quantity must be greater than 0.",
  "Jumlah pesanan tidak valid.": "Invalid order quantity.",
  "Jumlah putaway harus berupa angka valid.": "Putaway quantity must be a valid number.",
  "Jumlah putaway harus lebih besar dari nol.": "Putaway quantity must be greater than zero.",
  "Kedatangan barang hanya dapat didaftarkan untuk Purchase Order berstatus APPROVED atau PARTIALLY_RECEIVED.":
    "Inbound deliveries can only be registered for APPROVED or PARTIALLY_RECEIVED Purchase Orders.",
  "Kedatangan barang masuk tidak ditemukan.": "Inbound delivery not found.",
  "Kedatangan yang sedang diterima, selesai, atau dibatalkan tidak dapat diubah.":
    "Deliveries that are receiving, completed, or cancelled cannot be edited.",
  "Kedatangan yang sudah tiba (ARRIVED) tidak dapat dikembalikan ke SCHEDULED.":
    "An ARRIVED delivery cannot be reverted to SCHEDULED.",
  "Laporan selisih DAMAGED untuk produk ini ditolak oleh manajer. Koreksi jumlah karantina menjadi 0 atau ajukan laporan selisih baru yang disetujui sebelum konfirmasi GRN.":
    "The DAMAGED discrepancy report for this product was rejected by the manager. Reset quarantine quantity to 0 or submit a new approved discrepancy report before confirming GRN.",
  "Laporan selisih SHORTAGE untuk produk ini ditolak oleh manajer. Hitung ulang dan lengkapi jumlah diterima sesuai harapan, atau ajukan laporan selisih baru yang disetujui sebelum konfirmasi GRN.":
    "The SHORTAGE discrepancy report for this product was rejected by the manager. Recount to match the expected quantity or submit a new approved discrepancy report before confirming GRN.",
  "Laporan selisih WRONG_ITEM untuk produk ini ditolak oleh manajer. Koreksi jumlah diterima menjadi 0 atau ajukan laporan selisih baru yang disetujui sebelum konfirmasi GRN.":
    "The WRONG_ITEM discrepancy report for this product was rejected by the manager. Reset received quantity to 0 or submit a new approved discrepancy report before confirming GRN.",
  "Laporan selisih hanya dapat diselesaikan selama sesi penerimaan berstatus IN_PROGRESS.":
    "Discrepancy reports can only be resolved while the receiving session is IN_PROGRESS.",
  "Laporan selisih ini sudah diselesaikan sebelumnya.":
    "This discrepancy report has already been resolved.",
  "Laporan selisih tidak ditemukan.": "Discrepancy report not found.",
  "Lokasi karantina harus berupa lokasi aktif bertipe QUARANTINE di gudang yang sama.":
    "Quarantine location must be an active QUARANTINE location in the same warehouse.",
  "Lokasi karantina wajib ditetapkan untuk memposting barang berstatus QUARANTINE.":
    "A quarantine location must be set to post QUARANTINE stock.",
  "Lokasi penerimaan harus berupa lokasi aktif bertipe RECEIVING di gudang yang sama.":
    "Receiving location must be an active RECEIVING location in the same warehouse.",
  "Lokasi tujuan putaway harus berupa lokasi aktif bertipe STORAGE di gudang yang sama.":
    "Putaway destination must be an active STORAGE location in the same warehouse.",
  "Maksimal 200 baris produk per Purchase Order.":
    "Maximum 200 product lines per Purchase Order.",
  "Masih ada laporan selisih OPEN dengan tipe dan produk yang sama pada sesi penerimaan ini.":
    "An OPEN discrepancy report with the same type and product already exists in this receiving session.",
  "Minimal satu produk harus memiliki jumlah diterima lebih besar dari nol sebelum konfirmasi GRN.":
    "At least one product must have a received quantity greater than zero before confirming GRN.",
  "Penerimaan fisik hanya dapat dimulai untuk kedatangan berstatus ARRIVED.":
    "Physical receiving can only be started for ARRIVED deliveries.",
  "Produk yang dilaporkan tidak ditemukan.": "Reported product not found.",
  "Produk yang dilaporkan tidak termasuk dalam sesi penerimaan ini.":
    "The reported product is not part of this receiving session.",
  "Produk yang sama tidak boleh muncul lebih dari satu kali pada satu Purchase Order.":
    "The same product cannot appear more than once in a single Purchase Order.",
  "Produk yang sama tidak dapat memiliki laporan selisih SHORTAGE dan EXCESS secara bersamaan pada sesi penerimaan yang sama.":
    "The same product cannot have both SHORTAGE and EXCESS discrepancy reports in the same receiving session.",
  "Purchase Order minimal harus memiliki 1 baris produk.":
    "Purchase Order must have at least 1 product line.",
  "Purchase Order tanpa baris produk tidak dapat disetujui.":
    "A Purchase Order with no product lines cannot be approved.",
  "Purchase Order tidak dapat dibatalkan karena sudah memiliki kedatangan barang aktif.":
    "Purchase Order cannot be cancelled because it has an active inbound delivery.",
  "Purchase Order tidak ditemukan.": "Purchase Order not found.",
  "Purchase Order yang sudah diterima sebagian/penuh atau dibatalkan tidak dapat dibatalkan.":
    "A partially/fully received or already cancelled Purchase Order cannot be cancelled.",
  "Semua baris pada Purchase Order ini sudah diterima sepenuhnya.":
    "All lines on this Purchase Order have already been fully received.",
  "Semua produk pada Purchase Order ini sudah diterima sepenuhnya.":
    "All products on this Purchase Order have already been fully received.",
  "Selisih hanya dapat dilaporkan pada sesi penerimaan berstatus IN_PROGRESS.":
    "Discrepancies can only be reported while the receiving session is IN_PROGRESS.",
  "Sesi penerimaan barang tidak ditemukan.": "Receiving session not found.",
  "Sesi penerimaan ini belum memiliki lokasi karantina (QUARANTINE) untuk barang rusak/karantina.":
    "This receiving session does not have a QUARANTINE location configured for damaged/quarantined goods.",
  "Tugas putaway tidak ditemukan.": "Putaway task not found.",
  "Tugas putaway yang dibatalkan tidak dapat dikonfirmasi.":
    "A cancelled putaway task cannot be confirmed.",
  "Untuk selisih DAMAGED (rusak), jumlah aktual tidak boleh melebihi jumlah diharapkan. Laporkan sebagai EXCESS jika jumlah diterima melebihi pesanan.":
    "For a DAMAGED discrepancy, actual quantity cannot exceed expected quantity. Report as EXCESS if received quantity exceeds the order.",
  "Untuk selisih EXCESS (kelebihan), jumlah aktual harus lebih besar dari jumlah diharapkan.":
    "For an EXCESS discrepancy, actual quantity must be greater than expected quantity.",
  "Untuk selisih SHORTAGE (kekurangan), jumlah aktual harus lebih kecil dari jumlah diharapkan.":
    "For a SHORTAGE discrepancy, actual quantity must be less than expected quantity.",
  "Untuk selisih WRONG_ITEM (barang salah), jumlah aktual harus lebih besar dari nol.":
    "For a WRONG_ITEM discrepancy, actual quantity must be greater than zero.",
  "Untuk selisih WRONG_ITEM (barang salah), nama/SKU produk aktual yang diterima wajib diisi (minimal 2 karakter).":
    "For a WRONG_ITEM discrepancy, the actual product name or SKU received is required (at least 2 characters).",
  "Produk aktual yang diterima tidak boleh sama dengan produk yang diharapkan pada PO.":
    "The actual product received cannot be the same as the expected product on the PO.",

  // --- Outbound (SO, DO, Picking, Checking, Packing, Shipment, POD) ---
  "Baris Sales Order tidak boleh duplikat dalam satu Delivery Order.":
    "Sales Order lines cannot be duplicated within a single Delivery Order.",
  "Baris produk duplikat dalam satu paket.": "Duplicate product line in a single package.",
  "Baris produk tidak boleh diduplikasi dalam satu verifikasi.":
    "Product lines cannot be duplicated in a single verification.",
  "Baris produk tidak ditemukan pada Delivery Order ini.":
    "Product line not found on this Delivery Order.",
  "Baris produk tidak termasuk dalam Sales Order ini.":
    "Product line does not belong to this Sales Order.",
  "Berat paket (kg) harus lebih dari 0.": "Package weight (kg) must be greater than 0.",
  "Berat paket tidak valid.": "Invalid package weight.",
  "Delivery Order hanya dapat dibuat dari Sales Order berstatus APPROVED atau PARTIALLY_FULFILLED.":
    "Delivery Orders can only be created from APPROVED or PARTIALLY_FULFILLED Sales Orders.",
  "Delivery Order induk tidak lagi berada pada tahap OPEN atau PICKING.":
    "Parent Delivery Order is no longer in OPEN or PICKING status.",
  "Delivery Order ini sudah memiliki data pengiriman.":
    "This Delivery Order already has a shipment.",
  "Delivery Order minimal memiliki 1 baris produk.":
    "Delivery Order must have at least 1 product line.",
  "Delivery Order tidak ditemukan.": "Delivery Order not found.",
  "Delivery Order wajib dipilih.": "Delivery Order is required.",
  "Delivery Order yang sudah memiliki barang dipick tidak dapat dibatalkan.":
    "A Delivery Order with picked items cannot be cancelled.",
  "Hanya Delivery Order berstatus OPEN (belum mulai picking) yang dapat dibatalkan.":
    "Only OPEN Delivery Orders (picking not started) can be cancelled.",
  "Hanya Sales Order berstatus DRAFT yang dapat disetujui.":
    "Only DRAFT Sales Orders can be approved.",
  "Hanya Sales Order berstatus DRAFT yang dapat diubah.":
    "Only DRAFT Sales Orders can be edited.",
  "Hanya pengguna dengan izin persetujuan Sales Order (so:approve) yang dapat membatalkan Sales Order yang sudah disetujui.":
    "Only users with Sales Order approval permission (so:approve) can cancel an approved Sales Order.",
  "Hanya pengiriman berstatus STAGED yang dapat diposting dispatch.":
    "Only STAGED shipments can be dispatched.",
  "Jumlah kemas harus lebih dari 0.": "Pack quantity must be greater than 0.",
  "Jumlah kemas tidak valid.": "Invalid pack quantity.",
  "Jumlah pengiriman harus lebih dari 0.": "Delivery quantity must be greater than 0.",
  "Jumlah pengiriman tidak valid.": "Invalid delivery quantity.",
  "Jumlah picking harus lebih dari 0.": "Picking quantity must be greater than 0.",
  "Jumlah picking melebihi sisa reservasi pada lokasi ini.":
    "Picking quantity exceeds remaining reservation at this location.",
  "Jumlah picking tidak valid.": "Invalid picking quantity.",
  "Jumlah verifikasi tidak boleh negatif.": "Verified quantity cannot be negative.",
  "Jumlah verifikasi tidak valid.": "Invalid verified quantity.",
  "Kode lokasi sumber wajib diverifikasi (pindai atau input manual).":
    "Source location code must be verified (scan or manual entry).",
  "Kode paket wajib diisi.": "Package code is required.",
  "Lokasi dispatch tidak valid atau bukan lokasi DISPATCH aktif pada gudang ini.":
    "Dispatch location is invalid or not an active DISPATCH location in this warehouse.",
  "Lokasi staging tidak valid atau bukan lokasi STAGING aktif pada gudang ini.":
    "Staging location is invalid or not an active STAGING location in this warehouse.",
  "Lokasi staging wajib dipilih.": "Staging location is required.",
  "Minimal 1 baris produk untuk diverifikasi.":
    "At least 1 product line is required for verification.",
  "Minimal 1 paket harus dibuat sebelum menyelesaikan pengemasan.":
    "At least 1 package must be created before completing packing.",
  "Minimal satu produk harus diverifikasi (> 0) sebelum melanjutkan ke tahap CHECKING.":
    "At least one product must be verified (> 0) before proceeding to CHECKING.",
  "Nama penerima wajib diisi.": "Recipient name is required.",
  "Paket minimal berisi 1 baris produk.": "Package must contain at least 1 product line.",
  "Pengemasan hanya dapat dilakukan setelah verifikasi barang (status CHECKING).":
    "Packing can only be performed after item verification (CHECKING status).",
  "Pengiriman hanya dapat dibuat untuk Delivery Order berstatus PACKED.":
    "Shipments can only be created for PACKED Delivery Orders.",
  "Pengiriman referensi tidak ditemukan pada gudang ini.":
    "Referenced shipment not found in this warehouse.",
  "Pengiriman tidak ditemukan.": "Shipment not found.",
  "Pengiriman tidak memiliki paket untuk dikirim.":
    "Shipment has no packages to dispatch.",
  "Produk wajib diverifikasi (pindai atau konfirmasi manual).":
    "Product must be verified (scan or manual confirmation).",
  "Proof of Delivery hanya dapat dicatat untuk pengiriman berstatus DISPATCHED.":
    "Proof of Delivery can only be recorded for DISPATCHED shipments.",
  "Proof of Delivery untuk pengiriman ini sudah tercatat.":
    "Proof of Delivery has already been recorded for this shipment.",
  "Sales Order maksimal memiliki 200 baris produk.":
    "Sales Order may have at most 200 product lines.",
  "Sales Order masih memiliki Delivery Order aktif. Batalkan Delivery Order terlebih dahulu.":
    "Sales Order still has active Delivery Orders. Cancel them first.",
  "Sales Order minimal memiliki 1 baris produk.":
    "Sales Order must have at least 1 product line.",
  "Sales Order referensi tidak ditemukan pada gudang ini.":
    "Referenced Sales Order not found in this warehouse.",
  "Sales Order sudah diproses oleh permintaan lain.":
    "Sales Order was already processed by another request.",
  "Sales Order tanpa baris produk tidak dapat disetujui.":
    "A Sales Order with no product lines cannot be approved.",
  "Sales Order tidak ditemukan.": "Sales Order not found.",
  "Sales Order wajib dipilih.": "Sales Order is required.",
  "Sales Order yang sudah dipenuhi sebagian/penuh atau sudah dibatalkan tidak dapat dibatalkan.":
    "A partially/fully fulfilled or already cancelled Sales Order cannot be cancelled.",
  "Sales Order yang sudah memiliki barang terkirim tidak dapat dibatalkan.":
    "A Sales Order with dispatched items cannot be cancelled.",
  "Selesaikan pengemasan hanya dapat dilakukan pada Delivery Order berstatus CHECKING.":
    "Packing can only be completed for Delivery Orders in CHECKING status.",
  "Seluruh jumlah pesanan pada Sales Order ini sudah dicadangkan atau dikirim.":
    "All ordered quantities on this Sales Order are already reserved or dispatched.",
  "Tanggal target pengiriman tidak valid.": "Invalid target delivery date.",
  "Tidak ada stok tersedia tambahan di lokasi penyimpanan yang dapat dicadangkan saat ini.":
    "No additional available stock in storage locations can be reserved right now.",
  "Tugas picking ini sudah selesai atau dibatalkan.":
    "This picking task is already completed or cancelled.",
  "Tugas picking tidak ditemukan.": "Picking task not found.",
  "Verifikasi barang hanya dapat dilakukan pada Delivery Order berstatus PICKED atau CHECKING.":
    "Item verification can only be performed on PICKED or CHECKING Delivery Orders.",
  "Verifikasi paket hanya dapat dilakukan pada pengiriman berstatus STAGED.":
    "Package verification can only be performed on STAGED shipments.",
  "Waktu penerimaan (POD) tidak boleh lebih awal dari waktu pengiriman (dispatch).":
    "Proof of Delivery time cannot be earlier than dispatch time.",
  "Waktu penerimaan tidak valid.": "Invalid receipt timestamp.",

  // --- Inventory & Inventory Control (Adjustments, Stock Counts, Transfers, Returns) ---
  "Alasan penolakan wajib diisi.": "Rejection reason is required.",
  "Alasan penyesuaian wajib diisi.": "Adjustment reason is required.",
  "Alasan retur wajib diisi.": "Return reason is required.",
  "Baris retur tidak ditemukan.": "Return line not found.",
  "Baris stock opname tidak ditemukan.": "Stock count line not found.",
  "Hanya penyesuaian berstatus DRAFT yang dapat diajukan.":
    "Only DRAFT adjustments can be submitted.",
  "Hanya penyesuaian berstatus PENDING_APPROVAL yang dapat disetujui.":
    "Only PENDING_APPROVAL adjustments can be approved.",
  "Hanya penyesuaian berstatus PENDING_APPROVAL yang dapat ditolak.":
    "Only PENDING_APPROVAL adjustments can be rejected.",
  "Hanya retur yang belum diselesaikan yang dapat dibatalkan.":
    "Only uncompleted returns can be cancelled.",
  "Hanya stock opname berstatus IN_PROGRESS yang dapat diajukan untuk peninjauan.":
    "Only IN_PROGRESS stock counts can be submitted for review.",
  "Hanya stock opname berstatus PENDING_REVIEW yang dapat disetujui.":
    "Only PENDING_REVIEW stock counts can be approved.",
  "Hanya transfer berstatus DRAFT yang dapat dibatalkan.":
    "Only DRAFT transfers can be cancelled.",
  "Hanya transfer berstatus DRAFT yang dapat dikonfirmasi.":
    "Only DRAFT transfers can be confirmed.",
  "Hitung ulang hanya dapat disimpan pada status PENDING_REVIEW.":
    "Recounts can only be saved in PENDING_REVIEW status.",
  "Hitung ulang hanya diperbolehkan untuk baris yang diminta hitung ulang oleh supervisor.":
    "Recounts are only allowed for lines flagged for recount by a supervisor.",
  "Input hitungan hanya dapat dilakukan saat status IN_PROGRESS.":
    "Count entries can only be recorded while status is IN_PROGRESS.",
  "Inspeksi hanya dapat dilakukan pada retur berstatus REGISTERED atau INSPECTED.":
    "Inspection can only be performed on REGISTERED or INSPECTED returns.",
  "Jumlah aktual tidak boleh negatif.": "Actual quantity cannot be negative.",
  "Jumlah aktual tidak valid.": "Invalid actual quantity.",
  "Jumlah hitung ulang tidak boleh negatif.": "Recount quantity cannot be negative.",
  "Jumlah hitung ulang tidak valid.": "Invalid recount quantity.",
  "Jumlah hitungan tidak boleh negatif.": "Counted quantity cannot be negative.",
  "Jumlah hitungan tidak valid.": "Invalid counted quantity.",
  "Jumlah konsumsi reservasi harus lebih dari 0.":
    "Reservation consumption quantity must be greater than 0.",
  "Jumlah pemindahan harus berupa angka valid.": "Transfer quantity must be a valid number.",
  "Jumlah pemindahan harus lebih besar dari nol.": "Transfer quantity must be greater than zero.",
  "Jumlah pergerakan harus berupa angka valid.": "Movement quantity must be a valid number.",
  "Jumlah pergerakan tidak boleh nol.": "Movement quantity cannot be zero.",
  "Jumlah reservasi harus berupa angka valid.": "Reservation quantity must be a valid number.",
  "Jumlah reservasi harus lebih besar dari nol.": "Reservation quantity must be greater than zero.",
  "Jumlah retur harus lebih dari 0.": "Return quantity must be greater than 0.",
  "Jumlah retur tidak valid.": "Invalid return quantity.",
  "Jumlah transfer harus lebih dari 0.": "Transfer quantity must be greater than 0.",
  "Jumlah transfer tidak valid.": "Invalid transfer quantity.",
  "Lokasi asal atau tujuan tidak ditemukan atau tidak aktif pada gudang ini.":
    "Source or destination location not found or inactive in this warehouse.",
  "Lokasi dan status tujuan tidak boleh sama dengan asal.":
    "Destination location and status cannot be the same as the source.",
  "Lokasi pada baris penyesuaian tidak ditemukan atau tidak aktif pada gudang ini.":
    "Location on adjustment line not found or inactive in this warehouse.",
  "Lokasi penerimaan retur tidak valid pada gudang ini.":
    "Return receiving location is invalid in this warehouse.",
  "Lokasi penerimaan retur wajib dipilih.": "Return receiving location is required.",
  "Lokasi tujuan disposisi tidak valid pada gudang ini.":
    "Disposition destination location is invalid in this warehouse.",
  "Minimal 1 baris hitung ulang.": "At least 1 recount line is required.",
  "Minimal 1 baris hitungan.": "At least 1 count line is required.",
  "Minimal 1 baris inspeksi.": "At least 1 inspection line is required.",
  "Penyesuaian minimal memiliki 1 baris produk.":
    "Adjustment must have at least 1 product line.",
  "Permintaan hitung ulang hanya dapat dilakukan pada status PENDING_REVIEW.":
    "Recount requests can only be made in PENDING_REVIEW status.",
  "Permintaan penyesuaian stok tidak ditemukan.": "Stock adjustment request not found.",
  "Perubahan status stok (karantina/rusak) memerlukan izin persetujuan manajer.":
    "Stock status changes (quarantine/damaged) require manager approval permission.",
  "Pilih minimal 1 baris untuk hitung ulang.":
    "Select at least 1 line to recount.",
  "Produk pada baris penyesuaian tidak ditemukan.":
    "Product on adjustment line not found.",
  "Produk pada baris retur tidak ditemukan.": "Product on return line not found.",
  "Produk pada baris transfer tidak ditemukan atau tidak aktif.":
    "Product on transfer line not found or inactive.",
  "Reservasi ini sudah tidak aktif dan tidak dapat digunakan untuk picking.":
    "This reservation is no longer active and cannot be used for picking.",
  "Reservasi ini sudah tidak aktif dan tidak dapat diubah statusnya.":
    "This reservation is no longer active and its status cannot be changed.",
  "Reservasi inventaris tidak ditemukan.": "Inventory reservation not found.",
  "Reservasi stok tambahan hanya dapat dilakukan pada Sales Order berstatus APPROVED atau PARTIALLY_FULFILLED.":
    "Additional stock reservation is only allowed on APPROVED or PARTIALLY_FULFILLED Sales Orders.",
  "Retur barang harus melalui tahap inspeksi (INSPECTED) sebelum diselesaikan.":
    "Returns must be inspected (INSPECTED status) before completion.",
  "Retur barang tidak ditemukan.": "Return order not found.",
  "Retur ke pemasok hanya dapat menggunakan disposisi SUPPLIER_RETURN atau DISPOSAL.":
    "Supplier returns can only use SUPPLIER_RETURN or DISPOSAL disposition.",
  "Retur ke pemasok tidak valid untuk disposisi restock.":
    "Supplier returns cannot use a restock disposition.",
  "Retur minimal memiliki 1 baris produk.": "Return must have at least 1 product line.",
  "Sebagian baris yang dipilih tidak termasuk dalam sesi stock opname ini.":
    "Some selected lines do not belong to this stock count session.",
  "Sebagian lokasi yang dipilih tidak ditemukan atau tidak aktif pada gudang ini.":
    "Some selected locations were not found or are inactive in this warehouse.",
  "Sebagian produk yang dipilih tidak ditemukan atau tidak aktif.":
    "Some selected products were not found or are inactive.",
  "Sesi stock opname tidak ditemukan.": "Stock count session not found.",
  "Stok tersedia (available) tidak mencukupi untuk reservasi.":
    "Insufficient available stock for reservation.",
  "Stok tersedia tidak mencukupi karena sebagian sedang dicadangkan (reserved).":
    "Insufficient available stock because part of it is currently reserved.",
  "Stok tidak mencukupi untuk pergerakan ini (saldo tidak boleh negatif).":
    "Insufficient stock for this movement (balance cannot be negative).",
  "Tidak ada saldo stok aktif yang cocok untuk dibuatkan sesi stock opname.":
    "No matching active stock balances found to create a stock count session.",
  "Transfer minimal memiliki 1 baris produk.":
    "Transfer must have at least 1 product line.",
  "Transfer stok tidak ditemukan.": "Stock transfer not found.",
  "Jumlah pesanan terlalu besar.": "Order quantity is too large.",
  "Jumlah pesanan (satuan dasar) harus lebih besar dari nol.":
    "Order quantity (base unit) must be greater than zero.",
  "Jumlah pesanan (satuan dasar) terlalu besar.":
    "Order quantity (base unit) is too large.",
  "Harga satuan terlalu besar.": "Unit price is too large.",
  "Jumlah barang baik terlalu besar.": "Good quantity is too large.",
  "Jumlah karantina/rusak terlalu besar.":
    "Quarantine/damaged quantity is too large.",
};

function lookupMap(
  map: Record<string, string>,
  key: string,
): string | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

type PatternRule = [RegExp, (...args: string[]) => string];

const SERVER_PATTERN_EN: PatternRule[] = [
  [
    /^(Pemasok|Pelanggan) tidak ditemukan\.$/,
    (_, label) => `${lookupMap(ENTITY_LABEL_EN, label) ?? label} not found.`,
  ],
  [
    /^(Pemasok|Pelanggan) berhasil dibuat\.$/,
    (_, label) =>
      `${lookupMap(ENTITY_LABEL_EN, label) ?? label} created successfully.`,
  ],
  [
    /^(Pemasok|Pelanggan) berhasil diaktifkan kembali\.$/,
    (_, label) =>
      `${lookupMap(ENTITY_LABEL_EN, label) ?? label} reactivated successfully.`,
  ],
  [
    /^(Pemasok|Pelanggan) berhasil dinonaktifkan\.$/,
    (_, label) =>
      `${lookupMap(ENTITY_LABEL_EN, label) ?? label} deactivated successfully.`,
  ],
  [
    /^(Pemasok|Pelanggan) sudah aktif\.$/,
    (_, label) =>
      `${lookupMap(ENTITY_LABEL_EN, label) ?? label} is already active.`,
  ],
  [
    /^(Pemasok|Pelanggan) sudah nonaktif\.$/,
    (_, label) =>
      `${lookupMap(ENTITY_LABEL_EN, label) ?? label} is already inactive.`,
  ],
  [
    /^Data (pemasok|pelanggan) berhasil diperbarui\.$/,
    (_, label) =>
      `${lookupMap(ENTITY_LABEL_EN, label) === "supplier" ? "Supplier" : "Customer"} updated successfully.`,
  ],
  [
    /^Kode (pemasok|pelanggan) tersebut sudah terdaftar\.$/,
    (_, label) =>
      `That ${lookupMap(ENTITY_LABEL_EN, label) ?? label} code is already registered.`,
  ],
  [
    /^Header (.+) permintaan tidak valid\.$/,
    (_, header) => `Invalid request ${header} header.`,
  ],
  [
    /^Kata sandi minimal (\d+) karakter\.$/,
    (_, n) => `Password must be at least ${n} characters.`,
  ],
  [
    /^Kata sandi maksimal (\d+) karakter\.$/,
    (_, n) => `Password may be at most ${n} characters.`,
  ],
  [
    /^(.+) harus berupa angka yang valid\.$/,
    (_, label) =>
      `${lookupMap(FIELD_LABEL_EN, label) ?? label} must be a valid number.`,
  ],
  [
    /^(.+) untuk satuan (.+) harus berupa bilangan bulat \(tidak boleh desimal\)\.$/,
    (_, label, uom) =>
      `${lookupMap(FIELD_LABEL_EN, label) ?? label} for unit ${uom} must be a whole number (decimals not allowed).`,
  ],
  [
    /^Pemisahan tugas: Anda tidak dapat menyetujui (.+) yang Anda ajukan sendiri\.$/,
    (_, op) =>
      `Separation of duties: You cannot approve a ${lookupMap(ENTITY_LABEL_EN, op) ?? op} that you submitted yourself.`,
  ],
  [
    /^Produk pada baris (.+) tidak ditemukan\.$/,
    (_, doc) => `Product on ${doc} line not found.`,
  ],
  [
    /^Produk (.+) tidak boleh diduplikasi pada (.+) yang sama\.$/,
    (_, sku, doc) => `Product ${sku} cannot be duplicated on the same ${doc}.`,
  ],
  [
    /^Produk (.+) tidak aktif dan tidak dapat dipesan\.$/,
    (_, sku) => `Product ${sku} is inactive and cannot be ordered.`,
  ],
  [
    /^Produk (.+) tidak aktif\.$/,
    (_, sku) => `Product ${sku} is inactive.`,
  ],
  [
    /^Satuan (.+) tidak terdaftar untuk produk (.+) \(satuan dasar: (.+)\)\.$/,
    (_, uom, sku, base) =>
      `Unit ${uom} is not registered for product ${sku} (base unit: ${base}).`,
  ],
  [
    /^Barcode "(.+)" tidak dikenali di gudang ini\.$/,
    (_, code) => `Barcode "${code}" was not recognized in this warehouse.`,
  ],
  [
    /^Barcode (.+) adalah lokasi gudang, bukan (paket|produk)\.$/,
    (_, code, kind) =>
      `Barcode ${code} is a warehouse location, not a ${kind === "paket" ? "package" : "product"}.`,
  ],
  [
    /^Barcode (.+) adalah produk, bukan (lokasi gudang|paket)\.$/,
    (_, code, kind) =>
      `Barcode ${code} is a product, not a ${kind === "paket" ? "package" : "warehouse location"}.`,
  ],
  [
    /^Barcode (.+) adalah paket pengiriman, bukan (produk|lokasi gudang)\.$/,
    (_, code, kind) =>
      `Barcode ${code} is a shipping package, not a ${kind === "produk" ? "product" : "warehouse location"}.`,
  ],
  [
    /^Lokasi (.+) bertipe (.+), bukan (.+)\.$/,
    (_, code, actual, expected) =>
      `Location ${code} has type ${actual}, not ${expected}.`,
  ],
  [
    /^Lokasi (.+) tidak aktif\.$/,
    (_, code) => `Location ${code} is inactive.`,
  ],
  [
    /^Lokasi dan status tujuan tidak boleh sama dengan asal untuk (.+)\.$/,
    (_, sku) => `Destination location and status cannot be the same as source for ${sku}.`,
  ],
  [
    /^Lokasi yang dipindai \((.+)\) tidak sesuai dengan lokasi sumber tugas picking \((.+)\)\.$/,
    (_, scanned, expected) =>
      `Scanned location (${scanned}) does not match the picking task source location (${expected}).`,
  ],
  [
    /^Produk tidak sesuai \(terpindai: (.+)\)\.$/,
    (_, sku) => `Product mismatch (scanned: ${sku}).`,
  ],
  [
    /^Produk yang dipindai tidak sesuai dengan produk tugas picking \((.+)\)\.$/,
    (_, sku) => `Scanned product does not match the picking task product (${sku}).`,
  ],
  [
    /^Paket (.+) tidak termasuk dalam pengiriman ini\.$/,
    (_, code) => `Package ${code} does not belong to this shipment.`,
  ],
  [
    /^Paket (.+) bukan milik Delivery Order ini\.$/,
    (_, code) => `Package ${code} does not belong to this Delivery Order.`,
  ],
  [
    /^Masih ada (\d+) baris yang belum dihitung sebelum pengajuan\.$/,
    (_, n) => `${n} line(s) have not been counted yet before submission.`,
  ],
  [
    /^Masih ada (\d+) baris retur yang belum ditetapkan disposisinya\.$/,
    (_, n) => `${n} return line(s) do not have a disposition set yet.`,
  ],
  [
    /^Masih ada (\d+) paket yang belum diverifikasi sebelum pemuatan \((.+)\)\.$/,
    (_, n, codes) =>
      `${n} package(s) have not been verified before loading (${codes}).`,
  ],
  [
    /^Jumlah Delivery Order untuk (.+) \((.+)\) melebihi stok reservasi yang belum dialokasikan \((.+)\)\.$/,
    (_, sku, req, free) =>
      `Delivery Order quantity for ${sku} (${req}) exceeds unallocated reserved stock (${free}).`,
  ],
  [
    /^Jumlah aktual (.+) di lokasi (.+) \((.+)\) tidak boleh kurang dari stok yang sedang dicadangkan \((.+)\)\.$/,
    (_, sku, loc, actual, reserved) =>
      `Actual quantity for ${sku} at location ${loc} (${actual}) cannot be less than reserved stock (${reserved}).`,
  ],
  [
    /^Jumlah baris saldo melebihi batas maksimum \((.+)\) per sesi stock opname\. Gunakan filter lokasi atau produk \(Cycle Count\)\.$/,
    (_, max) =>
      `Stock balance rows exceed the maximum limit (${max}) per stock count session. Use location or product filters (Cycle Count).`,
  ],
  [
    /^Jumlah diharapkan \((.+)\) harus sesuai dengan jumlah diharapkan pada sesi penerimaan \((.+)\)\.$/,
    (_, exp, lineExp) =>
      `Expected quantity (${exp}) must match the receiving session's expected quantity (${lineExp}).`,
  ],
  [
    /^Jumlah diterima \((.+)\) melebihi jumlah diharapkan \((.+)\)\. Laporkan dan dapatkan persetujuan selisih EXCESS \(kelebihan\) terlebih dahulu sebelum konfirmasi GRN\.$/,
    (_, rec, exp) =>
      `Received quantity (${rec}) exceeds expected quantity (${exp}). Report and get manager approval for an EXCESS discrepancy before confirming GRN.`,
  ],
  [
    /^Jumlah diterima \((.+)\) tidak sesuai dengan jumlah selisih (EXCESS|SHORTAGE) yang disetujui manajer \((.+)\)\. Sesuaikan jumlah diterima menjadi (.+) atau ajukan laporan selisih baru\.$/,
    (_, rec, type, approved, target) =>
      `Received quantity (${rec}) does not match the manager-approved ${type} discrepancy (${approved}). Adjust received quantity to ${target} or submit a new discrepancy report.`,
  ],
  [
    /^Jumlah karantina\/rusak \((.+)\) tidak sesuai dengan jumlah selisih DAMAGED yang disetujui manajer \((.+)\)\. Sesuaikan jumlah karantina menjadi (.+) atau ajukan laporan selisih baru\.$/,
    (_, qrt, approved, target) =>
      `Quarantine/damaged quantity (${qrt}) does not match the manager-approved DAMAGED discrepancy (${approved}). Adjust quarantine quantity to ${target} or submit a new discrepancy report.`,
  ],
  [
    /^Selisih EXCESS telah disetujui manajer sebesar (.+), namun jumlah diterima saat ini (.+)\. Sesuaikan jumlah diterima menjadi (.+) atau ajukan laporan selisih baru\.$/,
    (_, approved, rec, target) =>
      `An EXCESS discrepancy of ${approved} was approved by the manager, but current received quantity is ${rec}. Adjust received quantity to ${target} or submit a new discrepancy report.`,
  ],
  [
    /^Jumlah kemas untuk (.+) \((.+)\) melebihi jumlah terverifikasi yang belum dikemas \((.+)\)\.$/,
    (_, sku, qty, rem) =>
      `Pack quantity for ${sku} (${qty}) exceeds remaining verified quantity to pack (${rem}).`,
  ],
  [
    /^Jumlah pesanan melebihi stok tersedia di lokasi penyimpanan: (.+)\.$/,
    (_, detail) => `Order quantity exceeds available stock in storage locations: ${detail}.`,
  ],
  [
    /^Stok tersedia di lokasi penyimpanan tidak mencukupi: (.+)\. Aktifkan reservasi parsial jika ingin melanjutkan sebagian\.$/,
    (_, detail) =>
      `Insufficient available stock in storage locations: ${detail}. Enable partial reservation to proceed partially.`,
  ],
  [
    /^Jumlah picking \((.+)\) melebihi sisa kebutuhan tugas \((.+)\)\.$/,
    (_, qty, rem) => `Picked quantity (${qty}) exceeds remaining task requirement (${rem}).`,
  ],
  [
    /^Jumlah putaway \((.+)\) tidak boleh melebihi sisa tugas \((.+)\)\.$/,
    (_, qty, rem) => `Putaway quantity (${qty}) cannot exceed remaining task quantity (${rem}).`,
  ],
  [
    /^Jumlah retur (.+) \((.+)\) melebihi sisa jumlah terkirim pada Sales Order \((.+)\)\.$/,
    (_, sku, req, max) =>
      `Return quantity for ${sku} (${req}) exceeds remaining dispatched quantity on the Sales Order (${max}).`,
  ],
  [
    /^Jumlah retur (.+) \((.+)\) melebihi sisa jumlah terkirim yang dapat diretur \((.+)\)\.$/,
    (_, sku, req, max) =>
      `Return quantity for ${sku} (${req}) exceeds remaining returnable dispatched quantity (${max}).`,
  ],
  [
    /^Jumlah retur (.+) \((.+)\) melebihi total jumlah yang pernah dikirim dan belum diretur \((.+)\)\.$/,
    (_, sku, req, max) =>
      `Return quantity for ${sku} (${req}) exceeds total dispatched unreturned quantity (${max}).`,
  ],
  [
    /^Jumlah verifikasi untuk (.+) \((.+)\) melebihi jumlah hasil picking \((.+)\)\.$/,
    (_, sku, checked, picked) =>
      `Verified quantity for ${sku} (${checked}) exceeds picked quantity (${picked}).`,
  ],
  [
    /^Jumlah verifikasi untuk (.+) \((.+)\) tidak boleh kurang dari jumlah yang sudah dikemas \((.+)\)\.$/,
    (_, sku, checked, packed) =>
      `Verified quantity for ${sku} (${checked}) cannot be less than already packed quantity (${packed}).`,
  ],
  [
    /^Kombinasi lokasi (.+), produk (.+), dan status (.+) duplikat\.$/,
    (_, loc, sku, status) =>
      `Duplicate combination of location ${loc}, product ${sku}, and status ${status}.`,
  ],
  [
    /^Produk (.+) belum dikemas sepenuhnya \((.+)\)\.$/,
    (_, sku, ratio) => `Product ${sku} is not fully packed yet (${ratio}).`,
  ],
  [
    /^Produk (.+) belum diverifikasi sepenuhnya \((.+)\)\.$/,
    (_, sku, ratio) => `Product ${sku} is not fully verified yet (${ratio}).`,
  ],
  [
    /^Produk (.+) belum pernah dikirim \(dispatch\) ke pelanggan dari gudang ini sehingga tidak dapat diretur\.$/,
    (_, sku) =>
      `Product ${sku} has never been dispatched to a customer from this warehouse and cannot be returned.`,
  ],
  [
    /^Produk (.+) belum pernah dikirim pada Sales Order referensi ini\.$/,
    (_, sku) => `Product ${sku} has not been dispatched on this referenced Sales Order.`,
  ],
  [
    /^Produk (.+) tidak pernah dikirim pada pengiriman referensi ini\.$/,
    (_, sku) => `Product ${sku} was not dispatched on this referenced shipment.`,
  ],
  [
    /^Pengiriman (.+) belum diposting dispatch sehingga tidak dapat diretur\.$/,
    (_, code) => `Shipment ${code} has not been dispatched yet and cannot be returned.`,
  ],
  [
    /^Sales Order (.+) belum memiliki pengiriman \(dispatch\) sehingga tidak dapat diretur\.$/,
    (_, code) => `Sales Order ${code} has no dispatched shipments yet and cannot be returned.`,
  ],
  [
    /^Purchase Order ini sudah memiliki kedatangan aktif \((.+)\)\. Selesaikan atau batalkan kedatangan tersebut sebelum mendaftarkan pengiriman berikutnya\.$/,
    (_, code) =>
      `This Purchase Order already has an active delivery (${code}). Complete or cancel it before registering another delivery.`,
  ],
  [
    /^Stok (.+) di lokasi (.+) \((.+)\) tidak mencukupi untuk transfer \(diminta: (.+), tersedia: (.+)\)\.$/,
    (_, sku, loc, status, req, avail) =>
      `Insufficient stock for ${sku} at location ${loc} (${status}) for transfer (requested: ${req}, available: ${avail}).`,
  ],
  [
    /^Stok (.+) di gudang tidak mencukupi untuk retur ke pemasok \(diminta: (.+), tersedia: (.+)\)\.$/,
    (_, sku, req, avail) =>
      `Insufficient warehouse stock for ${sku} to return to supplier (requested: ${req}, available: ${avail}).`,
  ],
  [
    /^Stok bebas tidak mencukupi untuk menyelesaikan retur ke pemasok (.+) \(kurang (.+)\)\.$/,
    (_, code, diff) =>
      `Insufficient available stock to complete supplier return ${code} (short by ${diff}).`,
  ],
  [
    /^Tautan pemulihan telah dikirim ke (.+) dan seluruh sesi lama telah dicabut\.$/,
    (_, email) => `Recovery link sent to ${email} and all previous sessions have been revoked.`,
  ],
  [
    /^Tidak ada selisih untuk produk (.+) di lokasi (.+) \(sistem: (.+), aktual: (.+)\)\.$/,
    (_, sku, loc, sys, act) =>
      `No variance for product ${sku} at location ${loc} (system: ${sys}, actual: ${act}).`,
  ],
];

export function translateServerMessage(message: string, locale: Locale): string {
  if (locale !== "en" || !message) return message;
  const exact = lookupMap(SERVER_EXACT_EN, message);
  if (exact) return exact;
  for (const [pattern, formatter] of SERVER_PATTERN_EN) {
    const match = message.match(pattern);
    if (match) return formatter(...match);
  }
  return message;
}

export function localizeErrorPayload<
  T extends {
    error: {
      code: string;
      message: string;
      details?: unknown;
    };
  },
>(payload: T, locale: Locale): T {
  if (locale !== "en") return payload;
  const translatedMessage = translateServerMessage(payload.error.message, locale);
  let details = payload.error.details;
  if (
    details &&
    typeof details === "object" &&
    "issues" in details &&
    Array.isArray((details as { issues?: unknown }).issues)
  ) {
    const issues = (
      details as { issues: Array<{ path: string; message: string }> }
    ).issues.map((issue) => ({
      ...issue,
      message: translateServerMessage(issue.message, locale),
    }));
    details = { ...details, issues };
  }
  return {
    ...payload,
    error: {
      ...payload.error,
      message: translatedMessage,
      ...(details !== undefined ? { details } : {}),
    },
  };
}

export function localizeResponseMessage<T>(payload: T, locale: Locale): T {
  if (
    locale !== "en" ||
    !payload ||
    typeof payload !== "object" ||
    !("message" in payload) ||
    typeof (payload as { message?: unknown }).message !== "string"
  ) {
    return payload;
  }
  const msg = (payload as { message: string }).message;
  const translated = translateServerMessage(msg, locale);
  if (translated === msg) return payload;
  return { ...payload, message: translated };
}
