(() => {
  const {
    getConstellationProgress,
    getPraise,
    generatePuzzle,
    evaluateConflicts,
    evaluateCompletionHighlights,
    computeBlockedCells,
    getHintAction
  } = window.FireflyPuzzle;
  const YT = window.YTBridge;
  const Audio = window.SoundEngine;

  const $ = (id) => document.getElementById(id);

  // Persistent save state
  let saveData = {
    level: 1,
    totalScore: 0,
    totalSolved: 0,
    totalStars: 0,
    bestBlitzScore: 0,
    bestBlitzCount: 0,
    autoDots: true
  };

  // Runtime state
  let mode = "journey"; // "journey" | "blitz"
  let blitzLevel = 1;
  let blitzScore = 0;
  let blitzSolved = 0;
  let blitzTimeLeft = 90;

  let puzzle = null;
  let boardState = [];
  let history = [];
  let solved = false;
  let paused = false;
  let menuOpen = false;

  let levelElapsed = 0;
  let streak = 1;
  let hintsUsed = 0;
  let mistakesMade = 0;
  let hasInteractedThisRun = false;

  // Visual & Animation state
  let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  let boardPx = 360;
  let cellPx = 72;
  let boardPad = 4;

  let cursorIdx = -1;
  let hoverIdx = -1;
  let pressedIdx = -1;
  let pointerNormX = 0.5;
  let pointerNormY = 0.5;
  let pointerActive = false;

  let hintFlash = null; // { index, startTime, color }
  let shakeTime = 0;
  let winAnimTime = 0;
  let cellPopTimes = [];
  let prevLitRegCount = 0;
  let anchorSet = new Set();
  let mysteryClaimed = false;
  let wonderTimeout = null;
  let pressStartTime = 0;
  let longPressTriggered = false;
  let temporaryWhisper = "";
  let temporaryWhisperUntil = 0;

  // Drag-painting state
  let pointerDown = false;
  let pointerId = null;
  let startCell = -1;
  let dragMode = null; // null | "paint-dot" | "erase-dot"
  let dragMoved = false;
  let dragSnapshotTaken = false;

  // Particle systems
  const bgFlies = [];
  const particles = [];
  const ripples = [];

  // Canvases
  const bgCanvas = $("bg-canvas");
  const bgCtx = bgCanvas.getContext("2d");
  const boardCanvas = $("board-canvas");
  const ctx = boardCanvas.getContext("2d");

  // ---------- Ambient Background Fireflies ----------
  function initBackground() {
    bgFlies.length = 0;
    const count = 34;
    for (let i = 0; i < count; i++) {
      bgFlies.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.018,
        vy: -0.008 - Math.random() * 0.015,
        r: 1.4 + Math.random() * 2.6,
        phase: Math.random() * Math.PI * 2,
        speed: 1.2 + Math.random() * 1.8,
        hue: Math.random() < 0.78 ? 46 : 152
      });
    }
    resizeCanvases();
  }

  function resizeCanvases() {
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    // Fullscreen background
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    bgCanvas.width = Math.floor(vw * dpr);
    bgCanvas.height = Math.floor(vh * dpr);
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Square puzzle canvas inside stage
    const stage = $("stage");
    const rect = stage.getBoundingClientRect();
    const avail = Math.max(220, Math.floor(Math.min(rect.width - 14, rect.height - 14, 520)));
    boardPx = avail;
    boardCanvas.style.width = avail + "px";
    boardCanvas.style.height = avail + "px";
    boardCanvas.width = Math.floor(avail * dpr);
    boardCanvas.height = Math.floor(avail * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (puzzle) {
      cellPx = (boardPx - boardPad * 2) / puzzle.n;
    }
  }

  // ---------- Particles & Ripples ----------
  function spawnBurst(cellIdx, color, count = 12) {
    const n = puzzle.n;
    const cx = boardPad + ((cellIdx % n) + 0.5) * cellPx;
    const cy = boardPad + (Math.floor(cellIdx / n) + 0.5) * cellPx;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 28 + Math.random() * 68;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.45,
        r: 1.6 + Math.random() * 2.2,
        color
      });
    }
  }

  function spawnRipple(cellIdx, color = "rgba(255, 248, 210, 0.55)") {
    const n = puzzle.n;
    const cx = boardPad + ((cellIdx % n) + 0.5) * cellPx;
    const cy = boardPad + (Math.floor(cellIdx / n) + 0.5) * cellPx;
    ripples.push({
      x: cx,
      y: cy,
      life: 0,
      maxLife: 0.36,
      maxR: cellPx * 0.46,
      color
    });
  }

  // ---------- Formatting & HUD ----------
  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem < 10 ? "0" : ""}${rem}`;
  }

  function setStatus(text, tone = "normal") {
    temporaryWhisper = text;
    temporaryWhisperUntil = performance.now() + 2600;
    const pill = $("whisper-pill");
    pill.classList.toggle("error", tone === "error");
    pill.classList.toggle("success", tone === "success");
    $("whisper-text").textContent = text;
  }

  function showWonderToast(text) {
    const el = $("wonder-toast");
    el.textContent = text;
    el.classList.remove("hidden");
    if (wonderTimeout) clearTimeout(wonderTimeout);
    wonderTimeout = setTimeout(() => {
      el.classList.add("hidden");
    }, 4800);
  }

  function updateSparkPips(flyCount, total) {
    const container = $("spark-pips");
    if (container.childElementCount !== total) {
      container.textContent = "";
      for (let i = 0; i < total; i++) {
        const pip = document.createElement("span");
        pip.className = "spark-pip";
        container.appendChild(pip);
      }
    }
    const pips = container.children;
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle("lit", i < flyCount);
    }
  }

  function updateWhisper() {
    if (!puzzle) return;
    const { flies, bad } = evaluateConflicts(puzzle, boardState);
    const prog = getConstellationProgress(saveData.totalSolved);
    const pill = $("whisper-pill");

    pill.classList.toggle("error", bad.size > 0);
    pill.classList.toggle("success", solved);

    if (bad.size > 0) {
      $("whisper-text").textContent = "Shy fireflies! Give them space — not in the same row, garden, or touching.";
      return;
    }

    if (performance.now() < temporaryWhisperUntil && temporaryWhisper) {
      $("whisper-text").textContent = temporaryWhisper;
      return;
    }

    let msg = "";
    if (solved) {
      msg = "Every firefly is glowing in harmony!";
    } else if (flies.length === puzzle.n - 1) {
      msg = "Just 1 firefly left — the last garden is waiting!";
    } else if (saveData.totalSolved === 0 && mode === "journey") {
      if (flies.length <= anchorSet.size) {
        msg = "1 firefly is awake! Tap twice (or hold) in a quiet garden to wake the next.";
      } else if (flies.length === anchorSet.size + 1) {
        msg = "Nice! Notice how its shadow dots clear the puzzle for you.";
      } else {
        msg = `${puzzle.n - flies.length} more fireflies to awaken "${puzzle.title}"!`;
      }
    } else if (prog.nextTarget) {
      const left = prog.nextTarget.need - saveData.totalSolved;
      msg = `${puzzle.title} · ${left} more garden${left === 1 ? "" : "s"} to reveal ${prog.nextTarget.name}`;
    } else {
      msg = `${puzzle.title} · All Sanctuary Constellations shine above!`;
    }
    $("whisper-text").textContent = msg;
  }

  function updateHUD() {
    if (!puzzle) return;
    const { flies } = evaluateConflicts(puzzle, boardState);

    if (mode === "journey") {
      $("level-label").textContent = `Garden ${saveData.level}`;
      $("biome-name").textContent = `${puzzle.biome.name} · ${puzzle.title}`;
      $("score-val").textContent = String(saveData.totalScore);
      $("timer-val").textContent = formatTime(Math.floor(levelElapsed));
      $("timer-chip").classList.remove("urgent");
    } else {
      $("level-label").textContent = `Rush #${blitzLevel}`;
      $("biome-name").textContent = `${puzzle.biome.name} · Blitz`;
      $("score-val").textContent = String(blitzScore);
      $("timer-val").textContent = formatTime(blitzTimeLeft);
      $("timer-chip").classList.toggle("urgent", blitzTimeLeft <= 15);
    }

    $("biome-dot").style.background = puzzle.biome.accent;
    $("biome-dot").style.boxShadow = `0 0 10px ${puzzle.biome.accent}`;

    $("streak-val").textContent = `x${streak}`;
    $("streak-chip").classList.toggle("hot", streak > 1);

    $("fly-counter").textContent = `${flies.length}/${puzzle.n}`;
    updateSparkPips(flies.length, puzzle.n);
    $("undo-btn").disabled = solved || history.length === 0;
    $("autodots-btn").setAttribute("aria-pressed", String(saveData.autoDots));

    updateWhisper();
  }

  function updateMenuStats() {
    $("menu-best-score").textContent = String(saveData.totalScore);
    $("menu-solved").textContent = String(saveData.totalSolved);
    $("menu-stars").textContent = String(saveData.totalStars);
    const nextN = window.FireflyPuzzle.generatePuzzle(saveData.level, "journey").n;
    $("journey-sub").textContent = `Continue Garden ${saveData.level} (${nextN}×${nextN})`;

    const prog = getConstellationProgress(saveData.totalSolved);
    $("constellation-count").textContent = `${prog.unlockedCount} / ${prog.all.length}`;
    const list = $("constellation-list");
    list.textContent = "";
    prog.all.forEach((c) => {
      const unlocked = saveData.totalSolved >= c.need;
      const item = document.createElement("div");
      item.className = "const-item" + (unlocked ? " unlocked" : "");
      const title = document.createElement("div");
      title.className = "const-title";
      title.textContent = unlocked ? `✦ ${c.name}` : `? Locked (${c.need} gardens)`;
      const sub = document.createElement("div");
      sub.className = "const-sub";
      sub.textContent = unlocked ? c.fact : c.clue;
      item.appendChild(title);
      item.appendChild(sub);
      list.appendChild(item);
    });
  }

  function updateSoundButton() {
    const btn = $("sound-btn");
    if (YT.inPlayables) {
      // YouTube Playables owns master audio control
      btn.classList.add("hidden");
      return;
    }
    btn.classList.remove("hidden");
    const on = Audio.isUserEnabled();
    $("sound-icon-on").classList.toggle("hidden", !on);
    $("sound-icon-off").classList.toggle("hidden", on);
  }

  // ---------- Puzzle Lifecycle ----------
  function startPuzzle(targetLevel, targetMode) {
    mode = targetMode;
    puzzle = generatePuzzle(targetLevel, mode);
    boardState = new Array(puzzle.n * puzzle.n).fill(0);
    cellPopTimes = new Array(puzzle.n * puzzle.n).fill(0);
    anchorSet = new Set(puzzle.anchors || []);
    mysteryClaimed = false;
    temporaryWhisper = "";
    temporaryWhisperUntil = 0;
    $("wonder-toast").classList.add("hidden");

    // Pre-place Anchor fireflies (zero-word visual scaffolding on Garden 1)
    anchorSet.forEach((idx) => {
      boardState[idx] = 2;
      cellPopTimes[idx] = performance.now();
      if (saveData.autoDots) {
        const blocked = computeBlockedCells(puzzle, idx);
        for (let i = 0; i < blocked.length; i++) {
          if (boardState[blocked[i]] === 0) boardState[blocked[i]] = 1;
        }
      }
    });

    history = [];
    solved = false;
    levelElapsed = 0;
    hintsUsed = 0;
    mistakesMade = 0;
    hasInteractedThisRun = false;
    hintFlash = null;
    winAnimTime = 0;
    cursorIdx = -1;
    hoverIdx = -1;
    pressedIdx = -1;
    longPressTriggered = false;
    prevLitRegCount = anchorSet.size;
    particles.length = 0;
    ripples.length = 0;

    cellPx = (boardPx - boardPad * 2) / puzzle.n;
    updateHUD();
  }

  function startJourney() {
    menuOpen = false;
    $("menu-overlay").classList.add("hidden");
    $("win-overlay").classList.add("hidden");
    $("blitz-overlay").classList.add("hidden");
    startPuzzle(saveData.level, "journey");
  }

  function startBlitz() {
    menuOpen = false;
    blitzLevel = 1;
    blitzScore = 0;
    blitzSolved = 0;
    blitzTimeLeft = 90;
    streak = 1;
    $("menu-overlay").classList.add("hidden");
    $("win-overlay").classList.add("hidden");
    $("blitz-overlay").classList.add("hidden");
    startPuzzle(blitzLevel, "blitz");
  }

  function pushHistory() {
    history.push(boardState.slice());
    if (history.length > 80) history.shift();
  }

  function claimMysteryIfHit(idx) {
    if (!puzzle || mysteryClaimed || idx !== puzzle.mysteryIdx) return;
    mysteryClaimed = true;
    const bonus = 35;
    saveData.totalScore += bonus;
    if (mode === "blitz") blitzScore += bonus;
    Audio.sfx.hint();
    spawnBurst(idx, "#8ff0a4", 16);
    showWonderToast(`✦ Moon-Nectar (+${bonus}) · ${puzzle.wonderFact}`);
    YT.saveData(saveData);
    YT.sendScore(saveData.totalScore);
  }

  function setCell(idx, newVal, recordHistory = true) {
    if (solved || idx < 0 || idx >= boardState.length) return;
    if (anchorSet.has(idx)) {
      spawnRipple(idx, "rgba(255, 215, 106, 0.7)");
      setStatus("Anchor firefly — keeps the meadow steady!");
      return;
    }
    if (boardState[idx] === newVal) return;

    if (recordHistory) pushHistory();
    boardState[idx] = newVal;
    claimMysteryIfHit(idx);

    if (newVal === 1) {
      Audio.sfx.dot();
      spawnRipple(idx);
    } else if (newVal === 0) {
      Audio.sfx.clear();
    } else if (newVal === 2) {
      cellPopTimes[idx] = performance.now();
      // Auto-dots helper: dot all newly blocked empty cells
      if (saveData.autoDots) {
        const blocked = computeBlockedCells(puzzle, idx);
        for (let i = 0; i < blocked.length; i++) {
          const b = blocked[i];
          if (boardState[b] === 0) boardState[b] = 1;
        }
      }

      const { flies, bad } = evaluateConflicts(puzzle, boardState);
      if (bad.has(idx)) {
        mistakesMade++;
        shakeTime = 0.28;
        Audio.sfx.bad();
        spawnBurst(idx, "#ff5b76", 10);
      } else {
        Audio.sfx.fly(flies.length - 1);
        spawnBurst(idx, "#ffe27a", 14);
        const lit = evaluateCompletionHighlights(puzzle, boardState, bad);
        if (lit.litRegs.size > prevLitRegCount) {
          spawnRipple(idx, "rgba(143, 240, 164, 0.7)");
        }
        prevLitRegCount = lit.litRegs.size;
      }
    }

    hasInteractedThisRun = true;
    checkVictory();
    updateHUD();
  }

  function checkVictory() {
    if (solved) return;
    const { flies, bad } = evaluateConflicts(puzzle, boardState);
    if (flies.length === puzzle.n && bad.size === 0) {
      solved = true;
      winAnimTime = 0.001;
      Audio.sfx.win();
      setStatus(`Garden complete!`, "success");

      // Celebration bursts on every firefly
      for (let i = 0; i < flies.length; i++) {
        spawnBurst(flies[i], "#ffe885", 16);
      }

      // Score & star calculation
      const n = puzzle.n;
      const parSeconds = n * n * 1.4;
      let stars = 3;
      if (hintsUsed > 0 || levelElapsed > parSeconds * 1.8) stars = 2;
      if (hintsUsed > 1 || levelElapsed > parSeconds * 3.0) stars = 1;

      const basePts = n * 40;
      const speedBonus = Math.max(0, Math.round((parSeconds - levelElapsed) * 3));
      const cleanBonus = mistakesMade === 0 && hintsUsed === 0 ? 60 : 0;
      const earned = Math.round((basePts + speedBonus + cleanBonus) * (1 + (streak - 1) * 0.25));

      if (hintsUsed === 0) {
        streak = Math.min(5, streak + 1);
      } else {
        streak = 1;
      }

      const prevProg = getConstellationProgress(saveData.totalSolved);
      saveData.totalScore += earned;
      saveData.totalSolved += 1;
      saveData.totalStars += stars;
      const newProg = getConstellationProgress(saveData.totalSolved);
      const newlyUnlocked =
        newProg.unlockedCount > prevProg.unlockedCount
          ? newProg.all[newProg.unlockedCount - 1]
          : null;

      if (mode === "journey") {
        saveData.level += 1;
        YT.saveData(saveData);
        YT.sendScore(saveData.totalScore);

        setTimeout(() => {
          if (mode !== "journey" || menuOpen) return;
          showWinOverlay(stars, earned, newlyUnlocked);
        }, 720);
      } else {
        blitzScore += earned;
        blitzSolved += 1;
        blitzTimeLeft = Math.min(120, blitzTimeLeft + 14);
        if (blitzScore > saveData.bestBlitzScore) {
          saveData.bestBlitzScore = blitzScore;
          saveData.bestBlitzCount = blitzSolved;
        }
        YT.saveData(saveData);
        YT.sendScore(saveData.totalScore);

        setTimeout(() => {
          if (mode !== "blitz" || menuOpen || blitzTimeLeft <= 0) return;
          blitzLevel += 1;
          startPuzzle(blitzLevel, "blitz");
        }, 560);
      }
    }
  }

  function showWinOverlay(stars, earned, newlyUnlocked) {
    const starEls = $("win-stars").querySelectorAll(".star");
    starEls.forEach((el, idx) => {
      el.classList.toggle("lit", idx < stars);
    });
    $("win-title").textContent = `${puzzle.title} Lit!`;
    $("win-subtitle").textContent = getPraise(levelElapsed, puzzle.n, mistakesMade, hintsUsed, streak);
    $("win-time").textContent = formatTime(Math.floor(levelElapsed));
    $("win-points").textContent = `+${earned}`;
    $("win-streak").textContent = `x${streak}`;

    const discBox = $("win-discovery");
    if (newlyUnlocked) {
      $("win-discovery-tag").textContent = "✦ Constellation Awakened!";
      $("win-discovery-name").textContent = newlyUnlocked.name;
      $("win-discovery-fact").textContent = newlyUnlocked.fact;
      discBox.classList.remove("hidden");
    } else {
      const next = getConstellationProgress(saveData.totalSolved).nextTarget;
      if (next) {
        const left = next.need - saveData.totalSolved;
        $("win-discovery-tag").textContent = "Sky Whisper";
        $("win-discovery-name").textContent = `${left} garden${left === 1 ? "" : "s"} until ${next.name}`;
        $("win-discovery-fact").textContent = next.clue;
        discBox.classList.remove("hidden");
      } else {
        discBox.classList.add("hidden");
      }
    }

    $("win-overlay").classList.remove("hidden");
  }

  function finishBlitz() {
    solved = true;
    if (blitzScore > saveData.bestBlitzScore) {
      saveData.bestBlitzScore = blitzScore;
      saveData.bestBlitzCount = blitzSolved;
      YT.saveData(saveData);
    }
    $("blitz-score").textContent = String(blitzScore);
    $("blitz-count").textContent = String(blitzSolved);
    $("blitz-best").textContent = String(saveData.bestBlitzScore);
    $("blitz-overlay").classList.remove("hidden");
  }

  // ---------- Pointer & Keyboard Input ----------
  function cellFromClientPos(clientX, clientY) {
    const rect = boardCanvas.getBoundingClientRect();
    const x = clientX - rect.left - boardPad;
    const y = clientY - rect.top - boardPad;
    if (x < 0 || y < 0) return -1;
    const c = Math.floor(x / cellPx);
    const r = Math.floor(y / cellPx);
    if (c < 0 || r < 0 || c >= puzzle.n || r >= puzzle.n) return -1;
    return r * puzzle.n + c;
  }

  boardCanvas.addEventListener("contextmenu", (e) => e.preventDefault());

  window.addEventListener("pointermove", (e) => {
    pointerNormX = Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth)));
    pointerNormY = Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight)));
    pointerActive = true;
  }, { passive: true });

  boardCanvas.addEventListener("pointerdown", (e) => {
    if (solved || menuOpen || paused) return;
    Audio.unlock();
    const idx = cellFromClientPos(e.clientX, e.clientY);
    if (idx < 0) return;

    if (e.button === 2) {
      setCell(idx, boardState[idx] === 2 ? 0 : 2, true);
      return;
    }

    pointerDown = true;
    pointerId = e.pointerId;
    startCell = idx;
    pressedIdx = idx;
    pressStartTime = performance.now();
    longPressTriggered = false;
    hoverIdx = idx;
    dragMoved = false;
    dragSnapshotTaken = false;
    dragMode = anchorSet.has(idx)
      ? null
      : boardState[idx] === 1
      ? "erase-dot"
      : boardState[idx] === 0
      ? "paint-dot"
      : null;
    try { boardCanvas.setPointerCapture(e.pointerId); } catch {}
  });

  boardCanvas.addEventListener("pointermove", (e) => {
    if (!puzzle || menuOpen || paused) return;
    const idx = cellFromClientPos(e.clientX, e.clientY);
    hoverIdx = idx;

    if (!pointerDown || e.pointerId !== pointerId || solved) return;
    if (idx < 0 || (idx === startCell && !dragMoved)) return;

    if (!dragMoved && idx !== startCell) {
      dragMoved = true;
      pressedIdx = -1;
      if (dragMode) {
        if (!dragSnapshotTaken) {
          pushHistory();
          dragSnapshotTaken = true;
        }
        applyDragToCell(startCell);
      }
    }
    if (dragMoved && dragMode && idx >= 0) {
      applyDragToCell(idx);
    }
  });

  function applyDragToCell(idx) {
    if (anchorSet.has(idx)) return;
    if (dragMode === "paint-dot" && boardState[idx] === 0) {
      boardState[idx] = 1;
      hasInteractedThisRun = true;
      claimMysteryIfHit(idx);
      Audio.sfx.dot();
      spawnRipple(idx);
      updateHUD();
    } else if (dragMode === "erase-dot" && boardState[idx] === 1) {
      boardState[idx] = 0;
      hasInteractedThisRun = true;
      Audio.sfx.clear();
      updateHUD();
    }
  }

  function endPointer(e) {
    if (!pointerDown || e.pointerId !== pointerId) return;
    pointerDown = false;
    pressedIdx = -1;
    if (!dragMoved && !longPressTriggered && startCell >= 0 && !solved && !menuOpen && !paused) {
      setCell(startCell, (boardState[startCell] + 1) % 3, true);
    }
    longPressTriggered = false;
    startCell = -1;
    dragMode = null;
    dragMoved = false;
  }

  boardCanvas.addEventListener("pointerup", endPointer);
  boardCanvas.addEventListener("pointercancel", endPointer);
  boardCanvas.addEventListener("pointerleave", () => {
    if (!pointerDown) hoverIdx = -1;
  });

  window.addEventListener("keydown", (e) => {
    if (menuOpen || paused || !puzzle) return;
    const n = puzzle.n;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
      e.preventDefault();
    }
    if (cursorIdx < 0 && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      cursorIdx = 0;
      return;
    }
    if (e.key === "ArrowUp" || e.key === "w") cursorIdx = (cursorIdx - n + n * n) % (n * n);
    else if (e.key === "ArrowDown" || e.key === "s") cursorIdx = (cursorIdx + n) % (n * n);
    else if (e.key === "ArrowLeft" || e.key === "a") cursorIdx = Math.floor(cursorIdx / n) * n + ((cursorIdx % n - 1 + n) % n);
    else if (e.key === "ArrowRight" || e.key === "d") cursorIdx = Math.floor(cursorIdx / n) * n + ((cursorIdx % n + 1) % n);
    else if (e.key === " " || e.key === "Enter") {
      if (cursorIdx >= 0 && !solved) {
        Audio.unlock();
        setCell(cursorIdx, (boardState[cursorIdx] + 1) % 3, true);
      }
    } else if (e.key === "z" || e.key === "Z") {
      $("undo-btn").click();
    } else if (e.key === "h" || e.key === "H") {
      $("hint-btn").click();
    } else if (e.key === "r" || e.key === "R") {
      $("reset-btn").click();
    }
  });

  // ---------- UI Button Bindings ----------
  $("play-journey-btn").onclick = () => { Audio.unlock(); startJourney(); };
  $("play-blitz-btn").onclick = () => { Audio.unlock(); startBlitz(); };
  $("next-garden-btn").onclick = () => { Audio.unlock(); startJourney(); };
  $("blitz-retry-btn").onclick = () => { Audio.unlock(); startBlitz(); };
  $("blitz-home-btn").onclick = () => {
    $("blitz-overlay").classList.add("hidden");
    updateMenuStats();
    menuOpen = true;
    $("menu-overlay").classList.remove("hidden");
  };

  $("mode-btn").onclick = () => {
    Audio.unlock();
    updateMenuStats();
    menuOpen = true;
    $("menu-overlay").classList.remove("hidden");
  };

  $("whisper-pill").onclick = () => {
    Audio.unlock();
    updateMenuStats();
    menuOpen = true;
    $("menu-overlay").classList.remove("hidden");
  };

  $("menu-close-btn").onclick = () => {
    Audio.unlock();
    menuOpen = false;
    $("menu-overlay").classList.add("hidden");
  };

  $("help-btn").onclick = () => {
    Audio.unlock();
    $("help-overlay").classList.remove("hidden");
  };
  $("help-close-btn").onclick = () => {
    $("help-overlay").classList.add("hidden");
  };

  $("sound-btn").onclick = () => {
    Audio.setUserEnabled(!Audio.isUserEnabled());
    updateSoundButton();
  };

  $("undo-btn").onclick = () => {
    Audio.unlock();
    if (solved || history.length === 0) return;
    boardState = history.pop();
    Audio.sfx.clear();
    updateHUD();
  };

  $("autodots-btn").onclick = () => {
    Audio.unlock();
    saveData.autoDots = !saveData.autoDots;
    YT.saveData(saveData);
    updateHUD();
    setStatus(saveData.autoDots ? "Auto-Dots enabled" : "Auto-Dots off");
  };

  $("hint-btn").onclick = () => {
    Audio.unlock();
    if (solved || !puzzle) return;
    const action = getHintAction(puzzle, boardState);
    if (!action) return;
    hintsUsed++;
    Audio.sfx.hint();
    hintFlash = {
      index: action.index,
      startTime: performance.now(),
      color: action.type === "remove-wrong" ? "#ff7b93" : "#78ffd6"
    };
    setCell(action.index, action.value, true);
    setStatus(
      action.type === "remove-wrong"
        ? "Hint: removed a misplaced firefly"
        : "Hint: placed a guaranteed firefly",
      "success"
    );
  };

  $("reset-btn").onclick = () => {
    Audio.unlock();
    if (solved || !puzzle) return;
    const hasRemovable = boardState.some((v, idx) => v !== 0 && !anchorSet.has(idx));
    if (hasRemovable) {
      pushHistory();
      for (let i = 0; i < boardState.length; i++) {
        if (!anchorSet.has(i)) boardState[i] = 0;
      }
      Audio.sfx.clear();
      updateHUD();
    }
  };

  // ---------- Rendering ----------
  function drawCellMotif(cx, cy, size, motif) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 1.1;
    const s = size * 0.16;

    if (motif === "petal") {
      for (let k = 0; k < 4; k++) {
        ctx.save();
        ctx.rotate((Math.PI / 2) * k + 0.4);
        ctx.beginPath();
        ctx.ellipse(s * 0.55, 0, s * 0.5, s * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (motif === "leaf") {
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.9, s * 0.42, -0.6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (motif === "ripple" || motif === "ring") {
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.75, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2);
      ctx.stroke();
    } else if (motif === "star" || motif === "spark") {
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(0, s);
      ctx.moveTo(-s, 0);
      ctx.lineTo(s, 0);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(-s * 0.38, -s * 0.25, s * 0.28, 0, Math.PI * 2);
      ctx.arc(s * 0.38, s * 0.25, s * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function renderBackground(now, dt) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    bgCtx.clearRect(0, 0, vw, vh);

    const glowBoost = winAnimTime > 0 ? 1.55 : 1;
    for (let i = 0; i < bgFlies.length; i++) {
      const f = bgFlies[i];
      if (!paused) {
        if (pointerActive && i % 3 === 0) {
          const dx = pointerNormX - f.x;
          const dy = pointerNormY - f.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.04 && dist < 0.35) {
            f.x += dx * 0.14 * dt;
            f.y += dy * 0.14 * dt;
          }
        }
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.y < -0.05) { f.y = 1.05; f.x = Math.random(); }
        if (f.x < -0.05) f.x = 1.05;
        if (f.x > 1.05) f.x = -0.05;
      }
      const px = f.x * vw;
      const py = f.y * vh;
      const pulse = 0.45 + 0.55 * Math.sin(now * 0.002 * f.speed + f.phase);
      const radius = f.r * (2.8 + pulse * 2.5) * glowBoost;
      const grad = bgCtx.createRadialGradient(px, py, 0, px, py, radius);
      grad.addColorStop(0, `hsla(${f.hue}, 100%, 84%, ${0.65 * pulse})`);
      grad.addColorStop(0.35, `hsla(${f.hue}, 95%, 65%, ${0.22 * pulse})`);
      grad.addColorStop(1, `hsla(${f.hue}, 95%, 60%, 0)`);
      bgCtx.fillStyle = grad;
      bgCtx.beginPath();
      bgCtx.arc(px, py, radius, 0, Math.PI * 2);
      bgCtx.fill();
    }
  }

  function renderBoard(now, dt) {
    if (!puzzle) return;
    const n = puzzle.n;
    const { flies, bad, pairs } = evaluateConflicts(puzzle, boardState);
    const lit = evaluateCompletionHighlights(puzzle, boardState, bad);
    const activeCell = cursorIdx >= 0 ? cursorIdx : hoverIdx;
    const activeRow = activeCell >= 0 ? Math.floor(activeCell / n) : -1;
    const activeCol = activeCell >= 0 ? activeCell % n : -1;
    const activeReg = activeCell >= 0 ? puzzle.reg[activeCell] : -1;

    ctx.clearRect(0, 0, boardPx, boardPx);
    ctx.save();

    if (shakeTime > 0) {
      const mag = (shakeTime / 0.28) * 5;
      ctx.translate(Math.sin(now * 0.09) * mag, 0);
    }

    // Outer frame fill
    ctx.fillStyle = "#080d1e";
    ctx.fillRect(0, 0, boardPx, boardPx);

    // 1. Draw Garden Cells + Motifs + Completion Bloom
    const colors = puzzle.biome.colors;
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n);
      const c = i % n;
      const g = puzzle.reg[i];
      const x = boardPad + c * cellPx;
      const y = boardPad + r * cellPx;
      const cx = x + cellPx * 0.5;
      const cy = y + cellPx * 0.5;

      ctx.save();
      if (i === pressedIdx && !solved) {
        ctx.translate(cx, cy);
        ctx.scale(0.93, 0.93);
        ctx.translate(-cx, -cy);
      }

      ctx.fillStyle = colors[g % colors.length];
      ctx.fillRect(x, y, cellPx + 0.5, cellPx + 0.5);

      // Subtle botanical depth gradient inside each cell
      const cellGrad = ctx.createLinearGradient(x, y, x, y + cellPx);
      cellGrad.addColorStop(0, "rgba(255, 255, 255, 0.14)");
      cellGrad.addColorStop(0.5, "rgba(255, 255, 255, 0)");
      cellGrad.addColorStop(1, "rgba(8, 12, 28, 0.18)");
      ctx.fillStyle = cellGrad;
      ctx.fillRect(x, y, cellPx, cellPx);

      // Subtle region botanical watermark when empty or dotted
      if (boardState[i] !== 2) {
        const motif = puzzle.motifs ? puzzle.motifs[g % puzzle.motifs.length] : "petal";
        drawCellMotif(cx, cy, cellPx, motif);
      }

      // Row / Column / Garden lit shimmer when safely occupied by 1 firefly
      if (!solved && (lit.litRegs.has(g) || lit.litRows.has(r) || lit.litCols.has(c))) {
        const bonus = (lit.litRegs.has(g) ? 0.08 : 0) + (lit.litRows.has(r) || lit.litCols.has(c) ? 0.04 : 0);
        ctx.fillStyle = `rgba(255, 240, 165, ${bonus})`;
        ctx.fillRect(x, y, cellPx, cellPx);
      }

      // Goal-Gradient heartbeat on the final unlit garden when n - 1 fireflies are safely placed
      if (!solved && flies.length === n - 1 && bad.size === 0 && !lit.litRegs.has(g)) {
        const beat = (Math.sin(now * 0.006) + 1) * 0.5;
        ctx.fillStyle = `rgba(143, 240, 164, ${0.07 + beat * 0.1})`;
        ctx.fillRect(x, y, cellPx, cellPx);
      }

      // Soft focus tint for hovered/cursor row, col, garden
      if (activeCell >= 0 && !solved) {
        if (i === activeCell) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
          ctx.fillRect(x, y, cellPx, cellPx);
        } else if (r === activeRow || c === activeCol || g === activeReg) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.065)";
          ctx.fillRect(x, y, cellPx, cellPx);
        }
      }

      // Win shimmer wave
      if (solved && winAnimTime > 0) {
        const wave = Math.max(0, Math.sin(winAnimTime * 5 - (r + c) * 0.45));
        ctx.fillStyle = `rgba(255, 245, 175, ${wave * 0.28})`;
        ctx.fillRect(x, y, cellPx, cellPx);
      }

      ctx.restore();
    }

    // First-time Curiosity Beacon (non-blocking visual invite on Garden 1 before first player action)
    if (saveData.totalSolved === 0 && !hasInteractedThisRun && mode === "journey" && puzzle.sol.length > 1 && !solved) {
      const inviteIdx = 1 * n + puzzle.sol[1];
      const ix = boardPad + ((inviteIdx % n) + 0.5) * cellPx;
      const iy = boardPad + (Math.floor(inviteIdx / n) + 0.5) * cellPx;
      const p = (Math.sin(now * 0.005) + 1) * 0.5;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 232, 130, ${0.45 + p * 0.45})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ix, iy, cellPx * (0.24 + p * 0.14), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Thin internal grid lines & Thick garden borders
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        const g = puzzle.reg[i];
        const x = boardPad + c * cellPx;
        const y = boardPad + r * cellPx;

        if (r > 0) {
          const same = puzzle.reg[i - n] === g;
          ctx.fillStyle = same ? "rgba(8, 12, 28, 0.28)" : "#070b18";
          const h = same ? 1 : 3.6;
          ctx.fillRect(x - (same ? 0 : 1.5), y - h / 2, cellPx + (same ? 0 : 3), h);
        }
        if (c > 0) {
          const same = puzzle.reg[i - 1] === g;
          ctx.fillStyle = same ? "rgba(8, 12, 28, 0.28)" : "#070b18";
          const w = same ? 1 : 3.6;
          ctx.fillRect(x - w / 2, y - (same ? 0 : 1.5), w, cellPx + (same ? 0 : 3));
        }
      }
    }

    // 3. Dots, Fireflies, Conflict Rings, Keyboard Cursor
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n);
      const c = i % n;
      const x = boardPad + c * cellPx;
      const y = boardPad + r * cellPx;
      const cx = x + cellPx * 0.5;
      const cy = y + cellPx * 0.5;

      if (!mysteryClaimed && i === puzzle.mysteryIdx && boardState[i] !== 2 && !solved) {
        // Shimmering Mystery Dewdrop Bud
        const shimmer = (Math.sin(now * 0.005 + i) + 1) * 0.5;
        ctx.save();
        const dg = ctx.createRadialGradient(cx, cy, 1, cx, cy, cellPx * 0.24);
        dg.addColorStop(0, "rgba(210, 255, 235, 0.95)");
        dg.addColorStop(0.55, `rgba(110, 235, 180, ${0.45 + shimmer * 0.3})`);
        dg.addColorStop(1, "rgba(110, 235, 180, 0)");
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(cx, cy, cellPx * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (boardState[i] === 1) {
        ctx.fillStyle = "rgba(255, 250, 232, 0.72)";
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(3, cellPx * 0.085), 0, Math.PI * 2);
        ctx.fill();
      } else if (boardState[i] === 2) {
        drawFirefly(cx, cy, cellPx, now, i, bad.has(i), activeCell, n);
        if (anchorSet.has(i)) {
          ctx.strokeStyle = "rgba(255, 235, 150, 0.48)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(cx, cy, cellPx * 0.38, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Long-press quick-firefly charge ring
      if (pointerDown && !dragMoved && i === pressedIdx && !anchorSet.has(i) && boardState[i] !== 2 && !solved) {
        const pct = Math.min(1, Math.max(0, (now - pressStartTime) / 280));
        if (pct > 0.12) {
          ctx.strokeStyle = "rgba(255, 224, 110, 0.92)";
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(cx, cy, cellPx * 0.34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
          ctx.stroke();
        }
      }

      if (bad.has(i)) {
        const pulse = 0.65 + 0.35 * Math.sin(now * 0.012);
        ctx.strokeStyle = `rgba(255, 59, 92, ${pulse})`;
        ctx.lineWidth = Math.max(2.5, cellPx * 0.07);
        ctx.strokeRect(x + 3, y + 3, cellPx - 6, cellPx - 6);
      }

      if (i === cursorIdx && !solved) {
        ctx.strokeStyle = "rgba(255, 235, 140, 0.9)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 2, y + 2, cellPx - 4, cellPx - 4);
      }
    }

    // 4. Conflict connector lines + human-readable micro-label (drawn above fireflies for crisp legibility)
    if (pairs.length > 0) {
      ctx.save();
      for (let p = 0; p < pairs.length; p++) {
        const { a, b, reason } = pairs[p];
        const ax = boardPad + ((a % n) + 0.5) * cellPx;
        const ay = boardPad + (Math.floor(a / n) + 0.5) * cellPx;
        const bx = boardPad + ((b % n) + 0.5) * cellPx;
        const by = boardPad + (Math.floor(b / n) + 0.5) * cellPx;

        ctx.strokeStyle = "rgba(255, 72, 102, 0.85)";
        ctx.lineWidth = Math.max(2, cellPx * 0.055);
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -now * 0.03;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        const horizontal = Math.abs(ay - by) < cellPx * 0.45;
        const badgeY = horizontal ? (ay < cellPx ? my + cellPx * 0.34 : my - cellPx * 0.34) : my;
        const label =
          reason === "touching" ? "Too shy!" :
          reason === "garden" ? "Same garden" :
          reason === "row" ? "Same row" : "Same col";
        ctx.setLineDash([]);
        ctx.font = "700 10px ui-sans-serif, system-ui, sans-serif";
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = "rgba(22, 8, 18, 0.94)";
        ctx.beginPath();
        ctx.roundRect(mx - tw * 0.5, badgeY - 9, tw, 18, 9);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 91, 118, 0.9)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = "#ffd0d8";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, mx, badgeY + 0.5);
      }
      ctx.restore();
    }

    // 5. Hint Flash Beacon
    if (hintFlash) {
      const age = (now - hintFlash.startTime) / 1000;
      if (age < 1.3) {
        const i = hintFlash.index;
        const cx = boardPad + ((i % n) + 0.5) * cellPx;
        const cy = boardPad + (Math.floor(i / n) + 0.5) * cellPx;
        const alpha = 1 - age / 1.3;
        ctx.strokeStyle = hintFlash.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, cellPx * (0.24 + age * 0.36), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        hintFlash = null;
      }
    }

    // 6. Ripples & Sparkle Particles
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.life += dt;
      if (rp.life >= rp.maxLife) {
        ripples.splice(i, 1);
        continue;
      }
      const p = rp.life / rp.maxLife;
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.maxR * p, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 40 * dt;
      const alpha = 1 - pt.life / pt.maxLife;
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * alpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function drawFirefly(cx, cy, size, now, idx, isBad, activeCell, n) {
    const age = Math.min(1, (now - (cellPopTimes[idx] || 0)) / 240);
    // Elastic pop-in
    const pop = age < 1 ? 1 + Math.sin(age * Math.PI) * 0.25 * (1 - age) : 1;
    const bob = Math.sin(now * 0.004 + idx * 1.7) * (size * 0.025);
    const flutter = Math.sin(now * (isBad ? 0.045 : 0.024) + idx * 2.1) * (isBad ? 0.35 : 0.22);
    const blink = 0.85 + 0.15 * Math.sin(now * 0.003 + idx * 2.9);

    // Curious lean toward cursor/finger, or nervous jitter if conflicting
    let tilt = 0;
    let jitterX = 0;
    if (isBad) {
      jitterX = Math.sin(now * 0.055 + idx) * (size * 0.03);
    } else if (activeCell >= 0 && activeCell !== idx) {
      const dc = (activeCell % n) - (idx % n);
      tilt = Math.max(-0.22, Math.min(0.22, dc * 0.07));
    }

    ctx.save();
    ctx.translate(cx + jitterX, cy + bob);
    ctx.rotate(tilt);
    ctx.scale(pop, pop);

    // Bioluminescent Aura
    const glowR = size * 0.48;
    const aura = ctx.createRadialGradient(0, size * 0.08, size * 0.05, 0, size * 0.08, glowR);
    if (isBad) {
      aura.addColorStop(0, "rgba(255, 110, 130, 0.72)");
      aura.addColorStop(1, "rgba(255, 60, 90, 0)");
    } else {
      aura.addColorStop(0, `rgba(255, 240, 130, ${0.85 * blink})`);
      aura.addColorStop(0.45, `rgba(255, 212, 72, ${0.32 * blink})`);
      aura.addColorStop(1, "rgba(255, 212, 72, 0)");
    }
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, size * 0.08, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Wings (Left & Right)
    const wingW = size * 0.21;
    const wingH = size * 0.12;
    ctx.fillStyle = "rgba(245, 252, 255, 0.82)";

    ctx.save();
    ctx.translate(-size * 0.08, -size * 0.08);
    ctx.rotate(-0.45 + flutter);
    ctx.beginPath();
    ctx.ellipse(-wingW * 0.45, 0, wingW, wingH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(size * 0.08, -size * 0.08);
    ctx.rotate(0.45 - flutter);
    ctx.beginPath();
    ctx.ellipse(wingW * 0.45, 0, wingW, wingH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Body (Head/Thorax + Glowing Abdomen)
    ctx.fillStyle = "#211d36";
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.09, size * 0.1, size * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    const abGrad = ctx.createRadialGradient(0, size * 0.09, 1, 0, size * 0.09, size * 0.15);
    abGrad.addColorStop(0, "#ffffff");
    abGrad.addColorStop(0.55, isBad ? "#ff8ca0" : "#fff176");
    abGrad.addColorStop(1, isBad ? "#ff3d5a" : "#ffbe2e");
    ctx.fillStyle = abGrad;
    ctx.beginPath();
    ctx.ellipse(0, size * 0.08, size * 0.125, size * 0.155, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // ---------- Main Animation Loop ----------
  let lastFrame = performance.now();
  let lastBlitzTick = 0;

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;

    if (!paused) {
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
      if (winAnimTime > 0) winAnimTime += dt;

      if (
        pointerDown &&
        !dragMoved &&
        !longPressTriggered &&
        pressedIdx >= 0 &&
        !anchorSet.has(pressedIdx) &&
        boardState[pressedIdx] !== 2 &&
        !solved &&
        !menuOpen &&
        now - pressStartTime >= 280
      ) {
        longPressTriggered = true;
        const target = pressedIdx;
        pressedIdx = -1;
        setCell(target, 2, true);
      }

      if (!menuOpen && !solved && puzzle) {
        levelElapsed += dt;
        if (mode === "blitz") {
          const prevSec = Math.ceil(blitzTimeLeft);
          blitzTimeLeft = Math.max(0, blitzTimeLeft - dt);
          const curSec = Math.ceil(blitzTimeLeft);
          if (curSec !== prevSec) {
            $("timer-val").textContent = formatTime(blitzTimeLeft);
            $("timer-chip").classList.toggle("urgent", blitzTimeLeft <= 15);
            if (curSec > 0 && curSec <= 5 && curSec !== lastBlitzTick) {
              lastBlitzTick = curSec;
              Audio.sfx.tick();
            }
          }
          if (blitzTimeLeft <= 0) {
            finishBlitz();
          }
        } else {
          const timerEl = $("timer-val");
          const formatted = formatTime(Math.floor(levelElapsed));
          if (timerEl.textContent !== formatted) timerEl.textContent = formatted;
        }
      }
    }

    renderBackground(now, dt);
    renderBoard(now, dt);
    requestAnimationFrame(tick);
  }

  // ---------- Boot Sequence (YouTube Playables Compliant) ----------
  async function boot() {
    initBackground();
    window.addEventListener("resize", resizeCanvases);
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(resizeCanvases).observe($("stage"));
    }

    // Signal firstFrameReady immediately once splash UI is rendered
    requestAnimationFrame(() => {
      YT.firstFrameReady();
    });

    // Wire YouTube Playables system audio & pause/resume lifecycle
    Audio.setHostEnabled(YT.isAudioEnabled());
    YT.onAudioEnabledChange((enabled) => {
      Audio.setHostEnabled(enabled);
    });

    YT.onLifecycle(
      () => {
        paused = true;
        Audio.pause();
        if (!menuOpen) $("pause-overlay").classList.remove("hidden");
        YT.saveData(saveData);
      },
      () => {
        paused = false;
        lastFrame = performance.now();
        $("pause-overlay").classList.add("hidden");
        Audio.resume();
      }
    );

    // Await loadData BEFORE any saveData can run
    saveData = await YT.loadData(saveData);
    updateSoundButton();
    updateMenuStats();

    // Prepare initial board and start immediately into live gameplay (zero-friction entry)
    startPuzzle(saveData.level, "journey");
    resizeCanvases();

    $("loading-overlay").classList.add("hidden");
    $("menu-overlay").classList.add("hidden");
    menuOpen = false;

    requestAnimationFrame(() => {
      YT.gameReady();
      requestAnimationFrame(tick);
    });
  }

  boot();
})();
