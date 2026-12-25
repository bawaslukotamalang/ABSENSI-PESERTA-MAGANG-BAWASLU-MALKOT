import { api } from './api.js';
import { h, icon, toast, setBusy } from './ui.js';
import { AI, iconBtn } from './komponen.js';
import { getPosition, reverseGeocode } from './geo.js';
import { openCamera, stopCamera, captureFrame } from './camera.js';
import { withBusy, setDirty } from './busy.js';

/**
 * Submit ditolak. Selalu toast pesannya. Untuk ApiError USER (mis. 'sudah mengisi presensi hari ini'
 * karena request yang di-retry sebenarnya sudah tersimpan) segarkan status hari ini lewat 'me'.
 * Mengembalikan true hanya bila status presensi hari ini ternyata berubah (view perlu digambar ulang);
 * kalau tidak, form dibiarkan apa adanya supaya foto/catatan tidak hilang. NETWORK: cukup toast.
 */
export async function handleSubmitError(e, me) {
  toast(e.message, 'error');
  if (e?.code !== 'USER') return false;
  try {
    const before = JSON.stringify(me.absensiHariIni ?? null);
    const fresh = await api('me');
    me.absensiHariIni = fresh.absensiHariIni;
    return JSON.stringify(me.absensiHariIni ?? null) !== before;
  } catch {
    return false; // abaikan error refresh
  }
}

/**
 * Lokasi + selfie live + tombol kirim. Return cleanup (matikan kamera).
 * Selama submit berjalan semua kontrol dikunci (anti double submit); `onLock(true|false)` memberi tahu
 * pemanggil supaya ikut mengunci kontrolnya sendiri (pilihan status/mode). Saat gagal kontrol dibuka lagi.
 */
export function captureFlow(container, { me, submitLabel, getExtra, onSubmit, onStale, onLock }) {
  let pos = null;
  let place = null; // Promise<{kota, alamat}|null> untuk pos saat ini
  let photo = null;
  let stream = null;
  let disposed = false;
  let submitting = false;
  let camFailed = false;

  const locText = h('p', { 'aria-live': 'polite' }, 'Mengambil lokasi...');
  const locBox = h('div', { class: 'loc' }, icon(AI.lokasi), locText); // data-state: ok | error | (kosong = memuat)
  const locBtn = iconBtn(AI.segarkan, 'Perbarui lokasi', { class: 'small' });
  const video = h('video', { class: 'cam', playsinline: true, autoplay: true, muted: true });
  const preview = h('img', { class: 'cam hidden', alt: 'Preview selfie' });
  const camMsg = h('p', { class: 'error hidden', 'aria-live': 'polite' });
  const shotBtn = iconBtn(AI.kamera, 'Ambil Foto', { class: 'primary' });
  // Kamera depan ada yang sudah mengirim gambar terbalik dari perangkatnya dan tidak bisa dideteksi: biarkan pengguna memilih.
  let flip = false;
  try { flip = localStorage.getItem('cam-flip') === '1'; } catch { /* storage diblokir: pakai default */ }
  const flipBtn = iconBtn(AI.cermin, 'Balik kamera');
  video.classList.toggle('flip', flip);
  const retakeBtn = iconBtn(AI.segarkan, 'Ulangi Foto', { class: 'hidden' });
  const submitBtn = h('button', { class: 'btn primary block', type: 'button', disabled: true }, submitLabel);

  const needHint = h('p', { class: 'need small center', 'aria-live': 'polite' });
  const step = (n, title, desc) => h('h3', { class: 'step' }, h('span', {}, n), title, h('small', {}, desc));

  container.append(h('div', { class: 'grid2' },
    h('div', { class: 'card' }, step(1, 'Lokasi', 'Dipakai untuk memastikan Anda berada di area kantor. Izinkan akses lokasi bila browser meminta.'), locBox, locBtn),
    h('div', { class: 'card' }, step(2, 'Selfie', 'Foto wajah langsung dari kamera (tidak bisa dari galeri). Pastikan wajah terlihat jelas dan cukup terang.'), video, preview, camMsg, h('div', { class: 'row cam-actions' }, shotBtn, flipBtn, retakeBtn))),
    needHint, submitBtn);

  const refresh = () => {
    submitBtn.disabled = submitting || !(pos && photo);
    const need = [!pos && 'lokasi', !photo && 'foto selfie'].filter(Boolean);
    needHint.textContent = need.length ? `Untuk mengirim, lengkapi dulu: ${need.join(' dan ')}.` : 'Semua siap. Tekan tombol kirim di bawah.';
    needHint.className = `need small center ${need.length ? 'muted' : 'success'}`;
    locBtn.disabled = submitting;
    shotBtn.disabled = submitting || camFailed;
    retakeBtn.disabled = submitting;
  };

  async function readLocation() {
    if (submitting) return;
    pos = null;
    place = null;
    refresh();
    delete locBox.dataset.state;
    locText.textContent = 'Mengambil lokasi...';
    try {
      pos = await getPosition();
      place = reverseGeocode(pos.lat, pos.lng);
      locText.textContent = `Lokasi terbaca (akurasi ±${pos.accuracy} m). Semakin kecil angkanya, semakin akurat.`;
      locBox.dataset.state = 'ok';
    } catch (e) {
      locBox.dataset.state = 'error';
      locText.textContent = e.message;
    }
    refresh();
  }

  async function startCamera() {
    try {
      const s = await openCamera(video);
      if (disposed) return stopCamera(s);
      stream = s;
    } catch (e) {
      camFailed = true;
      camMsg.textContent = e.message;
      camMsg.classList.remove('hidden');
      refresh();
    }
  }

  shotBtn.addEventListener('click', async () => {
    if (submitting) return;
    if (!video.videoWidth) return toast('Kamera belum siap.', 'error');
    shotBtn.disabled = true; // tunggu nama tempat (maks ±6 dtk) supaya masuk watermark
    const tempat = pos && place ? await place : null;
    if (disposed) return;
    shotBtn.disabled = false;
    const waktu = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23' }).format(new Date()).replace(/\./g, ':');
    photo = captureFrame(video, 640, 0.7, [
      `${me.nama} · ${waktu} WIB`,
      tempat?.kota ? `${tempat.kota}` : null,
      tempat?.alamat || null,
      pos ? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)} (±${pos.accuracy} m)` : 'Lokasi belum terbaca',
    ].filter(Boolean), flip);
    setDirty('capture', true); // foto sudah diambil: jangan hilang karena muat ulang
    preview.src = `data:image/jpeg;base64,${photo.base64}`;
    video.classList.add('hidden');
    preview.classList.remove('hidden');
    shotBtn.classList.add('hidden');
    flipBtn.classList.add('hidden');
    retakeBtn.classList.remove('hidden');
    refresh();
  });

  retakeBtn.addEventListener('click', () => {
    if (submitting) return;
    photo = null;
    setDirty('capture', false);
    preview.classList.add('hidden');
    video.classList.remove('hidden');
    shotBtn.classList.remove('hidden');
    flipBtn.classList.remove('hidden');
    retakeBtn.classList.add('hidden');
    refresh();
  });

  flipBtn.addEventListener('click', () => {
    flip = !flip;
    video.classList.toggle('flip', flip);
    try { localStorage.setItem('cam-flip', flip ? '1' : '0'); } catch { /* abaikan */ }
  });

  locBtn.addEventListener('click', readLocation);

  submitBtn.addEventListener('click', async () => {
    if (submitting || !(pos && photo)) return;
    submitting = true;
    setBusy(submitBtn, true, 'Mengirim...');
    refresh();
    onLock?.(true);
    await withBusy(async () => {
      try {
        await onSubmit({ ...pos, selfie: photo, ...(getExtra ? getExtra() : {}) });
        setDirty('capture', false);
        return; // sukses: pemanggil menggambar ulang view
      } catch (e) {
        if (await handleSubmitError(e, me)) return onStale();
      }
      submitting = false;
      setBusy(submitBtn, false);
      refresh();
      onLock?.(false);
    });
  });

  readLocation();
  startCamera();
  return () => {
    disposed = true;
    setDirty('capture', false);
    stopCamera(stream);
  };
}
