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

  function voiceUrl(text) {
    return API + '/webvoice?text=' + encodeURIComponent(String(text).slice(0, 400));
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

  function grabAudio(url) {
    return fetchT(url, {}, 90000).then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (ct.indexOf('audio') === 0) return r.blob();
      return r.text().then(function () {
        var err = new Error('voice');
        err.code = 'tts';
        throw err;
      });
    });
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
      return grabAudio(voiceUrl(text)).then(function (blob) {
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = URL.createObjectURL(blob);
        audio.hidden = false;
        audio.src = currentUrl;
        stopBtn.disabled = false;
        replayBtn.disabled = false;
        return audio.play().then(function () { return 'ok'; }).catch(function () { return 'blocked'; });
      });
    }

    function speakQueue() {
      if (!pending.length) {
        speechActive = false;
        setState('listen');
        if (speakIdle) { var f = speakIdle; speakIdle = null; f(); }
        return;
      }
      speechActive = true;
      var sentence = pending.shift();
      say(t('voicePreparing', ''));
      if (typeof stopListening === 'function') stopListening();
      grabAudio(voiceUrl(sentence)).then(function (blob) {
        if (!blob) { speakQueue(); return; }
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = URL.createObjectURL(blob);
        audio.hidden = false;
        audio.src = currentUrl;
        stopBtn.disabled = false;
        replayBtn.disabled = false;
        setState('speak');
        audio.play().catch(function () {});
        audio.onended = function () { speakQueue(); };
      }).catch(function (err) {
        if (err && err.code === 'tts') say(t('voiceUnavailable', ''), true);
        speakQueue();
      });
    }

    function enqueue(text) {
      spokeAny = true;
      pending.push(text);
      if (!speechActive) speakQueue();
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
        headers: { 'content-type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ text: text, sid: sidFor(), stream: true, mode: inCall ? 'call' : 'chat' })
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
            enqueue(obj.sentence);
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
        headers: { 'content-type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ text: text, sid: sidFor(), mode: inCall ? 'call' : 'chat' })
      }, 15000).then(function (r) {
        if (r.status === 429) { var e = new Error('limit'); e.code = 'limit'; throw e; }
        return r.json();
      });
    }

    function ask(text) {
      if (busy) return;
      busy = true;
      sendBtn.disabled = true;
      add('user', t('youLabel', 'You'), text);
      box.value = '';
      say(t('thinking', '...'));
      setState('think');
      cue();
      askStream(text)
        .then(function (reply) {
          lastReply = reply;
          replayBtn.disabled = false;
          add('bot', t('botLabel', 'مساعد مغربي'), reply);
          say(t('answered', '...'));
          return drained().then(function () { say(t('voiceOk', '')); });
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
              return play(reply).then(function (r) {
                say(r === 'blocked' ? t('voiceTap', '') : t('voiceOk', ''));
                return 'ok';
              }).catch(function (err) {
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
          if (a === document.body || form.contains(a)) box.focus();
          if (typeof afterAnswer === 'function') afterAnswer();
          if (inCall && typeof resumeListen === 'function') resumeListen();
        });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = (box.value || '').trim();
      if (!v) { say(t('emptyWarn', ''), true); box.focus(); return; }
      ask(v);
    });

    replayBtn.addEventListener('click', function () {
      if (!lastReply) return;
      say(t('replaying', '…'));
      play(lastReply).then(function () { say(t('replayed', '')); })
        .catch(function (err) {
          say(err && err.code === 'tts' ? t('voiceUnavailable', '') : t('replayFail', ''), true);
        });
    });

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
      var callMode = false;
      var finalText = '';

      function setMic(on) {
        if (!mic) return;
        mic.setAttribute('aria-pressed', on ? 'true' : 'false');
        mic.textContent = on ? t('micStop', 'Stop') : t('mic', 'Speak');
      }
      function setCall(on) {
        inCall = on;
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
        callSid = null;
        setCall(false);
        stopRing();
        try { rec.stop(); } catch (e) {}
        try { audio.pause(); } catch (e) {}
        pending.length = 0;
        speechActive = false;
        spokeAny = false;
        stopMeter();
        announceOnce(t('callEnded', ''));
      }

      rec.onstart = function () {
        listening = true;
        setMic(true);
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
        setMic(false);
        var code = ev && ev.error;
        if (callMode && code !== 'not-allowed' && code !== 'service-not-allowed') {
          setTimeout(function () {
            if (callMode && !busy && !listening) { try { rec.start(); } catch (e) {} }
          }, 600);
          return;
        }
        say(code === 'not-allowed' ? t('micDenied', '') : t('micUnsupported', ''), true);
        if (callMode) { callMode = false; setCall(false); callSid = null; }
      };
      rec.onend = function () {
        listening = false;
        setMic(false);
        var v = (finalText || '').trim();
        finalText = '';
        if (v && callMode && isHangup(v)) { endCall(true); return; }
        if (speechActive) { if (callMode) { setTimeout(function () { try { rec.start(); } catch (e4) {} }, 400); } return; }
        if (v || (callMode && !busy)) { box.value = v; ask(v); return; }
        if (callMode && !busy) {
          setTimeout(function () { try { rec.start(); } catch (e) {} }, 300);
        }
      };
      function startListen() {
        finalText = '';
        try { rec.start(); } catch (e) { say(t('micDenied', ''), true); }
      }
      if (mic) {
        mic.addEventListener('click', function () {
          if (listening) { rec.stop(); return; }
          if (callMode) { callMode = false; setCall(false); }
          startListen();
        });
      }
      var ring = document.getElementById('ring');
      var ringTimer = null;
      function stopRing() {
        if (ringTimer) { clearTimeout(ringTimer); ringTimer = null; }
        if (ring) { try { ring.pause(); ring.currentTime = 0; } catch (e) {} }
      }
      function playWelcome() {
        if (!callMode) return Promise.resolve('skip');
        if (currentUrl) { URL.revokeObjectURL(currentUrl); currentUrl = null; }
        audio.hidden = false;
        audio.src = '/assets/welcome.mp3';
        if (typeof stopListening === 'function') stopListening();
        return new Promise(function (res) {
          var done = false;
          function fin(v) { if (!done) { done = true; res(v); } }
          audio.onended = function () { fin('ok'); };
          setTimeout(function () { fin('timeout'); }, 30000);
          audio.play().catch(function () { fin('blocked'); });
        });
      }

      var meter = { active: false, ctx: null, analyser: null, stream: null, lastLoud: 0, spoke: false, opening: false };

      function playOpening() {
        if (speechActive || busy || !callMode) return;
        meter.opening = true;
        if (typeof stopListening === 'function') stopListening();
        if (currentUrl) { URL.revokeObjectURL(currentUrl); currentUrl = null; }
        audio.hidden = false;
        audio.src = '/assets/opening.ogg';
        setState('speak');
        audio.play().catch(function () { audio.src = ''; meter.opening = false; setState('listen'); cue(); });
        audio.onended = function () { meter.opening = false; setState('listen'); };
      }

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
          if (meter.opening) { try { audio.pause(); } catch (e3) {} meter.opening = false; setState('listen'); if (callMode) setTimeout(function () { try { rec.start(); } catch (e4) {} }, 150); }
        } else if (meter.spoke && now - meter.lastLoud > 180 && !speechActive && !busy && !meter.opening) {
          meter.spoke = false;
          playOpening();
        }
        requestAnimationFrame(loop);
      }

      function beginCall() {
        callMode = true;
        callSid = 'c' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        startMeter();

        setCall(true);
        say(t('callStarting', ''));
        if (ring) { try { ring.currentTime = 0; ring.play().catch(function () {}); } catch (e) {} }
        ringTimer = setTimeout(function () {
          stopRing();
          if (!callMode) return;
          announceOnce(t('callConnected', ''));
          var started = false;
          function go() {
            if (started || !callMode) return;
            started = true;
            startListen();
          }
          playWelcome().then(go).catch(go);
        }, 7000);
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
      if (location.search.indexOf('call=1') !== -1 && callBtn) {
        callBtn.setAttribute('data-ready', '1');
      }
    }  }

  var playButtons = document.querySelectorAll('[data-play-audio]');
  for (var i = 0; i < playButtons.length; i++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        var el = document.getElementById(btn.getAttribute('data-play-audio'));
        if (!el) return;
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
      lookAudio.hidden = false;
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
