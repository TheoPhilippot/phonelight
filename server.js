// PhoneLight v0.8 — transforme les téléphones du public en projecteurs.
// Zéro dépendance : Node.js >= 18 suffit.  Lancement : node server.js
// Copyright (C) 2026 Théo Philippot — https://github.com/TheoPhilippot/phonelight
// SPDX-License-Identifier: AGPL-3.0-only (licence GNU AGPL v3, voir le fichier LICENSE)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dgram = require('dgram');
const { createZip, readZip } = require('./lib/zip');

// ---------- Configuration (variables d'environnement) ----------
const PORT = parseInt(process.env.PORT || '8080', 10);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'regie';
const OSC_PORT = parseInt(process.env.OSC_PORT || '9000', 10);         // 0 = désactivé
const ARTNET = process.env.ARTNET === '1';
const ARTNET_UNIVERSE = parseInt(process.env.ARTNET_UNIVERSE || '0', 10);
const ARTNET_ADDRESS = parseInt(process.env.ARTNET_ADDRESS || '1', 10);
const MAX_UPLOAD_MB = parseInt(process.env.MAX_UPLOAD_MB || '300', 10);
const PUBLIC_DIR = path.join(__dirname, 'public');
const MEDIA_DIR = path.join(PUBLIC_DIR, 'media');
const DATA_DIR = path.join(__dirname, 'data');
const SHOW_FILE = path.join(DATA_DIR, 'show.json');
const EVENTS_DIR = path.join(DATA_DIR, 'events');      // événements enregistrés (conduites)
const IMPORT_DIR = path.join(DATA_DIR, 'import-tmp');  // imports en attente de confirmation
fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(EVENTS_DIR, { recursive: true });
fs.mkdirSync(IMPORT_DIR, { recursive: true });

// ---------- Conduite (sauvegardée dans data/show.json) ----------
const DEFAULT_COLORS = [
  ['Blanc', [255, 255, 255]], ['Blanc chaud', [255, 200, 130]], ['Blanc froid', [200, 225, 255]],
  ['Rouge', [255, 0, 0]], ['Orange', [255, 90, 0]], ['Ambre', [255, 150, 0]], ['Jaune', [255, 230, 0]],
  ['Vert', [0, 255, 0]], ['Vert menthe', [60, 255, 160]], ['Cyan', [0, 230, 255]], ['Bleu ciel', [60, 150, 255]],
  ['Bleu', [0, 40, 255]], ['Congo', [60, 0, 255]], ['Violet', [150, 0, 255]], ['Lavande', [180, 140, 255]],
  ['Magenta', [255, 0, 200]], ['Rose', [255, 90, 160]],
].map(([name, color]) => ({ name, color }));

function defaultShow() {
  return {
    colors: DEFAULT_COLORS,
    grid: { cols: 8, rows: 4, cells: {} },
    eventName: '',
    settings: {
      preload: false, colorFade: 0,
      // Page Live (tablette régisseur / client) : code PIN et commandes autorisées
      livePin: String(crypto.randomInt(1000, 10000)),
      live: { dim: true, blackout: true, flash: true, draw: false },
    },
    qr: { url: '', logo: null, size: 0.22, fg: '#000000', bg: '#ffffff', title: 'Scannez pour participer' },
    // Plan de salle (prototype) : zones choisies par les participants. Coordonnées 0..1 dans la salle, y = 0 côté scène.
    plan: { enabled: false, updatedAt: 0, title: 'Où êtes-vous dans la salle ?', zones: [] },
    // Textes modifiés depuis la page /textes : { clé: texte }. Seuls les textes changés sont gardés,
    // les valeurs par défaut sont dans public/texts.js.
    texts: {},
  };
}
let show = defaultShow();
try {
  const saved = JSON.parse(fs.readFileSync(SHOW_FILE, 'utf8'));
  show = { ...show, ...saved, settings: { ...show.settings, ...saved.settings, live: { ...show.settings.live, ...(saved.settings || {}).live } }, qr: { ...show.qr, ...saved.qr }, plan: { ...show.plan, ...saved.plan } };
} catch { /* première utilisation */ }
fs.writeFileSync(SHOW_FILE, JSON.stringify(show, null, 2)); // garde le code PIN généré
let saveTimer = null;
function saveShow() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(SHOW_FILE + '.tmp', JSON.stringify(show, null, 2), (err) => {
      if (!err) fs.rename(SHOW_FILE + '.tmp', SHOW_FILE, () => {});
    });
  }, 300);
}

// ---------- État live ----------
let state = {
  color: [255, 255, 255], dim: 0, effect: 'none', speed: 1, effectStart: Date.now(),
  media: null, torch: false, message: '', fade: 0,
  master: 1,     // Master général 0..1 (régie, OSC /phonelight/master), appliqué par-dessus tout
};
let source = ARTNET ? 'artnet' : 'admin';
let activeCell = null;
const clients = new Map();
const admins = new Set();
let pastWinners = new Set();
let lastDraw = [];

function listMedia() {
  try {
    return fs.readdirSync(MEDIA_DIR)
      .filter(f => /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov)$/i.test(f))
      .sort((a, b) => a.localeCompare(b, 'fr'));
  } catch { return []; }
}
function mediaInfo() {
  return listMedia().map(name => {
    let size = 0; try { size = fs.statSync(path.join(MEDIA_DIR, name)).size; } catch {}
    return { name, size, video: /\.(mp4|webm|mov)$/i.test(name) };
  });
}
function safeName(name) {
  const base = path.basename(String(name || '')).normalize('NFC')
    .replace(/[^\p{L}\p{N}._ -]/gu, '_').replace(/^\.+/, '').slice(0, 120);
  return /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov)$/i.test(base) ? base : null;
}

// ---------- HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mov': 'video/quicktime', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};
const isAdminReq = (req, url) =>
  req.headers['x-admin-password'] === ADMIN_PASSWORD || url.searchParams.get('key') === ADMIN_PASSWORD;
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = decodeURIComponent(url.pathname);

  // --- API ---
  // Textes des pages (lecture publique : les téléphones et la page Live en ont besoin avant toute connexion)
  if (p === '/api/texts' && req.method === 'GET') return json(res, 200, { texts: publicTexts() });
  if (p.startsWith('/api/')) {
    if (!isAdminReq(req, url)) return json(res, 401, { error: 'mot de passe requis' });
    // Enregistrement des textes : { texts: { clé: "texte" | null } }  (null ou vide = texte par défaut)
    if (p === '/api/texts' && req.method === 'POST') {
      return readBody(req, 1e6).then((body) => {
        const j = JSON.parse(body.toString() || '{}');
        saveTexts(j.texts);
        json(res, 200, { ok: true, texts: publicTexts() });
      }).catch((e) => json(res, 400, { error: e.message }));
    }
    // Commandes (mêmes adresses qu'en OSC) : GET /api/osc/preset/3?key=...
    if (p.startsWith('/api/osc/')) {
      const args = url.searchParams.getAll('a').map(v => (isNaN(+v) || v === '' ? v : +v));
      const ok = oscCommand(p.slice(8), args);
      return json(res, ok ? 200 : 404, { ok });
    }
    if (p === '/api/media' && req.method === 'GET') return json(res, 200, mediaInfo());
    if (p === '/api/media' && req.method === 'POST') {
      const name = safeName(url.searchParams.get('name'));
      if (!name) return json(res, 400, { error: 'type de fichier non accepté' });
      const len = parseInt(req.headers['content-length'] || '0', 10);
      if (len > MAX_UPLOAD_MB * 1e6) return json(res, 413, { error: `fichier > ${MAX_UPLOAD_MB} Mo` });
      const tmp = path.join(MEDIA_DIR, '.' + crypto.randomUUID() + '.part');
      const out = fs.createWriteStream(tmp);
      let bytes = 0, aborted = false;
      req.on('data', (c) => { bytes += c.length; if (bytes > MAX_UPLOAD_MB * 1e6 && !aborted) { aborted = true; req.destroy(); out.destroy(); fs.unlink(tmp, () => {}); } });
      req.pipe(out);
      out.on('finish', () => {
        if (aborted) return;
        fs.rename(tmp, path.join(MEDIA_DIR, name), (err) => {
          if (err) return json(res, 500, { error: err.message });
          json(res, 200, { ok: true, name }); mediaChanged();
        });
      });
      out.on('error', (e) => { fs.unlink(tmp, () => {}); if (!res.headersSent) json(res, 500, { error: e.message }); });
      return;
    }
    if (p.startsWith('/api/media/') && req.method === 'DELETE') {
      const name = safeName(p.slice(11));
      if (!name) return json(res, 400, { error: 'nom invalide' });
      return fs.unlink(path.join(MEDIA_DIR, name), (err) => {
        if (err) return json(res, 404, { error: 'introuvable' });
        if (state.media === name) { state.media = null; broadcastState(); }
        if (show.qr.logo === name) { show.qr.logo = null; saveShow(); }
        json(res, 200, { ok: true }); mediaChanged();
      });
    }
    // Export d'un événement en .zip : { name, parts: {grid, colors, qr}, media: 'used' | 'all' | 'none' }
    if (p === '/api/export' && req.method === 'POST') {
      return readBody(req, 1e6).then((body) => {
        const opts = JSON.parse(body.toString() || '{}');
        const { zip, filename } = buildExport(opts);
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': zip.length,
          'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"` });
        res.end(zip);
      }).catch((e) => json(res, 400, { error: e.message }));
    }
    // Import, étape 1 : on envoie le zip, le serveur répond avec ce qu'il contient
    if (p === '/api/import/inspect' && req.method === 'POST') {
      return readBody(req, MAX_UPLOAD_MB * 1e6 * 4).then((buf) => json(res, 200, inspectImport(buf)))
        .catch((e) => json(res, 400, { error: e.message }));
    }
    // Import, étape 2 : on applique les parties cochées
    if (p === '/api/import/apply' && req.method === 'POST') {
      return readBody(req, 1e6).then((body) => json(res, 200, applyImport(JSON.parse(body.toString()))))
        .catch((e) => json(res, 400, { error: e.message }));
    }
    if (p === '/api/show' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="phonelight-show.json"' });
      return res.end(JSON.stringify(show, null, 2));
    }
    if (p === '/api/show' && req.method === 'POST') {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 5e6) req.destroy(); });
      req.on('end', () => {
        try { const s = JSON.parse(body); if (!s.grid || !s.colors) throw new Error('fichier invalide'); show = { ...defaultShow(), ...s }; saveShow(); broadcastTexts(); sendAdminStatus(); json(res, 200, { ok: true }); }
        catch (e) { json(res, 400, { error: e.message }); }
      });
      return;
    }
    return json(res, 404, { error: 'inconnu' });
  }

  // --- Fichiers statiques ---
  if (p === '/') p = '/index.html';
  if (p === '/admin') p = '/admin.html';
  if (p === '/live') p = '/live.html';
  if (p === '/plan') p = '/plan.html';
  if (p === '/textes') p = '/textes.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR) || path.basename(file).startsWith('.')) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Introuvable'); }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const cache = p.startsWith('/media/') ? 'public, max-age=86400' : 'no-cache';
    const range = req.headers.range;
    if (range) { // nécessaire pour la vidéo sur iPhone
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      const start = m && m[1] ? parseInt(m[1], 10) : 0;
      const end = m && m[2] ? Math.min(parseInt(m[2], 10), st.size - 1) : st.size - 1;
      if (start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cache,
        'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': cache });
    fs.createReadStream(file).pipe(res);
  });
});

// ---------- WebSocket minimal (RFC 6455) ----------
server.on('upgrade', (req, socket) => {
  if ((req.headers.upgrade || '').toLowerCase() !== 'websocket') return socket.destroy();
  const accept = crypto.createHash('sha1')
    .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const u = req.url || '';
  const ws = makeWS(socket);
  ws.ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');   // pour les messages du Terminal
  onConnection(ws, u.startsWith('/ws/admin') ? 'admin' : u.startsWith('/ws/live') ? 'live' : 'phone');
});

function makeWS(socket) {
  const ws = { socket, open: true, onmessage: null, onclose: null };
  let buf = Buffer.alloc(0), fragments = [];
  ws.send = (str) => {
    if (!ws.open) return;
    const data = Buffer.from(str);
    let h;
    if (data.length < 126) h = Buffer.from([0x81, data.length]);
    else if (data.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 126; h.writeUInt16BE(data.length, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(data.length), 2); }
    try { socket.write(Buffer.concat([h, data])); } catch {}
  };
  const close = () => { if (!ws.open) return; ws.open = false; socket.destroy(); ws.onclose && ws.onclose(); };
  ws.close = close;
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = (buf[0] & 0x80) !== 0, op = buf[0] & 0x0f, masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 2e6) return close();
      const total = off + (masked ? 4 : 0) + len;
      if (buf.length < total) return;
      let payload = buf.subarray(off + (masked ? 4 : 0), total);
      if (masked) {
        const mask = buf.subarray(off, off + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      buf = buf.subarray(total);
      if (op === 0x8) return close();
      if (op === 0x9) { try { socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); } catch {} continue; }
      if (op === 0xa) continue;
      if (op === 0x1 || op === 0x0) {
        fragments.push(payload);
        if (fin) { const msg = Buffer.concat(fragments).toString(); fragments = []; ws.onmessage && ws.onmessage(msg); }
      }
    }
  });
  socket.on('close', close); socket.on('error', close); socket.on('end', close);
  return ws;
}

// ---------- Diffusion ----------
function newCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = ''; for (let i = 0; i < 4; i++) c += chars[crypto.randomInt(chars.length)];
  return c;
}
const publicState = () => ({ ...state, now: Date.now() });
function broadcastState() {
  const msg = JSON.stringify({ t: 'state', s: publicState() });
  for (const c of clients.values()) c.ws.send(msg);
  sendAdminStatus();
}
let statusTimer = null;
function sendAdminStatus() {
  if (statusTimer) return;
  statusTimer = setTimeout(() => {
    statusTimer = null;
    const msg = JSON.stringify({
      t: 'status', s: state, source, count: clients.size, media: mediaInfo(), show, activeCell, latched: latchedList(),
      events: listEvents(), liveCount: liveClients.size, zoneCounts: zoneCounts(), latency: latencyStats(),
      winners: lastDraw.map(w => ({ code: w.code })), pastWinners: pastWinners.size,
      artnet: ARTNET, osc: OSC_PORT || null, ips: localIPs(), nets: networkList(), primaryIP, port: PORT, now: Date.now(),
    });
    for (const a of admins) a.send(msg);
    sendLiveStatus();
  }, 30);
}
function mediaChanged() {
  if (show.settings.preload) {
    const msg = JSON.stringify({ t: 'preload', media: listMedia() });
    for (const c of clients.values()) c.ws.send(msg);
  }
  sendAdminStatus();
}

// ---------- Réseau : détection automatique de l'adresse IP ----------
// Interfaces virtuelles à écarter (partage Internet, VPN, machines virtuelles, Docker, AirDrop…)
const VIRTUAL_IF = /^(bridge|utun|vmnet|vboxnet|docker|veth|br-|awdl|llw|ap\d|gif|stf|anpi|tun|tap|zt|tailscale|wg|vEthernet)/i;

// Adresse de l'interface qui porte la route par défaut (= celle du Wi-Fi ou de l'Ethernet réellement utilisé).
// Astuce : « connecter » une socket UDP ne fait sortir aucun paquet, mais le système choisit l'interface de sortie.
let primaryIP = null;
function detectPrimaryIP() {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const done = (ip) => { try { sock.close(); } catch {} resolve(ip); };
    sock.on('error', () => done(null));
    try {
      sock.connect(53, '8.8.8.8', () => { try { done(sock.address().address); } catch { done(null); } });
    } catch { done(null); }
    setTimeout(() => done(null), 1000);
  });
}
async function refreshPrimaryIP() {
  const ip = await detectPrimaryIP();
  const changed = ip !== primaryIP;
  primaryIP = ip && ip !== '0.0.0.0' ? ip : null;
  if (changed) sendAdminStatus();
}

// Libellé lisible pour l'interface (en0/en1 = Wi-Fi ou Ethernet sur Mac, wlan = Wi-Fi sous Linux…)
function interfaceLabel(name) {
  if (/^(wlan|wlp|wl)/i.test(name)) return 'Wi-Fi';
  if (/^(eth|enp|eno|ens)/i.test(name)) return 'Ethernet';
  if (/^en\d/i.test(name)) return 'Wi-Fi / Ethernet';
  if (/^(bridge)/i.test(name)) return 'Partage / VM (virtuel)';
  if (/^(utun|tun|tap|wg|tailscale|zt)/i.test(name)) return 'VPN (virtuel)';
  if (/^(vmnet|vboxnet|docker|veth|br-|vEthernet)/i.test(name)) return 'Machine virtuelle (virtuel)';
  return name;
}

// Liste des adresses IPv4 du PC, la plus probable en premier :
// 1) l'adresse de la route par défaut, 2) les vraies cartes réseau en adresses privées, 3) les interfaces virtuelles.
function networkList() {
  const out = [];
  for (const [name, list] of Object.entries(require('os').networkInterfaces()))
    for (const n of list || []) {
      if (n.family !== 'IPv4' && n.family !== 4) continue;
      if (n.internal || n.address.startsWith('169.254.')) continue;
      out.push({ name, address: n.address, label: interfaceLabel(name), virtual: VIRTUAL_IF.test(name), primary: n.address === primaryIP });
    }
  const privRank = (a) => /^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3;
  const score = (n) => (n.primary ? 0 : 100) + (n.virtual ? 50 : 0) + privRank(n.address) * 10;
  return out.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, 'en', { numeric: true }));
}
const localIPs = () => networkList().map(n => n.address);

// ---------- Moteur de restitution façon console (LTP) ----------
// Comme sur une grandMA3 ou une ChamSys :
//  - la « base » contient les réglages manuels de la régie (comme le programmeur) ;
//  - chaque case de la grille activée devient un playback qui s'empile ;
//  - pour chaque paramètre (couleur, intensité, effet, média…), c'est la DERNIÈRE source
//    prise qui gagne (LTP : Latest Takes Precedence) ;
//  - quand on relâche (release) un playback, chaque paramètre revient à la source suivante
//    la plus récente, ou à la base. On ne « restaure » pas une photo de l'état d'avant.
// Modes des boutons :
//  - go     : active la case et relâche les autres cases « go » (comme une séquence principale)
//  - flash  : actif tant que le bouton est maintenu, release au relâchement
//  - toggle : 1er appui = active, 2e appui = release
const ATTRS = ['color', 'dim', 'effect', 'speed', 'media', 'torch', 'message'];
const STATE_KEYS = [...ATTRS, 'fade'];
let clock = 0;
const tick = () => ++clock;                       // horloge logique : sert à savoir qui a été pris en dernier
const base = { values: {}, ts: {} };              // la base (réglages manuels), avec l'instant de chaque réglage
for (const k of ATTRS) { base.values[k] = JSON.parse(JSON.stringify(state[k])); base.ts[k] = 0; }
let playbacks = [];                               // [{ index, mode, values, takenAt }]

// Ce que le preset envoie réellement. Règle des médias :
//  - le preset contient un média  -> il l'affiche ;
//  - le preset contient « aucun » ou ne parle pas du média -> le média en cours disparaît ;
//  - sauf si la case est réglée sur « garder le média en cours » (cell.keepMedia).
function effectivePreset(cell) {
  const p = { ...cell.preset };
  if (cell.keepMedia) delete p.media;
  else if (!('media' in p)) p.media = null;
  for (const k of Object.keys(p)) if (!ATTRS.includes(k)) delete p[k];
  return JSON.parse(JSON.stringify(p));
}
// Temps de fondu d'une case : « in » à l'activation, « out » au release
const fadeIn = (cell) => Math.max(0, +(cell && cell.fade) || 0);
const fadeOut = (cell) => Math.max(0, +(cell && (cell.fadeOut ?? cell.fade)) || 0);

// Recalcule la sortie à partir de la base et des playbacks actifs, puis l'envoie aux téléphones
function recompute(fade = 0, { restart = false } = {}) {
  const out = {};
  for (const k of ATTRS) {
    let v = base.values[k], ts = base.ts[k];
    for (const pb of playbacks) if (k in pb.values && pb.takenAt > ts) { v = pb.values[k]; ts = pb.takenAt; }
    out[k] = JSON.parse(JSON.stringify(v));
  }
  const effectChanged = out.effect !== state.effect;
  Object.assign(state, out, { fade });
  if (effectChanged || restart) state.effectStart = Date.now();
  const go = playbacks.find(pb => pb.mode === 'go');
  activeCell = go ? go.index : null;
  broadcastState();
}
const latchedList = () => playbacks.filter(pb => pb.mode !== 'go' && !pb.index.startsWith('__')).map(pb => pb.index);

// Réglage manuel (régie, OSC, Art-Net) : écrit dans la base, avec l'instant le plus récent
function setBase(partial, { fade = 0, restart = false } = {}) {
  for (const k of ATTRS) if (k in partial) { base.values[k] = JSON.parse(JSON.stringify(partial[k])); base.ts[k] = tick(); }
  recompute(fade, { restart });
}
// Compatibilité avec le reste du code : manual({...}) = réglage manuel
function manual(partial, opts = {}) { setBase(partial, { fade: partial.fade || 0, restart: !!opts.restart }); }

function takePlayback(index, cell, mode) {
  playbacks = playbacks.filter(pb => pb.index !== index);
  playbacks.push({ index, mode, values: effectivePreset(cell), takenAt: tick() });
}
function releasePlayback(index, fade = 0) {
  const had = playbacks.some(pb => pb.index === index);
  playbacks = playbacks.filter(pb => pb.index !== index);
  if (had) recompute(fade);
  return had;
}
// Release de toutes les cases (le bouton « Release tout » d'une console)
function releaseAll(fade = 0) { playbacks = playbacks.filter(pb => pb.index.startsWith('__')); recompute(fade); }
// « Clear » : la base ne prime plus, les cases actives reprennent la main (comme vider le programmeur)
function clearBase(fade = 0) { for (const k of ATTRS) base.ts[k] = 0; recompute(fade); }

function goCell(index) { // déclenchement « go » quel que soit le mode (Art-Net, aperçu de l'éditeur)
  const cell = show.grid.cells[index];
  if (!cell || !cell.preset) return false;
  playbacks = playbacks.filter(pb => pb.mode !== 'go' || pb.index === index);
  takePlayback(index, cell, 'go');
  recompute(fadeIn(cell), { restart: 'effect' in cell.preset });
  return true;
}
function pressCell(index) {
  const cell = show.grid.cells[index];
  if (!cell || !cell.preset) return false;
  const mode = cell.mode || 'go';
  if (mode === 'toggle' && playbacks.some(pb => pb.index === index)) { releasePlayback(index, fadeOut(cell)); return true; }
  if (mode === 'go') return goCell(index);
  takePlayback(index, cell, mode);
  recompute(fadeIn(cell), { restart: 'effect' in cell.preset });
  return true;
}
function releaseCell(index) {
  const cell = show.grid.cells[index];
  if (cell && (cell.mode || 'go') === 'flash') releasePlayback(index, fadeOut(cell));
  return true;
}
// Met à jour les valeurs d'un playback actif après modification de sa case (éditeur)
function refreshPlayback(index) {
  const pb = playbacks.find(p => p.index === index), cell = show.grid.cells[index];
  if (!pb || !cell) return;
  pb.values = effectivePreset(cell);
  recompute(0);
}
function goColor(i) {
  const c = show.colors[i];
  if (!c) return false;
  setBase({ color: c.color.slice(), dim: state.dim === 0 ? 1 : state.dim }, { fade: show.settings.colorFade || 0 });
  return true;
}
// Flash plein feu (barre d'espace, OSC /flash) : un playback temporaire tout en haut de la pile
function flash(on) {
  if (on) {
    playbacks = playbacks.filter(pb => pb.index !== '__flash');
    playbacks.push({ index: '__flash', mode: 'flash', values: { dim: 1 }, takenAt: tick() });
    recompute(0);
  } else releasePlayback('__flash', 0);
}

function onConnection(ws, role) {
  if (role === 'live') return onLiveConnection(ws);
  if (role === 'admin') {
    let authed = false;
    ws.onmessage = (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!authed) {
        if (m.t === 'auth' && m.password === ADMIN_PASSWORD) {
          authed = true; admins.add(ws);
          console.log(`[régie] connectée depuis ${ws.ip}`);
          ws.send(JSON.stringify({ t: 'auth', ok: true }));
          sendAdminStatus();
        } else {
          console.log(`[régie] mot de passe refusé depuis ${ws.ip}`);
          ws.send(JSON.stringify({ t: 'auth', ok: false })); setTimeout(ws.close, 200);
        }
        return;
      }
      try { handleAdmin(m); } catch (e) { console.error('[régie]', e.message); }
    };
    ws.onclose = () => admins.delete(ws);
    return;
  }

  const id = crypto.randomUUID();
  const client = { ws, code: newCode(), winner: null, cookie: id };
  clients.set(id, client);
  ws.onmessage = (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'ping') {
      ws.send(JSON.stringify({ t: 'pong', c: m.c, s: Date.now() }));
      if (typeof m.rtt === 'number' && m.rtt >= 0 && m.rtt < 20000) client.rtt = m.rtt;   // latence mesurée par le téléphone
    }
    else if (m.t === 'hello') {
      if (typeof m.cookie === 'string' && m.cookie.length < 64) {
        client.cookie = m.cookie;
        for (const [oid, o] of clients) {
          if (oid !== id && o.cookie === m.cookie) { client.code = o.code; client.winner = o.winner; clients.delete(oid); o.ws.close(); }
        }
        for (const w of lastDraw) if (w.cookie === m.cookie) { client.code = w.code; client.winner = w.payload; }
      }
      ws.send(JSON.stringify({ t: 'welcome', code: client.code, media: listMedia(), preload: !!show.settings.preload, texts: publicTexts() }));
      ws.send(JSON.stringify({ t: 'plan', plan: publicPlan() }));
      ws.send(JSON.stringify({ t: 'state', s: publicState() }));
      ws.send(JSON.stringify({ t: 'winner', w: client.winner }));
      sendAdminStatus();
    }
    else if (m.t === 'zone') {   // le participant indique sa zone sur le plan
      client.zone = show.plan.zones.some(z => z.id === m.id) ? String(m.id) : null;
      sendAdminStatus();
    }
  };
  ws.onclose = () => { if (clients.get(id) === client) clients.delete(id); sendAdminStatus(); };
}

const PRESET_GROUPS = {
  color: ['color'], dim: ['dim'], effect: ['effect', 'speed'], media: ['media'], message: ['message'], torch: ['torch'],
};
function handleAdmin(m) {
  switch (m.t) {
    case 'set':
      manual(m.s, { restart: !!m.restart });
      // Mode édition avec « mise à jour auto » : la case sélectionnée enregistre aussitôt ce réglage
      if (m.editCell !== undefined && m.editCell !== null) autoUpdateCell(String(m.editCell), m.s);
      break;
    case 'preview': { // mode édition : envoie la case sélectionnée pour voir le résultat en direct
      const c = show.grid.cells[m.index];
      if (c && c.preset) goCell(String(m.index));
      break;
    }
    case 'eventSave': saveEvent(m.name, m.parts); break;
    case 'eventLoad': loadEvent(m.file, m.parts); break;
    case 'eventDelete': deleteEvent(m.file); break;
    case 'plan': savePlan(m.plan); break;
    case 'eventName': show.eventName = String(m.name || '').slice(0, 80); saveShow(); sendAdminStatus(); break;
    case 'liveSettings': {
      if (m.pin !== undefined) {
        const pin = String(m.pin).replace(/\D/g, '').slice(0, 8);
        if (pin.length >= 4 && pin !== show.settings.livePin) {
          show.settings.livePin = pin;
          for (const l of liveClients) l.close();   // les tablettes devront saisir le nouveau code
        }
      }
      if (m.live) show.settings.live = { ...show.settings.live, ...m.live };
      saveShow(); sendAdminStatus(); break;
    }
    case 'flash': flash(!!m.on); break;
    case 'go': goCell(String(m.index)); break;
    case 'press': pressCell(String(m.index)); break;
    case 'releaseAll': releaseAll(+m.fade || 0); break;
    case 'master': setMaster(m.value); break;
    case 'clearBase': clearBase(+m.fade || 0); break;
    case 'release': releaseCell(String(m.index)); break;
    case 'color':
      goColor(m.index);
      if (m.editCell !== undefined && m.editCell !== null) autoUpdateCell(String(m.editCell), { color: 1, dim: 1 });
      break;
    case 'storeCell': {
      const preset = {};
      for (const g of m.include || Object.keys(PRESET_GROUPS))
        for (const k of PRESET_GROUPS[g] || []) preset[k] = JSON.parse(JSON.stringify(state[k]));
      const old = show.grid.cells[m.index] || {};
      show.grid.cells[m.index] = { ...old, name: m.name ?? old.name ?? '', btn: m.btn ?? old.btn ?? null, fade: +m.fade || 0, preset, include: m.include,
        keepMedia: !(m.include || []).includes('media') && !!old.keepMedia };
      refreshPlayback(String(m.index)); saveShow(); sendAdminStatus(); break;
    }
    case 'updateCell': {
      const c = show.grid.cells[m.index]; if (!c) break;
      if ('name' in m) c.name = String(m.name).slice(0, 40);
      if ('btn' in m) c.btn = m.btn;
      if ('fade' in m) c.fade = Math.max(0, Math.min(60, +m.fade || 0));
      if ('fadeOut' in m) c.fadeOut = Math.max(0, Math.min(60, +m.fadeOut || 0));
      if ('mode' in m) { c.mode = ['go', 'flash', 'toggle'].includes(m.mode) ? m.mode : 'go'; releasePlayback(String(m.index), 0); }
      if ('media' in m) {
        // m.media : nom de fichier, null (= aucun média) ou '__keep__' (= garder le média en cours)
        if (m.media === '__keep__') { delete c.preset.media; c.keepMedia = true; }
        else { c.preset.media = m.media ? String(m.media) : null; c.keepMedia = false; }
        if (c.include) c.include = c.include.filter(g => g !== 'media').concat(c.keepMedia ? [] : ['media']);
        refreshPlayback(String(m.index));
      }
      if ('dim' in m) {
        c.preset.dim = Math.max(0, Math.min(1, +m.dim || 0));
        if (c.include && !c.include.includes('dim')) c.include.push('dim');
        refreshPlayback(String(m.index));
      }
      saveShow(); sendAdminStatus(); break;
    }
    case 'clearCell': delete show.grid.cells[m.index]; releasePlayback(String(m.index), 0); saveShow(); sendAdminStatus(); break;
    case 'moveCell': {
      releasePlayback(String(m.from), 0); releasePlayback(String(m.to), 0);
      const a = show.grid.cells[m.from], b = show.grid.cells[m.to];
      if (a) show.grid.cells[m.to] = a; else delete show.grid.cells[m.to];
      if (b) show.grid.cells[m.from] = b; else delete show.grid.cells[m.from];
      saveShow(); sendAdminStatus(); break;
    }
    case 'grid':
      show.grid.cols = Math.max(1, Math.min(16, m.cols | 0));
      show.grid.rows = Math.max(1, Math.min(16, m.rows | 0));
      saveShow(); sendAdminStatus(); break;
    case 'colors':
      if (Array.isArray(m.colors)) show.colors = m.colors.slice(0, 200).map(c => ({ name: String(c.name || '').slice(0, 40), color: c.color.map(v => Math.max(0, Math.min(255, v | 0))) }));
      saveShow(); sendAdminStatus(); break;
    case 'settings':
      show.settings = { ...show.settings, ...m.settings };
      saveShow(); if (m.settings && m.settings.preload) mediaChanged(); else sendAdminStatus(); break;
    case 'qr': show.qr = { ...show.qr, ...m.qr }; saveShow(); sendAdminStatus(); break;
    case 'source': source = m.source === 'artnet' ? 'artnet' : 'admin'; sendAdminStatus(); break;
    case 'detectNetwork': refreshPrimaryIP().then(sendAdminStatus); break;
    case 'draw': doDraw(m); break;
    case 'clearWinners': clearWinners(); break;
    case 'resetPast': pastWinners = new Set(); sendAdminStatus(); break;
  }
}

// ---------- Édition en direct ----------
// Quand on règle couleur / effet / média… en mode édition, la case sélectionnée est mise à jour
// tout de suite, pour les groupes qu'elle contient (comme un « Update » de console).
function autoUpdateCell(index, partial) {
  const c = show.grid.cells[index];
  if (!c || !c.preset) return;
  const groups = c.include || Object.keys(PRESET_GROUPS);
  let changed = false;
  for (const g of groups) for (const k of PRESET_GROUPS[g] || []) {
    if (k in partial) { c.preset[k] = JSON.parse(JSON.stringify(state[k])); changed = true; }
  }
  if ('media' in partial && groups.includes('media')) c.keepMedia = false;
  if (!changed) return;
  refreshPlayback(index);
  saveShow(); sendAdminStatus();
}

// ---------- Master général ----------
// Multiplie l'intensité de tous les téléphones, sans toucher aux presets (comme un Grand Master).
// Les mouvements de fader arrivent vite : on limite l'envoi à ~30 fois par seconde.
let masterTimer = null;
function setMaster(v) {
  state.master = Math.max(0, Math.min(1, +v || 0));
  if (!masterTimer) masterTimer = setTimeout(() => { masterTimer = null; broadcastState(); }, 33);
}

// ---------- Latence réseau des téléphones ----------
// Aller-retour (ms) mesuré par chaque téléphone : médiane et 90e centile.
function latencyStats() {
  const v = [...clients.values()].map(c => c.rtt).filter(x => typeof x === 'number').sort((a, b) => a - b);
  if (!v.length) return { n: 0 };
  const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  return { n: v.length, median: q(0.5), p90: q(0.9), max: v[v.length - 1] };
}

// La régie reçoit la latence à jour toutes les 5 s (pas à chaque ping : trop de messages avec beaucoup de public)
setInterval(() => { if (admins.size) sendAdminStatus(); }, 5000);

// ---------- Plan de salle (prototype) ----------
// Le plan envoyé aux téléphones : seulement s'il est activé, avec le strict nécessaire.
function publicPlan() {
  const p = show.plan;
  if (!p.enabled || !p.zones.length) return null;
  return { updatedAt: p.updatedAt, title: p.title, zones: p.zones.map(({ id, name, x, y, w, h, color }) => ({ id, name, x, y, w, h, color })) };
}
const clamp01 = (v) => Math.max(0, Math.min(1, +v || 0));
function savePlan(plan) {
  if (!plan || !Array.isArray(plan.zones)) return;
  show.plan = {
    enabled: !!plan.enabled,
    title: String(plan.title || '').slice(0, 80) || 'Où êtes-vous dans la salle ?',
    updatedAt: Date.now(),
    zones: plan.zones.slice(0, 60).map((z, i) => ({
      id: String(z.id || 'z' + i).slice(0, 20), name: String(z.name || 'Zone ' + (i + 1)).slice(0, 30),
      x: clamp01(z.x), y: clamp01(z.y), w: Math.max(0.02, clamp01(z.w)), h: Math.max(0.02, clamp01(z.h)),
      color: Array.isArray(z.color) ? z.color.slice(0, 3).map(v => Math.max(0, Math.min(255, v | 0))) : [255, 178, 62],
    })),
  };
  for (const c of clients.values()) if (c.zone && !show.plan.zones.some(z => z.id === c.zone)) c.zone = null;
  const msg = JSON.stringify({ t: 'plan', plan: publicPlan() });
  for (const c of clients.values()) c.ws.send(msg);
  saveShow(); sendAdminStatus();
}
function zoneCounts() {
  const out = { _none: 0 };
  for (const c of clients.values()) { if (c.zone) out[c.zone] = (out[c.zone] || 0) + 1; else out._none++; }
  return out;
}

// ---------- Textes modifiables (page /textes) ----------
// Les clés et textes par défaut sont dans public/texts.js. Ici on ne garde que les textes changés.
// Cas particulier : « zone.title » est le titre du plan de salle (show.plan.title), partagé avec l'éditeur de plan.
const TEXT_KEY = /^[a-zA-Z0-9_.-]{1,60}$/;
function publicTexts() {
  return { ...show.texts, 'zone.title': show.plan.title };
}
function saveTexts(input) {
  if (!input || typeof input !== 'object') throw new Error('textes manquants');
  const texts = { ...(show.texts || {}) };
  let planChanged = false;
  for (const [k, v] of Object.entries(input)) {
    if (!TEXT_KEY.test(k)) continue;
    const val = typeof v === 'string' ? v.replace(/\r\n/g, '\n').slice(0, 2000) : '';
    if (k === 'zone.title') {
      const title = val.trim().slice(0, 80) || 'Où êtes-vous dans la salle ?';
      if (title !== show.plan.title) { show.plan.title = title; planChanged = true; }
      continue;
    }
    if (val.trim() === '') delete texts[k]; else texts[k] = val;
  }
  show.texts = texts;
  saveShow();
  broadcastTexts();
  if (planChanged) {   // le titre du plan est aussi envoyé avec le plan
    show.plan.updatedAt = Date.now();
    const msg = JSON.stringify({ t: 'plan', plan: publicPlan() });
    for (const c of clients.values()) c.ws.send(msg);
  }
  sendAdminStatus();
}
// Envoie les textes à tous les téléphones et tablettes connectés : ils se mettent à jour sans recharger
function broadcastTexts() {
  const msg = JSON.stringify({ t: 'texts', texts: publicTexts() });
  for (const c of clients.values()) c.ws.send(msg);
  for (const l of liveClients) l.send(msg);
}

// ---------- Événements enregistrés (data/events/*.json) ----------
// Un événement = une copie de la grille, des couleurs et du QR code. Les médias restent dans la médiathèque.
const slug = (t) => String(t || 'evenement').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'evenement';
let eventsCache = null;
function listEvents() {
  if (eventsCache) return eventsCache;
  eventsCache = [];
  for (const f of fs.readdirSync(EVENTS_DIR).filter(f => f.endsWith('.json'))) {
    try {
      const e = JSON.parse(fs.readFileSync(path.join(EVENTS_DIR, f), 'utf8'));
      eventsCache.push({ file: f, name: e.name || f, savedAt: e.savedAt || 0,
        cells: e.grid ? Object.keys(e.grid.cells || {}).length : null, hasColors: !!e.colors, hasQr: !!e.qr, hasTexts: !!e.texts });
    } catch { /* fichier illisible : ignoré */ }
  }
  eventsCache.sort((a, b) => b.savedAt - a.savedAt);
  return eventsCache;
}
function pickParts(parts = {}) {
  const out = {};
  if (parts.grid !== false) out.grid = JSON.parse(JSON.stringify(show.grid));
  if (parts.colors !== false) out.colors = JSON.parse(JSON.stringify(show.colors));
  if (parts.qr !== false) out.qr = JSON.parse(JSON.stringify(show.qr));
  if (parts.texts !== false) out.texts = publicTexts();   // textes des pages participants et Live
  return out;
}
function applyParts(data, parts = {}) {
  if (data.grid && parts.grid !== false) { show.grid = data.grid; releaseAll(0); }
  if (data.colors && parts.colors !== false) show.colors = data.colors;
  if (data.qr && parts.qr !== false) show.qr = { ...show.qr, ...data.qr };
  if (data.texts && parts.texts !== false) { show.texts = {}; saveTexts(data.texts); }
  if (data.name) show.eventName = data.name;
  saveShow(); sendAdminStatus();
}
function saveEvent(name, parts) {
  const clean = String(name || '').trim().slice(0, 80) || 'Événement';
  const data = { format: 'phonelight-event', version: 1, name: clean, savedAt: Date.now(), ...pickParts(parts) };
  fs.writeFileSync(path.join(EVENTS_DIR, slug(clean) + '.json'), JSON.stringify(data, null, 2));
  show.eventName = clean; eventsCache = null; saveShow(); sendAdminStatus();
}
function loadEvent(file, parts) {
  const f = path.join(EVENTS_DIR, path.basename(String(file)));
  if (!f.endsWith('.json') || !fs.existsSync(f)) return;
  applyParts(JSON.parse(fs.readFileSync(f, 'utf8')), parts);
}
function deleteEvent(file) {
  const f = path.join(EVENTS_DIR, path.basename(String(file)));
  if (f.endsWith('.json')) { try { fs.unlinkSync(f); } catch {} }
  eventsCache = null; sendAdminStatus();
}

// ---------- Export / import .zip (pour changer d'ordinateur ou archiver un événement) ----------
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > max) { reject(new Error('fichier trop gros')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
// Médias utilisés par la grille, le QR code (logo)
function usedMedia() {
  const set = new Set();
  for (const c of Object.values(show.grid.cells)) if (c.preset && c.preset.media) set.add(c.preset.media);
  if (show.qr.logo) set.add(show.qr.logo);
  return [...set].filter(n => listMedia().includes(n));
}
function buildExport(opts = {}) {
  const name = String(opts.name || show.eventName || 'evenement').slice(0, 80);
  const data = { format: 'phonelight-event', version: 1, name, savedAt: Date.now(), ...pickParts(opts.parts) };
  const media = opts.media === 'all' ? listMedia() : opts.media === 'none' ? [] : usedMedia();
  data.media = media;
  const entries = [{ name: 'phonelight-event.json', data: Buffer.from(JSON.stringify(data, null, 2)) }];
  for (const m of media) entries.push({ name: 'media/' + m, data: fs.readFileSync(path.join(MEDIA_DIR, m)) });
  const date = new Date().toISOString().slice(0, 10);
  return { zip: createZip(entries), filename: `phonelight-${slug(name)}-${date}.zip` };
}
function inspectImport(buf) {
  const entries = readZip(buf);
  const ev = entries.find(e => /(^|\/)phonelight-event\.json$/.test(e.name));
  if (!ev) throw new Error('Ce zip n\'est pas un export PhoneLight (phonelight-event.json manquant)');
  const data = JSON.parse(ev.data.toString('utf8'));
  const existing = new Set(listMedia());
  const media = entries.filter(e => /(^|\/)media\/[^/]+$/.test(e.name)).map(e => {
    const n = safeName(e.name.split('/').pop());
    return n && { name: n, size: e.data.length, exists: existing.has(n) };
  }).filter(Boolean);
  const id = crypto.randomUUID();
  fs.writeFileSync(path.join(IMPORT_DIR, id + '.zip'), buf);
  // Nettoyage des imports abandonnés de plus d'une heure
  for (const f of fs.readdirSync(IMPORT_DIR)) {
    try { const fp = path.join(IMPORT_DIR, f); if (Date.now() - fs.statSync(fp).mtimeMs > 3600e3) fs.unlinkSync(fp); } catch {}
  }
  return { id, name: data.name || '', savedAt: data.savedAt || 0,
    parts: { grid: !!data.grid, colors: !!data.colors, qr: !!data.qr, texts: !!data.texts },
    cells: data.grid ? Object.keys(data.grid.cells || {}).length : 0, media };
}
function applyImport(opts) {
  const file = path.join(IMPORT_DIR, path.basename(String(opts.id || '')) + '.zip');
  if (!fs.existsSync(file)) throw new Error('Import expiré : renvoyez le fichier');
  const entries = readZip(fs.readFileSync(file));
  const ev = entries.find(e => /(^|\/)phonelight-event\.json$/.test(e.name));
  const data = JSON.parse(ev.data.toString('utf8'));
  const wanted = new Set(opts.media || []);
  let imported = 0, skipped = 0;
  for (const e of entries) {
    if (!/(^|\/)media\/[^/]+$/.test(e.name)) continue;
    const n = safeName(e.name.split('/').pop());
    if (!n || !wanted.has(n)) continue;
    const dest = path.join(MEDIA_DIR, n);
    if (fs.existsSync(dest) && !opts.overwrite) { skipped++; continue; }
    fs.writeFileSync(dest, e.data); imported++;
  }
  applyParts(data, opts.parts || {});
  if (opts.saveAsEvent && data.name) saveEvent(data.name, opts.parts);
  fs.unlink(file, () => {});
  mediaChanged();
  return { ok: true, imported, skipped };
}

// ---------- Page Live (tablette régisseur / client) ----------
// Accès par code PIN, commandes limitées : presets de la grille, et selon les réglages noir / intensité / flash / tirage.
const liveClients = new Set();
function liveStatusMessage() {
  const cells = {};
  for (const [i, c] of Object.entries(show.grid.cells)) {
    if (!c.preset) continue;
    cells[i] = { name: c.name || 'Preset ' + (+i + 1), btn: c.btn || null, mode: c.mode || 'go',
      color: c.preset.color || null, effect: c.preset.effect || null, media: c.keepMedia ? null : c.preset.media || null };
  }
  return JSON.stringify({
    t: 'status', grid: { cols: show.grid.cols, rows: show.grid.rows, cells }, activeCell, latched: latchedList(),
    dim: state.dim, count: clients.size, perms: show.settings.live, eventName: show.eventName || '',
    winners: lastDraw.map(w => w.code), texts: publicTexts(),
  });
}
function sendLiveStatus() {
  if (!liveClients.size) return;
  const msg = liveStatusMessage();
  for (const l of liveClients) l.send(msg);
}
function onLiveConnection(ws) {
  let authed = false;
  ws.onmessage = (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!authed) {
      if (m.t === 'auth' && String(m.pin) === String(show.settings.livePin)) {
        authed = true; liveClients.add(ws);
        ws.send(JSON.stringify({ t: 'auth', ok: true }));
        ws.send(liveStatusMessage()); sendAdminStatus();
      } else { ws.send(JSON.stringify({ t: 'auth', ok: false })); setTimeout(ws.close, 300); }
      return;
    }
    const perms = show.settings.live || {};
    switch (m.t) {
      case 'press': pressCell(String(m.index)); break;
      case 'release': releaseCell(String(m.index)); break;
      case 'dim': if (perms.dim) manual({ dim: Math.max(0, Math.min(1, +m.value || 0)) }); break;
      case 'blackout': if (perms.blackout) manual({ dim: 0 }); break;
      case 'flash': if (perms.flash) flash(!!m.on); break;
      case 'draw': if (perms.draw) doDraw({ count: Math.max(1, +m.count || 1) }); break;
      case 'clearWinners': if (perms.draw) clearWinners(); break;
    }
  };
  ws.onclose = () => { liveClients.delete(ws); sendAdminStatus(); };
}

// ---------- Tirage au sort ----------
function doDraw(opts = {}) {
  const n = Math.max(1, Math.min(1000, parseInt(opts.count || 1, 10)));
  const exclude = opts.excludePast !== false;
  const seen = new Set(), pool = [];
  for (const c of clients.values()) {
    if (seen.has(c.cookie)) continue;
    seen.add(c.cookie);
    if (exclude && pastWinners.has(c.cookie)) continue;
    pool.push(c);
  }
  for (let i = pool.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const winners = new Set(pool.slice(0, n));
  const payload = { text: opts.text || 'GAGNÉ !', media: opts.media || null, color: opts.color || [255, 200, 0] };
  const loser = opts.loserText ? { loser: true, text: opts.loserText, color: [40, 40, 40] } : null;
  lastDraw = [...winners].map(c => ({ code: c.code, cookie: c.cookie, payload }));
  for (const c of clients.values()) {
    if (winners.has(c)) { c.winner = payload; pastWinners.add(c.cookie); } else c.winner = loser;
    c.ws.send(JSON.stringify({ t: 'winner', w: c.winner }));
  }
  console.log(`[tirage] ${winners.size}/${pool.length} gagnant(s) : ${lastDraw.map(w => w.code).join(', ')}`);
  sendAdminStatus();
}
function clearWinners() {
  for (const c of clients.values()) if (c.winner) { c.winner = null; c.ws.send(JSON.stringify({ t: 'winner', w: null })); }
  lastDraw = []; sendAdminStatus();
}

// ---------- Commandes OSC (aussi utilisées par l'API HTTP) ----------
// Préfixe /phonelight facultatif. Un argument 0 (relâchement de bouton) est ignoré pour les déclencheurs.
const EFFECT_IDS = ['none', 'strobe', 'strobe_random', 'pulse', 'wave', 'sparkle', 'rainbow', 'colorcycle', 'random', 'wave_x', 'wave_y', 'zonecolor'];
function oscCommand(address, args = []) {
  const parts = address.replace(/^\/phonelight/i, '').split('/').filter(Boolean).map(s => s.toLowerCase());
  const [cmd, sub] = parts;
  const a0 = args[0];
  const released = typeof a0 === 'number' && a0 === 0;
  const num = (v) => (typeof v === 'number' ? v : parseFloat(v));
  const toLevel = (v) => { const x = num(v); return isNaN(x) ? null : Math.max(0, Math.min(1, x > 1 ? x / 100 : x)); };
  switch (cmd) {
    case 'preset': case 'go': case 'cell': {
      // /preset/3 [1|0]  (appui / relâchement)   ou   /preset 3
      const n = parseInt(sub ?? a0, 10);
      if (isNaN(n)) return false;
      const isRelease = sub !== undefined ? released : (typeof args[1] === 'number' && args[1] === 0);
      return isRelease ? releaseCell(String(n - 1)) : pressCell(String(n - 1));
    }
    case 'color': case 'couleur': {
      if (args.length >= 3) { manual({ color: args.slice(0, 3).map(v => { const x = num(v); return Math.round(x <= 1 && args.every(y => num(y) <= 1) ? x * 255 : x); }), dim: state.dim || 1 }); return true; }
      if (released) return true;
      if (sub && isNaN(+sub)) { const i = show.colors.findIndex(c => c.name.toLowerCase() === decodeURIComponent(sub)); return goColor(i); }
      const n = parseInt(sub ?? a0, 10); return !isNaN(n) && goColor(n - 1);
    }
    case 'dim': case 'intensity': { const l = toLevel(sub ?? a0); if (l === null) return false; manual({ dim: l }); return true; }
    case 'blackout': case 'noir': if (released) return true; manual({ dim: 0 }); return true;
    // Release : /release (toutes les cases) ou /release/N (une case) — Clear : la base ne prime plus
    case 'release': {
      if (released) return true;
      if (sub !== undefined) { const n = parseInt(sub, 10); if (isNaN(n)) return false; const c = show.grid.cells[String(n - 1)]; releasePlayback(String(n - 1), fadeOut(c)); return true; }
      releaseAll(0); return true;
    }
    case 'clear': if (released) return true; clearBase(0); return true;
    // Master : /phonelight/master 75  ou  /phonelight/master/75  (0 à 100 ; une valeur ≤ 1 est lue comme 0.0 à 1.0)
    case 'master': {
      const x = num(sub ?? a0);
      if (isNaN(x)) return false;
      setMaster(x > 1 ? x / 100 : x); return true;
    }
    case 'full': case 'plein': if (released) return true; manual({ dim: 1 }); return true;
    case 'flash': flash(a0 === undefined ? true : !!num(a0)); return true;
    case 'strobe':
      if (released) return true;
      manual({ effect: sub === 'random' || sub === 'aleatoire' ? 'strobe_random' : sub === 'off' ? 'none' : 'strobe', dim: state.dim || 1 }, { restart: true });
      return true;
    case 'effect': case 'effet': {
      if (released) return true;
      const id = (sub || String(a0 || '')).toLowerCase();
      if (!EFFECT_IDS.includes(id)) return false;
      manual({ effect: id }, { restart: true }); return true;
    }
    case 'speed': case 'vitesse': { const x = num(sub ?? a0); if (isNaN(x)) return false; manual({ speed: Math.max(0.05, Math.min(10, x)) }); return true; }
    case 'media': {
      if (released) return true;
      if (sub === 'off' || sub === 'stop') { manual({ media: null }); return true; }
      const list = listMedia();
      const n = parseInt(sub ?? a0, 10);
      const name = !isNaN(n) ? list[n - 1] : list.find(f => f.toLowerCase() === String(a0 || sub || '').toLowerCase());
      if (!name) return false; manual({ media: name }); return true;
    }
    case 'message': {
      if (sub === 'clear' || sub === 'off') { manual({ message: '' }); return true; }
      manual({ message: String(a0 ?? '') }); return true;
    }
    case 'torch': case 'torche': manual({ torch: a0 === undefined ? !state.torch : !!num(a0) }); return true;
    case 'draw': case 'tirage':
      if (sub === 'clear') { clearWinners(); return true; }
      if (released) return true;
      doDraw({ count: parseInt(sub ?? a0 ?? 1, 10) || 1 }); return true;
  }
  return false;
}

// Décodage OSC 1.0 (messages et bundles)
function oscParse(buf, out = []) {
  let off = 0;
  const str = () => { const end = buf.indexOf(0, off); const s = buf.toString('utf8', off, end); off = (end + 4) & ~3; return s; };
  const address = str();
  if (address === '#bundle') {
    off += 8; // timetag
    while (off + 4 <= buf.length) { const size = buf.readInt32BE(off); off += 4; oscParse(buf.subarray(off, off + size), out); off += size; }
    return out;
  }
  const tags = off < buf.length ? str() : ',';
  const args = [];
  for (const t of tags.slice(1)) {
    if (t === 'i') { args.push(buf.readInt32BE(off)); off += 4; }
    else if (t === 'f') { args.push(buf.readFloatBE(off)); off += 4; }
    else if (t === 's' || t === 'S') args.push(str());
    else if (t === 'b') { const n = buf.readInt32BE(off); off += 4 + ((n + 3) & ~3); }
    else if (t === 'h') { args.push(Number(buf.readBigInt64BE(off))); off += 8; }
    else if (t === 'd') { args.push(buf.readDoubleBE(off)); off += 8; }
    else if (t === 'T') args.push(1); else if (t === 'F') args.push(0);
  }
  out.push({ address, args });
  return out;
}
if (OSC_PORT) {
  const osc = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  osc.on('message', (msg) => {
    try {
      for (const m of oscParse(msg)) {
        const ok = oscCommand(m.address, m.args);
        console.log(`[osc] ${m.address} ${m.args.join(' ')}${ok ? '' : '  (inconnu)'}`);
      }
    } catch (e) { console.error('[osc] paquet invalide'); }
  });
  osc.on('error', (e) => console.error('[osc]', e.message));
  osc.bind(OSC_PORT, () => console.log(`[osc] écoute UDP ${OSC_PORT}`));
}

// ---------- Entrée Art-Net (optionnelle) ----------
// 1 gradateur | 2 R | 3 V | 4 B | 5 média | 6 torche | 7 tirage | 8 preset de la grille (1-255)
if (ARTNET) {
  const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  let last = null, lastDrawCh = 0, lastCellCh = 0, pending = false;
  udp.on('message', (msg) => {
    if (source !== 'artnet') return;
    if (msg.length < 18 || msg.toString('ascii', 0, 7) !== 'Art-Net' || msg.readUInt16LE(8) !== 0x5000) return;
    if (msg.readUInt16LE(14) !== ARTNET_UNIVERSE) return;
    const dmx = msg.subarray(18, 18 + msg.readUInt16BE(16));
    const a = ARTNET_ADDRESS - 1, ch = (i) => dmx[a + i] || 0;
    if (ch(6) > 127 && lastDrawCh <= 127) doDraw({ count: 1 });
    lastDrawCh = ch(6);
    if (ch(7) !== lastCellCh) { lastCellCh = ch(7); if (ch(7) > 0) { goCell(String(ch(7) - 1)); last = null; return; } }
    if (ch(7) > 0) return; // un preset est actif : il garde la main
    const media = listMedia();
    const next = { dim: ch(0) / 255, color: [ch(1), ch(2), ch(3)], media: ch(4) > 0 ? (media[ch(4) - 1] || null) : null, torch: ch(5) > 127 };
    const key = JSON.stringify(next);
    if (key === last) return;
    last = key;
    // Valeurs écrites dans la base (comme un réglage manuel), au maximum ~40 fois par seconde
    for (const k of Object.keys(next)) { base.values[k] = next[k]; base.ts[k] = tick(); }
    base.values.effect = 'none'; base.ts.effect = tick();
    if (!pending) { pending = true; setTimeout(() => { pending = false; recompute(0); }, 25); }
  });
  udp.on('error', (e) => console.error('[artnet]', e.message));
  udp.bind(6454, () => console.log(`[artnet] écoute UDP 6454, univers ${ARTNET_UNIVERSE}, adresse ${ARTNET_ADDRESS}`));
}

setInterval(() => { for (const c of clients.values()) { try { c.ws.socket.write(Buffer.from([0x89, 0])); } catch { c.ws.close(); } } }, 15000);

setInterval(refreshPrimaryIP, 15000);   // suit les changements de réseau (maison -> salle de congrès)

server.listen(PORT, '0.0.0.0', async () => {
  await refreshPrimaryIP();
  const ips = localIPs();
  console.log('PhoneLight v0.8 démarré');
  console.log(`  Régie sur ce PC : http://localhost:${PORT}/admin`);
  console.log(`  Page Live       : /live   (code PIN : ${show.settings.livePin})`);
  console.log(`  Textes (CMS)    : http://localhost:${PORT}/textes`);
  for (const n of networkList()) console.log(`  Réseau local    : http://${n.address}:${PORT}/   ${n.label}${n.primary ? '  <- adresse détectée (à utiliser)' : ''}`);
  if (!ips.length) console.log('  Aucun réseau détecté : connectez le PC au Wi-Fi ou à l\'Ethernet.');
  console.log(`  Mot de passe régie : ${ADMIN_PASSWORD === 'regie' ? 'regie (à changer avec ADMIN_PASSWORD=...)' : '(défini)'}`);
});
