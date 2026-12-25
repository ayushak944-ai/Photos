(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const DAY = 864e5;
  const META = ['from', 'dv'];

  let db;
  let all = [];
  let list = [];
  let rows = [];
  let tab = 'lib';
  let group = 'a';
  let folder = null;
  let cols = 3;
  let picked = new Set();
  let selecting = false;
  let cur = -1;
  let unlocked = false;
  let migrated = true;
  let dating = false;
  let importing = false;

  const urls = new Map();
  const els = new Map();
  const checkedThumbs = new Set();

  // --- Inject Scoped Styles for VLC Player, Video Badges & Batch Bar Fix ---
  function injectStyles() {
    if ($('#gallery-pro-styles')) return;
    const style = document.createElement('style');
    style.id = 'gallery-pro-styles';
    style.textContent = `
      /* Prevent horizontal clipping on batch action bar (e.g. Favorite / Delete) */
      #batch {
        overflow-x: auto !important;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        white-space: nowrap;
        flex-wrap: nowrap !important;
        justify-content: flex-start !important;
        gap: 6px;
        padding-inline: 10px;
      }
      #batch::-webkit-scrollbar { display: none; }
      #batch button { flex: 0 0 auto; white-space: nowrap; }

      /* Tile video badge & smooth rendering */
      .tile { contain: layout style paint; }
      .tile img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        background: #1c1c1e;
      }
      .tile b {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 6px;
        border-radius: 999px;
        background: rgba(0, 0, 0, 0.58);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
        color: #fff;
        letter-spacing: 0.2px;
      }

      /* VLC-inspired video player overlay */
      .vlc-wrap {
        position: relative;
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        background: #000;
      }
      .vlc-video {
        width: 100%;
        height: 100%;
        object-fit: contain;
        transition: filter 0.08s linear, transform 0.25s cubic-bezier(.22,1,.36,1);
        will-change: transform, filter;
      }
      .vlc-video.fit-fill { object-fit: cover; }
      .vlc-video.fit-16-9 { aspect-ratio: 16 / 9; object-fit: fill; max-height: 100%; height: auto; }
      .vlc-video.fit-4-3 { aspect-ratio: 4 / 3; object-fit: fill; max-height: 100%; height: auto; }

      .vlc-center-pop {
        position: absolute;
        inset: 0;
        margin: auto;
        width: 68px;
        height: 68px;
        border-radius: 50%;
        background: rgba(20, 20, 24, 0.65);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        color: #fff;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 28px;
        pointer-events: none;
        opacity: 0;
        transform: scale(0.7);
        transition: opacity 0.22s ease, transform 0.28s cubic-bezier(.22,1,.36,1);
        z-index: 6;
      }
      .vlc-center-pop.show {
        opacity: 1;
        transform: scale(1);
      }

      .vlc-ripple {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 42%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        color: #fff;
        font-weight: 700;
        font-size: 16px;
        gap: 4px;
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.2s ease;
        z-index: 5;
      }
      .vlc-ripple.left {
        left: 0;
        border-radius: 0 50% 50% 0 / 0 35% 35% 0;
        background: radial-gradient(circle at 25% 50%, rgba(255,255,255,0.28), rgba(255,255,255,0.04) 70%, transparent);
      }
      .vlc-ripple.right {
        right: 0;
        border-radius: 50% 0 0 50% / 35% 0 0 35%;
        background: radial-gradient(circle at 75% 50%, rgba(255,255,255,0.28), rgba(255,255,255,0.04) 70%, transparent);
      }
      .vlc-ripple.show { opacity: 1; }

      .vlc-hud {
        position: absolute;
        top: 18%;
        left: 50%;
        transform: translateX(-50%) scale(0.92);
        padding: 10px 18px;
        border-radius: 16px;
        background: rgba(18, 18, 22, 0.78);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        color: #fff;
        font-size: 14px;
        font-weight: 600;
        display: flex;
        align-items: center;
        gap: 10px;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.18s ease, transform 0.2s cubic-bezier(.22,1,.36,1);
        z-index: 7;
        box-shadow: 0 8px 24px rgba(0,0,0,0.35);
      }
      .vlc-hud.show {
        opacity: 1;
        transform: translateX(-50%) scale(1);
      }
      .vlc-meter {
        width: 90px;
        height: 5px;
        border-radius: 99px;
        background: rgba(255,255,255,0.25);
        overflow: hidden;
      }
      .vlc-meter i {
        display: block;
        height: 100%;
        background: #ff8c00;
        border-radius: 99px;
        transition: width 0.06s linear;
      }

      .vlc-controls {
        position: absolute;
        left: 12px;
        right: 12px;
        bottom: max(68px, env(safe-area-inset-bottom, 16px) + 56px);
        padding: 12px 14px;
        border-radius: 18px;
        background: rgba(18, 18, 22, 0.76);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        color: #fff;
        display: flex;
        flex-direction: column;
        gap: 10px;
        z-index: 8;
        transition: opacity 0.24s ease, transform 0.24s cubic-bezier(.22,1,.36,1);
        box-shadow: 0 8px 28px rgba(0,0,0,0.45);
      }
      .vlc-controls.hide {
        opacity: 0;
        transform: translateY(14px);
        pointer-events: none;
      }
      .vlc-seek-row {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
      }
      .vlc-seek {
        flex: 1;
        accent-color: #ff8c00;
        height: 5px;
        cursor: pointer;
      }
      .vlc-btn-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .vlc-btn-row::-webkit-scrollbar { display: none; }
      .vlc-btn {
        background: rgba(255,255,255,0.12);
        border: 0;
        color: #fff;
        border-radius: 10px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        flex: 0 0 auto;
        transition: background 0.15s ease, transform 0.12s ease;
      }
      .vlc-btn:active { transform: scale(0.92); background: rgba(255,255,255,0.24); }
      .vlc-btn.active { background: #ff8c00; color: #111; }
      .vlc-btn.primary {
        padding: 6px 14px;
        font-size: 15px;
        background: rgba(255,255,255,0.2);
      }

      .vlc-unlock-fab {
        position: absolute;
        left: 16px;
        bottom: max(76px, env(safe-area-inset-bottom, 16px) + 64px);
        padding: 8px 14px;
        border-radius: 999px;
        border: 0;
        background: rgba(255, 140, 0, 0.92);
        color: #111;
        font-weight: 700;
        font-size: 13px;
        z-index: 9;
        cursor: pointer;
        box-shadow: 0 6px 18px rgba(0,0,0,0.4);
      }

      .vlc-unsupported {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        padding: 24px;
        text-align: center;
        background: radial-gradient(circle at center, #25252b, #111114);
        color: #fff;
        z-index: 10;
      }
      .vlc-unsupported p { margin: 0; opacity: 0.78; font-size: 14px; max-width: 300px; }
      .vlc-unsupported button {
        background: #0a84ff;
        color: #fff;
        border: 0;
        border-radius: 12px;
        padding: 10px 18px;
        font-weight: 600;
        cursor: pointer;
      }
    `;
    document.head.append(style);
  }

  // --- Helpers ---
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const on = (sel, prop, fn) => {
    const node = $(sel);
    if (node) node[prop] = fn;
  };

  const req = r =>
    new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });

  const txDone = tx =>
    new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });

  const store = (name, mode = 'readonly') =>
    db.transaction(name, mode).objectStore(name);

  const validDate = d => Number.isFinite(d) && !Number.isNaN(d);

  const month = d =>
    new Date(validDate(d) ? d : Date.now()).toLocaleDateString('en', {
      month: 'long',
      year: 'numeric',
    });

  const formatDuration = sec => {
    if (!Number.isFinite(sec) || sec <= 0) return '';
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const pad = n => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${m}:${pad(rem)}`;
  };

  const fileExt = p => {
    const fromName = (p.name || '').match(/\.([a-z0-9]{2,5})$/i)?.[1];
    if (fromName) return fromName.toUpperCase();
    const fromType = ((p.type || '').split('/')[1] || '').split(';')[0];
    return (fromType || 'VIDEO').toUpperCase().slice(0, 5);
  };

  const fname = p => {
    if (p.name) return p.name;
    const ext = ((p.type || '').split('/')[1] || 'bin').split(';')[0];
    return `media-${p.id}.${ext}`;
  };

  // Strip heavy blobs when saving metadata so updates take <10ms
  const toMeta = p => {
    const m = { ...p };
    delete m.blob;
    delete m.out;
    delete m.view;
    return m;
  };

  const saveMeta = p => req(store('meta', 'readwrite').put(toMeta(p)));

  async function saveMetaBatch(items) {
    if (!items.length) return;
    const tx = db.transaction('meta', 'readwrite');
    const st = tx.objectStore('meta');
    for (const p of items) st.put(toMeta(p));
    await txDone(tx);
  }

  async function getMediaBlob(p) {
    if (p.out || p.view || p.blob) return p.out || p.view || p.blob;
    const rec = await req(store('originals').get(p.id));
    return rec ? rec.out || rec.view || rec.blob : null;
  }

  // --- Video Icon Poster & Black-Frame Detection ---
  function isCanvasBlack(ctx, w, h) {
    try {
      const colsSample = 12;
      const rowsSample = 12;
      const data = ctx.getImageData(0, 0, w, h).data;
      let sum = 0;
      let maxVal = 0;
      let count = 0;
      const stepX = Math.max(1, Math.floor(w / colsSample));
      const stepY = Math.max(1, Math.floor(h / rowsSample));
      for (let y = Math.floor(stepY / 2); y < h; y += stepY) {
        for (let x = Math.floor(stepX / 2); x < w; x += stepX) {
          const idx = (y * w + x) * 4;
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          sum += lum;
          if (lum > maxVal) maxVal = lum;
          count++;
        }
      }
      const avg = count ? sum / count : 0;
      return avg < 10 && maxVal < 28;
    } catch {
      return false;
    }
  }

  async function makeVideoIconBlob(extLabel = 'VIDEO', durSec = 0) {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const ctx = c.getContext('2d');

    // Deep slate radial background (Apple Photos dark style)
    const grad = ctx.createRadialGradient(160, 120, 20, 160, 160, 230);
    grad.addColorStop(0, '#2c303a');
    grad.addColorStop(1, '#14151a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 320, 320);

    // Subtle film-frame perforations on top & bottom
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let x = 22; x < 300; x += 34) {
      ctx.beginPath();
      ctx.roundRect?.(x, 18, 20, 12, 4) ?? ctx.rect(x, 18, 20, 12);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect?.(x, 290, 20, 12, 4) ?? ctx.rect(x, 290, 20, 12);
      ctx.fill();
    }

    // Center frosted circle
    ctx.beginPath();
    ctx.arc(160, 152, 54, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.stroke();

    // Crisp Play triangle
    ctx.beginPath();
    ctx.moveTo(146, 128);
    ctx.lineTo(188, 152);
    ctx.lineTo(146, 176);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Format badge pill (e.g. MP4 / MKV / MOV)
    const label = durSec > 0 ? `${extLabel} • ${formatDuration(durSec)}` : extLabel;
    ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const tw = ctx.measureText(label).width;
    const pillW = Math.min(240, tw + 28);
    const pillX = (320 - pillW) / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.roundRect?.(pillX, 226, pillW, 32, 16) ?? ctx.rect(pillX, 226, pillW, 32);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 160, 242);

    let blob = await new Promise(resolve => c.toBlob(resolve, 'image/webp', 0.85));
    if (!blob) blob = await new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.88));
    return blob;
  }

  // --- Metadata / Date Extraction ---
  function nameDate(s) {
    if (!s) return 0;
    const m = s.match(
      /(?<!\d)((?:19|20)\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:(?!\d)\D{0,4}([01]\d|2[0-3])[-_.h]?([0-5]\d)[-_.m]?([0-5]\d))?/
    );
    if (!m) return 0;
    const d = new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 12), +(m[5] || 0), +(m[6] || 0));
    if (d.getDate() === +m[3] && d.getTime() <= Date.now()) return d.getTime();
    return 0;
  }

  async function readExif(blob) {
    if (!blob) return { date: 0 };
    try {
      const buf = await blob.slice(0, 131072).arrayBuffer();
      const v = new DataView(buf);
      if (v.byteLength < 12 || v.getUint16(0) !== 0xffd8) return { date: 0 };

      let o = 2;
      while (o + 4 < v.byteLength) {
        const marker = v.getUint16(o);
        o += 2;
        if (marker === 0xffe1 && o + 6 < v.byteLength && v.getUint32(o + 2) === 0x45786966) {
          const tiff = o + 8;
          if (tiff + 8 > v.byteLength) return { date: 0 };
          const le = v.getUint16(tiff) === 0x4949;

          const readStr = (off, len) => {
            let s = '';
            for (let i = 0; i < len && off + i < v.byteLength; i++) {
              const c = v.getUint8(off + i);
              if (!c) break;
              s += String.fromCharCode(c);
            }
            return s;
          };

          const findDate = dir => {
            if (dir < 0 || dir + 2 > v.byteLength) return 0;
            const count = v.getUint16(dir, le);
            let subIfd = 0;
            let fallback = 0;
            for (let i = 0; i < count; i++) {
              const entry = dir + 2 + i * 12;
              if (entry + 12 > v.byteLength) break;
              const tag = v.getUint16(entry, le);
              if (tag === 0x8769) {
                subIfd = tiff + v.getUint32(entry + 8, le);
              } else if (tag === 0x9003 || tag === 0x9004 || tag === 0x0132) {
                const raw = readStr(tiff + v.getUint32(entry + 8, le), 19);
                const t = Date.parse(raw.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
                if (validDate(t) && t <= Date.now()) {
                  if (tag === 0x9003) return t;
                  if (!fallback) fallback = t;
                }
              }
            }
            return (subIfd ? findDate(subIfd) : 0) || fallback;
          };

          const ifd0 = tiff + v.getUint32(tiff + 4, le);
          return { date: findDate(ifd0) };
        }
        if ((marker & 0xff00) !== 0xff00 || marker === 0xffda || marker === 0xffd9) break;
        const segLen = v.getUint16(o);
        if (segLen < 2) break;
        o += segLen;
      }
    } catch {}
    return { date: 0 };
  }

  async function videoDate(b) {
    if (!b) return 0;
    try {
      const slices = [b.slice(0, 1 << 20), b.slice(Math.max(0, b.size - (1 << 20)))];
      for (const part of slices) {
        const v = new DataView(await part.arrayBuffer());
        for (let i = 0; i + 20 < v.byteLength; i++) {
          if (v.getUint32(i) !== 0x6d766864) continue;
          const ver = v.getUint8(i + 4);
          if (
            (ver !== 0 && ver !== 1) ||
            v.getUint8(i + 5) !== 0 ||
            v.getUint8(i + 6) !== 0 ||
            v.getUint8(i + 7) !== 0
          ) {
            continue;
          }
          if (ver === 1 && i + 16 > v.byteLength) continue;
          const s = ver === 1 ? Number(v.getBigUint64(i + 8)) : v.getUint32(i + 8);
          const t = (s - 2082844800) * 1000;
          if (t > 0 && t <= Date.now()) return t;
        }
      }
    } catch {}
    return 0;
  }

  async function dates() {
    // Pause background scanning while viewing media or importing to avoid lag
    if (dating || cur >= 0 || importing) return;
    dating = true;
    let changed = false;
    let n = 0;
    try {
      for (const p of all.filter(item => !item.dv)) {
        if (cur >= 0 || importing) break;
        if (p.from !== 'you') {
          const blob = await getMediaBlob(p);
          const isVideo = p.type.startsWith('video');
          const real = isVideo ? await videoDate(blob) : (await readExif(blob)).date;
          const named = real ? 0 : nameDate(p.name);
          p.date = real || named || p.origModified || blob?.lastModified || p.date || Date.now();
          p.from = real
            ? isVideo
              ? 'video data'
              : 'camera data'
            : named
            ? 'file name'
            : 'file date (may be wrong)';
          changed = true;
        }
        p.dv = 1;
        await saveMeta(p);
        if (++n % 10 === 0) await new Promise(requestAnimationFrame);
      }
    } finally {
      dating = false;
    }
    if (changed && cur < 0) refresh();
  }

  // --- Database (v2 Split Metadata & Blobs for Instant Multi-Delete & Low RAM) ---
  async function migrateV1IfNeeded() {
    const metaCount = await req(store('meta').count());
    const origCount = await req(store('originals').count());
    if (origCount === 0 || metaCount >= origCount) return;

    // Stream through originals via cursor so RAM stays low even with GBs of video
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['originals', 'meta'], 'readwrite');
      const origStore = tx.objectStore('originals');
      const metaStore = tx.objectStore('meta');
      const cursorReq = origStore.openCursor();

      cursorReq.onsuccess = e => {
        const cursor = e.target.result;
        if (!cursor) return;
        const val = cursor.value;
        if (val && (val.name !== undefined || val.date !== undefined)) {
          const metaObj = toMeta(val);
          if (metaObj.hidden === undefined) metaObj.hidden = false;
          if (!Array.isArray(metaObj.albums)) metaObj.albums = [];
          metaStore.put(metaObj);
          origStore.put({ id: val.id, blob: val.blob, out: val.out, view: val.view });
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function init() {
    injectStyles();
    const o = indexedDB.open('photos', 2);
    o.onupgradeneeded = () => {
      const d = o.result;
      ['originals', 'thumbnails', 'meta'].forEach(s => {
        if (!d.objectStoreNames.contains(s)) {
          d.createObjectStore(s, { keyPath: 'id' });
        }
      });
    };
    db = await req(o);
    await migrateV1IfNeeded();
    all = await req(store('meta').getAll());

    const expired = all.filter(x => x.deletedAt && Date.now() - x.deletedAt > 30 * DAY);
    if (expired.length) await destroyBatch(expired);

    navigator.storage?.persist?.();
    refresh();
  }

  async function destroyBatch(items) {
    if (!items.length) return;
    const ids = new Set(items.map(p => p.id));
    const tx = db.transaction(['meta', 'originals', 'thumbnails'], 'readwrite');
    const mStore = tx.objectStore('meta');
    const oStore = tx.objectStore('originals');
    const tStore = tx.objectStore('thumbnails');

    for (const id of ids) {
      mStore.delete(id);
      oStore.delete(id);
      tStore.delete(id);
      const cachedUrl = urls.get(id);
      if (cachedUrl) {
        URL.revokeObjectURL(cachedUrl);
        urls.delete(id);
      }
      checkedThumbs.delete(id);
    }
    await txDone(tx);
    all = all.filter(x => !ids.has(x.id));
  }

  // --- Fast Thumbnail Extraction with Video Icon Fallback (No Black Screens, No 1-Min Hang) ---
  async function thumb(file) {
    let src, w, h, url;
    let dur = 0;

    if (file.type.startsWith('video')) {
      const extLabel = fileExt(file);
      try {
        src = document.createElement('video');
        url = URL.createObjectURL(file);
        src.muted = true;
        src.playsInline = true;
        src.preload = 'metadata';
        src.src = url;

        const waitEvent = (ev, ms) =>
          new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              cleanup();
              reject(new Error('timeout'));
            }, ms);
            const ok = () => {
              cleanup();
              resolve();
            };
            const fail = e => {
              cleanup();
              reject(e);
            };
            const cleanup = () => {
              clearTimeout(timer);
              src.removeEventListener(ev, ok);
              src.removeEventListener('error', fail);
            };
            src.addEventListener(ev, ok, { once: true });
            src.addEventListener('error', fail, { once: true });
          });

        // Fast 2.5s metadata timeout (prevents 8 videos taking 64+ seconds!)
        const metaPromise = waitEvent('loadedmetadata', 2500);
        src.load();
        await metaPromise;

        w = src.videoWidth || 320;
        h = src.videoHeight || 180;
        dur = Number.isFinite(src.duration) ? Math.round(src.duration) : 0;

        // If browser can't decode video track (width=0, e.g. HEVC/MKV), immediately draw crisp video icon
        if (!src.videoWidth || !src.videoHeight) {
          const iconBlob = await makeVideoIconBlob(extLabel, dur);
          return { blob: iconBlob, w: 320, h: 320, dur, isIcon: true };
        }

        const c = document.createElement('canvas');
        c.width = 320;
        c.height = Math.max(1, Math.round((320 * h) / Math.max(1, w)));
        const ctx = c.getContext('2d', { willReadFrequently: true });

        const captureAt = async timeSec => {
          const seekPromise = waitEvent('seeked', 1800);
          src.currentTime = timeSec;
          await seekPromise;
          ctx.drawImage(src, 0, 0, c.width, c.height);
          return !isCanvasBlack(ctx, c.width, c.height);
        };

        // Seek past black frame 0 to 15% (clamped 0.25s..2.5s)
        const t1 = dur > 0 ? Math.min(2.5, Math.max(0.25, dur * 0.15)) : 0.2;
        let hasFrame = await captureAt(t1).catch(() => false);

        // If still black, try 45% of duration once
        if (!hasFrame && dur > 2) {
          hasFrame = await captureAt(dur * 0.45).catch(() => false);
        }

        if (!hasFrame) {
          const iconBlob = await makeVideoIconBlob(extLabel, dur);
          return { blob: iconBlob, w, h, dur, isIcon: true };
        }

        let blob = await new Promise(resolve => c.toBlob(resolve, 'image/webp', 0.78));
        if (!blob) blob = await new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.82));
        return { blob, w, h, dur, isIcon: false };
      } catch {
        // Fallback to clean video icon poster instead of failing import or black screen
        const iconBlob = await makeVideoIconBlob(extLabel, dur);
        return { blob: iconBlob, w: 320, h: 180, dur, isIcon: true };
      } finally {
        if (url) {
          if (src) {
            src.pause?.();
            src.removeAttribute('src');
            src.load();
          }
          URL.revokeObjectURL(url);
        }
      }
    }

    // Image thumbnail
    try {
      src = await createImageBitmap(file);
      w = src.width || 320;
      h = src.height || 320;
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = Math.max(1, Math.round((320 * h) / Math.max(1, w)));
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      let blob = await new Promise(resolve => c.toBlob(resolve, 'image/webp', 0.78));
      if (!blob) blob = await new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.82));
      return { blob, w, h, dur: 0, isIcon: false };
    } finally {
      src?.close?.();
    }
  }

  // --- Folder-Aware & Deduplicated Import ---
  async function add(files) {
    const mediaFiles = files.filter(
      f =>
        /^(image|video)\//.test(f.type) ||
        /\.(mp4|m4v|mov|webm|mkv|avi|3gp|ogv|flv|wmv|jpg|jpeg|png|webp|gif|heic|avif)$/i.test(
          f.name
        )
    );
    if (!mediaFiles.length) return;

    if (importing) {
      alert('An import is already in progress. Please wait a moment.');
      return;
    }

    importing = true;
    const targetHidden = folder === 'hid';
    const targetFav = folder === 'fav';
    const targetAlbum = folder && folder.startsWith('a:') ? folder.slice(2) : null;

    // Fingerprint existing non-deleted items in the same scope to stop double imports
    const existingKeys = new Set(
      all
        .filter(p => !p.deletedAt && Boolean(p.hidden) === targetHidden)
        .map(p => `${p.name}|${p.size}|${p.origModified || p.date}`)
    );

    let n = 0;
    let addedCount = 0;
    let skippedDupes = 0;
    let bad = 0;

    try {
      for (const f of mediaFiles) {
        n++;
        const inferredType =
          f.type ||
          (/\.(mp4|m4v|mov|webm|mkv|avi|3gp|ogv|flv|wmv)$/i.test(f.name)
            ? 'video/mp4'
            : 'image/jpeg');
        const key = `${f.name}|${f.size}|${f.lastModified || 0}`;
        if (existingKeys.has(key)) {
          skippedDupes++;
          continue;
        }
        existingKeys.add(key);

        if ($('#sub')) {
          $('#sub').textContent = `Importing ${n} of ${mediaFiles.length}...`;
        }

        try {
          const normalizedFile =
            f.type ? f : new File([f], f.name, { type: inferredType, lastModified: f.lastModified });
          const t = await thumb(normalizedFile);
          const id = crypto.randomUUID();
          const metaObj = {
            id,
            name: f.name,
            type: inferredType,
            size: f.size,
            date: f.lastModified || Date.now(),
            origModified: f.lastModified || 0,
            w: t.w,
            h: t.h,
            dur: t.dur || 0,
            albums: targetAlbum ? [targetAlbum] : [],
            fav: targetFav,
            hidden: targetHidden,
            deletedAt: 0,
            caption: '',
            tags: '',
          };

          const tx = db.transaction(['meta', 'originals', 'thumbnails'], 'readwrite');
          tx.objectStore('meta').put(metaObj);
          tx.objectStore('originals').put({ id, blob: normalizedFile });
          tx.objectStore('thumbnails').put({ id, blob: t.blob });
          await txDone(tx);

          all.push(metaObj);
          addedCount++;

          // Incremental UI update every 3 files so user sees progress immediately
          if (addedCount % 3 === 0) {
            refresh();
            await new Promise(requestAnimationFrame);
          }
        } catch {
          bad++;
        }
      }
    } finally {
      importing = false;
    }

    refresh();
    dates();

    if (bad || skippedDupes) {
      const msgs = [];
      if (skippedDupes) msgs.push(`${skippedDupes} duplicate file(s) skipped.`);
      if (bad) msgs.push(`${bad} file(s) could not be imported (unsupported or storage full).`);
      alert(msgs.join('\n'));
    }
  }

  // --- Collections Navigation & Covers ---
  function go(k) {
    if (k === 'hid' && !unlocked) {
      unlocked = true;
    }
    folder = k;
    if ($('#scroll')) $('#scroll').scrollTop = 0;
    refresh();
  }

  function cover(btn, k, items) {
    if (!items.length || (k === 'hid' && !unlocked)) return;
    const latest = items.reduce((a, b) => (b.date > a.date ? b : a));
    const img = new Image();
    img.decoding = 'async';
    btn.prepend(img);
    show(img, latest.id, latest);
  }

  function getMemories(live) {
    const now = new Date();
    const m = now.getMonth();
    const d = now.getDate();
    const y = now.getFullYear();

    const onThisDay = live.filter(p => {
      const pd = new Date(p.date);
      if (pd.getFullYear() >= y) return false;
      const cmp = new Date(y, pd.getMonth(), pd.getDate());
      return Math.abs(cmp - new Date(y, m, d)) <= 3 * DAY;
    });
    if (onThisDay.length) return onThisDay;

    const favs = live.filter(p => p.fav);
    return favs.length ? favs : live.slice(0, 30);
  }

  // --- Rendering & Virtual Grid ---
  function refresh() {
    const q = ($('#q')?.value || '').toLowerCase().trim();

    if (tab === 'mem' && !folder) {
      const live = all.filter(p => !p.deletedAt && !p.hidden).sort((a, b) => b.date - a.date);
      list = getMemories(live);
    } else {
      list = all.filter(p =>
        folder === 'bin'
          ? p.deletedAt && (!p.hidden || unlocked)
          : !p.deletedAt &&
            (folder === 'hid'
              ? p.hidden
              : !p.hidden &&
                (folder === 'fav'
                  ? p.fav
                  : folder === 'vid'
                  ? p.type.startsWith('video')
                  : folder
                  ? (p.albums || []).includes(folder.slice(2))
                  : true))
      );
    }

    if (tab === 'find' && q) {
      list = list.filter(p =>
        [
          p.name,
          p.caption,
          p.tags,
          (p.albums || []).join(' '),
          month(p.date),
          new Date(p.date).toDateString(),
          p.type,
          p.fav ? 'favorite' : '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }

    list.sort((a, b) => b.date - a.date);

    const menu = tab === 'col' && !folder;
    if ($('#cards')) $('#cards').replaceChildren();

    if (menu && $('#cards')) {
      const live = all.filter(p => !p.deletedAt && !p.hidden);
      const albumNames = [...new Set(live.flatMap(p => p.albums || []))];
      const sections = [
        ['fav', 'Favorites', live.filter(p => p.fav)],
        ['vid', 'Videos', live.filter(p => p.type.startsWith('video'))],
        ...albumNames.map(a => ['a:' + a, a, live.filter(p => (p.albums || []).includes(a))]),
        ['hid', 'Hidden', all.filter(p => p.hidden && !p.deletedAt)],
        ['bin', 'Recently Deleted', all.filter(p => p.deletedAt && (!p.hidden || unlocked))],
      ];

      sections.forEach(([k, label, items]) => {
        const b = el('button');
        const n = el('span', label);
        const c = el('small', String(items.length));
        b.append(n, c);
        b.onclick = () => go(k);
        cover(b, k, items);
        $('#cards').append(b);
      });
    }

    if ($('#title')) {
      $('#title').textContent = folder
        ? folder.startsWith('a:')
          ? folder.slice(2)
          : { fav: 'Favorites', vid: 'Videos', hid: 'Hidden', bin: 'Recently Deleted' }[folder]
        : { lib: 'Library', col: 'Collections', find: 'Search', mem: 'Memories' }[tab];
    }

    // Keep Select/Cancel pill always in sync!
    if ($('#sel')) $('#sel').textContent = selecting ? 'Cancel' : 'Select';

    if ($('#sub') && !importing) {
      $('#sub').textContent = selecting
        ? `${picked.size} selected`
        : `${list.length} item${list.length === 1 ? '' : 's'}${
            list.length ? `, ${month(list.at(-1).date)} to ${month(list[0].date)}` : ''
          }`;
    }

    if ($('#empty')) {
      $('#empty').hidden = menu || list.length > 0;
      $('#empty').textContent = all.length
        ? folder === 'hid'
          ? 'No hidden photos or videos yet. Tap + to import directly here or hide from Library.'
          : 'Nothing here yet.'
        : 'Tap Import or drop files here to add photos and videos.';
    }

    if ($('#back')) $('#back').hidden = !folder;
    if ($('#q')) $('#q').hidden = tab !== 'find';
    if ($('#seg')) $('#seg').hidden = tab !== 'lib' || selecting;
    if ($('#tabs')) $('#tabs').hidden = selecting;
    if ($('#batch')) $('#batch').hidden = !selecting;

    const delBtn = $('[data-a=del]') || $('[data-a=delete]');
    if (delBtn) delBtn.textContent = folder === 'bin' ? 'Delete forever' : 'Delete';

    const hideBtn = $('[data-a=hide]') || $('[data-a=hid]');
    if (hideBtn) hideBtn.textContent = folder === 'hid' ? 'Unhide' : 'Hide';

    layout(menu);

    if (db && !importing && cur < 0 && all.some(p => !p.dv)) {
      dates();
    }
  }

  function layout(menu) {
    if (!$('#scroll') || !$('#grid')) return;
    const width = $('#scroll').clientWidth;
    const size = Math.max(1, (width - (cols - 1) * 2) / cols);
    rows = [];
    let y = 0;
    let key = '';
    let row = null;

    for (const p of menu ? [] : list) {
      const d = new Date(p.date);
      const k =
        tab !== 'lib' || group === 'a'
          ? ''
          : group === 'y'
          ? String(d.getFullYear())
          : group === 'm'
          ? month(d)
          : d.toDateString();

      if (k !== key) {
        key = k;
        rows.push({ y, h: 48, head: k });
        y += 48;
        row = null;
      }
      if (!row || row.items.length === cols) {
        row = { y, h: size + 2, size, items: [] };
        rows.push(row);
        y += row.h;
      }
      row.items.push(p);
    }

    $('#grid').style.height = y + 'px';
    els.forEach(e => e.remove());
    els.clear();
    draw();
  }

  // Repair legacy all-black video thumbnails automatically on display
  async function repairBlackVideoThumb(img, p) {
    if (!p || !p.type.startsWith('video') || checkedThumbs.has(p.id)) return;
    checkedThumbs.add(p.id);
    try {
      const probe = document.createElement('canvas');
      probe.width = 24;
      probe.height = 24;
      const ctx = probe.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 24, 24);
      if (isCanvasBlack(ctx, 24, 24)) {
        const iconBlob = await makeVideoIconBlob(fileExt(p), p.dur || 0);
        await req(store('thumbnails', 'readwrite').put({ id: p.id, blob: iconBlob }));
        const oldUrl = urls.get(p.id);
        const newUrl = URL.createObjectURL(iconBlob);
        urls.set(p.id, newUrl);
        img.src = newUrl;
        if (oldUrl) URL.revokeObjectURL(oldUrl);
      }
    } catch {}
  }

  async function show(img, id, itemRef) {
    let u = urls.get(id);
    if (!u) {
      const t = await req(store('thumbnails').get(id));
      if (!t || !t.blob) {
        const p = itemRef || all.find(x => x.id === id);
        if (p && p.type.startsWith('video')) {
          const iconBlob = await makeVideoIconBlob(fileExt(p), p.dur || 0);
          await req(store('thumbnails', 'readwrite').put({ id, blob: iconBlob }));
          u = URL.createObjectURL(iconBlob);
        } else {
          return;
        }
      } else {
        u = urls.get(id) || URL.createObjectURL(t.blob);
      }
    }
    urls.delete(id);
    urls.set(id, u);

    const p = itemRef || all.find(x => x.id === id);
    if (p && p.type.startsWith('video') && !checkedThumbs.has(id)) {
      img.onload = () => repairBlackVideoThumb(img, p);
    }
    img.src = u;

    if (urls.size > 250) {
      for (const [k, v] of urls) {
        if (urls.size <= 200) break;
        if (!document.querySelector(`[data-id="${k}"]`)) {
          URL.revokeObjectURL(v);
          urls.delete(k);
        }
      }
    }
  }

  function draw() {
    if (!rows.length || !$('#grid') || !$('#scroll')) return;
    const g = $('#grid');
    const top = $('#scroll').scrollTop - g.offsetTop;
    const bottom = top + $('#scroll').clientHeight;

    let a = 0;
    let z = rows.length;
    while (a < z) {
      const m = (a + z) >> 1;
      rows[m].y + rows[m].h < top ? (a = m + 1) : (z = m);
    }

    const keep = new Set();
    for (let i = Math.max(0, a - 2), extra = 0; i < rows.length && extra <= 2; i++) {
      const r = rows[i];
      if (r.y > bottom) extra++;
      keep.add(i);
      if (els.has(i)) continue;

      const rowEl = el('div');
      rowEl.className = 'row';
      rowEl.style.cssText = `transform:translateY(${r.y}px);height:${r.h}px`;

      if (r.head) {
        rowEl.append(el('h2', r.head));
      } else {
        for (const p of r.items) {
          const t = el('div');
          const img = new Image();
          img.decoding = 'async';
          t.className = 'tile' + (picked.has(p.id) ? ' on' : '');
          t.dataset.id = p.id;
          t.style.cssText = `width:${r.size}px;height:${r.size}px`;
          t.append(img);

          const isVid = p.type.startsWith('video');
          const parts = [];
          if (isVid) parts.push(p.dur ? `▶ ${formatDuration(p.dur)}` : '▶');
          if (p.fav) parts.push('♥');
          if (p.deletedAt) {
            parts.push(Math.max(1, 30 - Math.floor((Date.now() - p.deletedAt) / DAY)) + 'd');
          }
          if (parts.length) t.append(el('b', parts.join(' ')));

          rowEl.append(t);
          show(img, p.id, p);
        }
      }
      els.set(i, rowEl);
      g.append(rowEl);
    }

    els.forEach((node, i) => {
      if (!keep.has(i)) {
        node.remove();
        els.delete(i);
      }
    });
  }

  let tick;
  on('#scroll', 'onscroll', () => {
    tick ??= requestAnimationFrame(() => {
      tick = null;
      draw();
    });
  });
  addEventListener('resize', () => layout(tab === 'col' && !folder));

  // --- Grid Selection & Pinch Density ---
  let hold;
  let held = false;
  let start;
  let pinch = 0;

  function toggle(t) {
    const id = t.dataset.id;
    picked.delete(id) || picked.add(id);
    t.classList.toggle('on', picked.has(id));
    if ($('#sub')) $('#sub').textContent = `${picked.size} selected`;
  }

  on('#grid', 'onpointerdown', e => {
    const t = e.target.closest('.tile');
    held = false;
    start = [e.clientX, e.clientY];
    if (t) {
      hold = setTimeout(() => {
        held = true;
        if (!selecting) {
          selecting = true;
          refresh();
        }
        const tile = $(`[data-id="${t.dataset.id}"]`);
        if (tile) toggle(tile);
      }, 450);
    }
  });

  on('#grid', 'onpointermove', e => {
    if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 8) {
      clearTimeout(hold);
    }
  });

  on('#grid', 'onpointerup', () => clearTimeout(hold));
  on('#grid', 'onpointercancel', () => clearTimeout(hold));

  on('#grid', 'onclick', e => {
    const t = e.target.closest('.tile');
    if (held) {
      held = false;
      return;
    }
    if (!t) return;
    selecting ? toggle(t) : openViewer(list.findIndex(p => p.id === t.dataset.id), t);
  });

  const density = d => {
    const s = [1, 3, 5];
    cols = s[Math.max(0, Math.min(2, s.indexOf(cols) + d))];
    layout(tab === 'col' && !folder);
  };

  const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  on('#scroll', 'ontouchstart', e => {
    if (e.touches.length === 2) {
      pinch = gap(e.touches);
      clearTimeout(hold);
    }
  });

  on('#scroll', 'ontouchmove', e => {
    if (pinch && e.touches.length === 2) {
      const r = gap(e.touches) / Math.max(1, pinch);
      if (r > 1.3 || r < 0.75) {
        density(r > 1 ? -1 : 1);
        pinch = 0;
      }
    }
  });

  on('#zoom', 'onclick', () => {
    cols = cols === 5 ? 1 : cols + 2;
    layout(tab === 'col' && !folder);
  });

  on('#shape', 'onclick', e => {
    e.target.textContent = $('#grid').classList.toggle('fit') ? 'Square' : 'Fit';
  });

  // --- Fullscreen Viewer + VLC-Style Video Player ---
  let full = null;
  let scale = 1;
  let px = 0;
  let py = 0;
  let activeVideoCleanup = null;

  const stage = $('#stage');
  const move = () => {
    if (stage?.firstChild && !stage.firstChild.classList?.contains('vlc-wrap')) {
      stage.firstChild.style.transform = `translate(${px}px,${py}px) scale(${scale})`;
    }
  };

  // Date editor field inside info sheet
  let dateField = null;
  if ($('#sheet')) {
    dateField = el('input');
    dateField.type = 'datetime-local';
    const dateLabel = el('label', 'Date taken (change it if wrong)');
    dateLabel.append(dateField);
    $('#sheet').append(dateLabel);
  }

  function buildVlcPlayer(p, objectUrl) {
    const wrap = el('div');
    wrap.className = 'vlc-wrap';

    const video = document.createElement('video');
    video.className = 'vlc-video';
    video.src = objectUrl;
    video.playsInline = true;
    video.preload = 'auto';

    const centerPop = el('div');
    centerPop.className = 'vlc-center-pop';

    const rippleLeft = el('div');
    rippleLeft.className = 'vlc-ripple left';
    rippleLeft.innerHTML = '<span>⏪</span><span>-10s</span>';

    const rippleRight = el('div');
    rippleRight.className = 'vlc-ripple right';
    rippleRight.innerHTML = '<span>⏩</span><span>+10s</span>';

    const hud = el('div');
    hud.className = 'vlc-hud';
    const hudText = el('span');
    const meter = el('div');
    meter.className = 'vlc-meter';
    const meterFill = el('i');
    meter.append(meterFill);
    hud.append(hudText, meter);

    // Controls Bar
    const controls = el('div');
    controls.className = 'vlc-controls';

    const seekRow = el('div');
    seekRow.className = 'vlc-seek-row';
    const curTimeEl = el('span', '0:00');
    const seekInput = el('input');
    seekInput.type = 'range';
    seekInput.className = 'vlc-seek';
    seekInput.min = '0';
    seekInput.max = '100';
    seekInput.step = '0.1';
    seekInput.value = '0';
    const durTimeEl = el('span', formatDuration(p.dur) || '0:00');
    seekRow.append(curTimeEl, seekInput, durTimeEl);

    const btnRow = el('div');
    btnRow.className = 'vlc-btn-row';

    const back10Btn = el('button', '-10s');
    back10Btn.className = 'vlc-btn';

    const playBtn = el('button', '▶');
    playBtn.className = 'vlc-btn primary';

    const fwd10Btn = el('button', '+10s');
    fwd10Btn.className = 'vlc-btn';

    const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
    let speedIdx = 2;
    const speedBtn = el('button', '1×');
    speedBtn.className = 'vlc-btn';

    const aspects = [
      ['Fit', ''],
      ['Fill', 'fit-fill'],
      ['16:9', 'fit-16-9'],
      ['4:3', 'fit-4-3'],
    ];
    let aspectIdx = 0;
    const aspectBtn = el('button', 'Fit');
    aspectBtn.className = 'vlc-btn';

    const loopBtn = el('button', 'Loop');
    loopBtn.className = 'vlc-btn';

    const muteBtn = el('button', '🔊');
    muteBtn.className = 'vlc-btn';

    const lockBtn = el('button', '🔒');
    lockBtn.className = 'vlc-btn';

    const pipBtn = el('button', 'PiP');
    pipBtn.className = 'vlc-btn';
    if (!document.pictureInPictureEnabled) pipBtn.hidden = true;

    btnRow.append(back10Btn, playBtn, fwd10Btn, speedBtn, aspectBtn, loopBtn, muteBtn, pipBtn, lockBtn);
    controls.append(seekRow, btnRow);

    const unlockFab = el('button', '🔓 Unlock');
    unlockFab.className = 'vlc-unlock-fab';
    unlockFab.hidden = true;

    wrap.append(video, centerPop, rippleLeft, rippleRight, hud, controls, unlockFab);

    // State & Timers
    let brightness = 1;
    let locked = false;
    let controlsVisible = true;
    let hideTimer = null;
    let hudTimer = null;
    let popTimer = null;
    let rippleTimer = null;
    let seekingSlider = false;

    const showHud = (text, pct = null) => {
      hudText.textContent = text;
      if (pct === null) {
        meter.hidden = true;
      } else {
        meter.hidden = false;
        meterFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      }
      hud.classList.add('show');
      clearTimeout(hudTimer);
      hudTimer = setTimeout(() => hud.classList.remove('show'), 900);
    };

    const flashPop = icon => {
      centerPop.textContent = icon;
      centerPop.classList.add('show');
      clearTimeout(popTimer);
      popTimer = setTimeout(() => centerPop.classList.remove('show'), 450);
    };

    const flashRipple = dir => {
      const target = dir < 0 ? rippleLeft : rippleRight;
      target.classList.add('show');
      clearTimeout(rippleTimer);
      rippleTimer = setTimeout(() => {
        rippleLeft.classList.remove('show');
        rippleRight.classList.remove('show');
      }, 420);
    };

    const scheduleAutoHide = () => {
      clearTimeout(hideTimer);
      if (!video.paused && !locked) {
        hideTimer = setTimeout(() => {
          controlsVisible = false;
          controls.classList.add('hide');
        }, 3000);
      }
    };

    const setControlsVisible = vis => {
      controlsVisible = vis;
      controls.classList.toggle('hide', !vis || locked);
      if (vis) scheduleAutoHide();
    };

    const togglePlay = () => {
      if (video.paused) {
        video.play().catch(() => {});
        flashPop('▶');
      } else {
        video.pause();
        flashPop('❚❚');
      }
    };

    const seekBy = delta => {
      if (!Number.isFinite(video.duration)) return;
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
      flashRipple(delta);
      showHud(`${delta > 0 ? '+' : ''}${delta}s • ${formatDuration(video.currentTime)}`);
    };

    // Button Handlers
    playBtn.onclick = e => {
      e.stopPropagation();
      togglePlay();
    };
    back10Btn.onclick = e => {
      e.stopPropagation();
      seekBy(-10);
    };
    fwd10Btn.onclick = e => {
      e.stopPropagation();
      seekBy(10);
    };
    speedBtn.onclick = e => {
      e.stopPropagation();
      speedIdx = (speedIdx + 1) % speeds.length;
      const spd = speeds[speedIdx];
      video.playbackRate = spd;
      speedBtn.textContent = `${spd}×`;
      speedBtn.classList.toggle('active', spd !== 1);
      showHud(`Speed ${spd}×`);
    };
    aspectBtn.onclick = e => {
      e.stopPropagation();
      aspectIdx = (aspectIdx + 1) % aspects.length;
      const [label, cls] = aspects[aspectIdx];
      video.className = `vlc-video ${cls}`.trim();
      aspectBtn.textContent = label;
      aspectBtn.classList.toggle('active', aspectIdx !== 0);
      showHud(`Aspect: ${label}`);
    };
    loopBtn.onclick = e => {
      e.stopPropagation();
      video.loop = !video.loop;
      loopBtn.classList.toggle('active', video.loop);
      showHud(video.loop ? 'Loop On' : 'Loop Off');
    };
    muteBtn.onclick = e => {
      e.stopPropagation();
      video.muted = !video.muted;
      muteBtn.textContent = video.muted ? '🔇' : '🔊';
      showHud(video.muted ? 'Muted' : `Volume ${Math.round(video.volume * 100)}%`, video.muted ? 0 : video.volume * 100);
    };
    pipBtn.onclick = async e => {
      e.stopPropagation();
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await video.requestPictureInPicture();
        }
      } catch {}
    };
    lockBtn.onclick = e => {
      e.stopPropagation();
      locked = true;
      controls.classList.add('hide');
      unlockFab.hidden = false;
      showHud('Screen Locked');
    };
    unlockFab.onclick = e => {
      e.stopPropagation();
      locked = false;
      unlockFab.hidden = true;
      setControlsVisible(true);
      showHud('Screen Unlocked');
    };

    seekInput.oninput = e => {
      e.stopPropagation();
      seekingSlider = true;
      curTimeEl.textContent = formatDuration(Number(seekInput.value));
    };
    seekInput.onchange = e => {
      e.stopPropagation();
      video.currentTime = Number(seekInput.value);
      seekingSlider = false;
      scheduleAutoHide();
    };
    controls.onpointerdown = e => e.stopPropagation();
    controls.onclick = e => e.stopPropagation();

    // Video Events & Unsupported Codec Fallback
    const showUnsupported = reason => {
      if (wrap.querySelector('.vlc-unsupported')) return;
      const box = el('div');
      box.className = 'vlc-unsupported';
      const title = el('h3', `${fileExt(p)} Codec Not Supported in Browser`);
      const desc = el(
        'p',
        reason ||
          'This video uses a format or codec (such as MKV, AVI, or HEVC/AC3) that this browser cannot decode natively.'
      );
      const dlBtn = el('button', 'Download / Open in VLC');
      dlBtn.onclick = e => {
        e.stopPropagation();
        download(p);
      };
      box.append(title, desc, dlBtn);
      wrap.append(box);
    };

    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) {
        seekInput.max = String(video.duration);
        durTimeEl.textContent = formatDuration(video.duration);
        const rounded = Math.round(video.duration);
        if (rounded > 0 && p.dur !== rounded) {
          p.dur = rounded;
          saveMeta(p).catch(() => {});
        }
      }
      if (video.videoWidth === 0 && video.videoHeight === 0) {
        showUnsupported('Audio track loaded, but the video codec cannot be rendered by this browser.');
      }
    };

    video.onerror = () => showUnsupported();

    video.onplay = () => {
      playBtn.textContent = '❚❚';
      scheduleAutoHide();
    };
    video.onpause = () => {
      playBtn.textContent = '▶';
      clearTimeout(hideTimer);
      if (!locked) setControlsVisible(true);
    };
    video.ontimeupdate = () => {
      if (!seekingSlider && Number.isFinite(video.currentTime)) {
        seekInput.value = String(video.currentTime);
        curTimeEl.textContent = formatDuration(video.currentTime);
      }
    };

    // VLC Touch / Pointer Gestures (Brightness left, Volume right, Scrub horizontal, Double-tap ±10s)
    let gesture = null;
    let tapTimer = null;
    let lastVlcTap = 0;

    wrap.onpointerdown = e => {
      if (e.target.closest('.vlc-controls, .vlc-unlock-fab, .vlc-unsupported')) return;
      e.stopPropagation();
      wrap.setPointerCapture(e.pointerId);
      const rect = wrap.getBoundingClientRect();
      gesture = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        mode: null,
        side: e.clientX - rect.left < rect.width / 2 ? 'left' : 'right',
        zone: (e.clientX - rect.left) / Math.max(1, rect.width),
        startVol: video.volume,
        startBright: brightness,
        startTime: video.currentTime || 0,
        targetTime: video.currentTime || 0,
        t0: Date.now(),
      };
    };

    wrap.onpointermove = e => {
      if (!gesture || gesture.id !== e.pointerId) return;
      e.stopPropagation();
      if (locked) return;

      const dx = e.clientX - gesture.x0;
      const dy = e.clientY - gesture.y0;

      if (!gesture.mode) {
        if (Math.hypot(dx, dy) < 12) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          gesture.mode = 'seek';
        } else if (dy > 0 && gesture.y0 < 120) {
          gesture.mode = 'dismiss';
        } else {
          gesture.mode = gesture.side === 'left' ? 'brightness' : 'volume';
        }
      }

      if (gesture.mode === 'brightness') {
        brightness = Math.max(0.25, Math.min(1.5, gesture.startBright - dy / 220));
        video.style.filter = `brightness(${brightness.toFixed(2)})`;
        const pct = Math.round(((brightness - 0.25) / 1.25) * 100);
        showHud(`☀️ ${pct}%`, pct);
      } else if (gesture.mode === 'volume') {
        const vol = Math.max(0, Math.min(1, gesture.startVol - dy / 220));
        video.muted = vol === 0;
        video.volume = vol;
        muteBtn.textContent = video.muted ? '🔇' : '🔊';
        const pct = Math.round(vol * 100);
        showHud(`${vol === 0 ? '🔇' : '🔊'} ${pct}%`, pct);
      } else if (gesture.mode === 'seek' && Number.isFinite(video.duration)) {
        const deltaSec = Math.round((dx / Math.max(200, wrap.clientWidth)) * Math.min(120, Math.max(30, video.duration)));
        gesture.targetTime = Math.max(0, Math.min(video.duration, gesture.startTime + deltaSec));
        const sign = deltaSec >= 0 ? '+' : '';
        showHud(`${formatDuration(gesture.targetTime)} (${sign}${deltaSec}s)`);
      } else if (gesture.mode === 'dismiss') {
        stage.style.transform = `translateY(${Math.max(0, dy)}px) scale(${Math.max(0.75, 1 - dy / 1600)})`;
        if ($('#bg')) $('#bg').style.opacity = Math.max(0.2, 1 - dy / 500);
      }
    };

    wrap.onpointerup = wrap.onpointercancel = e => {
      if (!gesture || gesture.id !== e.pointerId) return;
      e.stopPropagation();
      const g = gesture;
      gesture = null;

      if (g.mode === 'dismiss') {
        const dy = e.clientY - g.y0;
        stage.style.transform = '';
        if ($('#bg')) $('#bg').style.opacity = 1;
        if (dy > 110) closeViewer();
        return;
      }

      if (g.mode === 'seek') {
        if (Number.isFinite(g.targetTime)) video.currentTime = g.targetTime;
        scheduleAutoHide();
        return;
      }

      if (g.mode) return;

      // Tap / Double-tap
      if (locked) {
        unlockFab.hidden = false;
        showHud('Locked — tap Unlock');
        return;
      }

      const now = Date.now();
      if (now - lastVlcTap < 280) {
        clearTimeout(tapTimer);
        lastVlcTap = 0;
        if (g.zone < 0.35) seekBy(-10);
        else if (g.zone > 0.65) seekBy(10);
        else togglePlay();
      } else {
        lastVlcTap = now;
        tapTimer = setTimeout(() => {
          setControlsVisible(!controlsVisible);
        }, 260);
      }
    };

    // Start playback cleanly
    video.play().catch(() => {
      // Autoplay blocked -> keep controls visible
      setControlsVisible(true);
    });

    // Proper hardware decoder cleanup to prevent lag when going back!
    const cleanup = () => {
      clearTimeout(hideTimer);
      clearTimeout(hudTimer);
      clearTimeout(popTimer);
      clearTimeout(rippleTimer);
      clearTimeout(tapTimer);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {}
    };

    return { wrap, cleanup };
  }

  function teardownVideo() {
    if (activeVideoCleanup) {
      activeVideoCleanup();
      activeVideoCleanup = null;
    }
    const v = stage?.querySelector('video');
    if (v) {
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {}
    }
  }

  async function openViewer(i, from) {
    if (i < 0 || !list[i]) return closeViewer();
    const requestToken = Symbol('open');
    openViewer._token = requestToken;

    teardownVideo();
    cur = i;
    const p = list[i];
    const isVideo = p.type.startsWith('video');

    const blob = await getMediaBlob(p);
    if (openViewer._token !== requestToken) return;
    if (!blob) {
      alert('Media file could not be loaded from storage.');
      return closeViewer();
    }

    if (full) URL.revokeObjectURL(full);
    full = URL.createObjectURL(blob);

    if (isVideo) {
      const { wrap, cleanup } = buildVlcPlayer(p, full);
      activeVideoCleanup = cleanup;
      stage.replaceChildren(wrap);
    } else {
      const m = document.createElement('img');
      m.src = full;
      m.draggable = false;
      stage.replaceChildren(m);
    }

    stage.style.transform = '';
    scale = 1;
    px = 0;
    py = 0;

    if ($('#view')) $('#view').hidden = false;
    if ($('#bg')) $('#bg').style.opacity = 1;

    const d = new Date(validDate(p.date) ? p.date : Date.now());
    if ($('#when')) {
      $('#when').textContent = d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    }
    if ($('#vfav')) {
      $('#vfav').textContent = p.fav ? 'Unfavorite' : 'Favorite';
      $('#vfav').hidden = !!p.deletedAt;
    }
    if ($('#vrest')) $('#vrest').hidden = !p.deletedAt;
    if ($('#vdel')) $('#vdel').textContent = p.deletedAt ? 'Delete forever' : 'Delete';

    if (from) {
      const r = from.getBoundingClientRect();
      const s = Math.max(r.width / innerWidth, r.height / innerHeight);
      stage.animate(
        [
          {
            transform: `translate(${r.x + r.width / 2 - innerWidth / 2}px,${
              r.y + r.height / 2 - innerHeight / 2
            }px) scale(${s})`,
            opacity: 0.5,
          },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' }
      );
    }

    info();
  }

  function closeViewer() {
    openViewer._token = null;
    // Release video decoder immediately BEFORE hiding so returning to grid is silky smooth
    teardownVideo();
    if ($('#view')) $('#view').hidden = true;
    if ($('#sheet')) $('#sheet').hidden = true;
    if (stage) {
      stage.replaceChildren();
      stage.style.transform = '';
    }
    if (full) {
      URL.revokeObjectURL(full);
      full = null;
    }
    cur = -1;
    if (db && !importing && all.some(p => !p.dv)) {
      setTimeout(dates, 350);
    }
  }

  function info() {
    const p = list[cur];
    if (!p || !$('#meta')) return;

    const d = new Date(validDate(p.date) ? p.date : Date.now());
    $('#meta').replaceChildren();
    const entries = [
      ['File', p.name || fname(p)],
      ['Type', p.type || 'unknown'],
      ['Resolution', `${p.w} × ${p.h}`],
      ['Size', (p.size / 1e6).toFixed(2) + ' MB'],
      ...(p.dur ? [['Duration', formatDuration(p.dur)]] : []),
      ['File date', d.toLocaleString()],
      ['Date from', p.from || 'checking'],
    ];

    for (const [k, v] of entries) {
      $('#meta').append(el('dt', k), el('dd', v));
    }

    if ($('#cap')) $('#cap').value = p.caption || '';
    if ($('#tags')) $('#tags').value = p.tags || '';
    if (dateField) {
      dateField.value = new Date(d.getTime() - d.getTimezoneOffset() * 6e4)
        .toISOString()
        .slice(0, 16);
    }
  }

  on('#cap', 'onchange', e => {
    if (cur < 0 || !list[cur]) return;
    list[cur].caption = e.target.value;
    saveMeta(list[cur]);
  });

  on('#tags', 'onchange', e => {
    if (cur < 0 || !list[cur]) return;
    list[cur].tags = e.target.value;
    saveMeta(list[cur]);
  });

  if (dateField) {
    dateField.onchange = async () => {
      const p = list[cur];
      const t = new Date(dateField.value).getTime();
      if (!p || !validDate(t)) return;
      p.date = t;
      p.from = 'you';
      await saveMeta(p);
      refresh();
      openViewer(list.indexOf(p));
    };
  }

  // --- Image Viewer Gestures (Pinch, Pan, Swipe, Dismiss) ---
  const pts = new Map();
  let g0 = null;
  let lastTap = 0;

  if (stage) {
    stage.onpointerdown = e => {
      const m = stage.firstChild;
      if (!m || m.classList?.contains('vlc-wrap')) return;
      stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, e);
      const a = [...pts.values()];
      g0 = {
        x: e.clientX,
        y: e.clientY,
        px,
        py,
        scale,
        d: a.length > 1 ? Math.max(1, gap(a)) : 1,
        t: Date.now(),
        multi: a.length > 1,
      };
    };

    stage.onpointermove = e => {
      if (!pts.has(e.pointerId) || !g0) return;
      pts.set(e.pointerId, e);
      const a = [...pts.values()];
      const dx = e.clientX - g0.x;
      const dy = e.clientY - g0.y;

      if (a.length > 1) {
        scale = Math.max(1, Math.min(5, (g0.scale * gap(a)) / Math.max(1, g0.d)));
      } else if (scale > 1) {
        px = g0.px + dx;
        py = g0.py + dy;
      } else if (!g0.multi) {
        const down = dy > Math.abs(dx);
        stage.style.transform = down
          ? `translate(${dx}px,${dy}px) scale(${Math.max(0.5, 1 - dy / 2000)})`
          : `translateX(${dx}px)`;
        if ($('#bg')) $('#bg').style.opacity = down ? Math.max(0, 1 - dy / 500) : 1;
        return;
      }

      const mx = (innerWidth * (scale - 1)) / 2;
      const my = (innerHeight * (scale - 1)) / 2;
      px = Math.max(-mx, Math.min(mx, px));
      py = Math.max(-my, Math.min(my, py));
      requestAnimationFrame(move);
    };

    stage.onpointerup = stage.onpointercancel = e => {
      if (!pts.delete(e.pointerId)) return;

      if (pts.size === 1) {
        const [rem] = pts.values();
        g0 = {
          x: rem.clientX,
          y: rem.clientY,
          px,
          py,
          scale,
          d: 1,
          t: Date.now(),
          multi: true,
        };
        return;
      }

      if (!g0 || pts.size || g0.multi || e.type === 'pointercancel') {
        if (!pts.size && scale === 1) {
          stage.style.transform = '';
          if ($('#bg')) $('#bg').style.opacity = 1;
        }
        return;
      }

      const dx = e.clientX - g0.x;
      const dy = e.clientY - g0.y;
      const fast = Date.now() - g0.t < 250;

      if (Math.hypot(dx, dy) < 8) {
        if (Date.now() - lastTap < 300) {
          scale = scale > 1 ? 1 : 2.5;
          px = 0;
          py = 0;
          move();
        }
        lastTap = Date.now();
        return;
      }

      if (scale > 1) return;

      stage.style.transform = '';
      if ($('#bg')) $('#bg').style.opacity = 1;

      if (dy > Math.abs(dx) && dy > 120) {
        closeViewer();
      } else if (-dy > Math.abs(dx) && dy < -80) {
        if ($('#sheet')) $('#sheet').hidden = false;
      } else if (Math.abs(dx) > (fast ? 30 : innerWidth / 3)) {
        step(dx < 0 ? 1 : -1);
      }
    };
  }

  function step(d) {
    if (!list[cur + d]) return;
    openViewer(cur + d);
    stage?.animate([{ transform: `translateX(${d * 100}%)` }, { transform: 'none' }], {
      duration: 260,
      easing: 'cubic-bezier(.22,1,.36,1)',
    });
  }

  // --- Batched Actions (Fast Multi-Delete, Hide, Duplicate, Share, Download, Favorite) ---
  async function download(p) {
    const blob = await getMediaBlob(p);
    if (!blob) return;
    const a = document.createElement('a');
    const u = URL.createObjectURL(blob);
    a.href = u;
    a.download = fname(p);
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 30000);
  }

  async function share(items) {
    const files = [];
    for (const p of items) {
      const blob = await getMediaBlob(p);
      if (blob) files.push(new File([blob], fname(p), { type: blob.type || p.type }));
    }
    if (!files.length) return;
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    for (const p of items) await download(p);
  }

  async function remove(items) {
    if (!items.length) return false;
    if (folder === 'bin') {
      if (!confirm(`Permanently delete ${items.length} item(s)?`)) return false;
      await destroyBatch(items);
    } else {
      const now = Date.now();
      for (const p of items) p.deletedAt = now;
      await saveMetaBatch(items);
    }
    return true;
  }

  async function fav(items) {
    const v = items.some(p => !p.fav);
    for (const p of items) p.fav = v;
    await saveMetaBatch(items);
  }

  async function toggleHide(items) {
    const makeHidden = folder !== 'hid';
    for (const p of items) p.hidden = makeHidden;
    await saveMetaBatch(items);
  }

  async function duplicateItems(items) {
    for (const p of items) {
      const orig = await req(store('originals').get(p.id));
      const th = await req(store('thumbnails').get(p.id));
      if (!orig) continue;
      const id = crypto.randomUUID();
      const copyMeta = {
        ...toMeta(p),
        id,
        name: p.name ? p.name.replace(/(\.[^.]+)?$/, ' (copy)$1') : `copy-${id}`,
        albums: [...(p.albums || [])],
      };
      const tx = db.transaction(['meta', 'originals', 'thumbnails'], 'readwrite');
      tx.objectStore('meta').put(copyMeta);
      tx.objectStore('originals').put({ id, blob: orig.blob, out: orig.out, view: orig.view });
      if (th) tx.objectStore('thumbnails').put({ id, blob: th.blob });
      await txDone(tx);
      all.push(copyMeta);
    }
  }

  on('#close', 'onclick', closeViewer);
  on('#info', 'onclick', () => {
    if ($('#sheet')) $('#sheet').hidden = !$('#sheet').hidden;
  });
  on('#vshare', 'onclick', () => cur >= 0 && list[cur] && share([list[cur]]));

  on('#vfav', 'onclick', async () => {
    const p = list[cur];
    if (!p) return;
    await fav([p]);
    refresh();
    const i = list.indexOf(p);
    i < 0 ? closeViewer() : openViewer(i);
  });

  on('#vdel', 'onclick', async () => {
    const i = cur;
    if (i < 0 || !list[i]) return;
    const removed = await remove([list[i]]);
    if (!removed) return;
    refresh();
    openViewer(Math.min(i, list.length - 1));
  });

  on('#vrest', 'onclick', async () => {
    const i = cur;
    const p = list[i];
    if (!p) return;
    p.deletedAt = 0;
    await saveMeta(p);
    refresh();
    openViewer(Math.min(i, list.length - 1));
  });

  const done = () => {
    selecting = false;
    picked.clear();
    refresh();
  };

  on('#sel', 'onclick', () => {
    if (selecting) return done();
    selecting = true;
    refresh();
  });

  // Add "Select all" button to batch bar if not already present
  if ($('#batch') && !$('#batch').querySelector('[data-a="all"]')) {
    const selectAllBtn = el('button', 'Select all');
    selectAllBtn.dataset.a = 'all';
    $('#batch').prepend(selectAllBtn);
  }

  on('#batch', 'onclick', async e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const raw = (btn.dataset.a || btn.textContent || '').trim().toLowerCase();

    if (raw === 'all' || raw === 'select all') {
      const allSelected = list.length > 0 && list.every(p => picked.has(p.id));
      if (allSelected) picked.clear();
      else list.forEach(p => picked.add(p.id));
      refresh();
      return;
    }

    const items = all.filter(p => picked.has(p.id));
    if (!items.length) return alert('Select at least one item first.');

    if (raw === 'share') {
      await share(items);
    } else if (raw === 'save' || raw === 'download') {
      for (const p of items) await download(p);
    } else if (raw === 'fav' || raw === 'favorite' || raw === 'unfavorite') {
      await fav(items);
    } else if (raw === 'hide' || raw === 'hid' || raw === 'unhide') {
      await toggleHide(items);
    } else if (raw === 'dup' || raw === 'duplicate') {
      await duplicateItems(items);
    } else if (raw === 'del' || raw === 'delete' || raw === 'delete forever') {
      const removed = await remove(items);
      if (!removed) return;
    } else if (raw === 'album' || raw === 'add to album') {
      const n = prompt('Album name (new or existing)')?.trim();
      if (!n) return;
      for (const p of items) {
        p.albums ||= [];
        if (!p.albums.includes(n)) p.albums.push(n);
      }
      await saveMetaBatch(items);
    } else {
      return;
    }

    done();
  });

  // --- Tabs, Filters, Search, Import, Keyboard & Theme ---
  on('#tabs', 'onclick', e => {
    const btn = e.target.closest('[data-t]');
    if (!btn) return;
    tab = btn.dataset.t;
    folder = null;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b === btn));
    if ($('#scroll')) $('#scroll').scrollTop = 0;
    refresh();
  });

  on('#seg', 'onclick', e => {
    const btn = e.target.closest('[data-g]');
    if (!btn) return;
    group = btn.dataset.g;
    document.querySelectorAll('#seg button').forEach(b => b.classList.toggle('on', b === btn));
    refresh();
  });

  on('#back', 'onclick', () => {
    folder = null;
    done();
  });

  let typing;
  on('#q', 'oninput', () => {
    clearTimeout(typing);
    typing = setTimeout(refresh, 120);
  });

  on('#file', 'onchange', async e => {
    const selectedFiles = [...(e.target.files || [])];
    e.target.value = '';
    if (selectedFiles.length) await add(selectedFiles);
  });

  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) add([...e.dataTransfer.files]);
  });

  addEventListener('keydown', e => {
    if (
      cur < 0 ||
      !list[cur] ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) ||
      e.target.isContentEditable
    ) {
      return;
    }
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'Escape') closeViewer();
    if (e.key === 'f' && !list[cur].deletedAt) $('#vfav')?.click();
    if (e.key === 'Delete') $('#vdel')?.click();
    if (e.key === ' ') {
      e.preventDefault();
      const v = stage?.querySelector('video');
      v && (v.paused ? v.play() : v.pause());
    }
  });

  const sys = matchMedia('(prefers-color-scheme:dark)');
  let theme;
  try {
    theme = localStorage.theme;
  } catch {}
  const paint = () => {
    document.documentElement.dataset.theme = theme || (sys.matches ? 'dark' : 'light');
  };
  sys.onchange = paint;
  paint();

  on('#theme', 'onclick', () => {
    theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.theme = theme;
    } catch {}
    paint();
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  init().catch(() => {
    if ($('#sub')) {
      $('#sub').textContent = 'Storage is unavailable. Leave private browsing and reload.';
    }
  });
})();
