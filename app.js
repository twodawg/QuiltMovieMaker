(() => {
  "use strict";

  /* ── DOM refs ────────────────────────────────────────────── */
  const els = {
    videoInput:      document.getElementById("videoInput"),
    rowsInput:       document.getElementById("rowsInput"),
    colsInput:       document.getElementById("colsInput"),
    zoomInput:       document.getElementById("zoomInput"),
    zoomValue:       document.getElementById("zoomValue"),
    tileSizeText:    document.getElementById("tileSizeText"),
    fpsInput:        document.getElementById("fpsInput"),
    loopsInput:      document.getElementById("loopsInput"),
    spreadInput:     document.getElementById("spreadInput"),
    invertOrderInput:document.getElementById("invertOrderInput"),
    generateBtn:     document.getElementById("generateBtn"),
    downloadLink:    document.getElementById("downloadLink"),
    sourceMeta:      document.getElementById("sourceMeta"),
    outputMeta:      document.getElementById("outputMeta"),
    audioStatus:     document.getElementById("audioStatus"),
    stateStatus:     document.getElementById("stateStatus"),
    progressBar:     document.getElementById("progressBar"),
    message:         document.getElementById("message"),
    sourceVideo:     document.getElementById("sourceVideo"),
    outputVideo:     document.getElementById("outputVideo"),
    renderCanvas:    document.getElementById("renderCanvas"),
    driverVideo:     document.getElementById("driverVideo"),
  };

  /* ── State ───────────────────────────────────────────────── */
  const state = {
    inputFile: null,
    inputUrl: "",
    outputUrl: "",
    running: false,
    sourceHasAudio: false,
    sourceWidth: 0,
    sourceHeight: 0,
  };

  const ctx = els.renderCanvas.getContext("2d", { alpha: false });

  /* ── Helpers ─────────────────────────────────────────────── */
  function intVal(el, fb) {
    const n = parseInt(el.value, 10);
    return Number.isFinite(n) ? n : fb;
  }
  function floatVal(el, fb) {
    const n = parseFloat(el.value);
    return Number.isFinite(n) ? n : fb;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function setMsg(t, err) {
    els.message.textContent = t;
    els.message.classList.toggle("error", !!err);
    if (err) console.error("[QuiltVideoMaker]", t);
  }
  function setSt(t) { els.stateStatus.textContent = t; }
  function setAudio(t) { els.audioStatus.textContent = t; }

  function revokeUrl(key) {
    if (state[key]) { URL.revokeObjectURL(state[key]); state[key] = ""; }
  }

  function fmtTime(s) {
    if (!Number.isFinite(s)) return "0:00";
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  /* ── Tile size from zoom ─────────────────────────────────── */
  function getTileSize() {
    const zoom = floatVal(els.zoomInput, 0.167);
    const sw = state.sourceWidth || 1920;
    const sh = state.sourceHeight || 1080;
    return {
      zoom,
      tileWidth:  Math.max(1, Math.round(sw * zoom)),
      tileHeight: Math.max(1, Math.round(sh * zoom)),
      sourceKnown: state.sourceWidth > 0,
    };
  }

  /* ── Output meta + validation ────────────────────────────── */
  function updateOutputMeta() {
    const rows = intVal(els.rowsInput, 12);
    const cols = intVal(els.colsInput, 8);
    const { zoom, tileWidth, tileHeight, sourceKnown } = getTileSize();
    const fps   = intVal(els.fpsInput, 60);
    const loops = intVal(els.loopsInput, 4);
    const reverse = els.invertOrderInput.checked;
    const w = cols * tileWidth, h = rows * tileHeight;

    els.tileSizeText.value = sourceKnown
      ? tileWidth + "\u00d7" + tileHeight + " (from source)"
      : tileWidth + "\u00d7" + tileHeight + " (assumed 1920\u00d71080)";
    els.zoomValue.textContent = zoom.toFixed(3) + "x";
    els.outputMeta.textContent =
      w + "\u00d7" + h + ", tile " + tileWidth + "\u00d7" + tileHeight + ", " +
      "zoom " + zoom.toFixed(3) + "x, " + (rows * cols) + " tiles, " +
      fps + " fps, " + loops + " loops" + (reverse ? ", reverse playback" : "");
  }

  function validate() {
    const rows = intVal(els.rowsInput, 12);
    const cols = intVal(els.colsInput, 8);
    const { zoom, tileWidth, tileHeight } = getTileSize();
    const fps   = intVal(els.fpsInput, 60);
    const loops = intVal(els.loopsInput, 4);
    const spread = floatVal(els.spreadInput, 2);
    const w = cols * tileWidth, h = rows * tileHeight;

    let e = "";
    if (!state.inputFile)               e = "Pick an input video.";
    else if (rows < 1 || cols < 1)      e = "Rows and columns must be at least 1.";
    else if (!(zoom > 0) || zoom > 4)   e = "Tile zoom must be > 0 and at most 4.";
    else if (tileWidth < 4 || tileHeight < 4) e = "Zoom too low \u2013 tile < 4 px.";
    else if (fps < 1 || fps > 120)      e = "FPS must be 1\u2013120.";
    else if (loops < 1 || loops > 100)  e = "Loops must be 1\u2013100.";
    else if (!(spread > 0))             e = "History spread must be > 0.";
    else if (w > 8192 || h > 8192)      e = "Output > 8192 px. Lower rows/cols/zoom.";

    els.generateBtn.disabled = !!e || state.running;
    if (!state.running) setMsg(e);
    updateOutputMeta();
    return !e;
  }

  /* ── Recorder MIME detection ─────────────────────────────── */
  function pickMime() {
    const candidates = getRecorderCandidates();
    return candidates.length ? candidates[0] : "";
  }
  
  function isSafariRecorderTarget() {
    const ua = navigator.userAgent || "";
    return /Safari\//.test(ua)
      && !/Chrome\//.test(ua)
      && !/Chromium\//.test(ua)
      && !/Edg\//.test(ua)
      && !/OPR\//.test(ua)
      && !/CriOS\//.test(ua)
      && !/FxiOS\//.test(ua);
  }

  function getRecorderCandidates() {
    const mp4 = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4;codecs=avc1.42E01E,opus",
      "video/mp4",
    ];
    const webm = [
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp8",
      "video/webm",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp9",
    ];
    const preferred = isSafariRecorderTarget() ? mp4.concat(webm) : webm.concat(mp4);
    return preferred.filter((mime) => MediaRecorder.isTypeSupported(mime));
  }

  function extForMime(mime) {
    if (mime && mime.startsWith("video/mp4")) return "mp4";
    return "webm";
  }

  /* ── Wait for video to be playable ───────────────────────── */
  function waitForPlayable(video) {
    return new Promise((resolve, reject) => {
      if (video.readyState >= 3) { resolve(); return; }
      function onReady() { off(); resolve(); }
      function onErr()   { off(); reject(new Error("Video data failed to load.")); }
      function off() {
        video.removeEventListener("canplay", onReady);
        video.removeEventListener("error", onErr);
      }
      video.addEventListener("canplay", onReady);
      video.addEventListener("error", onErr);
    });
  }

  /* ── Quilt logic (mirrors LINQPad script) ────────────────── */
  function sampleEven(arr, count) {
    if (!arr.length || count < 1) return [];
    if (arr.length === 1) return Array(count).fill(arr[0]);
    const out = [];
    const maxIdx = arr.length - 1;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1);
      out.push(arr[Math.min(Math.floor(t * maxIdx), maxIdx)]);
    }
    return out;
  }

  function remapQuilt(frames, rows, cols) {
    const n = rows * cols;
    const sel = sampleEven(frames, n);
    const ord = sel.slice().reverse();
    const quilt = new Array(n);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const src = r * cols + c;
        const dst = (rows - 1 - r) * cols + c;
        quilt[dst] = ord[src];
      }
    return quilt;
  }

  function drawQuilt(history, rows, cols, tw, th) {
    const mapped = remapQuilt(history, rows, cols);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, els.renderCanvas.width, els.renderCanvas.height);
    for (let i = 0; i < mapped.length; i++) {
      if (!mapped[i]) continue;
      const x = (i % cols) * tw;
      const y = Math.floor(i / cols) * th;
      ctx.drawImage(mapped[i], x, y, tw, th);
    }
  }

  function grabFrame(video, tw, th) {
    const c = document.createElement("canvas");
    c.width = tw; c.height = th;
    c.getContext("2d", { alpha: false }).drawImage(video, 0, 0, tw, th);
    return c;
  }

  function waitForSeek(video, time) {
    return new Promise((resolve, reject) => {
      const target = clamp(time, 0, Number.isFinite(video.duration) ? video.duration : time);
      const done = () => {
        off();
        resolve();
      };
      const fail = () => {
        off();
        reject(new Error("Video seek failed during reverse playback."));
      };
      const off = () => {
        video.removeEventListener("seeked", done);
        video.removeEventListener("error", fail);
      };

      if (Math.abs(video.currentTime - target) < 0.001 && video.readyState >= 2) {
        resolve();
        return;
      }

      video.addEventListener("seeked", done, { once: true });
      video.addEventListener("error", fail, { once: true });
      if (typeof video.fastSeek === "function") video.fastSeek(target);
      else video.currentTime = target;
    });
  }

  async function renderReverseLoops(driver, history, opts) {
    const { duration, fps, loops, tw, th, rows, cols, spread, recorderFailed } = opts;
    const frameCount = Math.max(1, Math.ceil(duration * fps));
    const maxHist = Math.max(rows * cols, Math.ceil(fps * spread));
    const epsilon = Math.min(1 / Math.max(fps * 4, 1), 0.001);

    for (let loopIndex = 0; loopIndex < loops; loopIndex++) {
      const loopStart = performance.now();

      for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
        await Promise.race([
          waitForSeek(driver, Math.max(0, duration - ((frameIndex + 1) / fps) - epsilon)),
          recorderFailed,
        ]);

        history.push(grabFrame(driver, tw, th));
        if (history.length > maxHist) history.splice(0, history.length - maxHist);
        drawQuilt(history, rows, cols, tw, th);

        const loopProgress = (frameIndex + 1) / frameCount;
        const total = clamp((loopIndex + loopProgress) / loops, 0, 1);
        els.progressBar.value = total;
        setMsg(
          "Rendering " + Math.round(total * 100) + "% " +
          "(reverse loop " + (loopIndex + 1) + "/" + loops +
          ", " + fmtTime(duration * (1 - loopProgress)) + "/" + fmtTime(duration) + ")"
        );

        const targetWallTime = loopStart + ((frameIndex + 1) * 1000 / fps);
        const waitMs = targetWallTime - performance.now();
        if (waitMs > 1) {
          await Promise.race([
            new Promise((resolve) => setTimeout(resolve, waitMs)),
            recorderFailed,
          ]);
        }
      }

      console.log("[QuiltVideoMaker] Reverse loop", loopIndex + 1, "/", loops, "done");
    }
  }

  /* ── Main generation ─────────────────────────────────────── */
  async function runGeneration() {
    if (state.running || !validate()) return;
    state.running = true;
    validate(); // disables button

    els.downloadLink.classList.add("disabled");
    els.downloadLink.href = "#";
    els.downloadLink.setAttribute("aria-disabled", "true");
    setSt("Preparing");
    setMsg("Loading video data\u2026");
    els.progressBar.value = 0;

    const rows   = intVal(els.rowsInput, 12);
    const cols   = intVal(els.colsInput, 8);
    const { tileWidth: tw, tileHeight: th } = getTileSize();
    const invert = els.invertOrderInput.checked;
    const loops  = intVal(els.loopsInput, 4);
    const spread = floatVal(els.spreadInput, 2);
    const outFps = intVal(els.fpsInput, 60);

    els.renderCanvas.width  = cols * tw;
    els.renderCanvas.height = rows * th;

    const driver = els.driverVideo;
    let driverUrl = "";
    let recorder = null;
    const chunks = [];
    let audioCtx = null;

    try {
      /* ── 1. Load driver video from a FRESH blob URL ──────── */
      driverUrl = URL.createObjectURL(state.inputFile);
      driver.pause();
      driver.removeAttribute("src");
      driver.load(); // full reset
      driver.muted   = true;
      driver.loop    = false;
      driver.preload = "auto";
      driver.src     = driverUrl;

      await waitForPlayable(driver);

      const dur = driver.duration;
      if (!Number.isFinite(dur) || dur <= 0) {
        throw new Error("Video has no valid duration.");
      }

      console.log("[QuiltVideoMaker] Source ready:",
        driver.videoWidth + "x" + driver.videoHeight, fmtTime(dur));

      /* ── 2. Audio via Web Audio API (muted element safe) ─── */
      let audioDest = null;
      let hasAudio = false;

      if (!invert) {
        try {
          audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          const src = audioCtx.createMediaElementSource(driver);
          audioDest = audioCtx.createMediaStreamDestination();
          src.connect(audioDest);
          // NOT connected to audioCtx.destination — no speaker output
          hasAudio = true;
        } catch (ae) {
          console.warn("[QuiltVideoMaker] Audio capture failed:", ae.message);
        }
      }

      state.sourceHasAudio = hasAudio;
      setAudio(
        invert
          ? "Audio disabled in reverse mode"
          : (hasAudio ? "Audio captured via Web Audio" : "No audio captured")
      );

      /* ── 3. Build combined output stream ─────────────────── */
      // Draw an initial black frame so the canvas has content before capture
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, els.renderCanvas.width, els.renderCanvas.height);

      // captureStream compatibility (webkit prefix for some Safari versions)
      const captureStreamFn = els.renderCanvas.captureStream
        || els.renderCanvas.webkitCaptureStream;
      if (!captureStreamFn) {
        throw new Error("This browser does not support canvas.captureStream().");
      }
      const canvasStream = captureStreamFn.call(els.renderCanvas, outFps);
      console.log("[QuiltVideoMaker] Canvas stream created, tracks:",
        canvasStream.getTracks().map(t => t.kind + ":" + t.readyState));
      const outStream = new MediaStream();
      for (const t of canvasStream.getVideoTracks()) outStream.addTrack(t);
      if (hasAudio && audioDest) {
        for (const t of audioDest.stream.getAudioTracks()) outStream.addTrack(t);
      }

      /* ── 4. MediaRecorder ────────────────────────────────── */
      const mime = pickMime();
      const prefersMp4 = isSafariRecorderTarget();
      console.log("[QuiltVideoMaker] Recording MIME:", mime || "(browser default)");
      console.log("[QuiltVideoMaker] Recorder preference:", prefersMp4 ? "mp4-first" : "webm-first");
      const recOpts = { videoBitsPerSecond: 8_000_000 };
      if (mime) recOpts.mimeType = mime;

      recorder = new MediaRecorder(outStream, recOpts);
      console.log("[QuiltVideoMaker] MediaRecorder created, state:", recorder.state,
        "mimeType:", recorder.mimeType);
      let rejectRecorderFailure = null;
      const recorderFailed = new Promise((_, reject) => {
        rejectRecorderFailure = reject;
      });
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
          console.log("[QuiltVideoMaker] Chunk:", ev.data.size, "bytes, total chunks:", chunks.length);
        }
      };
      recorder.onerror = (ev) => {
        const error = ev.error || new Error("MediaRecorder failed.");
        console.error("[QuiltVideoMaker] Recorder error:", error);
        if (rejectRecorderFailure) rejectRecorderFailure(error);
      };
      const stopProm = new Promise((r) => { recorder.onstop = r; });

      /* ── 5. Frame pump ───────────────────────────────────── */
      const history = [];

      function pump() {
        if (driver.readyState < 2) return; // no decoded frame yet
        history.push(grabFrame(driver, tw, th));
        const maxHist = Math.max(rows * cols, Math.ceil(outFps * spread));
        if (history.length > maxHist) history.splice(0, history.length - maxHist);
        drawQuilt(history, rows, cols, tw, th);
      }

      const useRVFC = typeof driver.requestVideoFrameCallback === "function";
      let rvfcId = 0, rafId = 0;

      function startPump() {
        if (useRVFC) {
          const cb = () => {
            if (!state.running) return;
            pump();
            rvfcId = driver.requestVideoFrameCallback(cb);
          };
          rvfcId = driver.requestVideoFrameCallback(cb);
        } else {
          let last = 0;
          const gap = 1000 / outFps;
          const tick = (now) => {
            if (!state.running) return;
            if (now - last >= gap && !driver.paused && !driver.ended) {
              last = now; pump();
            }
            rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
        }
      }
      function stopPump() {
        if (useRVFC && rvfcId) {
          try { driver.cancelVideoFrameCallback(rvfcId); } catch(_) {}
        }
        if (rafId) cancelAnimationFrame(rafId);
      }

      /* ── 6. Loop handling ────────────────────────────────── */
      let loopsDone = 0;
      const finished = invert
        ? renderReverseLoops(driver, history, {
            duration: dur,
            fps: outFps,
            loops,
            tw,
            th,
            rows,
            cols,
            spread,
            recorderFailed,
          })
        : new Promise((resolve, reject) => {
            driver.onended = () => {
              loopsDone++;
              console.log("[QuiltVideoMaker] Loop", loopsDone, "/", loops, "done");
              els.progressBar.value = clamp(loopsDone / loops, 0, 1);
              setMsg("Loop " + loopsDone + "/" + loops + " complete");

              if (loopsDone >= loops) {
                resolve();
              } else {
                driver.currentTime = 0;
                driver.play().catch((e) =>
                  reject(new Error("Loop replay failed: " + e.message))
                );
              }
            };
            driver.onerror = () => reject(new Error("Video playback error during recording."));
          });

      if (!invert) {
        /* Live progress via timeupdate */
        driver.ontimeupdate = () => {
          if (!state.running) return;
          const lp = dur > 0 ? driver.currentTime / dur : 0;
          const total = clamp((loopsDone + lp) / loops, 0, 1);
          els.progressBar.value = total;
          setMsg(
            "Rendering " + Math.round(total * 100) + "% " +
            "(loop " + (loopsDone + 1) + "/" + loops +
            ", " + fmtTime(driver.currentTime) + "/" + fmtTime(dur) + ")"
          );
        };
      }

      /* ── 7. Start! ──────────────────────────────────────── */
      setSt("Recording");
      setMsg("Recording " + loops + " loop(s)" + (invert ? " in reverse\u2026" : "\u2026"));
      recorder.start(500);
      console.log("[QuiltVideoMaker] Recorder started, state:", recorder.state);
      if (!invert) {
        startPump();
        console.log("[QuiltVideoMaker] Frame pump started, playing video...");
        await driver.play();
        console.log("[QuiltVideoMaker] Video playing");
      } else {
        driver.pause();
        await waitForSeek(driver, Math.max(0, dur - Math.min(1 / outFps, 0.001)));
      }
      await Promise.race([finished, recorderFailed]);

      /* ── 8. Finalize ─────────────────────────────────────── */
      state.running = false;
      stopPump();
      driver.ontimeupdate = null;
      recorder.stop();
      await stopProm;

      const ext  = extForMime(recorder.mimeType || mime);
      const blob = new Blob(chunks, { type: recorder.mimeType || mime || "video/webm" });
      if (!blob.size) throw new Error("Recording produced 0 bytes.");

      console.log("[QuiltVideoMaker] Output:", (blob.size / 1048576).toFixed(2), "MB", ext);

      revokeUrl("outputUrl");
      state.outputUrl = URL.createObjectURL(blob);
      els.outputVideo.src = state.outputUrl;

      const aspect = (tw / th).toFixed(4);
      const stem   = (state.inputFile.name || "quilt").replace(/\.[^.]+$/, "");
      const fname  = stem + "_qs" + cols + "x" + rows + "_a" + aspect + "." + ext;
      els.downloadLink.download = fname;
      els.downloadLink.href     = state.outputUrl;
      els.downloadLink.classList.remove("disabled");
      els.downloadLink.setAttribute("aria-disabled", "false");

      setAudio(invert ? "No audio track in reverse mode" : (hasAudio ? "Audio preserved" : "No audio track"));
      setSt("Complete");
      setMsg("Done! " + (blob.size / 1048576).toFixed(2) + " MB (" + ext.toUpperCase() + ")");
      els.progressBar.value = 1;

      /* cleanup */
      outStream.getTracks().forEach((t) => t.stop());
      canvasStream.getTracks().forEach((t) => t.stop());

    } catch (err) {
      state.running = false;
      setSt("Error");
      const message = err instanceof Error ? err.message : String(err);
      const friendlyMessage = /EncodingError|encoder initialization failed/i.test(message)
        ? "This browser could not start the selected video encoder. Safari can usually write MP4; Chromium-based browsers are more reliable with WebM."
        : message;
      setMsg(friendlyMessage, true);
      els.progressBar.value = 0;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch (_) {}
      }
    } finally {
      driver.pause();
      driver.ontimeupdate = null;
      driver.onended = null;
      driver.onerror = null;
      if (driverUrl) URL.revokeObjectURL(driverUrl);
      if (audioCtx) audioCtx.close().catch(() => {});
      validate();
    }
  }

  /* ── File selection ──────────────────────────────────────── */
  function onFileChange(e) {
    const file = e.target.files && e.target.files[0];
    state.inputFile = file || null;

    revokeUrl("inputUrl");
    revokeUrl("outputUrl");
    els.outputVideo.removeAttribute("src");
    els.downloadLink.classList.add("disabled");
    els.downloadLink.href = "#";
    els.downloadLink.setAttribute("aria-disabled", "true");
    els.progressBar.value = 0;

    if (!file) {
      state.sourceWidth = state.sourceHeight = 0;
      els.sourceVideo.removeAttribute("src");
      els.sourceMeta.textContent = "No video selected";
      setAudio("Unknown");
      setSt("Idle");
      setMsg("");
      validate();
      return;
    }

    state.inputUrl = URL.createObjectURL(file);
    els.sourceVideo.src = state.inputUrl;

    els.sourceVideo.onloadedmetadata = function () {
      var w = els.sourceVideo.videoWidth  || 0;
      var h = els.sourceVideo.videoHeight || 0;
      state.sourceWidth  = w;
      state.sourceHeight = h;
      els.sourceMeta.textContent =
        file.name + " (" + w + "\u00d7" + h + ", " + fmtTime(els.sourceVideo.duration) + ")";
      setSt("Ready");
      setMsg("Ready to generate.");
      validate();
    };
    els.sourceVideo.onerror = function () {
      setSt("Error");
      setMsg("Could not load selected video.", true);
      validate();
    };
  }

  /* ── Wire events ─────────────────────────────────────────── */
  els.videoInput.addEventListener("change", onFileChange);
  [els.rowsInput, els.colsInput, els.zoomInput, els.fpsInput,
   els.loopsInput, els.spreadInput, els.invertOrderInput
  ].forEach(function (el) {
    el.addEventListener("input",  function () { updateOutputMeta(); validate(); });
    el.addEventListener("change", function () { updateOutputMeta(); validate(); });
  });
  els.generateBtn.addEventListener("click", runGeneration);

  updateOutputMeta();
  validate();
})();
