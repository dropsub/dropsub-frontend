/*
 * dropsub-upload.js
 * Direct-to-S3 upload helper.
 *
 * Modes (opts.mode): "artist" (default), "mobile", "collab"
 *   artist — POST /api/upload/presign + /complete, bearer auth
 *   mobile — POST /api/upload/mobile/:token/presign + /complete, no auth
 *   collab — POST opts.collabPath/presign + /complete, bearer auth
 *
 * Usage:
 *   DropSubUpload.uploadBatch(files, { folderId, rightsPayload, mode,
 *     mobileToken, collabPath, onProgress, concurrency })
 *     -> Promise<{ uploaded: [], errors: [] }>
 */
(function (global) {
  'use strict';

  var API = 'https://api.dropsub.com';

  function getToken() {
    return localStorage.getItem('access_token') || sessionStorage.getItem('access_token') || '';
  }

  // POST to the backend with JSON body, returns parsed JSON or throws { code, status, responseText }.
  // skipAuth=true omits the Authorization header (mobile uploads are unauthenticated).
  function apiPost(path, body, skipAuth) {
    var headers = { 'Content-Type': 'application/json' };
    if (!skipAuth) {
      var token = getToken();
      if (token) headers['Authorization'] = 'Bearer ' + token;
    }
    return fetch(API + path, {
      method:  'POST',
      headers: headers,
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (text) {
        var d;
        try { d = JSON.parse(text); } catch (_) { d = {}; }
        if (!r.ok) {
          var err = new Error((d && d.error) || 'Request failed');
          err.code         = (d && d.code) || '';
          err.status       = r.status;
          err.body         = d;
          err.responseText = text.slice(0, 200);
          throw err;
        }
        return d;
      });
    });
  }

  // Upload a single file through the presign -> S3 -> complete flow.
  // onProgress(pct) receives 0-100 as the S3 PUT progresses.
  function uploadFile(file, opts) {
    opts = opts || {};
    var folderId      = opts.folderId      || null;
    var artistId      = opts.artistId      || null;
    var rightsPayload = opts.rightsPayload  || null;
    var onProgress    = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    var mode          = opts.mode          || 'artist';
    var mobileToken   = opts.mobileToken   || null;
    var collabPath    = opts.collabPath    || null;

    var presignPath, completePath, skipAuth;
    if (mode === 'mobile' && mobileToken) {
      presignPath  = '/api/upload/mobile/' + encodeURIComponent(mobileToken) + '/presign';
      completePath = '/api/upload/mobile/' + encodeURIComponent(mobileToken) + '/complete';
      skipAuth     = true;
    } else if (mode === 'collab' && collabPath) {
      presignPath  = collabPath + '/presign';
      completePath = collabPath + '/complete';
      skipAuth     = false;
    } else {
      presignPath  = '/api/upload/presign';
      completePath = '/api/upload/complete';
      skipAuth     = false;
    }

    // 1. Presign
    var presignBody = {
      filename:     file.name,
      content_type: file.type || 'application/octet-stream',
      size:         file.size
    };
    if (mode === 'artist') {
      presignBody.folder_id = folderId || undefined;
      if (artistId) presignBody.artist_id = artistId;
    }
    if (mode === 'mobile' && folderId) presignBody.folder_id = folderId;
    if (rightsPayload) {
      presignBody.rights_confirmed      = rightsPayload.rights_confirmed;
      presignBody.attestation_version   = rightsPayload.attestation_version;
      presignBody.batch_id              = rightsPayload.batch_id;
    }

    return apiPost(presignPath, presignBody, skipAuth).catch(function (err) {
      err.stage = 'presign';
      console.error('[dropsub-upload]', 'presign', err.status || 'network', err.responseText || err.message);
      throw err;
    }).then(function (presign) {
      return new Promise(function (resolve, reject) {
        var fd = new FormData();
        var fields = presign.fields || {};
        Object.keys(fields).forEach(function (k) { fd.append(k, fields[k]); });
        fd.append('file', file);

        var xhr = new XMLHttpRequest();
        xhr.open('POST', presign.url);

        if (onProgress) {
          xhr.upload.onprogress = function (e) {
            if (e.lengthComputable) {
              onProgress(Math.round(e.loaded / e.total * 95));
            }
          };
        }

        xhr.onload = function () {
          if (xhr.status === 204 || xhr.status === 200) {
            resolve(presign.key);
          } else {
            var body = xhr.responseText ? xhr.responseText.slice(0, 200) : '';
            console.error('[dropsub-upload]', 'storage', xhr.status, body);
            var err = new Error('The upload could not reach storage. Check your connection and try again.');
            err.code         = 'S3_ERROR';
            err.stage        = 'storage';
            err.status       = xhr.status;
            err.responseText = body;
            reject(err);
          }
        };

        xhr.onerror = function () {
          console.error('[dropsub-upload]', 'storage', 'network', '');
          var err = new Error('The upload could not reach storage. Check your connection and try again.');
          err.code   = 'S3_NETWORK';
          err.stage  = 'storage';
          err.status = 'network';
          reject(err);
        };

        xhr.send(fd);
      });
    }).then(function (key) {
      if (onProgress) onProgress(98);
      var completeBody = { key: key, original_name: file.name };
      if (rightsPayload && rightsPayload.batch_id) completeBody.batch_id = rightsPayload.batch_id;
      if (mode === 'artist') {
        completeBody.folder_id = folderId || undefined;
        if (artistId) completeBody.artist_id = artistId;
      }
      if (mode === 'mobile' && folderId) completeBody.folder_id = folderId;
      return apiPost(completePath, completeBody, skipAuth).catch(function (err) {
        err.stage = 'complete';
        console.error('[dropsub-upload]', 'complete', err.status || 'network', err.responseText || err.message);
        throw err;
      });
    }).then(function (result) {
      if (onProgress) onProgress(100);
      return result.file;
    });
  }

  // Upload multiple files with limited concurrency (default 2 at a time).
  // onProgress(overallPct) is called as an overall percentage across all files.
  function uploadBatch(files, opts) {
    opts = opts || {};
    var concurrency  = opts.concurrency || 2;
    var onProgress   = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    var total        = files.length;
    var completed    = 0;
    var filePcts     = new Array(total).fill(0);

    function reportProgress() {
      if (!onProgress) return;
      var sum = filePcts.reduce(function (a, b) { return a + b; }, 0);
      onProgress(Math.round(sum / total));
    }

    var uploaded = [];
    var errors   = [];
    var index    = 0;

    function next() {
      if (index >= total) return Promise.resolve();
      var i    = index++;
      var file = files[i];

      return uploadFile(file, {
        folderId:      opts.folderId,
        artistId:      opts.artistId,
        rightsPayload: opts.rightsPayload,
        mode:          opts.mode,
        mobileToken:   opts.mobileToken,
        collabPath:    opts.collabPath,
        onProgress: function (pct) {
          filePcts[i] = pct;
          reportProgress();
        }
      }).then(function (rec) {
        completed++;
        filePcts[i] = 100;
        reportProgress();
        uploaded.push(rec);
        return next();
      }).catch(function (err) {
        completed++;
        filePcts[i] = 0;
        reportProgress();
        errors.push({ name: file.name, error: err.message, code: err.code || '', stage: err.stage || '', status: err.status || '' });
        return next();
      });
    }

    // Start up to `concurrency` parallel chains.
    var chains = [];
    for (var c = 0; c < Math.min(concurrency, total); c++) {
      chains.push(next());
    }
    return Promise.all(chains).then(function () {
      return { uploaded: uploaded, errors: errors };
    });
  }

  function describeError(err) {
    var stages = { presign: 'step 1 of 3 (presign)', storage: 'step 2 of 3 (storage)', complete: 'step 3 of 3 (complete)' };
    var step = stages[err && err.stage];
    if (!step) return '';
    var base;
    if (err.code === 'S3_NETWORK' || err.status === 'network') {
      base = 'Details: step 2 of 3 (storage), network error.';
    } else {
      base = 'Details: ' + step + (err.status ? ', status ' + err.status : '') + '.';
    }
    if (err.body && err.body.pg) base += ' Database code ' + err.body.pg + '.';
    return base;
  }

  global.DropSubUpload = { uploadFile: uploadFile, uploadBatch: uploadBatch, describeError: describeError };
})(window);
