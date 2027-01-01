(function () {
  const data = window.ORTHOSIGHT_GUIDE;
  if (!data) return;

  const navEl = document.getElementById('chapterNav');
  const cheatEl = document.getElementById('cheatSheet');
  const rootEl = document.getElementById('chaptersRoot');
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxCaption = document.getElementById('lightboxCaption');

  // 1. Render Cheat Sheet
  cheatEl.innerHTML = data.cheatSheet
    .map(
      (c) => `
      <article class="cheat-card">
        <span class="cheat-symbol">${c.symbol}</span>
        <h3>${c.title}</h3>
        <p>${c.desc}</p>
      </article>`
    )
    .join('');

  // 2. Render Top Chapter Nav
  const allChapters = [...data.chapters, data.mobileChapter];
  navEl.innerHTML = allChapters
    .map(
      (ch, idx) =>
        `<a class="nav-pill${idx === 0 ? ' active' : ''}" href="#${ch.id}" data-nav="${ch.id}">${ch.shortTitle}</a>`
    )
    .join('');

  // 3. Render Desktop Chapters (Chapters 1–5)
  const renderFigure = (fig, figKey) => {
    const first = fig.hotspots[0];
    const pinsHtml = fig.hotspots
      .map(
        (h, i) => `
        <button
          type="button"
          class="pin${i === 0 ? ' active' : ''}"
          style="left:${h.x}%;top:${h.y}%;"
          data-fig="${figKey}"
          data-pin="${i}"
          aria-label="Hotspot ${i + 1}: ${h.title}"
        >${i + 1}</button>`
      )
      .join('');

    const legendHtml = fig.hotspots
      .map(
        (h, i) => `
        <button
          type="button"
          class="legend-item${i === 0 ? ' active' : ''}"
          data-fig="${figKey}"
          data-pin="${i}"
        >
          <span class="legend-num">${i + 1}</span>
          <div>
            <strong>${h.title}</strong>
            <span>${h.desc}</span>
          </div>
        </button>`
      )
      .join('');

    return `
      <div class="figure-card" data-figure-card="${figKey}">
        <div class="figure-top">
          <h3>${fig.title}</h3>
          <button
            type="button"
            class="btn btn-ghost no-print"
            data-zoom-src="${fig.src}"
            data-zoom-caption="${fig.title}"
          >Zoom Fullscreen</button>
        </div>
        <div class="stage" data-zoom-dbl="${fig.src}" data-zoom-caption="${fig.title}">
          <img src="${fig.src}" alt="${fig.alt}" loading="lazy" />
          ${pinsHtml}
        </div>
        <div class="active-callout" data-callout="${figKey}">
          <span class="active-callout-badge">1</span>
          <div>
            <strong>${first.title}</strong>
            <p>${first.desc}</p>
          </div>
        </div>
        <div class="legend-grid">${legendHtml}</div>
      </div>`;
  };

  let html = '';
  data.chapters.forEach((ch) => {
    const figuresHtml = ch.figures
      .map((fig, fi) => renderFigure(fig, `${ch.id}-f${fi}`))
      .join('');

    html += `
      <section class="chapter" id="${ch.id}">
        <div class="chapter-header">
          <div class="chapter-num">${ch.num}</div>
          <div>
            <h2>${ch.title}</h2>
            <p>${ch.subtitle}</p>
          </div>
        </div>
        <div class="figure-stack">${figuresHtml}</div>
        <div class="try-box">
          <span class="try-tag">Try It Yourself</span>
          <p>${ch.tryIt}</p>
        </div>
      </section>`;
  });

  // 4. Render Chapter 6 (Interactive Phone-Frame Switcher + Print Strip)
  const mc = data.mobileChapter;
  const firstScreen = mc.screens[0];
  const tabsHtml = mc.screens
    .map(
      (s, i) =>
        `<button type="button" class="mobile-tab${i === 0 ? ' active' : ''}" data-mobile-idx="${i}">${s.tabLabel}</button>`
    )
    .join('');

  const printStripHtml = mc.screens
    .map(
      (s) => `
      <div class="print-mobile-card">
        <img src="${s.src}" alt="${s.title}" />
        <strong>${s.tabLabel} — ${s.title}</strong>
        <p>${s.desc}</p>
      </div>`
    )
    .join('');

  html += `
    <section class="chapter" id="${mc.id}">
      <div class="chapter-header">
        <div class="chapter-num">${mc.num}</div>
        <div>
          <h2>${mc.title}</h2>
          <p>${mc.subtitle}</p>
        </div>
      </div>

      <div class="mobile-showcase">
        <div class="phone-bezel">
          <div class="phone-screen">
            <img
              id="mobileScreenImg"
              src="${firstScreen.src}"
              alt="${firstScreen.title}"
              data-zoom-src="${firstScreen.src}"
              data-zoom-caption="Mobile ${firstScreen.tabLabel} — ${firstScreen.title}"
            />
          </div>
        </div>

        <div>
          <div class="mobile-tabs" id="mobileTabs">${tabsHtml}</div>
          <div class="mobile-panel" id="mobilePanel">
            <h3>${firstScreen.title}</h3>
            <p>${firstScreen.desc}</p>
            <ul class="mobile-bullets">
              ${firstScreen.bullets.map((b) => `<li>${b}</li>`).join('')}
            </ul>
          </div>
        </div>
      </div>

      <div class="print-mobile-strip">${printStripHtml}</div>

      <div class="try-box">
        <span class="try-tag">Try It Yourself</span>
        <p>${mc.tryIt}</p>
      </div>
    </section>`;

  rootEl.innerHTML = html;

  // 5. Lookup map for hotspot updates
  const figLookup = {};
  data.chapters.forEach((ch) => {
    ch.figures.forEach((fig, fi) => {
      figLookup[`${ch.id}-f${fi}`] = fig;
    });
  });

  const selectHotspot = (figKey, pinIdx) => {
    const card = document.querySelector(`[data-figure-card="${figKey}"]`);
    const fig = figLookup[figKey];
    if (!card || !fig || !fig.hotspots[pinIdx]) return;

    card.querySelectorAll('[data-pin]').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.pin) === pinIdx);
    });

    const spot = fig.hotspots[pinIdx];
    const callout = card.querySelector(`[data-callout="${figKey}"]`);
    if (callout) {
      callout.querySelector('.active-callout-badge').textContent = String(pinIdx + 1);
      callout.querySelector('strong').textContent = spot.title;
      callout.querySelector('p').textContent = spot.desc;
    }
  };

  // 6. Delegated Click / Double-Click Handlers
  document.addEventListener('click', (e) => {
    const pinTarget = e.target.closest('[data-pin]');
    if (pinTarget) {
      selectHotspot(pinTarget.dataset.fig, Number(pinTarget.dataset.pin));
      return;
    }

    const mobTab = e.target.closest('[data-mobile-idx]');
    if (mobTab) {
      const idx = Number(mobTab.dataset.mobileIdx);
      const s = mc.screens[idx];
      if (!s) return;
      document.querySelectorAll('[data-mobile-idx]').forEach((b, bi) => {
        b.classList.toggle('active', bi === idx);
      });
      const img = document.getElementById('mobileScreenImg');
      img.src = s.src;
      img.alt = s.title;
      img.dataset.zoomSrc = s.src;
      img.dataset.zoomCaption = `Mobile ${s.tabLabel} — ${s.title}`;
      document.getElementById('mobilePanel').innerHTML = `
        <h3>${s.title}</h3>
        <p>${s.desc}</p>
        <ul class="mobile-bullets">${s.bullets.map((b) => `<li>${b}</li>`).join('')}</ul>`;
      return;
    }

    const zoomBtn = e.target.closest('[data-zoom-src]');
    if (zoomBtn) {
      openLightbox(zoomBtn.dataset.zoomSrc, zoomBtn.dataset.zoomCaption || '');
      return;
    }

    if (e.target.closest('[data-close-lightbox]')) {
      closeLightbox();
    }
  });

  document.addEventListener('dblclick', (e) => {
    const stage = e.target.closest('[data-zoom-dbl]');
    if (stage && !e.target.closest('.pin')) {
      openLightbox(stage.dataset.zoomDbl, stage.dataset.zoomCaption || '');
    }
  });

  // 7. Lightbox & Print Controls
  function openLightbox(src, caption) {
    lightboxImg.src = src;
    lightboxImg.alt = caption;
    lightboxCaption.textContent = caption;
    lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    lightbox.hidden = true;
    lightboxImg.src = '';
    document.body.style.overflow = '';
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !lightbox.hidden) closeLightbox();
  });

  document.getElementById('printBtn').addEventListener('click', () => window.print());

  // 8. Scroll-Spy for Sticky Chapter Nav
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const id = entry.target.id;
        document.querySelectorAll('[data-nav]').forEach((a) => {
          a.classList.toggle('active', a.dataset.nav === id);
        });
      });
    },
    { rootMargin: '-25% 0px -65% 0px' }
  );
  allChapters.forEach((ch) => {
    const el = document.getElementById(ch.id);
    if (el) observer.observe(el);
  });
})();
