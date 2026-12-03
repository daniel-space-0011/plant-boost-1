/* PlantBoost Minimalist Storefront Interactions */
(function () {
  'use strict';

  const config = window.PlantBoostConfig || {
    isShopifyLive: false,
    currencySymbol: '₹',
    freeShippingThreshold: 49900,
    cartAddUrl: '/cart/add.js',
    cartChangeUrl: '/cart/change.js',
    cartUrl: '/cart.js'
  };

  function formatMoney(cents) {
    const amount = Number(cents) / 100;
    if (config.moneyFormat && typeof config.moneyFormat === 'string') {
      const clean = config.moneyFormat.replace(/<[^>]+>/g, '');
      const formattedVal = Number.isInteger(amount)
        ? amount.toLocaleString('en-IN')
        : amount.toFixed(2);
      return clean
        .replace(/\{\{\s*amount_no_decimals\s*\}\}/g, Math.round(amount).toLocaleString('en-IN'))
        .replace(/\{\{\s*amount_with_comma_separator\s*\}\}/g, formattedVal)
        .replace(/\{\{\s*amount_no_decimals_with_comma_separator\s*\}\}/g, Math.round(amount).toLocaleString('en-IN'))
        .replace(/\{\{\s*amount\s*\}\}/g, formattedVal);
    }
    const symbol = config.currencySymbol || '₹';
    return symbol + Math.round(amount).toLocaleString('en-IN');
  }

  /* 1. Gallery Thumbnails */
  const mainImg = document.getElementById('pb-main-image');
  const thumbs = document.querySelectorAll('[data-pb-thumb]');
  thumbs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const src = btn.getAttribute('data-pb-thumb');
      if (mainImg && src) {
        mainImg.src = src;
      }
      thumbs.forEach((t) => t.classList.remove('is-active'));
      btn.classList.add('is-active');
    });
  });

  /* 2. Variant & Cadence Price Sync */
  const variantInputs = document.querySelectorAll('input[name="pb_variant"]');
  const cadenceInputs = document.querySelectorAll('input[name="pb_cadence"]');
  const qtyInput = document.querySelector('[data-pb-qty-input]');
  const priceDisplay = document.querySelector('[data-pb-selected-price]');
  const stickyPrice = document.querySelector('[data-pb-sticky-price]');
  const stickyVariant = document.querySelector('[data-pb-sticky-variant]');

  function getSelectedState() {
    const checkedVariant = document.querySelector('input[name="pb_variant"]:checked');
    const checkedCadence = document.querySelector('input[name="pb_cadence"]:checked');
    const qty = Math.max(1, parseInt((qtyInput && qtyInput.value) || '1', 10));
    const basePrice = checkedVariant ? parseInt(checkedVariant.dataset.price || '69900', 10) : 69900;
    const isSub = checkedCadence && checkedCadence.value === 'subscribe';
    const unitPrice = isSub ? Math.round(basePrice * 0.85) : basePrice;

    return {
      id: checkedVariant ? checkedVariant.value : 'combo-2',
      title: checkedVariant ? checkedVariant.dataset.title : 'Complete Growth Combo',
      cadenceLabel: isSub ? 'Auto-refill (15% off)' : 'One-time purchase',
      unitPrice,
      qty,
      totalCents: unitPrice * qty
    };
  }

  function syncBuyBoxUI() {
    variantInputs.forEach((input) => {
      const card = input.closest('.pb-variant-card');
      if (card) card.classList.toggle('is-selected', input.checked);
    });
    cadenceInputs.forEach((input) => {
      const card = input.closest('.pb-cadence__option');
      if (card) card.classList.toggle('is-selected', input.checked);
    });

    const state = getSelectedState();
    const formatted = formatMoney(state.totalCents);
    if (priceDisplay) priceDisplay.textContent = formatted;
    if (stickyPrice) stickyPrice.textContent = formatted;
    if (stickyVariant) stickyVariant.textContent = `${state.title} · ${state.cadenceLabel}`;
  }

  variantInputs.forEach((el) => el.addEventListener('change', syncBuyBoxUI));
  cadenceInputs.forEach((el) => el.addEventListener('change', syncBuyBoxUI));

  const minusBtn = document.querySelector('[data-pb-qty-minus]');
  const plusBtn = document.querySelector('[data-pb-qty-plus]');
  if (minusBtn && qtyInput) {
    minusBtn.addEventListener('click', () => {
      qtyInput.value = Math.max(1, parseInt(qtyInput.value || '1', 10) - 1);
      syncBuyBoxUI();
    });
  }
  if (plusBtn && qtyInput) {
    plusBtn.addEventListener('click', () => {
      qtyInput.value = Math.min(20, parseInt(qtyInput.value || '1', 10) + 1);
      syncBuyBoxUI();
    });
  }
  if (qtyInput) {
    qtyInput.addEventListener('change', syncBuyBoxUI);
  }

  /* 2b. Preselect pack from URL query (?pack=micro|seaweed|garden) */
  const params = new URLSearchParams(window.location.search);
  const packParam = (params.get('pack') || '').toLowerCase();
  const packKeywords = {
    combo: ['combo-2', 'complete growth combo'],
    garden: ['garden-4', 'revival pack'],
    micro: ['micro-1', 'micronutrients'],
    seaweed: ['seaweed-1', 'seaweed']
  };
  if (packParam && packKeywords[packParam]) {
    const keys = packKeywords[packParam];
    const targetInput = Array.from(variantInputs).find((input) => {
      const val = (input.value || '').toLowerCase();
      const title = (input.dataset.title || '').toLowerCase();
      return keys.some((k) => val === k || title.includes(k));
    });
    if (targetInput) {
      targetInput.checked = true;
    }
  }
  syncBuyBoxUI();

  /* 3. Cart Drawer (Live Shopify AJAX + Offline Preview Fallback) */
  const drawer = document.querySelector('[data-pb-cart-drawer]');
  const backdrop = document.querySelector('[data-pb-cart-backdrop]');
  const cartItemsEl = document.querySelector('[data-pb-cart-items]');
  const cartFooterEl = document.querySelector('[data-pb-cart-footer]');
  const cartSubtotalEl = document.querySelector('[data-pb-cart-subtotal]');
  const cartCountEls = document.querySelectorAll('[data-pb-cart-count]');
  const shippingMsgEl = document.querySelector('[data-pb-shipping-msg]');
  const shippingFillEl = document.querySelector('[data-pb-shipping-fill]');

  let localCart = [];
  try {
    const saved = sessionStorage.getItem('pb_preview_cart');
    if (saved) localCart = JSON.parse(saved) || [];
  } catch (_e) {
    localCart = [];
  }
  function saveLocalCart() {
    try {
      sessionStorage.setItem('pb_preview_cart', JSON.stringify(localCart));
    } catch (_e) {}
  }

  function openCart() {
    if (drawer) drawer.hidden = false;
    if (backdrop) backdrop.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeCart() {
    if (drawer) drawer.hidden = true;
    if (backdrop) backdrop.hidden = true;
    document.body.style.overflow = '';
  }

  document.querySelectorAll('[data-pb-open-cart]').forEach((btn) => btn.addEventListener('click', openCart));
  document.querySelectorAll('[data-pb-close-cart]').forEach((btn) => btn.addEventListener('click', closeCart));
  if (backdrop) backdrop.addEventListener('click', closeCart);

  function renderCart(items, subtotalCents) {
    const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
    cartCountEls.forEach((el) => {
      el.textContent = String(totalCount);
    });

    const threshold = config.freeShippingThreshold || 49900;
    const progress = Math.min(100, Math.round((subtotalCents / threshold) * 100));
    if (shippingFillEl) shippingFillEl.style.width = `${progress}%`;
    if (shippingMsgEl) {
      if (subtotalCents >= threshold) {
        shippingMsgEl.innerHTML = 'You’ve unlocked <strong>Free Express Shipping</strong>!';
      } else {
        const remaining = formatMoney(threshold - subtotalCents);
        shippingMsgEl.innerHTML = `Add <strong>${remaining}</strong> more for <strong>Free Express Shipping</strong>.`;
      }
    }

    if (!items.length) {
      if (cartItemsEl) {
        cartItemsEl.innerHTML = `
          <div class="pb-cart-empty">
            <p>Your bag is currently empty.</p>
            <a href="#buy-box" class="pb-btn pb-btn--primary" data-pb-close-cart>Shop Complete Growth Combo</a>
          </div>
        `;
        cartItemsEl.querySelectorAll('[data-pb-close-cart]').forEach((b) => b.addEventListener('click', closeCart));
      }
      if (cartFooterEl) cartFooterEl.hidden = true;
      return;
    }

    if (cartItemsEl) {
      cartItemsEl.innerHTML = items
        .map(
          (item, idx) => `
          <div class="pb-cart-item">
            <img src="${item.image}" alt="${item.title}">
            <div>
              <div class="pb-cart-item__title">${item.title}</div>
              <div class="pb-cart-item__variant">${item.variantTitle}</div>
              <div class="pb-cart-item__controls">
                <button type="button" data-pb-item-dec="${idx}" aria-label="Decrease quantity">−</button>
                <span>${item.quantity}</span>
                <button type="button" data-pb-item-inc="${idx}" aria-label="Increase quantity">+</button>
              </div>
            </div>
            <strong>${formatMoney(item.linePrice)}</strong>
          </div>
        `
        )
        .join('');

      cartItemsEl.querySelectorAll('[data-pb-item-dec]').forEach((btn) => {
        btn.addEventListener('click', () => updateCartQty(parseInt(btn.dataset.pbItemDec, 10), -1));
      });
      cartItemsEl.querySelectorAll('[data-pb-item-inc]').forEach((btn) => {
        btn.addEventListener('click', () => updateCartQty(parseInt(btn.dataset.pbItemInc, 10), 1));
      });
    }

    if (cartSubtotalEl) cartSubtotalEl.textContent = formatMoney(subtotalCents);
    if (cartFooterEl) cartFooterEl.hidden = false;
  }

  let liveCartItems = [];

  function mapShopifyCart(cartData) {
    return (cartData.items || []).map((i) => ({
      title: i.product_title,
      variantTitle: i.variant_title || (i.properties && i.properties['Purchase Cadence']) || '',
      quantity: i.quantity,
      unitPrice: i.final_price,
      linePrice: i.final_line_price,
      image: i.image || (mainImg ? mainImg.src : '')
    }));
  }

  async function syncShopifyCart() {
    if (!config.isShopifyLive) return;
    try {
      const cartRes = await fetch(config.cartUrl);
      if (!cartRes.ok) return;
      const cartData = await cartRes.json();
      liveCartItems = mapShopifyCart(cartData);
      renderCart(liveCartItems, cartData.total_price || 0);
    } catch (_err) {
      // Ignore network errors outside live Shopify
    }
  }

  async function updateCartQty(index, delta) {
    if (config.isShopifyLive && liveCartItems[index]) {
      const nextQty = Math.max(0, liveCartItems[index].quantity + delta);
      try {
        const res = await fetch(config.cartChangeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ line: index + 1, quantity: nextQty })
        });
        if (res.ok) {
          const cartData = await res.json();
          liveCartItems = mapShopifyCart(cartData);
          renderCart(liveCartItems, cartData.total_price || 0);
          return;
        }
      } catch (_err) {}
    }

    const item = localCart[index];
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
      localCart.splice(index, 1);
    } else {
      item.linePrice = item.unitPrice * item.quantity;
    }
    const subtotal = localCart.reduce((s, i) => s + i.linePrice, 0);
    saveLocalCart();
    renderCart(localCart, subtotal);
  }

  if (config.isShopifyLive) {
    syncShopifyCart();
  } else if (localCart.length) {
    const initialSubtotal = localCart.reduce((s, i) => s + i.linePrice, 0);
    renderCart(localCart, initialSubtotal);
  }

  async function handleAddToCart() {
    const state = getSelectedState();
    const isNumericShopifyId = /^\d+$/.test(String(state.id));

    if (isNumericShopifyId && window.location.protocol.startsWith('http')) {
      try {
        const res = await fetch(config.cartAddUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: Number(state.id),
            quantity: state.qty,
            properties: { 'Purchase Cadence': state.cadenceLabel }
          })
        });
        if (res.ok) {
          await syncShopifyCart();
          openCart();
          return;
        }
      } catch (_err) {
        // Fall through to local preview cart state
      }
    }

    const existing = localCart.find((i) => i.id === state.id && i.variantTitle === state.cadenceLabel);
    if (existing) {
      existing.quantity += state.qty;
      existing.linePrice = existing.unitPrice * existing.quantity;
    } else {
      localCart.push({
        id: state.id,
        title: state.title,
        variantTitle: state.cadenceLabel,
        quantity: state.qty,
        unitPrice: state.unitPrice,
        linePrice: state.unitPrice * state.qty,
        image: mainImg ? mainImg.src : ''
      });
    }
    const subtotal = localCart.reduce((s, i) => s + i.linePrice, 0);
    saveLocalCart();
    renderCart(localCart, subtotal);
    openCart();
  }

  document.querySelectorAll('[data-pb-add-to-cart], [data-pb-sticky-trigger]').forEach((btn) => {
    btn.addEventListener('click', handleAddToCart);
  });

  /* 4. Sticky Add-To-Cart Visibility (only when scrolled past primary ATC & above footer) */
  const stickyBar = document.querySelector('[data-pb-sticky-atc]');
  const primaryAtcBtn = document.querySelector('[data-pb-add-to-cart]');
  const footerEl = document.querySelector('.pb-footer');
  if (stickyBar && primaryAtcBtn) {
    const updateStickyVisibility = () => {
      const btnRect = primaryAtcBtn.getBoundingClientRect();
      const passedAtc = btnRect.bottom < 0;
      const footerVisible = footerEl
        ? footerEl.getBoundingClientRect().top < window.innerHeight - 40
        : false;
      stickyBar.hidden = !(passedAtc && !footerVisible);
    };
    window.addEventListener('scroll', updateStickyVisibility, { passive: true });
    window.addEventListener('resize', updateStickyVisibility, { passive: true });
    updateStickyVisibility();
  }

  /* 5. Newsletter Preview Handling */
  const newsletterForm = document.querySelector('[data-pb-newsletter-form]');
  const newsletterStatus = document.querySelector('[data-pb-newsletter-status]');
  if (newsletterForm && newsletterStatus) {
    newsletterForm.addEventListener('submit', (e) => {
      // Only intercept if running in static preview (non-Shopify action)
      if (!newsletterForm.getAttribute('action') || newsletterForm.getAttribute('action') === '#') {
        e.preventDefault();
        const emailInput = newsletterForm.querySelector('input[type="email"]');
        const email = emailInput ? emailInput.value.trim() : '';
        if (!email) return;
        newsletterStatus.hidden = false;
        newsletterStatus.innerHTML = `<strong>Welcome to the PlantCare Club!</strong> Your 15% refill code <code>GROW15</code> has been sent to <strong>${email}</strong>.`;
        newsletterForm.reset();
      }
    });
  }

  /* 6. Home Reels Lightbox Modal (Supports Google Drive, YouTube/Shorts, & Direct MP4) */
  const reelModal = document.querySelector('[data-pb-reel-modal]');
  const reelMedia = document.querySelector('[data-pb-reel-media]') || document.querySelector('.pb-reel-modal__media');
  const reelTitle = document.querySelector('[data-pb-reel-title]');
  const reelNote = document.querySelector('[data-pb-reel-note]');
  const reelExt = document.querySelector('[data-pb-reel-ext]');

  function resolveVideoEmbed(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    const url = rawUrl.trim();
    if (!url) return null;

    // Google Drive file link -> /preview iframe
    const driveMatch = url.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i) || url.match(/drive\.google\.com\/open\?id=([^&#]+)/i);
    if (driveMatch && driveMatch[1]) {
      return {
        type: 'iframe',
        embedUrl: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
        rawUrl: url
      };
    }

    // YouTube / Shorts -> /embed/ iframe
    const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i);
    if (ytMatch && ytMatch[1]) {
      return {
        type: 'iframe',
        embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0`,
        rawUrl: url
      };
    }

    // Direct video file or Shopify CDN video
    if (/\.(mp4|webm|mov)(\?|$)/i.test(url) || url.includes('/videos/')) {
      return {
        type: 'video',
        embedUrl: url,
        rawUrl: url
      };
    }

    return null;
  }

  function clearReelMedia() {
    if (!reelMedia) return;
    reelMedia.innerHTML = '';
  }

  function closeReelModal() {
    if (!reelModal) return;
    reelModal.hidden = true;
    clearReelMedia();
    if (reelExt) {
      reelExt.hidden = true;
      reelExt.href = '#';
    }
    document.body.style.overflow = '';
  }

  document.querySelectorAll('[data-pb-reel-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!reelModal) return;
      const title = btn.dataset.reelTitle || 'PlantBoost Reel';
      const note = btn.dataset.reelNote || '';
      const posterSrc = btn.dataset.reelImg || '';
      const videoInfo = resolveVideoEmbed(btn.dataset.reelVideo || '');

      clearReelMedia();
      if (reelMedia) {
        if (videoInfo && videoInfo.type === 'iframe') {
          const iframe = document.createElement('iframe');
          iframe.src = videoInfo.embedUrl;
          iframe.title = title;
          iframe.allow = 'autoplay; encrypted-media; fullscreen';
          iframe.allowFullscreen = true;
          iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
          reelMedia.appendChild(iframe);
        } else if (videoInfo && videoInfo.type === 'video') {
          const video = document.createElement('video');
          video.controls = true;
          video.autoplay = true;
          video.playsInline = true;
          if (posterSrc) video.poster = posterSrc;
          const source = document.createElement('source');
          source.src = videoInfo.embedUrl;
          video.appendChild(source);
          reelMedia.appendChild(video);
        } else {
          const img = document.createElement('img');
          img.src = posterSrc;
          img.alt = title;
          reelMedia.appendChild(img);
        }
      }

      if (reelExt) {
        if (videoInfo && videoInfo.rawUrl) {
          reelExt.href = videoInfo.rawUrl;
          reelExt.hidden = false;
        } else {
          reelExt.hidden = true;
          reelExt.href = '#';
        }
      }

      if (reelTitle) reelTitle.textContent = title;
      if (reelNote) reelNote.textContent = note;
      reelModal.hidden = false;
      document.body.style.overflow = 'hidden';
    });
  });

  document.querySelectorAll('[data-pb-reel-close]').forEach((btn) => {
    btn.addEventListener('click', closeReelModal);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && reelModal && !reelModal.hidden) {
      closeReelModal();
    }
  });
})();
