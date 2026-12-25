import { api } from './api.js';
import { h, icon, clear, toast, setBusy, monthOf, addDays, formatTanggal, formatBulan, segmented, badge, tabs, loadInto, stats, formatJam, tandaHari } from './ui.js';
import { AI, iconBtn, tiles, emptyState, tandaPills } from './komponen.js';
import { prepareUpload } from './file.js';
import { captureFlow, handleSubmitError } from './capture.js';
import { renderDasborPeserta } from './dashboard.js';
import { withBusy, setDirty } from './busy.js';
import { cetakLaporan, buangLaporan } from './laporan.js';

// Upload foto/surat lewat jaringan HP bisa lambat: beri waktu 2 menit.
const UPLOAD_OPTS = { timeoutMs: 120_000 };

export function mountPeserta(main, me, initialTab) {
  return tabs(main, [
    { id: 'dasbor', label: 'Dasbor', render: (el) => renderDasborPeserta(el, me) },
    { id: 'presensi', label: 'Presensi', render: (el) => renderPresensi(el, me) },
    { id: 'riwayat', label: 'Riwayat', render: (el) => renderRiwayat(el, me) },
    { id: 'logbook', label: 'Logbook', render: (el) => renderLogbook(el, me) },
  ], initialTab);
}

/* ---------------- Presensi ---------------- */

function renderPresensi(el, me) {
  let cleanup = null;
  let disposed = false;
  const rerender = () => {
    if (disposed) return; // tab sudah ditutup saat request berjalan: jangan nyalakan kamera lagi
    cleanup?.();
    clear(el);
    cleanup = draw();
  };
  const draw = () => {
    const row = me.absensiHariIni;
    const state = !row ? ['Belum absen hari ini', 'Pilih keterangan lalu kirim presensi masuk.', 'pending']
      : row.status !== 'Masuk' ? [`${row.status} hari ini`, 'Keterangan sudah tercatat.', 'info']
        : !row.jam_pulang ? [`Sudah masuk pukul ${formatJam(row.jam_masuk) || '-'}`, 'Jangan lupa absen pulang.', 'ok']
          : ['Presensi lengkap', 'Sudah absen masuk dan pulang.', 'ok'];
    el.append(h('div', { class: `hero ${state[2]}` },
      h('div', { class: 'small' }, formatTanggal(me.today)),
      h('div', { class: 'clock', 'aria-hidden': 'true' }, jamWib()),
      h('h2', {}, state[0]), h('p', {}, state[1]),
      h('div', { class: 'small hint' }, `Jam masuk ${me.config.jamMasuk} · batas telat ${me.config.batasTelat}`)));
    if (!row) return checkInForm(el, me, rerender);
    el.append(statusCard(row));
    if (row.status === 'Masuk' && !row.jam_pulang) {
      el.append(h('div', { class: 'section-head' }, h('h3', {}, 'Absen Pulang')), h('p', { class: 'muted small' }, 'Lakukan saat selesai bekerja: ambil lokasi dan selfie lagi seperti saat masuk.'));
      return captureFlow(el, {
        me,
        onStale: rerender,
        submitLabel: 'Kirim Absen Pulang',
        onSubmit: async (payload) => {
          me.absensiHariIni = await api('absen.checkout', payload, UPLOAD_OPTS);
          toast('Absen pulang tercatat. Hati-hati di jalan!', 'success');
          rerender();
        },
      });
    }
    el.append(h('div', { class: 'card' },
      h('p', {}, row.status === 'Masuk' ? 'Presensi hari ini sudah lengkap. Jangan lupa isi logbook!' : 'Presensi hari ini sudah tercatat.'),
      row.status === 'Masuk' ? iconBtn(AI.buku, 'Isi logbook', { class: 'primary', onclick: () => document.querySelector('[data-tab="logbook"]')?.click() }) : null));
    return null;
  };
  cleanup = draw();
  const tick = setInterval(() => el.querySelectorAll('.clock').forEach((c) => { c.textContent = jamWib(); }), 1000);
  return () => {
    disposed = true;
    clearInterval(tick);
    cleanup?.();
  };
}

function jamWib() {
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date()).replace(/\./g, ':');
}

function statusCard(row) {
  return h('div', { class: 'card' },
    h('div', { class: 'row' }, badge(row.status), row.mode ? h('span', { class: 'badge' }, row.mode) : null),
    row.status === 'Masuk'
      ? tiles([['Masuk', formatJam(row.jam_masuk) || '-'], ['Pulang', formatJam(row.jam_pulang) || 'Belum']])
      // File ada di folder Drive khusus admin; peserta tidak bisa membukanya, jadi cukup teks.
      : h('p', { class: 'field' }, row.link_surat ? 'Surat terkirim' : ''),
    row.catatan ? h('p', { class: 'muted small multiline' }, row.catatan) : null);
}

function checkInForm(el, me, done) {
  let status = 'Masuk';
  let mode = 'WFO';
  let flowCleanup = null;
  let modeSeg = null;
  let sending = false; // Izin/Sakit sedang diunggah
  const opts = h('div'); // isian sesuai keterangan (mode kerja / surat + catatan), satu kartu dengan pilihannya
  const area = h('div');
  const catatan = h('textarea', { rows: 2, maxlength: 500 });
  let fileEl = null; // input surat (Izin/Sakit) yang sedang tampil
  // Form dianggap kotor bila ada catatan, pilihan bukan bawaan (Masuk/WFO), atau file surat dipilih.
  const updateDirty = () => setDirty('checkin', catatan.value !== '' || status !== 'Masuk' || mode !== 'WFO' || Boolean(fileEl?.files?.length));
  catatan.addEventListener('input', updateDirty);
  const statusSeg = segmented(['Masuk', 'Izin', 'Sakit'], status, (v) => { status = v; drawArea(); updateDirty(); }, 'Keterangan presensi');

  el.append(h('div', { class: 'card' }, h('h3', {}, 'Keterangan'), statusSeg, opts), area);

  const catatanField = () => h('label', {}, 'Catatan (opsional)', catatan);
  // Kunci pilihan status/mode selama submit supaya tidak berubah di tengah pengiriman.
  const lock = (locked) => { statusSeg.setDisabled(locked); modeSeg?.setDisabled(locked); };

  function drawArea() {
    flowCleanup?.();
    flowCleanup = null;
    modeSeg = null;
    fileEl = null;
    clear(opts);
    clear(area);
    if (status === 'Masuk') {
      modeSeg = segmented(['WFO', 'WFH'], mode, (v) => { mode = v; updateDirty(); }, 'Mode kerja');
      opts.append(
        h('div', { class: 'field' }, h('div', { class: 'label' }, 'Mode kerja'), modeSeg,
          h('p', { class: 'muted small' }, `WFO = di kantor, wajib dalam radius ${me.config.radiusMeter} m. WFH = dari rumah.`)),
        catatanField());
      flowCleanup = captureFlow(area, {
        me,
        onStale: done,
        onLock: lock,
        submitLabel: 'Kirim Absen Masuk',
        getExtra: () => ({ status, mode, catatan: catatan.value }),
        onSubmit: async (payload) => {
          me.absensiHariIni = await api('absen.checkin', payload, UPLOAD_OPTS);
          toast('Absen masuk tercatat.', 'success');
          done();
        },
      });
      return;
    }
    const fileInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,application/pdf' });
    fileEl = fileInput;
    fileInput.addEventListener('change', updateDirty);
    const btn = h('button', { class: 'btn primary block', type: 'button' }, `Kirim ${status}`);
    btn.addEventListener('click', async () => {
      if (sending) return;
      sending = true;
      setBusy(btn, true, 'Mengunggah...');
      fileInput.disabled = true;
      lock(true);
      await withBusy(async () => {
        try {
          const surat = await prepareUpload(fileInput.files[0]);
          me.absensiHariIni = await api('absen.checkin', { status, surat, catatan: catatan.value }, UPLOAD_OPTS);
          toast(`${status} tercatat.`, 'success');
          return done();
        } catch (e) {
          if (await handleSubmitError(e, me)) return done();
        }
        sending = false;
        setBusy(btn, false);
        fileInput.disabled = false;
        lock(false);
      });
    });
    opts.append(
      h('div', { class: 'field' }, h('label', {}, 'Surat / bukti', fileInput), h('p', { class: 'muted small' }, 'Wajib diunggah. JPG, PNG, atau PDF maks 2 MB.')),
      catatanField());
    area.append(btn);
  }

  drawArea();
  return () => {
    setDirty('checkin', false);
    flowCleanup?.();
  };
}

/* ---------------- Riwayat ---------------- */

function renderRiwayat(el, me) {
  const month = h('input', { type: 'month', value: monthOf(me.today), max: monthOf(me.today) });
  const out = h('div');
  const load = () => loadInto(out, () => api('absen.riwayat', { bulan: month.value }), (rows) => (rows.length
    ? h('div', {}, stats([
      ['Hadir', rows.filter((r) => r.status === 'Masuk').length, 'ok'],
      ['Izin', rows.filter((r) => r.status === 'Izin').length, 'warn'],
      ['Sakit', rows.filter((r) => r.status === 'Sakit').length, 'bad'],
    ]), h('div', { class: 'cards' }, rows.map((r) => h('article', { class: 'card' },
      h('div', { class: 'day-head' }, h('h3', {}, formatTanggal(r.tanggal)), badge(r.status)),
      r.status === 'Masuk' ? tiles([['Mode', r.mode || '-'], ['Masuk', formatJam(r.jam_masuk) || '-'], ['Pulang', formatJam(r.jam_pulang) || '-']]) : null,
      tandaPills(tandaHari(r, { batasTelat: me.config.batasTelat, today: me.today })),
      r.catatan ? h('p', { class: 'muted small multiline' }, r.catatan) : null))))
    : emptyState(AI.kalender, 'Belum ada data presensi', `Belum ada catatan kehadiran di ${formatBulan(month.value)}.`)));
  let disposed = false;
  const printBtn = iconBtn(AI.cetak, 'Cetak laporan / PDF');
  printBtn.addEventListener('click', async () => {
    setBusy(printBtn, true, 'Menyiapkan...');
    try {
      await cetakLaporan(me, month.value || monthOf(me.today), () => disposed);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(printBtn, false);
    }
  });
  month.addEventListener('change', load);
  el.append(h('div', { class: 'card toolbar' }, h('label', {}, 'Bulan', month), printBtn), out);
  load();
  return () => { disposed = true; buangLaporan(); };
}

/* ---------------- Logbook ---------------- */

function renderLogbook(el, me) {
  const batas = Number(me.config.batasEditLogbookHari) || 0;
  const tanggal = h('input', { type: 'date', value: me.today, min: addDays(me.today, -batas), max: me.today });
  const kegiatan = h('textarea', { rows: 4, maxlength: 2000, placeholder: 'Apa saja yang kamu kerjakan hari ini?' });
  const lampiran = h('input', { type: 'file', accept: 'image/jpeg,image/png,application/pdf' });
  const saveBtn = h('button', { class: 'btn primary block', type: 'button' }, 'Simpan Logbook');
  const HINT_UPDATE = 'Logbook tanggal ini sudah ada — simpan akan memperbarui.';
  const HINT_OVERWRITE = 'Tanggal ini sudah punya logbook — menyimpan akan MENIMPA isinya.';
  const existsHint = h('p', { class: 'success small hidden', 'aria-live': 'polite' }, HINT_UPDATE);
  const month = h('input', { type: 'month', value: monthOf(me.today), max: monthOf(me.today) });
  const out = h('div');

  const byMonth = new Map(); // bulan -> baris logbook (untuk mengisi otomatis entri yang sudah ada)
  let prefilled = ''; // teks yang kita isikan sendiri; hanya teks ini (atau kosong) yang boleh ditimpa

  // Kotor = teks berbeda dari yang terakhir diisi/disimpan, atau ada lampiran yang dipilih.
  const updateDirty = () => setDirty('logbook', kegiatan.value !== prefilled || Boolean(lampiran.files?.length));

  const rowFor = (date) => byMonth.get(monthOf(date))?.find((r) => r.tanggal === date);

  /** Isi Kegiatan dengan entri tanggal terpilih bila ada; jangan timpa ketikan pengguna. */
  function syncPrefill() {
    const row = rowFor(tanggal.value);
    if (kegiatan.value === '' || kegiatan.value === prefilled) {
      kegiatan.value = row ? row.kegiatan : '';
      prefilled = kegiatan.value;
    }
    // Ketikan pengguna dipertahankan walau tanggal baru sudah punya entri → peringatkan bahwa simpan akan menimpa.
    const overwrite = Boolean(row) && kegiatan.value !== row.kegiatan;
    existsHint.textContent = overwrite ? HINT_OVERWRITE : HINT_UPDATE;
    existsHint.className = `${overwrite ? 'warn' : 'success'} small${row ? '' : ' hidden'}`;
    updateDirty();
  }

  async function onDateChange() {
    const date = tanggal.value;
    if (date && !byMonth.has(monthOf(date))) {
      try {
        byMonth.set(monthOf(date), await api('logbook.list', { bulan: monthOf(date) }));
      } catch { /* tanpa prefill; simpan tetap bisa */ }
      if (tanggal.value !== date) return; // tanggal berubah lagi saat menunggu
    }
    syncPrefill();
  }

  const load = () => loadInto(out, async () => {
    const bulan = month.value;
    const rows = await api('logbook.list', { bulan });
    byMonth.set(bulan, rows);
    return rows;
  }, (rows) => {
    syncPrefill();
    return rows.length
      ? h('div', { class: 'cards' }, rows.map((r) => h('article', { class: 'card' },
        h('div', { class: 'day-head' }, h('h3', {}, formatTanggal(r.tanggal)),
          // File ada di folder Drive khusus admin; peserta tidak bisa membukanya, jadi cukup teks.
          r.link_lampiran ? h('span', { class: 'attach' }, icon(AI.klip), 'Ada lampiran') : null),
        h('p', { class: 'multiline' }, r.kegiatan),
        r.bisaEdit ? h('div', { class: 'card-foot start' }, iconBtn(AI.edit, 'Edit', { class: 'small', 'aria-label': `Edit logbook ${formatTanggal(r.tanggal)}`, onclick: () => { tanggal.value = r.tanggal; kegiatan.value = r.kegiatan; prefilled = r.kegiatan; syncPrefill(); kegiatan.focus(); } })) : null)))
      : emptyState(AI.buku, 'Belum ada logbook', `Belum ada catatan kegiatan di ${formatBulan(month.value)}.`);
  });

  saveBtn.addEventListener('click', async () => {
    setBusy(saveBtn, true, 'Menyimpan...');
    await withBusy(async () => {
      try {
        const file = lampiran.files[0] ? await prepareUpload(lampiran.files[0]) : null;
        await api('logbook.save', { tanggal: tanggal.value, kegiatan: kegiatan.value, lampiran: file }, UPLOAD_OPTS);
        toast('Logbook tersimpan.', 'success');
        lampiran.value = '';
        byMonth.delete(monthOf(tanggal.value));
        prefilled = kegiatan.value; // teks yang baru disimpan dianggap sama dengan entri tersimpan
        month.value = monthOf(tanggal.value);
        load();
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        setBusy(saveBtn, false);
        updateDirty();
      }
    });
  });
  month.addEventListener('change', load);
  tanggal.addEventListener('change', onDateChange);
  kegiatan.addEventListener('input', updateDirty);
  lampiran.addEventListener('change', updateDirty);

  el.append(
    h('div', { class: 'card' }, h('h3', {}, 'Isi logbook'),
      h('label', {}, 'Tanggal', tanggal),
      h('label', {}, 'Kegiatan', kegiatan),
      existsHint,
      h('label', {}, 'Lampiran (opsional)', lampiran),
      h('p', { class: 'muted small' }, `Logbook bisa diubah sampai ${batas} hari setelah tanggalnya. Simpan di tanggal yang sama = update.`),
      saveBtn),
    h('div', { class: 'section-head' }, h('h3', {}, 'Catatan tersimpan'), h('label', { class: 'month' }, 'Bulan', month)),
    out);
  load();
  return () => setDirty('logbook', false);
}
