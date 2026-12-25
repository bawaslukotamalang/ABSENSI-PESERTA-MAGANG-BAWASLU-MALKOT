import { api } from './api.js';
import { h, clear, toast, setBusy, segmented, modal, formatTanggal, formatJam, daftarFlag, JENIS_KOREKSI } from './ui.js';
import { withBusy, setDirty } from './busy.js';

/** Dialog admin untuk membetulkan presensi satu peserta (r = baris admin.harian). me: respons 'me'. onSaved dipanggil setelah tersimpan. */
export function bukaKoreksi(r, tanggal, me, onSaved) {
  const a = r.absensi;
  const adaJenis = Number(me.versi) >= 5; // keterangan koreksi butuh backend versi 5
  // Centang awal: pilihan sebelumnya, atau tebakan dari data (belum absen sama sekali / jam pulang kosong).
  const jenis = new Set(daftarFlag(a?.flags).filter((f) => JENIS_KOREKSI.some(([id]) => id === f)));
  if (!jenis.size && !a) jenis.add('LUPA_CHECKIN');
  if (!jenis.size && a?.status === 'Masuk' && !a.jam_pulang && tanggal < me.today) jenis.add('LUPA_CHECKOUT');
  let status = a?.status || 'Masuk';
  let mode = a?.mode || 'WFO';
  let saving = false;
  const masuk = h('input', { type: 'time', value: formatJam(a?.jam_masuk) });
  const pulang = h('input', { type: 'time', value: formatJam(a?.jam_pulang) });
  const alasan = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Contoh: lupa absen pulang, sudah dikonfirmasi' });
  const error = h('p', { class: 'error small', role: 'alert' });
  const area = h('div');
  const saveBtn = h('button', { class: 'btn primary', type: 'submit' }, 'Simpan koreksi');
  const cancelBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => dlg.close() }, 'Batal');

  const pakaiJenis = () => adaJenis && status === 'Masuk';
  const labelAlasan = h('span', {});
  const draw = () => {
    clear(area);
    labelAlasan.textContent = pakaiJenis() ? 'Alasan tambahan (opsional)' : 'Alasan koreksi';
    if (status !== 'Masuk') return;
    area.append(
      h('div', { class: 'field' }, h('div', { class: 'label' }, 'Mode kerja'), segmented(['WFO', 'WFH'], mode, (v) => { mode = v; }, 'Mode kerja')),
      h('div', { class: 'times' }, h('label', {}, 'Jam masuk', masuk), h('label', {}, 'Jam pulang', pulang)),
      adaJenis ? h('div', { class: 'field', role: 'group', 'aria-label': 'Keterangan koreksi' }, h('div', { class: 'label' }, 'Keterangan'),
        JENIS_KOREKSI.map(([id, teks]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: jenis.has(id), onchange: (ev) => { if (ev.target.checked) jenis.add(id); else jenis.delete(id); } }), teks))) : null);
  };

  const form = h('form', { novalidate: true },
    h('p', { class: 'muted small' }, `${r.nama} · ${formatTanggal(tanggal)}`),
    h('div', { class: 'field' }, h('div', { class: 'label' }, 'Status'), segmented(['Masuk', 'Izin', 'Sakit'], status, (v) => { status = v; draw(); }, 'Status presensi')),
    area,
    h('label', {}, labelAlasan, alasan),
    h('p', { class: 'muted small' }, adaJenis ? 'Keterangan ini tampil di riwayat peserta dan rekap. Data semula ikut dicatat.' : 'Alasan dan data semula dicatat di kolom catatan, dan bisa dilihat peserta.'),
    error,
    h('div', { class: 'row actions' }, cancelBtn, saveBtn));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (saving) return;
    error.textContent = '';
    if (status === 'Masuk' && !masuk.value) { error.textContent = 'Jam masuk wajib diisi.'; return masuk.focus(); }
    if (!(pakaiJenis() && jenis.size) && alasan.value.trim().length < 5) { error.textContent = pakaiJenis() ? 'Centang keterangan, atau tulis alasan (minimal 5 karakter).' : 'Tulis alasan koreksi (minimal 5 karakter).'; return alasan.focus(); }
    saving = true;
    setBusy(saveBtn, true, 'Menyimpan...');
    cancelBtn.disabled = true;
    await withBusy(async () => {
      try {
        // Tanpa retry otomatis: request yang terulang akan menambah jejak koreksi dua kali.
        await api('admin.absensi.koreksi', { email: r.email, tanggal, status, mode, jam_masuk: masuk.value, jam_pulang: pulang.value, alasan: alasan.value, jenis: [...jenis] }, { retries: 0 });
        toast(`Presensi ${r.nama} dikoreksi.`, 'success');
        saving = false;
        dlg.close();
        onSaved();
      } catch (e) {
        error.textContent = e.message; // toast tertutup dialog, jadi tampilkan di dalam form
        saving = false;
        setBusy(saveBtn, false);
        cancelBtn.disabled = false;
      }
    });
  });
  draw();
  const dlg = modal('Koreksi presensi', form);
  setDirty('koreksi', true); // jangan muat ulang aplikasi selama dialog terbuka
  dlg.addEventListener('cancel', (ev) => { if (saving) ev.preventDefault(); });
  dlg.addEventListener('close', () => setDirty('koreksi', false));
  return dlg;
}
