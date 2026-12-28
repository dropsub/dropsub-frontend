/* dropsub-artist-shell.js — shared sidebar + badge loader for artist pages
 * Exposes window.DropSubShell.init()
 * No dependencies, plain ES5-compatible IIFE with Promise-based fetch.
 */
(function () {
  'use strict';

  var API       = 'https://api.dropsub.com';
  var CACHE_KEY = 'ds_shell_v1';
  var CACHE_TTL = 60000; // 60 s

  /* ── Token ──────────────────────────────────────────── */
  function getToken() {
    return localStorage.getItem('access_token') ||
           sessionStorage.getItem('access_token') || '';
  }

  /* ── Money formatter ────────────────────────────────── */
  /* formatMoney(cents) → "$X.XX" — cents-to-dollars conversion here only */
  function formatMoney(cents) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency', currency: 'USD',
      minimumFractionDigits: 2, maximumFractionDigits: 2
    }).format((cents || 0) / 100);
  }

  /* formatDollars(dollars) → "$X.XX" — already in dollars (stripe-balance) */
  function formatDollars(dollars) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency', currency: 'USD',
      minimumFractionDigits: 2, maximumFractionDigits: 2
    }).format(dollars || 0);
  }

  /* ── SessionStorage cache ───────────────────────────── */
  function getCache() {
    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj || Date.now() - obj.ts > CACHE_TTL) return null;
      return obj.data;
    } catch (e) { return null; }
  }

  function setCache(data) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data }));
    } catch (e) {}
  }

  /* ── DOM helpers ────────────────────────────────────── */
  function setText(selector, value) {
    document.querySelectorAll(selector).forEach(function (el) {
      el.textContent = value;
    });
  }

  function setBadge(attr, value) {
    document.querySelectorAll('[data-badge="' + attr + '"]').forEach(function (el) {
      if (value == null) { el.style.display = 'none'; return; }
      el.textContent = value;
      el.style.display = '';
    });
  }

  function setAvatar(attr, url, initials) {
    document.querySelectorAll('[data-shell="' + attr + '"]').forEach(function (el) {
      if (url) {
        var img = document.createElement('img');
        img.src = url;
        img.alt = '';
        img.style.cssText = 'width:100%;height:100%;border-radius:50%;object-fit:cover;';
        img.onerror = function () { img.remove(); el.textContent = initials; };
        el.innerHTML = '';
        el.appendChild(img);
      } else {
        el.textContent = initials;
      }
    });
  }

  /* ── Apply loaded data to DOM ───────────────────────── */
  function applyData(d) {
    var profile = d.profile || {};
    var artist  = d.artist  || {};

    /* Avatar: artist photo first, then profile photo, then initials */
    var avatarUrl   = artist.avatar_url || profile.avatar_url || '';
    var profileName = profile.full_name || profile.name || profile.username || '';
    var initials    = profileName.split(' ').filter(Boolean)
      .map(function (w) { return w[0]; }).join('').toUpperCase().slice(0, 2) || '?';

    var artistName  = artist.name || profileName;
    var role        = profile.role || '';
    var roleDisplay = role ? role.charAt(0).toUpperCase() + role.slice(1) : '';

    setAvatar('artist-avatar',  avatarUrl, initials);
    setAvatar('header-avatar',  avatarUrl, initials);

    setText('[data-shell="artist-name"]', artistName);
    setText('[data-shell="role"]',        roleDisplay);

    /* Revenue (this month) — stats.revenue_cents is in CENTS */
    var stats = d.stats || {};
    setText('[data-shell="revenue-month"]',
      stats.revenue_cents != null ? formatMoney(stats.revenue_cents) : '$0.00');

    /* Subscribers */
    var subs = stats.subscribers;
    setText('[data-shell="subscribers"]',
      subs != null ? subs.toLocaleString('en-US') : '0');

    /* Drops badge — count of active (is_published) folders */
    setBadge('drops', d.drops_count != null ? d.drops_count : null);

    /* Subscribers badge */
    setBadge('subscribers', subs != null ? subs.toLocaleString('en-US') : null);

    /* Payouts badge — available is DOLLARS (stripe-balance divides by 100) */
    setBadge('payouts', d.available != null ? formatDollars(d.available) : null);
  }

  /* ── Load from API ──────────────────────────────────── */
  function load() {
    var tok = getToken();
    if (!tok) return Promise.resolve();

    return fetch(API + '/api/auth/me', {
      headers: { Authorization: 'Bearer ' + tok }
    })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (meData) {
      if (!meData || !meData.user) return;
      var user     = meData.user;
      var artist   = user.artist || null;
      var artistId = artist ? artist.id : (user.artist_id || null);

      var shellData = { profile: user, artist: artist, stats: {}, drops_count: null, available: null };

      if (!artistId) {
        setCache(shellData);
        applyData(shellData);
        return;
      }

      return Promise.all([
        fetch(API + '/api/artists/' + artistId + '/dashboard', {
          headers: { Authorization: 'Bearer ' + tok }
        }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),

        fetch(API + '/api/artists/' + artistId + '/stripe-balance', {
          headers: { Authorization: 'Bearer ' + tok }
        }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      ])
      .then(function (results) {
        var dashData    = results[0];
        var balanceData = results[1];

        if (dashData && dashData.stats) {
          shellData.stats = dashData.stats;
        }
        if (dashData && Array.isArray(dashData.folders)) {
          shellData.drops_count = dashData.folders.filter(function (f) {
            return f.is_published !== false;
          }).length;
        }
        /* available is already in dollars — do NOT divide by 100 again */
        if (balanceData && balanceData.available != null) {
          shellData.available = balanceData.available;
        }

        setCache(shellData);
        applyData(shellData);
      });
    })
    .catch(function () {});
  }

  /* ── Public API ─────────────────────────────────────── */
  function init() {
    var cached = getCache();
    if (cached) { applyData(cached); return; }
    load();
  }

  window.DropSubShell = { init: init, _load: load };
})();
