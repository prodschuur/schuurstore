const CONFIG = {
  defaultPrices: {
    MP3: 500,
    WAV: 2000,
    TRACKOUT: 4000,
    EXCLUSIVE: 10000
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
  favSearchQuery: "",
  favSortBy: localStorage.getItem("schuur_fav_sort") || "recent",
  favLayout: localStorage.getItem("schuur_fav_layout") || "list",
  cart: JSON.parse(localStorage.getItem("schuur_cart") || "[]"),
  promoUsageCounts: JSON.parse(localStorage.getItem("schuur_promo_uses") || "{}"),
  appliedPromo: null,
  searchQuery: "",
  sortBy: "newest",
  selectedGenre: "",
  selectedKey: "",
  selectedBpm: "",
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
document.addEventListener("DOMContentLoaded", async () => {
  try {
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

    STATE.beats = STATE.beats.map((beat) => ({
      ...beat,
      id: Number(beat.id),
      bpm: Number(beat.bpm) || 0,
      hashtags: Array.isArray(beat.hashtags) ? beat.hashtags : []
    }));

    preloadBannerImages();
    initEventListeners();
    initVoiceSearch();
    populateFilterDropdowns();
    applyLanguage(STATE.lang);
    updateHeaderBadges();
    renderFavoritesDrawer();
    initAudioPlayer();

    const params = new URLSearchParams(window.location.search);
    const sharedBeatId = Number(params.get("beat"));
    if (sharedBeatId && STATE.beats.some((b) => b.id === sharedBeatId)) {
      openBeatDrawer(sharedBeatId, false);
    }
  } catch (error) {
    console.error("Ошибка загрузки каталога:", error);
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
      searchInput.value = text;
      STATE.searchQuery = text;
      STATE.currentPage = 1;
      if (clearBtn) clearBtn.style.display = "flex";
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
            : "Ошибка сети распознавания речи (проверьте интернет или VPN)";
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
  renderAllSections();
  renderFaqSection();
  renderFavoritesDrawer();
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
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
    const isMobileNow = window.innerWidth <= 768;
    if (isMobileNow !== lastIsMobile) {
      lastIsMobile = isMobileNow;
      renderAllSections();
    }
  });
}

function renderAllSections() {
  renderNewBeats();
  renderPopularBeats();
  renderFilteredAllBeats();
  syncPlayIconsEverywhere();
}

function renderHashtagButtons(hashtags, limit = 8) {
  return hashtags
    .slice(0, limit)
    .map((tag) => {
      const cleanTag = String(tag).toLowerCase();
      return `<button type="button" class="hash-pill" data-tag-search="${escapeHtml(cleanTag)}">#${escapeHtml(cleanTag)}</button>`;
    })
    .join("");
}

function renderNewBeats() {
  const section = document.getElementById("newBeatsSection");
  const grid = document.getElementById("newBeatsGrid");
  if (!section || !grid) return;

  if (STATE.searchQuery || STATE.selectedGenre || STATE.selectedKey || STATE.selectedBpm) {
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
  const tagsHtml = renderHashtagButtons(beat.hashtags, 5);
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

  if (STATE.searchQuery || STATE.selectedGenre || STATE.selectedKey || STATE.selectedBpm) {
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

      const tagsHtml = renderHashtagButtons(beat.hashtags, 6);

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

          <button type="button" class="pop-info-btn" data-action="open-info" data-beat-id="${beat.id}">
            ${escapeHtml(t.btnOpenBeatInfo || "Открыть инфу о бите →")}
          </button>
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

  const filtered = STATE.beats.filter((beat) => {
    if (STATE.selectedGenre && beat.genre !== STATE.selectedGenre) return false;
    if (STATE.selectedKey && beat.key !== STATE.selectedKey) return false;
    if (STATE.selectedBpm && Number(beat.bpm) !== Number(STATE.selectedBpm)) return false;

    if (STATE.searchQuery) {
      const q = STATE.searchQuery.toLowerCase().replace(/^#/, "");
      const inTitle = beat.title.toLowerCase().includes(q);
      const inGenre = (beat.genre || "").toLowerCase().includes(q);
      const inTags = beat.hashtags.some((tag) => String(tag).toLowerCase().includes(q));
      if (!inTitle && !inGenre && !inTags) return false;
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
    grid.innerHTML = `<div style="color: var(--text-sub); padding: 16px 0; text-align: center; grid-column: 1 / -1;">${escapeHtml(emptyText)}</div>`;
    if (pagBar) pagBar.innerHTML = "";
    return;
  }

  const perPage = window.innerWidth <= 768 ? 6 : 20;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  if (STATE.currentPage > totalPages) STATE.currentPage = totalPages;
  if (STATE.currentPage < 1) STATE.currentPage = 1;

  const startIdx = (STATE.currentPage - 1) * perPage;
  const pageItems = filtered.slice(startIdx, startIdx + perPage);

  grid.innerHTML = pageItems.map((beat) => createStandardTrackRowHtml(beat)).join("");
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
      document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
    });
  });
}

function createStandardTrackRowHtml(beat) {
  const t = getLangData();
  const isFav = STATE.favorites.includes(beat.id);
  const isCurrentPlaying = STATE.currentBeatId === beat.id && STATE.isPlaying;
  const metaParts = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key, beat.detune].filter(Boolean);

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

        <div style="min-width: 0; flex: 1;">
          <div class="row-title">${escapeHtml(beat.title)}</div>
          <div class="row-sub">${escapeHtml(metaParts.join(" • "))}</div>
        </div>
      </div>

      <div class="row-actions">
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
}

function searchByHashtag(tagText) {
  const searchInp = document.getElementById("searchInput");
  const clearBtn = document.getElementById("clearSearchBtn");
  const clean = String(tagText).replace(/^#/, "").trim();

  STATE.searchQuery = clean;
  STATE.currentPage = 1;
  if (searchInp) searchInp.value = `#${clean}`;
  if (clearBtn) clearBtn.style.display = clean ? "flex" : "none";

  renderAllSections();
  document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
}

function openFavoritesDrawer() {
  const drawer = document.getElementById("favDrawer");
  if (!drawer) return;
  if (window.innerWidth <= 1180) {
    closeBeatDrawer();
  }
  renderFavoritesDrawer();
  drawer.classList.add("open");
  document.body.classList.add("fav-drawer-open");
  updateHeaderBadges();
  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
  }, 300);
}

function closeFavoritesDrawer() {
  const drawer = document.getElementById("favDrawer");
  if (!drawer || !drawer.classList.contains("open")) return;
  drawer.classList.remove("open");
  document.body.classList.remove("fav-drawer-open");
  updateHeaderBadges();
  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
  }, 300);
}

function toggleFavoritesDrawer() {
  const drawer = document.getElementById("favDrawer");
  if (!drawer) return;
  if (drawer.classList.contains("open")) {
    closeFavoritesDrawer();
  } else {
    openFavoritesDrawer();
  }
}

function renderFavoritesDrawer() {
  const listEl = document.getElementById("favDrawerList");
  const countBadge = document.getElementById("favDrawerTotalCount");
  const sortLabelEl = document.getElementById("favCurrentSortLabel");
  if (!listEl) return;

  const t = getLangData();
  if (countBadge) countBadge.textContent = STATE.favorites.length;

  listEl.className = `fav-drawer-body layout-${STATE.favLayout}`;

  document.querySelectorAll("[data-fav-layout]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.favLayout === STATE.favLayout);
  });

  const sortMap = {
    recent: t.favSortRecent || "Недавние",
    oldest: t.favSortOldest || "Недавно добавленные",
    alpha: t.favSortAlpha || "По алфавиту",
    bpm: t.favSortBpm || "По BPM"
  };
  if (sortLabelEl) sortLabelEl.textContent = sortMap[STATE.favSortBy] || sortMap.recent;

  document.querySelectorAll("[data-fav-sort]").forEach((btn) => {
    btn.classList.toggle("selected", btn.dataset.favSort === STATE.favSortBy);
  });

  let favBeats = STATE.favorites
    .map((id) => STATE.beats.find((b) => b.id === Number(id)))
    .filter(Boolean);

  if (STATE.favSearchQuery) {
    const q = STATE.favSearchQuery.toLowerCase().replace(/^#/, "");
    favBeats = favBeats.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        (b.genre || "").toLowerCase().includes(q) ||
        b.hashtags.some((tag) => String(tag).toLowerCase().includes(q))
    );
  }

  if (STATE.favSortBy === "recent") {
    favBeats = [...favBeats].reverse();
  } else if (STATE.favSortBy === "alpha") {
    favBeats.sort((a, b) => a.title.localeCompare(b.title));
  } else if (STATE.favSortBy === "bpm") {
    favBeats.sort((a, b) => (a.bpm || 0) - (b.bpm || 0));
  }

  if (favBeats.length === 0) {
    const msg = STATE.favSearchQuery
      ? t.emptyCatalog || "По вашему запросу биты не найдены."
      : t.emptyFavorites || "В избранном пока нет битов. Нажмите ♡ на любом треке.";
    listEl.innerHTML = `<div class="fav-empty-box">${escapeHtml(msg)}</div>`;
    return;
  }

  listEl.innerHTML = favBeats
    .map((beat) => {
      const isCurrentPlaying = STATE.currentBeatId === beat.id && STATE.isPlaying;
      const meta = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key].filter(Boolean).join(" • ");
      return `
        <div class="fav-item-card" data-beat-id="${beat.id}" data-action="open-info">
          <div class="fav-item-left">
            <div class="fav-item-cover ${isCurrentPlaying ? "playing" : ""}" data-action="play-pause" data-beat-id="${beat.id}">
              <img
                src="${escapeHtml(beat.cover)}"
                alt="${escapeHtml(beat.title)}"
                class="track-thumb-img"
                onerror="handleCoverError(this)"
              />
              <div class="fav-item-play-overlay">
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
            <div class="fav-item-meta">
              <div class="fav-item-title">${escapeHtml(beat.title)}</div>
              <div class="fav-item-sub">${escapeHtml(meta)}</div>
            </div>
          </div>
          <button
            type="button"
            class="sq-btn liked fav-item-remove"
            data-action="toggle-fav"
            data-beat-id="${beat.id}"
            title="${escapeHtml(t.titleRemove || "Удалить")}"
          >
            <img src="icons/heart-active.png" alt="Remove" class="custom-icon heart-is-active" />
          </button>
        </div>
      `;
    })
    .join("");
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

function openBeatDrawer(beatId, allowToggle = true) {
  const id = Number(beatId);
  const drawer = document.getElementById("beatDrawer");
  if (!drawer) return;

  if (allowToggle && drawer.classList.contains("open") && Number(drawer.dataset.activeBeatId) === id) {
    closeBeatDrawer();
    return;
  }

  if (window.innerWidth <= 1180) {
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

  document.getElementById("bmHashtags").innerHTML = renderHashtagButtons(beat.hashtags, 12);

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

  drawer.classList.add("open");
  document.body.classList.add("drawer-open");

  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
  }, 300);
}

function closeBeatDrawer() {
  const drawer = document.getElementById("beatDrawer");
  if (!drawer || !drawer.classList.contains("open")) return;
  drawer.classList.remove("open");
  document.body.classList.remove("drawer-open");

  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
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

function openBeatDrawer(beatId, allowToggle = true) {
  const id = Number(beatId);
  const drawer = document.getElementById("beatDrawer");
  if (!drawer) return;

  if (allowToggle && drawer.classList.contains("open") && Number(drawer.dataset.activeBeatId) === id) {
    closeBeatDrawer();
    return;
  }

  if (window.innerWidth <= 1180) {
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

  document.getElementById("bmHashtags").innerHTML = renderHashtagButtons(beat.hashtags, 12);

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

  drawer.classList.add("open");
  document.body.classList.add("drawer-open");

  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
  }, 300);
}

function closeBeatDrawer() {
  const drawer = document.getElementById("beatDrawer");
  if (!drawer || !drawer.classList.contains("open")) return;
  drawer.classList.remove("open");
  document.body.classList.remove("drawer-open");

  setTimeout(() => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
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


function renderPriceListContent() {
  const t = getLangData();
  const container = document.getElementById("priceListContainer");
  if (!container) return;
  const tiers = ["MP3", "WAV", "TRACKOUT", "EXCLUSIVE"];

  container.innerHTML = tiers
    .map((tier) => {
      const info = (t.licenses && t.licenses[tier]) || { name: tier, desc: "" };
      const priceStr =
        tier === "EXCLUSIVE"
          ? `${STATE.lang === "en" ? "from " : "от "}${formatPrice(CONFIG.defaultPrices[tier])}`
          : formatPrice(CONFIG.defaultPrices[tier]);

      return `
        <div class="price-table-row">
          <div class="price-row-info">
            <div class="lic-title-text">${escapeHtml(info.name)}</div>
            <div class="lic-desc-text">${escapeHtml(info.desc)}</div>
          </div>
          <div class="price-row-divider"></div>
          <div class="price-row-value">${escapeHtml(priceStr)}</div>
        </div>
      `;
    })
    .join("");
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

function updateHeaderBadges() {
  const cartBadge = document.getElementById("cartCountBadge");
  const favBadge = document.getElementById("favCountBadge");
  const headerHeart = document.getElementById("headerHeartIcon");
  const favBtn = document.getElementById("toggleFavDrawerBtn");
  const favDrawerOpen = document.getElementById("favDrawer")?.classList.contains("open");

  if (cartBadge) {
    cartBadge.style.display = STATE.cart.length > 0 ? "flex" : "none";
    cartBadge.textContent = STATE.cart.length;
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
  const beat = STATE.beats.find((b) => b.id === Number(beatId));
  if (!beat) return;

  const existingIndex = STATE.cart.findIndex((item) => item.beatId === beat.id && item.tier === tier);
  if (existingIndex !== -1) {
    STATE.cart.splice(existingIndex, 1);
  } else {
    const rubPrice = (beat.prices && beat.prices[tier]) || CONFIG.defaultPrices[tier];
    STATE.cart.push({ beatId: beat.id, title: beat.title, tier, rubPrice });
  }
  saveCart();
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
    renderCart();
    return;
  }

  STATE.appliedPromo = { code, percent: discountPercent };
  msgEl.className = "promo-status-msg success";
  msgEl.textContent = (t.promoApplied || "Промокод применён! Скидка {percent}%").replace("{percent}", discountPercent);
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

  const pendingOrder = {
    items: STATE.cart,
    promoUsed: STATE.appliedPromo ? STATE.appliedPromo.code : null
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
    if (btn.classList.contains("row-cover") || btn.classList.contains("nb-cover") || btn.classList.contains("fav-item-cover")) {
      btn.classList.toggle("playing", isThisPlaying);
    }
    const popCard = btn.closest(".pop-card");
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


function populateFilterDropdowns() {
  const genreSel = document.getElementById("genreFilter");
  const keySel = document.getElementById("keyFilter");
  if (!genreSel || !keySel) return;

  const genres = [...new Set(STATE.beats.map((b) => b.genre).filter(Boolean))].sort();
  const keys = [...new Set(STATE.beats.map((b) => b.key).filter(Boolean))].sort();

  genres.forEach((g) => {
    const opt = document.createElement("option");
    opt.value = g;
    opt.textContent = g;
    genreSel.appendChild(opt);
  });

  keys.forEach((k) => {
    const opt = document.createElement("option");
    opt.value = k;
    opt.textContent = k;
    keySel.appendChild(opt);
  });
}

function resetAllFilters() {
  STATE.searchQuery = "";
  STATE.sortBy = "newest";
  STATE.selectedGenre = "";
  STATE.selectedKey = "";
  STATE.selectedBpm = "";
  STATE.currentPage = 1;

  const searchInp = document.getElementById("searchInput");
  if (searchInp) searchInp.value = "";
  const clearBtn = document.getElementById("clearSearchBtn");
  if (clearBtn) clearBtn.style.display = "none";
  const sortSel = document.getElementById("sortFilter");
  if (sortSel) sortSel.value = "newest";
  const gSel = document.getElementById("genreFilter");
  if (gSel) gSel.value = "";
  const kSel = document.getElementById("keyFilter");
  if (kSel) kSel.value = "";
  const bInp = document.getElementById("bpmFilter");
  if (bInp) bInp.value = "";

  updateHeaderBadges();
  renderAllSections();
}

function initEventListeners() {
  initCarouselTransitions();

  document.getElementById("logoBtn")?.addEventListener("click", () => {
    resetAllFilters();
    closeBeatDrawer();
    closeFavoritesDrawer();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.getElementById("navCatalogBtn")?.addEventListener("click", () => {
    document.getElementById("allBeatsSection")?.scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("navFaqBtn")?.addEventListener("click", () => {
    document.getElementById("faqSection")?.scrollIntoView({ behavior: "smooth" });
  });

  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  searchInput?.addEventListener("input", () => {
    STATE.searchQuery = searchInput.value.trim();
    STATE.currentPage = 1;
    if (clearSearchBtn) clearSearchBtn.style.display = STATE.searchQuery ? "flex" : "none";
    renderAllSections();
  });
  clearSearchBtn?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    STATE.searchQuery = "";
    STATE.currentPage = 1;
    clearSearchBtn.style.display = "none";
    renderAllSections();
  });

  document.getElementById("openCartBtn")?.addEventListener("click", () => {
    toggleModal("cartModal", renderCart);
  });
  document.getElementById("toggleFavDrawerBtn")?.addEventListener("click", () => {
    toggleFavoritesDrawer();
  });
  document.getElementById("closeFavDrawerBtn")?.addEventListener("click", closeFavoritesDrawer);
  document.getElementById("openPriceModalBtn")?.addEventListener("click", () => {
    toggleModal("priceModal", renderPriceListContent);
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

  document.getElementById("favDrawerList")?.addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;
    e.stopPropagation();
    const action = actionBtn.dataset.action;
    const beatId = Number(actionBtn.dataset.beatId);

    if (action === "play-pause") togglePlayBeat(beatId);
    else if (action === "toggle-fav") toggleFavorite(beatId);
    else if (action === "open-info") openBeatDrawer(beatId, true);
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
  document.getElementById("keyFilter")?.addEventListener("change", (e) => {
    STATE.selectedKey = e.target.value;
    STATE.currentPage = 1;
    renderAllSections();
  });
  document.getElementById("bpmFilter")?.addEventListener("input", (e) => {
    STATE.selectedBpm = e.target.value.trim();
    STATE.currentPage = 1;
    renderAllSections();
  });
  document.getElementById("randomBeatBtn")?.addEventListener("click", playRandomBeatFromCatalog);
  document.getElementById("resetFiltersBtn")?.addEventListener("click", resetAllFilters);

  document.querySelector(".main-wrap")?.addEventListener("click", (e) => {
    if (e.target.closest("[data-tag-search]")) return;
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;

    e.stopPropagation();
    const action = actionBtn.dataset.action;
    const beatId = Number(actionBtn.dataset.beatId);

    if (action === "play-pause") togglePlayBeat(beatId);
    else if (action === "toggle-fav") toggleFavorite(beatId);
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
  document.getElementById("footerPriceLink")?.addEventListener("click", () => {
    toggleModal("priceModal", renderPriceListContent);
  });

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
