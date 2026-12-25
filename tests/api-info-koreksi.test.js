// Koreksi presensi oleh admin, hari libur, dan pengumuman.
const test = require('node:test');
const assert = require('node:assert/strict');
const { SELFIE, setupGas } = require('./helpers/fixtures');

const ADMIN = 'tok.admin.sig';
const ANI = 'tok.ani.sig';
const checkin = (gas) => gas.call('absen.checkin', ANI, { status: 'Masuk', mode: 'WFH', selfie: SELFIE, lat: -8.1, lng: 112.7, accuracy: 20 });
const koreksi = (gas, data) => gas.call('admin.absensi.koreksi', ADMIN, { email: 'ani@gmail.com', tanggal: '2026-10-07', status: 'Masuk', mode: 'WFH', jam_masuk: '07:15', jam_pulang: '16:00', alasan: 'Lupa absen pulang', ...data });

test('peserta tidak bisa memakai aksi admin baru', () => {
  const gas = setupGas();
  for (const a of ['admin.absensi.koreksi', 'admin.info', 'admin.libur.save', 'admin.libur.delete', 'admin.pengumuman.add', 'admin.pengumuman.delete', 'admin.akses.list', 'admin.akses.save', 'admin.akses.delete']) {
    assert.equal(gas.call(a, ANI, {}).code, 'FORBIDDEN', a);
  }
});

test('koreksi: melengkapi jam pulang tanpa menghapus bukti, detik asli, dan jejak nilai semula', () => {
  const gas = setupGas();
  const awal = checkin(gas).data;
  gas.sheets.Absensi.rows[1][3] = '07:15:42';
  const res = koreksi(gas);
  assert.equal(res.ok, true, res.error);
  const rows = gas.rowsOf('Absensi');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].jam_masuk, '07:15:42');
  assert.equal(rows[0].jam_pulang, '16:00:00');
  assert.equal(rows[0].link_selfie_masuk, awal.link_selfie_masuk);
  assert.equal(rows[0].flags, 'KOREKSI_ADMIN');
  assert.match(rows[0].catatan, /Dikoreksi Pak Admin, 2026-10-07: Lupa absen pulang \(semula Masuk WFH 07:15:42 s\/d -\)/);
});

test('koreksi: membuat baris baru untuk hari yang terlewat, lalu bisa diubah jadi Izin', () => {
  const gas = setupGas();
  assert.equal(koreksi(gas, { tanggal: '2026-10-06' }).ok, true);
  const res = koreksi(gas, { tanggal: '2026-10-06', status: 'Izin', alasan: 'Ada surat kampus' });
  assert.equal(res.data.status, 'Izin');
  const rows = gas.rowsOf('Absensi');
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].mode, rows[0].jam_masuk, rows[0].jam_pulang, rows[0].email], ['', '', '', 'ani@gmail.com']);
  assert.match(rows[0].catatan, /semula belum absen.*semula Masuk WFH 07:15:00 s\/d 16:00:00/);
  assert.equal(rows[0].flags, 'KOREKSI_ADMIN');
});

test('koreksi: input tidak valid ditolak tanpa menulis apa pun', () => {
  const gas = setupGas();
  const cases = [
    [{ email: 'lain@gmail.com' }, /tidak ditemukan/], [{ tanggal: '2026-10-08' }, /akan datang/],
    [{ tanggal: '2026-08-01' }, /periode magang/], [{ tanggal: 'x' }, /Tanggal tidak valid/], [{ alasan: 'ya' }, /alasan minimal 5/],
    [{ status: 'Bolos' }, /Status/], [{ mode: '' }, /mode/], [{ jam_masuk: '' }, /Jam masuk/],
    [{ jam_pulang: '25:00' }, /Jam pulang/], [{ jam_pulang: '07:00' }, /setelah jam masuk/],
  ];
  for (const [d, re] of cases) assert.match(koreksi(gas, d).error, re);
  assert.equal(gas.rowsOf('Absensi').length, 0);
});

test('hari libur: tidak dihitung hari kerja di rekap, upsert per tanggal, bisa dihapus', () => {
  const gas = setupGas();
  const rekap = () => gas.call('admin.rekap', ADMIN, { bulan: '2026-10' }).data[0];
  const awal = rekap();
  gas.call('admin.libur.save', ADMIN, { tanggal: '2026-10-05', keterangan: 'Libur' });
  const res = gas.call('admin.libur.save', ADMIN, { tanggal: '2026-10-05', keterangan: 'Cuti bersama' });
  assert.deepEqual(res.data.libur, [{ tanggal: '2026-10-05', keterangan: 'Cuti bersama' }]);
  assert.equal(rekap().hariKerja, awal.hariKerja - 1);
  assert.equal(rekap().tanpaKeterangan, awal.tanpaKeterangan - 1);
  assert.deepEqual(gas.call('me', ANI).data.libur, res.data.libur);
  assert.deepEqual(gas.call('admin.libur.delete', ADMIN, { tanggal: '2026-10-05' }).data.libur, []);
  assert.equal(gas.call('admin.libur.delete', ADMIN, { tanggal: '2026-10-05' }).ok, true);
  assert.equal(rekap().hariKerja, awal.hariKerja);
  assert.match(gas.call('admin.libur.save', ADMIN, { tanggal: '2026-02-30', keterangan: 'Libur' }).error, /tidak valid/);
});

test('pengumuman: tampil ke peserta sampai tanggal akhir, request terulang tidak dobel', () => {
  const gas = setupGas();
  const p = { judul: 'Apel pagi', isi: 'Kumpul pukul 07.30 di halaman.', sampai: '2026-10-07' };
  gas.call('admin.pengumuman.add', ADMIN, p);
  const list = gas.call('admin.pengumuman.add', ADMIN, p).data.pengumuman;
  assert.equal(list.length, 1);
  assert.equal(gas.call('me', ANI).data.pengumuman[0].judul, 'Apel pagi');
  const later = setupGas();
  later.call('admin.pengumuman.add', ADMIN, p);
  later.sheets.Pengumuman.rows[1][3] = '2026-10-06';
  assert.deepEqual(later.call('me', ANI).data.pengumuman, []);
  assert.match(later.call('admin.pengumuman.add', ADMIN, { ...p, sampai: '2026-10-01' }).error, /sudah lewat/);
  assert.deepEqual(later.call('admin.pengumuman.delete', ADMIN, { id: later.sheets.Pengumuman.rows[1][0] }).data.pengumuman, []);
});

test('instalasi lama tanpa sheet Libur/Pengumuman tetap jalan; sheet dibuat saat pertama disimpan', () => {
  const gas = setupGas();
  delete gas.sheets.Libur;
  delete gas.sheets.Pengumuman;
  const me = gas.call('me', ANI).data;
  assert.deepEqual([me.versi, me.libur, me.pengumuman], [6, [], []]);
  assert.equal(gas.call('admin.rekap', ADMIN, { bulan: '2026-10' }).ok, true);
  assert.equal(gas.call('admin.libur.save', ADMIN, { tanggal: '2026-12-25', keterangan: 'Natal' }).data.libur.length, 1);
  assert.deepEqual(gas.sheets.Libur.rows[0], ['tanggal', 'keterangan']);
});

test('admin.rekap.peserta: rincian harian cocok dengan ringkasan dan hanya milik peserta itu', () => {
  const gas = setupGas();
  gas.sheets.Peserta.appendRow(['budi@gmail.com', 'Budi', 'UM', 'Y', '2026-10-05', '2026-12-31']);
  koreksi(gas, { email: 'budi@gmail.com', tanggal: '2026-10-05' });
  koreksi(gas, { tanggal: '2026-10-01', jam_masuk: '08:30' }); // telat
  koreksi(gas, { tanggal: '2026-10-03' }); // Sabtu
  gas.call('logbook.save', ANI, { tanggal: '2026-10-07', kegiatan: 'Input data pemilih' });
  gas.call('admin.libur.save', ADMIN, { tanggal: '2026-10-05', keterangan: 'Cuti bersama' });
  const { rekap, rincian } = gas.call('admin.rekap.peserta', ADMIN, { email: 'Ani@gmail.com', bulan: '2026-10' }).data;
  assert.deepEqual(rincian.map((r) => [r.tanggal.slice(8), r.status]), [
    ['01', 'Masuk'], ['02', 'Tanpa keterangan'], ['03', 'Masuk'], ['05', 'Libur (Cuti bersama)'], ['06', 'Tanpa keterangan'], ['07', 'Belum absen']]);
  assert.equal(rincian[0].telat, 'Ya');
  assert.equal(rincian[5].kegiatan, 'Input data pemilih');
  assert.equal(rekap.hadir, rincian.filter((r) => r.status === 'Masuk').length);
  assert.equal(rekap.tanpaKeterangan, rincian.filter((r) => r.status === 'Tanpa keterangan').length);
  assert.deepEqual(rekap, gas.call('admin.rekap', ADMIN, { bulan: '2026-10' }).data.find((r) => r.nama === 'Ani'));
  assert.equal(gas.call('admin.rekap.peserta', ADMIN, { email: 'budi@gmail.com', bulan: '2026-10' }).data.rincian[0].tanggal, '2026-10-05');
  assert.match(gas.call('admin.rekap.peserta', ADMIN, { email: 'x@gmail.com', bulan: '2026-10' }).error, /tidak ditemukan/);
  assert.match(gas.call('admin.rekap.peserta', ADMIN, { email: 'budi@gmail.com', bulan: '2026-09' }).error, /Tidak ada data/);
  assert.equal(gas.call('admin.rekap.peserta', ANI, { email: 'ani@gmail.com', bulan: '2026-10' }).code, 'FORBIDDEN');
});

const PENGUMUMAN = { judul: 'Apel\npagi', isi: 'Kumpul pukul 07.30.', sampai: '2026-10-09' };

test('email pengumuman: hanya ke peserta aktif, satu per orang, tidak terkirim dobel', () => {
  const gas = setupGas();
  gas.sheets.Peserta.appendRow(['nonaktif@gmail.com', 'N', '', 'N', '2026-09-01', '2026-12-31']);
  gas.sheets.Peserta.appendRow(['selesai@gmail.com', 'S', '', 'Y', '2026-08-01', '2026-10-01']);
  gas.sheets.Peserta.appendRow(['budi@gmail.com', 'Budi', '', 'Y', '2026-09-01', '2026-12-31']);
  gas.sheets.Peserta.appendRow([' BUDI@gmail.com', 'Budi', '', 'Y', '2026-09-01', '2026-12-31']);
  assert.equal(gas.call('admin.pengumuman.add', ADMIN, PENGUMUMAN).data.email, undefined);
  assert.equal(gas.mails.length, 0); // tanpa centang: tidak ada email
  const res = gas.call('admin.pengumuman.add', ADMIN, { ...PENGUMUMAN, email: true }).data;
  assert.deepEqual(res.email, { terkirim: 2, gagal: 0, pesan: '' });
  assert.equal(res.pengumuman.length, 1);
  assert.deepEqual(gas.mails.map((m) => m.to), ['ani@gmail.com', 'budi@gmail.com']);
  assert.equal(gas.mails[0].subject, '[Magang Bawaslu] Apel pagi');
  assert.match(gas.mails[0].body, /^Halo Ani,[\s\S]*Kumpul pukul 07\.30\.[\s\S]*https:\/\//);
  assert.match(gas.call('admin.pengumuman.add', ADMIN, { ...PENGUMUMAN, email: true }).data.email.pesan, /sudah pernah dikirim/);
  assert.equal(gas.mails.length, 2);
});

test('email pengumuman: kuota habis, izin belum ada, atau satu alamat gagal tidak menggagalkan pengumuman', () => {
  const kirim = (atur) => {
    const gas = setupGas();
    gas.sheets.Peserta.appendRow(['budi@gmail.com', 'Budi', '', 'Y', '2026-09-01', '2026-12-31']);
    Object.assign(gas.mail, atur);
    const res = gas.call('admin.pengumuman.add', ADMIN, { ...PENGUMUMAN, email: true });
    assert.equal(res.ok, true);
    assert.equal(res.data.pengumuman.length, 1);
    return { email: res.data.email, n: gas.mails.length };
  };
  const kuota = kirim({ quota: 1 });
  assert.match(kuota.email.pesan, /kuota email hari ini 1, dibutuhkan 2/);
  assert.equal(kuota.n, 0);
  assert.match(kirim({ unauthorized: true }).email.pesan, /izin kirim email/);
  assert.deepEqual(kirim({ failFor: 'ani@gmail.com' }).email, { terkirim: 1, gagal: 1, pesan: '' });
});

test('koreksi: keterangan lupa/telat tersimpan, terhitung di rekap, dan bisa dibetulkan', () => {
  const gas = setupGas();
  const rekap = () => gas.call('admin.rekap', ADMIN, { bulan: '2026-10' }).data[0];
  let res = koreksi(gas, { tanggal: '2026-10-05', jenis: ['LUPA_CHECKOUT', 'NGAWUR'], alasan: '' });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.data.flags, 'KOREKSI_ADMIN,LUPA_CHECKOUT');
  assert.match(res.data.catatan, /: Lupa absen pulang \(semula belum absen\)/);
  koreksi(gas, { tanggal: '2026-10-06', jenis: ['LUPA_CHECKIN', 'TELAT_ABSEN'], alasan: 'HP mati' });
  let r = rekap();
  assert.deepEqual([r.hadir, r.telat, r.lupaMasuk, r.lupaPulang], [2, 1, 1, 1]);
  assert.equal(gas.call('admin.rekap.peserta', ADMIN, { email: 'ani@gmail.com', bulan: '2026-10' }).data.rincian.find((d) => d.tanggal === '2026-10-06').telat, 'Ya');
  assert.match(gas.call('absen.riwayat', ANI, { bulan: '2026-10' }).data[0].flags, /LUPA_CHECKIN/); // terlihat peserta
  res = koreksi(gas, { tanggal: '2026-10-06', jenis: ['LUPA_CHECKIN'], alasan: '' }); // salah pilih dibetulkan
  assert.equal(res.data.flags, 'KOREKSI_ADMIN,LUPA_CHECKIN');
  r = rekap();
  assert.deepEqual([r.telat, r.lupaMasuk], [0, 1]);
  assert.match(koreksi(gas, { jenis: [], alasan: '' }).error, /Pilih keterangan/);
  assert.match(koreksi(gas, { status: 'Izin', jenis: ['LUPA_CHECKIN'], alasan: '' }).error, /Pilih keterangan/);
});

test('lupa absen pulang terhitung otomatis setelah harinya lewat, belum pada hari yang sama', () => {
  const gas = setupGas();
  checkin(gas);
  const lupa = () => gas.call('admin.rekap', ADMIN, { bulan: '2026-10' }).data[0].lupaPulang;
  assert.equal(lupa(), 0);
  gas.sheets.Absensi.rows[1][2] = '2026-10-06';
  assert.equal(lupa(), 1);
});

test('kelola admin: tambah (plus akses folder), ubah nama, hapus, dan akses langsung dicabut', () => {
  const gas = setupGas();
  const save = (d) => gas.call('admin.akses.save', ADMIN, d);
  assert.equal(gas.call('admin.akses.list', 'tok.asing.sig').code, 'FORBIDDEN');
  let res = save({ email: ' Asing@Gmail.com ', nama: 'Bu Sari' });
  assert.equal(res.ok, true, res.error);
  assert.deepEqual(res.data.admin.map((a) => a.email), ['asing@gmail.com', 'admin@gmail.com']);
  assert.equal(res.data.folder, true);
  assert.ok(gas.viewers.has('asing@gmail.com'));
  assert.equal(gas.call('admin.akses.list', 'tok.asing.sig').ok, true); // langsung bisa dipakai
  res = save({ email: 'asing@gmail.com', nama: 'Bu Sari Dewi' });
  assert.equal(res.data.admin.length, 2);
  assert.equal(gas.rowsOf('Admin')[1].nama, 'Bu Sari Dewi');
  assert.match(gas.call('admin.akses.delete', ADMIN, { email: 'ADMIN@gmail.com' }).error, /sendiri/);
  res = gas.call('admin.akses.delete', ADMIN, { email: 'asing@gmail.com' });
  assert.deepEqual(res.data.admin.map((a) => a.email), ['admin@gmail.com']);
  assert.ok(!gas.viewers.has('asing@gmail.com'));
  assert.equal(gas.call('admin.akses.list', 'tok.asing.sig').code, 'FORBIDDEN');
});

test('kelola admin: peserta aktif dan input salah ditolak; gagal membagikan folder tetap menyimpan admin', () => {
  const gas = setupGas();
  const save = (d) => gas.call('admin.akses.save', ADMIN, d);
  assert.match(save({ email: 'ani@gmail.com', nama: 'Ani' }).error, /peserta aktif/);
  assert.match(save({ email: 'x', nama: 'X' }).error, /Email tidak valid/);
  assert.match(save({ email: 'x@gmail.com', nama: ' ' }).error, /Nama wajib/);
  assert.equal(gas.rowsOf('Admin').length, 1);
  gas.drive.shareFails = true;
  const res = save({ email: 'asing@gmail.com', nama: 'Bu Sari' });
  assert.deepEqual([res.data.admin.length, res.data.folder], [2, false]);
});
