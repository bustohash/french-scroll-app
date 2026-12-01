(() => {
  const STORAGE_KEY = "motscroll_state_v1";

  const CATEGORY_GLOW = {
    Everyday: "rgba(59, 130, 246, 0.16)",
    Verbs: "rgba(16, 185, 129, 0.16)",
    Expressions: "rgba(244, 114, 182, 0.16)",
    "Culture & Nuance": "rgba(251, 191, 36, 0.15)",
    Advanced: "rgba(167, 139, 250, 0.17)"
  };

  const allWords = Array.isArray(window.FRENCH_WORDS) ? window.FRENCH_WORDS : [];

  const loadState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { saved: [], learned: [], filter: "All", quiz: false };
      const parsed = JSON.parse(raw);
      return {
        saved: Array.isArray(parsed.saved) ? parsed.saved : [],
        learned: Array.isArray(parsed.learned) ? parsed.learned : [],
        filter: typeof parsed.filter === "string" ? parsed.filter : "All",
        quiz: Boolean(parsed.quiz)
      };
    } catch {
      return { saved: [], learned: [], filter: "All", quiz: false };
    }
  };

  const state = loadState();
  const savedSet = new Set(state.saved);
  const learnedSet = new Set(state.learned);

  let currentOrder = [...allWords];
  let activeFilter = state.filter || "All";
  let quizMode = Boolean(state.quiz);
  let visibleWords = [];
  let activeIndex = 0;
  let observer = null;
  let toastTimer = null;

  const feedEl = document.getElementById("feed");
  const counterEl = document.getElementById("counter");
  const filterStripEl = document.getElementById("filterStrip");
  const quizToggleEl = document.getElementById("quizToggle");
  const shuffleBtnEl = document.getElementById("shuffleBtn");
  const toastEl = document.getElementById("toast");

  const persist = () => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          saved: [...savedSet],
          learned: [...learnedSet],
          filter: activeFilter,
          quiz: quizMode
        })
      );
    } catch {
      // Ignore storage quota / private-mode errors
    }
  };

  const showToast = (msg) => {
    toastEl.textContent = msg;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("is-visible");
    }, 2000);
  };

  const speakFrench = (text, btn) => {
    if (!("speechSynthesis" in window)) {
      showToast("Speech synthesis not supported in this browser.");
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-FR";
    utterance.rate = 0.92;

    const voices = window.speechSynthesis.getVoices();
    const frVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith("fr-fr")) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("fr"));
    if (frVoice) utterance.voice = frVoice;

    if (btn) btn.classList.add("is-speaking");
    utterance.onend = () => btn && btn.classList.remove("is-speaking");
    utterance.onerror = () => {
      if (btn) btn.classList.remove("is-speaking");
      showToast("No French voice available on this device.");
    };

    window.speechSynthesis.speak(utterance);
  };

  const getFilteredWords = () => {
    if (activeFilter === "All") return currentOrder;
    if (activeFilter === "Saved") {
      return currentOrder.filter((w) => savedSet.has(w.id));
    }
    if (activeFilter === "To Review") {
      return currentOrder.filter((w) => !learnedSet.has(w.id));
    }
    return currentOrder.filter((w) => w.category === activeFilter);
  };

  const updateCounter = (idx) => {
    if (visibleWords.length === 0) {
      counterEl.textContent = "0 / 0";
      return;
    }
    activeIndex = Math.max(0, Math.min(idx, visibleWords.length - 1));
    counterEl.textContent = `${activeIndex + 1} / ${visibleWords.length}`;
  };

  const setupObserver = () => {
    if (observer) observer.disconnect();

    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            const idx = Number(entry.target.dataset.index || 0);
            updateCounter(idx);
          }
        }
      },
      { root: feedEl, threshold: [0.55] }
    );

    feedEl.querySelectorAll(".card-slide").forEach((slide) => {
      observer.observe(slide);
    });
  };

  const escapeHtml = (str) =>
    String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const renderFeed = () => {
    visibleWords = getFilteredWords();
    feedEl.classList.toggle("quiz-mode", quizMode);
    quizToggleEl.setAttribute("aria-pressed", String(quizMode));

    if (visibleWords.length === 0) {
      feedEl.innerHTML = `
        <div class="empty-state">
          <h2>Nothing here yet</h2>
          <p>No words match "${escapeHtml(activeFilter)}". Try another filter or save some words while scrolling.</p>
          <button class="hud-btn" type="button" id="resetFilterBtn">Show all words</button>
        </div>
      `;
      updateCounter(0);
      const resetBtn = document.getElementById("resetFilterBtn");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => setFilter("All"));
      }
      return;
    }

    feedEl.innerHTML = visibleWords
      .map((word, idx) => {
        const isSaved = savedSet.has(word.id);
        const isLearned = learnedSet.has(word.id);
        const glow = CATEGORY_GLOW[word.category] || "rgba(110, 168, 254, 0.14)";

        return `
          <section class="card-slide" data-index="${idx}" data-id="${escapeHtml(word.id)}">
            <article class="card" style="--card-glow: ${glow};">
              <div class="card-top">
                <div class="badges">
                  <span class="badge badge-level">${escapeHtml(word.level)}</span>
                  <span class="badge">${escapeHtml(word.pos)}</span>
                  <span class="badge">${escapeHtml(word.category)}</span>
                </div>
              </div>

              <div class="card-main">
                <div class="word-row">
                  <div>
                    <h1 class="word-fr">${escapeHtml(word.french)}</h1>
                    <p class="ipa">${escapeHtml(word.ipa)}</p>
                  </div>
                  <button
                    class="speak-btn"
                    type="button"
                    data-action="speak-word"
                    aria-label="Pronounce ${escapeHtml(word.french)}"
                    title="Pronounce word"
                  >🔊</button>
                </div>

                <div class="translation-block" data-action="reveal" role="button" tabindex="0">
                  <div class="translation-label">English</div>
                  <div class="word-en">${escapeHtml(word.english)}</div>
                  <div class="reveal-hint">Tap to reveal translation</div>
                </div>

                <div class="example-box">
                  <div class="example-head">
                    <span class="translation-label">Example</span>
                    <button
                      class="example-speak"
                      type="button"
                      data-action="speak-example"
                    >▶ Listen</button>
                  </div>
                  <p class="example-fr">${escapeHtml(word.exampleFr)}</p>
                  <p class="example-en" data-action="reveal">${escapeHtml(word.exampleEn)}</p>
                </div>

                <p class="note-box"><strong>Note:</strong> ${escapeHtml(word.note)}</p>
              </div>

              <footer class="card-footer">
                <div class="action-group">
                  <button
                    class="action-btn ${isSaved ? "is-saved" : ""}"
                    type="button"
                    data-action="toggle-save"
                    aria-pressed="${isSaved}"
                  >${isSaved ? "★ Saved" : "☆ Save"}</button>

                  <button
                    class="action-btn ${isLearned ? "is-learned" : ""}"
                    type="button"
                    data-action="toggle-learned"
                    aria-pressed="${isLearned}"
                  >${isLearned ? "✓ Learned" : "○ Mark learned"}</button>
                </div>

                <span class="swipe-cue">${idx < visibleWords.length - 1 ? "Swipe ↑" : "End of deck"}</span>
              </footer>
            </article>
          </section>
        `;
      })
      .join("");

    feedEl.scrollTo({ top: 0, behavior: "instant" });
    updateCounter(0);
    setupObserver();
  };

  const setFilter = (filter) => {
    activeFilter = filter;
    filterStripEl.querySelectorAll(".chip").forEach((chip) => {
      chip.classList.toggle("is-active", chip.dataset.filter === activeFilter);
    });
    persist();
    renderFeed();
  };

  // Event delegation on feed
  feedEl.addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;

    const slide = target.closest(".card-slide");
    if (!slide) return;

    const wordId = slide.dataset.id;
    const word = visibleWords.find((w) => w.id === wordId);
    if (!word) return;

    const action = target.dataset.action;

    if (action === "speak-word") {
      speakFrench(word.french, target);
    } else if (action === "speak-example") {
      speakFrench(word.exampleFr, target);
    } else if (action === "reveal") {
      if (quizMode) {
        const card = slide.querySelector(".card");
        if (card) card.classList.toggle("is-revealed");
      }
    } else if (action === "toggle-save") {
      if (savedSet.has(wordId)) {
        savedSet.delete(wordId);
        target.classList.remove("is-saved");
        target.textContent = "☆ Save";
        target.setAttribute("aria-pressed", "false");
      } else {
        savedSet.add(wordId);
        target.classList.add("is-saved");
        target.textContent = "★ Saved";
        target.setAttribute("aria-pressed", "true");
        showToast("Saved for review");
      }
      persist();
    } else if (action === "toggle-learned") {
      if (learnedSet.has(wordId)) {
        learnedSet.delete(wordId);
        target.classList.remove("is-learned");
        target.textContent = "○ Mark learned";
        target.setAttribute("aria-pressed", "false");
      } else {
        learnedSet.add(wordId);
        target.classList.add("is-learned");
        target.textContent = "✓ Learned";
        target.setAttribute("aria-pressed", "true");
        showToast("Marked as learned");
      }
      persist();
    }
  });

  // Filter chips
  filterStripEl.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    setFilter(chip.dataset.filter);
  });

  // Quiz mode toggle
  quizToggleEl.addEventListener("click", () => {
    quizMode = !quizMode;
    feedEl.classList.toggle("quiz-mode", quizMode);
    quizToggleEl.setAttribute("aria-pressed", String(quizMode));
    feedEl.querySelectorAll(".card.is-revealed").forEach((c) => {
      c.classList.remove("is-revealed");
    });
    persist();
    showToast(quizMode ? "Quiz mode on — tap to reveal" : "Quiz mode off");
  });

  // Shuffle deck
  shuffleBtnEl.addEventListener("click", () => {
    const copy = [...currentOrder];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    currentOrder = copy;
    renderFeed();
    showToast("Deck shuffled");
  });

  // Keyboard navigation for desktop
  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "j") {
      e.preventDefault();
      const next = Math.min(activeIndex + 1, visibleWords.length - 1);
      const slide = feedEl.querySelector(`.card-slide[data-index="${next}"]`);
      if (slide) slide.scrollIntoView({ behavior: "smooth" });
    } else if (e.key === "ArrowUp" || e.key === "k") {
      e.preventDefault();
      const prev = Math.max(activeIndex - 1, 0);
      const slide = feedEl.querySelector(`.card-slide[data-index="${prev}"]`);
      if (slide) slide.scrollIntoView({ behavior: "smooth" });
    } else if (e.key === " ") {
      const activeWord = visibleWords[activeIndex];
      if (activeWord) {
        e.preventDefault();
        speakFrench(activeWord.french);
      }
    }
  });

  // Register offline service worker
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // Non-fatal if opened over file://
      });
    });
  }

  // Sync initial active chip & render
  setFilter(activeFilter);
})();
