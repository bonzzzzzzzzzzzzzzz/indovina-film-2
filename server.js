const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TMDB_API_KEY = process.env.TMDB_API_KEY || "e2ef9179e8d8bdb1dfe5bac7ffa12067";
const PORT = process.env.PORT || 3000;

const rooms = new Map();
const ROUND_DURATION_MS = 20000; // 20 secondi per round
const BLUR_DURATION_MS = 13000;  // la sfocatura/pixel si scopre in 13 secondi
const ALLOWED_ROUNDS = [5, 10, 20];
const ALLOWED_DIFFICULTIES = ['easy', 'medium', 'hard'];
const ALLOWED_MODES = ['blur', 'clear', 'pixel'];

const CUSTOM_FRAMES = {};

const MOVIE_LISTS = {
  disney_pixar: [
    "Biancaneve e i sette nani", "Pinocchio", "Fantasia", "Dumbo", "Bambi",
    "Cenerentola", "Alice nel Paese delle Meraviglie", "Le avventure di Peter Pan",
    "Lilli e il vagabondo", "La bella addormentata nel bosco", "La carica dei 101",
    "La spada nella roccia", "Il libro della giungla", "Gli Aristogatti",
    "Robin Hood", "Le avventure di Winnie the Pooh", "Red e Toby nemiciamici",
    "La Sirenetta", "La bella e la bestia", "Aladdin", "Il re leone",
    "Pocahontas", "Il gobbo di Notre Dame", "Hercules", "Mulan", "Tarzan",
    "Le follie dell'imperatore", "Atlantis - L'impero perduto", "Lilo & Stitch",
    "Il pianeta del tesoro", "Koda fratello orso", "La principessa e il ranocchio",
    "Rapunzel - L'intreccio della torre", "Ralph Spaccatutto", "Frozen - Il regno di ghiaccio",
    "Big Hero 6", "Zootropolis", "Oceania", "Encanto", "Elemental",
    "Toy Story", "A Bug's Life - Megaminimondo", "Toy Story 2", "Monsters & Co.",
    "Alla ricerca di Nemo", "Gli Incredibili", "Cars - Motori ruggenti", "Ratatouille",
    "WALL-E", "Up", "Toy Story 3", "Ribelle - The Brave", "Monsters University",
    "Inside Out", "Il viaggio di Arlo", "Alla ricerca di Dory", "Coco",
    "Gli Incredibili 2", "Toy Story 4", "Onward", "Soul", "Luca",
    "Red", "Inside Out 2"
  ],
  marvel: [
    "Iron Man", "Iron Man 2", "Iron Man 3",
    "Thor", "Thor: The Dark World", "Thor: Ragnarok", "Thor: Love and Thunder",
    "Captain America: Il primo Vendicatore", "Captain America: The Winter Soldier", "Captain America: Civil War",
    "The Avengers", "Avengers: Age of Ultron", "Avengers: Infinity War", "Avengers: Endgame",
    "Guardiani della Galassia", "Guardiani della Galassia Vol. 2", "Guardiani della Galassia Vol. 3",
    "Ant-Man", "Ant-Man and the Wasp",
    "Doctor Strange", "Doctor Strange nel Multiverso della Follia",
    "Spider-Man: Homecoming", "Spider-Man: Far From Home", "Spider-Man: No Way Home",
    "Spider-Man", "Spider-Man 2", "Spider-Man 3",
    "The Amazing Spider-Man", "Black Panther", "Black Panther: Wakanda Forever",
    "Captain Marvel", "Black Widow", "Shang-Chi", "Deadpool", "Deadpool 2",
    "Deadpool & Wolverine", "Logan", "X-Men", "X-Men: Giorni di un futuro passato",
    "Venom", "Spider-Man: Un nuovo universo", "Spider-Man: Across the Spider-Verse"
  ],
  star_wars: [
    "Star Wars", "L'Impero colpisce ancora", "Il ritorno dello Jedi",
    "La minaccia fantasma", "L'attacco dei cloni", "La vendetta dei Sith",
    "Il risveglio della Forza", "Gli ultimi Jedi", "L'ascesa di Skywalker",
    "Rogue One", "Solo: A Star Wars Story"
  ]
};

const CATEGORIES = {
  marvel: { label: 'Marvel' },
  disney_pixar: { label: 'Disney & Pixar' },
  star_wars: { label: 'Star Wars' }
};

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function getShortTitle(title, categoryKey = 'disney_pixar') {
  if (!title) return '';
  const clean = title.trim();
  if (categoryKey === 'marvel') {
    if (/^x-men\b/i.test(clean)) return 'X-Men';
    if (/^solo\b/i.test(clean)) return 'Solo';
    return clean;
  }
  if (categoryKey === 'star_wars') {
    return clean.replace(/^star wars\s*[:\-–—]\s*/i, '').trim() || clean;
  }
  let short = clean.split(/\s*[:\-–—]\s*/)[0].trim();
  if (short.length < 3) short = clean;
  return short;
}

function isAlphaNumChar(ch) {
  return /[a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/.test(ch);
}

function normalizeChar(ch) {
  return (ch || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeTitle(str) {
  return (str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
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
  const startMs = 3000;
  const endMs = ROUND_DURATION_MS - 4000;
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
    if (!isAlphaNumChar(ch)) return { idx, type: 'sep', char: ch };
    if (matchedIndicesSet && matchedIndicesSet.has(idx)) return { idx, type: 'matched', char: ch.toUpperCase() };
    if (revealedSet.has(idx)) return { idx, type: 'hint', char: ch.toUpperCase() };
    return { idx, type: 'blank', char: '' };
  });
}

async function fetchRandomMovie(categoryKey = 'disney_pixar', difficulty = 'medium', usedIds = [], usedImages = []) {
  const titleList = MOVIE_LISTS[categoryKey] || MOVIE_LISTS.disney_pixar;
  for (let attempt = 0; attempt < 25; attempt++) {
    const queryTitle = titleList[Math.floor(Math.random() * titleList.length)];
    const searchUrl = `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_API_KEY}&language=it-IT&include_adult=false&query=${encodeURIComponent(queryTitle)}`;
    const res = await fetch(searchUrl);
    if (!res.ok) continue;
    const data = await res.json();
    let results = data.results || [];
    if (categoryKey === 'disney_pixar') {
      results = results.filter(m => Array.isArray(m.genre_ids) && m.genre_ids.includes(16));
    }
    if (!results.length) continue;

    const movie = results.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))[0];
    if (!movie || !movie.id) continue;
    if (usedIds.includes(movie.id) && usedIds.length < titleList.length - 1) continue;

    let imageUrl = null;
    const customList = CUSTOM_FRAMES[movie.id];
    if (customList && customList.length > 0) {
      const available = customList.filter(u => !usedImages.includes(u));
      const pool = available.length ? available : customList;
      imageUrl = pool[Math.floor(Math.random() * pool.length)];
    }

    if (!imageUrl) {
      const imgUrl = `https://api.themoviedb.org/3/movie/${movie.id}/images?api_key=${TMDB_API_KEY}`;
      const imgRes = await fetch(imgUrl);
      if (!imgRes.ok) continue;
      const imgData = await imgRes.json();

      let frames = (imgData.backdrops || []).filter(b => b.file_path && b.iso_639_1 === null && b.width >= 800);
      if (frames.length === 0) continue;

      const unused = frames.filter(b => !usedImages.includes(`https://image.tmdb.org/t/p/w1280${b.file_path}`));
      if (unused.length > 0) frames = unused;
      frames.sort((a, b) => (a.vote_count || 0) - (b.vote_count || 0));

      if (difficulty === 'easy') {
        if (frames.length >= 6) frames = frames.slice(0, Math.ceil(frames.length * 0.7));
      } else {
        if (frames.length >= 6) frames = frames.slice(0, Math.max(2, frames.length - 3));
      }

      const chosen = frames[Math.floor(Math.random() * frames.length)];
      imageUrl = `https://image.tmdb.org/t/p/w1280${chosen.file_path}`;
    }

    const shortTitle = getShortTitle(categoryKey === 'disney_pixar' ? movie.title : queryTitle, categoryKey);
    return {
      id: movie.id,
      title: movie.title,
      shortTitle,
      queryTitle,
      originalTitle: movie.original_title,
      year: (movie.release_date || '').slice(0, 4),
      overview: movie.overview || '',
      imageUrl,
      cropX: Math.floor(Math.random() * 72) + 14,
      cropY: Math.floor(Math.random() * 72) + 14,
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
      streak: p.streak || 0,
      missStreak: p.missStreak || 0,
      guessedThisRound: p.guessedThisRound,
      votedSkip: Boolean(p.votedSkip)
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
    hardPenalty: Boolean(room.hardPenalty),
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
    suggestions: room.difficulty === 'hard' ? (MOVIE_LISTS[room.category] || []) : [],
    players,
    me: me ? {
      id: me.id,
      name: me.name,
      score: me.score,
      streak: me.streak || 0,
      missStreak: me.missStreak || 0,
      guessedThisRound: me.guessedThisRound,
      votedSkip: Boolean(me.votedSkip)
    } : null,
    movie: room.currentMovie
      ? {
          imageUrl: room.currentMovie.imageUrl,
          cropX: room.currentMovie.cropX,
          cropY: room.currentMovie.cropY,
          solutionB64: room.state === 'playing' && room.difficulty !== 'hard'
            ? Buffer.from(room.currentMovie.shortTitle || room.currentMovie.title, 'utf8').toString('base64')
            : null,
          titleMask: room.difficulty !== 'hard'
            ? buildTitleMask(
                room.currentMovie.shortTitle || room.currentMovie.title,
                room.currentMovie.hintOrder || [],
                room.state === 'reveal' ? ROUND_DURATION_MS : elapsed,
                myMatchedSet
              )
            : [],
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
  // Chi non ha indovinato il round incrementa la serie di errori (missStreak) e azzera la serie positiva
  for (const p of Object.values(room.players)) {
    if (!p.guessedThisRound) {
      p.streak = 0;
      p.missStreak = (p.missStreak || 0) + 1;
    }
  }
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
      try { resolve(body ? JSON.parse(body) : {}); } catch (e) { reject(e); }
    });
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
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
      const { name, category, maxRounds, imageMode, difficulty, hardPenalty } = await readJson(req);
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
        code, category: validCategory, difficulty: validDifficulty,
        hardPenalty: Boolean(hardPenalty), maxRounds: validRounds,
        imageMode: validImageMode, usedMovieIds: [], usedImageUrls: [], hostId: playerId,
        state: 'lobby', round: 0, skippedByVote: false,
        players: {
          [playerId]: { id: playerId, name: cleanName, score: 0, streak: 0, missStreak: 0, guessedThisRound: false, votedSkip: false, matchedIndices: [] }
        },
        currentMovie: null, roundStartedAt: 0, roundEndsAt: 0, lastWinner: null, lastError: null
      };
      rooms.set(code, room);
      return sendJson(res, 200, { playerId, room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/join') {
      const { code, name } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room) return sendJson(res, 404, { error: 'Stanza non trovata. Controlla il codice.' });
      const cleanName = (name || 'Giocatore').trim().slice(0, 20) || 'Giocatore';
      const playerId = crypto.randomUUID();
      room.players[playerId] = { id: playerId, name: cleanName, score: 0, streak: 0, missStreak: 0, guessedThisRound: false, votedSkip: false, matchedIndices: [] };
      return sendJson(res, 200, { playerId, room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'GET' && url.pathname === '/api/state') {
      const code = (url.searchParams.get('code') || '').trim().toUpperCase();
      const playerId = url.searchParams.get('playerId') || '';
      const room = rooms.get(code);
      if (!room) return sendJson(res, 404, { error: 'Stanza scaduta o inesistente.' });
      if (!room.players[playerId]) return sendJson(res, 403, { kicked: true, error: 'Sei stato espulso dalla stanza dal capo.' });
      return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/kick') {
      const { code, playerId, targetId } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room) return sendJson(res, 404, { error: 'Stanza non trovata.' });
      if (room.hostId !== playerId) return sendJson(res, 403, { error: 'Solo il capo stanza può espellere.' });
      if (targetId && targetId !== room.hostId && room.players[targetId]) {
        delete room.players[targetId];
        const remaining = Object.values(room.players);
        if (room.state === 'playing' && remaining.length > 0 && remaining.every(p => p.guessedThisRound)) {
          finishRound(room, false);
        }
      }
      return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/start') {
      const { code, playerId } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room) return sendJson(res, 404, { error: 'Stanza non trovata.' });
      if (room.hostId !== playerId) return sendJson(res, 403, { error: 'Solo chi ha creato la stanza può avviare.' });
      if (room.state === 'ended') {
        room.round = 0; room.usedMovieIds = []; room.usedImageUrls = [];
        for (const p of Object.values(room.players)) { p.score = 0; p.streak = 0; p.missStreak = 0; p.matchedIndices = []; }
      }
      await startNextRound(room);
      return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/skip') {
      const { code, playerId } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room || !room.players[playerId]) return sendJson(res, 404, { error: 'Stanza o giocatore non trovato.' });
      if (room.state !== 'playing') return sendJson(res, 200, { room: sanitizeRoom(room, playerId) });
      room.players[playerId].votedSkip = !room.players[playerId].votedSkip;
      const allPlayers = Object.values(room.players);
      const everyoneSkipped = allPlayers.length > 0 && allPlayers.every(p => p.votedSkip);
      if (everyoneSkipped) finishRound(room, true);
      return sendJson(res, 200, { skipped: everyoneSkipped, room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/guess-free') {
      const { code, playerId, guess } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room || !room.players[playerId]) return sendJson(res, 404, { error: 'Stanza o giocatore non trovato.' });
      if (room.state !== 'playing') return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });

      const player = room.players[playerId];
      if (player.guessedThisRound) return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });

      const g = normalizeTitle(guess);
      const candidates = [
        room.currentMovie.title,
        room.currentMovie.shortTitle,
        room.currentMovie.queryTitle,
        room.currentMovie.originalTitle
      ].map(normalizeTitle).filter(Boolean);

      const isCorrect = g.length >= 2 && candidates.some(c => c === g);
      if (isCorrect) {
        const remaining = Math.max(0, room.roundEndsAt - Date.now());
        const points = Math.max(100, Math.round(100 + (remaining / ROUND_DURATION_MS) * 400));
        player.score += points;
        player.streak = (player.streak || 0) + 1;
        player.missStreak = 0;
        player.guessedThisRound = true;
        if (!room.lastWinner) room.lastWinner = player.name;
        if (Object.values(room.players).every(p => p.guessedThisRound)) finishRound(room, false);
        return sendJson(res, 200, { correct: true, points, room: sanitizeRoom(room, playerId) });
      }
      return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });
    }

    if (req.method === 'POST' && url.pathname === '/api/check-char') {
      const { code, playerId, index, char } = await readJson(req);
      const room = rooms.get((code || '').trim().toUpperCase());
      if (!room || !room.players[playerId]) return sendJson(res, 404, { error: 'Stanza o giocatore non trovato.' });
      if (room.state !== 'playing') return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });

      const player = room.players[playerId];
      if (player.guessedThisRound) return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });

      const shortTitle = room.currentMovie.shortTitle || room.currentMovie.title;
      const chars = Array.from(shortTitle);
      const idx = Number(index);
      const target = chars[idx];

      if (!target || !isAlphaNumChar(target)) {
        return sendJson(res, 200, { correct: false, room: sanitizeRoom(room, playerId) });
      }

      const isMatch = normalizeChar(char) === normalizeChar(target);
      if (isMatch) {
        const matchedSet = new Set(player.matchedIndices || []);
        matchedSet.add(idx);
        player.matchedIndices = Array.from(matchedSet);

        const elapsed = room.roundStartedAt ? Math.max(0, Date.now() - room.roundStartedAt) : 0;
        const revealedSet = getTimedHintSet(room.currentMovie.hintOrder || [], elapsed);
        let allComplete = true;
        for (let i = 0; i < chars.length; i++) {
          if (isAlphaNumChar(chars[i]) && !matchedSet.has(i) && !revealedSet.has(i)) {
            allComplete = false;
            break;
          }
        }

        if (allComplete) {
          const remaining = Math.max(0, room.roundEndsAt - Date.now());
          const points = Math.max(100, Math.round(100 + (remaining / ROUND_DURATION_MS) * 400));
          player.score += points;
          player.streak = (player.streak || 0) + 1;
          player.missStreak = 0;
          player.guessedThisRound = true;
          if (!room.lastWinner) room.lastWinner = player.name;
          if (Object.values(room.players).every(p => p.guessedThisRound)) finishRound(room, false);
          return sendJson(res, 200, { correct: true, completed: true, points, index: idx, room: sanitizeRoom(room, playerId) });
        }

        return sendJson(res, 200, { correct: true, completed: false, index: idx, room: sanitizeRoom(room, playerId) });
      }

      return sendJson(res, 200, { correct: false, completed: false, index: idx, room: sanitizeRoom(room, playerId) });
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
