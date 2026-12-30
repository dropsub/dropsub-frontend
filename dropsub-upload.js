/*
 * dropsub-upload.js
 * Direct-to-S3 upload helper for authenticated artist pages.
 *
 * Usage:
 *   DropSubUpload.uploadFile(file, { folderId, rightsPayload, onProgress })
 *     -> Promise<fileRecord>
 *
 *   DropSubUpload.uploadBatch(files, { folderId, rightsPayload, onProgress, concurrency })
 *     -> Promise<{ uploaded: [], errors: [] }>
 *
 * onProgress(pct, fileIndex, total) is called with 0-100 for each file.
 */
(function (global) {
  'use strict';

  var API = 'https://api.dropsub.com';

  function getToken() {
    return localStorage.getItem('access_token') || sessionStorage.getItem('access_token') || '';
  }

  // POST to the backend with JSON body, returns parsed JSON or throws { code, status, responseText }.
  function apiPost(path, body) {
    var token = getToken();
    return fetch(API + path, {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': 'Bearer ' + token
      },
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
    var folderId     = opts.folderId     || null;
    var rightsPayload = opts.rightsPayload || null;
    var onProgress   = typeof opts.onProgress === 'function' ? opts.onProgress : null;

    // 1. Presign
    var presignBody = {
      filename:     file.name,
      content_type: file.type || 'application/octet-stream',
      size:         file.size,
      folder_id:    folderId || undefined
    };
    if (rightsPayload) {
      presignBody.rights_confirmed      = rightsPayload.rights_confirmed;
      presignBody.attestation_version   = rightsPayload.attestation_version;
      presignBody.batch_id              = rightsPayload.batch_id;
    }

    return apiPost('/api/upload/presign', presignBody).catch(function (err) {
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
      return apiPost('/api/upload/complete', {
        key:           key,
        folder_id:     folderId || undefined,
        batch_id:      (rightsPayload && rightsPayload.batch_id) || undefined,
        original_name: file.name
      }).catch(function (err) {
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
        rightsPayload: opts.rightsPayload,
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

  global.DropSubUpload = { uploadFile: uploadFile, uploadBatch: uploadBatch };
})(window);
