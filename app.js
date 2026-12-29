/* ============================================================================
   APP.JS — ОСНОВНОЙ ДВИЖОК САЙТА SCHUUR-STORE (VANILLA JS)
   ============================================================================ */

const CONFIG = {
  // Базовые цены в рублях
  defaultPrices: {
    MP3: 500,
    WAV: 2000,
    TRACKOUT: 4000,
    EXCLUSIVE: 10000
  },
  // Скидка 15% на самый первый заказ (сгорает только после реальной оплаты на success.html)
  firstOrderDiscountPercent: 15,
  // Настройки Robokassa (оставь merchantLogin пустым до подключения кассы —
  // тогда кнопка оплаты откроет тестовый переход на success.html без спама в личный ТГ)
  robokassa: {
    merchantLogin: "",
    testMode: true
  }
};

const STATE = {
  lang: localStorage.getItem("schuur_lang") || "ru",
  texts: {},
  beats: [],
  banners: [],
  promocodes: {},
  favorites: JSON.parse(localStorage.getItem("schuur_favs") || "[]"),
  cart: JSON.parse(localStorage.getItem("schuur_cart") || "[]"),
  hasOrderedBefore: localStorage.getItem("schuur_ordered") === "true",
  promoUsageCounts: JSON.parse(localStorage.getItem("schuur_promo_uses") || "{}"),

  // Активный промокод и выбор покупателя ('firstOrder' или 'promo')
  appliedPromo: null,
  selectedDiscountType: "firstOrder",

  // Фильтры каталога
  showOnlyFavs: false,
  searchQuery: "",
  selectedGenre: "",
  selectedKey: "",
  selectedBpm: "",

  // Состояние аудиоплеера
  currentBeatId: null,
  isPlaying: false,
  isShuffle: false,
  isRepeat: false,
  queue: [],
  lastVolumeBeforeMute: 0.85,

  // Состояние промо-карусели
  carouselIndex: 1,
  carouselSlides: [],
  carouselRealCount: 1,
  isCarouselMoving: false,
  carouselTimer: null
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

// Умная подгрузка обложек: пробует .jpg -> .png -> logo.png без чёрных заглушек
function handleCoverError(imgEl) {
  if (!imgEl || imgEl.dataset.fallbackTried === "done") return;
  const src = imgEl.getAttribute("src") || "";
  if (!imgEl.dataset.fallbackTried) {
    imgEl.dataset.fallbackTried = "tried_alt";
    if (/\.jpg$/i.test(src)) {
      imgEl.src = src.replace(/\.jpg$/i, ".png");
      return;
    }
    if (/\.png$/i.test(src)) {
      imgEl.src = src.replace(/\.png$/i, ".jpg");
      return;
    }
  }
  imgEl.dataset.fallbackTried = "done";
  imgEl.src = "covers/logo.png";
}

/* ============================================================================
   2. ЗАГРУЗКА ДАННЫХ ПРИ СТАРТЕ
   ============================================================================ */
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

    if (new URLSearchParams(window.location.search).get("admin") === "1") {
      document.getElementById("adminPanel").style.display = "block";
    }

    initEventListeners();
    populateFilterDropdowns();
    applyLanguage(STATE.lang);
    updateHeaderBadges();
    initAudioPlayer();
  } catch (error) {
    console.error("Ошибка загрузки JSON-файлов:", error);
  }
});

/* ============================================================================
   3. ЯЗЫКИ, ВЫПАДАЮЩЕЕ МЕНЮ ПОД КНОПКОЙ И ВАЛЮТЫ
   ============================================================================ */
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

function applyLanguage(langCode) {
  if (!STATE.texts[langCode]) return;
  STATE.lang = langCode;
  localStorage.setItem("schuur_lang", langCode);

  const t = getLangData();

  const langLabel = document.getElementById("currentLangLabel");
  if (langLabel) langLabel.textContent = t.nativeName || langCode;

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (t[key] !== undefined) {
      el.innerHTML = t[key];
    }
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (t[key] !== undefined) {
      el.placeholder = t[key];
    }
  });

  const footerContacts = document.getElementById("footerContactsText");
  if (footerContacts && t.footerContactsHtml) {
    footerContacts.innerHTML = t.footerContactsHtml;
  }

  const demoRules = document.getElementById("demoRulesContent");
  if (demoRules && t.demoRulesHtml) {
    demoRules.innerHTML = t.demoRulesHtml;
  }

  renderLangDropdown();
  renderCarousel();
  renderAllSections();
  renderCart();

  // Если открыта правая панель бита — обновляем её тексты и цены на новый язык
  const drawer = document.getElementById("beatDrawer");
  if (drawer && drawer.classList.contains("open") && drawer.dataset.activeBeatId) {
    openBeatDrawer(Number(drawer.dataset.activeBeatId));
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

/* ============================================================================
   4. ПРОМО-КАРУСЕЛЬ (ПО ЦЕНТРУ + АВТОПРОКРУТКА КАЖДЫЕ 15 СЕКУНД)
   ============================================================================ */
function renderCarousel() {
  const section = document.getElementById("promoSection");
  const track = document.getElementById("carouselTrack");
  const dotsWrap = document.getElementById("carouselDots");

  if (!Array.isArray(STATE.banners) || STATE.banners.length === 0) {
    section.style.display = "none";
    stopCarouselAutoplay();
    return;
  }

  section.style.display = "block";
  const rawBanners = STATE.banners;

  // Дублируем слайды, если их 1 или 2, чтобы по бокам всегда были превью
  let baseList = [...rawBanners];
  while (baseList.length < 3) {
    baseList = baseList.concat(rawBanners);
  }

  const lastClone = baseList[baseList.length - 1];
  const firstClone = baseList[0];
  STATE.carouselSlides = [lastClone, ...baseList, firstClone];
  STATE.carouselRealCount = rawBanners.length;
  STATE.carouselIndex = 1;

  track.innerHTML = STATE.carouselSlides
    .map((banner, idx) => {
      const imgSrc =
        (banner.images && (banner.images[STATE.lang] || banner.images.ru || Object.values(banner.images)[0])) || "";
      const eridHtml = banner.erid ? `<span class="promo-erid">erid: ${escapeHtml(banner.erid)}</span>` : "";
      const tag = banner.url ? "a" : "div";
      const linkAttrs = banner.url
        ? `href="${escapeHtml(banner.url)}" target="_blank" rel="noopener noreferrer"`
        : "";

      return `
        <${tag} class="promo-slide ${idx === 1 ? "is-center" : ""}" ${linkAttrs}>
          ${eridHtml}
          <img src="${escapeHtml(imgSrc)}" alt="Promo banner" />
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
  const slides = track.querySelectorAll(".promo-slide");
  if (!slides.length || !viewport) return;

  STATE.carouselIndex = newIndex;
  track.style.transition = animate ? "transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)" : "none";

  const activeSlide = slides[newIndex];
  const viewportWidth = viewport.offsetWidth;
  const slideWidth = activeSlide.offsetWidth;
  const gap = 20;
  const offset = newIndex * (slideWidth + gap) - (viewportWidth - slideWidth) / 2;

  track.style.transform = `translateX(${-offset}px)`;

  slides.forEach((s, idx) => {
    s.classList.toggle("is-center", idx === newIndex);
  });

  const realIdx = ((newIndex - 1) % STATE.carouselRealCount + STATE.carouselRealCount) % STATE.carouselRealCount;
  document.querySelectorAll(".car-dot").forEach((dot, idx) => {
    dot.classList.toggle("active", idx === realIdx);
  });
}

function startCarouselAutoplay() {
  stopCarouselAutoplay();
  STATE.carouselTimer = setInterval(() => {
    if (STATE.isCarouselMoving) return;
    STATE.isCarouselMoving = true;
    moveCarouselTo(STATE.carouselIndex + 1, true);
  }, 15000); // Автопереключение каждые 15 секунд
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

  track.addEventListener("transitionend", () => {
    STATE.isCarouselMoving = false;
    const total = STATE.carouselSlides.length;
    if (STATE.carouselIndex === 0) {
      moveCarouselTo(total - 2, false);
    } else if (STATE.carouselIndex === total - 1) {
      moveCarouselTo(1, false);
    }
  });

  // Пауза автопрокрутки при наведении мыши на баннер
  section.addEventListener("mouseenter", stopCarouselAutoplay);
  section.addEventListener("mouseleave", startCarouselAutoplay);

  window.addEventListener("resize", () => {
    moveCarouselTo(STATE.carouselIndex, false);
    updatePopularArrowsVisibility();
  });
}

/* ============================================================================
   5. ВИТРИНЫ КАТАЛОГА (НОВЫЕ, ПОПУЛЯРНОЕ С ПЬЕДЕСТАЛОМ, ВСЕ БИТЫ)
   ============================================================================ */
function renderAllSections() {
  renderNewBeats();
  renderPopularBeats();
  renderFilteredAllBeats();
  syncPlayIconsEverywhere();
}

function renderNewBeats() {
  const section = document.getElementById("newBeatsSection");
  const grid = document.getElementById("newBeatsGrid");

  if (STATE.showOnlyFavs || STATE.searchQuery || STATE.selectedGenre || STATE.selectedKey || STATE.selectedBpm) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  const newestFour = [...STATE.beats].sort((a, b) => b.id - a.id).slice(0, 4);
  grid.innerHTML = newestFour.map((beat) => createTrackRowHtml(beat, true)).join("");
}

function renderPopularBeats() {
  const section = document.getElementById("popularSection");
  const scroller = document.getElementById("popularScroller");
  const t = getLangData();

  if (STATE.showOnlyFavs || STATE.searchQuery || STATE.selectedGenre || STATE.selectedKey || STATE.selectedBpm) {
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

      const tagsHtml = beat.hashtags
        .map((tag) => `<span class="hash-pill">#${escapeHtml(String(tag).toLowerCase())}</span>`)
        .join("");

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
                  title="В избранное"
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
                  title="Слушать"
                >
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

  requestAnimationFrame(updatePopularArrowsVisibility);
}

// Умная проверка: показываем стрелки влево/вправо в «Популярном» только если карточки не влезают в экран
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
  const t = getLangData();

  heading.textContent = STATE.showOnlyFavs
    ? t.sectionFavorites || "Избранные биты"
    : t.allBeatsTitle || "Все биты";

  const filtered = STATE.beats.filter((beat) => {
    if (STATE.showOnlyFavs && !STATE.favorites.includes(beat.id)) return false;
    if (STATE.selectedGenre && beat.genre !== STATE.selectedGenre) return false;
    if (STATE.selectedKey && beat.key !== STATE.selectedKey) return false;
    if (STATE.selectedBpm && Number(beat.bpm) !== Number(STATE.selectedBpm)) return false;

    if (STATE.searchQuery) {
      const q = STATE.searchQuery.toLowerCase();
      const inTitle = beat.title.toLowerCase().includes(q);
      const inGenre = (beat.genre || "").toLowerCase().includes(q);
      const inTags = beat.hashtags.some((tag) => String(tag).toLowerCase().includes(q));
      if (!inTitle && !inGenre && !inTags) return false;
    }

    return true;
  });

  STATE.queue = filtered.map((b) => b.id);

  if (filtered.length === 0) {
    const emptyText = STATE.showOnlyFavs
      ? t.emptyFavorites || "В избранном пока нет битов."
      : t.emptyCatalog || "По вашему запросу биты не найдены.";
    grid.innerHTML = `<div style="color: var(--text-sub); padding: 16px 0;">${escapeHtml(emptyText)}</div>`;
    return;
  }

  grid.innerHTML = filtered.map((beat) => createTrackRowHtml(beat, false)).join("");
}

function createTrackRowHtml(beat, isNewSection) {
  const t = getLangData();
  const isFav = STATE.favorites.includes(beat.id);
  const isCurrentPlaying = STATE.currentBeatId === beat.id && STATE.isPlaying;
  const metaParts = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key, beat.detune].filter(Boolean);

  return `
    <div class="track-row ${isNewSection ? "is-new-card" : ""}" data-beat-id="${beat.id}" data-action="open-info">
      ${isNewSection ? `<span class="new-pill-tag">${escapeHtml(t.newBadge || "Новый")}</span>` : ""}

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
          title="Выбрать лицензию"
        >
          <img src="icons/cart.png" alt="В корзину" class="custom-icon" />
        </button>

        <button
          type="button"
          class="sq-btn ${isFav ? "liked" : ""}"
          data-action="toggle-fav"
          data-beat-id="${beat.id}"
          title="В избранное"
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

/* ============================================================================
   6. ВЫДВИЖНАЯ ПРАВАЯ ПАНЕЛЬ БИТА (DRAWER) И МОДАЛЬНЫЕ ОКНА
   ============================================================================ */
function openModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.add("open");
}

function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.remove("open");
}

function openBeatDrawer(beatId) {
  const beat = STATE.beats.find((b) => b.id === Number(beatId));
  if (!beat) return;

  const t = getLangData();
  const drawer = document.getElementById("beatDrawer");
  drawer.dataset.activeBeatId = beat.id;

  const coverEl = document.getElementById("bmCover");
  coverEl.dataset.fallbackTried = "";
  coverEl.src = beat.cover;

  document.getElementById("bmTitle").textContent = beat.title;

  const specs = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key, beat.detune].filter(Boolean);
  document.getElementById("bmSpecs").textContent = specs.join(" • ");

  document.getElementById("bmHashtags").innerHTML = beat.hashtags
    .map((tag) => `<span class="hash-pill">#${escapeHtml(String(tag).toLowerCase())}</span>`)
    .join("");

  syncBeatDrawerControls(beat.id);

  const licOrder = ["MP3", "WAV", "TRACKOUT", "EXCLUSIVE"];
  const licListEl = document.getElementById("bmLicensesList");

  licListEl.innerHTML = licOrder
    .map((tier) => {
      const rubPrice = (beat.prices && beat.prices[tier]) || CONFIG.defaultPrices[tier];
      const licInfo = (t.licenses && t.licenses[tier]) || { name: tier, desc: "" };
      const inCart = STATE.cart.some((item) => item.beatId === beat.id && item.tier === tier);

      return `
        <div class="lic-box">
          <div class="lic-info-col">
            <div class="lic-title-text">${escapeHtml(licInfo.name)}</div>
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

  // Повторный клик по «В корзине» сразу убирает эту лицензию из корзины
  licListEl.querySelectorAll("[data-toggle-cart-beat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      toggleCartItem(Number(btn.dataset.toggleCartBeat), btn.dataset.toggleCartTier);
      openBeatDrawer(beat.id);
    });
  });

  drawer.classList.add("open");
}

function closeBeatDrawer() {
  document.getElementById("beatDrawer").classList.remove("open");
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

function openPriceListModal() {
  const t = getLangData();
  const container = document.getElementById("priceListContainer");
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

  openModal("priceModal");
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

/* ============================================================================
   7. ИЗБРАННОЕ, КОРЗИНА, ВЫБОР СКИДКИ И ПРОМОКОДЫ С ЛИМИТОМ ВВОДОВ
   ============================================================================ */
function toggleFavorite(beatId) {
  const id = Number(beatId);
  const idx = STATE.favorites.indexOf(id);
  if (idx === -1) {
    STATE.favorites.push(id);
  } else {
    STATE.favorites.splice(idx, 1);
  }

  localStorage.setItem("schuur_favs", JSON.stringify(STATE.favorites));
  updateHeaderBadges();
  renderAllSections();
  syncPlayerHeart();

  const drawer = document.getElementById("beatDrawer");
  if (Number(drawer.dataset.activeBeatId) === id) {
    syncBeatDrawerControls(id);
  }
}

function updateHeaderBadges() {
  const cartBadge = document.getElementById("cartCountBadge");
  const favBadge = document.getElementById("favCountBadge");
  const headerHeart = document.getElementById("headerHeartIcon");

  if (STATE.cart.length > 0) {
    cartBadge.style.display = "flex";
    cartBadge.textContent = STATE.cart.length;
  } else {
    cartBadge.style.display = "none";
  }

  if (STATE.favorites.length > 0) {
    favBadge.style.display = "flex";
    favBadge.textContent = STATE.favorites.length;
  } else {
    favBadge.style.display = "none";
  }

  headerHeart.src = STATE.showOnlyFavs ? "icons/heart-active.png" : "icons/heart.png";
  headerHeart.classList.toggle("heart-is-active", STATE.showOnlyFavs);
}

// Добавление или удаление лицензии при повторном нажатии
function toggleCartItem(beatId, tier) {
  const beat = STATE.beats.find((b) => b.id === Number(beatId));
  if (!beat) return;

  const existingIndex = STATE.cart.findIndex((item) => item.beatId === beat.id && item.tier === tier);
  if (existingIndex !== -1) {
    STATE.cart.splice(existingIndex, 1);
  } else {
    const rubPrice = (beat.prices && beat.prices[tier]) || CONFIG.defaultPrices[tier];
    STATE.cart.push({
      beatId: beat.id,
      title: beat.title,
      tier,
      rubPrice
    });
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

// Проверка промокода с поддержкой лимита вводов (maxUses)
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

  // Поддерживаем как простой формат {"VIP20": 20}, так и с лимитом {"VIP20": {"discount": 20, "maxUses": 1}}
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
  STATE.selectedDiscountType = "promo";
  msgEl.className = "promo-status-msg success";
  msgEl.textContent = (t.promoApplied || "Промокод применён! Скидка {percent}%").replace("{percent}", discountPercent);
  renderCart();
}

function renderCart() {
  const t = getLangData();
  const listEl = document.getElementById("cartItemsList");
  const summaryEl = document.getElementById("cartSummaryBox");
  const promoBox = document.getElementById("promoCodeSection");
  const choiceBox = document.getElementById("discountChoiceBox");
  const checkoutBtn = document.getElementById("checkoutBtn");

  if (!listEl || !summaryEl) return;

  if (STATE.cart.length === 0) {
    listEl.innerHTML = `<p style="color: var(--text-sub); padding: 12px 0;">${escapeHtml(
      t.cartEmptyText || "Ваша корзина пуста."
    )}</p>`;
    promoBox.style.display = "none";
    summaryEl.innerHTML = "";
    checkoutBtn.disabled = true;
    return;
  }

  promoBox.style.display = "block";
  checkoutBtn.disabled = false;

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
            <button type="button" class="circle-icon-btn sm-close" data-remove-cart="${idx}" title="Удалить">
              <img src="icons/close.png" alt="Удалить" class="custom-icon" />
            </button>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-remove-cart]").forEach((btn) => {
    btn.addEventListener("click", () => {
      removeFromCart(Number(btn.dataset.removeCart));
      const drawer = document.getElementById("beatDrawer");
      if (drawer && drawer.classList.contains("open") && drawer.dataset.activeBeatId) {
        openBeatDrawer(Number(drawer.dataset.activeBeatId));
      }
    });
  });

  // Если доступен первый заказ И введён промокод — даём выбор между ними
  const hasFirstOrder = !STATE.hasOrderedBefore;
  const hasPromo = Boolean(STATE.appliedPromo);

  if (hasFirstOrder && hasPromo) {
    choiceBox.style.display = "flex";
    const firstLabel = t.firstOrderDiscountName || "Скидка 15% на первый заказ";
    const promoLabel = (t.promoDiscountName || "Промокод {code} (-{percent}%)")
      .replace("{code}", STATE.appliedPromo.code)
      .replace("{percent}", STATE.appliedPromo.percent);

    choiceBox.innerHTML = `
      <label class="discount-radio-label">
        <input type="radio" name="discountChoice" value="firstOrder" ${
          STATE.selectedDiscountType === "firstOrder" ? "checked" : ""
        } />
        <span>${escapeHtml(firstLabel)}</span>
      </label>
      <label class="discount-radio-label">
        <input type="radio" name="discountChoice" value="promo" ${
          STATE.selectedDiscountType === "promo" ? "checked" : ""
        } />
        <span>${escapeHtml(promoLabel)}</span>
      </label>
    `;

    choiceBox.querySelectorAll("input[name='discountChoice']").forEach((radio) => {
      radio.addEventListener("change", (e) => {
        STATE.selectedDiscountType = e.target.value;
        renderCart();
      });
    });
  } else {
    choiceBox.style.display = "none";
    if (hasPromo) STATE.selectedDiscountType = "promo";
    else if (hasFirstOrder) STATE.selectedDiscountType = "firstOrder";
    else STATE.selectedDiscountType = "none";
  }

  let discountPercent = 0;
  let discountLabel = "";

  if (STATE.selectedDiscountType === "firstOrder" && hasFirstOrder) {
    discountPercent = CONFIG.firstOrderDiscountPercent;
    discountLabel = t.firstOrderDiscountName || "Скидка 15% на первый заказ";
  } else if (STATE.selectedDiscountType === "promo" && hasPromo) {
    discountPercent = STATE.appliedPromo.percent;
    discountLabel = (t.promoDiscountName || "Промокод {code} (-{percent}%)")
      .replace("{code}", STATE.appliedPromo.code)
      .replace("{percent}", discountPercent);
  }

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

// Переход к оплате (без спама в личный ТГ до фактической оплаты; скидка 1-го заказа сгорит только на success.html)
function handleCheckout() {
  if (STATE.cart.length === 0) return;

  // Запоминаем ожидающий подтверждения заказ в sessionStorage (он подтвердится на success.html)
  const pendingOrder = {
    items: STATE.cart,
    promoUsed: STATE.selectedDiscountType === "promo" && STATE.appliedPromo ? STATE.appliedPromo.code : null
  };
  sessionStorage.setItem("schuur_pending_order", JSON.stringify(pendingOrder));

  if (CONFIG.robokassa.merchantLogin) {
    // Здесь формируется ссылка на Robokassa после регистрации магазина
    window.location.href = "success.html";
  } else {
    // Пока касса не подключена — переводим на страницу завершения в тестовом режиме
    window.location.href = "success.html?demo_pay=1";
  }
}

/* ============================================================================
   8. НИЖНИЙ АУДИОПЛЕЕР, ПОЛЗУНКИ КАК В SPOTIFY И УМНЫЙ MUTE
   ============================================================================ */
function updateRangeVisuals(rangeEl) {
  if (!rangeEl) return;
  const min = Number(rangeEl.min) || 0;
  const max = Number(rangeEl.max) || 100;
  const val = Number(rangeEl.value) || 0;
  const percent = max > min ? ((val - min) / (max - min)) * 100 : 0;
  rangeEl.style.setProperty("--val", `${percent}%`);
}

function attachSpotifyRangeHover(rangeEl) {
  if (!rangeEl) return;
  updateRangeVisuals(rangeEl);

  rangeEl.addEventListener("mousemove", (e) => {
    const rect = rangeEl.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    rangeEl.style.setProperty("--hover-val", `${ratio * 100}%`);
  });

  rangeEl.addEventListener("mouseleave", () => {
    rangeEl.style.setProperty("--hover-val", "0%");
  });

  rangeEl.addEventListener("input", () => {
    updateRangeVisuals(rangeEl);
  });
}

function initAudioPlayer() {
  const audio = document.getElementById("mainAudio");
  const seekBar = document.getElementById("spSeekBar");
  const volBar = document.getElementById("spVolumeBar");

  audio.volume = Number(volBar.value) || 0.85;
  STATE.lastVolumeBeforeMute = audio.volume;

  attachSpotifyRangeHover(seekBar);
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

    const coverEl = document.getElementById("spCover");
    coverEl.dataset.fallbackTried = "";
    coverEl.src = beat.cover;

    document.getElementById("spTitle").textContent = beat.title;
    const sub = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key].filter(Boolean).join(" • ");
    document.getElementById("spSub").textContent = sub;
    syncPlayerHeart();

    // Если правая панель бита открыта — сразу обновляем её на новый играющий бит
    const drawer = document.getElementById("beatDrawer");
    if (drawer && drawer.classList.contains("open")) {
      openBeatDrawer(id);
    }
  }

  syncPlayIconsEverywhere();
  const drawer = document.getElementById("beatDrawer");
  if (Number(drawer.dataset.activeBeatId) === id) {
    syncBeatDrawerControls(id);
  }
}

function playNextTrack() {
  const audio = document.getElementById("mainAudio");
  // Если включён повтор — нажатие Next перезапускает текущий трек заново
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
  if (mainPlayIcon) {
    mainPlayIcon.src = STATE.isPlaying ? "icons/pause.png" : "icons/play.png";
  }

  document.querySelectorAll("[data-action='play-pause']").forEach((btn) => {
    const bId = Number(btn.dataset.beatId);
    const isThisPlaying = bId === STATE.currentBeatId && STATE.isPlaying;
    const img = btn.querySelector("img");
    if (img) {
      img.src = isThisPlaying ? "icons/pause.png" : "icons/play.png";
    }
    if (btn.classList.contains("row-cover")) {
      btn.classList.toggle("playing", isThisPlaying);
    }
    const popCard = btn.closest(".pop-card");
    if (popCard) {
      popCard.classList.toggle("playing", isThisPlaying);
    }
  });
}

function syncPlayerHeart() {
  const heartImg = document.getElementById("spHeartIcon");
  if (!heartImg || !STATE.currentBeatId) return;
  const isFav = STATE.favorites.includes(STATE.currentBeatId);
  heartImg.src = isFav ? "icons/heart-active.png" : "icons/heart.png";
  heartImg.classList.toggle("heart-is-active", isFav);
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

/* ============================================================================
   9. ФИЛЬТРЫ И АДМИН-ГЕНЕРАТОР КАРТОЧЕК (?admin=1)
   ============================================================================ */
function populateFilterDropdowns() {
  const genreSel = document.getElementById("genreFilter");
  const keySel = document.getElementById("keyFilter");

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
  STATE.showOnlyFavs = false;
  STATE.searchQuery = "";
  STATE.selectedGenre = "";
  STATE.selectedKey = "";
  STATE.selectedBpm = "";

  document.getElementById("searchInput").value = "";
  document.getElementById("clearSearchBtn").style.display = "none";
  document.getElementById("genreFilter").value = "";
  document.getElementById("keyFilter").value = "";
  document.getElementById("bpmFilter").value = "";

  updateHeaderBadges();
  renderAllSections();
}

function generateBeatJsonFromAdmin() {
  const tagsRaw = document.getElementById("admTags").value;
  const hashtags = tagsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const popRankVal = document.getElementById("admPopRank").value.trim();

  const obj = {
    id: Number(document.getElementById("admId").value) || STATE.beats.length + 1,
    title: document.getElementById("admTitle").value.trim() || "New Beat",
    genre: document.getElementById("admGenre").value.trim() || "Emo Rap",
    bpm: Number(document.getElementById("admBpm").value) || 140,
    key: document.getElementById("admKey").value.trim() || "Am",
    detune: document.getElementById("admDetune").value.trim(),
    hashtags,
    popularRank: popRankVal ? Number(popRankVal) : null,
    cover: document.getElementById("admCover").value.trim() || "covers/cover.jpg",
    audio: document.getElementById("admAudio").value.trim() || "audio/beat.mp3",
    prices: { ...CONFIG.defaultPrices }
  };

  document.getElementById("admOutput").value = JSON.stringify(obj, null, 2);
}

/* ============================================================================
   10. ОБРАБОТЧИКИ СОБЫТИЙ (ИЗОЛЯЦИЯ ВСЕХ КНОПОК)
   ============================================================================ */
function initEventListeners() {
  initCarouselTransitions();

  // Клик по логотипу сбрасывает фильтры и возвращает вверх
  document.getElementById("logoBtn").addEventListener("click", () => {
    resetAllFilters();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Поиск
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  searchInput.addEventListener("input", () => {
    STATE.searchQuery = searchInput.value.trim();
    clearSearchBtn.style.display = STATE.searchQuery ? "flex" : "none";
    renderAllSections();
  });
  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    STATE.searchQuery = "";
    clearSearchBtn.style.display = "none";
    renderAllSections();
  });

  // Правая часть шапки
  document.getElementById("openCartBtn").addEventListener("click", () => {
    renderCart();
    openModal("cartModal");
  });
  document.getElementById("toggleFavFilterBtn").addEventListener("click", () => {
    STATE.showOnlyFavs = !STATE.showOnlyFavs;
    updateHeaderBadges();
    renderAllSections();
  });
  document.getElementById("openPriceModalBtn").addEventListener("click", openPriceListModal);

  // Выпадающее меню языка прямо под кнопкой с глобусом
  const langMenuBtn = document.getElementById("openLangMenuBtn");
  const langDropdownMenu = document.getElementById("langDropdownMenu");
  langMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    langDropdownMenu.classList.toggle("open");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#langDropdownWrap")) {
      langDropdownMenu.classList.remove("open");
    }
  });

  // Стрелки карусели
  document.getElementById("carPrevBtn").addEventListener("click", () => {
    if (STATE.isCarouselMoving) return;
    STATE.isCarouselMoving = true;
    moveCarouselTo(STATE.carouselIndex - 1, true);
    startCarouselAutoplay();
  });
  document.getElementById("carNextBtn").addEventListener("click", () => {
    if (STATE.isCarouselMoving) return;
    STATE.isCarouselMoving = true;
    moveCarouselTo(STATE.carouselIndex + 1, true);
    startCarouselAutoplay();
  });

  // Умные стрелки прокрутки ленты «Популярное»
  const popScroller = document.getElementById("popularScroller");
  document.getElementById("popPrevBtn").addEventListener("click", () => {
    popScroller.scrollBy({ left: -480, behavior: "smooth" });
  });
  document.getElementById("popNextBtn").addEventListener("click", () => {
    popScroller.scrollBy({ left: 480, behavior: "smooth" });
  });
  popScroller.addEventListener("scroll", updatePopularArrowsVisibility);

  // Фильтры каталога
  document.getElementById("genreFilter").addEventListener("change", (e) => {
    STATE.selectedGenre = e.target.value;
    renderAllSections();
  });
  document.getElementById("keyFilter").addEventListener("change", (e) => {
    STATE.selectedKey = e.target.value;
    renderAllSections();
  });
  document.getElementById("bpmFilter").addEventListener("input", (e) => {
    STATE.selectedBpm = e.target.value.trim();
    renderAllSections();
  });
  document.getElementById("resetFiltersBtn").addEventListener("click", resetAllFilters);

  // Изолированная обработка кликов по карточкам битов
  document.querySelector(".main-wrap").addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;

    e.stopPropagation();
    const action = actionBtn.dataset.action;
    const beatId = Number(actionBtn.dataset.beatId);

    if (action === "play-pause") {
      togglePlayBeat(beatId);
    } else if (action === "toggle-fav") {
      toggleFavorite(beatId);
    } else if (action === "open-info") {
      openBeatDrawer(beatId);
    }
  });

  // Правая панель информации о бите (Drawer)
  document.getElementById("closeBeatDrawerBtn").addEventListener("click", closeBeatDrawer);
  document.getElementById("bmPlayBtn").addEventListener("click", () => {
    const id = Number(document.getElementById("beatDrawer").dataset.activeBeatId);
    if (id) togglePlayBeat(id);
  });
  document.getElementById("bmDemoBtn").addEventListener("click", () => {
    const id = Number(document.getElementById("beatDrawer").dataset.activeBeatId);
    if (id) openDemoDownloadModal(id);
  });
  document.getElementById("bmFavBtn").addEventListener("click", () => {
    const id = Number(document.getElementById("beatDrawer").dataset.activeBeatId);
    if (id) toggleFavorite(id);
  });

  // Чекбокс согласия на скачивание демо
  document.getElementById("demoAgreeCheck").addEventListener("change", (e) => {
    document.getElementById("demoDownloadLink").classList.toggle("disabled-link", !e.target.checked);
  });

  // Корзина и промокоды
  document.getElementById("applyPromoBtn").addEventListener("click", applyPromoCode);
  document.getElementById("clearCartBtn").addEventListener("click", () => {
    STATE.cart = [];
    STATE.appliedPromo = null;
    saveCart();
    const drawer = document.getElementById("beatDrawer");
    if (drawer && drawer.classList.contains("open") && drawer.dataset.activeBeatId) {
      openBeatDrawer(Number(drawer.dataset.activeBeatId));
    }
  });
  document.getElementById("checkoutBtn").addEventListener("click", handleCheckout);

  // Закрытие модальных окон
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  // Ссылки в подвале
  document.getElementById("footerHomeLink").addEventListener("click", () => {
    resetAllFilters();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  document.getElementById("footerFavLink").addEventListener("click", () => {
    STATE.showOnlyFavs = true;
    updateHeaderBadges();
    renderAllSections();
    document.getElementById("allBeatsSection").scrollIntoView({ behavior: "smooth" });
  });
  document.getElementById("footerCartLink").addEventListener("click", () => {
    renderCart();
    openModal("cartModal");
  });
  document.getElementById("footerPriceLink").addEventListener("click", openPriceListModal);

  document.querySelectorAll("[data-open-doc]").forEach((link) => {
    link.addEventListener("click", () => openDocumentModal(link.dataset.openDoc));
  });

  // Кнопки нижнего плеера
  document.getElementById("spPlayPauseBtn").addEventListener("click", () => {
    if (STATE.currentBeatId) togglePlayBeat(STATE.currentBeatId);
  });
  document.getElementById("spNextBtn").addEventListener("click", playNextTrack);
  document.getElementById("spPrevBtn").addEventListener("click", playPrevTrack);
  document.getElementById("spShuffleBtn").addEventListener("click", (e) => {
    STATE.isShuffle = !STATE.isShuffle;
    e.currentTarget.classList.toggle("active", STATE.isShuffle);
  });
  document.getElementById("spRepeatBtn").addEventListener("click", (e) => {
    STATE.isRepeat = !STATE.isRepeat;
    e.currentTarget.classList.toggle("active", STATE.isRepeat);
  });
  document.getElementById("spHeartBtn").addEventListener("click", () => {
    if (STATE.currentBeatId) toggleFavorite(STATE.currentBeatId);
  });
  document.getElementById("spTitle").addEventListener("click", () => {
    if (STATE.currentBeatId) openBeatDrawer(STATE.currentBeatId);
  });
  document.getElementById("spInfoBtn").addEventListener("click", () => {
    if (STATE.currentBeatId) openBeatDrawer(STATE.currentBeatId);
  });

  // Умный Mute: при выключении ползунок едет в 0, при включении возвращается на прошлую громкость
  document.getElementById("spMuteBtn").addEventListener("click", () => {
    const audio = document.getElementById("mainAudio");
    const volBar = document.getElementById("spVolumeBar");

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

  // Админ-панель (?admin=1)
  document.getElementById("closeAdminBtn").addEventListener("click", () => {
    document.getElementById("adminPanel").style.display = "none";
  });
  document.getElementById("generateJsonBtn").addEventListener("click", generateBeatJsonFromAdmin);
  document.getElementById("copyJsonBtn").addEventListener("click", () => {
    const out = document.getElementById("admOutput");
    out.select();
    navigator.clipboard.writeText(out.value);
  });
}

