(() => {
  'use strict';

  const KEY = 'dzikir.v1';
  const HISTORY_DAYS = 400;

  // Sengaja hanya judul (tanpa teks Arab dan arti).
  const DEFAULTS = [
    { id: 'al-ikhlas', latin: 'Surah Al-Ikhlas', arab: '', arti: '', target: 15 },
    { id: 'istighfar', latin: "Astaghfirullahal 'azhim", arab: '', arti: '', target: 1000 }
  ];

  // ID bawaan versi lama. Masih bisa ada di data tersimpan; bukan dzikir buatan sendiri,
  // jadi ikut dibuang saat "Kembalikan daftar dzikir bawaan".
  const OLD_DEFAULT_IDS = ['tasbih', 'tahmid', 'takbir', 'tahlil-penutup', 'tahlil', 'tasbih-tahmid', 'shalawat', 'hauqalah'];

  // Naikkan bila daftar yang sudah tersimpan di perangkat harus disesuaikan sekali dengan DEFAULTS baru.
  const LIST_REV = 2;

  // Buang bawaan lama dan pasang bawaan baru. Hitungan dan dzikir buatan sendiri dipertahankan;
  // Al-Ikhlas buatan sendiri dipakai sebagai ganti bawaan supaya tidak dobel.
  function migrateList(list) {
    const custom = list.filter(d => !DEFAULTS.some(x => x.id === d.id) && !OLD_DEFAULT_IDS.includes(d.id));
    const ownIkhlas = custom.find(d => /ikh?las/i.test(d.latin));
    const base = DEFAULTS.map(d => {
      if (d.id === 'al-ikhlas' && ownIkhlas) return ownIkhlas;
      const saved = list.find(x => x.id === d.id);
      return { ...d, count: saved ? saved.count || 0 : 0 };
    });
    return [...base, ...custom.filter(d => d !== ownIkhlas)];
  }

  /* ---------- Penyimpanan ---------- */
  const fresh = () => ({
    v: 1,
    listRev: LIST_REV,
    list: DEFAULTS.map(d => ({ ...d, count: 0 })),
    currentId: DEFAULTS[0].id,
    settings: { haptic: true, sound: false, autoNext: false, wake: false },
    history: {},
    allTime: 0,
    tipDismissed: false
  });

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.list) && s.list.length) {
        const base = fresh();
        const merged = { ...base, ...s, settings: { ...base.settings, ...s.settings }, history: s.history || {} };
        if ((s.listRev || 0) < LIST_REV) {
          merged.list = migrateList(s.list);
          merged.listRev = LIST_REV;
          if (!merged.list.some(d => d.id === merged.currentId)) merged.currentId = merged.list[0].id;
        }
        return merged;
      }
    } catch (_) { /* data rusak: mulai baru */ }
    return fresh();
  }

  const state = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {} };

  const pad = n => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function pruneHistory() {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - HISTORY_DAYS);
    const min = dayKey(cutoff);
    for (const k of Object.keys(state.history)) if (k < min) delete state.history[k];
  }
  pruneHistory();

  function addHistory(id, delta) {
    const k = dayKey();
    const day = state.history[k] || (state.history[k] = { total: 0, by: {} });
    if (delta < 0 && !(day.by[id] > 0)) return; // hitungan berasal dari hari lain
    day.by[id] = Math.max(0, (day.by[id] || 0) + delta);
    day.total = Math.max(0, day.total + delta);
    state.allTime = Math.max(0, (state.allTime || 0) + delta);
  }

  /* ---------- Elemen ---------- */
  const $ = id => document.getElementById(id);
  const el = {
    position: $('position'), arab: $('arab'), latin: $('latin'), arti: $('arti'), text: $('dhikrText'),
    prev: $('btnPrev'), next: $('btnNext'),
    tap: $('tap'), tapHaptic: $('tapHaptic'), ringWrap: $('ringWrap'), ringBar: $('ringBar'), count: $('count'), target: $('target'), laps: $('laps'),
    undo: $('btnUndo'), reset: $('btnReset'),
    tip: $('installTip'), tipClose: $('btnTipClose'),
    dlgList: $('dlgList'), list: $('dhikrList'), add: $('btnAdd'),
    dlgEdit: $('dlgEdit'), form: $('editForm'), editTitle: $('dlgEditTitle'), fLatin: $('fLatin'), fArab: $('fArab'),
    fArti: $('fArti'), fTarget: $('fTarget'), errLatin: $('errLatin'), chips: $('targetChips'), del: $('btnDelete'),
    dlgStats: $('dlgStats'), stToday: $('stToday'), st7: $('st7'), stAll: $('stAll'), todayList: $('todayList'), daysList: $('daysList'),
    dlgSettings: $('dlgSettings'), sHaptic: $('sHaptic'), sSound: $('sSound'), sAutoNext: $('sAutoNext'), sWake: $('sWake'),
    resetAll: $('btnResetAllCounts'), restore: $('btnRestore'), wipe: $('btnWipe'),
    toast: $('toast')
  };

  const CIRC = 2 * Math.PI * 118;
  el.ringBar.style.strokeDasharray = `${CIRC}`;
  const nf = new Intl.NumberFormat('id-ID');

  const idx = () => Math.max(0, state.list.findIndex(d => d.id === state.currentId));
  const current = () => state.list[idx()];

  /* ---------- Tampilan ---------- */
  function renderText(animate) {
    const d = current();
    const i = idx();
    el.arab.textContent = d.arab || '';
    el.latin.textContent = d.latin;
    el.arti.textContent = d.arti || '';
    el.arab.classList.toggle('long', (d.arab || '').length > 40);
    el.latin.classList.toggle('long', d.latin.length > 40);
    el.arti.classList.toggle('long', (d.arti || '').length > 60);
    el.position.textContent = `${i + 1} dari ${state.list.length}`;
    el.prev.disabled = i === 0;
    el.next.disabled = i === state.list.length - 1;
    if (animate) {
      el.text.classList.remove('swap');
      void el.text.offsetWidth;
      el.text.classList.add('swap');
    }
  }

  function renderCount() {
    const { count, target } = current();
    let progress;
    if (target > 0) progress = count === 0 ? 0 : (((count - 1) % target) + 1) / target;
    else progress = count > 0 ? 1 : 0;
    el.ringBar.style.strokeDashoffset = `${CIRC * (1 - progress)}`;
    el.count.textContent = nf.format(count);
    el.target.textContent = target > 0 ? `dari ${nf.format(target)}` : 'tanpa target';
    const laps = target > 0 ? Math.floor(count / target) : 0;
    el.laps.hidden = laps < 1;
    el.laps.textContent = laps === 1 ? '✓ Target tercapai' : `✓ Tercapai ${nf.format(laps)}×`;
    el.ringWrap.classList.toggle('done', target > 0 && count > 0 && count % target === 0);
    el.tap.setAttribute('aria-label', `Tambah hitungan. ${current().latin}: ${count}${target > 0 ? ' dari ' + target : ''}`);
  }

  function render(animate) { renderText(animate); renderCount(); }

  let toastTimer;
  function toast(msg, ms = 1800) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
  }

  const short = (s, n = 28) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

  /* ---------- Umpan balik: getar & suara ---------- */
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const canVibrate = typeof navigator.vibrate === 'function';

  // Safari iOS tidak mendukung navigator.vibrate. Getar didapat dari <input type="checkbox" switch>
  // (Safari 17.4+): mengubah switch memicu Taptic Engine. Sejak iOS 26.5, klik lewat JavaScript
  // (label.click()) tidak lagi bergetar; getar hanya muncul bila jari benar-benar mengetuk switch
  // atau <label> miliknya. Karena itu di iOS lingkaran ditutup lapisan <label for="hapticSwitch">
  // transparen (#tapHaptic), sehingga ketukan jari pada lingkaran langsung mengubah switch.
  const hapticSwitch = $('hapticSwitch');
  const useSwitchHaptic = isIOS && !canVibrate;

  // Label tersembunyi untuk denyut tambahan saat target tercapai. Hanya bergetar di iOS < 26.5;
  // di versi baru diam tanpa efek samping.
  const hapticPulse = document.createElement('label');
  hapticPulse.htmlFor = 'hapticSwitch';
  hapticPulse.setAttribute('aria-hidden', 'true');
  hapticPulse.style.display = 'none';
  document.body.appendChild(hapticPulse);

  // fromTap = dipanggil dari ketukan pada #tapHaptic, yang sudah bergetar sendiri lewat switch.
  function haptic(strong, fromTap) {
    if (!state.settings.haptic) return;
    if (canVibrate) {
      navigator.vibrate(strong ? [35, 70, 35, 70, 60] : 12);
    } else if (useSwitchHaptic) {
      if (!fromTap) hapticPulse.click();
      if (strong) {
        setTimeout(() => hapticPulse.click(), 130);
        setTimeout(() => hapticPulse.click(), 260);
      }
    }
  }

  // Lapisan ketuk iOS hanya aktif jika Getar menyala; jika mati, ketukan langsung ke tombol (tanpa getar).
  function syncHapticLayer() {
    el.tapHaptic.hidden = !(useSwitchHaptic && state.settings.haptic);
  }

  let audioCtx;
  function sound(strong) {
    if (!state.settings.sound) return;
    try {
      if (!audioCtx) {
        // "ambient" = ikut sakelar senyap iPhone (iOS 17+).
        if (navigator.audioSession) navigator.audioSession.type = 'ambient';
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const tones = strong ? [[880, 0], [1320, 0.12]] : [[1500, 0]];
      for (const [freq, delay] of tones) {
        const t = audioCtx.currentTime + delay;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(strong ? 0.25 : 0.15, t + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + (strong ? 0.18 : 0.05));
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.2);
      }
    } catch (_) {}
  }

  /* ---------- Menghitung ---------- */
  function increment(fromTap) {
    const d = current();
    d.count += 1;
    addHistory(d.id, 1);
    const hit = d.target > 0 && d.count % d.target === 0;
    haptic(hit, fromTap === true);
    sound(hit);

    el.count.classList.remove('bump');
    void el.count.offsetWidth;
    el.count.classList.add('bump');

    if (hit) {
      const i = idx();
      if (state.settings.autoNext && d.count === d.target) {
        if (i < state.list.length - 1) {
          const nx = state.list[i + 1];
          nx.count = 0;
          state.currentId = nx.id;
          save();
          render(true);
          toast(`Selesai ✓  Lanjut: ${short(nx.latin)}`);
          return;
        }
        toast('Alhamdulillah, rangkaian dzikir selesai');
      } else {
        toast(`${short(d.latin)} — ${nf.format(d.count)} ✓`);
      }
    }
    save();
    renderCount();
  }

  function undo() {
    const d = current();
    if (d.count <= 0) return;
    d.count -= 1;
    addHistory(d.id, -1);
    save();
    renderCount();
  }

  function resetCurrent() {
    const d = current();
    if (d.count === 0) { toast('Hitungan sudah 0'); return; }
    if (!confirm(`Ulang hitungan "${short(d.latin, 40)}" ke 0?\nStatistik tidak ikut terhapus.`)) return;
    d.count = 0;
    save();
    renderCount();
  }

  function go(delta) {
    const i = idx() + delta;
    if (i < 0 || i >= state.list.length) return;
    state.currentId = state.list[i].id;
    save();
    render(true);
  }

  // Safari iOS mengalihkan ketukan yang sedikit meleset ke elemen terdekat yang bisa diklik, dan koordinat
  // click-nya ikut digeser. Karena itu posisi jari yang asli dicatat dari pointerdown, lalu click pada
  // lingkaran dibatalkan bila jarinya di luar. Click tanpa sentuhan (keyboard, VoiceOver) tetap dihitung.
  const RING_EDGE = 124 / 130; // tepi luar cincin yang terlihat (r 118 + setengah garis 6) pada viewBox 260
  function insideRing(x, y, slack = 0) {
    const r = el.tap.getBoundingClientRect();
    return Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) <= (r.width / 2) * RING_EDGE + slack;
  }
  const lastTouch = { inside: true, time: -Infinity };
  document.addEventListener('pointerdown', e => {
    lastTouch.inside = insideRing(e.clientX, e.clientY);
    lastTouch.time = performance.now();
  }, true);
  document.addEventListener('pointerup', () => { lastTouch.time = performance.now(); }, true);
  document.addEventListener('click', e => {
    if (!e.target.closest || !e.target.closest('#tap, #tapHaptic')) return;
    if (lastTouch.inside || performance.now() - lastTouch.time > 1000) return;
    e.preventDefault(); // switch tidak berubah, jadi juga tidak bergetar
    e.stopPropagation();
  }, true);

  // Sentuhan jari dihitung saat jari diangkat (touchend), bukan dari click: browser tidak mengirim click
  // bila jari sedikit bergeser. Click yang menyusul sentuhan hanya dipakai untuk getar iOS (switch).
  // Click tanpa sentuhan (mouse, keyboard, VoiceOver) tetap menambah hitungan.
  const SLIDE_SLACK = 40; // px di luar cincin tempat jari masih boleh diangkat
  const fingers = new Set(); // identifier jari yang mulai menyentuh di dalam cincin
  let lastTouchEnd = -Infinity;
  let lastTapClick = -Infinity;

  function onTapClick(fromTap) {
    lastTapClick = performance.now();
    if (lastTapClick - lastTouchEnd > 1000) increment(fromTap);
  }

  function onTouchEnd(e) {
    const now = performance.now();
    lastTouchEnd = now;
    const onLabel = e.currentTarget === el.tapHaptic;
    for (const t of e.changedTouches) {
      if (!fingers.delete(t.identifier) || !insideRing(t.clientX, t.clientY, SLIDE_SLACK)) continue;
      increment(onLabel);
      // Jari bergeser: click pada label tidak datang, jadi getarkan lewat JS (hanya terasa di iOS < 26.5).
      if (onLabel) setTimeout(() => { if (lastTapClick < now) haptic(false); }, 80);
    }
  }

  el.tap.addEventListener('click', () => onTapClick(false));
  const press = on => () => el.tap.classList.toggle('pressed', on && lastTouch.inside);
  for (const target of [el.tap, el.tapHaptic]) {
    target.addEventListener('pointerdown', press(true));
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) target.addEventListener(ev, press(false));
    target.addEventListener('contextmenu', e => e.preventDefault());
    target.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) if (insideRing(t.clientX, t.clientY)) fingers.add(t.identifier);
    }, { passive: true });
    target.addEventListener('touchend', onTouchEnd);
    target.addEventListener('touchcancel', e => { for (const t of e.changedTouches) fingers.delete(t.identifier); });
  }
  // Ketukan pada label: browser ikut mengubah switch (=> getar).
  el.tapHaptic.addEventListener('click', () => onTapClick(true));
  // Jangan biarkan switch tersembunyi memegang fokus (Spasi akan mengubah switch, bukan menghitung).
  hapticSwitch.addEventListener('change', () => hapticSwitch.blur());

  el.undo.addEventListener('click', undo);
  el.reset.addEventListener('click', resetCurrent);
  el.prev.addEventListener('click', () => go(-1));
  el.next.addEventListener('click', () => go(1));

  // Keyboard (desktop): Spasi/Enter/↑ menambah, Backspace/↓ mengurangi, ←/→ ganti dzikir.
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest && e.target.closest('button, input, textarea, select, a')) return;
    const k = e.key;
    if (k === ' ' || k === 'Enter' || k === 'ArrowUp') { e.preventDefault(); if (!e.repeat) increment(); }
    else if (k === 'Backspace' || k === 'ArrowDown') { e.preventDefault(); undo(); }
    else if (k === 'ArrowLeft') go(-1);
    else if (k === 'ArrowRight') go(1);
  });

  /* ---------- Dialog ---------- */
  function openDialog(dlg) { if (!dlg.open) dlg.showModal(); }
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach(dlg => {
    // Ketuk di luar sheet untuk menutup.
    dlg.addEventListener('click', e => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) dlg.close();
    });
  });

  /* Daftar */
  function renderList() {
    el.list.replaceChildren(...state.list.map(d => {
      const li = document.createElement('li');
      li.className = 'dhikr-item' + (d.id === state.currentId ? ' active' : '');
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'dhikr-pick';
      if (d.id === state.currentId) pick.setAttribute('aria-current', 'true');
      const t = document.createElement('span');
      t.className = 'li-latin';
      t.textContent = d.latin;
      const m = document.createElement('span');
      m.className = 'li-meta';
      m.textContent = d.target > 0 ? `${nf.format(d.count)} / ${nf.format(d.target)}` : `${nf.format(d.count)} · tanpa target`;
      pick.append(t, m);
      pick.addEventListener('click', () => {
        state.currentId = d.id;
        save();
        render(true);
        el.dlgList.close();
      });
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'dhikr-edit';
      edit.textContent = 'Ubah';
      edit.setAttribute('aria-label', `Ubah ${d.latin}`);
      edit.addEventListener('click', () => openEdit(d.id));
      li.append(pick, edit);
      return li;
    }));
  }

  $('btnList').addEventListener('click', () => {
    renderList();
    openDialog(el.dlgList);
    const active = el.list.querySelector('.active');
    if (active) active.scrollIntoView({ block: 'center' });
  });
  el.add.addEventListener('click', () => openEdit(null));

  /* Tambah / ubah */
  let editingId = null;

  function syncChips() {
    const v = String(parseInt(el.fTarget.value, 10));
    el.chips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.target === v)));
  }

  function openEdit(id) {
    editingId = id;
    const d = id ? state.list.find(x => x.id === id) : null;
    el.editTitle.textContent = d ? 'Ubah dzikir' : 'Tambah dzikir';
    el.fLatin.value = d ? d.latin : '';
    el.fArab.value = d ? d.arab || '' : '';
    el.fArti.value = d ? d.arti || '' : '';
    el.fTarget.value = d ? d.target : 33;
    el.errLatin.hidden = true;
    el.fLatin.removeAttribute('aria-invalid');
    el.del.hidden = !d || state.list.length <= 1;
    syncChips();
    openDialog(el.dlgEdit);
  }

  el.chips.addEventListener('click', e => {
    const c = e.target.closest('.chip');
    if (!c) return;
    el.fTarget.value = c.dataset.target;
    syncChips();
  });
  el.fTarget.addEventListener('input', syncChips);
  el.fLatin.addEventListener('input', () => {
    el.errLatin.hidden = true;
    el.fLatin.removeAttribute('aria-invalid');
  });

  el.form.addEventListener('submit', e => {
    e.preventDefault();
    const latin = el.fLatin.value.trim();
    if (!latin) {
      el.errLatin.hidden = false;
      el.fLatin.setAttribute('aria-invalid', 'true');
      el.fLatin.focus();
      return;
    }
    let target = parseInt(el.fTarget.value, 10);
    if (!Number.isFinite(target) || target < 0) target = 0;
    target = Math.min(target, 100000);
    const data = { latin, arab: el.fArab.value.trim(), arti: el.fArti.value.trim(), target };

    if (editingId) {
      Object.assign(state.list.find(x => x.id === editingId), data);
      el.dlgEdit.close();
      renderList();
    } else {
      const d = { id: 'c' + Date.now().toString(36), ...data, count: 0 };
      state.list.push(d);
      state.currentId = d.id;
      el.dlgEdit.close();
      el.dlgList.close();
      toast('Dzikir ditambahkan');
    }
    save();
    render(true);
  });

  el.del.addEventListener('click', () => {
    const i = state.list.findIndex(x => x.id === editingId);
    if (i < 0 || state.list.length <= 1) return;
    if (!confirm(`Hapus "${short(state.list[i].latin, 40)}" dari daftar?`)) return;
    state.list.splice(i, 1);
    if (state.currentId === editingId) state.currentId = state.list[Math.min(i, state.list.length - 1)].id;
    save();
    el.dlgEdit.close();
    renderList();
    render(true);
  });

  /* Statistik */
  function renderStats() {
    const today = dayKey();
    const todayData = state.history[today] || { total: 0, by: {} };
    let week = 0;
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const k = dayKey(d);
      const total = state.history[k] ? state.history[k].total : 0;
      week += total;
      days.push({ d, i, total });
    }
    el.stToday.textContent = nf.format(todayData.total);
    el.st7.textContent = nf.format(week);
    el.stAll.textContent = nf.format(state.allTime || 0);

    const rows = Object.entries(todayData.by).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Belum ada dzikir hari ini. Ketuk lingkaran untuk mulai menghitung.';
      el.todayList.replaceChildren(li);
    } else {
      el.todayList.replaceChildren(...rows.map(([id, n]) => {
        const d = state.list.find(x => x.id === id);
        const li = document.createElement('li');
        const a = document.createElement('span');
        a.textContent = d ? d.latin : 'Dzikir yang sudah dihapus';
        const b = document.createElement('b');
        b.textContent = nf.format(n);
        li.append(a, b);
        return li;
      }));
    }

    const fmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });
    el.daysList.replaceChildren(...days.map(({ d, i, total }) => {
      const li = document.createElement('li');
      const a = document.createElement('span');
      a.textContent = i === 0 ? 'Hari ini' : i === 1 ? 'Kemarin' : fmt.format(d);
      const b = document.createElement('b');
      b.textContent = nf.format(total);
      li.append(a, b);
      return li;
    }));
  }
  $('btnStats').addEventListener('click', () => { renderStats(); openDialog(el.dlgStats); });

  /* Pengaturan */
  const wakeSupported = 'wakeLock' in navigator;
  let wakeLock = null;

  async function applyWake() {
    if (!wakeSupported) return;
    const want = state.settings.wake && document.visibilityState === 'visible';
    if (want && !wakeLock) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } catch (_) { wakeLock = null; }
    } else if (!want && wakeLock) {
      try { await wakeLock.release(); } catch (_) {}
      wakeLock = null;
    }
  }
  document.addEventListener('visibilitychange', applyWake);

  function syncSettings() {
    el.sHaptic.checked = state.settings.haptic;
    el.sSound.checked = state.settings.sound;
    el.sAutoNext.checked = state.settings.autoNext;
    el.sWake.checked = state.settings.wake && wakeSupported;
    el.sWake.disabled = !wakeSupported;
    if (!wakeSupported) {
      el.sWake.closest('.toggle-row').querySelector('small').textContent = 'Tidak didukung oleh browser ini.';
    }
    if (!canVibrate && !isIOS) {
      el.sHaptic.closest('.toggle-row').querySelector('small').textContent = 'Perangkat ini mungkin tidak mendukung getar dari web.';
    }
  }

  $('btnSettings').addEventListener('click', () => { syncSettings(); openDialog(el.dlgSettings); });
  el.sHaptic.addEventListener('change', () => { state.settings.haptic = el.sHaptic.checked; save(); syncHapticLayer(); haptic(false); });
  el.sSound.addEventListener('change', () => { state.settings.sound = el.sSound.checked; save(); sound(false); });
  el.sAutoNext.addEventListener('change', () => { state.settings.autoNext = el.sAutoNext.checked; save(); });
  el.sWake.addEventListener('change', () => { state.settings.wake = el.sWake.checked; save(); applyWake(); });

  el.resetAll.addEventListener('click', () => {
    if (!confirm('Ulang hitungan semua dzikir ke 0? Statistik tidak ikut terhapus.')) return;
    state.list.forEach(d => { d.count = 0; });
    save();
    renderCount();
    toast('Semua hitungan kembali ke 0');
  });

  el.restore.addEventListener('click', () => {
    if (!confirm('Kembalikan daftar dzikir bawaan? Dzikir buatan sendiri tetap disimpan di akhir daftar, hitungan dzikir bawaan kembali ke 0.')) return;
    const custom = state.list.filter(d => !DEFAULTS.some(x => x.id === d.id) && !OLD_DEFAULT_IDS.includes(d.id));
    state.list = [...DEFAULTS.map(d => ({ ...d, count: 0 })), ...custom];
    state.currentId = state.list[0].id;
    save();
    render(true);
    toast('Daftar bawaan dikembalikan');
  });

  el.wipe.addEventListener('click', () => {
    if (!confirm('Hapus SEMUA data: daftar dzikir, hitungan, statistik, dan pengaturan? Tindakan ini tidak bisa dibatalkan.')) return;
    const keepTip = state.tipDismissed;
    Object.assign(state, fresh(), { tipDismissed: keepTip });
    save();
    syncHapticLayer();
    el.dlgSettings.close();
    render(true);
    applyWake();
    toast('Semua data dihapus');
  });

  /* ---------- Petunjuk instal iOS ---------- */
  const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (isIOS && !standalone && !state.tipDismissed) {
    el.tip.querySelector('p').innerHTML =
      'Ketuk <b>Bagikan</b> <span class="share-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg></span> ' +
      '(di iOS 26 ada di menu <b>•••</b>), lalu pilih <b>Tambah ke Layar Utama</b>.';
    el.tip.hidden = false;
  }
  el.tipClose.addEventListener('click', () => {
    el.tip.hidden = true;
    state.tipDismissed = true;
    save();
  });

  /* ---------- Mulai ---------- */
  syncHapticLayer();
  render(false);
  applyWake();
  window.addEventListener('pagehide', save);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
