const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 👉 INCOLLA QUI LA TUA CHIAVE API DI TMDB (tra le virgolette)
const TMDB_API_KEY = process.env.TMDB_API_KEY || "e2ef9179e8d8bdb1dfe5bac7ffa12067";
const PORT = process.env.PORT || 3000;

const rooms = new Map(); // code -> room object
const ROUND_DURATION_MS = 40000; // 40 secondi a round
const BLUR_DURATION_MS = 20000;  // Sfocatura / pixel completati dopo 20 secondi (a metà round)
const ALLOWED_ROUNDS = [5, 10, 20];
const ALLOWED_DIFFICULTIES = ['easy', 'medium', 'hard'];
const ALLOWED_MODES = ['blur', 'clear', 'pixel'];

// Configurazione filtri TMDB per le 3 categorie (solo film più famosi)
const CATEGORIES = {
  marvel: {
    label: 'Marvel',
    params: 'with_companies=420|7505&sort_by=vote_count.desc&vote_count.gte=2500',
    maxPage: 3
  },
  disney_pixar: {
    label: 'Disney & Pixar',
    // SOLO film di animazione (with_genres=16) di Disney e Pixar più famosi
    params: 'with_companies=2|3|6125&with_genres=16&sort_by=vote_count.desc&vote_count.gte=2500',
    maxPage: 4
  },
  star_wars: {
    label: 'Star Wars',
    params: 'with_companies=1&with_keywords=11426|10256&sort_by=vote_count.desc&vote_count.gte=1500',
    maxPage: 1
  }
};

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

// Estrae solo il titolo principale senza sottotitoli (es. "Toy Story 3 - La grande fuga" -> "Toy Story 3")
function getShortTitle(title) {
  if (!title) return '';
  let short = title.split(/\s*[:\-–—]\s*/)[0].trim();
  if (short.length < 3) short = title;
  return short;
}

function normalizeTitle(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(il|lo|la|i|gli|le|un|uno|una|del|dello|della|dei|degli|delle|di|da|in|e|ed|the|a|an|of|and)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeChar(ch) {
  return (ch || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function checkGuess(guess, titles) {
  const g = normalizeTitle(guess);
  if (g.length < 2) return false;
  const gWords = g.split(' ').filter(Boolean);

  return titles.some(t => {
    const nt = normalizeTitle(t);
    if (!nt) return false;
    if (g === nt) return true;
    if (nt.length >= 5 && g.length >= Math.max(4, Math.floor(nt.length * 0.6)) && (nt.includes(g) || g.includes(nt))) {
      return true;
    }
    const ntWords = nt.split(' ').filter(Boolean);
    if (gWords.length >= 2 && gWords.every(w => ntWords.includes(w))) {
      return true;
    }
    return false;
  });
}

function buildHintSchedule(shortTitle) {
  const chars = Array.from(shortTitle || '');
  const letterIndices = [];
  for (let i = 0; i < chars.length; i++) {
    if (/[a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/.test(chars[i])) {
      letterIndices.push(i);
    }
  }
  for (let i = letterIndices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [letterIndices[i], letterIndices[j]] = [letterIndices[j], letterIndices[i]];
  }
  const maxReveal = Math.max(1, Math.floor(letterIndices.length * 0.45));
  return letterIndices.slice(0, maxReveal);
}

// Maschera lettere sul titolo corto includendo sia gli indizi a tempo (hint) sia le lettere trovate dal giocatore (matched)
function buildTitleMask(shortTitle, revealOrder, elapsedMs, matchedIndicesSet) {
  const chars = Array.from(shortTitle || '');
  const totalHints = revealOrder.length;
  const startMs = 5000;
  const endMs = ROUND_DURATION_MS - 6000;
  let countToReveal = 0;
  if (elapsedMs >= startMs && totalHints > 0) {
    const progress = Math.min(1, (elapsedMs - startMs) / (endMs - startMs));
    countToReveal = Math.floor(progress * totalHints);
  }
  const revealedSet = new Set(revealOrder.slice(0, countToReveal));

  return chars.map((ch, idx) => {
    const isAlphaNum = /[a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/.test(ch);
    if (!isAlphaNum) return { type: 'sep', char: ch };
    if (matchedIndicesSet && matchedIndicesSet.has(idx)) {
      return { type: 'matched', char: ch.toUpperCase() };
    }
    if (revealedSet.has(idx)) {
      return { type: 'hint', char: ch.toUpperCase() };
    }
    return { type: 'blank', char: '' };
  });
}

async function fetchRandomMovie(categoryKey = 'disney_pixar', difficulty = 'medium', usedIds = []) {
  const cat = CATEGORIES[categoryKey] || CATEGORIES.disney_pixar;

  for (let attempt = 0; attempt < 15; attempt++) {
    const page = Math.floor(Math.random() * cat.maxPage) + 1;
    const discoverUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${TMDB_API_KEY}&language=it-IT&include_adult=false&${cat.params}&page=${page}`;
    const res = await fetch(discoverUrl);
    if (!res.ok) throw new Error('Errore TMDB discover: ' + res.status);
    const data = await res.json();
    let list = (data.results || []).filter(m => m.id && m.title && !usedIds.includes(m.id));
    if (!list.length) {
      list = (data.results || []).filter(m => m.id && m.title);
    }
    if (!list.length) continue;

    const movie = list[Math.floor(Math.random() * list.length)];
    const imgUrl = `https://api.themoviedb.org/3/movie/${movie.id}/images?api_key=${TMDB_API_KEY}`;
    const imgRes = await fetch(imgUrl);
    if (!imgRes.ok) continue;
    const imgData = await imgRes.json();

    let frames = (imgData.backdrops || []).filter(b => b.file_path && b.iso_639_1 === null && b.width >= 800);
    if (frames.length === 0) continue;

    frames.sort((a, b) => (a.vote_count || 0) - (b.vote_count || 0));

    if (difficulty === 'easy') {
      if (frames.length >= 6) frames = frames.slice(0, Math.min(frames.length, 10));
    } else if (difficulty === 'medium') {
      if (frames.length >= 8) frames = frames.slice(0, Math.ceil(frames.length * 0.6));
      else if (frames.length >= 4) frames = frames.slice(0, frames.length - 2);
    } else {
      if (frames.length >= 8) frames = frames.slice(0, Math.max(3, Math.ceil(frames.length * 0.35)));
      else if (frames.length >= 3) frames = frames.slice(0, frames.length - 1);
    }

    const chosen = frames[Math.floor(Math.random() * frames.length)];
    const shortTitle = getShortTitle(movie.title);

    return {
      id: movie.id,
      title: movie.title,
      shortTitle,
      originalTitle: movie.original_title,
      year: (movie.release_date || '').slice(0, 4),
      overview: movie.overview || '',
      imageUrl: `https://image.tmdb.org/t/p/w1280${chosen.file_path}`,
      cropX: Math.floor(Math.random() * 68) + 16,
      cropY: Math.floor(Math.random() * 68) + 16,
      titlesToMatch: [
        movie.title,
        shortTitle,
        movie.original_title,
        getShortTitle(movie.original_title)
      ].filter(Boolean),
      hintOrder: buildHintSchedule(shortTitle)
    };
  }
  throw new Error('Impossibile trovare un film con fotogrammi senza testo. Riprova.');
}

function sanitizeRoom(room, playerId) {
  const now = Date.now();
  if (room.state === 'playing' && now >= room.roundEndsAt) {
    finishRound(room);
  }

  const allPlayers = Object.values(room.players);
  const players = allPlayers
    .map(p => ({
      id: p.id,
      name: p.name,
      score: p.score,
      guessedThisRound: p.guessedThisRound,
      votedSkip: Boolean(p.votedSkip),
      attempts: p.attempts
    }))
    .sort((a, b) => b.score - a.score);

  const me = room.players[playerId] || null;
  const myMatchedSet = new Set((me && me.matchedIndices) ? me.matchedIndices : []);
  const elapsed = room.roundStartedAt ? Math.max(0, now - room.roundStartedAt) : 0;
  const remainingSec = room.state === 'playing' ? Math.max(0, Math.ceil((room.roundEndsAt - now) / 1000)) : 0;

  const skipVotes = allPlayers.filter(p => p.votedSkip).length;
  const totalPlayers = allPlayers.length;

  return {
    code: room.code,
    category: room.category,
    categoryLabel: (CATEGORIES[room.category] || CATEGORIES.disney_pixar).label,
    difficulty: room.difficulty,
    imageMode: room.imageMode,
    roundDurationSec: ROUND_DURATION_MS / 1000,
    blurDurationSec: BLUR_DURATION_MS / 1000,
    state: room.state,
    hostId: room.hostId,
    round: Math.min(room.round, room.maxRounds),
    maxRounds: room.maxRounds,
    remainingSec,
    elapsedSec: Math.floor(elapsed / 1000),
    skipVotes,
    totalPlayers,
    skippedByVote: Boolean(room.skippedByVote),
    players,
    me: me ? {
      id: me.id,
      name: me.name,
      score: me.score,
      guessedThisRound: me.guessedThisRound,
      votedSkip: Boolean(me.votedSkip)
    } : null,
    movie: room.currentMovie
      ? {
          imageUrl: room.currentMovie.imageUrl,
          cropX: room.currentMovie.cropX,
          cropY: room.currentMovie.cropY,
          titleMask: buildTitleMask(
            room.currentMovie.shortTitle || room.currentMovie.title,
            room.currentMovie.hintOrder || [],
            room.state === 'reveal' ? ROUND_DURATION_MS : elapsed,
            myMatchedSet
          ),
          year: room.state === 'reveal' || elapsed >= BLUR_DURATION_MS ? room.currentMovie.year : null,
          title: room.state === 'reveal' || room.state === 'ended' ? room.currentMovie.title : null,
          originalTitle: room.state === 'reveal' || room.state === 'ended' ? room.currentMovie.originalTitle : null
        }
      : null,
    lastWinner: room.lastWinner || null,
    error: room.lastError || null
  };
}

function finishRound(room, skipped = false) {
  if (room.state !== 'playing') return;
  room.state = 'reveal';
  room.skippedByVote = skipped;
  room.roundEndsAt = Date.now();
}

async function startNextRound(room) {
  room.lastError = null;
  room.skippedByVote = false;
  if (room.round >= room.maxRounds) {
    room.state = 'ended';
    return;
  }
  room.round += 1;
  const movie = await fetchRandomMovie(room.category, room.difficulty, room.usedMovieIds);
  room.usedMovieIds.push(movie.id);
  room.currentMovie = movie;
  room.lastWinner = null;
  room.roundStartedAt = Date.now();
  room.roundEndsAt = Date.now() + ROUND_DURATION_MS;
  room.state = 'playing';
  for (const p of Object.values(room.players)) {
    p.guessedThisRound = false;
    p.votedSkip = false;
    p.attempts = 0;
    p.matchedIndices = [];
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

  if (req.method === 'GET' && url.pathname === '/') {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }

  try {
    if (req.method === 'POST' && url.pathname === '/api/create') {
      const { name, category, maxRounds, imageMode, difficulty } = await readJson(req);
      const cleanName = (name || 'Giocatore').trim().slice(0, 20) || 'Giocatore';
      const validCategory = CATEGORIES[category] ? category : 'disney_pixar';
      const parsedRounds = Number(maxRounds);
      const validRounds = ALLOWED_ROUNDS.includes(parsedRounds) ? parsedRounds : 10;
      const validImageMode = ALLOWED_MODES.includes(imageMode) ? imageMode : 'blur';
      const validDifficulty = ALLOWED_DIFFICULTIES.includes(difficulty) ? difficulty : 'medium';

      let code = makeCode();
      while (rooms.has(code)) code = makeCode();
      const playerId = crypto.randomUUID();
      const room = {
        code,
        category: validCategory,
        difficulty: validDifficulty,
        maxRounds: validRounds,
        imageMode: validImageMode,
        usedMovieIds: [],
        hostId: playerId,
        state: 'lobby',
        round: 0,
        skippedByVote: false,
        players: {
          [playerId]: { id: playerId, name: cleanName, score: 0, guessedThisRound: false, votedSkip: false, attempts: 0, matchedIndices: [] }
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

    if (req.method === 'POST' && url.pathname === '/api/join') {
      const { code, name } = await readJson(req);
      const roomCode = (code || '').trim().toUpperCase();
      const room = rooms.get(roomCode);
      if (!room) return sendJson(res, 404, { error: 'Stanza non trovata. Controlla il codice.' });
      const cleanName = (name || 'Giocatore').trim().slice(0, 20) || 'Giocatore';
      const playerId = crypto.randomUUID();
      room.players[playerId] = { id: playerId, name: cleanName, score: 0, guessedThisRound: false, votedSkip: false, attempts: 0, matchedIndices: [] };
      return sendJson(res, 200, { playerId, room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'GET' && url.pathname === '/api/state') {
      const code = (url.searchParams.get('code') || '').trim().toUpperCase();
      const playerId = url.searchParams.get('playerId') || '';
      const room = rooms.get(code);
      if (!room) return sendJson(res, 404, { error: 'Stanza scaduta o inesistente.' });
      return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/start') {
      const { code, playerId } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room) return sendJson(res, 404, { error: 'Stanza non trovata.' });
      if (room.hostId !== playerId) return sendJson(res, 403, { error: 'Solo chi ha creato la stanza può avviare.' });
      if (room.state === 'ended') {
        room.round = 0;
        room.usedMovieIds = [];
        for (const p of Object.values(room.players)) {
          p.score = 0;
          p.matchedIndices = [];
        }
      }
      await startNextRound(room);
      return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/skip') {
      const { code, playerId } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room || !room.players[playerId]) return sendJson(res, 404, { error: 'Stanza o giocatore non trovato.' });
      if (room.state !== 'playing') return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });

      const player = room.players[playerId];
      player.votedSkip = !player.votedSkip;

      const allPlayers = Object.values(room.players);
      const everyoneSkipped = allPlayers.length > 0 && allPlayers.every(p => p.votedSkip);
      if (everyoneSkipped) {
        finishRound(room, true);
      }
      return sendJson(res, 200, { skipped: everyoneSkipped, room: sanitizeRoom(room, playerId) });
    }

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

        const everyoneDone = Object.values(room.players).every(p => p.guessedThisRound);
        if (everyoneDone) finishRound(room, false);
        return sendJson(res, 200, { correct: true, points, room: sanitizeRoom(room, playerId) });
      }

      // Se la risposta è sbagliata, controlla lettera per lettera e salva quelle messe al posto giusto!
      const shortChars = Array.from(room.currentMovie.shortTitle || '');
      const typedLetters = (guess || '').replace(/[^a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/g, '');
      const matchedSet = new Set(player.matchedIndices || []);
      let newlyMatched = 0;
      let cursor = 0;

      for (let i = 0; i < shortChars.length; i++) {
        const ch = shortChars[i];
        if (!/[a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/.test(ch)) continue;
        const userCh = typedLetters[cursor];
        if (userCh && normalizeChar(userCh) === normalizeChar(ch)) {
          if (!matchedSet.has(i)) {
            matchedSet.add(i);
            newlyMatched += 1;
          }
        }
        cursor++;
      }
      player.matchedIndices = Array.from(matchedSet);

      return sendJson(res, 200, { correct: false, newlyMatched, room: sanitizeRoom(room, playerId) });
    }

    sendJson(res, 404, { error: 'Percorso non trovato' });
  } catch (err) {
    console.error('ERRORE SERVER:', err);
    sendJson(res, 500, { error: err.message || 'Errore interno del server' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🎬 Indovina il Film pronto su porta ${PORT}`);
});
