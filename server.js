const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 👉 INCOLLA QUI LA TUA CHIAVE API DI TMDB (tra le virgolette)
const TMDB_API_KEY = process.env.TMDB_API_KEY || "e2ef9179e8d8bdb1dfe5bac7ffa12067";
const PORT = process.env.PORT || 3000;

const rooms = new Map(); // code -> room object
const ROUND_DURATION_MS = 45000; // 45 secondi a round
const MAX_ROUNDS = 8;

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function normalizeTitle(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function checkGuess(guess, titles) {
  const g = normalizeTitle(guess);
  if (g.length < 2) return false;
  return titles.some(t => {
    const nt = normalizeTitle(t);
    if (!nt) return false;
    if (g === nt) return true;
    // Accetta piccole omissioni su titoli lunghi (es. senza "il", "the" o sottotitolo)
    if (nt.length >= 6 && g.length >= Math.max(4, Math.floor(nt.length * 0.65)) && nt.includes(g)) return true;
    return false;
  });
}

async function fetchRandomMovie() {
  // Pesca tra film popolari/conosciuti (pagine 1-12) così non escono titoli impossibili
  for (let attempt = 0; attempt < 8; attempt++) {
    const page = Math.floor(Math.random() * 12) + 1;
    const discoverUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${TMDB_API_KEY}&language=it-IT&sort_by=popularity.desc&vote_count.gte=1200&include_adult=false&page=${page}`;
    const res = await fetch(discoverUrl);
    if (!res.ok) throw new Error('Errore TMDB discover: ' + res.status);
    const data = await res.json();
    const list = (data.results || []).filter(m => m.id && m.title);
    if (!list.length) continue;

    const movie = list[Math.floor(Math.random() * list.length)];
    // Chiede TUTTE le immagini del film (senza filtro lingua) per avere tutti i fotogrammi senza testo
    const imgUrl = `https://api.themoviedb.org/3/movie/${movie.id}/images?api_key=${TMDB_API_KEY}`;
    const imgRes = await fetch(imgUrl);
    if (!imgRes.ok) continue;
    const imgData = await imgRes.json();

    // Solo backdrops SENZA testo (iso_639_1 === null) — niente locandine né copertine con titolo
    let frames = (imgData.backdrops || []).filter(b => b.file_path && b.iso_639_1 === null && b.width >= 800);
    if (frames.length === 0) continue;

    // Scarta il primo backdrop (di solito il più iconico/promozionale) se ce ne sono almeno 3
    if (frames.length >= 3) frames = frames.slice(1);
    const chosen = frames[Math.floor(Math.random() * frames.length)];

    return {
      id: movie.id,
      title: movie.title,
      originalTitle: movie.original_title,
      year: (movie.release_date || '').slice(0, 4),
      overview: movie.overview || '',
      imageUrl: `https://image.tmdb.org/t/p/w1280${chosen.file_path}`,
      // Punto di zoom casuale per nascondere il soggetto centrale
      cropX: Math.floor(Math.random() * 60) + 20, // 20% - 80%
      cropY: Math.floor(Math.random() * 60) + 20,
      titlesToMatch: [movie.title, movie.original_title].filter(Boolean)
    };
  }
  throw new Error('Impossibile trovare un film con fotogrammi senza testo. Riprova.');
}

function sanitizeRoom(room, playerId) {
  const now = Date.now();
  if (room.state === 'playing' && now >= room.roundEndsAt) {
    finishRound(room);
  }

  const players = Object.values(room.players)
    .map(p => ({
      id: p.id,
      name: p.name,
      score: p.score,
      guessedThisRound: p.guessedThisRound,
      attempts: p.attempts
    }))
    .sort((a, b) => b.score - a.score);

  const me = room.players[playerId] || null;
  const elapsed = room.roundStartedAt ? Math.max(0, now - room.roundStartedAt) : 0;
  const remainingSec = room.state === 'playing' ? Math.max(0, Math.ceil((room.roundEndsAt - now) / 1000)) : 0;

  return {
    code: room.code,
    state: room.state, // lobby | playing | reveal | ended
    hostId: room.hostId,
    round: room.round,
    maxRounds: room.maxRounds,
    remainingSec,
    elapsedSec: Math.floor(elapsed / 1000),
    players,
    me,
    movie: room.currentMovie
      ? {
          imageUrl: room.currentMovie.imageUrl,
          cropX: room.currentMovie.cropX,
          cropY: room.currentMovie.cropY,
          // Rivela anno/titolo solo quando il round è finito o l'utente ha già indovinato
          year: room.state === 'reveal' || elapsed > 20000 ? room.currentMovie.year : null,
          title: room.state === 'reveal' || room.state === 'ended' ? room.currentMovie.title : null,
          originalTitle: room.state === 'reveal' || room.state === 'ended' ? room.currentMovie.originalTitle : null
        }
      : null,
    lastWinner: room.lastWinner || null,
    error: room.lastError || null
  };
}

function finishRound(room) {
  if (room.state !== 'playing') return;
  room.state = 'reveal';
  room.roundEndsAt = Date.now();
}

async function startNextRound(room) {
  room.lastError = null;
  room.round += 1;
  if (room.round > room.maxRounds) {
    room.state = 'ended';
    return;
  }
  const movie = await fetchRandomMovie();
  room.currentMovie = movie;
  room.lastWinner = null;
  room.roundStartedAt = Date.now();
  room.roundEndsAt = Date.now() + ROUND_DURATION_MS;
  room.state = 'playing';
  for (const p of Object.values(room.players)) {
    p.guessedThisRound = false;
    p.attempts = 0;
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1e5) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  // Serve la pagina principale
  if (req.method === 'GET' && url.pathname === '/') {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }

  try {
    // Crea stanza
    if (req.method === 'POST' && url.pathname === '/api/create') {
      const { name } = await readJson(req);
      const cleanName = (name || 'Giocatore').trim().slice(0, 20) || 'Giocatore';
      let code = makeCode();
      while (rooms.has(code)) code = makeCode();
      const playerId = crypto.randomUUID();
      const room = {
        code,
        hostId: playerId,
        state: 'lobby',
        round: 0,
        maxRounds: MAX_ROUNDS,
        players: {
          [playerId]: { id: playerId, name: cleanName, score: 0, guessedThisRound: false, attempts: 0 }
        },
        currentMovie: null,
        roundStartedAt: 0,
        roundEndsAt: 0,
        lastWinner: null,
        lastError: null
      };
      rooms.set(code, room);
      return sendJson(res, 200, { playerId, room: sanitizeRoom(room, playerId) });
    }

    // Entra in stanza
    if (req.method === 'POST' && url.pathname === '/api/join') {
      const { code, name } = await readJson(req);
      const roomCode = (code || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return sendJson(res, 404, { error: 'Stanza non trovata. Controlla il codice.' });
      const cleanName = (name || 'Giocatore').trim().slice(0, 20) || 'Giocatore';
      const playerId = crypto.randomUUID();
      room.players[playerId] = { id: playerId, name: cleanName, score: 0, guessedThisRound: false, attempts: 0 };
      return sendJson(res, 200, { playerId, room: sanitizeRoom(room, playerId) });
    }

    // Stato stanza (polling ogni secondo)
    if (req.method === 'GET' && url.pathname === '/api/state') {
      const code = (url.searchParams.get('code') || '').trim().toUpperCase();
      const playerId = url.searchParams.get('playerId') || '';
      const room = rooms.get(code);
      if (!room) return sendJson(res, 404, { error: 'Stanza scaduta o inesistente.' });
      return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });
    }

    // Avvia partita / prossimo round (solo host)
    if (req.method === 'POST' && url.pathname === '/api/start') {
      const { code, playerId } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room) return sendJson(res, 404, { error: 'Stanza non trovata.' });
      if (room.hostId !== playerId) return sendJson(res, 403, { error: 'Solo chi ha creato la stanza può avviare.' });
      if (room.state === 'ended') {
        room.round = 0;
        for (const p of Object.values(room.players)) p.score = 0;
      }
      await startNextRound(room);
      return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });
    }

    // Invia tentativo
    if (req.method === 'POST' && url.pathname === '/api/guess') {
      const { code, playerId, guess } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room || !room.players[playerId]) return sendJson(res, 404, { error: 'Stanza o giocatore non trovato.' });
      if (room.state !== 'playing') return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });

      const player = room.players[playerId];
      if (player.guessedThisRound) return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });

      player.attempts += 1;
      const isCorrect = checkGuess(guess, room.currentMovie.titlesToMatch);
      if (isCorrect) {
        const remaining = Math.max(0, room.roundEndsAt - Date.now());
        const points = Math.max(100, Math.round(100 + (remaining / ROUND_DURATION_MS) * 400));
        player.score += points;
        player.guessedThisRound = true;
        if (!room.lastWinner) room.lastWinner = player.name;

        // Se tutti hanno indovinato, chiude subito il round
        const everyoneDone = Object.values(room.players).every(p => p.guessedThisRound);
        if (everyoneDone) finishRound(room);
        return sendJson(res, 200, { correct: true, points, room: sanitizeRoom(room, playerId) });
      }
      return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });
    }

    sendJson(res, 404, { error: 'Percorso non trovato' });
  } catch (err) {
    console.error('ERRORE SERVER:', err);
    sendJson(res, 500, { error: err.message || 'Errore interno del server' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🎬 Indovina il Film v2 pronto!`);
  console.log(`   Sul PC:  http://localhost:${PORT}`);
  console.log(`   Rete:    usa Cloudflare Tunnel su http://localhost:${PORT}\n`);
  if (TMDB_API_KEY === 'LA_TUA_API_KEY_TMDB') {
    console.log('⚠️  ATTENZIONE: ricordati di incollare la tua chiave API di TMDB in server.js!\n');
  }
});