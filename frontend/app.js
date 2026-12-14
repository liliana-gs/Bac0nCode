const STORAGE_KEY = "letra_amiga_state_v2";

const DEFAULT_STATE = {
  ageGroup: null,
  petId: "bacon",
  stars: 0,
  totalStarsEarned: 0,
  unlockedAccessories: ["none"],
  equippedAccessory: "none",
  settings: {
    theme: "auto",
    extraSpacing: false,
    mute: false,
    fontSize: "normal"
  },
  telemetry: {
    totalCompleted: 0,
    firstTryCorrect: 0,
    totalTimeSec: 0,
    normalAudioCount: 0,
    slowAudioCount: 0,
    hintsUsed: 0,
    skills: {
      sonido_inicial: { completed: 0, firstTry: 0, errors: [] },
      rima: { completed: 0, firstTry: 0, errors: [] },
      letras_espejo: { completed: 0, firstTry: 0, errors: [] },
      ordenar_silabas: { completed: 0, firstTry: 0, errors: [] }
    }
  }
};

const VIEW_TITLES = {
  welcome: "Bienvenida | LetraAmiga",
  profile: "Elige tu etapa | LetraAmiga",
  pet: "Elige a tu compañero | LetraAmiga",
  hub: "Sendero de Lectura | LetraAmiga",
  game: "Estación de juego | LetraAmiga",
  "round-complete": "¡Estación completada! | LetraAmiga",
  wardrobe: "Vestidor del Compañero | LetraAmiga",
  report: "Dossier para Familia y Aula | LetraAmiga"
};

const COMPANION_STAGE_BY_VIEW = {
  pet: "pet-spotlight-avatar",
  hub: "hub-pet-stage",
  game: "game-pet-stage",
  "round-complete": "complete-pet-stage",
  wardrobe: "wardrobe-pet-stage"
};

let state = loadState();
let currentView = "welcome";
let previewPetId = state.petId || "bacon";
let activeGame = null;
let questionIndex = 0;
let hadErrorOnCurrent = false;
let questionSolved = false;
let questionStartMs = 0;
let roundStars = 0;
let selectedSyllables = [];
let petReturnView = "profile";
let profileReturnView = "welcome";
let resetConfirmPending = false;
let resetConfirmTimer = null;
let currentAudioPlayer = null;
let speakRequestSeq = 0;
let preferredSpanishVoice = null;
let pendingVoiceFallbackTimer = null;
let pendingVoicesChangedHandler = null;
let lastAwsPayload = null;
let lastSavedSessionId = null;

function cloneData(value) {
  return typeof structuredClone === "function"
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

function normalizeAnswer(value) {
  return String(value ?? "").trim().normalize("NFC").toLowerCase();
}

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getSpentStars(unlockedIds) {
  if (!Array.isArray(unlockedIds)) return 0;
  return unlockedIds.reduce((sum, id) => {
    const acc = ACCESSORIES.find((a) => a.id === id);
    return sum + (acc ? acc.cost : 0);
  }, 0);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneData(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const base = cloneData(DEFAULT_STATE);

    const migratedSettings = {
      ...base.settings,
      ...(parsed.settings || {})
    };
    if (!parsed.settings?.theme && typeof parsed.settings?.dark === "boolean") {
      migratedSettings.theme = parsed.settings.dark ? "dark" : "auto";
    }

    const parsedSkills = (parsed.telemetry && parsed.telemetry.skills) || {};
    const skills = {};
    Object.keys(base.telemetry.skills).forEach((key) => {
      const s = parsedSkills[key] || {};
      const completed = Math.max(0, Number(s.completed) || 0);
      const firstTry = Math.min(completed, Math.max(0, Number(s.firstTry) || 0));
      skills[key] = {
        completed,
        firstTry,
        errors: Array.isArray(s.errors) ? [...s.errors] : []
      };
    });

    const unlockedAccessories = Array.isArray(parsed.unlockedAccessories)
      ? Array.from(new Set(["none", ...parsed.unlockedAccessories]))
      : ["none"];
    const stars = Math.max(0, Number(parsed.stars) || 0);
    const spentStars = getSpentStars(unlockedAccessories);
    const totalCompleted = Math.max(0, Number(parsed.telemetry && parsed.telemetry.totalCompleted) || 0);
    const firstTryCorrect = Math.min(
      totalCompleted,
      Math.max(0, Number(parsed.telemetry && parsed.telemetry.firstTryCorrect) || 0)
    );
    const totalStarsEarned = Math.max(
      Number(parsed.totalStarsEarned) || 0,
      stars + spentStars,
      totalCompleted
    );

    return {
      ...base,
      ...parsed,
      stars,
      totalStarsEarned,
      unlockedAccessories,
      equippedAccessory: unlockedAccessories.includes(parsed.equippedAccessory)
        ? parsed.equippedAccessory
        : "none",
      settings: migratedSettings,
      telemetry: {
        ...base.telemetry,
        ...(parsed.telemetry || {}),
        totalCompleted,
        firstTryCorrect,
        totalTimeSec: Math.max(0, Number(parsed.telemetry && parsed.telemetry.totalTimeSec) || 0),
        normalAudioCount: Math.max(0, Number(parsed.telemetry && parsed.telemetry.normalAudioCount) || 0),
        slowAudioCount: Math.max(0, Number(parsed.telemetry && parsed.telemetry.slowAudioCount) || 0),
        hintsUsed: Math.max(0, Number(parsed.telemetry && parsed.telemetry.hintsUsed) || 0),
        skills
      }
    };
  } catch {
    return cloneData(DEFAULT_STATE);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function hydrateStaticSVGs() {
  document.getElementById("brand-mark-slot").innerHTML = UI_ICONS.brandMark;
  document.getElementById("topbar-star-icon").innerHTML = UI_ICONS.star();
  document.getElementById("btn-back").innerHTML = UI_ICONS.back();
  document.getElementById("btn-open-settings").innerHTML = UI_ICONS.settings();
  document.getElementById("btn-close-settings").innerHTML = UI_ICONS.close();
  document.getElementById("hero-scene-slot").innerHTML = UI_ICONS.heroScene;
  document.getElementById("badge-age-small").innerHTML = UI_ICONS.ageSmallBadge;
  document.getElementById("badge-age-big").innerHTML = UI_ICONS.ageBigBadge;
  document.getElementById("train-engine-slot").innerHTML = UI_ICONS.locomotiveLead;

  document.querySelectorAll("[data-divider]").forEach((el) => {
    el.innerHTML = UI_ICONS.dividerWave;
  });

  document.querySelectorAll("[data-icon]").forEach((el) => {
    const fn = UI_ICONS[el.dataset.icon];
    if (typeof fn === "function") {
      el.innerHTML = fn();
    }
  });
}

const FEMALE_ES_VOICE_PATTERN =
  /\b(female|mujer|femenin\w*|paulina|dalia|sabina|angelica|monica|helena|laura|elvira|paloma|marisol|jimena|soledad|francisca|valeria|luciana|elena|catalina|salome|camila|andrea|paola|lucia|lupe|mia|penelope|conchita|google espanol)\b|es-(?:mx|us)-x-sfb|es-es-x-ee[ae]/i;

const MALE_ES_VOICE_PATTERN =
  /\b(male|hombre|masculin\w*|jorge|juan|diego|carlos|raul|pablo|alvaro|alonso|tomas|andres|enrique|sergio|miguel|dario|gerardo|rodrigo|emilio|santiago|reed|eddy|grandpa|rocko)\b/i;

function scoreSpanishVoice(voice) {
  const lang = String(voice?.lang || "").replace("_", "-").toLowerCase();
  if (!(lang === "es" || lang.startsWith("es-"))) {
    return -Infinity;
  }

  let score = 0;
  if (lang === "es-mx") {
    score += 45;
  } else if (lang === "es-419" || lang === "es-us") {
    score += 30;
  } else if (lang.startsWith("es-")) {
    score += 20;
  } else {
    score += 15;
  }

  const descriptor = `${voice?.name || ""} ${voice?.voiceURI || ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (FEMALE_ES_VOICE_PATTERN.test(descriptor)) {
    score += 100;
  } else if (MALE_ES_VOICE_PATTERN.test(descriptor)) {
    score -= 100;
  }

  if (/\b(natural|neural|online|premium|enhanced|google)\b/i.test(descriptor)) {
    score += 10;
  }
  if (voice?.default) {
    score += 3;
  }

  return score;
}

function selectPreferredSpanishVoice() {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!Array.isArray(voices) || voices.length === 0) {
    return preferredSpanishVoice;
  }

  let bestVoice = null;
  let bestScore = -Infinity;
  voices.forEach((voice) => {
    const score = scoreSpanishVoice(voice);
    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  });

  preferredSpanishVoice = bestVoice;
  return preferredSpanishVoice;
}

function handleVoicesChanged() {
  selectPreferredSpanishVoice();
  if (typeof pendingVoicesChangedHandler === "function") {
    const runPending = pendingVoicesChangedHandler;
    pendingVoicesChangedHandler = null;
    runPending();
  }
}

function initBrowserVoices() {
  if (!("speechSynthesis" in window)) return;
  selectPreferredSpanishVoice();
  window.speechSynthesis.onvoiceschanged = handleVoicesChanged;
}

function stopSpeaking() {
  speakRequestSeq += 1;
  clearTimeout(pendingVoiceFallbackTimer);
  pendingVoiceFallbackTimer = null;
  pendingVoicesChangedHandler = null;
  if (currentAudioPlayer) {
    currentAudioPlayer.pause();
    currentAudioPlayer.src = "";
    currentAudioPlayer = null;
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function speakWithBrowser(text, slow = false, requestId = speakRequestSeq) {
  if (!("speechSynthesis" in window)) return;

  const dispatchUtterance = () => {
    clearTimeout(pendingVoiceFallbackTimer);
    pendingVoiceFallbackTimer = null;
    pendingVoicesChangedHandler = null;

    if (requestId !== speakRequestSeq || state.settings.mute) return;

    const voice = selectPreferredSpanishVoice();
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    if (voice) {
      utter.voice = voice;
    }
    utter.lang = voice?.lang || "es-MX";
    utter.rate = slow ? 0.68 : 0.92;
    utter.pitch = 1.04;
    window.speechSynthesis.speak(utter);
  };

  if (window.speechSynthesis.getVoices().length > 0) {
    dispatchUtterance();
    return;
  }

  pendingVoicesChangedHandler = dispatchUtterance;
  window.speechSynthesis.onvoiceschanged = handleVoicesChanged;
  clearTimeout(pendingVoiceFallbackTimer);
  pendingVoiceFallbackTimer = setTimeout(dispatchUtterance, 250);
}

function speak(text, slow = false) {
  if (state.settings.mute) return;
  const cleanText = String(text || "").trim();
  if (!cleanText) return;

  stopSpeaking();
  const requestId = speakRequestSeq;

  if (
    typeof LetraAmigaAWS !== "undefined" &&
    LetraAmigaAWS.isConfigured() &&
    window.LETRA_AMIGA_CONFIG?.usePolly !== false
  ) {
    LetraAmigaAWS.synthesizeSpeech(cleanText, slow)
      .then((result) => {
        if (requestId !== speakRequestSeq || state.settings.mute) return;
        if (!result?.audioUrl) {
          speakWithBrowser(cleanText, slow, requestId);
          return;
        }
        const audio = new Audio(result.audioUrl);
        currentAudioPlayer = audio;
        audio.play().catch(() => {
          if (requestId === speakRequestSeq && !state.settings.mute) {
            speakWithBrowser(cleanText, slow, requestId);
          }
        });
      })
      .catch(() => {
        if (requestId === speakRequestSeq && !state.settings.mute) {
          speakWithBrowser(cleanText, slow, requestId);
        }
      });
    return;
  }

  speakWithBrowser(cleanText, slow, requestId);
}

function getPet(idOverride = null) {
  const targetId = idOverride || state.petId;
  return PETS.find((p) => p.id === targetId) || PETS[0];
}

function renderCompanionWithOutfit(petOverride = null, includeLabel = false) {
  const pet = petOverride || getPet();
  const accId = petOverride ? "none" : state.equippedAccessory;
  return renderCompanionSVG(pet.id, accId, includeLabel ? pet.name : "");
}

function triggerConfetti() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.getElementById("confetti-layer");
  const pigments = ["#C84D32", "#2A7559", "#E6A032", "#26547C", "#D96B52"];
  for (let i = 0; i < 20; i++) {
    const piece = document.createElement("div");
    piece.className = "confetti-piece";
    piece.style.left = `${Math.random() * 100}vw`;
    piece.style.background = pigments[i % pigments.length];
    piece.style.animationDelay = `${Math.random() * 0.22}s`;
    layer.appendChild(piece);
    setTimeout(() => piece.remove(), 1550);
  }
}

function syncThemeColorMeta() {
  const lightMeta = document.getElementById("meta-theme-light");
  const darkMeta = document.getElementById("meta-theme-dark");
  if (!lightMeta || !darkMeta) return;
  if (state.settings.theme === "dark") {
    lightMeta.content = "#171C23";
    darkMeta.content = "#171C23";
  } else if (state.settings.theme === "light") {
    lightMeta.content = "#F6F0E4";
    darkMeta.content = "#F6F0E4";
  } else {
    lightMeta.content = "#F6F0E4";
    darkMeta.content = "#171C23";
  }
}

function applySettings() {
  const root = document.documentElement;
  if (state.settings.theme === "light" || state.settings.theme === "dark") {
    root.dataset.theme = state.settings.theme;
  } else {
    delete root.dataset.theme;
  }
  syncThemeColorMeta();

  document.body.classList.toggle("extra-spacing", state.settings.extraSpacing);
  document.body.classList.remove("size-large", "size-xlarge");
  if (state.settings.fontSize === "large") document.body.classList.add("size-large");
  if (state.settings.fontSize === "xlarge") document.body.classList.add("size-xlarge");

  document.getElementById("toggle-spacing").checked = state.settings.extraSpacing;
  document.getElementById("toggle-mute").checked = state.settings.mute;

  document.querySelectorAll("#theme-group .seg-btn").forEach((btn) => {
    const active = btn.dataset.themeChoice === state.settings.theme;
    btn.setAttribute("aria-pressed", String(active));
  });

  document.querySelectorAll("#font-size-group .seg-btn").forEach((btn) => {
    const active = btn.dataset.size === state.settings.fontSize;
    btn.setAttribute("aria-pressed", String(active));
  });
}

function syncCompanionTransitionName(activeViewName) {
  Object.values(COMPANION_STAGE_BY_VIEW).forEach((id) => {
    document.getElementById(id)?.classList.remove("companion-transition-target");
  });
  const stageId = COMPANION_STAGE_BY_VIEW[activeViewName];
  if (stageId) {
    document.getElementById(stageId)?.classList.add("companion-transition-target");
  }
}

function applyViewDOM(viewName) {
  currentView = viewName;
  document.title = VIEW_TITLES[viewName] || "LetraAmiga";

  document.querySelectorAll(".view").forEach((section) => {
    section.hidden = section.id !== `view-${viewName}`;
  });

  const showBack = !["welcome", "hub"].includes(viewName);
  document.getElementById("btn-back").hidden = !showBack;

  const inNotebook = !["welcome", "profile", "pet"].includes(viewName);
  document.getElementById("star-pill").hidden = !inNotebook;
  document.getElementById("star-count").textContent = state.stars;

  const showDock = ["hub", "wardrobe", "report"].includes(viewName);
  const dock = document.getElementById("bottom-dock");
  dock.hidden = !showDock;
  if (showDock) {
    dock.querySelectorAll(".dock-tab").forEach((tab) => {
      if (tab.dataset.nav === viewName) {
        tab.setAttribute("aria-current", "page");
      } else {
        tab.removeAttribute("aria-current");
      }
    });
  }

  if (viewName === "pet") {
    previewPetId = state.petId || "bacon";
    renderPetSelector();
  }
  if (viewName === "hub") renderHub();
  if (viewName === "wardrobe") renderWardrobe();
  if (viewName === "report") renderReport();

  syncCompanionTransitionName(viewName);
}

function focusActiveViewHeading() {
  const activeSection = document.getElementById(`view-${currentView}`);
  const heading = activeSection?.querySelector("[tabindex='-1']");
  heading?.focus({ preventScroll: true });
}

function showView(viewName, { initial = false } = {}) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (initial || reducedMotion || !document.startViewTransition) {
    applyViewDOM(viewName);
    if (!initial) {
      window.scrollTo({ top: 0, behavior: "instant" });
      focusActiveViewHeading();
    }
    return;
  }

  const transition = document.startViewTransition(() => {
    applyViewDOM(viewName);
    window.scrollTo({ top: 0, behavior: "instant" });
  });

  transition.finished.catch(() => {}).finally(() => {
    focusActiveViewHeading();
  });
}

function updatePetSpotlight() {
  const pet = getPet(previewPetId);
  const equippedForThisPet = previewPetId === state.petId ? state.equippedAccessory : "none";
  document.getElementById("pet-spotlight-avatar").innerHTML = renderCompanionSVG(
    pet.id,
    equippedForThisPet,
    `Retrato ilustrado de ${pet.name}`
  );
  document.getElementById("pet-spotlight-name").textContent = pet.name;
  document.getElementById("pet-spotlight-tagline").textContent = pet.tagline;
  document.getElementById("btn-confirm-pet-text").textContent = `Jugar con ${pet.name}`;

  document.querySelectorAll("#pet-strip .pet-medallion").forEach((btn) => {
    const checked = btn.dataset.petId === previewPetId;
    btn.setAttribute("aria-checked", String(checked));
    btn.tabIndex = checked ? 0 : -1;
  });
}

function renderPetSelector() {
  const strip = document.getElementById("pet-strip");
  strip.innerHTML = "";

  PETS.forEach((pet, index) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pet-medallion";
    btn.setAttribute("role", "radio");
    btn.dataset.petId = pet.id;
    btn.setAttribute("aria-checked", String(pet.id === previewPetId));
    btn.tabIndex = pet.id === previewPetId ? 0 : -1;
    btn.innerHTML = `
      ${renderCompanionSVG(pet.id, "none")}
      <span class="pet-medallion-name">${pet.name}</span>
    `;

    btn.addEventListener("click", () => {
      previewPetId = pet.id;
      updatePetSpotlight();
    });

    btn.addEventListener("keydown", (e) => {
      if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
      e.preventDefault();
      const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
      const nextIdx = (index + dir + PETS.length) % PETS.length;
      previewPetId = PETS[nextIdx].id;
      updatePetSpotlight();
      strip.querySelectorAll(".pet-medallion")[nextIdx]?.focus();
    });

    strip.appendChild(btn);
  });

  updatePetSpotlight();
}

function renderSeedTrack(completedCount, total = 5) {
  const capped = Math.min(total, completedCount);
  let html = "";
  for (let i = 0; i < total; i++) {
    html += i < capped ? UI_ICONS.star() : UI_ICONS.seedEmpty();
  }
  return html;
}

function renderHub() {
  const pet = getPet();
  document.getElementById("hub-pet-stage").innerHTML = renderCompanionWithOutfit(null, true);
  document.getElementById("hub-pet-message").textContent =
    `Hola, soy ${pet.name}. Elige la estación del sendero que quieras explorar hoy.`;
  document.getElementById("age-badge").textContent =
    state.ageGroup === "grandes" ? "Etapa Explorador · 7 a 9 años" : "Etapa Semilla · 4 a 6 años";

  const trail = document.getElementById("games-trail");
  trail.innerHTML = "";

  const sorted = [...GAMES_META].sort((a, b) => {
    const aRec = a.ageGroup === state.ageGroup ? 0 : 1;
    const bRec = b.ageGroup === state.ageGroup ? 0 : 1;
    return aRec - bRec;
  });

  sorted.forEach((g) => {
    const isRec = g.ageGroup === state.ageGroup;
    const completed = state.telemetry.skills[g.id]?.completed || 0;
    const li = document.createElement("li");
    li.className = "chapter-item";
    li.innerHTML = `
      <button type="button" class="chapter-stop" data-game="${g.id}">
        <span class="chapter-emblem">${renderGameEmblemSVG(g.id)}</span>
        <span class="chapter-body">
          <span class="chapter-meta-row">
            <span>${g.chapter}</span>
            <span>·</span>
            <span>${g.ageLabel}</span>
            ${isRec ? `<span class="chapter-rec-tag">· Ideal para ti</span>` : ""}
          </span>
          <strong class="chapter-title">${g.title}</strong>
          <span class="chapter-desc">${g.desc}</span>
          <span class="chapter-seeds" aria-label="${Math.min(5, completed)} de 5 pasos explorados">
            ${renderSeedTrack(completed, 5)}
          </span>
        </span>
        <span class="chapter-go" aria-hidden="true">${UI_ICONS.arrowRight()}</span>
      </button>
    `;
    li.querySelector("button").addEventListener("click", () => startGame(g.id));
    trail.appendChild(li);
  });
}

function startGame(gameId) {
  activeGame = gameId;
  questionIndex = 0;
  roundStars = 0;
  showView("game");
  renderQuestion();
}

function renderQuestion() {
  const list = QUESTIONS[activeGame];
  const q = list[questionIndex];
  const meta = GAMES_META.find((g) => g.id === activeGame);
  const pet = getPet();

  hadErrorOnCurrent = false;
  questionSolved = false;
  selectedSyllables = [];
  questionStartMs = Date.now();

  document.getElementById("game-tag").textContent = `${meta.chapter} · ${meta.title}`;
  document.getElementById("game-progress").textContent = `Paso ${questionIndex + 1} de ${list.length}`;

  const progressBar = document.getElementById("game-progress-bar");
  progressBar.setAttribute("aria-valuemax", String(list.length));
  progressBar.setAttribute("aria-valuenow", String(questionIndex));
  document.getElementById("game-progress-fill").style.width = `${(questionIndex / list.length) * 100}%`;

  const petStage = document.getElementById("game-pet-stage");
  petStage.classList.remove("bounce");
  petStage.innerHTML = renderCompanionWithOutfit();
  document.getElementById("game-pet-bubble").textContent =
    `Escucha con calma, ${pet.name} te acompaña.`;

  document.getElementById("game-pictogram").innerHTML = renderPictogramSVG(q.pictogram, `Ilustración de ${q.word}`);
  document.getElementById("game-instruction").textContent = q.instruction;

  const hintEl = document.getElementById("game-hint");
  hintEl.textContent = q.hint;
  hintEl.hidden = true;
  document.getElementById("btn-hint").setAttribute("aria-expanded", "false");

  const feedback = document.getElementById("game-feedback");
  feedback.hidden = true;
  feedback.className = "feedback-strip";
  feedback.innerHTML = "";
  document.getElementById("game-next-wrap").hidden = true;

  const nextBtnSpan = document.querySelector("#btn-next-question span");
  if (nextBtnSpan) {
    nextBtnSpan.textContent = questionIndex + 1 < list.length ? "Siguiente paso" : "Ver resumen";
  }

  const syllableWrap = document.getElementById("syllable-answer");
  const optionsEl = document.getElementById("game-options");
  optionsEl.innerHTML = "";

  if (activeGame === "ordenar_silabas") {
    syllableWrap.hidden = false;
    renderSyllableSlots();
    let scrambled = q.syllables;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = shuffleArray(q.syllables);
      if (candidate.map(normalizeAnswer).join("-") !== q.answer.map(normalizeAnswer).join("-")) {
        scrambled = candidate;
        break;
      }
    }
    scrambled.forEach((syl, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-tile";
      btn.textContent = syl;
      btn.dataset.idx = String(idx);
      btn.addEventListener("click", () => handleSyllablePick(syl, btn, q));
      optionsEl.appendChild(btn);
    });
  } else {
    syllableWrap.hidden = true;
    shuffleArray(q.options).forEach((opt) => {
      const isObj = typeof opt === "object";
      const label = isObj ? opt.label : opt;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-tile";
      btn.innerHTML = isObj
        ? `${renderPictogramSVG(opt.pictogram)}<span class="option-tile-label">${label}</span>`
        : `<span>${label}</span>`;
      btn.addEventListener("click", () => handleChoicePick(label, btn, q));
      optionsEl.appendChild(btn);
    });
  }

  speak(q.audioNormal, false);
}

function handleChoicePick(chosen, btn, q) {
  if (questionSolved || btn.disabled) return;
  const pet = getPet();
  if (normalizeAnswer(chosen) === normalizeAnswer(q.correct)) {
    btn.classList.add("correct");
    disableAllOptions();
    finishQuestionSuccess(q);
  } else {
    hadErrorOnCurrent = true;
    btn.disabled = true;
    btn.classList.add("try-again", "shake-gentle");
    btn.addEventListener("animationend", () => btn.classList.remove("shake-gentle"), { once: true });
    state.telemetry.skills[activeGame].errors.push(q.tag);
    saveState();
    showFeedback(pet.encourage, "gentle");
    speak(pet.encourage, false);
  }
}

function handleSyllablePick(syl, btn, q) {
  if (questionSolved || btn.disabled || selectedSyllables.length >= q.answer.length) return;
  btn.disabled = true;
  selectedSyllables.push({ syl, btn });
  renderSyllableSlots();

  if (selectedSyllables.length < q.answer.length) {
    document.getElementById("game-feedback").hidden = true;
    return;
  }

  const attemptSeq = selectedSyllables.map((s) => normalizeAnswer(s.syl)).join("-");
  const expectedSeq = q.answer.map((s) => normalizeAnswer(s)).join("-");
  const attemptWord = selectedSyllables.map((s) => normalizeAnswer(s.syl)).join("");
  const expectedWord = normalizeAnswer(q.word);
  const pet = getPet();

  if (attemptSeq === expectedSeq || attemptWord === expectedWord) {
    disableAllOptions();
    finishQuestionSuccess(q);
  } else {
    hadErrorOnCurrent = true;
    state.telemetry.skills[activeGame].errors.push(q.tag);
    saveState();
    showFeedback("¡Muy cerca! Toca un vagón de la vía para reordenarlo o escucha despacito.", "gentle");
    speak(pet.encourage, false);
  }
}

function renderSyllableSlots() {
  const slots = document.getElementById("syllable-slots");
  slots.innerHTML = "";
  if (selectedSyllables.length === 0) {
    slots.innerHTML = `<span class="micro-label">Engancha aquí las sílabas en orden...</span>`;
    return;
  }
  selectedSyllables.forEach((item, index) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "syllable-wagon";
    chip.textContent = item.syl;
    chip.disabled = questionSolved;
    if (!questionSolved) {
      chip.setAttribute("aria-label", `Quitar vagón ${item.syl}`);
      chip.addEventListener("click", () => {
        if (questionSolved) return;
        item.btn.disabled = false;
        selectedSyllables.splice(index, 1);
        document.getElementById("game-feedback").hidden = true;
        renderSyllableSlots();
      });
    }
    slots.appendChild(chip);
  });
}

function disableAllOptions() {
  document.querySelectorAll("#game-options .option-tile").forEach((b) => {
    b.disabled = true;
  });
}

function showFeedback(text, type) {
  const el = document.getElementById("game-feedback");
  const icon = type === "success" ? UI_ICONS.check() : UI_ICONS.retry();
  el.innerHTML = `${icon}<span>${text}</span>`;
  el.className = `feedback-strip ${type}`;
  el.hidden = false;
}

function finishQuestionSuccess(q) {
  if (questionSolved) return;
  questionSolved = true;

  const pet = getPet();
  const list = QUESTIONS[activeGame];
  const elapsedSec = Math.max(1, Math.round((Date.now() - questionStartMs) / 1000));

  state.stars += 1;
  state.totalStarsEarned += 1;
  roundStars += 1;
  state.telemetry.totalCompleted += 1;
  state.telemetry.totalTimeSec += elapsedSec;
  state.telemetry.skills[activeGame].completed += 1;

  if (!hadErrorOnCurrent) {
    state.telemetry.firstTryCorrect += 1;
    state.telemetry.skills[activeGame].firstTry += 1;
  }
  saveState();

  if (activeGame === "ordenar_silabas") {
    renderSyllableSlots();
  }

  document.getElementById("star-count").textContent = state.stars;
  document.getElementById("game-progress-bar").setAttribute("aria-valuenow", String(questionIndex + 1));
  document.getElementById("game-progress-fill").style.width = `${((questionIndex + 1) / list.length) * 100}%`;

  const petStage = document.getElementById("game-pet-stage");
  petStage.classList.remove("bounce");
  void petStage.offsetWidth;
  petStage.classList.add("bounce");
  document.getElementById("game-pet-bubble").textContent = pet.cheer;

  showFeedback(`¡Bien hecho! ${q.word} — ${pet.cheer}`, "success");
  document.getElementById("game-next-wrap").hidden = false;

  triggerConfetti();
  speak(`${q.word}. ${pet.cheer}`, false);
}

function nextQuestion() {
  if (!questionSolved) return;
  questionSolved = false;

  const list = QUESTIONS[activeGame];
  if (questionIndex + 1 < list.length) {
    questionIndex += 1;
    renderQuestion();
    focusActiveViewHeading();
  } else {
    const pet = getPet();
    const starLabel = roundStars === 1 ? "1 estrella nueva" : `${roundStars} estrellas nuevas`;
    document.getElementById("complete-pet-stage").innerHTML = renderCompanionWithOutfit(null, true);
    document.getElementById("complete-stars").textContent = `+${roundStars}`;
    document.getElementById("complete-message").textContent =
      `${pet.name} celebra tu constancia. Sumaste ${starLabel} para el vestidor.`;
    showView("round-complete");
    triggerConfetti();
  }
}

function renderWardrobe() {
  const pet = getPet();
  document.getElementById("wardrobe-stars").textContent = state.stars;
  document.getElementById("wardrobe-pet-stage").innerHTML = renderCompanionSVG(
    pet.id,
    state.equippedAccessory,
    `${pet.name} en el vestidor`
  );
  document.getElementById("wardrobe-pet-caption").textContent =
    `Vistiendo a ${pet.name}. Puedes cambiar de compañero en Configuración.`;

  const grid = document.getElementById("accessories-grid");
  grid.innerHTML = "";

  ACCESSORIES.forEach((acc) => {
    const unlocked = state.unlockedAccessories.includes(acc.id);
    const equipped = state.equippedAccessory === acc.id;
    const card = document.createElement("div");
    card.className = `acc-token ${equipped ? "equipped" : ""}`;

    let actionHTML = "";
    if (equipped) {
      actionHTML = `<button type="button" class="btn btn-quiet btn-sm" disabled>Puesto</button>`;
    } else if (unlocked) {
      actionHTML = `<button type="button" class="btn btn-primary btn-sm">Poner</button>`;
    } else {
      const canBuy = state.stars >= acc.cost;
      actionHTML = `<button type="button" class="btn btn-quiet btn-sm" ${canBuy ? "" : "disabled"}>Canjear (${acc.cost})</button>`;
    }

    card.innerHTML = `
      ${renderAccessoryPreviewSVG(acc.id)}
      <span class="acc-token-name">${acc.name}</span>
      ${actionHTML}
    `;

    card.querySelector("button").addEventListener("click", () => {
      if (unlocked) {
        state.equippedAccessory = acc.id;
      } else if (state.stars >= acc.cost) {
        state.stars -= acc.cost;
        state.unlockedAccessories.push(acc.id);
        state.equippedAccessory = acc.id;
        triggerConfetti();
      }
      saveState();
      document.getElementById("star-count").textContent = state.stars;
      renderWardrobe();
    });

    grid.appendChild(card);
  });
}

function renderReport() {
  const t = state.telemetry;
  const pet = getPet();
  const precision = t.totalCompleted > 0 ? Math.round((t.firstTryCorrect / t.totalCompleted) * 100) : 0;
  const avgSec = t.totalCompleted > 0 ? (t.totalTimeSec / t.totalCompleted).toFixed(1) : "0.0";

  document.getElementById("report-companion-strip").innerHTML = `
    <div class="dossier-profile-avatar">${renderCompanionWithOutfit()}</div>
    <div>
      <strong>${state.ageGroup === "grandes" ? "Etapa Explorador (7 a 9 años)" : "Etapa Semilla (4 a 6 años)"}</strong>
      <p class="micro-label">Guía activo: ${pet.name} · Ganadas: ${state.totalStarsEarned} · Disponibles: ${state.stars}</p>
    </div>
  `;

  document.getElementById("report-kpis").innerHTML = `
    <div class="ledger-cell">
      <dt class="ledger-term">1er intento</dt>
      <dd class="ledger-figure">${precision}%</dd>
      <dd class="ledger-note">${t.firstTryCorrect} de ${t.totalCompleted} pasos</dd>
    </div>
    <div class="ledger-cell">
      <dt class="ledger-term">Ritmo natural</dt>
      <dd class="ledger-figure">${avgSec} s</dd>
      <dd class="ledger-note">Sin reloj visible</dd>
    </div>
    <div class="ledger-cell">
      <dt class="ledger-term">Escuchas</dt>
      <dd class="ledger-figure">${t.normalAudioCount} / ${t.slowAudioCount}</dd>
      <dd class="ledger-note">Normal vs. Despacito</dd>
    </div>
    <div class="ledger-cell">
      <dt class="ledger-term">Pistas abiertas</dt>
      <dd class="ledger-figure">${t.hintsUsed}</dd>
      <dd class="ledger-note">Apoyo autónomo</dd>
    </div>
  `;

  const barsEl = document.getElementById("report-bars");
  barsEl.innerHTML = "";
  GAMES_META.forEach((g) => {
    const s = t.skills[g.id] || { completed: 0, firstTry: 0, errors: [] };
    const pct = s.completed > 0 ? Math.min(100, Math.round((s.firstTry / s.completed) * 100)) : 0;
    const tone = pct >= 80 ? "high" : pct >= 55 ? "mid" : "";
    const row = document.createElement("div");
    row.className = "skill-row";
    row.innerHTML = `
      <span class="skill-row-icon">${renderGameEmblemSVG(g.id)}</span>
      <div>
        <div class="skill-row-top">
          <span>${g.title}</span>
          <span class="skill-row-stat">${s.completed > 0 ? `${pct}% (${s.firstTry}/${s.completed} al 1er intento)` : "Pendiente de explorar"}</span>
        </div>
        <div class="skill-track" role="progressbar" aria-label="${g.title}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
          <div class="skill-fill ${tone}" style="width:${pct}%"></div>
        </div>
      </div>
    `;
    barsEl.appendChild(row);
  });

  const analysis = [];
  const recs = [];

  if (t.totalCompleted === 0) {
    analysis.push("Todavía no se registran estaciones jugadas en este cuaderno.");
    recs.push("Recorre una estación del sendero o toca «Ver ejemplo» arriba para explorar cómo se ve una sesión completa.");
  } else {
    if (precision >= 80) {
      analysis.push("Muestra seguridad fonológica sostenida en las estaciones recorridas.");
    } else if (precision >= 60) {
      analysis.push("Resuelve los desafíos con buen ritmo cuando se apoya en la repetición auditiva.");
    } else {
      analysis.push("Se beneficia de pausas tranquilas y varias escuchas antes de elegir ficha.");
    }

    if (t.skills.sonido_inicial.errors.length > 0) {
      analysis.push("Algunas dudas al identificar el sonido inicial de ciertas palabras.");
      recs.push("Jugar al «Veo, veo» alargando el sonido inicial de los objetos (por ejemplo: «Sss-ol»).");
    }
    if (t.skills.rima.errors.length > 0) {
      analysis.push("Las terminaciones sonoras en rimas aún se benefician de práctica oral.");
      recs.push("Inventar parejas de palabras que terminen igual durante trayectos cotidianos (gato/pato, queso/hueso).");
    }

    const mirrorErrors = t.skills.letras_espejo.errors;
    if (mirrorErrors.includes("b/d")) {
      analysis.push("Patrón observado: inversión ocasional entre letras simétricas «b» y «d».");
      recs.push("Truco corporal en casa: formar una «cama» cerrando ambos puños con los pulgares arriba (mano izquierda «b», derecha «d»).");
    }
    if (mirrorErrors.includes("p/q")) {
      analysis.push("Patrón observado: dudas puntuales al discriminar «p» frente a «q».");
      recs.push("Recordar con plastilina o trazos en arena que la «q» siempre camina acompañada de la «u» (que, qui).");
    }
    if (t.skills.ordenar_silabas.errors.includes("4_silabas")) {
      analysis.push("Las palabras polisílabas largas (4 sílabas) requieren segmentación más pausada.");
      recs.push("Jugar en la sobremesa a separar palabras largas dando una palmada o salto por cada sílaba.");
    } else if (t.skills.ordenar_silabas.errors.includes("3_silabas")) {
      analysis.push("Algunas pausas al ordenar palabras de 3 sílabas.");
      recs.push("Separar palabras cotidianas en voz alta marcando cada sílaba con palmadas.");
    }
    if (t.slowAudioCount >= t.normalAudioCount && t.slowAudioCount > 0) {
      analysis.push("Utiliza activamente la escucha lenta como herramienta de autorregulación.");
      recs.push("Mantener lecturas compartidas breves (5 a 10 minutos) articulando las sílabas sin prisa.");
    }
    if (recs.length === 0) {
      recs.push("Continuar con sesiones breves de 5 minutos celebrando la constancia más que la velocidad.");
    }
  }

  document.getElementById("report-analysis").innerHTML = analysis.map((a) => `<li>${a}</li>`).join("");
  document.getElementById("report-recommendations").innerHTML = recs.map((r) => `<li>${r}</li>`).join("");

  const awsPayload = {
    app: "LetraAmiga",
    fecha_iso: new Date().toISOString(),
    perfil_edad: state.ageGroup || "pequenos",
    companero: pet.name,
    resumen: {
      retos_completados: t.totalCompleted,
      aciertos_primer_intento: t.firstTryCorrect,
      precision_pct: precision,
      estrellas_ganadas: state.totalStarsEarned,
      estrellas_disponibles: state.stars,
      tiempo_promedio_seg: Number(avgSec),
      audios_normales: t.normalAudioCount,
      audios_despacito: t.slowAudioCount,
      pistas_usadas: t.hintsUsed
    },
    por_habilidad: t.skills,
    destino_aws: {
      tabla_dynamodb: "LetraAmigaSesiones",
      modelo_bedrock: "amazon.nova-lite-v1:0",
      voz_polly: "Mia (Neural es-MX)"
    }
  };

  lastAwsPayload = awsPayload;

  const awsStatusEl = document.getElementById("aws-sync-status");
  if (awsStatusEl) {
    const awsReady = typeof LetraAmigaAWS !== "undefined" && LetraAmigaAWS.isConfigured();
    awsStatusEl.textContent = awsReady
      ? `Conectado a AWS (${LetraAmigaAWS.getBaseUrl()})`
      : "Modo local: configura API_BASE_URL en Amplify para activar DynamoDB, Polly y Bedrock.";
  }
}

function renderBedrockGuidance(guidance) {
  const panel = document.getElementById("aws-bedrock-panel");
  const summaryEl = document.getElementById("aws-bedrock-summary");
  const listEl = document.getElementById("aws-bedrock-list");
  const activityEl = document.getElementById("aws-bedrock-activity");
  if (!panel || !guidance) return;

  summaryEl.textContent = guidance.summary || "";
  listEl.innerHTML = "";
  const items = [
    ...(Array.isArray(guidance.strengths) ? guidance.strengths : []),
    ...(Array.isArray(guidance.suggestions) ? guidance.suggestions : [])
  ];
  items.forEach((entry) => {
    const li = document.createElement("li");
    li.textContent = String(entry);
    listEl.appendChild(li);
  });
  activityEl.textContent = guidance.homeActivity
    ? `Actividad sugerida sin pantallas: ${guidance.homeActivity}`
    : "";
  panel.hidden = false;
}

function setupSettingsDialog() {
  const dialog = document.getElementById("dialog-settings");

  document.getElementById("btn-open-settings").addEventListener("click", () => {
    resetConfirmPending = false;
    document.getElementById("reset-btn-label").textContent = "Reiniciar cuaderno";
    dialog.showModal();
  });

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const isDialogContent =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!isDialogContent) {
        dialog.close();
      }
    });
  }
}

function bindEvents() {
  document.getElementById("btn-start").addEventListener("click", () => {
    profileReturnView = "welcome";
    showView("profile");
  });

  document.getElementById("btn-welcome-audio").addEventListener("click", () => {
    speak("Bienvenido a LetraAmiga. Un cuaderno tranquilo para explorar sonidos, sílabas y rimas a tu propio ritmo.");
  });

  document.querySelectorAll("[data-age]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.ageGroup = btn.dataset.age;
      saveState();
      petReturnView = "profile";
      showView("pet");
    });
  });

  document.getElementById("btn-preview-pet-voice").addEventListener("click", () => {
    const pet = getPet(previewPetId);
    speak(`Hola, soy ${pet.name}. ${pet.tagline}.`);
  });

  document.getElementById("btn-confirm-pet").addEventListener("click", () => {
    state.petId = previewPetId;
    saveState();
    const pet = getPet();
    speak(`¡Listo! Soy ${pet.name}, vamos al sendero.`);
    showView("hub");
  });

  document.getElementById("btn-back").addEventListener("click", () => {
    stopSpeaking();
    if (["game", "wardrobe", "report", "round-complete"].includes(currentView)) {
      showView("hub");
    } else if (currentView === "pet") {
      showView(petReturnView);
    } else if (currentView === "profile") {
      showView(profileReturnView);
    }
  });

  document.querySelectorAll("#bottom-dock .dock-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.nav;
      if (target && target !== currentView) {
        stopSpeaking();
        showView(target);
      }
    });
  });

  document.getElementById("btn-hub-speak").addEventListener("click", () => {
    speak(document.getElementById("hub-pet-message").textContent);
  });

  document.getElementById("btn-listen-normal").addEventListener("click", () => {
    const q = activeGame && QUESTIONS[activeGame] && QUESTIONS[activeGame][questionIndex];
    if (!q) return;
    if (!questionSolved) {
      state.telemetry.normalAudioCount += 1;
      saveState();
    }
    speak(q.audioNormal, false);
  });

  document.getElementById("btn-listen-slow").addEventListener("click", () => {
    const q = activeGame && QUESTIONS[activeGame] && QUESTIONS[activeGame][questionIndex];
    if (!q) return;
    if (!questionSolved) {
      state.telemetry.slowAudioCount += 1;
      saveState();
    }
    speak(q.audioSlow, true);
  });

  document.getElementById("btn-hint").addEventListener("click", () => {
    const q = activeGame && QUESTIONS[activeGame] && QUESTIONS[activeGame][questionIndex];
    if (!q) return;
    const hintEl = document.getElementById("game-hint");
    if (hintEl.hidden) {
      if (!questionSolved) {
        state.telemetry.hintsUsed += 1;
        saveState();
      }
      hintEl.hidden = false;
      document.getElementById("btn-hint").setAttribute("aria-expanded", "true");
    }
    speak(q.hint, true);
  });

  document.getElementById("btn-next-question").addEventListener("click", nextQuestion);
  document.getElementById("btn-complete-hub").addEventListener("click", () => showView("hub"));
  document.getElementById("btn-complete-wardrobe").addEventListener("click", () => showView("wardrobe"));
  document.getElementById("btn-complete-report").addEventListener("click", () => showView("report"));

  document.getElementById("btn-load-demo").addEventListener("click", () => {
    state.telemetry = cloneData(DEMO_TELEMETRY);
    state.totalStarsEarned = DEMO_TELEMETRY.totalCompleted;
    const spent = getSpentStars(state.unlockedAccessories);
    if (spent <= state.totalStarsEarned) {
      state.stars = state.totalStarsEarned - spent;
    } else {
      state.unlockedAccessories = ["none"];
      state.equippedAccessory = "none";
      state.stars = state.totalStarsEarned;
    }
    saveState();
    document.getElementById("star-count").textContent = state.stars;
    renderReport();
  });

  document.getElementById("btn-print-report").addEventListener("click", () => window.print());

  document.getElementById("btn-aws-save")?.addEventListener("click", async () => {
    const statusEl = document.getElementById("aws-sync-status");
    const label = document.getElementById("aws-save-label");
    if (typeof LetraAmigaAWS === "undefined" || !LetraAmigaAWS.isConfigured()) {
      statusEl.textContent = "Configura API_BASE_URL en frontend/config.js o AWS Amplify para guardar en DynamoDB.";
      return;
    }
    if (!lastAwsPayload) return;
    label.textContent = "Guardando…";
    if (!navigator.onLine) {
      queueOfflineSession(lastAwsPayload);
      label.textContent = "En cola offline";
      statusEl.textContent = "Sin internet: la sesión se guardará en DynamoDB automáticamente al volver la conexión.";
      setTimeout(() => { label.textContent = "Guardar progreso"; }, 2200);
      return;
    }
    try {
      const res = await LetraAmigaAWS.saveSession(lastAwsPayload);
      lastSavedSessionId = res.sessionId || null;
      label.textContent = "Guardado";
      statusEl.textContent = `Sesión guardada en DynamoDB (${res.sessionId}).`;
    } catch (err) {
      queueOfflineSession(lastAwsPayload);
      label.textContent = "En cola offline";
      statusEl.textContent = `Guardada en cola local para reintento (${err.message}).`;
    }
    setTimeout(() => {
      label.textContent = "Guardar progreso";
    }, 2200);
  });

  document.getElementById("btn-aws-analyze")?.addEventListener("click", async () => {
    const statusEl = document.getElementById("aws-sync-status");
    const label = document.getElementById("aws-analyze-label");
    if (typeof LetraAmigaAWS === "undefined" || !LetraAmigaAWS.isConfigured()) {
      statusEl.textContent = "Configura API_BASE_URL en frontend/config.js o AWS Amplify para consultar Amazon Bedrock.";
      return;
    }
    if (!lastAwsPayload) return;
    label.textContent = "Analizando…";
    try {
      const payload = lastSavedSessionId
        ? { ...lastAwsPayload, sessionId: lastSavedSessionId }
        : lastAwsPayload;
      const res = await LetraAmigaAWS.analyzeDossier(payload);
      renderBedrockGuidance(res.guidance);
      label.textContent = "Actualizado";
      statusEl.textContent = `Orientación generada con ${res.modelId || "Amazon Bedrock"}.`;
    } catch (err) {
      label.textContent = "Error Bedrock";
      statusEl.textContent = `No se pudo consultar Bedrock: ${err.message}`;
    }
    setTimeout(() => {
      label.textContent = "Obtener orientación asistida";
    }, 2200);
  });

  setupSettingsDialog();
  const dialog = document.getElementById("dialog-settings");

  document.querySelectorAll("#theme-group .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.theme = btn.dataset.themeChoice;
      saveState();
      applySettings();
    });
  });

  document.getElementById("toggle-spacing").addEventListener("change", (e) => {
    state.settings.extraSpacing = e.target.checked;
    saveState();
    applySettings();
  });

  document.getElementById("toggle-mute").addEventListener("change", (e) => {
    state.settings.mute = e.target.checked;
    if (e.target.checked) {
      stopSpeaking();
    }
    saveState();
  });

  document.querySelectorAll("#font-size-group .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.fontSize = btn.dataset.size;
      saveState();
      applySettings();
    });
  });

  document.getElementById("btn-change-pet").addEventListener("click", () => {
    dialog.close();
    petReturnView = state.ageGroup ? "hub" : "profile";
    showView("pet");
  });

  document.getElementById("btn-change-age").addEventListener("click", () => {
    dialog.close();
    profileReturnView = state.ageGroup ? "hub" : "welcome";
    showView("profile");
  });

  document.getElementById("btn-reset-all").addEventListener("click", () => {
    const label = document.getElementById("reset-btn-label");
    if (!resetConfirmPending) {
      resetConfirmPending = true;
      label.textContent = "Toca otra vez para confirmar";
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = setTimeout(() => {
        resetConfirmPending = false;
        label.textContent = "Reiniciar cuaderno";
      }, 3500);
      return;
    }
    clearTimeout(resetConfirmTimer);
    resetConfirmPending = false;
    label.textContent = "Reiniciar cuaderno";
    state = cloneData(DEFAULT_STATE);
    saveState();
    applySettings();
    dialog.close();
    showView("welcome");
  });
}

const PENDING_SYNC_KEY = "letra_amiga_pending_sync_v1";

function queueOfflineSession(payload) {
  try {
    const queue = JSON.parse(localStorage.getItem(PENDING_SYNC_KEY) || "[]");
    queue.push(payload);
    localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(queue.slice(-10)));
  } catch {
    // Ignorar si localStorage está lleno
  }
}

async function flushOfflineSessions() {
  if (!navigator.onLine || typeof LetraAmigaAWS === "undefined" || !LetraAmigaAWS.isConfigured()) {
    return;
  }
  let queue;
  try {
    queue = JSON.parse(localStorage.getItem(PENDING_SYNC_KEY) || "[]");
  } catch {
    return;
  }
  if (!Array.isArray(queue) || queue.length === 0) return;

  const remaining = [];
  for (const item of queue) {
    try {
      const res = await LetraAmigaAWS.saveSession(item);
      if (res?.sessionId) lastSavedSessionId = res.sessionId;
    } catch {
      remaining.push(item);
    }
  }
  localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(remaining));
}

function initPWA() {
  const section = document.getElementById("pwa-install-section");
  const installBtn = document.getElementById("btn-install-pwa");
  const updateBtn = document.getElementById("btn-update-pwa");
  const iosHint = document.getElementById("ios-install-hint");
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let deferredInstallPrompt = null;

  if (isIos && !isStandalone && section && iosHint) {
    section.hidden = false;
    iosHint.hidden = false;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (section && installBtn && !isStandalone) {
      section.hidden = false;
      installBtn.hidden = false;
    }
  });

  installBtn?.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(() => null);
    deferredInstallPrompt = null;
    installBtn.hidden = true;
  });

  window.addEventListener("appinstalled", () => {
    if (installBtn) installBtn.hidden = true;
    if (iosHint) iosHint.hidden = true;
  });

  window.addEventListener("online", flushOfflineSessions);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js")
        .then((reg) => {
          const promptUpdate = (worker) => {
            if (!worker || !section || !updateBtn) return;
            section.hidden = false;
            updateBtn.hidden = false;
            updateBtn.onclick = () => worker.postMessage({ type: "SKIP_WAITING" });
          };
          if (reg.waiting) promptUpdate(reg.waiting);
          reg.addEventListener("updatefound", () => {
            const nextWorker = reg.installing;
            nextWorker?.addEventListener("statechange", () => {
              if (nextWorker.state === "installed" && navigator.serviceWorker.controller) {
                promptUpdate(nextWorker);
              }
            });
          });
        })
        .catch(() => {});
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }
}

function resolveInitialView() {
  if (!state.ageGroup) return "welcome";
  const requested = new URLSearchParams(window.location.search).get("view");
  const allowedViews = new Set(["hub", "wardrobe", "report"]);
  return allowedViews.has(requested) ? requested : "hub";
}

hydrateStaticSVGs();
initBrowserVoices();
applySettings();
bindEvents();
initPWA();
flushOfflineSessions();
showView(resolveInitialView(), { initial: true });
