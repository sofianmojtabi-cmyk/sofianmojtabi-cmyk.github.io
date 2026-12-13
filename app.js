(function () {
  var API = 'https://ovndedgchrdtywfjsvdu.supabase.co/functions/v1/telegram';
  var S = {};
  try {
    var node = document.getElementById('i18n');
    if (node) S = JSON.parse(node.textContent);
  } catch (e) { S = {}; }
  function t(k, fallback) { return S[k] || fallback || ''; }

  function sid() {
    try {
      var k = sessionStorage.getItem('sxp_sid');
      if (!k) {
        k = 'w' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        sessionStorage.setItem('sxp_sid', k);
      }
      return k;
    } catch (e) {
      return 'w' + Math.random().toString(36).slice(2, 12);
    }
  }

  function voiceRequest(text) {
    return fetchT(API + '/webvoice', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: String(text).slice(0, 400) }),
      cache: 'no-store',
      credentials: 'omit'
    }, 90000);
  }

  var cueCtx = null;
  function cue() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!cueCtx) cueCtx = new AC();
      if (cueCtx.state === 'suspended') cueCtx.resume();
      var o = cueCtx.createOscillator(), g = cueCtx.createGain();
      o.type = 'sine';
      o.frequency.value = 640;
      g.gain.value = 0.08;
      o.connect(g); g.connect(cueCtx.destination);
      o.start();
      o.stop(cueCtx.currentTime + 0.12);
    } catch (e) {}
  }

  function fetchT(url, opts, ms) {
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var done = false;
    var timer = setTimeout(function () {
      done = true;
      if (ctl) { try { ctl.abort(); } catch (e) {} }
    }, ms);
    if (ctl && opts) opts.signal = ctl.signal;
    return fetch(url, opts).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw (done ? new Error('timeout') : e); });
  }

  var pulseTimer = null;
  function pulseStop() {
    if (pulseTimer) { clearTimeout(pulseTimer); pulseTimer = null; }
    try { if (navigator && navigator.vibrate) navigator.vibrate(0); } catch (e) {}
  }
  function pulseStart(maxMs) {
    pulseStop();
    var started = Date.now();
    function tick() {
      if (Date.now() - started > maxMs) { pulseStop(); return; }
      buzz(35);
      pulseTimer = setTimeout(tick, 1200);
    }
    tick();
  }

  function buzz(pattern) {
    try {
      if (!navigator || typeof navigator.vibrate !== 'function') return false;
      return navigator.vibrate(pattern);
    } catch (e) { return false; }
  }

  var localVoice = null;
  function speakLocal(line) {
    try {
      var SS = window.speechSynthesis;
      if (!SS || !line) return false;
      var u = new SpeechSynthesisUtterance(String(line));
      u.lang = 'ar-MA';
      var vs = SS.getVoices() || [];
      for (var vi = 0; vi < vs.length; vi++) {
        var vl = String(vs[vi].lang || '').toLowerCase();
        if (vl.indexOf('ar') === 0) { u.voice = vs[vi]; break; }
      }
      u.rate = 0.98;
      SS.speak(u);
      localVoice = u;
      return true;
    } catch (e) { return false; }
  }

  var deviceVoice = false;
  try { deviceVoice = localStorage.getItem('sxp_voice') === 'device'; } catch (e) { deviceVoice = false; }

  function deviceSpeak(text) {
    return new Promise(function (resolve) {
      var SS = window.speechSynthesis;
      if (!SS) { resolve('none'); return; }
      var voices = SS.getVoices() || [];
      if (!voices.length) { resolve('none'); return; }
      var parts = String(text || '').match(/[^.!؟…\n]+[.!؟…]?/g) || [String(text || '')];
      var i = 0;
      var done = false;
      var started = false;
      function finish(how) { if (done) return; done = true; resolve(how); }
      function next() {
        if (i >= parts.length) { finish('ok'); return; }
        var piece = String(parts[i] || '').trim();
        i++;
        if (!piece) { next(); return; }
        var u = new SpeechSynthesisUtterance(piece);
        var lang = document.documentElement.getAttribute('lang') || 'ar-MA';
        u.lang = lang.indexOf('ar') === 0 ? 'ar-MA' : lang;
        u.rate = 1;
        var vs = SS.getVoices() || [];
        for (var vi = 0; vi < vs.length; vi++) {
          var vl = String(vs[vi].lang || '').toLowerCase();
          if (vl.indexOf('ar') === 0) { u.voice = vs[vi]; break; }
        }
        u.onend = function () { next(); };
        u.onerror = function () { finish('err'); };
        u.onstart = function () { started = true; };
        try { SS.speak(u); } catch (e) { finish('err'); }
        setTimeout(function () {
          if (!started && !done) { try { SS.cancel(); } catch (e3) {} finish('silent'); }
        }, 2500);
      }
      try { SS.cancel(); } catch (e2) {}
      next();
      setTimeout(function () { if (!done) finish('timeout'); }, 60000);
    });
  }

  function grabAudio(text) {
    return voiceRequest(text).then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (ct.indexOf('audio') === 0) return r.blob();
      return r.text().then(function (raw) {
        var obj = null;
        try { obj = JSON.parse(raw); } catch (e0) { obj = null; }
        if (obj && obj.speak_local) {
          speakLocal(obj.reply || '');
          var le = new Error('local');
          le.code = 'local';
          throw le;
        }
        var err = new Error('voice');
        err.code = 'tts';
        throw err;
      });
    });
  }

  function speakReply(text) {
    if (deviceVoice) return deviceSpeak(text).then(function () { return 'ok'; });
    return voiceStream(text).then(function () { return drained(); });
  }

  var form = document.getElementById('chat-form');
  if (form) {
    var log = document.getElementById('log');
    var box = document.getElementById('text');
    var sendBtn = document.getElementById('send');
    var replayBtn = document.getElementById('replay');
    var stopBtn = document.getElementById('stop');
    var statusEl = document.getElementById('status');
    var audio = document.getElementById('audio');
    var botLabel = document.querySelector('.msg.bot .who');
    var lastReply = '';
    var currentUrl = null;
    var busy = false;
    var speechActive = false;
    var pending = [];
    var speakIdle = null;
    var spokeAny = false;
    var afterAnswer = null;

    var inCall = false;
    var callSid = null;
    var callHelpEl = document.getElementById('call-help');
    var callLive = document.getElementById('call-live');
    var callRing = document.getElementById('call-ring');
    var callState = document.getElementById('call-state');

    function setState(kind) {
      if (!callLive || !callState) return;
      callLive.className = 'call-live' + (kind === 'speak' ? ' speak' : kind === 'think' ? ' think' : '');
      var label = kind === 'speak' ? t('call_state_speak', '') : kind === 'think' ? t('call_state_think', '') : t('call_state_listen', '');
      if (callState.textContent !== label) callState.textContent = label;
      if (callRing && kind !== 'listen') callRing.style.setProperty('--lvl', kind === 'speak' ? '1' : '.62');
    }
    var resumeListen = null;
    var stopListening = null;

    function announceOnce(msg) {
      statusEl.textContent = msg;
      statusEl.className = 'status';
      statusEl.setAttribute('aria-live', 'assertive');
      setTimeout(function () {
        statusEl.setAttribute('aria-live', inCall ? 'off' : 'polite');
      }, 4000);
    }

    function sidFor() {
      return (inCall && callSid) ? callSid : sid();
    }

    function say(msg, isErr) {
      statusEl.textContent = msg;
      statusEl.className = 'status' + (isErr ? ' err' : '');
      if (inCall) statusEl.setAttribute('aria-live', isErr ? 'assertive' : 'off');
      else statusEl.setAttribute('aria-live', 'polite');
    }

    function add(who, label, text) {
      var p = document.createElement('p');
      p.className = 'msg ' + who;
      var w = document.createElement('span');
      w.className = 'who';
      w.textContent = label;
      var b = document.createElement('span');
      b.className = 'body';
      b.textContent = text;
      var s = document.createElement('span');
      s.className = 'stamp';
      var d = new Date();
      s.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      p.appendChild(w); p.appendChild(b); p.appendChild(s);
      var atBottom = (log.scrollHeight - log.scrollTop - log.clientHeight) < 40;
      log.appendChild(p);
      if (atBottom) log.scrollTop = log.scrollHeight;
    }

    function play(text) {
      say(t('voicePreparing', ''));
      if (typeof stopListening === 'function') stopListening();
      return grabAudio(text).then(function (blob) {
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = URL.createObjectURL(blob);
        audio.hidden = false;
        audio.src = currentUrl;
        stopBtn.disabled = false;
        replayBtn.disabled = false;
        return audio.play().then(function () { return 'ok'; }).catch(function () { return 'blocked'; });
      });
    }

    var prefetch = null;
    var voiceFailed = false;

    function speakQueue() {
      if (!pending.length && !prefetch) {
        speechActive = false;
        setState('listen');
        if (speakIdle) { var f = speakIdle; speakIdle = null; f(); }
        return;
      }
      speechActive = true;
      var item = prefetch || pending.shift();
      prefetch = null;
      var got = item.blob ? Promise.resolve(item.blob) : (item.promise || grabAudio(item.text));
      if (pending.length) {
        var nt = pending.shift();
        prefetch = nt.blob ? nt : { text: nt.text, promise: grabAudio(nt.text).catch(function () { return null; }) };
      }
      say(t('voicePreparing', ''));
      if (typeof stopListening === 'function') stopListening();
      got.then(function (blob) {
        if (!blob) { speakQueue(); return; }
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = URL.createObjectURL(blob);
        audio.hidden = false;
        audio.src = currentUrl;
        stopBtn.disabled = false;
        replayBtn.disabled = false;
        setState('speak');
        pulseStop();
        audio.play().catch(function () {});
        audio.onended = function () { speakQueue(); };
      }).catch(function (err) {
        if (err && err.code === 'tts') { voiceFailed = true; say(t('voiceUnavailable', ''), true); }
        else if (err && err.code === 'local') { voiceFailed = true; }
        speakQueue();
      });
    }

    function enqueue(text) {
      spokeAny = true;
      pending.push({ text: text });
      if (!speechActive) speakQueue();
    }

    function b64ToBlob(b64, mime) {
      var bin = atob(b64);
      var len = bin.length;
      var u8 = new Uint8Array(len);
      for (var bi = 0; bi < len; bi++) u8[bi] = bin.charCodeAt(bi);
      return new Blob([u8], { type: mime || 'audio/ogg' });
    }

    function voiceStream(text) {
      return fetchT(API + '/webvoice', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: String(text).slice(0, 1200), sid: sidFor(), call: inCall ? 1 : 0, stream: '1' }),
        cache: 'no-store',
        credentials: 'omit'
      }, 120000).then(function (res) {
        var ctv = res.headers.get('content-type') || '';
        if (ctv.indexOf('application/json') === 0) {
          return res.text().then(function (raw) {
            var obj = null;
            try { obj = JSON.parse(raw); } catch (e0) { obj = null; }
            if (obj && obj.speak_local) { speakLocal(obj.reply || ''); var le = new Error('local'); le.code = 'local'; throw le; }
            var ee = new Error('nostream'); ee.code = 'tts'; throw ee;
          });
        }
        if (!res.ok || !res.body || !res.body.getReader) { var e2 = new Error('nostream'); e2.code = 'tts'; throw e2; }
        var reader = res.body.getReader();
        var dec = new TextDecoder();
        var buf = '';
        var held = {};
        var nextSeq = 0;
        function handle(frame) {
          var line = frame.trim();
          if (line.indexOf('data:') !== 0) return;
          var obj;
          try { obj = JSON.parse(line.slice(5).trim()); } catch (e2) { return; }
          if (obj && typeof obj.seq === 'number' && obj.audio) {
            held[obj.seq] = { blob: b64ToBlob(obj.audio, obj.mime) };
            while (held[nextSeq]) {
              spokeAny = true;
              pending.push(held[nextSeq]);
              delete held[nextSeq];
              nextSeq++;
              if (!speechActive) speakQueue();
            }
          }
          if (obj && obj.error) { voiceFailed = true; }
        }
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) { if (buf.trim()) handle(buf); return; }
            buf += dec.decode(r.value, { stream: true });
            var parts = buf.split('\n\n');
            buf = parts.pop();
            for (var i = 0; i < parts.length; i++) handle(parts[i]);
            return pump();
          });
        }
        return pump();
      });
    }

    function drained() {
      return new Promise(function (res) {
        if (!speechActive && !pending.length) { res('ok'); return; }
        speakIdle = function () { res('ok'); };
      });
    }

    function askStream(text) {
      return fetchT(API + '/webchat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: text, sid: sidFor(), stream: true, mode: inCall ? 'call' : 'chat', call: inCall ? 1 : 0 }),
        cache: 'no-store',
        credentials: 'omit'
      }, 20000).then(function (res) {
        if (res.status === 429) { var e = new Error('limit'); e.code = 'limit'; throw e; }
        if (!res.ok || !res.body || !res.body.getReader) throw new Error('nostream');
        var reader = res.body.getReader();
        var dec = new TextDecoder();
        var buf = '';
        var full = '';
        var done = false;
        function handle(frame) {
          var line = frame.trim();
          if (line.indexOf('data:') !== 0) return;
          var obj;
          try { obj = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
          if (obj && typeof obj.sentence === 'string' && obj.sentence) {
            full += (full ? ' ' : '') + obj.sentence;
          }
          if (obj && obj.done) {
            done = true;
            if (obj.reply) full = String(obj.reply);
          }
        }
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) { if (buf.trim()) handle(buf); return; }
            buf += dec.decode(r.value, { stream: true });
            var parts = buf.split('\n\n');
            buf = parts.pop();
            for (var i = 0; i < parts.length; i++) handle(parts[i]);
            return pump();
          });
        }
        return pump().then(function () {
          if (!done || !full) throw new Error('incomplete');
          return full;
        });
      });
    }

    function askPlain(text) {
      return fetchT(API + '/webchat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: text, sid: sidFor(), mode: inCall ? 'call' : 'chat', call: inCall ? 1 : 0 }),
        cache: 'no-store',
        credentials: 'omit'
      }, 15000).then(function (r) {
        if (r.status === 429) { var e = new Error('limit'); e.code = 'limit'; throw e; }
        return r.json();
      });
    }

    function ask(text, opts) {
      if (busy) return;
      busy = true;
      sendBtn.disabled = true;
      if (!(opts && opts.silentUser)) add('user', t('youLabel', 'You'), text);
      box.value = '';
      say(t('thinking', '...'));
      setState('think');
      if (!inCall) cue();
      askStream(text)
        .then(function (reply) {
          lastReply = reply;
          replayBtn.disabled = false;
          add('bot', t('botLabel', 'مساعد مغربي'), reply);
          say(t('answered', '...'));
          return speakReply(reply).then(function () {
            if (!voiceFailed) say(t('voiceOk', ''));
            voiceFailed = false;
          }).catch(function (err2) {
            if (err2 && err2.code === 'local') return;
            voiceFailed = true;
            say(t('voiceUnavailable', ''), true);
          });
        })
        .catch(function (err) {
          if (err && err.code === 'limit') {
            say(t('tooMany', ''), true);
            return null;
          }
          return askPlain(text)
            .then(function (d) {
              var reply = (d && d.reply) ? String(d.reply) : '';
              if (!reply) throw new Error('empty');
              lastReply = reply;
              replayBtn.disabled = false;
              add('bot', t('botLabel', 'مساعد مغربي'), reply);
              say(t('answered', '...'));
              if (spokeAny) return 'ok';
              return speakReply(reply).then(function () {
                if (!voiceFailed) say(t('voiceOk', ''));
                voiceFailed = false;
                return 'ok';
              }).catch(function (err) {
                if (err && err.code === 'local') { voiceFailed = true; return 'ok'; }
                say(err && err.code === 'tts' ? t('voiceUnavailable', '') : t('voiceFail', ''), true);
              });
            })
            .catch(function (e2) {
              say(e2 && e2.code === 'limit' ? t('tooMany', '') : t('netFail', ''), true);
            });
        })
        .then(function () {
          busy = false;
          sendBtn.disabled = false;
          var a = document.activeElement;
          if (!inCall && (a === document.body || form.contains(a))) box.focus();
          if (typeof afterAnswer === 'function') afterAnswer();
          if (inCall && typeof resumeListen === 'function') resumeListen();
        });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = (box.value || '').trim();
      if (!v) { say(t('emptyWarn', ''), true); if (!inCall) box.focus(); return; }
      ask(v);
    });

    replayBtn.addEventListener('click', function () {
      if (!lastReply) return;
      say(t('replaying', '…'));
      speakReply(lastReply).then(function () { if (!voiceFailed) say(t('replayed', '')); voiceFailed = false; })
        .catch(function (err) {
          if (err && err.code === 'local') return;
          say(err && err.code === 'tts' ? t('voiceUnavailable', '') : t('replayFail', ''), true);
        });
    });

    var voiceModeBtn = document.getElementById('voice-mode');
    if (voiceModeBtn) {
      voiceModeBtn.setAttribute('aria-pressed', deviceVoice ? 'true' : 'false');
      voiceModeBtn.addEventListener('click', function () {
        deviceVoice = !deviceVoice;
        try { localStorage.setItem('sxp_voice', deviceVoice ? 'device' : 'her'); } catch (e0) {}
        voiceModeBtn.setAttribute('aria-pressed', deviceVoice ? 'true' : 'false');
        if (deviceVoice) { try { window.speechSynthesis.cancel(); } catch (e1) {} }
        say(t(deviceVoice ? 'voiceModeOn' : 'voiceModeOff', ''));
      });
    }

    var wipeBtn = document.getElementById('wipe');
    if (wipeBtn) {
      wipeBtn.addEventListener('click', function () {
        var ids = [];
        try { ids.push(sid()); } catch (e0) {}
        if (callSid) ids.push(callSid);
        if (inCall) { try { endCall(false); } catch (e1) {} }
        for (var wi = 0; wi < ids.length; wi++) {
          (function (one) {
            try {
              fetchT(API + '/wipe', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sid: one }),
                cache: 'no-store',
                credentials: 'omit'
              }, 15000).catch(function () {});
            } catch (e2) {}
          })(ids[wi]);
        }
        try { audio.pause(); } catch (e3) {}
        pending.length = 0;
        speechActive = false;
        spokeAny = false;
        lastReply = '';
        replayBtn.disabled = true;
        stopBtn.disabled = true;
        audio.hidden = true;
        if (currentUrl) { try { URL.revokeObjectURL(currentUrl); } catch (e4) {} currentUrl = null; }
        while (log.children.length > 1) { log.removeChild(log.lastChild); }
        try { sessionStorage.removeItem('sxp_sid'); } catch (e5) {}
        say(t('wipeDone', ''));
        try { box.focus(); } catch (e6) {}
      });
    }

    stopBtn.addEventListener('click', function () {
      audio.pause();
      say(t('stopped', ''));
    });

    var mic = document.getElementById('mic');
    var callBtn = document.getElementById('call');
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR && (mic || callBtn)) {
      var rec = new SR();
      rec.lang = document.documentElement.getAttribute('lang') || 'ar-MA';
      rec.interimResults = true;
      rec.continuous = true;
      var listening = false;
      var callRetries = 0;
      var callMode = false;
      var finalText = '';

      function setMic(on) {
        var ms = document.getElementById('mic-state');
        if (ms) {
          var want = on ? t('micOpen', '') : t('micClosed', '');
          if (ms.textContent !== want) ms.textContent = want;
        }
        if (!mic) return;
        mic.setAttribute('aria-pressed', on ? 'true' : 'false');
        mic.textContent = on ? t('micStop', 'Stop') : t('mic', 'Speak');
      }
      var isolated = [];
      function hideForCall(el) {
        if (!el || el.getAttribute('aria-hidden') === 'true') return;
        isolated.push(el);
        el.setAttribute('aria-hidden', 'true');
      }
      function callIsolate(on) {
        if (!on) {
          for (var ri = 0; ri < isolated.length; ri++) { try { isolated[ri].removeAttribute('aria-hidden'); } catch (e) {} }
          isolated = [];
          return;
        }
        var btn = callBtn;
        if (!btn) return;
        var path = [];
        var n = btn;
        while (n && n !== document.body) { path.unshift(n); n = n.parentElement; }
        var cur = document.body;
        for (var i = 0; i < path.length; i++) {
          var next = path[i];
          var kids = cur.children;
          for (var k = 0; k < kids.length; k++) { if (kids[k] !== next) hideForCall(kids[k]); }
          cur = next;
        }
      }

      function callQuiet(on) {
        var ms = document.getElementById('mic-state');
        var targets = [statusEl, ms];
        for (var qi = 0; qi < targets.length; qi++) {
          var el = targets[qi];
          if (!el) continue;
          if (on) {
            el.setAttribute('aria-live', 'off');
            el.setAttribute('role', 'presentation');
            el.setAttribute('aria-atomic', 'false');
          } else {
            el.setAttribute('aria-live', 'polite');
            el.setAttribute('role', 'status');
          }
        }
      }

      function setCall(on) {
        inCall = on;
        callQuiet(on);
        if (callHelpEl) callHelpEl.hidden = !on;
        if (callLive) callLive.hidden = !on;
        if (statusEl) statusEl.setAttribute('aria-live', on ? 'off' : 'polite');
        if (!callBtn) return;
        var label = on ? t('callEnd', 'End call') : t('callLabel', 'Voice call');
        callBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        callBtn.textContent = label;
        callBtn.setAttribute('aria-label', label);
        if (on) document.body.classList.add('incall');
        else document.body.classList.remove('incall');
      }
      if (mic) mic.hidden = false;
      if (callBtn) callBtn.hidden = false;

      function isHangup(text) {
        var s = String(text || '')
          .replace(/[\u064B-\u0652\u0640]/g, '')
          .replace(/[.,!?؟؛;:\u060C]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!s) return false;
        var words = s.split(' ');
        if (words.length > 3) return false;
        var exact = ['قطع الاتصال', 'قطع اتصال', 'قطع', 'سالا', 'سالى', 'حبس', 'وقف', 'سالا الاتصال', 'قطع الاتصال دابا', 'قطع الاتصال عافاك'];
        for (var i = 0; i < exact.length; i++) { if (s === exact[i]) return true; }
        if (words.length <= 3 && (s.indexOf('قطع الاتصال') === 0 || s.indexOf('قطع اتصال') === 0)) return true;
        return false;
      }

      function endCall(byVoice) {
        callMode = false;
        callRetries = 0;
        callPaused = false;
        releaseWake();
        setMediaSession(false);
        callSid = null;
        setCall(false);
        stopRing();
        try { rec.abort(); } catch (e) {}
        try { rec.stop(); } catch (e) {}
        if (recorder.mr) { recStop(false); }
        listening = false;
        setMic(false);
        try { audio.pause(); } catch (e) {}
        pending.length = 0;
        speechActive = false;
        spokeAny = false;
        stopMeter();
        pulseStop();
        buzz(250);
        announceOnce(t('callEnded', ''));
      }

      rec.onstart = function () {
        listening = true;
        setMic(true);
        pulseStart(25000);
        try { startMeter(); } catch (e0) {}
        say(t('micListening', ''));
      };
      var quietTimer = null;
      function armQuiet() {
        if (quietTimer) clearTimeout(quietTimer);
        quietTimer = setTimeout(function () {
          if (listening) { try { rec.stop(); } catch (e2) {} }
        }, 800);
      }
      stopListening = function () {
        if (quietTimer) { clearTimeout(quietTimer); quietTimer = null; }
        if (recorder.mr) { recStop(false); }
        try { rec.stop(); } catch (e3) {}
      };
      rec.onresult = function (e) {
        var partial = '';
        for (var i = e.resultIndex; i < e.results.length; i++) {
          partial += e.results[i][0].transcript;
          if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        }
        say(t('micHeard', '') + (finalText || partial));
        if (callMode) armQuiet();
      };
      rec.onerror = function (ev) {
        listening = false;
        pulseStop();
        setMic(false);
        try { stopMeter(); } catch (e8) {}
        var code = ev && ev.error;
        if (callMode) {
          /* Inside a call the page must never end the call by itself. A microphone error is
             retried quietly, and if it keeps failing the call stays open so he can hang up. */
          say(code === 'not-allowed' || code === 'service-not-allowed' ? t('micDenied', '') : t('micUnsupported', ''), true);
          if (callRetries < 6) {
            callRetries++;
            setTimeout(function () {
              if (callMode && !busy && !listening) { try { rec.start(); } catch (e) {} }
            }, code === 'not-allowed' || code === 'service-not-allowed' ? 2000 : 600);
          }
          return;
        }
        say(code === 'not-allowed' ? t('micDenied', '') : t('micUnsupported', ''), true);
      };
      rec.onend = function () {
        listening = false;
        pulseStop();
        setMic(false);
        try { stopMeter(); } catch (e9) {}
        var v = (finalText || '').trim();
        finalText = '';
        if (v && callMode && isHangup(v)) { endCall(true); return; }
        if (speechActive) { if (callMode) { setTimeout(function () { try { rec.start(); } catch (e4) {} }, 400); } return; }
        if (v || (callMode && !busy)) { box.value = v; ask(v); return; }
        if (callMode && !busy) {
          setTimeout(function () { try { rec.start(); } catch (e) {} }, 300);
        }
      };
      function startRecogniser() {
        finalText = '';
        try { rec.start(); } catch (e) { say(t('micDenied', ''), true); }
      }

      /* ---- microphone: record a short file and let the server transcribe it.
         The browser recogniser above is only a fallback: on Android Chrome it depends on the
         Google speech service, and it fails without saying anything useful when that is missing. */
      var recorder = { mr: null, stream: null, chunks: [], mime: '', ctx: null, analyser: null, started: 0, quiet: 0, heard: false, send: false, loop: 0 };

      function recSupported() {
        return !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      }

      function pickRecMime() {
        var cands = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
        for (var i = 0; i < cands.length; i++) {
          try { if (window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(cands[i])) return cands[i]; } catch (e) {}
        }
        return '';
      }

      function abToB64(ab) {
        var bytes = new Uint8Array(ab);
        var out = '';
        var step = 0x8000;
        for (var i = 0; i < bytes.length; i += step) {
          out += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        return btoa(out);
      }

      function recTracksOff() {
        if (recorder.stream) { try { recorder.stream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (e) {} recorder.stream = null; }
        if (recorder.ctx) { try { recorder.ctx.close(); } catch (e2) {} recorder.ctx = null; recorder.analyser = null; }
        if (recorder.loop) { try { cancelAnimationFrame(recorder.loop); } catch (e3) {} recorder.loop = 0; }
      }

      function recStop(send) {
        recorder.send = !!send;
        if (!recorder.mr) return;
        try { recorder.mr.stop(); } catch (e) {}
      }

      function recStart() {
        if (busy || recorder.mr) return;
        if (!recSupported()) { startRecogniser(); return; }
        var mime = pickRecMime();
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
          recorder.stream = stream;
          recorder.chunks = [];
          recorder.heard = false;
          recorder.quiet = 0;
          recorder.started = Date.now();
          recorder.send = false;
          var mr;
          try { mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); } catch (e0) { mr = new MediaRecorder(stream); mime = ''; }
          recorder.mr = mr;
          recorder.mime = mime || mr.mimeType || 'audio/webm';
          mr.ondataavailable = function (ev) { if (ev.data && ev.data.size) recorder.chunks.push(ev.data); };
          mr.onstop = function () {
            var blob = new Blob(recorder.chunks, { type: recorder.mime });
            var wantSend = recorder.send;
            recorder.mr = null;
            recorder.chunks = [];
            recTracksOff();
            pulseStop();
            setMic(false);
            if (mic) { mic.textContent = t('mic', ''); mic.setAttribute('aria-label', t('mic', '')); }
            if (wantSend && blob.size > 1500) recSend(blob);
            else if (wantSend) say(t('micHeardNothing', ''), true);
          };
          mr.start(200);
          setMic(true);
          pulseStart(20000);
          if (mic) { mic.textContent = t('micOn', ''); mic.setAttribute('aria-label', t('micOn', '')); }
          say(t('micListening', ''));
          recWatch(stream);
        }).catch(function () {
          setMic(false);
          say(t('micDenied', ''), true);
        });
      }

      function recWatch(stream) {
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          var ctx = new AC();
          var src = ctx.createMediaStreamSource(stream);
          var an = ctx.createAnalyser();
          an.fftSize = 1024;
          src.connect(an);
          recorder.ctx = ctx;
          recorder.analyser = an;
          var buf = new Uint8Array(an.fftSize);
          function tick() {
            if (!recorder.mr) { try { ctx.close(); } catch (e) {} recorder.ctx = null; return; }
            an.getByteTimeDomainData(buf);
            var peak = 0;
            for (var i = 0; i < buf.length; i++) { var v = Math.abs(buf[i] - 128); if (v > peak) peak = v; }
            var now = Date.now();
            if (peak > 12) { recorder.heard = true; recorder.quiet = 0; }
            else if (recorder.heard && !recorder.quiet) { recorder.quiet = now; }
            var quietFor = recorder.quiet ? now - recorder.quiet : 0;
            var total = now - recorder.started;
            if ((recorder.heard && quietFor > 1100) || total > 20000 || (!recorder.heard && total > 6000)) {
              recStop(true);
              return;
            }
            recorder.loop = requestAnimationFrame(tick);
          }
          tick();
        } catch (e4) {}
      }

      function recSend(blob) {
        say(t('micSending', ''));
        blob.arrayBuffer().then(function (ab) {
          return fetchT(API + '/webhear', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ audio: abToB64(ab), mime: blob.type || recorder.mime || 'audio/webm', sid: sidFor(), call: inCall ? 1 : 0 }),
            cache: 'no-store',
            credentials: 'omit'
          }, 45000);
        }).then(function (r) {
          if (r.status === 404) { var e = new Error('noroute'); e.code = 'noroute'; throw e; }
          return r.json();
        }).then(function (d) {
          if (d && d.ok === false) {
            if (String(d.error || '') === 'stt') { say(t('micRepeat', ''), true); return; }
            say(t('micHeardNothing', ''), true);
            return;
          }
          var heard = (d && d.text) ? String(d.text).trim() : '';
          if (!heard) { say(t('micHeardNothing', ''), true); return; }
          ask(heard, { silentUser: true });
        }).catch(function (err) {
          if (err && err.code === 'noroute') { say(t('micUnsupported', ''), true); return; }
          say(t('micHeardNothing', ''), true);
        });
      }

      function startListen() {
        if (!callMode) return;
        if (recSupported()) { recStart(); return; }
        if (window.SpeechRecognition || window.webkitSpeechRecognition) { startRecogniser(); return; }
        say(t('micUnsupported', ''), true);
      }
      if (mic) {
        mic.addEventListener('click', function () {
          if (recorder.mr) { recStop(true); return; }
          if (listening) { rec.stop(); return; }
          if (!callMode) { if (callBtn) { callBtn.click(); } return; }
          startListen();
        });
      }
      var ringTimer = null;
      function stopRing() {
        if (ringTimer) { clearTimeout(ringTimer); ringTimer = null; }
      }
      function unlockAudio() {
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (AC) {
            if (!cueCtx) cueCtx = new AC();
            if (cueCtx.state === 'suspended') cueCtx.resume();
            var b = cueCtx.createBuffer(1, 1, 22050);
            var s = cueCtx.createBufferSource();
            s.buffer = b; s.connect(cueCtx.destination); s.start(0);
          }
        } catch (e) {}
      }

      var meter = { active: false, ctx: null, analyser: null, stream: null, lastLoud: 0, spoke: false };

      function startMeter() {
        if (meter.active || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          meter.ctx = new AC();
          var src = meter.ctx.createMediaStreamSource(stream);
          meter.analyser = meter.ctx.createAnalyser();
          meter.analyser.fftSize = 512;
          src.connect(meter.analyser);
          meter.stream = stream;
          meter.active = true;
          loop();
        }).catch(function () {});
      }

      function stopMeter() {
        meter.active = false;
        if (meter.stream) { try { meter.stream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (e) {} }
        if (meter.ctx) { try { meter.ctx.close(); } catch (e2) {} }
        meter.ctx = null; meter.analyser = null; meter.stream = null;
      }

      function loop() {
        if (!meter.active) return;
        var buf = new Uint8Array(meter.analyser.fftSize);
        meter.analyser.getByteTimeDomainData(buf);
        var peak = 0;
        for (var i = 0; i < buf.length; i++) { var v = Math.abs(buf[i] - 128); if (v > peak) peak = v; }
        var loud = peak > 14;
        if (callRing && !speechActive) callRing.style.setProperty('--lvl', String(0.72 + Math.min(peak, 60) / 160));
        var now = performance.now();
        if (loud) {
          meter.lastLoud = now;
          meter.spoke = true;
          setState('listen');
        } else if (meter.spoke && now - meter.lastLoud > 180 && !speechActive && !busy) {
          meter.spoke = false;
          if (typeof stopListening === 'function') stopListening();
        }
        requestAnimationFrame(loop);
      }

      var wakeLock = null;
      var callPaused = false;
      function acquireWake() {
        try {
          if (!navigator.wakeLock || !navigator.wakeLock.request) return;
          navigator.wakeLock.request('screen').then(function (lock) {
            wakeLock = lock;
            lock.addEventListener('release', function () { wakeLock = null; });
          }).catch(function () {});
        } catch (e) {}
      }
      function releaseWake() {
        try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) {}
      }
      function setMediaSession(on) {
        try {
          if (!navigator.mediaSession) return;
          if (on) {
            if (window.MediaMetadata) {
              navigator.mediaSession.metadata = new MediaMetadata({
                title: 'استهلاك بلا ما تستهلك',
                artist: 'مساعد مغربي'
              });
            }
            navigator.mediaSession.playbackState = 'playing';
            navigator.mediaSession.setActionHandler('pause', function () { try { endCall(false); } catch (e) {} });
            navigator.mediaSession.setActionHandler('stop', function () { try { endCall(false); } catch (e) {} });
          } else {
            navigator.mediaSession.metadata = null;
            navigator.mediaSession.playbackState = 'none';
          }
        } catch (e2) {}
      }

      function beginCall() {
        callMode = true;
        callRetries = 0;
        callPaused = false;
        acquireWake();
        setMediaSession(true);
        callSid = 'c' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        setCall(true);
        say(t('callStarting', ''));
        buzz([120, 90, 120]);
        unlockAudio();
        var greetText = t('callGreet', '');
        var greetReady = (greetText && !deviceVoice) ? voiceRequest(greetText).then(function (r) {
          var ct = r.headers.get('content-type') || '';
          if (ct.indexOf('audio') === 0) return r.blob();
          return null;
        }).catch(function () { return null; }) : (greetText ? 'device' : null);
        if (!greetReady) { startListen(); return; }
        greetReady.then(function (blob) {
          if (!callMode) return;
          if (blob === 'device') {
            return deviceSpeak(greetText).then(function () { if (callMode) startListen(); });
          }
          if (blob) { pending.push({ blob: blob }); if (!speechActive) speakQueue(); }
          return drained().then(function () { if (callMode) startListen(); });
        }).catch(function () { if (callMode) startListen(); });
      }
      if (callBtn) {
        callBtn.addEventListener('click', function () {
          if (callMode) {
            endCall(false);
            return;
          }
          beginCall();
        });
      }
      audio.addEventListener('ended', function () {
        if (speechActive || busy) return;
        if (callMode) setTimeout(function () { try { rec.start(); } catch (e) {} }, 300);
      });
      resumeListen = function () {
        if (!callMode || listening || busy) return;
        setTimeout(function () { if (callMode && !listening && !busy) { try { rec.start(); } catch (e) {} } }, 300);
      };
      afterAnswer = function () {
        if (callMode && !listening) setTimeout(function () { try { rec.start(); } catch (e) {} }, 250);
      };
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') {
          if (!callMode) return;
          acquireWake();
          if (callPaused) {
            callPaused = false;
            var ms = document.getElementById('mic-state');
            if (ms) { ms.setAttribute('aria-live', 'polite'); ms.setAttribute('role', 'status'); }
            announceOnce(t('callResume', ''));
            setTimeout(function () { if (callMode) callQuiet(true); }, 4000);
            setTimeout(function () { if (callMode && !listening && !busy && !recorder.mr) startListen(); }, 1500);
            return;
          }
          if (!listening && !busy && !recorder.mr) startListen();
        } else if (callMode) {
          callPaused = true;
          try { rec.abort(); } catch (e1) {}
          try { rec.stop(); } catch (e2) {}
          if (recorder.mr) recStop(false);
          listening = false;
          setMic(false);
        }
      });

      if (location.search.indexOf('call=1') !== -1 && callBtn) {
        callBtn.setAttribute('data-ready', '1');
        setTimeout(function () { try { callBtn.focus(); } catch (e) {} }, 60);
      }
    }  }

  (function () {
    var btn = document.getElementById('call');
    if (!btn) return;
    if (window.SpeechRecognition || window.webkitSpeechRecognition) return;
    btn.hidden = false;
    btn.addEventListener('click', function () {
      var s = document.getElementById('status');
      var node = document.getElementById('i18n');
      var S2 = {};
      try { S2 = JSON.parse(node.textContent); } catch (e) {}
      if (s) { s.textContent = S2.noSR || ''; s.className = 'status err'; }
    });
  })();

  var playButtons = document.querySelectorAll('[data-play-audio]');
  for (var i = 0; i < playButtons.length; i++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        var el = document.getElementById(btn.getAttribute('data-play-audio'));
        if (!el) return;
        var others = document.querySelectorAll('audio');
        for (var k = 0; k < others.length; k++) { if (others[k] !== el) { try { others[k].pause(); } catch (e0) {} } }
        el.hidden = false;
        var p = el.play();
        if (p && p.catch) p.catch(function () {});
      });
    })(playButtons[i]);
  }

  var lookBtn = document.getElementById('speak-look');
  if (lookBtn) {
    var lookStatus = document.getElementById('look-status');
    var lookAudio = document.getElementById('look-audio');
    var card = document.querySelector('#look .card');
    lookBtn.addEventListener('click', function () {
      lookStatus.textContent = '';
      lookStatus.className = 'status';
      var others2 = document.querySelectorAll('audio');
      for (var k2 = 0; k2 < others2.length; k2++) { if (others2[k2] !== lookAudio) { try { others2[k2].pause(); } catch (e2) {} } }
      lookAudio.hidden = false;
      try { lookAudio.load(); } catch (e1) {}
      var p = lookAudio.play();
      if (p && p.catch) {
        p.catch(function () {
          lookStatus.textContent = t('speakFail', '');
          lookStatus.className = 'status err';
        });
      }
    });
  }
})();
