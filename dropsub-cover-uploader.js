/* dropsub-cover-uploader.js
 * Exposes window.DropSubCover.openCoverUploader(folder, onDone)
 * folder: { id, name, cover_url }
 * onDone(newCoverUrlOrNull) — called after save or remove; null means removed
 */
(function () {
  'use strict';

  var API = 'https://api.dropsub.com';
  var MAX_BYTES = 5 * 1024 * 1024;
  var ACCEPT_MIME = ['image/jpeg', 'image/png', 'image/webp'];

  /* ── Token ──────────────────────────────────────────────────── */
  function getToken() {
    return localStorage.getItem('access_token') ||
           sessionStorage.getItem('access_token') || '';
  }

  /* ── Inject styles once ─────────────────────────────────────── */
  var _stylesInjected = false;
  function injectStyles() {
    if (_stylesInjected) return;
    _stylesInjected = true;
    var s = document.createElement('style');
    s.textContent = [
      '.dsc-overlay{display:none;position:fixed;inset:0;z-index:9000;background:rgba(14,14,14,.85);backdrop-filter:blur(8px);align-items:center;justify-content:center;padding:20px;}',
      '.dsc-overlay.open{display:flex;}',
      '.dsc-modal{background:#DFDDDA;border:1px solid #DFDDDA;border-radius:16px;width:100%;max-width:520px;max-height:92vh;overflow-y:auto;box-shadow:0 32px 80px rgba(0,0,0,.5);animation:dscIn .25s cubic-bezier(.22,1,.36,1);font-family:"Plus Jakarta Sans",system-ui,sans-serif;}',
      '@keyframes dscIn{from{opacity:0;transform:scale(.96) translateY(16px)}to{opacity:1;transform:scale(1) translateY(0)}}',
      '.dsc-header{display:flex;align-items:center;justify-content:space-between;padding:18px 22px;border-bottom:1px solid #C9C6C0;}',
      '.dsc-title{font-size:1rem;font-weight:700;color:#0E0E0E;}',
      '.dsc-close{width:30px;height:30px;border-radius:50%;background:#DFDDDA;border:1px solid #DFDDDA;display:flex;align-items:center;justify-content:center;font-size:.85rem;cursor:pointer;color:#5A5651;transition:all .15s;line-height:1;}',
      '.dsc-close:hover{background:#2B2B2B;color:#fff;}',
      '.dsc-body{padding:20px 22px;display:flex;flex-direction:column;gap:16px;}',
      '.dsc-notice{font-size:.75rem;color:#5A5651;background:#F0EEE9;border:1px solid #C9C6C0;border-radius:8px;padding:10px 14px;line-height:1.5;}',
      '.dsc-current-label{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#5A5651;}',
      '.dsc-current-img{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:10px;display:block;border:1px solid #C9C6C0;}',
      '.dsc-current-placeholder{width:100%;aspect-ratio:1/1;background:#F0EEE9;border:1.5px dashed #C9C6C0;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#C9C6C0;font-size:.82rem;}',
      '.dsc-drop-zone{border:1.5px dashed #5A5651;border-radius:10px;padding:28px 16px;text-align:center;cursor:pointer;transition:border-color .15s;background:#F0EEE9;}',
      '.dsc-drop-zone.drag-over{border-color:#0E0E0E;background:#DFDDDA;}',
      '.dsc-drop-zone p{margin:4px 0;font-size:.8rem;color:#5A5651;}',
      '.dsc-drop-zone p strong{color:#0E0E0E;}',
      '.dsc-hidden{display:none;}',
      '.dsc-crop-wrap{display:flex;flex-direction:column;gap:12px;}',
      '.dsc-crop-frame{width:100%;aspect-ratio:1/1;overflow:hidden;border-radius:10px;border:1.5px solid #C9C6C0;position:relative;cursor:grab;background:#0E0E0E;user-select:none;}',
      '.dsc-crop-frame.dragging{cursor:grabbing;}',
      '.dsc-crop-img{position:absolute;transform-origin:0 0;pointer-events:none;image-rendering:auto;}',
      '.dsc-zoom-row{display:flex;align-items:center;gap:10px;}',
      '.dsc-zoom-label{font-size:.75rem;color:#5A5651;white-space:nowrap;}',
      '.dsc-zoom-slider{flex:1;accent-color:#0E0E0E;cursor:pointer;}',
      '.dsc-err{font-size:.78rem;color:#B91C1C;background:rgba(185,28,28,.07);border:1px solid rgba(185,28,28,.2);border-radius:8px;padding:9px 13px;display:none;}',
      '.dsc-err.show{display:block;}',
      '.dsc-footer{display:flex;align-items:center;gap:10px;padding:16px 22px;border-top:1px solid #C9C6C0;flex-wrap:wrap;}',
      '.dsc-btn{padding:9px 20px;border-radius:8px;font-family:inherit;font-size:.82rem;font-weight:700;cursor:pointer;transition:all .15s;white-space:nowrap;}',
      '.dsc-btn-save{background:#0E0E0E;border:none;color:#fff;}',
      '.dsc-btn-save:hover:not(:disabled){background:#2B2B2B;}',
      '.dsc-btn-save:disabled{opacity:.5;cursor:not-allowed;}',
      '.dsc-btn-cancel{background:#F0EEE9;border:1.5px solid #5A5651;color:#0E0E0E;}',
      '.dsc-btn-cancel:hover{background:#DFDDDA;}',
      '.dsc-btn-remove{background:none;border:1.5px solid #B91C1C;color:#B91C1C;margin-left:auto;}',
      '.dsc-btn-remove:hover{background:rgba(185,28,28,.07);}',
      '.dsc-confirm-remove{font-size:.8rem;color:#B91C1C;display:none;align-items:center;gap:8px;margin-left:auto;}',
      '.dsc-confirm-remove.show{display:flex;}',
      '.dsc-confirm-yes{background:#B91C1C;border:none;color:#fff;padding:7px 14px;border-radius:7px;font-family:inherit;font-size:.78rem;font-weight:700;cursor:pointer;}',
      '.dsc-confirm-no{background:none;border:1.5px solid #5A5651;color:#5A5651;padding:7px 12px;border-radius:7px;font-family:inherit;font-size:.78rem;cursor:pointer;}',
    ].join('\n');
    document.head.appendChild(s);
  }

  /* ── State ──────────────────────────────────────────────────── */
  var _folder = null;
  var _onDone = null;
  var _rawFile = null;
  var _rawObjectUrl = null;
  var _cropX = 0; var _cropY = 0;
  var _zoom = 1;
  var _dragActive = false;
  var _dragStartX = 0; var _dragStartY = 0;
  var _dragStartCropX = 0; var _dragStartCropY = 0;
  var _naturalW = 0; var _naturalH = 0;
  var _removing = false;

  /* ── DOM refs ───────────────────────────────────────────────── */
  var el = {};

  /* ── Build modal ────────────────────────────────────────────── */
  function buildModal() {
    if (document.getElementById('dsc-overlay')) return;
    injectStyles();

    var overlay = document.createElement('div');
    overlay.id = 'dsc-overlay';
    overlay.className = 'dsc-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Cover image uploader');

    overlay.innerHTML = [
      '<div class="dsc-modal" id="dsc-modal">',
        '<div class="dsc-header">',
          '<div class="dsc-title">Cover Image</div>',
          '<button class="dsc-close" id="dsc-close" aria-label="Close">&times;</button>',
        '</div>',
        '<div class="dsc-body">',
          '<div class="dsc-notice">This image is public. Fans who have not subscribed can see it, so do not use a frame from locked content.</div>',
          '<div id="dsc-current-wrap"></div>',
          '<div class="dsc-drop-zone" id="dsc-drop-zone" tabindex="0">',
            '<p><strong>Click to choose</strong> or drag an image here</p>',
            '<p>JPEG, PNG, WebP &mdash; max 5 MB</p>',
            '<input type="file" id="dsc-file-input" accept="image/jpeg,image/png,image/webp" class="dsc-hidden">',
          '</div>',
          '<div class="dsc-crop-wrap dsc-hidden" id="dsc-crop-wrap">',
            '<div class="dsc-crop-frame" id="dsc-crop-frame">',
              '<img class="dsc-crop-img" id="dsc-crop-img" alt="" draggable="false">',
            '</div>',
            '<div class="dsc-zoom-row">',
              '<span class="dsc-zoom-label">Zoom</span>',
              '<input type="range" class="dsc-zoom-slider" id="dsc-zoom" min="1" max="4" step="0.01" value="1">',
            '</div>',
          '</div>',
          '<div class="dsc-err" id="dsc-err"></div>',
        '</div>',
        '<div class="dsc-footer">',
          '<button class="dsc-btn dsc-btn-save" id="dsc-save" disabled>Save cover</button>',
          '<button class="dsc-btn dsc-btn-cancel" id="dsc-cancel">Cancel</button>',
          '<button class="dsc-btn dsc-btn-remove dsc-hidden" id="dsc-remove">Remove cover</button>',
          '<div class="dsc-confirm-remove" id="dsc-confirm-remove">',
            '<span>Remove cover?</span>',
            '<button class="dsc-confirm-yes" id="dsc-confirm-yes">Remove</button>',
            '<button class="dsc-confirm-no" id="dsc-confirm-no">Keep</button>',
          '</div>',
        '</div>',
      '</div>',
    ].join('');

    document.body.appendChild(overlay);
    cacheEls();
    bindEvents();
  }

  function cacheEls() {
    var ids = ['dsc-overlay','dsc-modal','dsc-close','dsc-current-wrap',
               'dsc-drop-zone','dsc-file-input','dsc-crop-wrap','dsc-crop-frame',
               'dsc-crop-img','dsc-zoom','dsc-err','dsc-save','dsc-cancel',
               'dsc-remove','dsc-confirm-remove','dsc-confirm-yes','dsc-confirm-no'];
    ids.forEach(function(id) { el[id] = document.getElementById(id); });
  }

  function bindEvents() {
    el['dsc-overlay'].addEventListener('click', function(e) {
      if (e.target === el['dsc-overlay']) closeModal();
    });
    el['dsc-close'].addEventListener('click', closeModal);
    el['dsc-cancel'].addEventListener('click', closeModal);

    el['dsc-drop-zone'].addEventListener('click', function() { el['dsc-file-input'].click(); });
    el['dsc-drop-zone'].addEventListener('keydown', function(e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el['dsc-file-input'].click(); }
    });
    el['dsc-drop-zone'].addEventListener('dragover', function(e) {
      e.preventDefault(); el['dsc-drop-zone'].classList.add('drag-over');
    });
    el['dsc-drop-zone'].addEventListener('dragleave', function() {
      el['dsc-drop-zone'].classList.remove('drag-over');
    });
    el['dsc-drop-zone'].addEventListener('drop', function(e) {
      e.preventDefault(); el['dsc-drop-zone'].classList.remove('drag-over');
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(file);
    });
    el['dsc-file-input'].addEventListener('change', function() {
      if (this.files && this.files[0]) handleFile(this.files[0]);
      this.value = '';
    });

    el['dsc-zoom'].addEventListener('input', function() {
      _zoom = parseFloat(this.value);
      updateCropTransform();
    });

    el['dsc-crop-frame'].addEventListener('mousedown', startDrag);
    document.addEventListener('mousemove', onDrag);
    document.addEventListener('mouseup', endDrag);
    el['dsc-crop-frame'].addEventListener('touchstart', startDragTouch, { passive: false });
    document.addEventListener('touchmove', onDragTouch, { passive: false });
    document.addEventListener('touchend', endDrag);

    el['dsc-save'].addEventListener('click', doSave);
    el['dsc-remove'].addEventListener('click', function() {
      el['dsc-confirm-remove'].classList.add('show');
      el['dsc-remove'].classList.add('dsc-hidden');
    });
    el['dsc-confirm-yes'].addEventListener('click', doRemove);
    el['dsc-confirm-no'].addEventListener('click', function() {
      el['dsc-confirm-remove'].classList.remove('show');
      el['dsc-remove'].classList.remove('dsc-hidden');
    });

    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && el['dsc-overlay'].classList.contains('open')) closeModal();
    });

    /* Focus trap */
    el['dsc-modal'].addEventListener('keydown', function(e) {
      if (e.key !== 'Tab') return;
      var focusable = el['dsc-modal'].querySelectorAll(
        'button:not(:disabled),input:not(:disabled),[tabindex="0"]'
      );
      var arr = Array.prototype.slice.call(focusable).filter(function(n) {
        return !n.classList.contains('dsc-hidden') && n.offsetParent !== null;
      });
      if (!arr.length) return;
      var first = arr[0]; var last = arr[arr.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  /* ── File validation ────────────────────────────────────────── */
  function handleFile(file) {
    clearErr();
    if (ACCEPT_MIME.indexOf(file.type) === -1) {
      showErr('Only JPEG, PNG, and WebP images are accepted.');
      return;
    }
    if (file.size > MAX_BYTES) {
      showErr('Image is too large (' + (file.size / 1048576).toFixed(1) + ' MB). Maximum is 5 MB.');
      return;
    }
    if (_rawObjectUrl) URL.revokeObjectURL(_rawObjectUrl);
    _rawFile = file;
    _rawObjectUrl = URL.createObjectURL(file);
    loadCropImage(_rawObjectUrl);
  }

  /* ── Crop ───────────────────────────────────────────────────── */
  function loadCropImage(src) {
    var img = el['dsc-crop-img'];
    img.onload = function() {
      _naturalW = img.naturalWidth;
      _naturalH = img.naturalHeight;
      _zoom = 1; _cropX = 0; _cropY = 0;
      el['dsc-zoom'].value = 1;
      el['dsc-crop-wrap'].classList.remove('dsc-hidden');
      el['dsc-drop-zone'].classList.add('dsc-hidden');
      el['dsc-save'].disabled = false;
      updateCropTransform();
    };
    img.src = src;
  }

  function getFrameSize() {
    return el['dsc-crop-frame'].getBoundingClientRect().width || 320;
  }

  function updateCropTransform() {
    var frameSize = getFrameSize();
    var imgW = _naturalW * _zoom * (frameSize / Math.min(_naturalW, _naturalH));
    var imgH = _naturalH * _zoom * (frameSize / Math.min(_naturalW, _naturalH));
    var maxX = 0;
    var maxY = 0;
    var minX = frameSize - imgW;
    var minY = frameSize - imgH;
    _cropX = Math.min(maxX, Math.max(minX, _cropX));
    _cropY = Math.min(maxY, Math.max(minY, _cropY));
    el['dsc-crop-img'].style.width  = imgW + 'px';
    el['dsc-crop-img'].style.height = imgH + 'px';
    el['dsc-crop-img'].style.left   = _cropX + 'px';
    el['dsc-crop-img'].style.top    = _cropY + 'px';
  }

  /* ── Drag to reposition ─────────────────────────────────────── */
  function startDrag(e) {
    _dragActive = true;
    _dragStartX = e.clientX; _dragStartY = e.clientY;
    _dragStartCropX = _cropX; _dragStartCropY = _cropY;
    el['dsc-crop-frame'].classList.add('dragging');
    e.preventDefault();
  }
  function onDrag(e) {
    if (!_dragActive) return;
    _cropX = _dragStartCropX + (e.clientX - _dragStartX);
    _cropY = _dragStartCropY + (e.clientY - _dragStartY);
    updateCropTransform();
  }
  function endDrag() {
    _dragActive = false;
    el['dsc-crop-frame'].classList.remove('dragging');
  }
  function startDragTouch(e) {
    if (!e.touches || !e.touches[0]) return;
    _dragActive = true;
    _dragStartX = e.touches[0].clientX; _dragStartY = e.touches[0].clientY;
    _dragStartCropX = _cropX; _dragStartCropY = _cropY;
    e.preventDefault();
  }
  function onDragTouch(e) {
    if (!_dragActive || !e.touches || !e.touches[0]) return;
    _cropX = _dragStartCropX + (e.touches[0].clientX - _dragStartX);
    _cropY = _dragStartCropY + (e.touches[0].clientY - _dragStartY);
    updateCropTransform();
    e.preventDefault();
  }

  /* ── Canvas export ──────────────────────────────────────────── */
  function exportCropped(cb) {
    var frameSize = getFrameSize();
    var canvas = document.createElement('canvas');
    canvas.width = 1000; canvas.height = 1000;
    var ctx = canvas.getContext('2d');
    var scale = 1000 / frameSize;
    var imgW = _naturalW * _zoom * (frameSize / Math.min(_naturalW, _naturalH));
    var imgH = _naturalH * _zoom * (frameSize / Math.min(_naturalW, _naturalH));
    ctx.drawImage(el['dsc-crop-img'], _cropX * scale, _cropY * scale, imgW * scale, imgH * scale);
    canvas.toBlob(cb, 'image/jpeg', 0.88);
  }

  /* ── Save ───────────────────────────────────────────────────── */
  function doSave() {
    if (!_folder) return;
    clearErr();
    el['dsc-save'].disabled = true;
    el['dsc-save'].textContent = 'Uploading…';
    exportCropped(function(blob) {
      var form = new FormData();
      form.append('image', blob, 'cover.jpg');
      fetch(API + '/api/folders/' + _folder.id + '/cover', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + getToken() },
        body: form
      })
      .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, data: d }; }); })
      .then(function(result) {
        el['dsc-save'].disabled = false;
        el['dsc-save'].textContent = 'Save cover';
        if (!result.ok) {
          showErr('Upload failed: ' + (result.data.error || result.data.message || 'Unknown error'));
          return;
        }
        var url = result.data.cover_url || result.data.url;
        closeModal();
        if (_onDone) _onDone(url);
      })
      .catch(function(err) {
        el['dsc-save'].disabled = false;
        el['dsc-save'].textContent = 'Save cover';
        showErr('Network error. Please try again.');
      });
    });
  }

  /* ── Remove ─────────────────────────────────────────────────── */
  function doRemove() {
    if (!_folder) return;
    el['dsc-confirm-yes'].disabled = true;
    el['dsc-confirm-yes'].textContent = 'Removing…';
    fetch(API + '/api/folders/' + _folder.id + '/cover', {
      method: 'DELETE',
      headers: { 'Authorization': 'Bearer ' + getToken() }
    })
    .then(function(r) {
      el['dsc-confirm-yes'].disabled = false;
      el['dsc-confirm-yes'].textContent = 'Remove';
      if (!r.ok) { showErr('Could not remove cover. Try again.'); return; }
      closeModal();
      if (_onDone) _onDone(null);
    })
    .catch(function() {
      el['dsc-confirm-yes'].disabled = false;
      el['dsc-confirm-yes'].textContent = 'Remove';
      showErr('Network error. Please try again.');
    });
  }

  /* ── Open / Close ───────────────────────────────────────────── */
  function openCoverUploader(folder, onDone) {
    buildModal();
    _folder = folder;
    _onDone = onDone;
    _rawFile = null;
    if (_rawObjectUrl) { URL.revokeObjectURL(_rawObjectUrl); _rawObjectUrl = null; }
    _zoom = 1; _cropX = 0; _cropY = 0;

    clearErr();
    el['dsc-save'].disabled = true;
    el['dsc-save'].textContent = 'Save cover';
    el['dsc-crop-wrap'].classList.add('dsc-hidden');
    el['dsc-drop-zone'].classList.remove('dsc-hidden');
    el['dsc-confirm-remove'].classList.remove('show');

    /* Current cover preview */
    var wrap = el['dsc-current-wrap'];
    if (folder.cover_url) {
      wrap.innerHTML = '<div class="dsc-current-label">Current cover</div>'
        + '<img class="dsc-current-img" src="' + folder.cover_url + '" alt="' + (folder.name || '') + '" loading="lazy">';
      el['dsc-remove'].classList.remove('dsc-hidden');
    } else {
      wrap.innerHTML = '<div class="dsc-current-placeholder">No cover set</div>';
      el['dsc-remove'].classList.add('dsc-hidden');
    }

    el['dsc-overlay'].classList.add('open');
    setTimeout(function() { el['dsc-close'].focus(); }, 50);
  }

  function closeModal() {
    if (!el['dsc-overlay']) return;
    el['dsc-overlay'].classList.remove('open');
    if (_rawObjectUrl) { URL.revokeObjectURL(_rawObjectUrl); _rawObjectUrl = null; }
    _rawFile = null;
    _folder = null;
  }

  /* ── Helpers ────────────────────────────────────────────────── */
  function showErr(msg) {
    el['dsc-err'].textContent = msg;
    el['dsc-err'].classList.add('show');
  }
  function clearErr() {
    el['dsc-err'].classList.remove('show');
  }

  window.DropSubCover = { openCoverUploader: openCoverUploader };
})();
