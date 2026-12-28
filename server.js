<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Indovina il Film</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; background: #0f1115; color: #f1f5f9; min-height: 100vh; display: flex; justify-content: center; padding: 16px; overflow-x: hidden; }
    .app { width: 100%; max-width: 540px; display: flex; flex-direction: column; gap: 14px; }
    .card {
      background: #181c24;
      border: 1px solid #262c38;
      border-radius: 16px;
      padding: 18px;
      animation: cardIn 0.35s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes cardIn {
      from { opacity: 0; transform: translateY(14px) scale(0.98); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    h1 { margin: 0 0 6px; font-size: 1.6rem; text-align: center; }
    .sub { margin: 0 0 14px; text-align: center; color: #94a3b8; font-size: 0.92rem; }
    .label { font-size: 0.85rem; color: #94a3b8; font-weight: 600; margin: 10px 0 6px; }
    input { width: 100%; padding: 13px 14px; border-radius: 12px; border: 1px solid #334155; background: #0f1115; color: #fff; font-size: 1rem; margin-bottom: 10px; transition: border-color 0.2s, box-shadow 0.2s; }
    input:focus { outline: none; border-color: #6366f1; box-shadow: 0 0 0 3px rgba(99,102,241,0.25); }
    input:disabled { opacity: 0.5; cursor: not-allowed; background: #1e2430; }
    button {
      width: 100%; padding: 13px; border: none; border-radius: 12px; background: #6366f1; color: #fff;
      font-weight: 700; font-size: 1rem; cursor: pointer;
      transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), background 0.25s, box-shadow 0.25s, opacity 0.2s;
    }
    button:hover:not(:disabled) { transform: translateY(-1px); }
    button:active:not(:disabled) { transform: scale(0.96); }
    button.secondary { background: #262c38; margin-top: 8px; }
    button.skip-btn { background: #2b2130; border: 1px solid #6b21a8; color: #e9d5ff; margin-top: 8px; }
    button.skip-btn.voted { background: #7e22ce; border-color: #a855f7; color: #fff; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }

    /* Pulsanti stile Disney+ con animazioni su hover e selezione */
    .opt-group { display: flex; gap: 8px; margin-bottom: 6px; }
    .opt-btn {
      position: relative;
      overflow: hidden;
      flex: 1;
      padding: 11px 6px;
      border-radius: 10px;
      background: #0f1115;
      border: 1.5px solid #334155;
      color: #cbd5e1;
      font-size: 0.85rem;
      font-weight: 700;
      cursor: pointer;
      z-index: 1;
    }
    .opt-btn::before {
      content: "";
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 0.35s ease;
      z-index: -1;
    }
    .opt-btn:hover::before, .opt-btn.active::before { opacity: 1; }
    .opt-btn:hover, .opt-btn.active { color: #fff; transform: scale(1.03); }

    /* Animazione lucente stile intro Disney+ */
    .opt-btn::after {
      content: "";
      position: absolute;
      top: 0;
      left: -120%;
      width: 60%;
      height: 100%;
      background: linear-gradient(90deg, transparent, rgba(255,255,255,0.38), transparent);
      transform: skewX(-20deg);
      z-index: -1;
    }
    .opt-btn:hover::after {
      animation: sheenSweep 0.75s ease forwards;
    }
    @keyframes sheenSweep {
      to { left: 140%; }
    }

    /* Categorie */
    .opt-marvel::before { background: linear-gradient(135deg, #991b1b, #e11d48, #7f1d1d); background-size: 200% 200%; }
    .opt-marvel:hover, .opt-marvel.active { border-color: #f43f5e; box-shadow: 0 0 18px rgba(225, 29, 72, 0.55); animation: marvelPulse 1.4s ease infinite; }
    @keyframes marvelPulse {
      0%, 100% { filter: brightness(1); }
      50% { filter: brightness(1.22); }
    }

    .opt-disney::before { background: linear-gradient(135deg, #1d4ed8, #06b6d4, #1e3a8a); background-size: 200% 200%; }
    .opt-disney:hover, .opt-disney.active { border-color: #38bdf8; box-shadow: 0 0 18px rgba(56, 189, 248, 0.55); }

    .opt-starwars::before { background: linear-gradient(135deg, #1c1917, #854d0e, #ca8a04); background-size: 200% 200%; }
    .opt-starwars:hover, .opt-starwars.active { border-color: #facc15; box-shadow: 0 0 18px rgba(250, 204, 21, 0.55); color: #fef08a; }

    /* Difficoltà: Verde / Giallo / Rosso */
    .opt-easy::before { background: linear-gradient(135deg, #15803d, #22c55e); }
    .opt-easy:hover, .opt-easy.active { border-color: #4ade80; box-shadow: 0 0 18px rgba(34, 197, 94, 0.55); }

    .opt-medium::before { background: linear-gradient(135deg, #a16207, #eab308); }
    .opt-medium:hover, .opt-medium.active { border-color: #facc15; box-shadow: 0 0 18px rgba(234, 179, 8, 0.55); }

    .opt-hard::before { background: linear-gradient(135deg, #991b1b, #ef4444); }
    .opt-hard:hover, .opt-hard.active { border-color: #f87171; box-shadow: 0 0 18px rgba(239, 68, 68, 0.55); }

    /* Round */
    .opt-round::before { background: linear-gradient(135deg, #4f46e5, #7c3aed); }
    .opt-round:hover, .opt-round.active { border-color: #818cf8; box-shadow: 0 0 15px rgba(99, 102, 241, 0.5); }

    /* Modalità immagine */
    .opt-blur::before { background: linear-gradient(135deg, #334155, #6366f1); }
    .opt-blur:hover, .opt-blur.active { border-color: #a5b4fc; box-shadow: 0 0 16px rgba(129, 140, 248, 0.5); }

    .opt-pixel::before { background: repeating-linear-gradient(45deg, #0f172a, #0f172a 6px, #312e81 6px, #312e81 12px); }
    .opt-pixel:hover, .opt-pixel.active { border-color: #c084fc; box-shadow: 0 0 16px rgba(192, 132, 252, 0.5); }

    .opt-clear::before { background: linear-gradient(135deg, #0284c7, #38bdf8); }
    .opt-clear:hover, .opt-clear.active { border-color: #7dd3fc; box-shadow: 0 0 16px rgba(56, 189, 248, 0.55); }

    .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .pill { display: inline-block; background: #262c38; color: #c7d2fe; font-size: 0.78rem; font-weight: 700; padding: 4px 10px; border-radius: 999px; }
    .code-box { font-size: 1.8rem; font-weight: 800; letter-spacing: 6px; text-align: center; background: #0f1115; padding: 12px; border-radius: 12px; border: 1px dashed #6366f1; margin: 10px 0; }
    .frame-wrap { width: 100%; aspect-ratio: 16/9; overflow: hidden; border-radius: 12px; background: #000; position: relative; border: 1px solid #334155; perspective: 900px; }
    .frame-wrap img { width: 100%; height: 100%; object-fit: cover; transition: transform 1s linear, filter 1s linear; pointer-events: none; user-select: none; }

    /* Griglia 3D tessere che si girano (modalità Pixel) */
    .tile-grid { position: absolute; inset: 0; display: grid; grid-template-columns: repeat(10, 1fr); grid-template-rows: repeat(6, 1fr); z-index: 2; pointer-events: none; }
    .tile-wrap { width: 100%; height: 100%; perspective: 600px; }
    .tile-inner { width: 100%; height: 100%; position: relative; transform-style: preserve-3d; transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1); }
    .tile-inner.flipped { transform: rotateY(180deg); }
    .tile-front, .tile-back { position: absolute; inset: 0; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
    .tile-front { background: #0a0c10; border: 1px solid rgba(255, 255, 255, 0.04); }
    .tile-back { transform: rotateY(180deg); background-repeat: no-repeat; }

    /* Caselle lettere del titolo corto con flip 3D per indizi */
    .word-boxes-wrap { position: relative; margin-top: 12px; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 4px; padding: 8px 4px; cursor: text; }
    .word-group { display: flex; gap: 4px; margin: 0 5px; }
    .letter-slot { width: 26px; height: 34px; perspective: 500px; }
    .letter-inner { width: 100%; height: 100%; position: relative; transform-style: preserve-3d; transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1); }
    .letter-inner.flipped { transform: rotateY(180deg); }
    .letter-front, .letter-back {
      position: absolute; inset: 0; border-radius: 6px; display: flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 1rem; text-transform: uppercase; backface-visibility: hidden; -webkit-backface-visibility: hidden;
    }
    .letter-front { background: #0f1115; border: 1.5px solid #334155; color: #f8fafc; }
    .letter-front.filled { border-color: #6366f1; background: #1e1b4b; }
    .letter-front.cursor { border-color: #818cf8; box-shadow: 0 0 0 2px rgba(129, 140, 248, 0.45); }
    .letter-back { transform: rotateY(180deg); background: #422006; border: 1.5px solid #facc15; color: #fde047; }
    .letter-sep { display: flex; align-items: center; justify-content: center; min-width: 10px; font-weight: 800; color: #94a3b8; font-size: 1rem; }

    .badge { position: absolute; top: 8px; right: 8px; background: rgba(0,0,0,0.75); padding: 5px 10px; border-radius: 999px; font-weight: 700; font-size: 0.9rem; z-index: 5; }
    .hint { position: absolute; bottom: 8px; left: 8px; background: rgba(0,0,0,0.75); padding: 4px 10px; border-radius: 999px; font-size: 0.8rem; color: #fde047; z-index: 5; animation: cardIn 0.3s ease; }
    .players { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
    .player { display: flex; justify-content: space-between; align-items: center; background: #0f1115; padding: 9px 12px; border-radius: 10px; font-size: 0.95rem; transition: transform 0.25s ease, border-color 0.25s ease; }
    .player.ok { border: 1px solid #22c55e; }
    .player.skip { border: 1px solid #a855f7; }
    .msg { text-align: center; font-weight: 600; min-height: 22px; font-size: 0.95rem; }
    .msg.err { color: #f87171; }
    .msg.ok { color: #4ade80; }
    .hidden { display: none !important; }

    .fx-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 10; pointer-events: none; }
    .fx-wrong { background: rgba(127, 29, 29, 0.55); animation: fadeInOut 2s ease forwards; }
    .fx-wrong .big-icon { font-size: 5.5rem; animation: shake 0.45s ease; }
    .fx-correct { background: rgba(20, 83, 45, 0.45); animation: fadeInOut 2.2s ease forwards; }
    .fx-correct .big-icon { font-size: 4.5rem; animation: popBounce 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
    .fx-correct .fx-text { font-size: 1.4rem; font-weight: 900; color: #4ade80; text-shadow: 0 2px 10px rgba(0,0,0,0.8); margin-top: 4px; animation: popBounce 0.6s ease; }
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      20% { transform: translateX(-14px) rotate(-8deg); }
      40% { transform: translateX(14px) rotate(8deg); }
      60% { transform: translateX(-10px) rotate(-4deg); }
      80% { transform: translateX(10px) rotate(4deg); }
    }
    @keyframes popBounce {
      0% { transform: scale(0.2); opacity: 0; }
      60% { transform: scale(1.2); opacity: 1; }
      100% { transform: scale(1); opacity: 1; }
    }
    @keyframes fadeInOut {
      0% { opacity: 0; }
      12% { opacity: 1; }
      82% { opacity: 1; }
      100% { opacity: 0; }
    }

    .confetti-piece { position: fixed; top: -12px; width: 10px; height: 14px; border-radius: 3px; z-index: 999; pointer-events: none; animation: confettiFall linear forwards; }
    @keyframes confettiFall {
      to { transform: translateY(105vh) rotate(720deg); opacity: 0; }
    }
  </style>
</head>
<body>
  <div class="app">
    <div id="homeView" class="card">
      <h1>🎬 Indovina il Film</h1>
      <p class="sub">Scegli categoria, difficoltà, round e modalità immagine</p>
      <input id="playerName" type="text" placeholder="Il tuo nome" maxlength="20" />

      <div class="label">Categoria</div>
      <div class="opt-group" id="catGroup">
        <button type="button" class="opt-btn opt-marvel active" data-val="marvel">Marvel</button>
        <button type="button" class="opt-btn opt-disney" data-val="disney_pixar">Disney & Pixar</button>
        <button type="button" class="opt-btn opt-starwars" data-val="star_wars">Star Wars</button>
      </div>

      <div class="label">Difficoltà</div>
      <div class="opt-group" id="diffGroup">
        <button type="button" class="opt-btn opt-easy" data-val="easy">Facile</button>
        <button type="button" class="opt-btn opt-medium active" data-val="medium">Medio</button>
        <button type="button" class="opt-btn opt-hard" data-val="hard">Difficile</button>
      </div>

      <div class="label">Numero di round</div>
      <div class="opt-group" id="roundsGroup">
        <button type="button" class="opt-btn opt-round" data-val="5">5</button>
        <button type="button" class="opt-btn opt-round active" data-val="10">10</button>
        <button type="button" class="opt-btn opt-round" data-val="20">20</button>
      </div>

      <div class="label">Modalità immagine</div>
      <div class="opt-group" id="modeGroup">
        <button type="button" class="opt-btn opt-blur active" data-val="blur">Con sfocatura</button>
        <button type="button" class="opt-btn opt-pixel" data-val="pixel">Pixel</button>
        <button type="button" class="opt-btn opt-clear" data-val="clear">Nitida</button>
      </div>

      <button id="createBtn" style="margin-top:12px;">Crea nuova stanza</button>

      <div style="margin: 14px 0 6px; text-align:center; color:#64748b; font-size:0.85rem;">— oppure entra con codice —</div>
      <input id="roomCodeInput" type="text" placeholder="Codice stanza (es. A7K2)" maxlength="4" style="text-transform:uppercase; text-align:center; letter-spacing:3px;" />
      <button id="joinBtn" class="secondary">Entra nella stanza</button>
      <div id="homeMsg" class="msg err" style="margin-top:8px;"></div>
    </div>

    <div id="gameView" class="hidden" style="display:flex; flex-direction:column; gap:12px;">
      <div class="card" style="padding:14px;">
        <div class="row">
          <div>Stanza: <strong id="topCode"></strong></div>
          <span class="pill" id="topCategory"></span>
          <div>Round <strong id="topRound"></strong></div>
        </div>
      </div>

      <div id="lobbyPanel" class="card hidden">
        <p class="sub" style="margin-bottom:6px;">Condividi questo codice con i tuoi amici:</p>
        <div id="lobbyCode" class="code-box"></div>
        <div id="lobbyInfo" class="sub" style="margin-bottom:10px;"></div>
        <button id="startBtn">Inizia la partita</button>
        <div id="waitingHost" class="sub hidden" style="margin:10px 0 0;">In attesa che l'host avvii la partita…</div>
      </div>

      <div id="playPanel" class="card hidden">
        <div class="frame-wrap" id="frameWrap">
          <img id="movieImg" src="" alt="Fotogramma" />
          <div id="tileGrid" class="tile-grid hidden"></div>
          <div class="badge" id="timerBadge">40s</div>
          <div class="hint hidden" id="hintBadge"></div>
          <div id="fxWrong" class="fx-overlay fx-wrong hidden">
            <div class="big-icon">❌</div>
          </div>
          <div id="fxCorrect" class="fx-overlay fx-correct hidden">
            <div class="big-icon">🎉</div>
            <div class="fx-text" id="fxCorrectText">ESATTO!</div>
          </div>
        </div>

        <div id="wordBoxes" class="word-boxes-wrap" title="Clicca qui e scrivi il titolo"></div>

        <div id="revealBox" class="hidden" style="margin-top:10px; text-align:center;">
          <div id="revealLabel" style="color:#94a3b8; font-size:0.85rem;">Il film era:</div>
          <div id="revealTitle" style="font-size:1.3rem; font-weight:800; color:#facc15; margin-top:2px;"></div>
        </div>

        <form id="guessForm" style="margin-top:10px;">
          <input id="guessInput" type="text" placeholder="Scrivi il titolo (riempie le caselle sopra)..." autocomplete="off" />
          <button id="guessBtn" type="submit">Invia risposta</button>
          <button id="skipBtn" type="button" class="skip-btn">Salta film (0/1)</button>
        </form>
        <div id="playMsg" class="msg" style="margin-top:8px;"></div>
        <button id="nextRoundBtn" class="hidden" style="margin-top:10px;">Prossimo round</button>
      </div>

      <div id="endPanel" class="card hidden" style="text-align:center;">
        <h2 style="margin:0 0 6px;">Partita finita! 🏆</h2>
        <p class="sub">Ecco la classifica finale</p>
        <button id="restartBtn">Gioca ancora</button>
      </div>

      <div class="card">
        <div style="font-weight:700; margin-bottom:4px;">Giocatori</div>
        <div id="playersList" class="players"></div>
      </div>
    </div>
  </div>

  <script>
    const TILE_COLS = 10;
    const TILE_ROWS = 6;
    const TILE_TOTAL = TILE_COLS * TILE_ROWS;

    let state = {
      playerId: null,
      code: null,
      room: null,
      pollTimer: null,
      lastImg: '',
      wrongCooldown: false,
      wrongTimer: null,
      tileOrder: [],
      tileEls: [],
      lastMaskLen: 0,
      selectedCategory: 'marvel',
      selectedDifficulty: 'medium',
      selectedRounds: 10,
      selectedMode: 'blur'
    };

    const $ = id => document.getElementById(id);

    function bindOptGroup(groupId, onSelect) {
      const group = $(groupId);
      group.querySelectorAll('.opt-btn').forEach(btn => {
        btn.onclick = () => {
          group.querySelectorAll('.opt-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          onSelect(btn.dataset.val);
        };
      });
    }

    bindOptGroup('catGroup', val => { state.selectedCategory = val; });
    bindOptGroup('diffGroup', val => { state.selectedDifficulty = val; });
    bindOptGroup('roundsGroup', val => { state.selectedRounds = Number(val); });
    bindOptGroup('modeGroup', val => { state.selectedMode = val; });

    $('wordBoxes').onclick = () => {
      if (!$('guessInput').disabled && state.room && state.room.state === 'playing') {
        $('guessInput').focus();
      }
    };

    $('guessInput').addEventListener('input', () => {
      if (state.room && state.room.movie) {
        updateWordBoxes(state.room.movie.titleMask || []);
      }
    });

    function buildWordBoxes(mask) {
      const wrap = $('wordBoxes');
      wrap.innerHTML = '';
      state.lastMaskLen = mask.length;

      let group = document.createElement('div');
      group.className = 'word-group';

      mask.forEach((item, idx) => {
        if (item.type === 'sep' && item.char === ' ') {
          if (group.children.length > 0) wrap.appendChild(group);
          group = document.createElement('div');
          group.className = 'word-group';
        } else if (item.type === 'sep') {
          const sep = document.createElement('div');
          sep.className = 'letter-sep';
          sep.textContent = item.char;
          group.appendChild(sep);
        } else {
          const slot = document.createElement('div');
          slot.className = 'letter-slot';
          slot.dataset.idx = idx;

          const inner = document.createElement('div');
          inner.className = 'letter-inner';

          const front = document.createElement('div');
          front.className = 'letter-front';

          const back = document.createElement('div');
          back.className = 'letter-back';

          inner.appendChild(front);
          inner.appendChild(back);
          slot.appendChild(inner);
          group.appendChild(slot);
        }
      });

      if (group.children.length > 0) wrap.appendChild(group);
    }

    function updateWordBoxes(mask) {
      if (!mask || !mask.length) return;
      if (state.lastMaskLen !== mask.length || $('wordBoxes').children.length === 0) {
        buildWordBoxes(mask);
      }

      const typedLetters = ($('guessInput').value || '').replace(/[^a-zA-Z0-9àèéìòùÀÈÉÌÒÙ]/g, '').toUpperCase();
      let typedCursor = 0;

      const slots = $('wordBoxes').querySelectorAll('.letter-slot');
      slots.forEach(slot => {
        const idx = Number(slot.dataset.idx);
        const item = mask[idx];
        const inner = slot.querySelector('.letter-inner');
        const front = slot.querySelector('.letter-front');
        const back = slot.querySelector('.letter-back');

        if (item.type === 'hint') {
          back.textContent = item.char;
          inner.classList.add('flipped');
          typedCursor++;
        } else {
          inner.classList.remove('flipped');
          const userChar = typedLetters[typedCursor] || '';
          front.textContent = userChar;
          front.classList.toggle('filled', Boolean(userChar));
          front.classList.toggle('cursor', typedCursor === typedLetters.length && !state.wrongCooldown);
          typedCursor++;
        }
      });
    }

    function buildTileGrid(imageUrl) {
      const grid = $('tileGrid');
      grid.innerHTML = '';
      state.tileEls = [];

      const order = Array.from({ length: TILE_TOTAL }, (_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      state.tileOrder = order;

      for (let r = 0; r < TILE_ROWS; r++) {
        for (let c = 0; c < TILE_COLS; c++) {
          const wrap = document.createElement('div');
          wrap.className = 'tile-wrap';

          const inner = document.createElement('div');
          inner.className = 'tile-inner';

          const front = document.createElement('div');
          front.className = 'tile-front';

          const back = document.createElement('div');
          back.className = 'tile-back';
          back.style.backgroundImage = `url("${imageUrl}")`;
          back.style.backgroundSize = `${TILE_COLS * 100}% ${TILE_ROWS * 100}%`;
          const posX = (c / (TILE_COLS - 1)) * 100;
          const posY = (r / (TILE_ROWS - 1)) * 100;
          back.style.backgroundPosition = `${posX}% ${posY}%`;

          inner.appendChild(front);
          inner.appendChild(back);
          wrap.appendChild(inner);
          grid.appendChild(wrap);
          state.tileEls.push(inner);
        }
      }
    }

    function updateTileFlip(progress) {
      const revealedCount = Math.floor(Math.max(0, Math.min(1, progress)) * TILE_TOTAL);
      for (let k = 0; k < state.tileOrder.length; k++) {
        const idx = state.tileOrder[k];
        const el = state.tileEls[idx];
        if (!el) continue;
        if (k < revealedCount) el.classList.add('flipped');
        else el.classList.remove('flipped');
      }
    }

    function launchConfetti() {
      const colors = ['#6366f1', '#22c55e', '#facc15', '#ec4899', '#38bdf8', '#f97316'];
      for (let i = 0; i < 42; i++) {
        const piece = document.createElement('div');
        piece.className = 'confetti-piece';
        piece.style.left = Math.random() * 100 + 'vw';
        piece.style.background = colors[Math.floor(Math.random() * colors.length)];
        piece.style.animationDuration = (1.4 + Math.random() * 1.4) + 's';
        piece.style.animationDelay = (Math.random() * 0.25) + 's';
        document.body.appendChild(piece);
        setTimeout(() => piece.remove(), 3000);
      }
    }

    function clearWrongLock() {
      if (state.wrongTimer) {
        clearTimeout(state.wrongTimer);
        state.wrongTimer = null;
      }
      state.wrongCooldown = false;
      $('guessBtn').disabled = false;
      $('guessInput').disabled = false;
      $('guessInput').readOnly = false;
      $('guessInput').placeholder = 'Scrivi il titolo (riempie le caselle sopra)...';
    }

    function showWrongFx() {
      clearWrongLock();
      state.wrongCooldown = true;
      $('guessBtn').disabled = true;
      $('guessInput').disabled = true;
      $('guessInput').readOnly = true;
      $('guessInput').placeholder = 'Bloccato per 2 secondi...';
      $('guessInput').blur();

      const el = $('fxWrong');
      el.classList.remove('hidden');
      el.style.animation = 'none';
      el.offsetHeight;
      el.style.animation = '';

      state.wrongTimer = setTimeout(() => {
        el.classList.add('hidden');
        clearWrongLock();
        if (state.room && state.room.state === 'playing' && state.room.me && !state.room.me.guessedThisRound) {
          $('guessInput').focus();
        }
      }, 2000);
    }

    function showCorrectFx(points) {
      $('fxCorrectText').textContent = `ESATTO! +${points} pt`;
      const el = $('fxCorrect');
      el.classList.remove('hidden');
      el.style.animation = 'none';
      el.offsetHeight;
      el.style.animation = '';
      launchConfetti();
      setTimeout(() => { el.classList.add('hidden'); }, 2200);
    }

    async function api(path, body = null) {
      const opts = body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : { method: 'GET' };
      const res = await fetch(path, opts);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Errore di connessione');
      return data;
    }

    $('createBtn').onclick = async () => {
      $('homeMsg').textContent = '';
      try {
        const name = $('playerName').value.trim() || 'Giocatore';
        const data = await api('/api/create', {
          name,
          category: state.selectedCategory,
          difficulty: state.selectedDifficulty,
          maxRounds: state.selectedRounds,
          imageMode: state.selectedMode
        });
        enterRoom(data.playerId, data.room);
      } catch (e) { $('homeMsg').textContent = e.message; }
    };

    $('joinBtn').onclick = async () => {
      $('homeMsg').textContent = '';
      try {
        const name = $('playerName').value.trim() || 'Giocatore';
        const code = $('roomCodeInput').value.trim().toUpperCase();
        if (!code) throw new Error('Inserisci il codice della stanza.');
        const data = await api('/api/join', { name, code });
        enterRoom(data.playerId, data.room);
      } catch (e) { $('homeMsg').textContent = e.message; }
    };

    $('startBtn').onclick = startRound;
    $('nextRoundBtn').onclick = startRound;
    $('restartBtn').onclick = startRound;

    $('skipBtn').onclick = async () => {
      try {
        const data = await api('/api/skip', { code: state.code, playerId: state.playerId });
        render(data.room);
      } catch (e) {
        $('playMsg').className = 'msg err';
        $('playMsg').textContent = e.message;
      }
    };

    async function startRound() {
      $('playMsg').textContent = 'Carico fotogramma casuale...';
      try {
        const data = await api('/api/start', { code: state.code, playerId: state.playerId });
        render(data.room);
      } catch (e) { $('playMsg').textContent = e.message; }
    }

    $('guessForm').onsubmit = async (e) => {
      e.preventDefault();
      if (state.wrongCooldown) return;
      const guess = $('guessInput').value.trim();
      if (!guess) return;
      $('guessInput').value = '';
      try {
        const data = await api('/api/guess', { code: state.code, playerId: state.playerId, guess });
        if (data.correct) {
          $('playMsg').className = 'msg ok';
          $('playMsg').textContent = `Esatto! +${data.points} punti 🎉`;
          showCorrectFx(data.points);
        } else {
          $('playMsg').className = 'msg err';
          $('playMsg').textContent = 'Sbagliato! Attendi 2 secondi...';
          showWrongFx();
        }
        render(data.room);
      } catch (err) {
        $('playMsg').className = 'msg err';
        $('playMsg').textContent = err.message;
      }
    };

    function enterRoom(playerId, room) {
      state.playerId = playerId;
      state.code = room.code;
      $('homeView').classList.add('hidden');
      $('gameView').classList.remove('hidden');
      render(room);
      if (state.pollTimer) clearInterval(state.pollTimer);
      state.pollTimer = setInterval(async () => {
        try {
          const data = await api(`/api/state?code=${encodeURIComponent(state.code)}&playerId=${encodeURIComponent(state.playerId)}`);
          render(data.room);
        } catch (_) {}
      }, 1000);
    }

    function render(room) {
      state.room = room;
      const isHost = room.hostId === state.playerId;
      const diffLabels = { easy: 'Facile', medium: 'Medio', hard: 'Difficile' };
      const modeLabels = { blur: 'Con sfocatura', pixel: 'Pixel', clear: 'Nitida' };
      $('topCode').textContent = room.code;
      $('topCategory').textContent = room.categoryLabel || 'Film';
      $('topRound').textContent = `${room.round}/${room.maxRounds}`;

      $('lobbyPanel').classList.toggle('hidden', room.state !== 'lobby');
      $('playPanel').classList.toggle('hidden', room.state !== 'playing' && room.state !== 'reveal');
      $('endPanel').classList.toggle('hidden', room.state !== 'ended');

      if (room.state === 'lobby') {
        $('lobbyCode').textContent = room.code;
        const modeTxt = modeLabels[room.imageMode] || 'Con sfocatura';
        const diffTxt = diffLabels[room.difficulty] || 'Medio';
        $('lobbyInfo').textContent = `${room.maxRounds} round · ${diffTxt} · ${modeTxt}`;
        $('startBtn').classList.toggle('hidden', !isHost);
        $('waitingHost').classList.toggle('hidden', isHost);
      }

      if ((room.state === 'playing' || room.state === 'reveal') && room.movie) {
        const img = $('movieImg');
        const tileGrid = $('tileGrid');
        if (state.lastImg !== room.movie.imageUrl) {
          state.lastImg = room.movie.imageUrl;
          img.src = room.movie.imageUrl;
          $('playMsg').textContent = '';
          $('guessInput').value = '';
          $('fxWrong').classList.add('hidden');
          $('fxCorrect').classList.add('hidden');
          clearWrongLock();
          buildTileGrid(room.movie.imageUrl);
          buildWordBoxes(room.movie.titleMask || []);
        }
        img.style.objectPosition = `${room.movie.cropX}% ${room.movie.cropY}%`;

        updateWordBoxes(room.movie.titleMask || []);

        const revealSec = room.blurDurationSec || 20;
        const e = room.elapsedSec || 0;
        const isFullyShown = room.state === 'reveal' || (room.me && room.me.guessedThisRound);

        if (room.imageMode === 'pixel' && !isFullyShown) {
          img.style.transform = 'scale(1)';
          img.style.filter = 'blur(0px)';
          tileGrid.classList.remove('hidden');
          updateTileFlip(e / revealSec);
        } else {
          tileGrid.classList.add('hidden');
          const startBlur = 8;
          const startScale = room.difficulty === 'easy' ? 2.1 : room.difficulty === 'hard' ? 3.5 : 2.8;
          let scale = 1, blur = 0;

          if (isFullyShown || room.imageMode === 'clear') {
            scale = 1;
            blur = 0;
          } else if (e < revealSec) {
            const progress = e / revealSec;
            blur = Math.max(0, startBlur * (1 - progress));
            scale = 1 + (startScale - 1) * (1 - progress);
          } else {
            scale = 1;
            blur = 0;
          }

          img.style.transform = `scale(${scale.toFixed(2)})`;
          img.style.filter = `blur(${blur.toFixed(2)}px)`;
        }

        $('timerBadge').textContent = room.state === 'playing' ? `${room.remainingSec}s` : (room.skippedByVote ? 'Saltato' : 'Fine round');

        if (room.movie.year && room.state === 'playing') {
          $('hintBadge').textContent = `Indizio anno: ${room.movie.year}`;
          $('hintBadge').classList.remove('hidden');
        } else {
          $('hintBadge').classList.add('hidden');
        }

        const revealed = room.state === 'reveal';
        $('revealBox').classList.toggle('hidden', !revealed);
        if (revealed) {
          $('revealLabel').textContent = room.skippedByVote ? 'Film saltato! Era:' : 'Il film era:';
          $('revealTitle').textContent = `${room.movie.title} (${room.movie.year || '?'})`;
        }

        const canGuess = room.state === 'playing' && room.me && !room.me.guessedThisRound;
        $('guessForm').classList.toggle('hidden', !canGuess);
        $('wordBoxes').classList.toggle('hidden', !canGuess);

        const skipBtn = $('skipBtn');
        const voted = room.me && room.me.votedSkip;
        skipBtn.classList.toggle('voted', Boolean(voted));
        skipBtn.textContent = voted
          ? `Annulla voto skip (${room.skipVotes}/${room.totalPlayers})`
          : `Salta film (${room.skipVotes}/${room.totalPlayers})`;

        $('nextRoundBtn').classList.toggle('hidden', !(revealed && isHost));
      }

      if (room.state === 'ended') {
        $('restartBtn').classList.toggle('hidden', !isHost);
      }

      $('playersList').innerHTML = room.players.map((p, i) => `
        <div class="player ${p.guessedThisRound ? 'ok' : p.votedSkip ? 'skip' : ''}">
          <span>${i + 1}. ${p.name}${p.id === room.hostId ? ' 👑' : ''}${p.guessedThisRound ? ' ✅' : ''}${p.votedSkip && !p.guessedThisRound ? ' ⏭️' : ''}</span>
          <strong>${p.score} pt</strong>
        </div>
      `).join('');
    }
  </script>
</body>
</html>
