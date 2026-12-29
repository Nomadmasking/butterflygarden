(() => {
  const LOCAL_KEY = "ff_gardens_playables_v1";
  const hasSDK = typeof window.ytgame !== "undefined" && window.ytgame !== null;
  const inPlayables = Boolean(hasSDK && window.ytgame.IN_PLAYABLES_ENV);

  let firstFrameSent = false;
  let gameReadySent = false;
  let dataLoaded = false;

  const YTBridge = {
    inPlayables,

    firstFrameReady() {
      if (firstFrameSent) return;
      firstFrameSent = true;
      if (hasSDK && window.ytgame.game && typeof window.ytgame.game.firstFrameReady === "function") {
        try {
          window.ytgame.game.firstFrameReady();
        } catch (err) {
          console.warn("ytgame.game.firstFrameReady failed:", err);
        }
      }
    },

    gameReady() {
      if (gameReadySent) return;
      gameReadySent = true;
      if (hasSDK && window.ytgame.game && typeof window.ytgame.game.gameReady === "function") {
        try {
          window.ytgame.game.gameReady();
        } catch (err) {
          console.warn("ytgame.game.gameReady failed:", err);
        }
      }
    },

    async loadData(defaultData) {
      if (inPlayables && window.ytgame.game && typeof window.ytgame.game.loadData === "function") {
        try {
          const raw = await window.ytgame.game.loadData();
          dataLoaded = true;
          if (raw && typeof raw === "string" && raw.trim().length > 0) {
            return { ...defaultData, ...JSON.parse(raw) };
          }
          return { ...defaultData };
        } catch (err) {
          console.warn("ytgame.game.loadData failed, using defaults:", err);
          dataLoaded = true;
          return { ...defaultData };
        }
      }

      dataLoaded = true;
      try {
        const raw = localStorage.getItem(LOCAL_KEY);
        if (raw) return { ...defaultData, ...JSON.parse(raw) };
      } catch {
        // Ignore storage errors in restricted environments
      }
      return { ...defaultData };
    },

    async saveData(data) {
      // YouTube Playables requires loadData() to complete before saveData()
      if (!dataLoaded) return;
      const serialized = JSON.stringify(data);

      if (inPlayables && window.ytgame.game && typeof window.ytgame.game.saveData === "function") {
        try {
          await window.ytgame.game.saveData(serialized);
        } catch (err) {
          console.warn("ytgame.game.saveData failed:", err);
        }
        return;
      }

      try {
        localStorage.setItem(LOCAL_KEY, serialized);
      } catch {
        // Ignore storage errors
      }
    },

    sendScore(score) {
      const value = Math.max(0, Math.floor(Number(score) || 0));
      if (inPlayables && window.ytgame.engagement && typeof window.ytgame.engagement.sendScore === "function") {
        try {
          const p = window.ytgame.engagement.sendScore({ value });
          if (p && typeof p.catch === "function") {
            p.catch((err) => console.warn("ytgame.engagement.sendScore rejected:", err));
          }
        } catch (err) {
          console.warn("ytgame.engagement.sendScore failed:", err);
        }
      }
    },

    isAudioEnabled() {
      if (hasSDK && window.ytgame.system && typeof window.ytgame.system.isAudioEnabled === "function") {
        try {
          return Boolean(window.ytgame.system.isAudioEnabled());
        } catch {
          return true;
        }
      }
      return true;
    },

    onAudioEnabledChange(cb) {
      if (hasSDK && window.ytgame.system && typeof window.ytgame.system.onAudioEnabledChange === "function") {
        try {
          window.ytgame.system.onAudioEnabledChange((enabled) => cb(Boolean(enabled)));
        } catch (err) {
          console.warn("ytgame.system.onAudioEnabledChange failed:", err);
        }
      }
    },

    onLifecycle(onPauseCb, onResumeCb) {
      if (hasSDK && window.ytgame.system) {
        try {
          if (typeof window.ytgame.system.onPause === "function") {
            window.ytgame.system.onPause(() => onPauseCb());
          }
          if (typeof window.ytgame.system.onResume === "function") {
            window.ytgame.system.onResume(() => onResumeCb());
          }
        } catch (err) {
          console.warn("ytgame.system lifecycle hooks failed:", err);
        }
      }

      // Only use Page Visibility fallback outside YouTube Playables environment
      if (!inPlayables) {
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) onPauseCb();
          else onResumeCb();
        });
      }
    }
  };

  window.YTBridge = YTBridge;
})();
