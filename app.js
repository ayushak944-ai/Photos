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

  const urls = new Map();
  const els = new Map();

  // --- Helpers ---
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const req = r =>
    new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });

  const store = (name, mode = 'readonly') =>
    db.transaction(name, mode).objectStore(name);

  const save = p => req(store('originals', 'readwrite').put(p));

  const validDate = d => Number.isFinite(d) && !Number.isNaN(d);

  const month = d =>
    new Date(validDate(d) ? d : Date.now()).toLocaleDateString('en', {
      month: 'long',
      year: 'numeric',
    });

  const fname = p => {
    if (p.name) return p.name;
    const ext = ((p.type || '').split('/')[1] || 'bin').split(';')[0];
    return `media-${p.id}.${ext}`;
  };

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
    try {
      const slices = [b.slice(0, 1 << 20), b.slice(Math.max(0, b.size - (1 << 20)))];
      for (const part of slices) {
        const v = new DataView(await part.arrayBuffer());
        for (let i = 0; i + 20 < v.byteLength; i++) {
          if (v.getUint32(i) !== 0x6d766864) continue; // "mvhd"
          const ver = v.getUint8(i + 4);
          // Validate MP4 FullBox version (0 or 1) and flags (0, 0, 0)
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
    if (dating) return;
    dating = true;
    let changed = false;
    let n = 0;
    try {
      for (const p of all.filter(item => !item.dv)) {
        if (p.from !== 'you') {
          const isVideo = p.type.startsWith('video');
          const real = isVideo ? await videoDate(p.blob) : (await readExif(p.blob)).date;
          const named = real ? 0 : nameDate(p.name);
          p.date = real || named || p.blob.lastModified || p.date || Date.now();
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
        await save(p);
        if (++n % 20 === 0) await new Promise(requestAnimationFrame);
      }
    } finally {
      dating = false;
    }
    if (changed) refresh();
  }

  // --- Database & Storage ---
  async function init() {
    const o = indexedDB.open('photos', 1);
    o.onupgradeneeded = () => {
      ['originals', 'thumbnails'].forEach(s => {
        if (!o.result.objectStoreNames.contains(s)) {
          o.result.createObjectStore(s, { keyPath: 'id' });
        }
      });
    };
    db = await req(o);
    all = await req(store('originals').getAll());
    for (const p of all.filter(x => x.deletedAt && Date.now() - x.deletedAt > 30 * DAY)) {
      await destroy(p);
    }
    navigator.storage?.persist?.();
    refresh();
  }

  async function destroy(p) {
    await req(store('originals', 'readwrite').delete(p.id));
    await req(store('thumbnails', 'readwrite').delete(p.id));
    const cachedUrl = urls.get(p.id);
    if (cachedUrl) {
      URL.revokeObjectURL(cachedUrl);
      urls.delete(p.id);
    }
    all = all.filter(x => x.id !== p.id);
  }

  async function thumb(file) {
    let src, w, h, url;
    try {
      if (file.type.startsWith('video')) {
        src = document.createElement('video');
        url = URL.createObjectURL(file);
        src.muted = true;
        src.playsInline = true;
        src.preload = 'auto';
        src.src = url;
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Video load timeout')), 8000);
          src.onloadeddata = () => {
            clearTimeout(timer);
            resolve();
          };
          src.onerror = err => {
            clearTimeout(timer);
            reject(err);
          };
          src.load();
        });
        w = src.videoWidth || 320;
        h = src.videoHeight || 180;
      } else {
        src = await createImageBitmap(file);
        w = src.width || 320;
        h = src.height || 320;
      }

      const c = document.createElement('canvas');
      c.width = 320;
      c.height = Math.max(1, Math.round((320 * h) / Math.max(1, w)));
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);

      let blob = await new Promise(resolve => c.toBlob(resolve, 'image/webp', 0.78));
      if (!blob) {
        blob = await new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.82));
      }
      return { blob, w, h };
    } finally {
      src?.close?.();
      if (url) {
        if (src && src.tagName === 'VIDEO') {
          src.removeAttribute('src');
          src.load();
        }
        URL.revokeObjectURL(url);
      }
    }
  }

  async function add(files) {
    const mediaFiles = files.filter(f => /^(image|video)\//.test(f.type));
    if (!mediaFiles.length) return;

    let n = 0;
    let bad = 0;

    for (let i = 0; i < mediaFiles.length; i += 12) {
      const chunk = mediaFiles.slice(i, i + 12);
      for (const f of chunk) {
        $('#sub').textContent = `Importing ${++n} of ${mediaFiles.length}`;
        try {
          const t = await thumb(f);
          const id = crypto.randomUUID();
          const p = {
            id,
            blob: f,
            name: f.name,
            type: f.type,
            size: f.size,
            date: f.lastModified || Date.now(),
            w: t.w,
            h: t.h,
            albums: [],
            fav: false,
            hidden: false,
            deletedAt: 0,
            caption: '',
            tags: '',
          };
          await req(store('thumbnails', 'readwrite').put({ id, blob: t.blob }));
          await save(p);
          all.push(p);
        } catch {
          bad++;
        }
      }
      await new Promise(requestAnimationFrame);
    }

    refresh();
    await dates();

    if (bad) {
      alert(
        `${bad} file(s) could not be imported. The format may be unsupported, or storage may be full.`
      );
    }
  }

  // --- Collections Navigation & Covers ---
  function go(k) {
    if (k === 'hid' && !unlocked) {
      // Hook in a custom PIN or WebAuthn prompt here if desired
      unlocked = true;
    }
    folder = k;
    $('#scroll').scrollTop = 0;
    refresh();
  }

  function cover(btn, k, items) {
    if (!items.length || (k === 'hid' && !unlocked)) return;
    const latest = items.reduce((a, b) => (b.date > a.date ? b : a));
    const img = new Image();
    img.decoding = 'async';
    btn.prepend(img);
    show(img, latest.id);
  }

  function getMemories(live) {
    const now = new Date();
    const m = now.getMonth();
    const d = now.getDate();
    const y = now.getFullYear();

    // 1. "On This Day" (+/- 3 days across previous years)
    const onThisDay = live.filter(p => {
      const pd = new Date(p.date);
      if (pd.getFullYear() >= y) return false;
      const cmp = new Date(y, pd.getMonth(), pd.getDate());
      return Math.abs(cmp - new Date(y, m, d)) <= 3 * DAY;
    });
    if (onThisDay.length) return onThisDay;

    // 2. Fallback to Favorites, then recent highlights
    const favs = live.filter(p => p.fav);
    return favs.length ? favs : live.slice(0, 30);
  }

  // --- Rendering & Virtual Grid ---
  function refresh() {
    const q = $('#q').value.toLowerCase().trim();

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
    $('#cards').replaceChildren();

    if (menu) {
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

    $('#title').textContent = folder
      ? folder.startsWith('a:')
        ? folder.slice(2)
        : { fav: 'Favorites', vid: 'Videos', hid: 'Hidden', bin: 'Recently Deleted' }[folder]
      : { lib: 'Library', col: 'Collections', find: 'Search', mem: 'Memories' }[tab];

    $('#sub').textContent = selecting
      ? `${picked.size} selected`
      : `${list.length} item${list.length === 1 ? '' : 's'}${
          list.length ? `, ${month(list.at(-1).date)} to ${month(list[0].date)}` : ''
        }`;

    $('#empty').hidden = menu || list.length > 0;
    $('#empty').textContent = all.length
      ? 'Nothing here yet.'
      : 'Tap Import or drop files here to add photos and videos.';

    $('#back').hidden = !folder;
    $('#q').hidden = tab !== 'find';
    $('#seg').hidden = tab !== 'lib' || selecting;
    $('#tabs').hidden = selecting;
    $('#batch').hidden = !selecting;
    $('[data-a=del]').textContent = folder === 'bin' ? 'Delete forever' : 'Delete';

    layout(menu);

    if (db && all.some(p => !p.dv)) {
      dates();
    }
  }

  function layout(menu) {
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

  async function show(img, id) {
    let u = urls.get(id);
    if (!u) {
      const t = await req(store('thumbnails').get(id));
      if (!t || !t.blob) return;
      u = urls.get(id) || URL.createObjectURL(t.blob);
    }
    urls.delete(id);
    urls.set(id, u);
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
    if (!rows.length) return;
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

          const mark =
            (p.type.startsWith('video') ? '▶ ' : '') +
            (p.fav ? '♥' : '') +
            (p.deletedAt ? Math.max(1, 30 - Math.floor((Date.now() - p.deletedAt) / DAY)) + 'd' : '');
          if (mark) t.append(el('b', mark));

          rowEl.append(t);
          show(img, p.id);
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
  $('#scroll').onscroll = () => {
    tick ??= requestAnimationFrame(() => {
      tick = null;
      draw();
    });
  };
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
    $('#sub').textContent = `${picked.size} selected`;
  }

  $('#grid').onpointerdown = e => {
    const t = e.target.closest('.tile');
    held = false;
    start = [e.clientX, e.clientY];
    if (t) {
      hold = setTimeout(() => {
        held = true;
        if (!selecting) {
          selecting = true;
          $('#sel').textContent = 'Cancel';
          refresh();
        }
        const tile = $(`[data-id="${t.dataset.id}"]`);
        if (tile) toggle(tile);
      }, 450);
    }
  };

  $('#grid').onpointermove = e => {
    if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 8) {
      clearTimeout(hold);
    }
  };

  $('#grid').onpointerup = $('#grid').onpointercancel = () => clearTimeout(hold);

  $('#grid').onclick = e => {
    const t = e.target.closest('.tile');
    if (held) {
      held = false;
      return;
    }
    if (!t) return;
    selecting ? toggle(t) : openViewer(list.findIndex(p => p.id === t.dataset.id), t);
  };

  const density = d => {
    const s = [1, 3, 5];
    cols = s[Math.max(0, Math.min(2, s.indexOf(cols) + d))];
    layout(tab === 'col' && !folder);
  };

  const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  $('#scroll').ontouchstart = e => {
    if (e.touches.length === 2) {
      pinch = gap(e.touches);
      clearTimeout(hold);
    }
  };

  $('#scroll').ontouchmove = e => {
    if (pinch && e.touches.length === 2) {
      const r = gap(e.touches) / Math.max(1, pinch);
      if (r > 1.3 || r < 0.75) {
        density(r > 1 ? -1 : 1);
        pinch = 0;
      }
    }
  };

  $('#zoom').onclick = () => {
    cols = cols === 5 ? 1 : cols + 2;
    layout(tab === 'col' && !folder);
  };

  $('#shape').onclick = e => {
    e.target.textContent = $('#grid').classList.toggle('fit') ? 'Square' : 'Fit';
  };

  // --- Fullscreen Viewer & Info Sheet ---
  let full = null;
  let scale = 1;
  let px = 0;
  let py = 0;

  const stage = $('#stage');
  const move = () => {
    if (stage.firstChild) {
      stage.firstChild.style.transform = `translate(${px}px,${py}px) scale(${scale})`;
    }
  };

  // Date editor field inside info sheet
  const dateField = el('input');
  dateField.type = 'datetime-local';
  const dateLabel = el('label', 'Date taken (change it if wrong)');
  dateLabel.append(dateField);
  $('#sheet').append(dateLabel);

  function openViewer(i, from) {
    if (i < 0 || !list[i]) return closeViewer();
    cur = i;
    const p = list[i];
    const isVideo = p.type.startsWith('video');

    if (full) URL.revokeObjectURL(full);
    full = URL.createObjectURL(p.out || p.view || p.blob);

    const m = document.createElement(isVideo ? 'video' : 'img');
    m.src = full;
    m.draggable = false;
    if (isVideo) {
      m.controls = true;
      m.playsInline = true;
    }

    stage.replaceChildren(m);
    stage.style.transform = '';
    scale = 1;
    px = 0;
    py = 0;

    $('#view').hidden = false;
    $('#bg').style.opacity = 1;

    const d = new Date(validDate(p.date) ? p.date : Date.now());
    $('#when').textContent = d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    $('#vfav').textContent = p.fav ? 'Unfavorite' : 'Favorite';
    $('#vrest').hidden = !p.deletedAt;
    $('#vfav').hidden = !!p.deletedAt;
    $('#vdel').textContent = p.deletedAt ? 'Delete forever' : 'Delete';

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
        { duration: 350, easing: 'cubic-bezier(.22,1,.36,1)' }
      );
    }

    info();
  }

  function closeViewer() {
    $('#view').hidden = true;
    $('#sheet').hidden = true;
    stage.replaceChildren();
    if (full) URL.revokeObjectURL(full);
    full = null;
    cur = -1;
  }

  function info() {
    const p = list[cur];
    if (!p) return;

    const d = new Date(validDate(p.date) ? p.date : Date.now());
    $('#meta').replaceChildren();
    const entries = [
      ['File', p.name || fname(p)],
      ['Resolution', `${p.w} × ${p.h}`],
      ['Size', (p.size / 1e6).toFixed(2) + ' MB'],
      ['File date', d.toLocaleString()],
      ['Date from', p.from || 'checking'],
    ];

    for (const [k, v] of entries) {
      $('#meta').append(el('dt', k), el('dd', v));
    }

    $('#cap').value = p.caption || '';
    $('#tags').value = p.tags || '';
    dateField.value = new Date(d.getTime() - d.getTimezoneOffset() * 6e4)
      .toISOString()
      .slice(0, 16);
  }

  $('#cap').onchange = e => {
    if (cur < 0 || !list[cur]) return;
    list[cur].caption = e.target.value;
    save(list[cur]);
  };

  $('#tags').onchange = e => {
    if (cur < 0 || !list[cur]) return;
    list[cur].tags = e.target.value;
    save(list[cur]);
  };

  dateField.onchange = async () => {
    const p = list[cur];
    const t = new Date(dateField.value).getTime();
    if (!p || !validDate(t)) return;
    p.date = t;
    p.from = 'you';
    await save(p);
    refresh();
    openViewer(list.indexOf(p));
  };

  // --- Viewer Gestures (Pinch, Pan, Swipe, Dismiss) ---
  const pts = new Map();
  let g0 = null;
  let lastTap = 0;

  stage.onpointerdown = e => {
    const m = stage.firstChild;
    if (!m) return;
    if (m.tagName === 'VIDEO' && e.clientY > m.getBoundingClientRect().bottom - 80) return;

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
      $('#bg').style.opacity = down ? Math.max(0, 1 - dy / 500) : 1;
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

    // Re-anchor remaining finger cleanly after lifting one finger from a pinch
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
        $('#bg').style.opacity = 1;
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
    $('#bg').style.opacity = 1;

    if (dy > Math.abs(dx) && dy > 120) {
      closeViewer();
    } else if (-dy > Math.abs(dx) && dy < -80) {
      $('#sheet').hidden = false;
    } else if (Math.abs(dx) > (fast ? 30 : innerWidth / 3)) {
      step(dx < 0 ? 1 : -1);
    }
  };

  function step(d) {
    if (!list[cur + d]) return;
    openViewer(cur + d);
    stage.animate([{ transform: `translateX(${d * 100}%)` }, { transform: 'none' }], {
      duration: 300,
      easing: 'cubic-bezier(.22,1,.36,1)',
    });
  }

  // --- Actions (Download, Share, Delete, Favorite, Batch) ---
  function download(p) {
    const a = document.createElement('a');
    const u = URL.createObjectURL(p.out || p.blob);
    a.href = u;
    a.download = fname(p);
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 30000);
  }

  async function share(items) {
    const files = items.map(
      p => new File([p.out || p.blob], fname(p), { type: (p.out || p.blob).type })
    );
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    items.forEach(download);
  }

  async function remove(items) {
    if (folder === 'bin') {
      if (!confirm(`Permanently delete ${items.length} item(s)?`)) return false;
      for (const p of items) await destroy(p);
    } else {
      for (const p of items) {
        p.deletedAt = Date.now();
        await save(p);
      }
    }
    return true;
  }

  async function fav(items) {
    const v = items.some(p => !p.fav);
    for (const p of items) {
      p.fav = v;
      await save(p);
    }
  }

  $('#close').onclick = closeViewer;
  $('#info').onclick = () => ($('#sheet').hidden = !$('#sheet').hidden);
  $('#vshare').onclick = () => cur >= 0 && list[cur] && share([list[cur]]);

  $('#vfav').onclick = async () => {
    const p = list[cur];
    if (!p) return;
    await fav([p]);
    refresh();
    const i = list.indexOf(p);
    i < 0 ? closeViewer() : openViewer(i);
  };

  $('#vdel').onclick = async () => {
    const i = cur;
    if (i < 0 || !list[i]) return;
    const removed = await remove([list[i]]);
    if (!removed) return;
    refresh();
    openViewer(Math.min(i, list.length - 1));
  };

  $('#vrest').onclick = async () => {
    const i = cur;
    const p = list[i];
    if (!p) return;
    p.deletedAt = 0;
    await save(p);
    refresh();
    openViewer(Math.min(i, list.length - 1));
  };

  const done = () => {
    selecting = false;
    picked.clear();
    $('#sel').textContent = 'Select';
    refresh();
  };

  $('#sel').onclick = () => {
    if (selecting) return done();
    selecting = true;
    $('#sel').textContent = 'Cancel';
    refresh();
  };

  // Prepend "Select all" button to batch bar
  const selectAllBtn = el('button', 'Select all');
  selectAllBtn.dataset.a = 'all';
  $('#batch').prepend(selectAllBtn);

  $('#batch').onclick = async e => {
    const btn = e.target.closest('[data-a]');
    if (!btn) return;
    const a = btn.dataset.a;

    if (a === 'all') {
      list.forEach(p => picked.add(p.id));
      refresh();
      return;
    }

    const items = all.filter(p => picked.has(p.id));
    if (!items.length) return alert('Select at least one item first.');

    if (a === 'share') await share(items);
    if (a === 'save') items.forEach(download);
    if (a === 'fav') await fav(items);
    if (a === 'del') {
      const removed = await remove(items);
      if (!removed) return;
    }
    if (a === 'album') {
      const n = prompt('Album name (new or existing)')?.trim();
      if (!n) return;
      for (const p of items) {
        p.albums ||= [];
        if (!p.albums.includes(n)) p.albums.push(n);
        await save(p);
      }
    }
    done();
  };

  // --- Tabs, Filters, Search, Import, Keyboard & Theme ---
  $('#tabs').onclick = e => {
    const btn = e.target.closest('[data-t]');
    if (!btn) return;
    tab = btn.dataset.t;
    folder = null;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b === btn));
    $('#scroll').scrollTop = 0;
    refresh();
  };

  $('#seg').onclick = e => {
    const btn = e.target.closest('[data-g]');
    if (!btn) return;
    group = btn.dataset.g;
    document.querySelectorAll('#seg button').forEach(b => b.classList.toggle('on', b === btn));
    refresh();
  };

  $('#back').onclick = () => {
    folder = null;
    done();
  };

  let typing;
  $('#q').oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(refresh, 120);
  };

  $('#file').onchange = async e => {
    await add([...e.target.files]);
    e.target.value = '';
  };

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
    if (e.key === 'f' && !list[cur].deletedAt) $('#vfav').click();
    if (e.key === 'Delete') $('#vdel').click();
    if (e.key === ' ') {
      e.preventDefault();
      const v = stage.querySelector('video');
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

  $('#theme').onclick = () => {
    theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.theme = theme;
    } catch {}
    paint();
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  init().catch(() => {
    $('#sub').textContent = 'Storage is unavailable. Leave private browsing and reload.';
  });
})();
