/* ============================================================================
   APP.JS — ОСНОВНОЙ ДВИЖОК САЙТА SCHUUR-STORE (VANILLA JS)
   Работает полностью на фронтенде (GitHub Pages) без сервера и баз данных.
   ============================================================================ */

const CONFIG = {
  // Базовые цены в рублях (берутся, если у бита в beats.json не заданы свои)
  defaultPrices: {
    MP3: 500,
    WAV: 2000,
    TRACKOUT: 4000,
    EXCLUSIVE: 10000
  },
  // Личный Telegram продюсера (открывается после оформления заказа)
  producerTelegramUrl: "https://t.me",
  // Скидка 15% строго на самый первый заказ пользователя
  firstOrderDiscountPercent: 15
};

// Глобальное состояние приложения
const STATE = {
  lang: localStorage.getItem("schuur_lang") || "ru",
  texts: {},
  beats: [],
  banners: [],
  promocodes: {},
  favorites: JSON.parse(localStorage.getItem("schuur_favs") || "[]"),
  cart: JSON.parse(localStorage.getItem("schuur_cart") || "[]"),
  hasOrderedBefore: localStorage.getItem("schuur_ordered") === "true",
  appliedPromo: null,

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

  // Состояние промо-карусели
  carouselIndex: 1,
  carouselSlides: [],
  carouselRealCount: 1,
  isCarouselMoving: false
};

// Экранирование спецсимволов для безопасной вставки текста в HTML
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Запасной вариант загрузки обложек: если .jpg не найден, пробует .png и наоборот
function handleCoverError(imgEl) {
  if (!imgEl || imgEl.dataset.fallbackTried === "done") return;
  const src = imgEl.getAttribute("src") || "";
  if (!imgEl.dataset.fallbackTried) {
    imgEl.dataset.fallbackTried = "tried_alt";
    if (src.endsWith(".jpg")) {
      imgEl.src = src.replace(/\.jpg$/i, ".png");
      return;
    }
    if (src.endsWith(".png")) {
      imgEl.src = src.replace(/\.png$/i, ".jpg");
      return;
    }
  }
  imgEl.dataset.fallbackTried = "done";
  imgEl.src = "covers/favicon.png";
}

/* ============================================================================
   2. ЗАГРУЗКА ДАННЫХ ПРИ ОТКРЫТИИ САЙТА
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

    // Приводим ID к числу, чтобы новинки всегда определялись точно по наибольшему ID
    STATE.beats = STATE.beats.map((beat) => ({
      ...beat,
      id: Number(beat.id),
      bpm: Number(beat.bpm) || 0,
      hashtags: Array.isArray(beat.hashtags) ? beat.hashtags : []
    }));

    // Открытие встроенного генератора JSON при ?admin=1 в адресной строке
    if (new URLSearchParams(window.location.search).get("admin") === "1") {
      document.getElementById("adminPanel").style.display = "block";
    }

    initEventListeners();
    populateFilterDropdowns();
    applyLanguage(STATE.lang);
    updateHeaderBadges();
    initAudioPlayer();
  } catch (error) {
    console.error("Ошибка загрузки JSON-файлов каталога:", error);
  }
});

/* ============================================================================
   3. ЯЗЫКИ, НИЖНЯЯ ШТОРКА ВЫБОРА ЯЗЫКА И ПЕРЕСЧЁТ ВАЛЮТ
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

  // Обновляем название языка в шапке (пишется на самом выбранном языке: Русский / English)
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

  renderCarousel();
  renderAllSections();
  renderCart();
}

function openLangSheet() {
  const list = document.getElementById("langOptionsList");
  list.innerHTML = "";

  Object.keys(STATE.texts).forEach((code) => {
    const langObj = STATE.texts[code];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `lang-option-btn ${code === STATE.lang ? "selected" : ""}`;
    btn.innerHTML = `
      <span>${escapeHtml(langObj.nativeName || code)}</span>
      <span>${code === STATE.lang ? "✓" : ""}</span>
    `;
    btn.addEventListener("click", () => {
      applyLanguage(code);
      closeLangSheet();
    });
    list.appendChild(btn);
  });

  document.getElementById("langSheetBackdrop").classList.add("open");
}

function closeLangSheet() {
  document.getElementById("langSheetBackdrop").classList.remove("open");
}

/* ============================================================================
   4. ПРОМО-КАРУСЕЛЬ (1200x520 ПО ЦЕНТРУ + ДУБЛИРОВАНИЕ ПРИ 1 БАННЕРЕ)
   ============================================================================ */
function renderCarousel() {
  const section = document.getElementById("promoSection");
  const track = document.getElementById("carouselTrack");
  const dotsWrap = document.getElementById("carouselDots");

  if (!Array.isArray(STATE.banners) || STATE.banners.length === 0) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  const rawBanners = STATE.banners;

  // Если баннер 1 или 2, дублируем их, чтобы слева и справа всегда были соседние слайды
  let baseList = [...rawBanners];
  while (baseList.length < 3) {
    baseList = baseList.concat(rawBanners);
  }

  // Добавляем клоны в начало и конец для бесконечного кругового листания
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
    });
  });

  requestAnimationFrame(() => moveCarouselTo(1, false));
}

function moveCarouselTo(newIndex, animate = true) {
  const track = document.getElementById("carouselTrack");
  const slides = track.querySelectorAll(".promo-slide");
  if (!slides.length) return;

  STATE.carouselIndex = newIndex;
  track.style.transition = animate ? "transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)" : "none";

  const activeSlide = slides[newIndex];
  const viewportWidth = document.querySelector(".promo-viewport").offsetWidth;
  const slideWidth = activeSlide.offsetWidth;
  const gap = 24;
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

function initCarouselTransitions() {
  const track = document.getElementById("carouselTrack");
  track.addEventListener("transitionend", () => {
    STATE.isCarouselMoving = false;
    const total = STATE.carouselSlides.length;
    if (STATE.carouselIndex === 0) {
      moveCarouselTo(total - 2, false);
    } else if (STATE.carouselIndex === total - 1) {
      moveCarouselTo(1, false);
    }
  });

  window.addEventListener("resize", () => {
    moveCarouselTo(STATE.carouselIndex, false);
  });
}

/* ============================================================================
   5. ВИТРИНЫ КАТАЛОГА (НОВЫЕ, ПОПУЛЯРНОЕ С ПЬЕДЕСТАЛОМ 1-3, ВСЕ БИТЫ)
   ============================================================================ */
function renderAllSections() {
  renderNewBeats();
  renderPopularBeats();
  renderFilteredAllBeats();
  syncPlayIconsEverywhere();
}

// Автоматически берём 4 последних бита с самым большим ID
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

// Ручной топ популярного: места 1, 2, 3 получают золото, серебро и бронзу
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
              <!-- Кнопка избранного слева от кнопки Play -->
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
            onerror="handleCoverError(this)"
          />
          <div class="row-play-overlay">
            <img
              src="${isCurrentPlaying ? "icons/pause.png" : "icons/play.png"}"
              alt="Play"
              class="custom-icon"
            />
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
   6. ЦЕНТРАЛЬНЫЕ МОДАЛЬНЫЕ ОКНА
   ============================================================================ */
function openModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.add("open");
}

function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.remove("open");
}

function openBeatInfoModal(beatId) {
  const beat = STATE.beats.find((b) => b.id === Number(beatId));
  if (!beat) return;

  const t = getLangData();
  const modal = document.getElementById("beatInfoModal");
  modal.dataset.activeBeatId = beat.id;

  const coverEl = document.getElementById("bmCover");
  coverEl.dataset.fallbackTried = "";
  coverEl.src = beat.cover;

  document.getElementById("bmTitle").textContent = beat.title;

  const specs = [beat.genre, beat.bpm ? `${beat.bpm} BPM` : "", beat.key, beat.detune].filter(Boolean);
  document.getElementById("bmSpecs").textContent = specs.join(" • ");

  document.getElementById("bmHashtags").innerHTML = beat.hashtags
    .map((tag) => `<span class="hash-pill">#${escapeHtml(String(tag).toLowerCase())}</span>`)
    .join("");

  syncBeatModalControls(beat.id);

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
              class="pill-btn ${inCart ? "" : "bordeaux"}"
              data-add-cart-beat="${beat.id}"
              data-add-cart-tier="${tier}"
              ${inCart ? "disabled" : ""}
            >
              ${escapeHtml(inCart ? t.btnInCart || "В корзине" : t.btnBuyNow || "Купить")}
            </button>
          </div>
        </div>
      `;
    })
    .join("");

  licListEl.querySelectorAll("[data-add-cart-beat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      addToCart(Number(btn.dataset.addCartBeat), btn.dataset.addCartTier);
      openBeatInfoModal(beat.id);
    });
  });

  openModal("beatInfoModal");
}

function syncBeatModalControls(beatId) {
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
   7. ИЗБРАННОЕ, КОРЗИНА, СКИДКА НА ПЕРВЫЙ ЗАКАЗ И ПРОМОКОДЫ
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

  const activeModalBeatId = Number(document.getElementById("beatInfoModal").dataset.activeBeatId);
  if (activeModalBeatId === id) {
    syncBeatModalControls(id);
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

function addToCart(beatId, tier) {
  const beat = STATE.beats.find((b) => b.id === Number(beatId));
  if (!beat) return;

  const exists = STATE.cart.some((item) => item.beatId === beat.id && item.tier === tier);
  if (exists) return;

  const rubPrice = (beat.prices && beat.prices[tier]) || CONFIG.defaultPrices[tier];
  STATE.cart.push({
    beatId: beat.id,
    title: beat.title,
    tier,
    rubPrice
  });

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

  if (!STATE.hasOrderedBefore) {
    msgEl.className = "promo-status-msg error";
    msgEl.textContent =
      t.promoFirstOrderConflict || "У вас уже действует скидка 15% на первый заказ (скидки не суммируются).";
    return;
  }

  const discountPercent = STATE.promocodes[code];
  if (discountPercent && Number(discountPercent) > 0) {
    STATE.appliedPromo = { code, percent: Number(discountPercent) };
    msgEl.className = "promo-status-msg success";
    msgEl.textContent = (t.promoApplied || "Промокод применён! Скидка {percent}%").replace(
      "{percent}",
      discountPercent
    );
    renderCart();
  } else {
    STATE.appliedPromo = null;
    msgEl.className = "promo-status-msg error";
    msgEl.textContent = t.promoInvalid || "Неверный или неактивный промокод";
    renderCart();
  }
}

function renderCart() {
  const t = getLangData();
  const listEl = document.getElementById("cartItemsList");
  const summaryEl = document.getElementById("cartSummaryBox");
  const promoBox = document.getElementById("promoCodeSection");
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
    btn.addEventListener("click", () => removeFromCart(Number(btn.dataset.removeCart)));
  });

  let discountPercent = 0;
  let discountLabel = "";

  if (!STATE.hasOrderedBefore) {
    discountPercent = CONFIG.firstOrderDiscountPercent;
    discountLabel = t.firstOrderDiscountName || "Скидка 15% на первый заказ";
  } else if (STATE.appliedPromo) {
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

function handleCheckout() {
  if (STATE.cart.length === 0) return;

  localStorage.setItem("schuur_ordered", "true");
  STATE.hasOrderedBefore = true;

  const orderLines = STATE.cart.map((item, i) => `${i + 1}. ${item.title} [${item.tier}] — ${item.rubPrice} ₽`);
  const messageText = encodeURIComponent(
    `Привет! Хочу оплатить заказ в schuur-store:\n\n${orderLines.join("\n")}`
  );

  STATE.cart = [];
  STATE.appliedPromo = null;
  saveCart();
  closeModal("cartModal");

  window.open(`${CONFIG.producerTelegramUrl}?text=${messageText}`, "_blank", "noopener,noreferrer");
}

/* ============================================================================
   8. НИЖНИЙ АУДИОПЛЕЕР И СИНХРОНИЗАЦИЯ ИКОНОК ПО ВСЕМУ САЙТУ
   ============================================================================ */
function initAudioPlayer() {
  const audio = document.getElementById("mainAudio");
  const seekBar = document.getElementById("spSeekBar");
  const volBar = document.getElementById("spVolumeBar");

  audio.volume = Number(volBar.value) || 0.85;

  audio.addEventListener("timeupdate", () => {
    if (!audio.duration) return;
    seekBar.value = (audio.currentTime / audio.duration) * 100;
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
  });

  volBar.addEventListener("input", () => {
    audio.volume = Number(volBar.value);
    audio.muted = audio.volume === 0;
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
  }

  syncPlayIconsEverywhere();
  const modalBeatId = Number(document.getElementById("beatInfoModal").dataset.activeBeatId);
  if (modalBeatId === id) {
    syncBeatModalControls(id);
  }
}

function playNextTrack() {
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
   9. ФИЛЬТРЫ И АДМИН-ГЕНЕРАТОР КАРТОЧЕК ДЛЯ BEATS.JSON (?admin=1)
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
   10. ОБРАБОТЧИКИ СОБЫТИЙ (КАЖДАЯ КНОПКА ОТВЕЧАЕТ СТРОГО ЗА СВОЮ ЗАДАЧУ)
   ============================================================================ */
function initEventListeners() {
  initCarouselTransitions();

  document.getElementById("logoBtn").addEventListener("click", () => {
    resetAllFilters();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  document.getElementById("homeBtn").addEventListener("click", () => {
    resetAllFilters();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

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
  document.getElementById("openLangSheetBtn").addEventListener("click", openLangSheet);
  document.getElementById("closeLangSheetBtn").addEventListener("click", closeLangSheet);
  document.getElementById("langSheetBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "langSheetBackdrop") closeLangSheet();
  });

  document.getElementById("carPrevBtn").addEventListener("click", () => {
    if (STATE.isCarouselMoving) return;
    STATE.isCarouselMoving = true;
    moveCarouselTo(STATE.carouselIndex - 1, true);
  });
  document.getElementById("carNextBtn").addEventListener("click", () => {
    if (STATE.isCarouselMoving) return;
    STATE.isCarouselMoving = true;
    moveCarouselTo(STATE.carouselIndex + 1, true);
  });

  document.getElementById("popNextBtn").addEventListener("click", () => {
    document.getElementById("popularScroller").scrollBy({ left: 480, behavior: "smooth" });
  });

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
      openBeatInfoModal(beatId);
    }
  });

  document.getElementById("bmPlayBtn").addEventListener("click", () => {
    const id = Number(document.getElementById("beatInfoModal").dataset.activeBeatId);
    if (id) togglePlayBeat(id);
  });
  document.getElementById("bmDemoBtn").addEventListener("click", () => {
    const id = Number(document.getElementById("beatInfoModal").dataset.activeBeatId);
    if (id) openDemoDownloadModal(id);
  });
  document.getElementById("bmFavBtn").addEventListener("click", () => {
    const id = Number(document.getElementById("beatInfoModal").dataset.activeBeatId);
    if (id) toggleFavorite(id);
  });

  document.getElementById("demoAgreeCheck").addEventListener("change", (e) => {
    document.getElementById("demoDownloadLink").classList.toggle("disabled-link", !e.target.checked);
  });

  document.getElementById("applyPromoBtn").addEventListener("click", applyPromoCode);
  document.getElementById("clearCartBtn").addEventListener("click", () => {
    STATE.cart = [];
    STATE.appliedPromo = null;
    saveCart();
  });
  document.getElementById("checkoutBtn").addEventListener("click", handleCheckout);

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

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
    if (STATE.currentBeatId) openBeatInfoModal(STATE.currentBeatId);
  });
  document.getElementById("spInfoBtn").addEventListener("click", () => {
    if (STATE.currentBeatId) openBeatInfoModal(STATE.currentBeatId);
  });
  document.getElementById("spMuteBtn").addEventListener("click", () => {
    const audio = document.getElementById("mainAudio");
    audio.muted = !audio.muted;
    syncVolumeIcon();
  });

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

