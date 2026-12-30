/* dropsub-session.js — single source of truth for auth session storage
 * Exposes window.DropSubSession: clear(), save(session, remember), getToken()
 */
(function () {
  'use strict';

  var IDENTITY_KEYS = [
    'access_token', 'refresh_token', 'expires_at',
    'user', 'ds_profile', 'dropsub_token'
  ];

  var FLOW_KEYS = ['ds_oauth_intent'];

  var CACHE_KEYS_EXACT = ['ds_shell_v1'];

  /* Removes all session, flow, and cache keys from both storages. */
  function clear() {
    var all = IDENTITY_KEYS.concat(FLOW_KEYS).concat(CACHE_KEYS_EXACT);
    all.forEach(function (k) {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    });
    /* Sweep dynamic per-artist keys: ds_stats_* and ds_wb_* */
    [localStorage, sessionStorage].forEach(function (store) {
      var remove = [];
      for (var i = 0; i < store.length; i++) {
        var k = store.key(i);
        if (k && (k.indexOf('ds_stats_') === 0 || k.indexOf('ds_wb_') === 0)) {
          remove.push(k);
        }
      }
      remove.forEach(function (k) { store.removeItem(k); });
    });
  }

  /* Writes session to one storage only; always clears the other first. */
  function save(session, remember) {
    clear();
    var store = remember ? localStorage : sessionStorage;
    store.setItem('access_token', session.access_token);
    store.setItem('user', JSON.stringify(session.user));
    store.setItem('ds_profile', JSON.stringify(session.user));
    if (session.refresh_token) store.setItem('refresh_token', session.refresh_token);
    if (session.expires_at)    store.setItem('expires_at',    String(session.expires_at));
  }

  /* Returns the token from whichever storage holds it. */
  function getToken() {
    return localStorage.getItem('access_token') ||
           sessionStorage.getItem('access_token') || '';
  }

  window.DropSubSession = { clear: clear, save: save, getToken: getToken };
})();
