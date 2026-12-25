/** HandlersAdmin.js — harian, rekap, koreksi, kelola peserta, logbook, hari libur, pengumuman. */
function handleAdminHarian_(ctx) {
  var tanggal = ctx.data.tanggal || ctx.now.tanggal;
  if (!isValidDate(tanggal)) throw userError_('Tanggal tidak valid.');
  var absensi = readAll_(SHEETS.ABSENSI).filter(function (r) { return r.tanggal === tanggal; });
  var byEmail = {};
  absensi.forEach(function (r) { byEmail[normEmail_(r.email)] = stripRow_(r); });
  var peserta = readAll_(SHEETS.PESERTA).filter(function (p) {
    return isPesertaActive(p, tanggal) || byEmail[normEmail_(p.email)];
  });
  return peserta.map(function (p) {
    var email = normEmail_(p.email);
    return { email: email, nama: p.nama, instansi: p.instansi, absensi: byEmail[email] || null };
  }).sort(function (a, z) { return a.nama.localeCompare(z.nama); });
}

function handleAdminRekap_(ctx) {
  requireMonth_(ctx.data.bulan);
  return buildRekap(readAll_(SHEETS.PESERTA), readAll_(SHEETS.ABSENSI), ctx.data.bulan, ctx.now.tanggal, ctx.config.batasTelat,
    listLibur_().map(function (l) { return l.tanggal; }))
    .sort(function (a, z) { return a.nama.localeCompare(z.nama); });
}

/** Ringkasan + rincian per hari satu peserta dalam satu bulan (untuk unduhan per peserta). */
function handleAdminRekapPeserta_(ctx) {
  var bulan = ctx.data.bulan, email = normEmail_(ctx.data.email);
  requireMonth_(bulan);
  var milik = function (r) { return normEmail_(r.email) === email; };
  var peserta = readAll_(SHEETS.PESERTA).filter(milik)[0];
  if (!peserta) throw userError_('Peserta tidak ditemukan.');
  var absensi = readAll_(SHEETS.ABSENSI).filter(milik);
  var libur = listLibur_();
  var today = ctx.now.tanggal, batas = ctx.config.batasTelat;
  var rekap = buildRekap([peserta], absensi, bulan, today, batas, libur.map(function (l) { return l.tanggal; }))[0];
  if (!rekap) throw userError_('Tidak ada data peserta ini di bulan tersebut.');
  return { rekap: rekap, rincian: buildRincian(peserta, absensi, readAll_(SHEETS.LOGBOOK).filter(milik), bulan, today, batas, libur) };
}

function handleAdminPesertaList_() {
  return readAll_(SHEETS.PESERTA).map(stripRow_).sort(function (a, z) { return a.nama.localeCompare(z.nama); });
}

function handleAdminPesertaSave_(ctx) {
  var v = validatePeserta(ctx.data);
  if (!v.ok) throw userError_(v.error);
  return withLock_(function () {
    var existing = readAll_(SHEETS.PESERTA).filter(function (p) { return normEmail_(p.email) === v.peserta.email; })[0];
    if (existing) update_(SHEETS.PESERTA, existing._row, v.peserta);
    else insert_(SHEETS.PESERTA, v.peserta);
    return v.peserta;
  });
}

function handleAdminLogbook_(ctx) {
  var b = requireMonth_(ctx.data.bulan);
  var email = normEmail_(ctx.data.email);
  var nama = {};
  readAll_(SHEETS.PESERTA).forEach(function (p) { nama[normEmail_(p.email)] = p.nama; });
  return readAll_(SHEETS.LOGBOOK)
    .filter(function (r) { return r.tanggal >= b.first && r.tanggal <= b.last && (!email || normEmail_(r.email) === email); })
    .sort(function (a, z) { return a.tanggal === z.tanggal ? a.email.localeCompare(z.email) : (a.tanggal < z.tanggal ? 1 : -1); })
    .map(function (r) { var o = stripRow_(r); o.nama = nama[normEmail_(r.email)] || r.email; return o; });
}

/** Admin membetulkan atau mengisi presensi satu peserta pada satu tanggal (tanpa GPS/selfie). */
function handleAdminKoreksi_(ctx) {
  var d = ctx.data, now = ctx.now;
  var email = normEmail_(d.email);
  var peserta = readAll_(SHEETS.PESERTA).filter(function (p) { return normEmail_(p.email) === email; })[0];
  var v = validateKoreksi(d, peserta, now.tanggal);
  if (!v.ok) throw userError_(v.error);
  return withLock_(function () {
    var existing = findAbsensi_(email, d.tanggal);
    var row = applyKoreksi(existing, v, ctx.user.nama, now.tanggal);
    if (existing) {
      update_(SHEETS.ABSENSI, existing._row, row);
    } else {
      row.id = Utilities.getUuid();
      row.email = email;
      row.tanggal = d.tanggal;
      insert_(SHEETS.ABSENSI, row);
    }
    return rowOut_(SHEETS.ABSENSI, row);
  });
}

/* ---------- Hari libur & pengumuman ---------- */

function listLibur_() {
  return readOptional_(SHEETS.LIBUR).map(stripRow_).sort(function (a, z) { return a.tanggal < z.tanggal ? -1 : 1; });
}

/** Terbaru di atas. */
function listPengumuman_() {
  return readOptional_(SHEETS.PENGUMUMAN).map(stripRow_).sort(function (a, z) { return a.dibuat < z.dibuat ? 1 : -1; });
}

function handleAdminInfo_() {
  return { libur: listLibur_(), pengumuman: listPengumuman_() };
}

function handleAdminLiburSave_(ctx) {
  var v = validateLibur(ctx.data);
  if (!v.ok) throw userError_(v.error);
  return withLock_(function () {
    ensureSheet_(SHEETS.LIBUR);
    var existing = readAll_(SHEETS.LIBUR).filter(function (l) { return l.tanggal === v.libur.tanggal; })[0];
    if (existing) update_(SHEETS.LIBUR, existing._row, v.libur);
    else insert_(SHEETS.LIBUR, v.libur);
    return handleAdminInfo_();
  });
}

var SITUS = 'https://bawaslukotamalang.github.io/ABSENSI-PESERTA-MAGANG-BAWASLU-MALKOT/';

/** Kirim pengumuman ke email peserta aktif. Tidak pernah melempar error: pengumumannya sendiri sudah tersimpan. */
function kirimEmailPengumuman_(p, today) {
  var hasil = { terkirim: 0, gagal: 0, pesan: '' };
  try {
    var penerima = penerimaEmail(readAll_(SHEETS.PESERTA), today);
    if (!penerima.length) {
      hasil.pesan = 'Tidak ada peserta aktif.';
      return hasil;
    }
    var sisa = MailApp.getRemainingDailyQuota();
    if (sisa < penerima.length) {
      hasil.gagal = penerima.length;
      hasil.pesan = 'Sisa kuota email hari ini ' + sisa + ', dibutuhkan ' + penerima.length + '. Coba lagi besok.';
      return hasil;
    }
    // Satu email per orang supaya alamat peserta lain tidak terlihat.
    penerima.forEach(function (o) {
      try {
        var m = isiEmailPengumuman(p, o.nama, SITUS);
        MailApp.sendEmail({ to: o.email, subject: m.subject, body: m.body, name: 'Presensi Magang Bawaslu Kota Malang' });
        hasil.terkirim++;
      } catch (e) {
        console.warn('Gagal kirim email ke ' + o.email, e);
        hasil.gagal++;
      }
    });
  } catch (e) {
    console.error('Email pengumuman gagal', e);
    hasil.pesan = 'Email tidak bisa dikirim. Pastikan izin kirim email Apps Script sudah disetujui.';
  }
  return hasil;
}

function handleAdminPengumumanAdd_(ctx) {
  var v = validatePengumuman(ctx.data, ctx.now.tanggal);
  if (!v.ok) throw userError_(v.error);
  var p = v.pengumuman;
  var kirim = false;
  withLock_(function () {
    ensureSheet_(SHEETS.PENGUMUMAN);
    // Frontend mengulang request saat koneksi putus: pengumuman yang persis sama tidak ditulis dua kali.
    var lama = readAll_(SHEETS.PENGUMUMAN).filter(function (r) { return r.judul === p.judul && r.isi === p.isi && r.sampai === p.sampai; })[0];
    var id = lama ? lama.id : Utilities.getUuid();
    if (!lama) insert_(SHEETS.PENGUMUMAN, { id: id, judul: p.judul, isi: p.isi, sampai: p.sampai, dibuat: ctx.now.iso });
    // Tandai sebelum mengirim (6 jam): klik atau request terulang tidak mengirim email yang sama dua kali.
    var cache = CacheService.getScriptCache();
    if (ctx.data.email === true && !cache.get('mail_' + id)) {
      cache.put('mail_' + id, '1', 21600);
      kirim = true;
    }
  });
  // Di luar lock: mengirim puluhan email butuh waktu dan tidak boleh menahan peserta yang sedang absen.
  var out = handleAdminInfo_();
  if (ctx.data.email === true) {
    out.email = kirim ? kirimEmailPengumuman_(p, ctx.now.tanggal) : { terkirim: 0, gagal: 0, pesan: 'Email pengumuman ini sudah pernah dikirim.' };
  }
  return out;
}

/** Hapus satu baris berdasarkan kunci. Sudah tidak ada = berhasil (aman bila request terulang). */
function deleteByKey_(def, key, value) {
  if (!value) throw userError_('Data yang akan dihapus tidak dikenal.');
  return withLock_(function () {
    var row = readOptional_(def).filter(function (r) { return r[key] === String(value); })[0];
    if (row) delete_(def, row._row);
    return handleAdminInfo_();
  });
}

function handleAdminLiburDelete_(ctx) {
  return deleteByKey_(SHEETS.LIBUR, 'tanggal', ctx.data.tanggal);
}

function handleAdminPengumumanDelete_(ctx) {
  return deleteByKey_(SHEETS.PENGUMUMAN, 'id', ctx.data.id);
}

/* ---------- Kelola admin ---------- */

function listAdmin_() {
  return readAll_(SHEETS.ADMIN).map(function (a) { return { email: normEmail_(a.email), nama: a.nama || normEmail_(a.email) }; })
    .sort(function (a, z) { return a.nama.localeCompare(z.nama); });
}

function handleAdminAksesList_() {
  return { admin: listAdmin_() };
}

/** Beri/cabut akses lihat folder foto. Gagal di sini tidak membatalkan perubahan admin; hasilnya dilaporkan ke layar. */
function aturAksesFolder_(folderId, email, beri) {
  try {
    var folder = DriveApp.getFolderById(folderId);
    if (beri) folder.addViewer(email);
    else folder.removeViewer(email);
    return true;
  } catch (e) {
    console.warn('Gagal mengatur akses folder untuk ' + email, e);
    return false;
  }
}

/** Tambah admin, atau ubah nama bila emailnya sudah ada. */
function handleAdminAksesSave_(ctx) {
  var v = validateAdmin(ctx.data);
  if (!v.ok) throw userError_(v.error);
  withLock_(function () {
    // Email yang jadi admin tidak lagi bisa absen sebagai peserta (role admin didahulukan saat login).
    var peserta = readAll_(SHEETS.PESERTA).some(function (p) { return normEmail_(p.email) === v.admin.email && isPesertaActive(p, ctx.now.tanggal); });
    if (peserta) throw userError_('Email ini masih terdaftar sebagai peserta aktif. Nonaktifkan dulu di tab Peserta, atau pakai email lain.');
    var existing = readAll_(SHEETS.ADMIN).filter(function (a) { return normEmail_(a.email) === v.admin.email; })[0];
    if (existing) update_(SHEETS.ADMIN, existing._row, v.admin);
    else insert_(SHEETS.ADMIN, v.admin);
  });
  return { admin: listAdmin_(), folder: aturAksesFolder_(ctx.config.folderId, v.admin.email, true) };
}

function handleAdminAksesDelete_(ctx) {
  var email = normEmail_(ctx.data.email);
  if (!email) throw userError_('Admin yang akan dihapus tidak dikenal.');
  if (email === ctx.user.email) throw userError_('Kamu tidak bisa menghapus akses admin milikmu sendiri. Minta admin lain melakukannya.');
  withLock_(function () {
    // Dari bawah ke atas supaya nomor baris tetap benar bila ada email dobel di sheet.
    readAll_(SHEETS.ADMIN).filter(function (a) { return normEmail_(a.email) === email; }).reverse()
      .forEach(function (a) { delete_(SHEETS.ADMIN, a._row); });
    // Pemanggil harus tetap admin: dua admin yang saling menghapus bersamaan tidak boleh mengosongkan daftar.
    if (!readAll_(SHEETS.ADMIN).length) insert_(SHEETS.ADMIN, { email: ctx.user.email, nama: ctx.user.nama });
  });
  return { admin: listAdmin_(), folder: aturAksesFolder_(ctx.config.folderId, email, false) };
}
