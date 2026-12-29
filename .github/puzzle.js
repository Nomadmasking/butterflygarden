(() => {
  const BIOMES = [
    {
      name: "Moonlit Meadow",
      accent: "#ffd76a",
      colors: ["#6b60c7", "#349485", "#c76482", "#4d82cf", "#b58640", "#619b53", "#9b5cb0", "#c4654d", "#4c99aa"]
    },
    {
      name: "Sakura Pond",
      accent: "#ffb3d1",
      colors: ["#d46a8c", "#3a9679", "#7b69c4", "#cfa046", "#4f86c6", "#5f9c60", "#b25e94", "#c97654", "#4b959e"]
    },
    {
      name: "Luminous Moss",
      accent: "#8ff0a4",
      colors: ["#4a9966", "#2f8d96", "#88a146", "#7462c2", "#bf8242", "#3e7ec7", "#ad5ea4", "#bd5c5c", "#598a74"]
    },
    {
      name: "Starlight Conservatory",
      accent: "#b8b2ff",
      colors: ["#725cc7", "#4874c9", "#bf5e88", "#3c948b", "#c4943f", "#8a5cb8", "#579964", "#c25e52", "#4e8ca8"]
    }
  ];

  const GARDEN_TITLES = [
    "The First Spark",
    "Where Two Rivers Meet",
    "Whispering Reeds",
    "Hidden Blossom",
    "Lantern Crossing",
    "Velvet Canopy",
    "Silver Dewdrop",
    "Echoing Hollow",
    "Driftwood Cove",
    "Twilight Arch",
    "Moth's Secret",
    "Starfall Terrace",
    "Sunken Clover",
    "Amber Clearing",
    "Glasshouse Mist",
    "Midnight Crown"
  ];

  const FIREFLY_WONDERS = [
    "Real fireflies flash in unique rhythms—each species speaks its own light dialect.",
    "Some meadows synchronize thousands of fireflies to blink in a single living wave.",
    "Firefly light is nearly 100% efficient—almost zero heat, pure cold glow.",
    "Even firefly larvae glow softly beneath damp moss, earning the name 'glowworms'.",
    "In twilight forests, fireflies wait for exact dusk brightness before their first spark.",
    "A single firefly pulse lasts just 300 milliseconds—long enough to cross a meadow."
  ];

  const CONSTELLATIONS = [
    {
      id: "owl",
      name: "The Starlight Owl",
      need: 2,
      clue: "1 spark already glimmers in the pines...",
      fact: "Discovered! Its golden eyes only blink when every garden is in harmony."
    },
    {
      id: "fox",
      name: "The Moon Fox",
      need: 4,
      clue: "Leaves silver pawprints between sleeping petals.",
      fact: "Discovered! Legends say it guides lost fireflies home at midnight."
    },
    {
      id: "dragonfly",
      name: "The Dawn Dragonfly",
      need: 6,
      clue: "Skims across mirror-still lotus ponds.",
      fact: "Discovered! Its four translucent wings refract starlight into emerald sparks."
    },
    {
      id: "deer",
      name: "The Moss Stag",
      need: 9,
      clue: "Carries blooming constellations on its antlers.",
      fact: "Discovered! Where it steps, bioluminescent moss awakens."
    },
    {
      id: "whale",
      name: "The Sky Whale",
      need: 12,
      clue: "Swims slowly through the deepest indigo clouds.",
      fact: "Discovered! Its song turns scattered sparks into galaxies."
    },
    {
      id: "phoenix",
      name: "The Lantern Phoenix",
      need: 16,
      clue: "Rises only for true keepers of the night.",
      fact: "Discovered! Every flame in the sanctuary now answers your call."
    }
  ];

  const MOTIFS = ["petal", "leaf", "ripple", "star", "clover", "moss", "spark", "drop", "ring"];

  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rnd) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function neighbors4(idx, n) {
    const r = Math.floor(idx / n);
    const c = idx % n;
    const out = [];
    if (r > 0) out.push(idx - n);
    if (r < n - 1) out.push(idx + n);
    if (c > 0) out.push(idx - 1);
    if (c < n - 1) out.push(idx + 1);
    return out;
  }

  function buildSolution(n, rnd) {
    const p = new Array(n);
    const baseCols = Array.from({ length: n }, (_, i) => i);

    function go(r, usedCols) {
      if (r === n) return true;
      const candidates = shuffle(baseCols.slice(), rnd);
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if ((usedCols & (1 << c)) !== 0) continue;
        if (r > 0 && Math.abs(c - p[r - 1]) < 2) continue;
        p[r] = c;
        if (go(r + 1, usedCols | (1 << c))) return true;
      }
      return false;
    }

    go(0, 0);
    return p;
  }

  function findAltSolution(reg, n, sol) {
    const p = new Array(n);
    const rowColsByReg = Array.from({ length: n }, (_, r) => {
      const row = new Array(n);
      for (let c = 0; c < n; c++) row[c] = reg[r * n + c];
      return row;
    });

    function go(r, colsMask, regsMask) {
      if (r === n) {
        for (let i = 0; i < n; i++) {
          if (p[i] !== sol[i]) return true;
        }
        return false;
      }
      const rowRegs = rowColsByReg[r];
      const prevC = r > 0 ? p[r - 1] : -10;
      for (let c = 0; c < n; c++) {
        if ((colsMask & (1 << c)) !== 0) continue;
        if (r > 0 && Math.abs(c - prevC) < 2) continue;
        const g = rowRegs[c];
        if ((regsMask & (1 << g)) !== 0) continue;
        p[r] = c;
        if (go(r + 1, colsMask | (1 << c), regsMask | (1 << g))) return true;
      }
      return false;
    }

    return go(0, 0, 0) ? p : null;
  }

  function isRegionConnected(reg, n, g, startIdx) {
    let total = 0;
    for (let i = 0; i < reg.length; i++) {
      if (reg[i] === g) total++;
    }
    const seen = new Set([startIdx]);
    const stack = [startIdx];
    while (stack.length > 0) {
      const cur = stack.pop();
      const nbrs = neighbors4(cur, n);
      for (let i = 0; i < nbrs.length; i++) {
        const j = nbrs[i];
        if (reg[j] === g && !seen.has(j)) {
          seen.add(j);
          stack.push(j);
        }
      }
    }
    return seen.size === total;
  }

  function sizeForLevel(level, mode) {
    if (mode === "blitz") {
      return level <= 2 ? 5 : level <= 6 ? 6 : 7;
    }
    if (level <= 3) return 5;
    if (level <= 9) return 6;
    if (level <= 18) return 7;
    if (level <= 30) return 8;
    return 9;
  }

  function biomeForLevel(level) {
    const idx = Math.floor((Math.max(1, level) - 1) / 4) % BIOMES.length;
    return BIOMES[idx];
  }

  function titleForLevel(level) {
    const idx = (Math.max(1, level) - 1) % GARDEN_TITLES.length;
    return GARDEN_TITLES[idx];
  }

  function getConstellationProgress(totalSolved) {
    let unlockedCount = 0;
    let nextTarget = null;
    for (let i = 0; i < CONSTELLATIONS.length; i++) {
      if (totalSolved >= CONSTELLATIONS[i].need) {
        unlockedCount++;
      } else if (!nextTarget) {
        nextTarget = CONSTELLATIONS[i];
      }
    }
    return { unlockedCount, nextTarget, all: CONSTELLATIONS };
  }

  function generatePuzzle(level, mode = "journey", extraSeed = 0) {
    const n = sizeForLevel(level, mode);
    const seed = (level * 7919 + (mode === "blitz" ? 31337 : 0) + extraSeed * 104729) >>> 0;
    const rnd = createRng(seed);

    for (let attempt = 0; attempt < 50; attempt++) {
      const sol = buildSolution(n, rnd);
      const reg = new Array(n * n).fill(-1);
      for (let r = 0; r < n; r++) {
        reg[r * n + sol[r]] = r;
      }

      // Grow organic regions outward from each solution cell
      let remaining = n * n - n;
      while (remaining > 0) {
        const frontier = [];
        for (let i = 0; i < reg.length; i++) {
          if (reg[i] >= 0) continue;
          const nbrs = neighbors4(i, n);
          for (let k = 0; k < nbrs.length; k++) {
            const j = nbrs[k];
            if (reg[j] >= 0) frontier.push([i, reg[j]]);
          }
        }
        const pick = frontier[Math.floor(rnd() * frontier.length)];
        if (reg[pick[0]] < 0) {
          reg[pick[0]] = pick[1];
          remaining--;
        }
      }

      // Refine borders until puzzle has a unique solution
      for (let t = 0; t < 260; t++) {
        const alt = findAltSolution(reg, n, sol);
        if (!alt) {
          const anchors = level === 1 && mode === "journey" ? [sol[0]] : [];
          // Pick a non-anchor tile for a hidden Mystery Dewdrop
          const candidates = [];
          for (let idx = 0; idx < n * n; idx++) {
            if (!anchors.includes(idx)) candidates.push(idx);
          }
          const mysteryIdx = candidates[Math.floor(rnd() * candidates.length)];
          const wonderFact = FIREFLY_WONDERS[(level - 1) % FIREFLY_WONDERS.length];
          return {
            n,
            reg,
            sol,
            anchors,
            mysteryIdx,
            wonderFact,
            level,
            title: titleForLevel(level),
            biome: biomeForLevel(level),
            motifs: MOTIFS
          };
        }
        const candidates = [];
        for (let r = 0; r < n; r++) {
          const c = alt[r];
          if (c === sol[r]) continue;
          const idx = r * n + c;
          const nbrs = neighbors4(idx, n);
          for (let k = 0; k < nbrs.length; k++) {
            const j = nbrs[k];
            if (reg[j] !== reg[idx]) candidates.push([idx, reg[j]]);
          }
        }
        shuffle(candidates, rnd);
        let moved = false;
        for (let k = 0; k < candidates.length; k++) {
          const [idx, targetReg] = candidates[k];
          const oldReg = reg[idx];
          reg[idx] = targetReg;
          if (isRegionConnected(reg, n, oldReg, oldReg * n + sol[oldReg])) {
            moved = true;
            break;
          }
          reg[idx] = oldReg;
        }
        if (!moved) break;
      }
    }

    // Guaranteed valid fallback: simple horizontal band partition would be trivial,
    // so retry once with shifted seed if 50 attempts ever exhausted
    return generatePuzzle(level, mode, extraSeed + 1);
  }

  function evaluateConflicts(puzzle, state) {
    const n = puzzle.n;
    const flies = [];
    for (let i = 0; i < state.length; i++) {
      if (state[i] === 2) flies.push(i);
    }

    const bad = new Set();
    const pairs = [];

    for (let aIdx = 0; aIdx < flies.length; aIdx++) {
      const a = flies[aIdx];
      const ar = Math.floor(a / n);
      const ac = a % n;
      for (let bIdx = aIdx + 1; bIdx < flies.length; bIdx++) {
        const b = flies[bIdx];
        const br = Math.floor(b / n);
        const bc = b % n;
        const dr = Math.abs(ar - br);
        const dc = Math.abs(ac - bc);

        let reason = null;
        if (dr === 0) reason = "row";
        else if (dc === 0) reason = "column";
        else if (puzzle.reg[a] === puzzle.reg[b]) reason = "garden";
        else if (dr <= 1 && dc <= 1) reason = "touching";

        if (reason) {
          bad.add(a);
          bad.add(b);
          pairs.push({ a, b, reason });
        }
      }
    }

    return { flies, bad, pairs };
  }

  function evaluateCompletionHighlights(puzzle, state, badSet) {
    const n = puzzle.n;
    const rowCounts = new Array(n).fill(0);
    const colCounts = new Array(n).fill(0);
    const regCounts = new Array(n).fill(0);
    const rowHasBad = new Array(n).fill(false);
    const colHasBad = new Array(n).fill(false);
    const regHasBad = new Array(n).fill(false);

    for (let i = 0; i < state.length; i++) {
      if (state[i] !== 2) continue;
      const r = Math.floor(i / n);
      const c = i % n;
      const g = puzzle.reg[i];
      rowCounts[r]++;
      colCounts[c]++;
      regCounts[g]++;
      if (badSet.has(i)) {
        rowHasBad[r] = true;
        colHasBad[c] = true;
        regHasBad[g] = true;
      }
    }

    const litRows = new Set();
    const litCols = new Set();
    const litRegs = new Set();
    for (let k = 0; k < n; k++) {
      if (rowCounts[k] === 1 && !rowHasBad[k]) litRows.add(k);
      if (colCounts[k] === 1 && !colHasBad[k]) litCols.add(k);
      if (regCounts[k] === 1 && !regHasBad[k]) litRegs.add(k);
    }
    return { litRows, litCols, litRegs };
  }

  function computeBlockedCells(puzzle, flyIdx) {
    const n = puzzle.n;
    const r = Math.floor(flyIdx / n);
    const c = flyIdx % n;
    const g = puzzle.reg[flyIdx];
    const blocked = [];

    for (let i = 0; i < n * n; i++) {
      if (i === flyIdx) continue;
      const rr = Math.floor(i / n);
      const cc = i % n;
      if (rr === r || cc === c || puzzle.reg[i] === g || (Math.abs(rr - r) <= 1 && Math.abs(cc - c) <= 1)) {
        blocked.push(i);
      }
    }
    return blocked;
  }

  function getHintAction(puzzle, state) {
    const { n, sol } = puzzle;
    // 1. Check for misplaced fireflies first
    for (let i = 0; i < state.length; i++) {
      if (state[i] === 2) {
        const r = Math.floor(i / n);
        const c = i % n;
        if (sol[r] !== c) {
          return { type: "remove-wrong", index: i, value: 1 };
        }
      }
    }
    // 2. Find a row missing its firefly
    for (let r = 0; r < n; r++) {
      const idx = r * n + sol[r];
      if (state[idx] !== 2) {
        return { type: "place-fly", index: idx, value: 2 };
      }
    }
    return null;
  }

  function getPraise(elapsed, n, mistakes, hints, streak) {
    const fastPar = n * n * 0.9;
    if (streak >= 3 && hints === 0) {
      return `Unstoppable Flow (x${streak})! Your eyes read the night meadow effortlessly.`;
    }
    if (elapsed <= fastPar && mistakes === 0 && hints === 0) {
      return "Pure Intuition! You spotted the hidden harmony right away.";
    }
    if (mistakes > 0 && hints === 0) {
      return "Patient & Persistent! Every startled firefly found its quiet home.";
    }
    return "Peaceful Harmony! The whole garden breathes in golden light.";
  }

  window.FireflyPuzzle = {
    BIOMES,
    CONSTELLATIONS,
    getConstellationProgress,
    getPraise,
    generatePuzzle,
    evaluateConflicts,
    evaluateCompletionHighlights,
    computeBlockedCells,
    getHintAction
  };
})();
