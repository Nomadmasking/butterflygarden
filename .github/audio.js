(() => {
  const PENTATONIC = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
  const CHORDS = [
    [130.81, 196.0, 246.94, 329.63],
    [110.0, 164.81, 220.0, 293.66],
    [87.31, 130.81, 174.61, 261.63],
    [98.0, 146.83, 196.0, 246.94]
  ];

  let ac = null;
  let master = null;
  let musicFilter = null;
  let musicTimer = null;
  let bar = 0;

  let hostEnabled = true;
  let userEnabled = true;
  let paused = false;

  function effectiveEnabled() {
    return hostEnabled && userEnabled && !paused;
  }

  function updateMasterGain() {
    if (!ac || !master) return;
    const target = effectiveEnabled() ? 0.78 : 0;
    try {
      master.gain.setTargetAtTime(target, ac.currentTime, 0.04);
    } catch {
      master.gain.value = target;
    }
  }

  function tone(freq, len, vol, type = "sine", delay = 0, attack = 0.012, destination = master) {
    if (!ac || !master || !effectiveEnabled()) return;
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);

    osc.connect(gain).connect(destination || master);
    osc.start(t);
    osc.stop(t + len + 0.06);
  }

  function playMusicBar() {
    if (!ac || !effectiveEnabled()) return;
    const chord = CHORDS[bar % CHORDS.length];
    bar++;
    for (let i = 0; i < chord.length; i++) {
      tone(chord[i], 4.6, 0.028, "sine", 0, 1.4, musicFilter || master);
    }
    const count = 3;
    for (let i = 0; i < count; i++) {
      const note = PENTATONIC[Math.floor(Math.random() * 7)];
      tone(note, 1.5, 0.02, "triangle", i * 1.25 + Math.random() * 0.4, 0.05, musicFilter || master);
    }
  }

  const SoundEngine = {
    unlock() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!ac) {
        ac = new Ctx();
        master = ac.createGain();
        master.gain.value = effectiveEnabled() ? 0.78 : 0;
        master.connect(ac.destination);

        musicFilter = ac.createBiquadFilter();
        musicFilter.type = "lowpass";
        musicFilter.frequency.value = 1400;
        musicFilter.connect(master);

        playMusicBar();
        musicTimer = setInterval(playMusicBar, 4000);
      }
      if (ac.state === "suspended" && !paused) {
        ac.resume().catch(() => {});
      }
      updateMasterGain();
    },

    setHostEnabled(val) {
      hostEnabled = Boolean(val);
      updateMasterGain();
    },

    setUserEnabled(val) {
      userEnabled = Boolean(val);
      this.unlock();
      updateMasterGain();
    },

    isUserEnabled() {
      return userEnabled;
    },

    isEffectiveEnabled() {
      return hostEnabled && userEnabled;
    },

    pause() {
      paused = true;
      updateMasterGain();
      if (ac && ac.state === "running") {
        ac.suspend().catch(() => {});
      }
    },

    resume() {
      paused = false;
      if (ac && ac.state === "suspended" && hostEnabled && userEnabled) {
        ac.resume().catch(() => {});
      }
      updateMasterGain();
    },

    sfx: {
      dot() {
        tone(340, 0.075, 0.1, "triangle", 0, 0.006);
      },
      clear() {
        tone(220, 0.08, 0.08, "sine", 0, 0.006);
      },
      fly(idx) {
        const note = PENTATONIC[Math.max(0, idx) % PENTATONIC.length];
        tone(note, 0.55, 0.16, "sine", 0, 0.01);
        tone(note * 2, 0.7, 0.06, "triangle", 0.06, 0.015);
      },
      bad() {
        tone(145, 0.22, 0.09, "sawtooth", 0, 0.01);
        tone(110, 0.26, 0.09, "sawtooth", 0.06, 0.01);
      },
      hint() {
        tone(587.33, 0.22, 0.1, "triangle", 0, 0.01);
        tone(880.0, 0.35, 0.11, "sine", 0.08, 0.01);
      },
      win() {
        for (let i = 0; i < 6; i++) {
          tone(PENTATONIC[i], 0.85, 0.13, "triangle", i * 0.075, 0.012);
        }
      },
      tick() {
        tone(760, 0.05, 0.05, "sine", 0, 0.004);
      }
    }
  };

  window.SoundEngine = SoundEngine;
})();
