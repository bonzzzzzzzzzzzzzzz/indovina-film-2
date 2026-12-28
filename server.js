const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TMDB_API_KEY = process.env.TMDB_API_KEY || "e2ef9179e8d8bdb1dfe5bac7ffa12067";
const PORT = process.env.PORT || 3000;

const rooms = new Map();
const ROUND_DURATION_MS = 40000;
const BLUR_DURATION_MS = 20000;
const ALLOWED_ROUNDS = [5, 10, 20];
const ALLOWED_DIFFICULTIES = ['easy', 'medium', 'hard'];
const ALLOWED_MODES = ['blur', 'clear', 'pixel'];

// Se vuoi aggiungere VERE scene casuali prese da siti di screencaps,
// aggiungi qui l'ID TMDB del film con l'array di URL diretti delle immagini.
// Esempio: 863: ["https://...", "https://..."] (863 è Toy Story 2)
const CUSTOM_FRAMES = {
  // 863: []
};

const CATEGORIES = {
  marvel: {
    label: 'Marvel',
    params: 'with_companies=420|7505&sort_by=vote_count.desc&vote_count.gte=2500',
    maxPage: 3
  },
  disney_pixar: {
    label: 'Disney & Pixar',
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

function getShortTitle(title) {
  if (!title) return '';
  let short = title.split(/\s*[:\-–—]\s*/)[0].trim();
  if (short.length < 3) short = title;
  return short;
}

function isAlphaNumChar(ch) {
  return /[a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/.test(ch);
}

function normalizeChar(ch) {
  return (ch || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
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
    if (isAlphaNumChar(chars[i])) letterIndices.push(i);
  }
  for (let i = letterIndices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [letterIndices[i], letterIndices[j]] = [letterIndices[j], letterIndices[i]];
  }
  const maxReveal = Math.max(1, Math.floor(letterIndices.length * 0.45));
  return letterIndices.slice(0, maxReveal);
}

function getTimedHintSet(revealOrder, elapsedMs) {
  const totalHints = revealOrder.length;
  const startMs = 5000;
  const endMs = ROUND_DURATION_MS - 6000;
  let countToReveal = 0;
  if (elapsedMs >= startMs && totalHints > 0) {
    const progress = Math.min(1, (elapsedMs - startMs) / (endMs - startMs));
    countToReveal = Math.floor(progress * totalHints);
  }
  return new Set(revealOrder.slice(0, countToReveal));
}

function buildTitleMask(shortTitle, revealOrder, elapsedMs, matchedIndicesSet) {
  const chars = Array.from(shortTitle || '');
  const revealedSet = getTimedHintSet(revealOrder, elapsedMs);

  return chars.map((ch, idx) => {
    if (!isAlphaNumChar(ch)) return { type: 'sep', char: ch };
    if (matchedIndicesSet && matchedIndicesSet.has(idx)) {
      return { type: 'matched', char: ch.toUpperCase() };
    }
    if (revealedSet.has(idx)) {
      return { type: 'hint', char: ch.toUpperCase() };
    }
    return { type: 'blank', char: '' };
  });
}

// Ricostruisce la risposta completa unendo le lettere già fisse (verdi + gialle) con quelle nuove digitate
function reconstructGuess(shortTitle, revealOrder, elapsedMs, matchedIndicesSet, newTyped) {
  const chars = Array.from(shortTitle || '');
  const revealedSet = getTimedHintSet(revealOrder, elapsedMs);
  const typedLetters = Array.from((newTyped || '').replace(/[^a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/g, ''));
  let cursor = 0;
  let fullOut = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (!isAlphaNumChar(ch)) {
      fullOut += ch;
    } else if ((matchedIndicesSet && matchedIndicesSet.has(i)) || revealedSet.has(i)) {
      fullOut += ch;
    } else {
      fullOut += typedLetters[cursor] || '';
      cursor++;
    }
  }
  return fullOut;
}

async function fetchRandomMovie(categoryKey = 'disney_pixar', difficulty = 'medium', usedIds = [], usedImages = []) {
  const cat = CATEGORIES[categoryKey] || CATEGORIES.disney_pixar;

  for (let attempt = 0; attempt < 15; attempt++) {
    const page = Math.floor(Math.random() * cat.maxPage) + 1;
    const discoverUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${TMDB_API_KEY}&language=it-IT&include_adult=false&${cat.params}&page=${page}`;
    const res = await fetch(discoverUrl);
    if (!res.ok) throw new Error('Errore TMDB discover: ' + res.status);
    const data = await res.json();
    let list = (data.results || []).filter(m => m.id && m.title && !usedIds.includes(m.id));
    if (!list.length) list = (data.results || []).filter(m => m.id && m.title);
    if (!list.length) continue;

    const movie = list[Math.floor(Math.random() * list.length)];
    let imageUrl = null;

    // 1. Se hai inserito veri frame manuali per questo film, usa quelli!
    const customList = CUSTOM_FRAMES[movie.id];
    if (customList && customList.length > 0) {
      const available = customList.filter(u => !usedImages.includes(u));
      const pool = available.length ? available : customList;
      imageUrl = pool[Math.floor(Math.random() * pool.length)];
    }

    // 2. Altrimenti usa TMDB backdrops senza testo, evitando di ripetere le stesse immagini
    if (!imageUrl) {
      const imgUrl = `https://api.themoviedb.org/3/movie/${movie.id}/images?api_key=${TMDB_API_KEY}`;
      const imgRes = await fetch(imgUrl);
      if (!imgRes.ok) continue;
      const imgData = await imgRes.json();

      let frames = (imgData.backdrops || []).filter(b => b.file_path && b.iso_639_1 === null && b.width >= 800);
      if (frames.length === 0) continue;

      // Rimuove immagini già usate in questa sessione
      const unused = frames.filter(b => !usedImages.includes(`https://image.tmdb.org/t/p/w1280${b.file_path}`));
      if (unused.length > 0) frames = unused;

      // Ordina per vote_count crescente: le prime sono le meno popolari/promozionali
      frames.sort((a, b) => (a.vote_count || 0) - (b.vote_count || 0));

      if (difficulty === 'easy') {
        // Facile: va bene qualsiasi
      } else if (difficulty === 'medium') {
        if (frames.length >= 6) frames = frames.slice(0, Math.ceil(frames.length * 0.7));
      } else {
        // Difficile: esclude le top 3 più votate (copertine ufficiali)
        if (frames.length >= 6) frames = frames.slice(0, Math.max(2, frames.length - 3));
      }

      const chosen = frames[Math.floor(Math.random() * frames.length)];
      imageUrl = `https://image.tmdb.org/t/p/w1280${chosen.file_path}`;
    }

    const shortTitle = getShortTitle(movie.title);

    return {
      id: movie.id,
      title: movie.title,
      shortTitle,
      originalTitle: movie.original_title,
      year: (movie.release_date || '').slice(0, 4),
      overview: movie.overview || '',
      imageUrl,
      cropX: Math.floor(Math.random() * 72) + 14,
      cropY: Math.floor(Math.random() * 72) + 14,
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
    skipVotes: allPlayers.filter(p => p.votedSkip).length,
    totalPlayers: allPlayers.length,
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
  const movie = await fetchRandomMovie(room.category, room.difficulty, room.usedMovieIds, room.usedImageUrls);
  room.usedMovieIds.push(movie.id);
  room.usedImageUrls.push(movie.imageUrl);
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
        usedImageUrls: [],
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
        room.usedImageUrls = [];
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
      if (everyoneSkipped) finishRound(room, true);
      return sendJson(res, 200, { skipped: everyoneSkipped, room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/guess') {
      const { code, playerId, guess } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room || !room.players[playerId]) return sendJson(res, 404, { error: 'Stanza o giocatore non trovato.' });
      if (room.state !== 'playing') return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });

      const player = room.players[playerId];
      if (player.guessedThisRound) return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });

      const elapsed = room.roundStartedAt ? Math.max(0, Date.now() - room.roundStartedAt) : 0;
      const matchedSet = new Set(player.matchedIndices || []);
      const shortTitle = room.currentMovie.shortTitle || room.currentMovie.title;
      const hintOrder = room.currentMovie.hintOrder || [];

      // Ricostruisce la parola unendo le lettere fisse (verdi/gialle) con quelle nuove digitate
      const combinedGuess = reconstructGuess(shortTitle, hintOrder, elapsed, matchedSet, guess);

      player.attempts += 1;
      const isCorrect = checkGuess(combinedGuess, room.currentMovie.titlesToMatch) || checkGuess(guess, room.currentMovie.titlesToMatch);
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

      // Salva le nuove lettere giuste nelle caselle rimaste vuote
      const shortChars = Array.from(shortTitle);
      const revealedSet = getTimedHintSet(hintOrder, elapsed);
      const typedLetters = Array.from((guess || '').replace(/[^a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/g, ''));
      let newlyMatched = 0;
      let cursor = 0;

      for (let i = 0; i < shortChars.length; i++) {
        const ch = shortChars[i];
        if (!isAlphaNumChar(ch)) continue;
        if (matchedSet.has(i) || revealedSet.has(i)) continue;
        const userCh = typedLetters[cursor];
        if (userCh && normalizeChar(userCh) === normalizeChar(ch)) {
          matchedSet.add(i);
          newlyMatched += 1;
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
