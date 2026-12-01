/* Video Splitter & Mini Editor — all processing is local (FFmpeg.wasm 0.11) */
const { createFFmpeg, fetchFile } = FFmpeg;
const $ = s => document.querySelector(s);
let ffmpeg, file = null, splitMin = CONFIG.defaultSplitSeconds / 60;
let parts = [], cur = -1, ed = { ...CONFIG.editor };

const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const setBar = (el, r) => el.style.width = Math.min(100, Math.max(0, r * 100)) + '%';

async function getFF(bar) {
  if (!ffmpeg) {
    ffmpeg = createFFmpeg({ log: false, corePath: CONFIG.corePath });
  }
  ffmpeg.setProgress(({ ratio }) => setBar(bar, ratio));
  if (!ffmpeg.isLoaded()) await ffmpeg.load();
  return ffmpeg;
}

/* ---------- Upload & duration pills ---------- */
const pills = $('#pills');
CONFIG.presetMinutes.forEach(m => {
  const b = document.createElement('button');
  b.textContent = `${m} Min`; b.dataset.m = m;
  if (m === splitMin) b.classList.add('on');
  pills.append(b);
});
const custom = document.createElement('input');
custom.type = 'number'; custom.min = 1; custom.placeholder = 'Custom min';
pills.append(custom);
pills.onclick = e => {
  const m = e.target.dataset?.m; if (!m) return;
  splitMin = +m; custom.value = '';
  pills.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.target));
};
custom.oninput = () => {
  if (+custom.value > 0) { splitMin = +custom.value; pills.querySelectorAll('button').forEach(b => b.classList.remove('on')); }
};
$('#file').onchange = e => {
  file = e.target.files[0]; if (!file) return;
  $('#fileName').textContent = file.name; $('#startBtn').disabled = false;
};

/* ---------- Split with stream copy ---------- */
$('#startBtn').onclick = async () => {
  $('#startBtn').disabled = true; $('#prog').hidden = false;
  const status = $('#status'), bar = $('#barFill');
  try {
    status.textContent = 'Loading FFmpeg…';
    const ff = await getFF(bar);
    status.textContent = 'Reading video into memory…';
    ff.FS('writeFile', 'in', await fetchFile(file));
    status.textContent = 'Splitting…';
    await ff.run('-i', 'in', '-map', '0:v:0', '-map', '0:a?', '-c', 'copy', '-f', 'segment',
      '-segment_format', 'mp4', '-segment_time', String(Math.round(splitMin * 60)),
      '-reset_timestamps', '1', 'p%03d.mp4');
    const names = ff.FS('readdir', '/').filter(n => /^p\d+\.mp4$/.test(n)).sort();
    parts.forEach(p => URL.revokeObjectURL(p.url)); parts = [];
    for (const n of names) {
      const blob = new Blob([ff.FS('readFile', n).buffer], { type: 'video/mp4' });
      ff.FS('unlink', n);
      parts.push(await makePart(blob, parts.length));
      status.textContent = `Preparing thumbnails (${parts.length}/${names.length})…`;
    }
    ff.FS('unlink', 'in');
    renderFeed();
    $('#upload').hidden = true;
  } catch (err) {
    console.error(err);
    status.textContent = 'Something went wrong: ' + (err.message || err) +
      '. Very large files can exceed browser memory (about 2 GB). Try a smaller file.';
    $('#startBtn').disabled = false;
  }
};

/* Build part record with duration + thumbnail from the 5th second */
async function makePart(blob, i) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true; v.preload = 'metadata'; v.src = url;
  await new Promise(r => v.onloadedmetadata = r);
  const dur = v.duration;
  v.currentTime = Math.min(CONFIG.thumbSecond, Math.max(0, dur - 0.1));
  await new Promise(r => v.onseeked = r);
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  c.getContext('2d').drawImage(v, 0, 0, 640, 360);
  return { blob, url, dur, thumb: c.toDataURL('image/jpeg', .8), name: `Part_${i + 1}.mp4`, start: 0 };
}

/* ---------- Feed ---------- */
function renderFeed() {
  const feed = $('#feed'); feed.hidden = false; feed.innerHTML = '';
  let t = 0;
  parts.forEach((p, i) => {
    p.start = t; t += p.dur;
    const c = document.createElement('article'); c.className = 'card';
    c.innerHTML = `<button class="thumb" aria-label="Play Part ${i + 1}"><img alt=""><span class="badge">${fmt(p.dur)}</span></button>
      <div class="info"><span class="av">P${i + 1}</span><b>Part ${i + 1} • ${fmt(p.start)} - ${fmt(p.start + p.dur)}</b>
      <button class="btn" data-a="edit">Edit</button><button class="btn solid" data-a="dl">Download</button></div>`;
    c.querySelector('img').src = p.thumb;
    c.querySelector('.thumb').onclick = () => openPlayer(i);
    c.querySelector('[data-a=edit]').onclick = () => openEditor(i);
    c.querySelector('[data-a=dl]').onclick = () => download(p.blob, p.name);
    feed.append(c);
  });
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .1 });
  feed.querySelectorAll('.card').forEach(c => io.observe(c));
}

/* Direct download, then free the temporary URL */
function download(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10000);
}

/* ---------- Player ---------- */
function openPlayer(i) {
  cur = i; $('#pv').src = parts[i].url; $('#player').hidden = false; $('#pv').play().catch(() => {});
}
$('#pEdit').onclick = () => { closeAll(); openEditor(cur); };
$('#pDl').onclick = () => download(parts[cur].blob, parts[cur].name);
function closeAll() { $('#pv').pause(); $('#ev').pause(); $('#player').hidden = $('#editor').hidden = true; }
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeAll);

/* ---------- Editor ---------- */
const ev = $('#ev'), ov = $('#ov'), stage = $('#stage');
function openEditor(i) {
  cur = i; const p = parts[i]; ed = { ...CONFIG.editor };
  ev.src = p.url; ev.onloadedmetadata = () => ev.play().catch(() => {});
  ['trS', 'trE'].forEach(id => $('#' + id).max = p.dur);
  $('#trS').value = 0; $('#trE').value = p.dur;
  $('#tText').value = ''; $('#tColor').value = ed.textColor; $('#tPill').value = 'none'; $('#tSize').value = ed.fontSize;
  $('#aBr').value = 0; $('#aCo').value = 100; $('#aBw').checked = false;
  setSeg('#ratios', 'r', ed.ratio); setSeg('#fits', 'f', ed.fit);
  $('#editor').hidden = false; refresh();
}
function setSeg(sel, key, val) { document.querySelectorAll(sel + ' button').forEach(b => b.classList.toggle('on', b.dataset[key] === val)); }
$('#ratios').onclick = e => { if (e.target.dataset.r) { ed.ratio = e.target.dataset.r; setSeg('#ratios', 'r', ed.ratio); refresh(); } };
$('#fits').onclick = e => { if (e.target.dataset.f) { ed.fit = e.target.dataset.f; setSeg('#fits', 'f', ed.fit); refresh(); } };
document.querySelectorAll('.panel input,.panel select').forEach(el => el.oninput = refresh);

const pillBg = () => ({ none: 'transparent', black: '#000', white: '#fff' })[$('#tPill').value];
function refresh() {
  const [w, h] = CONFIG.sizes[ed.ratio];
  stage.style.aspectRatio = `${w}/${h}`;
  stage.style.width = h > w ? 'min(100%,45vh)' : 'min(100%,60vh)';
  ev.style.objectFit = ed.fit;
  const br = +$('#aBr').value, co = +$('#aCo').value;
  ev.style.filter = `brightness(${1 + br / 100}) contrast(${co / 100})${$('#aBw').checked ? ' grayscale(1)' : ''}`;
  let s = +$('#trS').value, e = +$('#trE').value;
  if (s > e - 0.5) { s = Math.max(0, e - 0.5); $('#trS').value = s; }
  $('#oS').textContent = fmt(s); $('#oE').textContent = fmt(e);
  ov.textContent = $('#tText').value; ov.hidden = !$('#tText').value;
  ov.style.color = $('#tColor').value;
  ov.style.background = pillBg();
  if ($('#tPill').value === 'white' && $('#tColor').value.toLowerCase() === '#ffffff') ov.style.color = '#000';
  ov.style.fontSize = (+$('#tSize').value * stage.clientWidth / w) + 'px';
  ov.style.left = ed.textX * 100 + '%'; ov.style.top = ed.textY * 100 + '%';
}
$('#trS').oninput = () => { ev.currentTime = +$('#trS').value; refresh(); };
$('#trE').oninput = refresh;
ev.ontimeupdate = () => { if (ev.currentTime >= +$('#trE').value) ev.currentTime = +$('#trS').value; };

/* Drag text overlay */
ov.onpointerdown = e => {
  ov.setPointerCapture(e.pointerId);
  ov.onpointermove = m => {
    const r = stage.getBoundingClientRect();
    ed.textX = Math.min(1, Math.max(0, (m.clientX - r.left) / r.width));
    ed.textY = Math.min(1, Math.max(0, (m.clientY - r.top) / r.height));
    refresh();
  };
  ov.onpointerup = () => { ov.onpointermove = null; };
};

/* Draw the text overlay to a transparent PNG at output size */
async function overlayPng(w, h) {
  const text = $('#tText').value; if (!text) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), fs = +$('#tSize').value * (w / 720 > 1 ? 1 : 1) * (w >= h ? w / 720 : 1);
  x.font = `700 ${fs}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  const lines = text.split('\n'), lh = fs * 1.2, cx = ed.textX * w, cy = ed.textY * h;
  const bw = Math.max(...lines.map(l => x.measureText(l).width)) + fs * .8, bh = lh * lines.length + fs * .3;
  let col = $('#tColor').value;
  if ($('#tPill').value !== 'none') {
    x.fillStyle = pillBg(); x.beginPath(); x.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, fs * .4); x.fill();
    if ($('#tPill').value === 'white' && col.toLowerCase() === '#ffffff') col = '#000';
  }
  x.fillStyle = col;
  lines.forEach((l, i) => x.fillText(l, cx, cy - bh / 2 + fs * .15 + lh * (i + .5)));
  return new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer());
}

/* Render the edit with FFmpeg */
async function exportEdit() {
  $('#eprog').hidden = false; $('#eDl').disabled = $('#eSave').disabled = true;
  try {
    const ff = await getFF($('#eFill')), [w, h] = CONFIG.sizes[ed.ratio];
    const s = +$('#trS').value, e = +$('#trE').value;
    ff.FS('writeFile', 'e.mp4', await fetchFile(parts[cur].blob));
    const png = await overlayPng(w, h);
    if (png) ff.FS('writeFile', 'o.png', png);
    const fit = ed.fit === 'cover'
      ? `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`
      : `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black`;
    const br = (+$('#aBr').value / 100).toFixed(2), co = (+$('#aCo').value / 100).toFixed(2);
    let fc = `[0:v]${fit},setsar=1,eq=brightness=${br}:contrast=${co}${$('#aBw').checked ? ',hue=s=0' : ''}[v]`;
    if (png) fc += `;[v][1:v]overlay=0:0[o]`;
    await ff.run('-ss', String(s), '-t', String(e - s), '-i', 'e.mp4', ...(png ? ['-i', 'o.png'] : []),
      '-filter_complex', fc, '-map', png ? '[o]' : '[v]', '-map', '0:a?', '-c:v', 'libx264',
      '-preset', 'ultrafast', '-crf', '26', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'out.mp4');
    const blob = new Blob([ff.FS('readFile', 'out.mp4').buffer], { type: 'video/mp4' });
    ['e.mp4', 'out.mp4'].forEach(n => ff.FS('unlink', n)); if (png) ff.FS('unlink', 'o.png');
    return blob;
  } catch (err) { alert('Export failed: ' + (err.message || err)); return null; }
  finally { $('#eprog').hidden = true; $('#eDl').disabled = $('#eSave').disabled = false; }
}
$('#eDl').onclick = async () => { const b = await exportEdit(); if (b) download(b, parts[cur].name.replace('.mp4', '_edit.mp4')); };
$('#eSave').onclick = async () => {
  const b = await exportEdit(); if (!b) return;
  const old = parts[cur]; URL.revokeObjectURL(old.url);
  const np = await makePart(b, cur); np.name = old.name; parts[cur] = np;
  renderFeed(); closeAll();
};
