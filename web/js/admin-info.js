import { api } from './api.js';
import { h, toast, setBusy, loadInto, addDays, formatTanggal } from './ui.js';
import { AI, pageHead, iconBtn, iconBox, pill } from './komponen.js';
import { kartuAdmin } from './admin-akses.js';
import { withBusy, setDirty } from './busy.js';

/** Tab Info: pengumuman untuk peserta dan daftar hari libur. */
export function renderInfo(el, me) {
  const judul = h('input', { type: 'text', maxlength: 100, placeholder: 'Contoh: Apel pagi Senin' });
  const isi = h('textarea', { rows: 4, maxlength: 1000 });
  const sampai = h('input', { type: 'date', min: me.today, value: addDays(me.today, 7) });
  const lewatEmail = h('input', { type: 'checkbox', checked: true });
  const bisaEmail = Number(me.versi) >= 4; // butuh backend versi 4
  const tglLibur = h('input', { type: 'date' });
  const ketLibur = h('input', { type: 'text', maxlength: 100, placeholder: 'Contoh: Cuti bersama' });
  const kirimBtn = iconBtn(AI.kirim, 'Kirim pengumuman', { class: 'primary', type: 'submit' });
  const liburBtn = iconBtn(AI.tambah, 'Tambah hari libur', { class: 'primary', type: 'submit' });
  const listPengumuman = h('div', { class: 'info-list' });
  const listLibur = h('div', { class: 'info-list' });

  const updateDirty = () => setDirty('info', Boolean(judul.value || isi.value || tglLibur.value || ketLibur.value));
  [judul, isi, tglLibur, ketLibur].forEach((x) => { x.addEventListener('input', updateDirty); x.addEventListener('change', updateDirty); });

  /** Kirim perubahan; server membalas daftar terbaru. Mengembalikan true bila berhasil. */
  async function kirim(btn, action, data, pesan, opts) {
    let ok = false;
    setBusy(btn, true, 'Memproses...');
    await withBusy(async () => {
      try {
        const res = await api(action, data, opts);
        show(res);
        const [teks, jenis] = typeof pesan === 'function' ? pesan(res) : [pesan, 'success'];
        toast(teks, jenis);
        ok = true;
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        setBusy(btn, false);
      }
    });
    return ok;
  }

  const hapusBtn = (label, tanya, action, data, pesan) => iconBtn(AI.hapus, 'Hapus', { class: 'small danger', 'aria-label': `Hapus ${label}`, onclick: (ev) => {
    if (window.confirm(tanya)) kirim(ev.currentTarget, action, data, pesan);
  } });

  const barisPengumuman = (p) => {
    const tayang = p.sampai >= me.today;
    return h('div', { class: 'info-item news' },
      h('div', { class: 'head' }, h('strong', {}, p.judul), hapusBtn(p.judul, `Hapus pengumuman "${p.judul}"?`, 'admin.pengumuman.delete', { id: p.id }, 'Pengumuman dihapus.')),
      h('p', { class: 'multiline' }, p.isi),
      pill(tayang ? `Tayang sampai ${formatTanggal(p.sampai)}` : 'Sudah berakhir', tayang ? 'red' : ''));
  };
  const barisLibur = (l) => h('div', { class: 'item' },
    h('div', {}, h('strong', {}, l.keterangan), h('div', { class: 'muted small' }, formatTanggal(l.tanggal))),
    hapusBtn(l.keterangan, `Hapus hari libur ${formatTanggal(l.tanggal)}?`, 'admin.libur.delete', { tanggal: l.tanggal }, 'Hari libur dihapus.'));

  function show(data) {
    me.libur = data.libur; // dipakai dasbor tanpa perlu muat ulang
    listPengumuman.replaceChildren(...(data.pengumuman.length ? data.pengumuman.map(barisPengumuman) : [h('p', { class: 'muted small info-item' }, 'Belum ada pengumuman.')]));
    listLibur.replaceChildren(...(data.libur.length ? data.libur.map(barisLibur) : [h('p', { class: 'muted small info-item' }, 'Belum ada hari libur.')]));
  }

  /** Pengumuman sudah tersimpan; laporkan apa adanya kalau emailnya tidak (semua) terkirim. */
  const hasilPengumuman = ({ email }) => {
    if (!email) return ['Pengumuman tayang di dasbor peserta.', 'success'];
    if (email.pesan) return [`Pengumuman tayang, tapi email tidak dikirim. ${email.pesan}`, 'error'];
    if (email.gagal) return [`Pengumuman tayang. Email terkirim ke ${email.terkirim} peserta, gagal ke ${email.gagal}.`, 'error'];
    return [`Pengumuman tayang dan dikirim ke email ${email.terkirim} peserta.`, 'success'];
  };

  const formPengumuman = h('form', { class: 'card', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    if (kirimBtn.disabled) return;
    if (await kirim(kirimBtn, 'admin.pengumuman.add', { judul: judul.value, isi: isi.value, sampai: sampai.value, email: bisaEmail && lewatEmail.checked }, hasilPengumuman, { timeoutMs: 120_000 })) {
      judul.value = '';
      isi.value = '';
      updateDirty();
    }
  } },
  h('div', { class: 'card-title top' }, iconBox(AI.toa, 'red'), h('div', {}, h('h3', {}, 'Pengumuman'), h('p', { class: 'muted small' }, 'Tampil di bagian atas dasbor semua peserta sampai tanggal yang dipilih.'))),
  h('label', {}, 'Judul', judul), h('label', {}, 'Isi pengumuman', isi), h('label', {}, 'Tayang sampai', sampai),
  bisaEmail ? h('label', { class: 'check' }, lewatEmail, 'Kirim juga ke email peserta aktif') : null, kirimBtn, listPengumuman);

  const formLibur = h('form', { class: 'card', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    if (liburBtn.disabled) return;
    if (await kirim(liburBtn, 'admin.libur.save', { tanggal: tglLibur.value, keterangan: ketLibur.value }, 'Hari libur tersimpan.')) {
      tglLibur.value = '';
      ketLibur.value = '';
      updateDirty();
    }
  } },
  h('div', { class: 'card-title top' }, iconBox(AI.libur, 'amber'), h('div', {}, h('h3', {}, 'Hari libur'), h('p', { class: 'muted small' }, 'Tidak dihitung sebagai hari kerja di rekap dan dasbor peserta. Sabtu dan Minggu sudah otomatis.'))),
  h('label', {}, 'Tanggal libur', tglLibur), h('label', {}, 'Keterangan', ketLibur), liburBtn, listLibur);

  el.append(pageHead('Info & Pengaturan', 'Kelola pengumuman peserta dan hari libur.'), formPengumuman, formLibur);
  const admin = Number(me.versi) >= 6 ? kartuAdmin(me) : null; // butuh backend versi 6
  if (admin) el.append(admin.el);
  loadInto(listLibur, () => api('admin.info'), (data) => { show(data); return h('div', {}, ...listLibur.childNodes); });
  return () => { setDirty('info', false); admin?.dispose(); };
}
