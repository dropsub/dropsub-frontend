/* dropsub-rights.js
 * Shared rights confirmation module for every upload path.
 * Usage:
 *   var r = DropSubRights.create();
 *   r.mount(containerElement);       // renders UI, fetches agreement
 *   r.onChange(function(ok) { ... }); // fires when confirmed state changes
 *   // On each new batch (modal open):
 *   r.reset();
 *   // Before sending the upload request:
 *   var payload = r.getPayload(); // null if not confirmed
 *   // After an upload error response:
 *   r.handleBackendError(errorCode);
 */
(function (global) {
  'use strict';

  var API_BASE = 'https://api.dropsub.com';
  var _stylesInjected = false;

  function _injectStyles() {
    if (_stylesInjected) return;
    _stylesInjected = true;
    var s = document.createElement('style');
    s.id = 'dsr-styles';
    s.textContent = [
      '.dsr-label{display:flex;align-items:flex-start;gap:10px;cursor:pointer;font-size:.82rem;color:#0E0E0E;line-height:1.5;font-weight:600;margin-bottom:10px;}',
      '.dsr-checkbox{margin-top:2px;accent-color:#0E0E0E;width:18px;height:18px;flex-shrink:0;cursor:pointer;}',
      '.dsr-checkbox:focus-visible{outline:2px solid #0E0E0E;outline-offset:2px;}',
      '.dsr-box{background:#DFDDDA;border:1px solid #C9C6C0;border-radius:12px;padding:16px;}',
      '.dsr-text{font-size:.875rem;color:#2B2B2B;line-height:1.6;margin:0;}',
      '.dsr-policy{font-size:.78rem;color:#5A5651;line-height:1.6;margin:8px 0 0;}',
      '.dsr-tos{font-size:.8rem;color:#1F7A4A;text-decoration:underline;display:inline-block;margin-top:8px;}',
      '.dsr-loaderr{padding:10px 12px;background:rgba(255,79,106,.06);border:1px solid rgba(255,79,106,.25);border-radius:8px;color:#ff4f6a;font-size:.73rem;font-weight:600;margin-top:8px;}',
      '.dsr-err{color:#ff4f6a;font-size:.73rem;font-weight:600;margin-top:6px;}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function RightsInstance() {
    this._version    = null;
    this._batchId    = crypto.randomUUID();
    this._loadError  = false;
    this._type       = '';
    this._checkbox   = null;
    this._textEl     = null;
    this._boxEl      = null;
    this._loadErrEl  = null;
    this._errEl      = null;
    this._callbacks  = [];
  }

  RightsInstance.prototype.mount = function (containerEl, opts) {
    opts = opts || {};
    this._type      = opts.type || '';
    this._batchId   = crypto.randomUUID();
    this._version   = null;
    this._loadError = false;

    containerEl.innerHTML = [
      '<label class="dsr-label">',
        '<input type="checkbox" class="dsr-checkbox">',
        ' I confirm the statement below for this upload.',
      '</label>',
      '<div class="dsr-box">',
        '<p class="dsr-text">Loading agreement…</p>',
        '<p class="dsr-policy">DropSub has a strict no-adult-content policy. Uploads are subject to AI content moderation review.</p>',
        '<a class="dsr-tos" href="dropsub-terms.html">Terms of Service</a>',
      '</div>',
      '<div class="dsr-loaderr" style="display:none;">We could not load the upload agreement. Refresh the page and try again.</div>',
      '<div class="dsr-err" style="display:none;"></div>'
    ].join('');

    this._checkbox  = containerEl.querySelector('.dsr-checkbox');
    this._textEl    = containerEl.querySelector('.dsr-text');
    this._boxEl     = containerEl.querySelector('.dsr-box');
    this._loadErrEl = containerEl.querySelector('.dsr-loaderr');
    this._errEl     = containerEl.querySelector('.dsr-err');

    var self = this;
    this._checkbox.addEventListener('change', function () {
      if (self._errEl) self._errEl.style.display = 'none';
      self._notify();
    });

    _injectStyles();
    this._fetch();
  };

  RightsInstance.prototype.reset = function () {
    this._batchId = crypto.randomUUID();
    if (this._checkbox) this._checkbox.checked = false;
    if (this._errEl)    this._errEl.style.display = 'none';
    this._notify();
  };

  RightsInstance.prototype.isConfirmed = function () {
    return !this._loadError && !!this._version && !!(this._checkbox && this._checkbox.checked);
  };

  RightsInstance.prototype.getPayload = function () {
    if (!this.isConfirmed()) return null;
    return { rights_confirmed: true, attestation_version: this._version, batch_id: this._batchId };
  };

  RightsInstance.prototype.onChange = function (cb) {
    this._callbacks.push(cb);
  };

  RightsInstance.prototype.handleBackendError = function (code) {
    if (code === 'RIGHTS_CONFIRMATION_REQUIRED') {
      this._showError('Please confirm you have the rights to upload this content.');
    } else if (code === 'ATTESTATION_VERSION_MISMATCH') {
      this._version = null;
      if (this._checkbox) this._checkbox.checked = false;
      this._notify();
      this._fetch();
      this._showError('The upload agreement has changed. Please review and confirm again.');
    }
  };

  RightsInstance.prototype._showError = function (msg) {
    if (this._errEl) { this._errEl.textContent = msg; this._errEl.style.display = ''; }
  };

  RightsInstance.prototype._notify = function () {
    var confirmed = this.isConfirmed();
    this._callbacks.forEach(function (cb) { try { cb(confirmed); } catch (e) {} });
  };

  // Like mount() but uses pre-fetched version/text instead of calling the API.
  // Use on unauthenticated pages that receive attestation data from another endpoint.
  RightsInstance.prototype.mountWithData = function (containerEl, data) {
    this._batchId   = crypto.randomUUID();
    this._version   = null;
    this._loadError = false;

    containerEl.innerHTML = [
      '<label class="dsr-label">',
        '<input type="checkbox" class="dsr-checkbox">',
        ' I confirm the statement below for this upload.',
      '</label>',
      '<div class="dsr-box">',
        '<p class="dsr-text"></p>',
        '<p class="dsr-policy">DropSub has a strict no-adult-content policy. Uploads are subject to AI content moderation review.</p>',
        '<a class="dsr-tos" href="dropsub-terms.html">Terms of Service</a>',
      '</div>',
      '<div class="dsr-loaderr" style="display:none;">We could not load the upload agreement. Refresh the page and try again.</div>',
      '<div class="dsr-err" style="display:none;"></div>'
    ].join('');

    this._checkbox  = containerEl.querySelector('.dsr-checkbox');
    this._textEl    = containerEl.querySelector('.dsr-text');
    this._boxEl     = containerEl.querySelector('.dsr-box');
    this._loadErrEl = containerEl.querySelector('.dsr-loaderr');
    this._errEl     = containerEl.querySelector('.dsr-err');

    var self = this;
    this._checkbox.addEventListener('change', function () {
      if (self._errEl) self._errEl.style.display = 'none';
      self._notify();
    });

    _injectStyles();

    if (data && data.version && data.text) {
      this._version = data.version;
      if (this._textEl) this._textEl.textContent = data.text;
    } else {
      this._loadError = true;
      if (this._boxEl)     this._boxEl.style.display = 'none';
      if (this._loadErrEl) this._loadErrEl.style.display = '';
    }
    this._notify();
  };

  RightsInstance.prototype._fetch = function () {
    var self = this;
    this._loadError = false;
    this._version   = null;
    if (this._textEl)    this._textEl.textContent = 'Loading agreement…';
    if (this._boxEl)     this._boxEl.style.display = '';
    if (this._loadErrEl) this._loadErrEl.style.display = 'none';

    var url = API_BASE + '/api/rights-attestation' + (this._type === 'collab' ? '?type=collab' : '');
    fetch(url)
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (data) {
        self._version = data.version;
        if (self._textEl) self._textEl.textContent = data.text;
        self._notify();
      })
      .catch(function () {
        self._loadError = true;
        self._version   = null;
        if (self._boxEl)     self._boxEl.style.display = 'none';
        if (self._loadErrEl) self._loadErrEl.style.display = '';
        self._notify();
      });
  };

  global.DropSubRights = {
    create: function () { return new RightsInstance(); }
  };
})(window);
