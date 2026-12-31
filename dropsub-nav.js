// dropsub-nav.js  v20261230d
// Shared top-nav component. Call DropSubNav.mount(containerSelector, options).
// options.me          - pre-fetched /api/auth/me response (skips fetch)
// options.memberships - pre-fetched /api/team/my-memberships response (skips fetch)
// options.activeKey   - override active-item key (string | null | undefined=auto-detect)
(function () {
  'use strict';

  var API = 'https://api.dropsub.com';

  var PAGE_ACTIVE = {
    'dropsub-fan-dashboard':      'following',
    'dropsub-subscriptions':      'following',
    'dropsub-discover':           'discover',
    'dropsub-artist-dashboard':   'dashboard',
    'dropsub-artist-analytics':   'dashboard',
    'dropsub-artist-drops':       'dashboard',
    'dropsub-artist-profile':     'dashboard',
    'dropsub-artist-subscribers': 'dashboard',
    'dropsub-payout-settings':    'dashboard',
    'dropsub-team-access':        'dashboard',
    'dropsub-admin':              'admin'
    // dropsub-account-settings  → not listed → no active item
    // dropsub-content-viewer    → not listed → no active item
    // dropsub-artist            → not listed → no active item
  };

  function currentPageKey() {
    var seg = window.location.pathname.split('/').pop().replace(/\.html$/i, '');
    return PAGE_ACTIVE[seg] || null;
  }

  function getToken() {
    if (window.DropSubSession) return DropSubSession.getToken();
    return localStorage.getItem('access_token') || sessionStorage.getItem('access_token');
  }

  function mount(containerSelector, options) {
    var container = document.querySelector(containerSelector);
    if (!container) return;

    var opts      = options || {};
    var activeKey = opts.activeKey !== undefined ? opts.activeKey : currentPageKey();
    var cls       = container.classList.contains('nav-tabs') ? 'nav-tab' : 'nav-link';

    function makeLink(label, href, key) {
      var el       = document.createElement('a');
      el.className = cls;
      el.href      = href;
      el.textContent = label;
      if (key && key === activeKey) {
        el.classList.add('active');
        el.setAttribute('aria-current', 'page');
      }
      return el;
    }

    // Render static items immediately - no layout shift on these two
    container.innerHTML = '';
    container.appendChild(makeLink('Following', 'dropsub-fan-dashboard.html', 'following'));
    container.appendChild(makeLink('Discover',  'dropsub-discover.html',      'discover'));

    var token = getToken();
    if (!token) return;

    var mePromise = opts.me
      ? Promise.resolve(opts.me)
      : fetch(API + '/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; });

    var membershipsPromise = opts.memberships
      ? Promise.resolve(opts.memberships)
      : fetch(API + '/api/team/my-memberships', { headers: { Authorization: 'Bearer ' + token } })
          .then(function (r) { return r.ok ? r.json() : { memberships: [] }; })
          .catch(function () { return { memberships: [] }; });

    Promise.all([mePromise, membershipsPromise]).then(function (res) {
      var meData      = res[0];
      var mData       = res[1];
      if (!meData) return;

      var user        = meData.user || meData;
      var memberships = (mData && mData.memberships) || [];

      var dashHref = null;
      if (user.artist) {
        if (user.role === 'fan' && user.artist.id) {
          dashHref = 'dropsub-artist-dashboard.html?artist_id=' + encodeURIComponent(user.artist.id);
        } else {
          dashHref = 'dropsub-artist-dashboard.html';
        }
      } else if (memberships.length === 1) {
        dashHref = 'dropsub-artist-dashboard.html?artist_id=' + encodeURIComponent(memberships[0].artist_id);
      } else if (memberships.length > 1) {
        dashHref = 'dropsub-team-access.html';
      }

      if (dashHref !== null) {
        container.appendChild(makeLink('Dashboard', dashHref, 'dashboard'));
      }

      if (user.is_admin === true) {
        container.appendChild(makeLink('Admin', 'dropsub-admin.html', 'admin'));
      }
    });
    // On API failure, Following + Discover remain - graceful degradation
  }

  window.DropSubNav = { mount: mount };
}());
