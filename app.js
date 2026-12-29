const CONFIG = {
  defaultPrices: {
    MP3: 500,
    WAV: 2000,
    TRACKOUT: 4000,
    EXCLUSIVE: 10000
  },
  bpmBounds: {
    min: 60,
    max: 220
  },
  durationBounds: {
    min: 0,
    max: 600
  },
  robokassa: {
    merchantLogin: "",
    testMode: true
  }
};

function detectInitialLanguage() {
  const saved = localStorage.getItem("schuur_lang");
  if (saved) return saved;
  const sysLang = (navigator.language || navigator.userLanguage || "ru").toLowerCase();
  const cisLangs = ["ru", "be", "kk", "uk"];
  return cisLangs.some((code) => sysLang.startsWith(code)) ? "ru" : "en";
}

const STATE = {
  lang: detectInitialLanguage(),
  texts: {},
  beats: [],
  banners: [],
  promocodes: {},
  favorites: JSON.parse(localStorage.getItem("schuur_favs") || "[]"),
  recentPlayed: JSON.parse(localStorage.getItem("schuur_recent_beats") || "[]"),
  favSearchQuery: "",
  favSortBy: localStorage.getItem("schuur_fav_sort") || "recent",
  favLayout: localStorage.getItem("schuur_fav_layout") || "list",
  catalogLayout: localStorage.getItem("schuur_cat_layout") || "list",
  randomTagsPool: [],
  cart: JSON.parse(localStorage.getItem("schuur_cart") || "[]"),
  promoUsageCounts: JSON.parse(localStorage.getItem("schuur_promo_uses") || "{}"),
  appliedPromo: null,
  searchQuery: "",
  sortBy: "newest",
  selectedGenre: "",
  selectedType: "",
  selectedKey: "",
  bpmMin: CONFIG.bpmBounds.min,
  bpmMax: CONFIG.bpmBounds.max,
  durMin: CONFIG.durationBounds.min,
  durMax: CONFIG.durationBounds.max,
  currentPage: 1,
  currentBeatId: null,
  isPlaying: false,
  isShuffle: false,
  isRepeat: false,
  queue: [],
  lastVolumeBeforeMute: 0.85,
  carouselIndex: 1,
  carouselSlides: [],
  carouselRealCount: 1,
  isCarouselMoving: false,
  carouselUnlockTimer: null,
  carouselTimer: null,
  toastTimer: null
};

function applyResponsiveZoomAndHeader() {
  const screenW = window.innerWidth;
  const dpr = window.devicePixelRatio || 1;
  let zoomVal = 1;

  if (screenW > 1024) {
    const effectiveWidth = screenW * (dpr > 1.25 ? 1.06 : 1);
    if (effectiveWidth < 2480) {
      zoomVal = Math.max(0.76, Math.min(1, effectiveWidth / 2560));
    } else if (effectiveWidth > 2680) {
      zoomVal = Math.min(1.3, effectiveWidth / 2560);
    }
  }

  document.documentElement.style.setProperty("--site-zoom", zoomVal.toFixed(4));

  const header = document.getElementById("siteHeader");
  if (!header) return;

  const leftDrawerOpen = document.body.classList.contains("fav-drawer-open");
  const rightDrawerOpen = document.body.classList.contains("drawer-open");
  const openDrawersWidth = (leftDrawerOpen ? 440 : 0) + (rightDrawerOpen ? 440 : 0);
  const availableHeaderSpace = screenW / zoomVal - openDrawersWidth;

  const shouldCompact = screenW <= 1280 || availableHeaderSpace < 1180;
  header.classList.toggle("compact-header", shouldCompact);

  if (!shouldCompact) {
    header.classList.remove("search-expanded");
  }
}

function fitHashtagsSingleLine() {
  document.querySelectorAll(".nb-tags, .hashtags-row, .row-tags").forEach((container) => {
    if (container.closest(".beat-drawer")) return;

    const pills = Array.from(container.querySelectorAll(".hash-pill, .type-pill"));
    const oldMore = container.querySelector(".hash-more-pill");
    if (oldMore) oldMore.remove();

    pills.forEach((p) => {
      p.style.display = "";
    });

    if (pills.length <= 1) return;

    const containerWidth = container.clientWidth;
    if (containerWidth <= 0) return;

    let usedWidth = 0;
    const gap = 5;
    const reserveForMore = 38;
    let hiddenCount = 0;

    for (let i = 0; i < pills.length; i++) {
      const pill = pills[i];
      const w = pill.offsetWidth;
      const isLast = i === pills.length - 1;
      const limit = isLast ? containerWidth : containerWidth - reserveForMore;

      if (usedWidth + w <= limit) {
        usedWidth += w + gap;
      } else {
        pill.style.display = "none";
        hiddenCount++;
      }
    }

    if (hiddenCount > 0) {
      const moreBadge = document.createElement("span");
      moreBadge.className = "hash-more-pill";
      moreBadge.textContent = `+${hiddenCount}`;
      container.appendChild(moreBadge);
    }
  });
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function showToast(text) {
  const toast = document.getElementById("toastBanner");
  if (!toast) return;
  toast.textContent = text;
  toast.classList.add("show");
  if (STATE.toastTimer) clearTimeout(STATE.toastTimer);
  STATE.toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}

function handleCoverError(imgEl) {
  if (!imgEl || imgEl.dataset.fallbackTried === "done") return;
  const src = imgEl.getAttribute("src") || "";

  if (!imgEl.dataset.fallbackTried) {
    imgEl.dataset.fallbackTried = "tried_1";
    if (/\.jpg$/i.test(src)) {
      imgEl.src = src.replace(/\.jpg$/i, ".png");
      return;
    }
    if (/\.png$/i.test(src)) {
      imgEl.src = src.replace(/\.png$/i, ".jpg");
      return;
    }
    if (/\.gif$/i.test(src)) {
      imgEl.src = src.replace(/\.gif$/i, ".png");
      return;
    }
  } else if (imgEl.dataset.fallbackTried === "tried_1") {
    imgEl.dataset.fallbackTried = "tried_2";
    imgEl.src = src.replace(/\.(jpg|png)$/i, ".gif");
    return;
  }

  imgEl.dataset.fallbackTried = "done";
  imgEl.src = "covers/logo.png";
}

function setBlurBackground(elId, coverUrl) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.style.backgroundImage = coverUrl ? `url("${coverUrl}")` : "none";
}

function renderEqHtml() {
  return `<div class="eq-bars" aria-hidden="true"><span></span><span></span><span></span></div>`;
}

function hidePreloader() {
  const preloader = document.getElementById("sitePreloader");
  if (!preloader || preloader.classList.contains("hidden")) return;
  preloader.classList.add("hidden");
  setTimeout(() => {
    preloader.remove();
  }, 400);
}

function probeBeatDurations() {
  let maxFound = 0;
  let loadedCount = 0;

  STATE.beats.forEach((beat) => {
    if (!beat.audio) return;
    const probe = new Audio();
    probe.preload = "metadata";
    probe.src = beat.audio;

    const finalize = () => {
      loadedCount++;
      if (maxFound > 0) {
        const roundedMax = Math.max(60, Math.ceil(maxFound / 10) * 10);
        CONFIG.durationBounds.max = roundedMax;
        if (STATE.durMax >= roundedMax || STATE.durMax === 600) {
          STATE.durMax = roundedMax;
        }
        const dMinR = document.getElementById("durMinRange");
        const dMaxR = document.getElementById("durMaxRange");
        if (dMinR) dMinR.max = roundedMax;
        if (dMaxR) dMaxR.max = roundedMax;
        syncDurationSliderUI();
      }
      if (loadedCount === STATE.beats.length) {
        renderFilteredAllBeats();
        syncPlayIconsEverywhere();
        requestAnimationFrame(fitHashtagsSingleLine);
      }
    };

    probe.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        beat.durationSec = Math.round(probe.duration);
        if (beat.durationSec > maxFound) maxFound = beat.durationSec;
      }
      finalize();
    });

    probe.addEventListener("error", finalize);
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const fallbackPreloaderTimer = setTimeout(hidePreloader, 3500);

  try {
    applyResponsiveZoomAndHeader();

    const cacheBust = `?v=${Date.now()}`;
    const [textsRes, beatsRes, bannersRes, promosRes] = await Promise.all([
      fetch(`texts.json${cacheBust}`),
      fetch(`beats.json${cacheBust}`),
      fetch(`banners.json${cacheBust}`),
      fetch(`promocodes.json${cacheBust}`)
    ]);

    STATE.texts = await textsRes.json();
    STATE.beats = await beatsRes.json();
    STATE.banners = await bannersRes.json();
    STATE.promocodes = await promosRes.json();

    if (!STATE.texts[STATE.lang]) {
      STATE.lang = Object.keys(STATE.texts)[0] || "ru";
    }

    STATE.beats = STATE.beats.map((beat) => {
      let parsedTypes = [];
      if (Array.isArray(beat.types)) {
        parsedTypes = beat.types.map((t) => String(t).trim()).filter(Boolean);
      } else if (typeof beat.type === "string" && beat.type.trim()) {
        parsedTypes = beat.type.split(",").map((t) => t.trim()).filter(Boolean);
      }
      return {
        ...beat,
        id: Number(beat.id),
        bpm: Number(beat.bpm) || 0,
        durationSec: Number(beat.duration) || 0,
        hashtags: Array.isArray(beat.hashtags) ? beat.hashtags : [],
        types: parsedTypes
      };
    });

    initBpmBoundsFromBeats();
    initDurationBounds();
    refreshRandomTagsPool(false);
    preloadBannerImages();
    initEventListeners();
    initVoiceSearch();
    initKeyboardShortcuts();
    populateFilterDropdowns();
    applyLanguage(STATE.lang);
    updateHeaderBadges();
    renderFavoritesDrawer();
    initAudioPlayer();
    applyResponsiveZoomAndHeader();
    probeBeatDurations();

    const params = new URLSearchParams(window.location.search);
    const sharedBeatId = Number(params.get("beat"));
    if (sharedBeatId && STATE.beats.some((b) => b.id === sharedBeatId)) {
      openBeatDrawer(sharedBeatId, false);
    }

    clearTimeout(fallbackPreloaderTimer);
    requestAnimationFrame(() => setTimeout(hidePreloader, 180));
  } catch (error) {
    console.error("Ошибка загрузки каталога:", error);
    clearTimeout(fallbackPreloaderTimer);
    hidePreloader();
  }
});

function preloadBannerImages() {
  if (!Array.isArray(STATE.banners)) return;
  STATE.banners.forEach((banner) => {
    if (!banner.images) return;
    Object.values(banner.images).forEach((src) => {
      if (src) {
        const pre = new Image();
        pre.src = src;
      }
    });
  });
}

function initVoiceSearch() {
  const voiceBtn = document.getElementById("voiceSearchBtn");
  const searchInput = document.getElementById("searchInput");
  const clearBtn = document.getElementById("clearSearchBtn");
  if (!voiceBtn || !searchInput) return;

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    voiceBtn.style.display = "none";
    return;
  }

  let activeRecognition = null;
  let gotResult = false;

  voiceBtn.addEventListener("click", () => {
    const t = getLangData();

    if (activeRecognition) {
      try {
        activeRecognition.stop();
      } catch (e) {}
      activeRecognition = null;
      voiceBtn.classList.remove("recording");
      return;
    }

    if (!window.isSecureContext) {
      showToast(
        STATE.lang === "en"
          ? "Voice search requires HTTPS or localhost"
          : "Для голосового поиска откройте сайт через HTTPS или localhost"
      );
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = STATE.lang === "en" ? "en-US" : "ru-RU";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    gotResult = false;

    recognition.onstart = () => {
      activeRecognition = recognition;
      voiceBtn.classList.add("recording");
      showToast(t.voiceListeningToast || "Говорите...");
    };

    recognition.onresult = (event) => {
      let finalTranscript = "";
      let interimTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalTranscript += chunk;
        } else {
          interimTranscript += chunk;
        }
      }

      const text = (finalTranscript || interimTranscript).trim();
      if (!text) return;

      gotResult = true;
      syncSearchInputs(text);
      STATE.currentPage = 1;
      renderAllSections();

      if (finalTranscript) {
        document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
      }
    };

    recognition.onerror = (event) => {
      activeRecognition = null;
      voiceBtn.classList.remove("recording");
      let msg = t.voiceErrorToast || "Не удалось распознать голос";
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        msg =
          STATE.lang === "en"
            ? "Microphone access denied in browser settings"
            : "Доступ к микрофону запрещён в настройках браузера";
      } else if (event.error === "no-speech") {
        msg = STATE.lang === "en" ? "No speech detected. Try again" : "Речь не обнаружена. Попробуйте ещё раз";
      } else if (event.error === "network") {
        msg =
          STATE.lang === "en"
            ? "Speech service network error"
            : "Ошибка сети распознавания речи";
      }
      showToast(msg);
    };

    recognition.onend = () => {
      activeRecognition = null;
      voiceBtn.classList.remove("recording");
      if (!gotResult && searchInput.value.trim()) {
        document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
      }
    };

    try {
      recognition.start();
    } catch (err) {
      activeRecognition = null;
      voiceBtn.classList.remove("recording");
      showToast(t.voiceErrorToast || "Не удалось запустить микрофон");
    }
  });
}

function initKeyboardShortcuts() {
  document.addEventListener("keydown", (e) => {
    const active = document.activeElement;
    const isTyping =
      active &&
      (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable);

    if (isTyping) return;
    if (!STATE.currentBeatId) return;

    const audio = document.getElementById("mainAudio");
    const seekBar = document.getElementById("spSeekBar");
    if (!audio) return;

    if (e.code === "ArrowRight") {
      e.preventDefault();
      if (Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
        if (seekBar && audio.duration > 0) {
          seekBar.value = (audio.currentTime / audio.duration) * 100;
          updateRangeVisuals(seekBar);
        }
      }
    } else if (e.code === "ArrowLeft") {
      e.preventDefault();
      if (Number.isFinite(audio.duration)) {
        audio.currentTime = Math.max(0, audio.currentTime - 5);
        if (seekBar && audio.duration > 0) {
          seekBar.value = (audio.currentTime / audio.duration) * 100;
          updateRangeVisuals(seekBar);
        }
      }
    } else if (e.code === "Space") {
      e.preventDefault();
      togglePlayBeat(STATE.currentBeatId);
    }
  });
}

function getLangData() {
  return STATE.texts[STATE.lang] || STATE.texts.ru || {};
}

function formatPrice(rubAmount) {
  const t = getLangData();
  const symbol = t.currencySymbol || "₽";
  const mult = Number(t.rateMultiplier) || 1;
  let value = Number(rubAmount) * mult;

  if (t.roundTo5) {
    value = Math.ceil(value / 5) * 5;
  } else {
    value = Math.round(value);
  }

  const formattedNum = value.toLocaleString("ru-RU");
  return symbol === "$" ? `$${formattedNum}` : `${formattedNum} ${symbol}`;
}

function getBeatPriceRangeText(beat) {
  const pricesObj = beat.prices || CONFIG.defaultPrices;
  const vals = ["MP3", "WAV", "TRACKOUT", "EXCLUSIVE"]
    .map((tier) => Number(pricesObj[tier] || CONFIG.defaultPrices[tier]))
    .filter((v) => v > 0);

  if (!vals.length) return "";
  const minRub = Math.min(...vals);
  const maxRub = Math.max(...vals);
  if (minRub === maxRub) return formatPrice(minRub);

  const t = getLangData();
  const symbol = t.currencySymbol || "₽";
  const mult = Number(t.rateMultiplier) || 1;
  const calc = (r) => (t.roundTo5 ? Math.ceil((r * mult) / 5) * 5 : Math.round(r * mult));

  const minFormatted = calc(minRub).toLocaleString("ru-RU");
  const maxFormatted = calc(maxRub).toLocaleString("ru-RU");

  return symbol === "$" ? `$${minFormatted} – $${maxFormatted}` : `${minFormatted} – ${maxFormatted} ${symbol}`;
}

function getBeatMinPriceText(beat) {
  const pricesObj = beat.prices || CONFIG.defaultPrices;
  const vals = ["MP3", "WAV", "TRACKOUT", "EXCLUSIVE"]
    .map((tier) => Number(pricesObj[tier] || CONFIG.defaultPrices[tier]))
    .filter((v) => v > 0);
  if (!vals.length) return "";
  return formatPrice(Math.min(...vals));
}

function applyLanguage(langCode) {
  if (!STATE.texts[langCode]) return;
  STATE.lang = langCode;
  localStorage.setItem("schuur_lang", langCode);

  const t = getLangData();

  const langLabel = document.getElementById("currentLangLabel");
  if (langLabel) langLabel.textContent = t.nativeName || langCode;

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (t[key] !== undefined) el.innerHTML = t[key];
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (t[key] !== undefined) el.placeholder = t[key];
  });

  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (t[key] !== undefined) el.title = t[key];
  });

  const footerContacts = document.getElementById("footerContactsText");
  if (footerContacts && t.footerContactsHtml) footerContacts.innerHTML = t.footerContactsHtml;

  const demoRules = document.getElementById("demoRulesContent");
  if (demoRules && t.demoRulesHtml) demoRules.innerHTML = t.demoRulesHtml;

  renderLangDropdown();
  renderCarousel();
  renderLicensesShowcase();
  renderAllSections();
  renderFaqSection();
  renderFavoritesDrawer();
  updateHeaderBadges();
  renderCart();

  const drawer = document.getElementById("beatDrawer");
  if (drawer && drawer.classList.contains("open") && drawer.dataset.activeBeatId) {
    openBeatDrawer(Number(drawer.dataset.activeBeatId), false);
  }
}

function renderLangDropdown() {
  const menu = document.getElementById("langDropdownMenu");
  if (!menu) return;

  menu.innerHTML = Object.keys(STATE.texts)
    .map((code) => {
      const langObj = STATE.texts[code];
      const isSelected = code === STATE.lang;
      return `
        <button type="button" class="lang-drop-item ${isSelected ? "selected" : ""}" data-select-lang="${escapeHtml(code)}">
          <span>${escapeHtml(langObj.nativeName || code)}</span>
          <span>${isSelected ? "✓" : ""}</span>
        </button>
      `;
    })
    .join("");

  menu.querySelectorAll("[data-select-lang]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      applyLanguage(btn.dataset.selectLang);
      menu.classList.remove("open");
    });
  });
}

function renderLicensesShowcase() {
  const grid = document.getElementById("licensesShowcaseGrid");
  const compareWrap = document.getElementById("showcaseCompareWrap");
  if (!grid) return;

  const t = getLangData();
  const isEn = STATE.lang === "en";
  const tiers = ["MP3", "WAV", "TRACKOUT", "EXCLUSIVE"];

  const defaultBullets = isEn
    ? {
        MP3: ["MP3 (320 kbps) file", "Up to 10,000 streams", "1 music video", "Signed agreement issued in DM"],
        WAV: ["WAV 24-bit + MP3 files", "Up to 100,000 streams", "Live shows & radio", "Signed agreement issued in DM"],
        TRACKOUT: ["Full Stems + WAV + MP3", "Unlimited streams", "Unlimited videos & shows", "Signed agreement issued in DM"],
        EXCLUSIVE: ["Full buyout of all rights", "Beat removed from store", "Full Stems + WAV + MP3", "Personal contract with signature"]
      }
    : {
        MP3: ["Файл MP3 (320 kbps)", "До 10 000 прослушиваний", "Монетизация 1 клипа", "Именной договор с подписью в ЛС"],
        WAV: ["Файлы WAV 24-bit + MP3", "До 100 000 прослушиваний", "Концерты, радио и клипы", "Именной договор с подписью в ЛС"],
        TRACKOUT: ["Все дорожки (Stems) + WAV + MP3", "Безлимит прослушиваний", "Безлимит клипов и выступлений", "Именной договор с подписью в ЛС"],
        EXCLUSIVE: ["Полный выкуп всех прав", "Бит снимается с продажи", "Все дорожки (Stems) + WAV + MP3", "Личный договор с подписью"]
      };

  const viewBtnLabel = t.viewLicenseBtn || (isEn ? "View License" : "Посмотреть лицензию");

  grid.innerHTML = tiers
    .map((tier) => {
      const info = (t.licenses && t.licenses[tier]) || { name: tier, desc: "" };
      const isPopular = tier === "WAV";
      const priceText =
        tier === "EXCLUSIVE"
          ? `${isEn ? "from " : "от "}${formatPrice(CONFIG.defaultPrices[tier])}`
          : formatPrice(CONFIG.defaultPrices[tier]);
      const bullets = Array.isArray(info.features) ? info.features : defaultBullets[tier] || [];

      return `
        <article class="lic-showcase-card ${isPopular ? "is-popular" : ""}">
          ${isPopular ? `<span class="lic-popular-ribbon">${escapeHtml(t.popularChoiceBadge || "Популярный выбор")}</span>` : ""}
          <div>
            <div class="lic-sc-head">
              <div class="lic-sc-name">${escapeHtml(info.name)}</div>
              <div class="lic-sc-price">${escapeHtml(priceText)}</div>
            </div>
            <ul class="lic-sc-features" style="margin-top: 14px;">
              ${bullets
                .map(
                  (line) => `
                    <li>
                      <span class="lic-sc-check">✓</span>
                      <span>${escapeHtml(line)}</span>
                    </li>
                  `
                )
                .join("")}
            </ul>
          </div>

          <button type="button" class="pill-btn ${isPopular ? "bordeaux" : ""} lic-sc-view-btn" data-view-license-tier="${tier}">
            ${escapeHtml(viewBtnLabel)}
          </button>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-view-license-tier]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openSingleLicenseRulesModal(btn.dataset.viewLicenseTier);
    });
  });

  if (compareWrap) {
    compareWrap.innerHTML = buildComparisonTableHtml();
  }
}
function buildComparisonTableHtml() {
  const isEn = STATE.lang === "en";
  const rows = isEn
    ? [
        ["Audio Formats", "MP3 (320 kbps)", "WAV 24-bit + MP3", "Stems + WAV + MP3", "Stems + WAV + MP3"],
        ["Streaming Limit", "Up to 10,000", "Up to 100,000", "Unlimited", "Unlimited"],
        ["Commercial Distribution", "✓", "✓", "✓", "✓"],
        ["Live Shows & Radio", "Non-profit", "✓", "✓", "✓"],
        ["Music Video Monetization", "1 video", "✓", "✓", "✓"],
        ["Exclusive Rights (Removed from store)", "—", "—", "—", "✓"],
        ["Single Intro Producer Tag", "✓", "✓", "✓", "✓"],
        ["Signed License Agreement (in DM)", "✓", "✓", "✓", "✓"]
      ]
    : [
        ["Форматы файлов", "MP3 (320 kbps)", "WAV 24-bit + MP3", "Stems + WAV + MP3", "Stems + WAV + MP3"],
        ["Лимит прослушиваний", "До 10 000", "До 100 000", "Безлимит", "Безлимит"],
        ["Дистрибуция на площадки", "✓", "✓", "✓", "✓"],
        ["Концерты и радио", "Некоммерч.", "✓", "✓", "✓"],
        ["Монетизация клипов", "1 клип", "✓", "✓", "✓"],
        ["Полный выкуп (удаление из каталога)", "—", "—", "—", "✓"],
        ["Один фирменный войстег в начале", "✓", "✓", "✓", "✓"],
        ["Именной договор с подписью (в ЛС)", "✓", "✓", "✓", "✓"]
      ];

  const featureHeader = isEn ? "License Features" : "Параметры тарифа";
  const renderCell = (val) => {
    if (val === "✓") return `<span class="cmp-yes">✓</span>`;
    if (val === "—") return `<span class="cmp-no">—</span>`;
    return escapeHtml(val);
  };

  return `
    <table class="compare-table">
      <thead>
        <tr>
          <th>${escapeHtml(featureHeader)}</th>
          <th>MP3</th>
          <th class="col-wav">WAV</th>
          <th>Trackout</th>
          <th>Exclusive</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (r) => `
              <tr>
                <td>${escapeHtml(r[0])}</td>
                <td>${renderCell(r[1])}</td>
                <td>${renderCell(r[2])}</td>
                <td>${renderCell(r[3])}</td>
                <td>${renderCell(r[4])}</td>
              </tr>
            `
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function openSingleLicenseRulesModal(tier) {
  const t = getLangData();
  const isEn = STATE.lang === "en";
  const info = (t.licenses && t.licenses[tier]) || { name: tier, desc: "" };
  const fullRules =
    (t.licenseFullRules && t.licenseFullRules[tier]) ||
    (isEn
      ? `<p><strong>${escapeHtml(info.name)}:</strong> ${escapeHtml(info.desc)}.</p><p>A personalized license agreement signed by the producer is issued directly in DMs after payment confirmation with your artist stage name.</p>`
      : `<p><strong>${escapeHtml(info.name)}:</strong> ${escapeHtml(info.desc)}.</p><p>Именной лицензионный договор с правами и подписью со стороны продюсера оформляется и выдаётся лично в ЛС сразу после оплаты с указанием вашего творческого псевдонима.</p>`);

  document.getElementById("docModalTitle").textContent = info.name;
  document.getElementById("docModalBody").innerHTML = fullRules;
  openModal("docModal");
}

function renderFaqSection() {
  const section = document.getElementById("faqSection");
  const container = document.getElementById("faqListContainer");
  if (!section || !container) return;

  const t = getLangData();
  const faqList = Array.isArray(t.faq) ? t.faq : [];

  if (faqList.length === 0) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  container.innerHTML = faqList
    .map(
      (item, idx) => `
        <div class="faq-item ${idx === 0 ? "open" : ""}">
          <button type="button" class="faq-question">
            <span>${escapeHtml(item.q)}</span>
            <span class="faq-arrow">▼</span>
          </button>
          <div class="faq-answer">${escapeHtml(item.a)}</div>
        </div>
      `
    )
    .join("");

  container.querySelectorAll(".faq-question").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = btn.closest(".faq-item");
      item?.classList.toggle("open");
    });
  });
}
function getBannerImgUrl(banner) {
  if (!banner || !banner.images) return "";
  return banner.images[STATE.lang] || banner.images.ru || Object.values(banner.images)[0] || "";
}

function renderCarousel() {
  const section = document.getElementById("promoSection");
  const track = document.getElementById("carouselTrack");
  const dotsWrap = document.getElementById("carouselDots");
  if (!section || !track || !dotsWrap) return;

  if (!Array.isArray(STATE.banners) || STATE.banners.length === 0) {
    section.style.display = "none";
    stopCarouselAutoplay();
    return;
  }

  section.style.display = "block";
  const rawBanners = STATE.banners;

  let baseList = [...rawBanners];
  while (baseList.length < 3) {
    baseList = baseList.concat(rawBanners);
  }

  const lastClone = baseList[baseList.length - 1];
  const firstClone = baseList[0];
  STATE.carouselSlides = [lastClone, ...baseList, firstClone];
  STATE.carouselRealCount = rawBanners.length;
  STATE.carouselIndex = 1;
  STATE.isCarouselMoving = false;

  track.innerHTML = STATE.carouselSlides
    .map((banner, idx) => {
      const imgSrc = getBannerImgUrl(banner);
      const eridHtml = banner.erid ? `<span class="promo-erid">erid: ${escapeHtml(banner.erid)}</span>` : "";
      const tag = banner.url ? "a" : "div";
      const linkAttrs = banner.url
        ? `href="${escapeHtml(banner.url)}" target="_blank" rel="noopener noreferrer"`
        : "";

      return `
        <${tag} class="promo-slide ${idx === 1 ? "is-center" : ""}" ${linkAttrs}>
          ${eridHtml}
          <img src="${escapeHtml(imgSrc)}" alt="Promo banner" decoding="sync" />
        </${tag}>
      `;
    })
    .join("");

  dotsWrap.innerHTML = rawBanners
    .map((_, i) => `<button type="button" class="car-dot ${i === 0 ? "active" : ""}" data-dot="${i}"></button>`)
    .join("");

  dotsWrap.querySelectorAll(".car-dot").forEach((dot) => {
    dot.addEventListener("click", () => {
      moveCarouselTo(Number(dot.dataset.dot) + 1, true);
      startCarouselAutoplay();
    });
  });

  requestAnimationFrame(() => moveCarouselTo(1, false));
  startCarouselAutoplay();
}

function moveCarouselTo(newIndex, animate = true) {
  const track = document.getElementById("carouselTrack");
  const viewport = document.getElementById("promoViewport");
  if (!track || !viewport) return;

  const slides = track.querySelectorAll(".promo-slide");
  if (!slides.length) return;

  STATE.carouselIndex = newIndex;

  if (STATE.carouselUnlockTimer) clearTimeout(STATE.carouselUnlockTimer);

  if (!animate) {
    STATE.isCarouselMoving = false;
    track.style.transition = "none";
    slides.forEach((s) => {
      s.style.transition = "none";
    });
  } else {
    STATE.isCarouselMoving = true;
    track.style.transition = "transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)";
    slides.forEach((s) => {
      s.style.transition = "opacity 0.35s ease, transform 0.35s ease";
    });

    STATE.carouselUnlockTimer = setTimeout(() => {
      STATE.isCarouselMoving = false;
      const total = STATE.carouselSlides.length;
      if (STATE.carouselIndex <= 0) moveCarouselTo(total - 2, false);
      else if (STATE.carouselIndex >= total - 1) moveCarouselTo(1, false);
    }, 520);
  }

  const slideWidth = slides[0].offsetWidth;
  const viewportWidth = viewport.offsetWidth;
  const gap = window.innerWidth <= 768 ? 0 : 20;
  const offset = newIndex * (slideWidth + gap) - (viewportWidth - slideWidth) / 2;

  track.style.transform = `translateX(${-offset}px)`;
  slides.forEach((s, idx) => s.classList.toggle("is-center", idx === newIndex));

  const activeBanner = STATE.carouselSlides[newIndex] || STATE.carouselSlides[1];
  setBlurBackground("promoAmbientBg", getBannerImgUrl(activeBanner));

  if (!animate) {
    void track.offsetWidth;
    slides.forEach((s) => {
      s.style.transition = "";
    });
  }

  const realIdx = ((newIndex - 1) % STATE.carouselRealCount + STATE.carouselRealCount) % STATE.carouselRealCount;
  document.querySelectorAll(".car-dot").forEach((dot, idx) => dot.classList.toggle("active", idx === realIdx));
}

function startCarouselAutoplay() {
  stopCarouselAutoplay();
  STATE.carouselTimer = setInterval(() => {
    if (STATE.isCarouselMoving) return;
    moveCarouselTo(STATE.carouselIndex + 1, true);
  }, 15000);
}

function stopCarouselAutoplay() {
  if (STATE.carouselTimer) {
    clearInterval(STATE.carouselTimer);
    STATE.carouselTimer = null;
  }
}

function initCarouselTransitions() {
  const track = document.getElementById("carouselTrack");
  const section = document.getElementById("promoSection");
  if (!track || !section) return;

  track.addEventListener("transitionend", (e) => {
    if (e.target !== track) return;
    if (STATE.carouselUnlockTimer) clearTimeout(STATE.carouselUnlockTimer);
    STATE.isCarouselMoving = false;
    const total = STATE.carouselSlides.length;
    if (STATE.carouselIndex <= 0) {
      moveCarouselTo(total - 2, false);
    } else if (STATE.carouselIndex >= total - 1) {
      moveCarouselTo(1, false);
    }
  });

  section.addEventListener("mouseenter", stopCarouselAutoplay);
  section.addEventListener("mouseleave", startCarouselAutoplay);

  let lastIsMobile = window.innerWidth <= 768;
  window.addEventListener("resize", () => {
    applyResponsiveZoomAndHeader();
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
    fitHashtagsSingleLine();
    const isMobileNow = window.innerWidth <= 768;
    if (isMobileNow !== lastIsMobile) {
      lastIsMobile = isMobileNow;
      renderAllSections();
    }
  });
}
function isAnyFilterActive() {
  return Boolean(
    STATE.searchQuery ||
      STATE.selectedGenre ||
      STATE.selectedType ||
      STATE.selectedKey ||
      STATE.bpmMin > CONFIG.bpmBounds.min ||
      STATE.bpmMax < CONFIG.bpmBounds.max ||
      STATE.durMin > CONFIG.durationBounds.min ||
      STATE.durMax < CONFIG.durationBounds.max
  );
}

function syncSearchInputs(newValue) {
  STATE.searchQuery = newValue;
  const mainInp = document.getElementById("searchInput");
  const mainClear = document.getElementById("clearSearchBtn");
  const miniInp = document.getElementById("catalogMiniSearchInput");
  const miniClear = document.getElementById("catalogMiniClearBtn");

  if (mainInp && mainInp.value !== newValue) mainInp.value = newValue;
  if (mainClear) mainClear.style.display = newValue ? "flex" : "none";
  if (miniInp && miniInp.value !== newValue) miniInp.value = newValue;
  if (miniClear) miniClear.style.display = newValue ? "flex" : "none";
}

function refreshRandomTagsPool(shouldRender = true) {
  const allTagsSet = new Set();
  STATE.beats.forEach((b) => {
    b.hashtags.forEach((tag) => {
      const clean = String(tag).trim().toLowerCase();
      if (clean) allTagsSet.add(clean);
    });
  });

  const arr = [...allTagsSet];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  STATE.randomTagsPool = arr.slice(0, 14);
  if (shouldRender) renderRandomTagsToolbar();
}

function renderRandomTagsToolbar() {
  const strip = document.getElementById("randomTagsStrip");
  if (!strip) return;

  if (!STATE.randomTagsPool.length) {
    strip.innerHTML = "";
    return;
  }

  strip.innerHTML = STATE.randomTagsPool
    .map(
      (tag) =>
        `<button type="button" class="hash-pill" data-tag-search="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`
    )
    .join("");
}

function renderAllSections() {
  renderNewBeats();
  renderPopularBeats();
  renderRandomTagsToolbar();
  renderFilteredAllBeats();
  syncPlayIconsEverywhere();
  requestAnimationFrame(fitHashtagsSingleLine);
}

function renderTagsAndTypesHtml(beat, limit = 10) {
  const isEn = STATE.lang === "en";
  const typeSuffix = isEn ? " Type" : " Type";
  const typeBadges = (beat.types || []).map(
    (artist) =>
      `<button type="button" class="type-pill" data-type-search="${escapeHtml(artist)}">${escapeHtml(artist + typeSuffix)}</button>`
  );
  const tagBadges = (beat.hashtags || []).map((tag) => {
    const cleanTag = String(tag).toLowerCase();
    return `<button type="button" class="hash-pill" data-tag-search="${escapeHtml(cleanTag)}">#${escapeHtml(cleanTag)}</button>`;
  });

  return [...typeBadges, ...tagBadges].slice(0, limit).join("");
}

function renderNewBeats() {
  const section = document.getElementById("newBeatsSection");
  const grid = document.getElementById("newBeatsGrid");
  if (!section || !grid) return;

  if (isAnyFilterActive()) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  const count = window.innerWidth <= 768 ? 3 : 6;
  const newestList = [...STATE.beats].sort((a, b) => b.id - a.id).slice(0, count);
  grid.innerHTML = newestList.map((beat) => createNewBeatCardHtml(beat)).join("");
}

function createNewBeatCardHtml(beat) {
  const t = getLangData();
  const isFav = STATE.favorites.includes(beat.id);
  const isCurrentPlaying = STATE.currentBeatId === beat.id && STATE.isPlaying;
  const metaParts = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key, beat.detune].filter(Boolean);
  const tagsHtml = renderTagsAndTypesHtml(beat, 8);
  const priceRange = getBeatPriceRangeText(beat);

  return `
    <article class="new-beat-card" data-beat-id="${beat.id}" data-action="open-info">
      <span class="new-pill-tag">${escapeHtml(t.newBadge || "Новый")}</span>

      <div class="nb-cover ${isCurrentPlaying ? "playing" : ""}" data-action="play-pause" data-beat-id="${beat.id}">
        <img
          src="${escapeHtml(beat.cover)}"
          alt="${escapeHtml(beat.title)}"
          class="track-thumb-img"
          onerror="handleCoverError(this)"
        />
        <div class="nb-play-overlay">
          <div class="nb-play-circle">
            ${renderEqHtml()}
            <img
              src="${isCurrentPlaying ? "icons/pause.png" : "icons/play.png"}"
              alt="Play"
              class="custom-icon"
            />
          </div>
        </div>
      </div>

      <div class="nb-info">
        <div>
          <div class="nb-title">${escapeHtml(beat.title)}</div>
          <div class="nb-sub">${escapeHtml(metaParts.join(" • "))}</div>
          <div class="nb-tags">${tagsHtml}</div>
        </div>

        <div class="nb-bottom">
          <div class="nb-price">${escapeHtml(priceRange)}</div>
          <div class="row-actions">
            <button
              type="button"
              class="sq-btn"
              data-action="download-demo"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.downloadDemoBtn || "Скачать демо")}"
            >
              <img src="icons/download.png" alt="Demo" class="custom-icon" />
            </button>

            <button
              type="button"
              class="sq-btn"
              data-action="open-info"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.titleChooseLicense || "Выбрать лицензию")}"
            >
              <img src="icons/cart.png" alt="Cart" class="custom-icon" />
            </button>

            <button
              type="button"
              class="sq-btn ${isFav ? "liked" : ""}"
              data-action="toggle-fav"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.titleAddFav || "В избранное")}"
            >
              <img
                src="${isFav ? "icons/heart-active.png" : "icons/heart.png"}"
                alt="Favorite"
                class="custom-icon ${isFav ? "heart-is-active" : ""}"
              />
            </button>
          </div>
        </div>
      </div>
    </article>
  `;
}
function renderPopularBeats() {
  const section = document.getElementById("popularSection");
  const scroller = document.getElementById("popularScroller");
  if (!section || !scroller) return;

  const t = getLangData();

  if (isAnyFilterActive()) {
    section.style.display = "none";
    return;
  }

  const popularList = STATE.beats
    .filter((b) => Number(b.popularRank) >= 1 && Number(b.popularRank) <= 10)
    .sort((a, b) => Number(a.popularRank) - Number(b.popularRank))
    .slice(0, 10);

  if (popularList.length === 0) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";

  scroller.innerHTML = popularList
    .map((beat) => {
      const rank = Number(beat.popularRank);
      const rankClass = rank <= 3 ? `rank-${rank}` : "";
      const isFav = STATE.favorites.includes(beat.id);
      const isCurrentPlaying = STATE.currentBeatId === beat.id && STATE.isPlaying;

      const specs = [beat.bpm ? `${beat.bpm} BPM` : "", beat.key || "", beat.detune || ""]
        .filter(Boolean)
        .join(" • ");

      const tagsHtml = renderTagsAndTypesHtml(beat, 8);
      const minPriceText = getBeatMinPriceText(beat);

      return `
        <article class="pop-card ${rankClass} ${isCurrentPlaying ? "playing" : ""}" data-beat-id="${beat.id}" data-action="open-info">
          <div>
            <div class="pop-cover-wrap">
              <span class="rank-badge">#${rank}</span>
              <img
                src="${escapeHtml(beat.cover)}"
                alt="${escapeHtml(beat.title)}"
                class="pop-cover-img"
                onerror="handleCoverError(this)"
              />
              <div class="pop-overlay-controls">
                <button
                  type="button"
                  class="pop-fav-fab"
                  data-action="toggle-fav"
                  data-beat-id="${beat.id}"
                  title="${escapeHtml(t.titleAddFav || "В избранное")}"
                >
                  <img
                    src="${isFav ? "icons/heart-active.png" : "icons/heart.png"}"
                    alt="Favorite"
                    class="custom-icon ${isFav ? "heart-is-active" : ""}"
                  />
                </button>

                <button
                  type="button"
                  class="spotify-fab"
                  data-action="play-pause"
                  data-beat-id="${beat.id}"
                  title="${escapeHtml(t.titleListen || "Слушать")}"
                >
                  ${renderEqHtml()}
                  <img
                    src="${isCurrentPlaying ? "icons/pause.png" : "icons/play.png"}"
                    alt="Play"
                    class="custom-icon"
                  />
                </button>
              </div>
            </div>

            <div class="pop-title">${escapeHtml(beat.title)}</div>
            <div class="hashtags-row">${tagsHtml}</div>
            <div class="pop-specs">${escapeHtml(specs)}</div>
          </div>

          <div class="card-buy-actions-row">
            <button
              type="button"
              class="card-buy-price-btn"
              data-action="open-info"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.titleChooseLicense || "Выбрать лицензию")}"
            >
              <img src="icons/cart.png" alt="Cart" class="custom-icon" />
              <span>${escapeHtml(minPriceText)}</span>
            </button>

            <button
              type="button"
              class="sq-btn"
              data-action="download-demo"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.downloadDemoBtn || "Скачать демо")}"
            >
              <img src="icons/download.png" alt="Demo" class="custom-icon" />
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  scroller.querySelectorAll(".pop-card.rank-1, .pop-card.rank-2, .pop-card.rank-3").forEach((card) => {
    card.addEventListener("mouseenter", () => {
      if (!card.classList.contains("is-shimmering")) {
        card.classList.add("is-shimmering");
      }
    });
    card.addEventListener("animationend", (e) => {
      if (e.animationName === "shimmerSweep") {
        card.classList.remove("is-shimmering");
      }
    });
  });

  requestAnimationFrame(updatePopularArrowsVisibility);
}

function updatePopularArrowsVisibility() {
  const scroller = document.getElementById("popularScroller");
  const prevBtn = document.getElementById("popPrevBtn");
  const nextBtn = document.getElementById("popNextBtn");
  if (!scroller || !prevBtn || !nextBtn) return;

  const hasOverflow = scroller.scrollWidth > scroller.clientWidth + 4;
  if (!hasOverflow) {
    prevBtn.style.display = "none";
    nextBtn.style.display = "none";
    return;
  }

  prevBtn.style.display = scroller.scrollLeft > 10 ? "flex" : "none";
  nextBtn.style.display = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 10 ? "flex" : "none";
}
function renderFilteredAllBeats() {
  const grid = document.getElementById("allBeatsGrid");
  const heading = document.getElementById("allBeatsHeading");
  const pagBar = document.getElementById("allBeatsPagination");
  const countLabel = document.getElementById("catalogCountLabel");
  if (!grid || !heading) return;

  const t = getLangData();
  heading.textContent = t.allBeatsTitle || "Все биты";

  document.querySelectorAll("[data-cat-layout]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.catLayout === STATE.catalogLayout);
  });

  grid.className = STATE.catalogLayout === "grid" ? "tracks-grid-cards" : "tracks-list-expanded";

  const filtered = STATE.beats.filter((beat) => {
    if (STATE.selectedGenre && beat.genre !== STATE.selectedGenre) return false;
    if (STATE.selectedType && !(beat.types || []).includes(STATE.selectedType)) return false;
    if (STATE.selectedKey && beat.key !== STATE.selectedKey) return false;

    const beatBpm = Number(beat.bpm) || 0;
    if (beatBpm > 0 && (beatBpm < STATE.bpmMin || beatBpm > STATE.bpmMax)) return false;

    const beatDur = Number(beat.durationSec) || 0;
    if (beatDur > 0 && (beatDur < STATE.durMin || beatDur > STATE.durMax)) return false;

    if (STATE.searchQuery) {
      const q = STATE.searchQuery.toLowerCase().replace(/^#/, "");
      const inTitle = beat.title.toLowerCase().includes(q);
      const inGenre = (beat.genre || "").toLowerCase().includes(q);
      const inTags = beat.hashtags.some((tag) => String(tag).toLowerCase().includes(q));
      const inTypes = (beat.types || []).some((tp) => String(tp).toLowerCase().includes(q));
      if (!inTitle && !inGenre && !inTags && !inTypes) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    if (STATE.sortBy === "oldest") return a.id - b.id;
    if (STATE.sortBy === "bpm-asc") return (a.bpm || 0) - (b.bpm || 0);
    if (STATE.sortBy === "bpm-desc") return (b.bpm || 0) - (a.bpm || 0);
    return b.id - a.id;
  });

  if (countLabel) {
    countLabel.textContent = (t.catalogCountFormat || "Найдено битов: {count}").replace("{count}", filtered.length);
  }

  STATE.queue = filtered.map((b) => b.id);

  if (filtered.length === 0) {
    const emptyText = t.emptyCatalog || "По вашему запросу биты не найдены.";
    grid.innerHTML = `<div style="color: var(--text-sub); padding: 24px 0; text-align: center; grid-column: 1 / -1;">${escapeHtml(emptyText)}</div>`;
    if (pagBar) pagBar.innerHTML = "";
    return;
  }

  const perPage =
    STATE.catalogLayout === "grid"
      ? window.innerWidth <= 768
        ? 8
        : 12
      : window.innerWidth <= 768
      ? 8
      : 15;

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  if (STATE.currentPage > totalPages) STATE.currentPage = totalPages;
  if (STATE.currentPage < 1) STATE.currentPage = 1;

  const startIdx = (STATE.currentPage - 1) * perPage;
  const pageItems = filtered.slice(startIdx, startIdx + perPage);

  if (STATE.catalogLayout === "grid") {
    grid.innerHTML = pageItems.map((beat) => createCatalogGridCardHtml(beat)).join("");
  } else {
    grid.innerHTML = pageItems.map((beat) => createStandardTrackRowHtml(beat)).join("");
  }

  renderPaginationBar(totalPages);
}

function playRandomBeatFromCatalog() {
  const pool = STATE.queue.length ? STATE.queue : STATE.beats.map((b) => b.id);
  if (!pool.length) return;
  const candidates = pool.length > 1 ? pool.filter((id) => id !== STATE.currentBeatId) : pool;
  const randomId = candidates[Math.floor(Math.random() * candidates.length)];

  if (STATE.currentBeatId !== randomId) {
    togglePlayBeat(randomId);
  } else if (!STATE.isPlaying) {
    togglePlayBeat(randomId);
  }
  openBeatDrawer(randomId, false);
}

function renderPaginationBar(totalPages) {
  const pagBar = document.getElementById("allBeatsPagination");
  if (!pagBar) return;

  if (totalPages <= 1) {
    pagBar.innerHTML = "";
    return;
  }

  const cur = STATE.currentPage;
  const pages = [];

  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= cur - 1 && i <= cur + 1)) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== "...") {
      pages.push("...");
    }
  }

  let html = `<button type="button" class="page-btn" data-page="${cur - 1}" ${cur === 1 ? "disabled" : ""}>←</button>`;

  pages.forEach((p) => {
    if (p === "...") {
      html += `<span class="page-dots">...</span>`;
    } else {
      html += `<button type="button" class="page-btn ${p === cur ? "active" : ""}" data-page="${p}">${p}</button>`;
    }
  });

  html += `<button type="button" class="page-btn" data-page="${cur + 1}" ${cur === totalPages ? "disabled" : ""}>→</button>`;
  pagBar.innerHTML = html;

  pagBar.querySelectorAll("[data-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      STATE.currentPage = Number(btn.dataset.page);
      renderFilteredAllBeats();
      syncPlayIconsEverywhere();
      requestAnimationFrame(fitHashtagsSingleLine);
      document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
    });
  });
}
function createStandardTrackRowHtml(beat) {
  const t = getLangData();
  const isFav = STATE.favorites.includes(beat.id);
  const isCurrentPlaying = STATE.currentBeatId === beat.id && STATE.isPlaying;
  const durStr = beat.durationSec > 0 ? formatTime(beat.durationSec) : "";
  const metaParts = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key, durStr].filter(Boolean);
  const tagsHtml = renderTagsAndTypesHtml(beat, 10);
  const priceRange = getBeatPriceRangeText(beat);

  return `
    <div class="track-row" data-beat-id="${beat.id}" data-action="open-info">
      <div class="row-left">
        <div class="row-cover ${isCurrentPlaying ? "playing" : ""}" data-action="play-pause" data-beat-id="${beat.id}">
          <img
            src="${escapeHtml(beat.cover)}"
            alt="${escapeHtml(beat.title)}"
            class="track-thumb-img"
            onerror="handleCoverError(this)"
          />
          <div class="row-play-overlay">
            <div class="mini-play-circle">
              ${renderEqHtml()}
              <img
                src="${isCurrentPlaying ? "icons/pause.png" : "icons/play.png"}"
                alt="Play"
                class="custom-icon"
              />
            </div>
          </div>
        </div>

        <div class="row-meta-col">
          <div class="row-title-line">
            <div class="row-title">${escapeHtml(beat.title)}</div>
          </div>
          <div class="row-sub">${escapeHtml(metaParts.join(" • "))}</div>
        </div>
      </div>

      <div class="row-right-group">
        <div class="row-middle-tags">
          <div class="row-tags">${tagsHtml}</div>
        </div>

        <div class="row-price-label">${escapeHtml(priceRange)}</div>

        <div class="row-actions">
          <button
            type="button"
            class="sq-btn"
            data-action="download-demo"
            data-beat-id="${beat.id}"
            title="${escapeHtml(t.downloadDemoBtn || "Скачать демо")}"
          >
            <img src="icons/download.png" alt="Demo" class="custom-icon" />
          </button>

          <button
            type="button"
            class="sq-btn"
            data-action="open-info"
            data-beat-id="${beat.id}"
            title="${escapeHtml(t.titleChooseLicense || "Выбрать лицензию")}"
          >
            <img src="icons/cart.png" alt="Cart" class="custom-icon" />
          </button>

          <button
            type="button"
            class="sq-btn ${isFav ? "liked" : ""}"
            data-action="toggle-fav"
            data-beat-id="${beat.id}"
            title="${escapeHtml(t.titleAddFav || "В избранное")}"
          >
            <img
              src="${isFav ? "icons/heart-active.png" : "icons/heart.png"}"
              alt="Favorite"
              class="custom-icon ${isFav ? "heart-is-active" : ""}"
            />
          </button>
        </div>
      </div>
    </div>
  `;
}

function createCatalogGridCardHtml(beat) {
  const t = getLangData();
  const isFav = STATE.favorites.includes(beat.id);
  const isCurrentPlaying = STATE.currentBeatId === beat.id && STATE.isPlaying;
  const specs = [beat.bpm ? `${beat.bpm} BPM` : "", beat.key || "", beat.genre || ""].filter(Boolean).join(" • ");
  const tagsHtml = renderTagsAndTypesHtml(beat, 8);
  const minPriceText = getBeatMinPriceText(beat);

  return `
    <article class="cat-grid-card ${isCurrentPlaying ? "playing" : ""}" data-beat-id="${beat.id}" data-action="open-info">
      <div>
        <div class="pop-cover-wrap">
          <img
            src="${escapeHtml(beat.cover)}"
            alt="${escapeHtml(beat.title)}"
            class="pop-cover-img"
            onerror="handleCoverError(this)"
          />
          <div class="pop-overlay-controls">
            <button
              type="button"
              class="pop-fav-fab"
              data-action="toggle-fav"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.titleAddFav || "В избранное")}"
            >
              <img
                src="${isFav ? "icons/heart-active.png" : "icons/heart.png"}"
                alt="Favorite"
                class="custom-icon ${isFav ? "heart-is-active" : ""}"
              />
            </button>

            <button
              type="button"
              class="spotify-fab"
              data-action="play-pause"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.titleListen || "Слушать")}"
            >
              ${renderEqHtml()}
              <img
                src="${isCurrentPlaying ? "icons/pause.png" : "icons/play.png"}"
                alt="Play"
                class="custom-icon"
              />
            </button>
          </div>
        </div>

        <div class="pop-title">${escapeHtml(beat.title)}</div>
        <div class="hashtags-row">${tagsHtml}</div>
        <div class="pop-specs">${escapeHtml(specs)}</div>
      </div>

      <div class="card-buy-actions-row">
        <button
          type="button"
          class="card-buy-price-btn"
          data-action="open-info"
          data-beat-id="${beat.id}"
          title="${escapeHtml(t.titleChooseLicense || "Выбрать лицензию")}"
        >
          <img src="icons/cart.png" alt="Cart" class="custom-icon" />
          <span>${escapeHtml(minPriceText)}</span>
        </button>

        <button
          type="button"
          class="sq-btn"
          data-action="download-demo"
          data-beat-id="${beat.id}"
          title="${escapeHtml(t.downloadDemoBtn || "Скачать демо")}"
        >
          <img src="icons/download.png" alt="Demo" class="custom-icon" />
        </button>
      </div>
    </article>
  `;
}

function searchByHashtag(tagText) {
  const clean = String(tagText).replace(/^#/, "").trim();
  syncSearchInputs(clean ? `#${clean}` : "");
  STATE.currentPage = 1;
  renderAllSections();
  document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
}

function searchByArtistType(artistName) {
  const clean = String(artistName).trim();
  STATE.selectedType = clean;
  const typeSel = document.getElementById("typeFilter");
  if (typeSel) typeSel.value = clean;
  STATE.currentPage = 1;
  renderAllSections();
  document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
}
function recordRecentlyPlayed(beatId) {
  const id = Number(beatId);
  if (!id) return;
  STATE.recentPlayed = [id, ...STATE.recentPlayed.filter((item) => item !== id)].slice(0, 10);
  localStorage.setItem("schuur_recent_beats", JSON.stringify(STATE.recentPlayed));
  renderRecentlyPlayed();
}

function renderRecentlyPlayed() {
  const section = document.getElementById("recentPlayedSection");
  const listEl = document.getElementById("recentPlayedList");
  if (!section || !listEl) return;

  const t = getLangData();
  const recentBeats = STATE.recentPlayed
    .map((id) => STATE.beats.find((b) => b.id === Number(id)))
    .filter(Boolean);

  if (recentBeats.length === 0) {
    section.style.display = "none";
    listEl.innerHTML = "";
    return;
  }

  section.style.display = "block";
  listEl.innerHTML = recentBeats
    .map((beat) => {
      const isPlayingThis = STATE.currentBeatId === beat.id && STATE.isPlaying;
      const isFav = STATE.favorites.includes(beat.id);
      const meta = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key].filter(Boolean).join(" • ");

      return `
        <div class="fav-item-card" data-action="open-info" data-beat-id="${beat.id}">
          <div class="fav-item-left">
            <div class="fav-item-cover ${isPlayingThis ? "playing" : ""}" data-action="play-pause" data-beat-id="${beat.id}">
              <img src="${escapeHtml(beat.cover)}" alt="${escapeHtml(beat.title)}" class="track-thumb-img" onerror="handleCoverError(this)" />
              <div class="fav-item-play-overlay">
                <div class="mini-play-circle">
                  ${renderEqHtml()}
                  <img src="${isPlayingThis ? "icons/pause.png" : "icons/play.png"}" alt="Play" class="custom-icon" />
                </div>
              </div>
            </div>
            <div class="fav-item-meta">
              <div class="fav-item-title">${escapeHtml(beat.title)}</div>
              <div class="fav-item-sub">${escapeHtml(meta)}</div>
            </div>
          </div>

          <div class="fav-item-btns">
            <button
              type="button"
              class="sq-btn"
              data-action="open-info"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.titleChooseLicense || "Выбрать лицензию")}"
            >
              <img src="icons/cart.png" alt="Cart" class="custom-icon" />
            </button>

            <button
              type="button"
              class="sq-btn ${isFav ? "liked" : ""}"
              data-action="toggle-fav"
              data-beat-id="${beat.id}"
              title="${escapeHtml(t.titleAddFav || "В избранное")}"
            >
              <img
                src="${isFav ? "icons/heart-active.png" : "icons/heart.png"}"
                alt="Favorite"
                class="custom-icon ${isFav ? "heart-is-active" : ""}"
              />
            </button>
          </div>
        </div>
      `;
    })
    .join("");
}

function openFavoritesDrawer() {
  const drawer = document.getElementById("favDrawer");
  if (!drawer) return;

  const rightDrawerOpen = document.body.classList.contains("drawer-open");
  if (window.innerWidth <= 1480 && rightDrawerOpen) {
    closeBeatDrawer();
  }

  renderFavoritesDrawer();
  drawer.classList.add("open");
  document.body.classList.add("fav-drawer-open");
  updateHeaderBadges();
  applyResponsiveZoomAndHeader();

  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
    fitHashtagsSingleLine();
  }, 300);
}

function closeFavoritesDrawer() {
  const drawer = document.getElementById("favDrawer");
  if (!drawer || !drawer.classList.contains("open")) return;
  drawer.classList.remove("open");
  document.body.classList.remove("fav-drawer-open");
  document.getElementById("favViewMenu")?.classList.remove("open");
  updateHeaderBadges();
  applyResponsiveZoomAndHeader();

  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
    fitHashtagsSingleLine();
  }, 300);
}

function toggleFavoritesDrawer() {
  const drawer = document.getElementById("favDrawer");
  if (!drawer) return;
  if (drawer.classList.contains("open")) closeFavoritesDrawer();
  else openFavoritesDrawer();
}

function renderFavoritesDrawer() {
  const listEl = document.getElementById("favDrawerList");
  const totalEl = document.getElementById("favDrawerTotalCount");
  const sortLabelEl = document.getElementById("favCurrentSortLabel");
  if (!listEl) return;

  const t = getLangData();

  if (totalEl) totalEl.textContent = STATE.favorites.length;

  const sortNames = {
    recent: t.favSortRecent || "Недавние",
    oldest: t.favSortOldest || "Сначала старые",
    alpha: t.favSortAlpha || "По алфавиту",
    bpm: t.favSortBpm || "По BPM"
  };
  if (sortLabelEl) sortLabelEl.textContent = sortNames[STATE.favSortBy] || sortNames.recent;

  document.querySelectorAll("[data-fav-sort]").forEach((btn) => {
    btn.classList.toggle("selected", btn.dataset.favSort === STATE.favSortBy);
  });

  document.querySelectorAll("[data-fav-layout]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.favLayout === STATE.favLayout);
  });

  listEl.className = `fav-drawer-body layout-${STATE.favLayout}`;

  let favBeats = STATE.favorites
    .map((id) => STATE.beats.find((b) => b.id === Number(id)))
    .filter(Boolean);

  if (STATE.favSortBy === "recent") {
    favBeats.reverse();
  } else if (STATE.favSortBy === "alpha") {
    favBeats.sort((a, b) => a.title.localeCompare(b.title));
  } else if (STATE.favSortBy === "bpm") {
    favBeats.sort((a, b) => (a.bpm || 0) - (b.bpm || 0));
  }

  if (STATE.favSearchQuery) {
    const q = STATE.favSearchQuery.toLowerCase().replace(/^#/, "");
    favBeats = favBeats.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        (b.genre || "").toLowerCase().includes(q) ||
        b.hashtags.some((tag) => String(tag).toLowerCase().includes(q)) ||
        (b.types || []).some((tp) => String(tp).toLowerCase().includes(q))
    );
  }

  if (favBeats.length === 0) {
    const msg = STATE.favSearchQuery
      ? t.emptyCatalog || "Ничего не найдено."
      : t.emptyFavorites || "В избранном пока нет битов. Нажмите ♡ на любом треке.";
    listEl.innerHTML = `<div class="fav-empty-box">${escapeHtml(msg)}</div>`;
  } else {
    listEl.innerHTML = favBeats
      .map((beat) => {
        const isPlayingThis = STATE.currentBeatId === beat.id && STATE.isPlaying;
        const meta = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key].filter(Boolean).join(" • ");

        return `
          <div class="fav-item-card" data-action="open-info" data-beat-id="${beat.id}">
            <div class="fav-item-left">
              <div class="fav-item-cover ${isPlayingThis ? "playing" : ""}" data-action="play-pause" data-beat-id="${beat.id}">
                <img src="${escapeHtml(beat.cover)}" alt="${escapeHtml(beat.title)}" class="track-thumb-img" onerror="handleCoverError(this)" />
                <div class="fav-item-play-overlay">
                  <div class="mini-play-circle">
                    ${renderEqHtml()}
                    <img src="${isPlayingThis ? "icons/pause.png" : "icons/play.png"}" alt="Play" class="custom-icon" />
                  </div>
                </div>
              </div>
              <div class="fav-item-meta">
                <div class="fav-item-title">${escapeHtml(beat.title)}</div>
                <div class="fav-item-sub">${escapeHtml(meta)}</div>
              </div>
            </div>

            <div class="fav-item-btns">
              <button
                type="button"
                class="sq-btn"
                data-action="open-info"
                data-beat-id="${beat.id}"
                title="${escapeHtml(t.titleChooseLicense || "Выбрать лицензию")}"
              >
                <img src="icons/cart.png" alt="Cart" class="custom-icon" />
              </button>

              <button
                type="button"
                class="sq-btn liked"
                data-action="toggle-fav"
                data-beat-id="${beat.id}"
                title="${escapeHtml(t.titleRemove || "Удалить из избранного")}"
              >
                <img src="icons/heart-active.png" alt="Remove" class="custom-icon heart-is-active" />
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  renderRecentlyPlayed();
}
function toggleModal(modalId, onBeforeOpen) {
  const el = document.getElementById(modalId);
  if (!el) return;
  if (el.classList.contains("open")) {
    el.classList.remove("open");
  } else {
    if (typeof onBeforeOpen === "function") onBeforeOpen();
    el.classList.add("open");
  }
}

function openModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.add("open");
}

function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.remove("open");
}

function getSimilarBeats(targetBeat, limit = 3) {
  if (!targetBeat) return [];
  const targetTags = new Set(targetBeat.hashtags.map((t) => String(t).toLowerCase()));
  const targetTypes = new Set((targetBeat.types || []).map((t) => String(t).toLowerCase()));

  return STATE.beats
    .filter((b) => b.id !== targetBeat.id)
    .map((candidate) => {
      let score = 0;
      if (candidate.genre && targetBeat.genre && candidate.genre.toLowerCase() === targetBeat.genre.toLowerCase()) {
        score += 40;
      }
      if (candidate.bpm && targetBeat.bpm) {
        const diff = Math.abs(candidate.bpm - targetBeat.bpm);
        if (diff <= 5) score += 25;
        else if (diff <= 15) score += 15;
        else if (diff <= 25) score += 6;
      }
      if (candidate.key && targetBeat.key && candidate.key === targetBeat.key) {
        score += 12;
      }
      (candidate.types || []).forEach((tp) => {
        if (targetTypes.has(String(tp).toLowerCase())) score += 18;
      });
      candidate.hashtags.forEach((tag) => {
        if (targetTags.has(String(tag).toLowerCase())) score += 10;
      });
      return { beat: candidate, score };
    })
    .sort((a, b) => b.score - a.score || b.beat.id - a.beat.id)
    .slice(0, limit)
    .map((entry) => entry.beat);
}

function renderSimilarBeatsInDrawer(beat) {
  const section = document.getElementById("similarBeatsSection");
  const listEl = document.getElementById("similarBeatsList");
  if (!section || !listEl) return;

  const similar = getSimilarBeats(beat, 3);

  if (similar.length === 0) {
    section.style.display = "none";
    listEl.innerHTML = "";
    return;
  }

  section.style.display = "block";
  listEl.innerHTML = similar
    .map((sim) => {
      const isPlayingThis = STATE.currentBeatId === sim.id && STATE.isPlaying;
      const meta = [sim.genre, sim.bpm ? `${sim.bpm} BPM` : "", sim.key].filter(Boolean).join(" • ");
      const priceText = getBeatPriceRangeText(sim);

      return `
        <div class="sim-beat-row" data-action="open-info" data-beat-id="${sim.id}">
          <div class="sim-beat-left">
            <div class="sim-beat-cover ${isPlayingThis ? "playing" : ""}" data-action="play-pause" data-beat-id="${sim.id}">
              <img src="${escapeHtml(sim.cover)}" alt="${escapeHtml(sim.title)}" class="track-thumb-img" onerror="handleCoverError(this)" />
              <div class="fav-item-play-overlay">
                <div class="mini-play-circle">
                  ${renderEqHtml()}
                  <img src="${isPlayingThis ? "icons/pause.png" : "icons/play.png"}" alt="Play" class="custom-icon" />
                </div>
              </div>
            </div>
            <div class="sim-beat-meta">
              <div class="sim-beat-title">${escapeHtml(sim.title)}</div>
              <div class="sim-beat-sub">${escapeHtml(meta)}</div>
            </div>
          </div>

          <span style="font-size: 12px; font-weight: 800; color: #fff; white-space: nowrap;">${escapeHtml(priceText)}</span>
        </div>
      `;
    })
    .join("");
}

function openBeatDrawer(beatId, allowToggle = true) {
  const id = Number(beatId);
  const drawer = document.getElementById("beatDrawer");
  if (!drawer) return;

  if (allowToggle && drawer.classList.contains("open") && Number(drawer.dataset.activeBeatId) === id) {
    closeBeatDrawer();
    return;
  }

  if (window.innerWidth <= 1480 && document.body.classList.contains("fav-drawer-open")) {
    closeFavoritesDrawer();
  }

  const beat = STATE.beats.find((b) => b.id === id);
  if (!beat) return;

  const t = getLangData();
  drawer.dataset.activeBeatId = beat.id;

  const coverEl = document.getElementById("bmCover");
  coverEl.dataset.fallbackTried = "";
  coverEl.onload = () => setBlurBackground("drawerBgBlur", coverEl.src);
  coverEl.src = beat.cover;
  setBlurBackground("drawerBgBlur", beat.cover);

  document.getElementById("bmTitle").textContent = beat.title;
  const specs = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key, beat.detune].filter(Boolean);
  document.getElementById("bmSpecs").textContent = specs.join(" • ");

  const typesRow = document.getElementById("bmTypesRow");
  if (typesRow) {
    if (beat.types && beat.types.length > 0) {
      typesRow.style.display = "flex";
      typesRow.innerHTML = beat.types
        .map(
          (artist) =>
            `<button type="button" class="type-pill" data-type-search="${escapeHtml(artist)}">${escapeHtml(artist)} Type</button>`
        )
        .join("");
    } else {
      typesRow.style.display = "none";
      typesRow.innerHTML = "";
    }
  }

  document.getElementById("bmHashtags").innerHTML = beat.hashtags
    .slice(0, 12)
    .map((tag) => {
      const cleanTag = String(tag).toLowerCase();
      return `<button type="button" class="hash-pill" data-tag-search="${escapeHtml(cleanTag)}">#${escapeHtml(cleanTag)}</button>`;
    })
    .join("");

  syncBeatDrawerControls(beat.id);

  const licOrder = ["MP3", "WAV", "TRACKOUT", "EXCLUSIVE"];
  const licListEl = document.getElementById("bmLicensesList");

  licListEl.innerHTML = licOrder
    .map((tier) => {
      const rubPrice = (beat.prices && beat.prices[tier]) || CONFIG.defaultPrices[tier];
      const licInfo = (t.licenses && t.licenses[tier]) || { name: tier, desc: "" };
      const inCart = STATE.cart.some((item) => item.beatId === beat.id && item.tier === tier);
      const isWavPopular = tier === "WAV";
      const popularBadgeHtml = isWavPopular
        ? `<span class="popular-choice-badge">${escapeHtml(t.popularChoiceBadge || "Популярный выбор")}</span>`
        : "";

      return `
        <div class="lic-box ${isWavPopular ? "popular-choice" : ""}">
          <div class="lic-info-col">
            <div class="lic-title-text"><span>${escapeHtml(licInfo.name)}</span>${popularBadgeHtml}</div>
            <div class="lic-desc-text">${escapeHtml(licInfo.desc)}</div>
          </div>
          <div class="lic-buy-col">
            <span class="lic-price-tag">${escapeHtml(formatPrice(rubPrice))}</span>
            <button
              type="button"
              class="pill-btn ${inCart ? "in-cart-active" : "bordeaux"}"
              data-toggle-cart-beat="${beat.id}"
              data-toggle-cart-tier="${tier}"
            >
              ${escapeHtml(inCart ? t.btnInCart || "В корзине" : t.btnBuyNow || "Купить")}
            </button>
          </div>
        </div>
      `;
    })
    .join("");

  licListEl.querySelectorAll("[data-toggle-cart-beat]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleCartItem(Number(btn.dataset.toggleCartBeat), btn.dataset.toggleCartTier);
      openBeatDrawer(beat.id, false);
    });
  });

  renderSimilarBeatsInDrawer(beat);

  drawer.classList.add("open");
  document.body.classList.add("drawer-open");
  applyResponsiveZoomAndHeader();

  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
    fitHashtagsSingleLine();
  }, 300);
}
function closeBeatDrawer() {
  const drawer = document.getElementById("beatDrawer");
  if (!drawer || !drawer.classList.contains("open")) return;
  drawer.classList.remove("open");
  document.body.classList.remove("drawer-open");
  applyResponsiveZoomAndHeader();

  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
    fitHashtagsSingleLine();
  }, 300);
}

function shareCurrentBeat(beatId) {
  const url = `${window.location.origin}${window.location.pathname}?beat=${beatId}`;
  const t = getLangData();
  const toastMsg = t.linkCopiedToast || "Ссылка на бит скопирована";

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => showToast(toastMsg));
  } else {
    const tempInput = document.createElement("input");
    tempInput.value = url;
    document.body.appendChild(tempInput);
    tempInput.select();
    document.execCommand("copy");
    document.body.removeChild(tempInput);
    showToast(toastMsg);
  }
}

function syncBeatDrawerControls(beatId) {
  const t = getLangData();
  const isPlayingThis = STATE.currentBeatId === beatId && STATE.isPlaying;
  const isFav = STATE.favorites.includes(beatId);

  const playIcon = document.getElementById("bmPlayIcon");
  const playText = document.getElementById("bmPlayText");
  if (playIcon) playIcon.src = isPlayingThis ? "icons/pause.png" : "icons/play.png";
  if (playText) playText.textContent = isPlayingThis ? t.btnPause || "Пауза" : t.listenBtn || "Слушать";

  const favIcon = document.getElementById("bmFavIcon");
  const favText = document.getElementById("bmFavText");
  if (favIcon) {
    favIcon.src = isFav ? "icons/heart-active.png" : "icons/heart.png";
    favIcon.classList.toggle("heart-is-active", isFav);
  }
  if (favText) favText.textContent = isFav ? t.btnInFavorites || "В избранном" : t.toFavBtn || "В избранное";
}

function openDocumentModal(docKey) {
  const t = getLangData();
  const titleMap = {
    offer: t.docOfferTitle || "Публичная оферта",
    terms: t.docTermsTitle || "Условия лицензирования",
    refund: t.docRefundTitle || "Оплата и возврат"
  };

  const docContent = (t.documents && t.documents[docKey === "terms" ? "licenses" : docKey]) || "";
  document.getElementById("docModalTitle").textContent = titleMap[docKey] || "";
  document.getElementById("docModalBody").innerHTML = docContent;
  openModal("docModal");
}

function openDemoDownloadModal(beatId) {
  const beat = STATE.beats.find((b) => b.id === Number(beatId));
  if (!beat) return;

  const check = document.getElementById("demoAgreeCheck");
  const dlLink = document.getElementById("demoDownloadLink");

  check.checked = false;
  dlLink.classList.add("disabled-link");
  dlLink.href = beat.audio;
  dlLink.setAttribute("download", `${beat.title} (Prod. by schuur) [DEMO].mp3`);

  openModal("demoModal");
}

function toggleFavorite(beatId) {
  const id = Number(beatId);
  const idx = STATE.favorites.indexOf(id);
  if (idx === -1) STATE.favorites.push(id);
  else STATE.favorites.splice(idx, 1);

  localStorage.setItem("schuur_favs", JSON.stringify(STATE.favorites));
  updateHeaderBadges();
  renderAllSections();
  renderFavoritesDrawer();
  syncPlayerHeart();

  const drawer = document.getElementById("beatDrawer");
  if (drawer && Number(drawer.dataset.activeBeatId) === id) syncBeatDrawerControls(id);
}

function getCartFinalRubAmount() {
  const subtotalRub = STATE.cart.reduce((sum, item) => sum + Number(item.rubPrice || 0), 0);
  const discountPercent = STATE.appliedPromo ? STATE.appliedPromo.percent : 0;
  const discountRub = Math.round((subtotalRub * discountPercent) / 100);
  return Math.max(0, subtotalRub - discountRub);
}

function updateHeaderBadges() {
  const cartBtn = document.getElementById("openCartBtn");
  const cartTotalEl = document.getElementById("headerCartTotal");
  const cartBadge = document.getElementById("cartCountBadge");
  const favBadge = document.getElementById("favCountBadge");
  const headerHeart = document.getElementById("headerHeartIcon");
  const favBtn = document.getElementById("toggleFavDrawerBtn");
  const favDrawerOpen = document.getElementById("favDrawer")?.classList.contains("open");

  if (cartBadge) {
    cartBadge.style.display = STATE.cart.length > 0 ? "flex" : "none";
    cartBadge.textContent = STATE.cart.length;
  }

  if (cartBtn && cartTotalEl) {
    if (STATE.cart.length > 0) {
      cartBtn.classList.add("has-items");
      cartTotalEl.style.display = "inline";
      cartTotalEl.textContent = formatPrice(getCartFinalRubAmount());
    } else {
      cartBtn.classList.remove("has-items");
      cartTotalEl.style.display = "none";
      cartTotalEl.textContent = "";
    }
  }

  if (favBadge) {
    favBadge.style.display = STATE.favorites.length > 0 ? "flex" : "none";
    favBadge.textContent = STATE.favorites.length;
  }
  if (favBtn) {
    favBtn.classList.toggle("active", Boolean(favDrawerOpen));
  }
  if (headerHeart) {
    headerHeart.src = favDrawerOpen ? "icons/heart-active.png" : "icons/heart.png";
    headerHeart.classList.toggle("heart-is-active", Boolean(favDrawerOpen));
  }
}

function toggleCartItem(beatId, tier) {
  const id = Number(beatId);
  const beat = STATE.beats.find((b) => b.id === id);
  if (!beat) return;

  const existingItemsForBeat = STATE.cart.filter((item) => item.beatId === id);

  if (existingItemsForBeat.length === 0) {
    const rubPrice = (beat.prices && beat.prices[tier]) || CONFIG.defaultPrices[tier];
    STATE.cart.push({ beatId: id, title: beat.title, tier, rubPrice });
    saveCart();
    return;
  }

  openCartConflictModal(beat, tier, existingItemsForBeat);
}

function openCartConflictModal(beat, newTier, existingItems) {
  const isEn = STATE.lang === "en";
  const t = getLangData();

  const titleEl = document.getElementById("cartConflictTitle");
  const textEl = document.getElementById("cartConflictText");
  const actionsEl = document.getElementById("cartConflictActions");
  if (!titleEl || !textEl || !actionsEl) return;

  const getTierName = (tierCode) =>
    (t.licenses && t.licenses[tierCode] && t.licenses[tierCode].name) || tierCode;

  const newTierLabel = getTierName(newTier);
  const existingLabels = existingItems.map((i) => getTierName(i.tier)).join(", ");
  const hasSameTier = existingItems.some((i) => i.tier === newTier);

  titleEl.textContent = isEn ? "Beat is already in your cart" : "Бит уже в корзине";

  if (hasSameTier) {
    textEl.innerHTML = isEn
      ? `You already have <strong>${escapeHtml(beat.title)}</strong> with the <strong>${escapeHtml(newTierLabel)}</strong> license in your cart. Do you want to add another copy (e.g. as a gift) or remove it?`
      : `В корзине уже есть <strong>${escapeHtml(beat.title)}</strong> с тарифом <strong>${escapeHtml(newTierLabel)}</strong>. Добавить ещё один экземпляр (например, в подарок) или убрать из корзины?`;
  } else {
    textEl.innerHTML = isEn
      ? `You already have <strong>${escapeHtml(beat.title)}</strong> (${escapeHtml(existingLabels)}) in your cart. Replace it with <strong>${escapeHtml(newTierLabel)}</strong> or keep both in the cart?`
      : `В корзине уже выбран <strong>${escapeHtml(beat.title)}</strong> (${escapeHtml(existingLabels)}). Заменить его на <strong>${escapeHtml(newTierLabel)}</strong> или оставить оба тарифа в корзине?`;
  }

  const rubPrice = (beat.prices && beat.prices[newTier]) || CONFIG.defaultPrices[newTier];

  let buttonsHtml = "";

  if (!hasSameTier) {
    buttonsHtml += `
      <button type="button" class="pill-btn bordeaux" id="conflictReplaceBtn">
        ${escapeHtml(isEn ? `Replace with ${newTierLabel}` : `Заменить на ${newTierLabel}`)}
      </button>
    `;
  }

  buttonsHtml += `
    <button type="button" class="pill-btn ${hasSameTier ? "bordeaux" : ""}" id="conflictAddMoreBtn">
      ${escapeHtml(isEn ? `Add another (${newTierLabel})` : `Добавить ещё один (${newTierLabel})`)}
    </button>
  `;

  if (hasSameTier) {
    buttonsHtml += `
      <button type="button" class="pill-btn" id="conflictRemoveBtn">
        ${escapeHtml(isEn ? "Remove from cart" : "Убрать из корзины")}
      </button>
    `;
  }

  buttonsHtml += `
    <button type="button" class="pill-btn" data-close-modal="cartConflictModal">
      ${escapeHtml(t.cancelBtn || (isEn ? "Cancel" : "Отмена"))}
    </button>
  `;

  actionsEl.innerHTML = buttonsHtml;

  const refreshAfterAction = () => {
    saveCart();
    closeModal("cartConflictModal");
    const drawer = document.getElementById("beatDrawer");
    if (drawer && drawer.classList.contains("open") && Number(drawer.dataset.activeBeatId) === beat.id) {
      openBeatDrawer(beat.id, false);
    }
  };

  document.getElementById("conflictReplaceBtn")?.addEventListener("click", () => {
    STATE.cart = STATE.cart.filter((item) => item.beatId !== beat.id);
    STATE.cart.push({ beatId: beat.id, title: beat.title, tier: newTier, rubPrice });
    refreshAfterAction();
  });

  document.getElementById("conflictAddMoreBtn")?.addEventListener("click", () => {
    STATE.cart.push({ beatId: beat.id, title: beat.title, tier: newTier, rubPrice });
    refreshAfterAction();
  });

  document.getElementById("conflictRemoveBtn")?.addEventListener("click", () => {
    const idxToRemove = STATE.cart.findIndex((item) => item.beatId === beat.id && item.tier === newTier);
    if (idxToRemove !== -1) STATE.cart.splice(idxToRemove, 1);
    refreshAfterAction();
  });

  actionsEl.querySelector("[data-close-modal='cartConflictModal']")?.addEventListener("click", () => {
    closeModal("cartConflictModal");
  });

  openModal("cartConflictModal");
}

function removeFromCart(index) {
  STATE.cart.splice(index, 1);
  saveCart();
}

function saveCart() {
  localStorage.setItem("schuur_cart", JSON.stringify(STATE.cart));
  updateHeaderBadges();
  renderCart();
}

function applyPromoCode() {
  const t = getLangData();
  const input = document.getElementById("promoCodeInput");
  const msgEl = document.getElementById("promoStatusMsg");
  const code = input.value.trim().toUpperCase();
  if (!code) return;

  const promoEntry = STATE.promocodes[code];
  if (!promoEntry) {
    STATE.appliedPromo = null;
    msgEl.className = "promo-status-msg error";
    msgEl.textContent = t.promoInvalid || "Неверный или неактивный промокод";
    updateHeaderBadges();
    renderCart();
    return;
  }

  const discountPercent = typeof promoEntry === "object" ? Number(promoEntry.discount) : Number(promoEntry);
  const maxUses = typeof promoEntry === "object" && promoEntry.maxUses ? Number(promoEntry.maxUses) : Infinity;
  const usedCount = Number(STATE.promoUsageCounts[code] || 0);

  if (usedCount >= maxUses) {
    STATE.appliedPromo = null;
    msgEl.className = "promo-status-msg error";
    msgEl.textContent = t.promoLimitReached || "Лимит использований этого промокода исчерпан";
    updateHeaderBadges();
    renderCart();
    return;
  }

  STATE.appliedPromo = { code, percent: discountPercent };
  msgEl.className = "promo-status-msg success";
  msgEl.textContent = (t.promoApplied || "Промокод применён! Скидка {percent}%").replace("{percent}", discountPercent);
  updateHeaderBadges();
  renderCart();
}

function renderCart() {
  const t = getLangData();
  const listEl = document.getElementById("cartItemsList");
  const summaryEl = document.getElementById("cartSummaryBox");
  const promoBox = document.getElementById("promoCodeSection");
  const footerBtns = document.getElementById("cartFooterBtns");
  if (!listEl || !summaryEl || !footerBtns) return;

  if (STATE.cart.length === 0) {
    listEl.innerHTML = `
      <div class="empty-cart-state">
        <div class="empty-cart-circle">
          <img src="icons/empty-cart.png" alt="Пустая корзина" />
        </div>
        <div class="empty-cart-title">${escapeHtml(t.cartEmptyText || "Ваша корзина пуста")}</div>
        <div class="empty-cart-sub">${escapeHtml(t.cartEmptySub || "Выберите понравившийся бит в каталоге и добавьте нужную лицензию.")}</div>
      </div>
    `;
    promoBox.style.display = "none";
    summaryEl.style.display = "none";
    summaryEl.innerHTML = "";

    footerBtns.classList.add("centered");
    footerBtns.innerHTML = `
      <button class="pill-btn bordeaux" id="emptyCartGoCatalogBtn" type="button">
        ${escapeHtml(t.goToCatalogBtn || "Перейти в каталог")}
      </button>
    `;
    document.getElementById("emptyCartGoCatalogBtn")?.addEventListener("click", () => {
      closeModal("cartModal");
      document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
    });
    return;
  }

  promoBox.style.display = "block";
  summaryEl.style.display = "flex";
  footerBtns.classList.remove("centered");
  footerBtns.innerHTML = `
    <button class="pill-btn" id="clearCartBtn" type="button">${escapeHtml(t.clearBtn || "Очистить")}</button>
    <button class="pill-btn bordeaux" id="checkoutBtn" type="button">${escapeHtml(t.checkoutBtn || "Оплатить заказ")}</button>
  `;

  document.getElementById("clearCartBtn")?.addEventListener("click", () => {
    STATE.cart = [];
    STATE.appliedPromo = null;
    saveCart();
    const drawer = document.getElementById("beatDrawer");
    if (drawer && drawer.classList.contains("open") && drawer.dataset.activeBeatId) {
      openBeatDrawer(Number(drawer.dataset.activeBeatId), false);
    }
  });
  document.getElementById("checkoutBtn")?.addEventListener("click", handleCheckout);

  let subtotalRub = 0;
  listEl.innerHTML = STATE.cart
    .map((item, idx) => {
      subtotalRub += Number(item.rubPrice);
      const licName = (t.licenses && t.licenses[item.tier] && t.licenses[item.tier].name) || item.tier;
      return `
        <div class="cart-row">
          <div>
            <div style="font-weight: 700;">${escapeHtml(item.title)}</div>
            <div style="font-size: 12px; color: var(--text-sub);">${escapeHtml(licName)}</div>
          </div>
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-weight: 700; white-space: nowrap;">${escapeHtml(formatPrice(item.rubPrice))}</span>
            <button type="button" class="circle-icon-btn sm-close" data-remove-cart="${idx}" title="${escapeHtml(t.titleRemove || "Удалить")}">
              <img src="icons/close.png" alt="Remove" class="custom-icon" />
            </button>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-remove-cart]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      removeFromCart(Number(btn.dataset.removeCart));
      const drawer = document.getElementById("beatDrawer");
      if (drawer && drawer.classList.contains("open") && drawer.dataset.activeBeatId) {
        openBeatDrawer(Number(drawer.dataset.activeBeatId), false);
      }
    });
  });

  const discountPercent = STATE.appliedPromo ? STATE.appliedPromo.percent : 0;
  const discountLabel = STATE.appliedPromo
    ? (t.promoDiscountName || "Промокод {code} (-{percent}%)")
        .replace("{code}", STATE.appliedPromo.code)
        .replace("{percent}", discountPercent)
    : "";

  const discountRub = Math.round((subtotalRub * discountPercent) / 100);
  const finalRub = Math.max(0, subtotalRub - discountRub);

  summaryEl.innerHTML = `
    <div class="summary-line">
      <span>${escapeHtml(t.cartSubtotalLabel || "Сумма без скидки:")}</span>
      <span>${escapeHtml(formatPrice(subtotalRub))}</span>
    </div>
    ${
      discountPercent > 0
        ? `<div class="summary-line discount">
             <span>${escapeHtml(discountLabel)}</span>
             <span>-${escapeHtml(formatPrice(discountRub))}</span>
           </div>`
        : ""
    }
    <div class="summary-line total">
      <span>${escapeHtml(t.cartTotalLabel || "Итого к оплате:")}</span>
      <span>${escapeHtml(formatPrice(finalRub))}</span>
    </div>
  `;
}

function handleCheckout() {
  if (STATE.cart.length === 0) return;

  const subtotalRub = STATE.cart.reduce((sum, item) => sum + Number(item.rubPrice || 0), 0);
  const discountPercent = STATE.appliedPromo ? STATE.appliedPromo.percent : 0;
  const discountRub = Math.round((subtotalRub * discountPercent) / 100);
  const finalRub = Math.max(0, subtotalRub - discountRub);

  const pendingOrder = {
    items: STATE.cart,
    promoUsed: STATE.appliedPromo ? STATE.appliedPromo.code : null,
    discountPercent,
    subtotalFormatted: formatPrice(subtotalRub),
    totalFormatted: formatPrice(finalRub),
    paidAt: new Date().toLocaleString(STATE.lang === "en" ? "en-US" : "ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    })
  };
  sessionStorage.setItem("schuur_pending_order", JSON.stringify(pendingOrder));

  window.location.href = CONFIG.robokassa.merchantLogin ? "success.html" : "success.html?demo_pay=1";
}

function updateRangeVisuals(rangeEl) {
  if (!rangeEl) return;
  const min = Number(rangeEl.min) || 0;
  const max = Number(rangeEl.max) || 100;
  const val = Number(rangeEl.value) || 0;
  const percent = max > min ? ((val - min) / (max - min)) * 100 : 0;
  rangeEl.style.setProperty("--val", `${percent}%`);
}

function attachSpotifyRangeHover(rangeEl, onHoverRatio) {
  if (!rangeEl) return;
  updateRangeVisuals(rangeEl);

  rangeEl.addEventListener("mousemove", (e) => {
    const rect = rangeEl.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    rangeEl.style.setProperty("--hover-val", `${ratio * 100}%`);
    if (typeof onHoverRatio === "function") onHoverRatio(ratio);
  });

  rangeEl.addEventListener("mouseleave", () => {
    rangeEl.style.setProperty("--hover-val", "0%");
  });

  rangeEl.addEventListener("input", () => updateRangeVisuals(rangeEl));
}

function initAudioPlayer() {
  const audio = document.getElementById("mainAudio");
  const seekBar = document.getElementById("spSeekBar");
  const volBar = document.getElementById("spVolumeBar");
  const hoverTimeEl = document.getElementById("spHoverTime");
  if (!audio || !seekBar || !volBar) return;

  audio.volume = Number(volBar.value) || 0.85;
  STATE.lastVolumeBeforeMute = audio.volume;

  attachSpotifyRangeHover(seekBar, (ratio) => {
    if (!hoverTimeEl) return;
    hoverTimeEl.style.left = `${ratio * 100}%`;
    const previewSec = Number.isFinite(audio.duration) ? ratio * audio.duration : 0;
    hoverTimeEl.textContent = formatTime(previewSec);
  });
  attachSpotifyRangeHover(volBar);

  audio.addEventListener("timeupdate", () => {
    if (!audio.duration) return;
    seekBar.value = (audio.currentTime / audio.duration) * 100;
    updateRangeVisuals(seekBar);
    document.getElementById("spCurrentTime").textContent = formatTime(audio.currentTime);
    document.getElementById("spDuration").textContent = formatTime(audio.duration);
  });

  audio.addEventListener("ended", () => {
    if (STATE.isRepeat) {
      audio.currentTime = 0;
      audio.play();
    } else {
      playNextTrack();
    }
  });

  seekBar.addEventListener("input", () => {
    if (!audio.duration) return;
    audio.currentTime = (Number(seekBar.value) / 100) * audio.duration;
    updateRangeVisuals(seekBar);
  });

  volBar.addEventListener("input", () => {
    const v = Number(volBar.value);
    audio.volume = v;
    audio.muted = v === 0;
    if (v > 0) STATE.lastVolumeBeforeMute = v;
    updateRangeVisuals(volBar);
    syncVolumeIcon();
  });
}

function togglePlayBeat(beatId) {
  const id = Number(beatId);
  const beat = STATE.beats.find((b) => b.id === id);
  if (!beat) return;

  const audio = document.getElementById("mainAudio");

  if (STATE.currentBeatId === id) {
    if (audio.paused) {
      audio.play();
      STATE.isPlaying = true;
    } else {
      audio.pause();
      STATE.isPlaying = false;
    }
  } else {
    STATE.currentBeatId = id;
    audio.src = beat.audio;
    audio.play();
    STATE.isPlaying = true;
    recordRecentlyPlayed(id);

    const playerEl = document.getElementById("spotifyPlayer");
    playerEl.style.display = "grid";
    document.body.classList.add("player-visible");

    const coverEl = document.getElementById("spCover");
    coverEl.dataset.fallbackTried = "";
    coverEl.onload = () => setBlurBackground("spBgBlur", coverEl.src);
    coverEl.src = beat.cover;
    setBlurBackground("spBgBlur", beat.cover);

    document.getElementById("spTitle").textContent = beat.title;
    const sub = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key].filter(Boolean).join(" • ");
    document.getElementById("spSub").textContent = sub;
    syncPlayerHeart();

    const drawer = document.getElementById("beatDrawer");
    if (drawer && drawer.classList.contains("open")) {
      openBeatDrawer(id, false);
    }
  }

  syncPlayIconsEverywhere();
  const drawer = document.getElementById("beatDrawer");
  if (drawer && Number(drawer.dataset.activeBeatId) === id) {
    syncBeatDrawerControls(id);
  }
}

function playNextTrack() {
  const audio = document.getElementById("mainAudio");
  if (STATE.isRepeat && STATE.currentBeatId) {
    audio.currentTime = 0;
    audio.play();
    STATE.isPlaying = true;
    syncPlayIconsEverywhere();
    return;
  }

  if (!STATE.queue.length) return;
  if (STATE.isShuffle && STATE.queue.length > 1) {
    const others = STATE.queue.filter((id) => id !== STATE.currentBeatId);
    const randomId = others[Math.floor(Math.random() * others.length)];
    togglePlayBeat(randomId);
    return;
  }
  const idx = STATE.queue.indexOf(STATE.currentBeatId);
  const nextIdx = idx === -1 || idx + 1 >= STATE.queue.length ? 0 : idx + 1;
  togglePlayBeat(STATE.queue[nextIdx]);
}

function playPrevTrack() {
  const audio = document.getElementById("mainAudio");
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  if (!STATE.queue.length) return;
  const idx = STATE.queue.indexOf(STATE.currentBeatId);
  const prevIdx = idx <= 0 ? STATE.queue.length - 1 : idx - 1;
  togglePlayBeat(STATE.queue[prevIdx]);
}

function syncPlayIconsEverywhere() {
  const mainPlayIcon = document.getElementById("spPlayPauseIcon");
  if (mainPlayIcon) mainPlayIcon.src = STATE.isPlaying ? "icons/pause.png" : "icons/play.png";

  document.querySelectorAll("[data-action='play-pause']").forEach((btn) => {
    const bId = Number(btn.dataset.beatId);
    const isThisPlaying = bId === STATE.currentBeatId && STATE.isPlaying;
    const iconImg = btn.querySelector(".custom-icon");
    if (iconImg) {
      iconImg.src = isThisPlaying ? "icons/pause.png" : "icons/play.png";
    }
    if (
      btn.classList.contains("row-cover") ||
      btn.classList.contains("nb-cover") ||
      btn.classList.contains("fav-item-cover") ||
      btn.classList.contains("sim-beat-cover")
    ) {
      btn.classList.toggle("playing", isThisPlaying);
    }
    const popCard = btn.closest(".pop-card, .cat-grid-card");
    if (popCard) popCard.classList.toggle("playing", isThisPlaying);
  });
}

function syncPlayerHeart() {
  if (!STATE.currentBeatId) return;
  const isFav = STATE.favorites.includes(STATE.currentBeatId);
  ["spHeartIcon", "spMobileHeartIcon"].forEach((iconId) => {
    const heartImg = document.getElementById(iconId);
    if (heartImg) {
      heartImg.src = isFav ? "icons/heart-active.png" : "icons/heart.png";
      heartImg.classList.toggle("heart-is-active", isFav);
    }
  });
}

function syncVolumeIcon() {
  const audio = document.getElementById("mainAudio");
  const icon = document.getElementById("spVolumeIcon");
  if (!icon) return;
  icon.src = audio.muted || audio.volume === 0 ? "icons/mute.png" : "icons/volume.png";
}

function formatTime(sec) {
  if (!Number.isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function initBpmBoundsFromBeats() {
  const bpms = STATE.beats.map((b) => Number(b.bpm)).filter((v) => v > 0);
  const minVal = bpms.length ? Math.min(60, Math.min(...bpms)) : 60;
  const maxVal = bpms.length ? Math.max(220, Math.max(...bpms)) : 220;

  CONFIG.bpmBounds.min = minVal;
  CONFIG.bpmBounds.max = maxVal;
  STATE.bpmMin = minVal;
  STATE.bpmMax = maxVal;

  ["bpmMinRange", "bpmMaxRange", "bpmMinInput", "bpmMaxInput"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.min = minVal;
    el.max = maxVal;
  });

  syncBpmSliderUI();
}

function syncBpmSliderUI() {
  const minRange = document.getElementById("bpmMinRange");
  const maxRange = document.getElementById("bpmMaxRange");
  const minInput = document.getElementById("bpmMinInput");
  const maxInput = document.getElementById("bpmMaxInput");
  const fill = document.getElementById("bpmDualRangeFill");
  const readout = document.getElementById("bpmRangeReadout");

  if (minRange) minRange.value = STATE.bpmMin;
  if (maxRange) maxRange.value = STATE.bpmMax;
  if (minInput) minInput.value = STATE.bpmMin;
  if (maxInput) maxInput.value = STATE.bpmMax;
  if (readout) readout.textContent = `${STATE.bpmMin} – ${STATE.bpmMax}`;

  if (fill) {
    const total = CONFIG.bpmBounds.max - CONFIG.bpmBounds.min || 1;
    const leftPct = ((STATE.bpmMin - CONFIG.bpmBounds.min) / total) * 100;
    const rightPct = 100 - ((STATE.bpmMax - CONFIG.bpmBounds.min) / total) * 100;
    fill.style.left = `${Math.max(0, leftPct)}%`;
    fill.style.right = `${Math.max(0, rightPct)}%`;
  }
}

function initDurationBounds() {
  STATE.durMin = CONFIG.durationBounds.min;
  STATE.durMax = CONFIG.durationBounds.max;
  syncDurationSliderUI();
}

function syncDurationSliderUI() {
  const minRange = document.getElementById("durMinRange");
  const maxRange = document.getElementById("durMaxRange");
  const fill = document.getElementById("durDualRangeFill");
  const readout = document.getElementById("durRangeReadout");

  if (minRange) minRange.value = STATE.durMin;
  if (maxRange) maxRange.value = STATE.durMax;
  if (readout) readout.textContent = `${formatTime(STATE.durMin)} – ${formatTime(STATE.durMax)}`;

  if (fill) {
    const total = CONFIG.durationBounds.max - CONFIG.durationBounds.min || 1;
    const leftPct = ((STATE.durMin - CONFIG.durationBounds.min) / total) * 100;
    const rightPct = 100 - ((STATE.durMax - CONFIG.durationBounds.min) / total) * 100;
    fill.style.left = `${Math.max(0, leftPct)}%`;
    fill.style.right = `${Math.max(0, rightPct)}%`;
  }
}

function populateFilterDropdowns() {
  const genreSel = document.getElementById("genreFilter");
  const typeSel = document.getElementById("typeFilter");
  const keySel = document.getElementById("keyFilter");
  if (!genreSel || !keySel) return;

  const genres = [...new Set(STATE.beats.map((b) => b.genre).filter(Boolean))].sort();
  const types = [...new Set(STATE.beats.flatMap((b) => b.types || []).filter(Boolean))].sort();
  const keys = [...new Set(STATE.beats.map((b) => b.key).filter(Boolean))].sort();

  genres.forEach((g) => {
    const opt = document.createElement("option");
    opt.value = g;
    opt.textContent = g;
    genreSel.appendChild(opt);
  });

  if (typeSel) {
    types.forEach((tp) => {
      const opt = document.createElement("option");
      opt.value = tp;
      opt.textContent = `${tp} Type`;
      typeSel.appendChild(opt);
    });
  }

  keys.forEach((k) => {
    const opt = document.createElement("option");
    opt.value = k;
    opt.textContent = k;
    keySel.appendChild(opt);
  });
}

function resetAllFilters() {
  syncSearchInputs("");
  STATE.sortBy = "newest";
  STATE.selectedGenre = "";
  STATE.selectedType = "";
  STATE.selectedKey = "";
  STATE.bpmMin = CONFIG.bpmBounds.min;
  STATE.bpmMax = CONFIG.bpmBounds.max;
  STATE.durMin = CONFIG.durationBounds.min;
  STATE.durMax = CONFIG.durationBounds.max;
  STATE.currentPage = 1;

  const sortSel = document.getElementById("sortFilter");
  if (sortSel) sortSel.value = "newest";
  const gSel = document.getElementById("genreFilter");
  if (gSel) gSel.value = "";
  const tSel = document.getElementById("typeFilter");
  if (tSel) tSel.value = "";
  const kSel = document.getElementById("keyFilter");
  if (kSel) kSel.value = "";

  syncBpmSliderUI();
  syncDurationSliderUI();
  updateHeaderBadges();
  renderAllSections();
}

function scrollToLicensesSection() {
  closeBeatDrawer();
  closeFavoritesDrawer();
  document.getElementById("licensesSection")?.scrollIntoView({ behavior: "smooth" });
}

function initEventListeners() {
  initCarouselTransitions();

  document.getElementById("logoBtn")?.addEventListener("click", () => {
    resetAllFilters();
    closeBeatDrawer();
    closeFavoritesDrawer();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.getElementById("navLicensesBtn")?.addEventListener("click", scrollToLicensesSection);
  document.getElementById("scrollLicensesBtn")?.addEventListener("click", scrollToLicensesSection);
  document.getElementById("bmScrollLicensesBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    scrollToLicensesSection();
  });

  document.getElementById("navCatalogBtn")?.addEventListener("click", () => {
    document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("navFaqBtn")?.addEventListener("click", () => {
    document.getElementById("faqSection")?.scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("toggleCompareTableBtn")?.addEventListener("click", () => {
    const wrap = document.getElementById("showcaseCompareWrap");
    const chev = document.getElementById("compareChevron");
    if (!wrap) return;
    const isHidden = wrap.style.display === "none";
    wrap.style.display = isHidden ? "block" : "none";
    chev?.classList.toggle("open", isHidden);
  });

  // Компактный поиск в шапке Spotify
  const siteHeader = document.getElementById("siteHeader");
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");

  document.getElementById("compactSearchOpenBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    siteHeader?.classList.add("search-expanded");
    searchInput?.focus();
  });

  document.getElementById("compactSearchCloseBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    siteHeader?.classList.remove("search-expanded");
  });

  searchInput?.addEventListener("input", () => {
    syncSearchInputs(searchInput.value.trim());
    STATE.currentPage = 1;
    renderAllSections();
  });

  clearSearchBtn?.addEventListener("click", () => {
    syncSearchInputs("");
    STATE.currentPage = 1;
    renderAllSections();
  });

  // Панель случайных тегов, мини-поиск и переключатель вида над каталогом
  document.getElementById("refreshRandomTagsBtn")?.addEventListener("click", () => {
    refreshRandomTagsPool(true);
  });

  const catMiniBox = document.getElementById("catalogMiniSearchBox");
  const catMiniInput = document.getElementById("catalogMiniSearchInput");
  const catMiniClear = document.getElementById("catalogMiniClearBtn");

  document.getElementById("catalogMiniSearchBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const expanded = catMiniBox?.classList.toggle("expanded");
    if (expanded) {
      catMiniInput?.focus();
    } else {
      syncSearchInputs("");
      STATE.currentPage = 1;
      renderAllSections();
    }
  });

  catMiniInput?.addEventListener("input", () => {
    syncSearchInputs(catMiniInput.value.trim());
    STATE.currentPage = 1;
    renderAllSections();
  });

  catMiniClear?.addEventListener("click", (e) => {
    e.stopPropagation();
    syncSearchInputs("");
    STATE.currentPage = 1;
    renderAllSections();
    catMiniInput?.focus();
  });

  document.querySelectorAll("[data-cat-layout]").forEach((btn) => {
    btn.addEventListener("click", () => {
      STATE.catalogLayout = btn.dataset.catLayout;
      localStorage.setItem("schuur_cat_layout", STATE.catalogLayout);
      STATE.currentPage = 1;
      renderFilteredAllBeats();
      syncPlayIconsEverywhere();
      requestAnimationFrame(fitHashtagsSingleLine);
    });
  });

  document.getElementById("openCartBtn")?.addEventListener("click", () => {
    toggleModal("cartModal", renderCart);
  });
  document.getElementById("toggleFavDrawerBtn")?.addEventListener("click", () => {
    toggleFavoritesDrawer();
  });
  document.getElementById("closeFavDrawerBtn")?.addEventListener("click", closeFavoritesDrawer);

  document.getElementById("clearRecentPlayedBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    STATE.recentPlayed = [];
    localStorage.setItem("schuur_recent_beats", "[]");
    renderRecentlyPlayed();
  });

  const favMiniSearchBox = document.getElementById("favMiniSearchBox");
  const favSearchToggleBtn = document.getElementById("favSearchToggleBtn");
  const favSearchInput = document.getElementById("favSearchInput");
  const favSearchClearBtn = document.getElementById("favSearchClearBtn");

  favSearchToggleBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isExpanded = favMiniSearchBox?.classList.toggle("expanded");
    if (isExpanded) {
      favSearchInput?.focus();
    } else if (favSearchInput) {
      favSearchInput.value = "";
      STATE.favSearchQuery = "";
      if (favSearchClearBtn) favSearchClearBtn.style.display = "none";
      renderFavoritesDrawer();
    }
  });

  favSearchInput?.addEventListener("input", () => {
    STATE.favSearchQuery = favSearchInput.value.trim();
    if (favSearchClearBtn) favSearchClearBtn.style.display = STATE.favSearchQuery ? "flex" : "none";
    renderFavoritesDrawer();
  });

  favSearchClearBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (favSearchInput) favSearchInput.value = "";
    STATE.favSearchQuery = "";
    favSearchClearBtn.style.display = "none";
    renderFavoritesDrawer();
    favSearchInput?.focus();
  });

  const favViewTriggerBtn = document.getElementById("favViewTriggerBtn");
  const favViewMenu = document.getElementById("favViewMenu");
  favViewTriggerBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    favViewMenu?.classList.toggle("open");
  });

  document.querySelectorAll("[data-fav-sort]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      STATE.favSortBy = btn.dataset.favSort;
      localStorage.setItem("schuur_fav_sort", STATE.favSortBy);
      favViewMenu?.classList.remove("open");
      renderFavoritesDrawer();
    });
  });

  document.querySelectorAll("[data-fav-layout]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      STATE.favLayout = btn.dataset.favLayout;
      localStorage.setItem("schuur_fav_layout", STATE.favLayout);
      renderFavoritesDrawer();
    });
  });

  document.querySelector(".fav-drawer-scroll")?.addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;
    e.stopPropagation();
    const action = actionBtn.dataset.action;
    const beatId = Number(actionBtn.dataset.beatId);

    if (action === "play-pause") togglePlayBeat(beatId);
    else if (action === "toggle-fav") toggleFavorite(beatId);
    else if (action === "open-info") openBeatDrawer(beatId, true);
  });

  document.getElementById("similarBeatsList")?.addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;
    e.stopPropagation();
    const action = actionBtn.dataset.action;
    const beatId = Number(actionBtn.dataset.beatId);

    if (action === "play-pause") togglePlayBeat(beatId);
    else if (action === "open-info") openBeatDrawer(beatId, false);
  });

  const langMenuBtn = document.getElementById("openLangMenuBtn");
  const langDropdownMenu = document.getElementById("langDropdownMenu");
  langMenuBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    langDropdownMenu?.classList.toggle("open");
  });

  document.addEventListener("click", (e) => {
    const tagBtn = e.target.closest("[data-tag-search]");
    if (tagBtn) {
      e.stopPropagation();
      searchByHashtag(tagBtn.dataset.tagSearch);
      return;
    }

    const typeBtn = e.target.closest("[data-type-search]");
    if (typeBtn) {
      e.stopPropagation();
      searchByArtistType(typeBtn.dataset.typeSearch);
      return;
    }

    if (!e.target.closest("#langDropdownWrap")) {
      langDropdownMenu?.classList.remove("open");
    }

    if (!e.target.closest("#favViewDropdownWrap")) {
      favViewMenu?.classList.remove("open");
    }

    if (!document.body.contains(e.target)) return;

    const isInteractiveTarget =
      e.target.closest("button") ||
      e.target.closest("a") ||
      e.target.closest("input") ||
      e.target.closest("select") ||
      e.target.closest("[data-action]") ||
      e.target.closest(".pop-arrow") ||
      e.target.closest(".car-arrow") ||
      e.target.closest(".car-dot") ||
      e.target.closest(".faq-item") ||
      e.target.closest("#spotifyPlayer") ||
      e.target.closest(".modal-backdrop");

    const drawer = document.getElementById("beatDrawer");
    if (drawer && drawer.classList.contains("open")) {
      const clickedInsideDrawer = e.target.closest("#beatDrawer");
      if (!clickedInsideDrawer && !isInteractiveTarget) {
        closeBeatDrawer();
      }
    }

    const favDrawer = document.getElementById("favDrawer");
    if (favDrawer && favDrawer.classList.contains("open")) {
      const clickedInsideFavDrawer = e.target.closest("#favDrawer");
      if (!clickedInsideFavDrawer && !isInteractiveTarget) {
        closeFavoritesDrawer();
      }
    }
  });

  document.getElementById("carPrevBtn")?.addEventListener("click", () => {
    if (STATE.isCarouselMoving) return;
    moveCarouselTo(STATE.carouselIndex - 1, true);
    startCarouselAutoplay();
  });
  document.getElementById("carNextBtn")?.addEventListener("click", () => {
    if (STATE.isCarouselMoving) return;
    moveCarouselTo(STATE.carouselIndex + 1, true);
    startCarouselAutoplay();
  });

  const popScroller = document.getElementById("popularScroller");
  document.getElementById("popPrevBtn")?.addEventListener("click", () => {
    popScroller?.scrollBy({ left: -480, behavior: "smooth" });
  });
  document.getElementById("popNextBtn")?.addEventListener("click", () => {
    popScroller?.scrollBy({ left: 480, behavior: "smooth" });
  });
  popScroller?.addEventListener("scroll", updatePopularArrowsVisibility);

  document.getElementById("sortFilter")?.addEventListener("change", (e) => {
    STATE.sortBy = e.target.value;
    STATE.currentPage = 1;
    renderAllSections();
  });
  document.getElementById("genreFilter")?.addEventListener("change", (e) => {
    STATE.selectedGenre = e.target.value;
    STATE.currentPage = 1;
    renderAllSections();
  });
  document.getElementById("typeFilter")?.addEventListener("change", (e) => {
    STATE.selectedType = e.target.value;
    STATE.currentPage = 1;
    renderAllSections();
  });
  document.getElementById("keyFilter")?.addEventListener("change", (e) => {
    STATE.selectedKey = e.target.value;
    STATE.currentPage = 1;
    renderAllSections();
  });

  // Двойной ползунок BPM
  const bpmMinRange = document.getElementById("bpmMinRange");
  const bpmMaxRange = document.getElementById("bpmMaxRange");
  const bpmMinInput = document.getElementById("bpmMinInput");
  const bpmMaxInput = document.getElementById("bpmMaxInput");

  bpmMinRange?.addEventListener("input", () => {
    const val = Math.min(Number(bpmMinRange.value), STATE.bpmMax);
    STATE.bpmMin = val;
    STATE.currentPage = 1;
    syncBpmSliderUI();
    renderAllSections();
  });

  bpmMaxRange?.addEventListener("input", () => {
    const val = Math.max(Number(bpmMaxRange.value), STATE.bpmMin);
    STATE.bpmMax = val;
    STATE.currentPage = 1;
    syncBpmSliderUI();
    renderAllSections();
  });

  bpmMinInput?.addEventListener("change", () => {
    let val = Number(bpmMinInput.value) || CONFIG.bpmBounds.min;
    val = Math.max(CONFIG.bpmBounds.min, Math.min(val, STATE.bpmMax));
    STATE.bpmMin = val;
    STATE.currentPage = 1;
    syncBpmSliderUI();
    renderAllSections();
  });

  bpmMaxInput?.addEventListener("change", () => {
    let val = Number(bpmMaxInput.value) || CONFIG.bpmBounds.max;
    val = Math.min(CONFIG.bpmBounds.max, Math.max(val, STATE.bpmMin));
    STATE.bpmMax = val;
    STATE.currentPage = 1;
    syncBpmSliderUI();
    renderAllSections();
  });

  // Двойной ползунок длительности трека (Duration)
  const durMinRange = document.getElementById("durMinRange");
  const durMaxRange = document.getElementById("durMaxRange");

  durMinRange?.addEventListener("input", () => {
    const val = Math.min(Number(durMinRange.value), STATE.durMax);
    STATE.durMin = val;
    STATE.currentPage = 1;
    syncDurationSliderUI();
    renderAllSections();
  });

  durMaxRange?.addEventListener("input", () => {
    const val = Math.max(Number(durMaxRange.value), STATE.durMin);
    STATE.durMax = val;
    STATE.currentPage = 1;
    syncDurationSliderUI();
    renderAllSections();
  });
  document.getElementById("randomBeatBtn")?.addEventListener("click", playRandomBeatFromCatalog);
  document.getElementById("resetFiltersBtn")?.addEventListener("click", resetAllFilters);

  document.querySelector(".main-wrap")?.addEventListener("click", (e) => {
    if (e.target.closest("[data-tag-search]") || e.target.closest("[data-type-search]")) return;
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;

    e.stopPropagation();
    const action = actionBtn.dataset.action;
    const beatId = Number(actionBtn.dataset.beatId);

    if (action === "play-pause") togglePlayBeat(beatId);
    else if (action === "toggle-fav") toggleFavorite(beatId);
    else if (action === "download-demo") openDemoDownloadModal(beatId);
    else if (action === "open-info") openBeatDrawer(beatId, true);
  });

  document.getElementById("closeBeatDrawerBtn")?.addEventListener("click", closeBeatDrawer);
  document.getElementById("bmShareBtn")?.addEventListener("click", () => {
    const id = Number(document.getElementById("beatDrawer").dataset.activeBeatId);
    if (id) shareCurrentBeat(id);
  });
  document.getElementById("bmPlayBtn")?.addEventListener("click", () => {
    const id = Number(document.getElementById("beatDrawer").dataset.activeBeatId);
    if (id) togglePlayBeat(id);
  });
  document.getElementById("bmDemoBtn")?.addEventListener("click", () => {
    const id = Number(document.getElementById("beatDrawer").dataset.activeBeatId);
    if (id) openDemoDownloadModal(id);
  });
  document.getElementById("bmFavBtn")?.addEventListener("click", () => {
    const id = Number(document.getElementById("beatDrawer").dataset.activeBeatId);
    if (id) toggleFavorite(id);
  });

  document.getElementById("demoAgreeCheck")?.addEventListener("change", (e) => {
    document.getElementById("demoDownloadLink")?.classList.toggle("disabled-link", !e.target.checked);
  });

  document.getElementById("applyPromoBtn")?.addEventListener("click", applyPromoCode);

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  document.getElementById("footerHomeLink")?.addEventListener("click", () => {
    resetAllFilters();
    closeBeatDrawer();
    closeFavoritesDrawer();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  document.getElementById("footerFavLink")?.addEventListener("click", () => {
    openFavoritesDrawer();
  });
  document.getElementById("footerCartLink")?.addEventListener("click", () => {
    toggleModal("cartModal", renderCart);
  });
  document.getElementById("footerPriceLink")?.addEventListener("click", scrollToLicensesSection);

  document.querySelectorAll("[data-open-doc]").forEach((link) => {
    link.addEventListener("click", () => openDocumentModal(link.dataset.openDoc));
  });

  document.getElementById("spPlayPauseBtn")?.addEventListener("click", () => {
    if (STATE.currentBeatId) togglePlayBeat(STATE.currentBeatId);
  });
  document.getElementById("spNextBtn")?.addEventListener("click", playNextTrack);
  document.getElementById("spPrevBtn")?.addEventListener("click", playPrevTrack);
  document.getElementById("spShuffleBtn")?.addEventListener("click", (e) => {
    STATE.isShuffle = !STATE.isShuffle;
    e.currentTarget.classList.toggle("active", STATE.isShuffle);
  });
  document.getElementById("spRepeatBtn")?.addEventListener("click", (e) => {
    STATE.isRepeat = !STATE.isRepeat;
    e.currentTarget.classList.toggle("active", STATE.isRepeat);
  });
  document.getElementById("spHeartBtn")?.addEventListener("click", () => {
    if (STATE.currentBeatId) toggleFavorite(STATE.currentBeatId);
  });
  document.getElementById("spMobileHeartBtn")?.addEventListener("click", () => {
    if (STATE.currentBeatId) toggleFavorite(STATE.currentBeatId);
  });
  document.getElementById("spTitle")?.addEventListener("click", () => {
    if (STATE.currentBeatId) openBeatDrawer(STATE.currentBeatId, true);
  });
  document.getElementById("spInfoBtn")?.addEventListener("click", () => {
    if (STATE.currentBeatId) openBeatDrawer(STATE.currentBeatId, true);
  });

  document.getElementById("spMuteBtn")?.addEventListener("click", () => {
    const audio = document.getElementById("mainAudio");
    const volBar = document.getElementById("spVolumeBar");
    if (!audio || !volBar) return;

    if (!audio.muted && audio.volume > 0) {
      STATE.lastVolumeBeforeMute = audio.volume;
      audio.muted = true;
      volBar.value = 0;
    } else {
      audio.muted = false;
      const restoreVol = STATE.lastVolumeBeforeMute > 0 ? STATE.lastVolumeBeforeMute : 0.85;
      audio.volume = restoreVol;
      volBar.value = restoreVol;
    }

    updateRangeVisuals(volBar);
    syncVolumeIcon();
  });
}
