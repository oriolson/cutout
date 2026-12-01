const MAX_BYTES = 25 * 1024 * 1024;
const allowedTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
const input = document.querySelector("#file-input");
const dropZone = document.querySelector("#drop-zone");
const resultPanel = document.querySelector("#result-panel");
const previewArea = document.querySelector("#preview");
const preview = document.querySelector("#preview-image");
const loading = document.querySelector("#loading");
const loadingDetail = document.querySelector("#loading-detail");
const title = document.querySelector("#result-title");
const download = document.querySelector("#download");
const copy = document.querySelector("#copy");
const copyStatus = document.querySelector("#copy-status");
const showResult = document.querySelector("#show-result");
const showOriginal = document.querySelector("#show-original");
const zoomIn = document.querySelector("#zoom-in");
const zoomOut = document.querySelector("#zoom-out");
const zoomReset = document.querySelector("#zoom-reset");
const zoomLevel = document.querySelector("#zoom-level");
const message = document.querySelector("#message");
const nativeProcessor = document.documentElement.dataset.processor === "native";
let processorWorker = null;
if (nativeProcessor) {
  document.querySelector("#privacy-note").textContent = "Your images stay on your Mac.";
}

let originalUrl = null;
let resultUrl = null;
let resultBlob = null;
let currentRequest = null;
let zoom = 1;
let panX = 0;
let panY = 0;
let panStart = null;

function updateZoom() {
  const width = previewArea.clientWidth;
  const height = previewArea.clientHeight;
  const fit = Math.min(width / preview.naturalWidth, height / preview.naturalHeight);
  const imageWidth = preview.naturalWidth ? preview.naturalWidth * fit : 0;
  const imageHeight = preview.naturalHeight ? preview.naturalHeight * fit : 0;
  const maxX = Math.max(0, (imageWidth * zoom - width) / 2);
  const maxY = Math.max(0, (imageHeight * zoom - height) / 2);
  panX = Math.max(-maxX, Math.min(maxX, panX));
  panY = Math.max(-maxY, Math.min(maxY, panY));
  preview.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
  previewArea.classList.toggle("zoomed", zoom > 1);
  zoomLevel.textContent = `${Math.round(zoom * 100)}%`;
  zoomOut.disabled = !resultUrl || zoom <= 1;
  zoomIn.disabled = !resultUrl || zoom >= 4;
  zoomReset.disabled = !resultUrl || (zoom === 1 && panX === 0 && panY === 0);
}

function setZoom(value, point = null) {
  const nextZoom = Math.max(1, Math.min(4, value));
  if (point && nextZoom !== zoom) {
    const bounds = previewArea.getBoundingClientRect();
    const x = point.x - bounds.left - bounds.width / 2;
    const y = point.y - bounds.top - bounds.height / 2;
    panX = x - (x - panX) * nextZoom / zoom;
    panY = y - (y - panY) * nextZoom / zoom;
  }
  zoom = nextZoom;
  updateZoom();
}

function clearUrls() {
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  originalUrl = null;
  resultUrl = null;
  resultBlob = null;
}

function setMessage(text) {
  message.textContent = text;
  message.hidden = !text;
}

function setView(original) {
  preview.src = original ? originalUrl : resultUrl;
  preview.alt = original ? "Original image" : "Your image with its background removed";
  showOriginal.classList.toggle("active", original);
  showResult.classList.toggle("active", !original);
  showOriginal.setAttribute("aria-pressed", String(original));
  showResult.setAttribute("aria-pressed", String(!original));
}

function reset() {
  if (currentRequest) currentRequest.abort();
  currentRequest = null;
  clearUrls();
  preview.removeAttribute("src");
  download.removeAttribute("href");
  copy.disabled = true;
  copyStatus.textContent = "";
  copyStatus.classList.remove("error");
  input.value = "";
  resultPanel.hidden = true;
  dropZone.hidden = false;
  loading.hidden = true;
  panStart = null;
  panX = 0;
  panY = 0;
  previewArea.classList.remove("panning");
  setZoom(1);
  setMessage("");
}

function processInBrowser(file, signal) {
  return new Promise((resolve, reject) => {
    if (!processorWorker) {
      processorWorker = new Worker(new URL("./processor.js", document.baseURI), { type: "module" });
    }
    const worker = processorWorker;
    const cleanup = () => {
      worker.onmessage = null;
      worker.onerror = null;
      signal.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      cleanup();
      worker.terminate();
      if (processorWorker === worker) processorWorker = null;
      reject(new DOMException("Processing cancelled.", "AbortError"));
    };
    worker.onmessage = ({ data }) => {
      if (data.type === "progress") {
        loadingDetail.textContent = data.message;
      } else if (data.type === "result") {
        cleanup();
        resolve(data.blob);
      } else if (data.type === "error") {
        cleanup();
        worker.terminate();
        if (processorWorker === worker) processorWorker = null;
        console.error("Browser processing failed:", data.error);
        reject(new Error("Could not remove the background. Check the image or your connection and try again."));
      }
    };
    worker.onerror = (error) => {
      cleanup();
      worker.terminate();
      if (processorWorker === worker) processorWorker = null;
      console.error("Browser processor failed:", error);
      reject(new Error("Could not start image processing. Check your connection or try another browser."));
    };
    signal.addEventListener("abort", cancel, { once: true });
    worker.postMessage(file);
  });
}

async function processImage(file) {
  if (!file) return;
  if (!allowedTypes.has(file.type)) {
    setMessage("Choose a PNG, JPEG, or WebP image.");
    return;
  }
  if (file.size === 0 || file.size > MAX_BYTES) {
    setMessage("Choose an image smaller than 25 MB.");
    return;
  }
  reset();
  const controller = new AbortController();
  currentRequest = controller;
  originalUrl = URL.createObjectURL(file);
  preview.src = originalUrl;
  preview.alt = "Original image";
  dropZone.hidden = true;
  resultPanel.hidden = false;
  loading.hidden = false;
  loadingDetail.textContent = nativeProcessor ? "This may take a moment." : "Preparing the model. First use may take a few minutes.";
  title.textContent = "Working on it";
  download.setAttribute("aria-disabled", "true");
  showOriginal.disabled = true;
  showResult.disabled = true;

  try {
    let blob;
    if (nativeProcessor) {
      const response = await fetch("/api/remove", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
        signal: controller.signal,
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Could not remove the background. Please try again.");
      }
      blob = await response.blob();
    } else {
      blob = await processInBrowser(file, controller.signal);
    }
    if (currentRequest !== controller) return;
    resultBlob = blob;
    resultUrl = URL.createObjectURL(blob);
    download.href = resultUrl;
    download.download = `${file.name.replace(/\.[^.]+$/, "") || "image"}-cutout.png`;
    download.removeAttribute("aria-disabled");
    copy.disabled = false;
    title.textContent = "Background removed";
    showOriginal.disabled = false;
    showResult.disabled = false;
    setView(false);
    updateZoom();
  } catch (error) {
    if (error.name === "AbortError") return;
    if (currentRequest !== controller) return;
    reset();
    setMessage(error.message || "Could not remove the background. Please try again.");
  } finally {
    if (currentRequest === controller) {
      currentRequest = null;
      loading.hidden = true;
    }
  }
}

document.querySelector("#choose-button").addEventListener("click", () => input.click());
input.addEventListener("change", () => processImage(input.files[0]));
document.querySelector("#new-button").addEventListener("click", reset);
copy.addEventListener("click", async () => {
  const image = resultBlob;
  if (!image) return;
  copyStatus.classList.remove("error");
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
    copyStatus.classList.add("error");
    copyStatus.textContent = "Copy isn't supported in this browser. Download the PNG instead.";
    return;
  }
  copy.disabled = true;
  copyStatus.textContent = "Copying cutout…";
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
    if (resultBlob === image) copyStatus.textContent = "Cutout copied.";
  } catch (error) {
    console.error("Could not copy image:", error);
    if (resultBlob === image) {
      copyStatus.classList.add("error");
      copyStatus.textContent = "Couldn't copy. Check clipboard permissions or download the PNG.";
    }
  } finally {
    if (resultBlob === image) copy.disabled = false;
  }
});
showOriginal.addEventListener("click", () => setView(true));
showResult.addEventListener("click", () => setView(false));
zoomOut.addEventListener("click", () => setZoom(zoom - 0.5));
zoomIn.addEventListener("click", () => setZoom(zoom + 0.5));
zoomReset.addEventListener("click", () => setZoom(1));
preview.addEventListener("load", updateZoom);
new ResizeObserver(updateZoom).observe(previewArea);
previewArea.addEventListener("wheel", (event) => {
  if (!resultUrl || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !event.deltaY) return;
  const delta = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
    event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? previewArea.clientHeight : 1);
  const nextZoom = Math.max(1, Math.min(4, zoom * Math.exp(-delta * 0.0025)));
  if (nextZoom === zoom) return;
  event.preventDefault();
  setZoom(nextZoom, { x: event.clientX, y: event.clientY });
}, { passive: false });
previewArea.addEventListener("dblclick", (event) => {
  if (!resultUrl) return;
  setZoom(zoom > 1 ? 1 : 2, { x: event.clientX, y: event.clientY });
});
previewArea.addEventListener("pointerdown", (event) => {
  if (zoom <= 1 || event.button !== 0 || !resultUrl) return;
  panStart = { x: event.clientX, y: event.clientY, panX, panY };
  previewArea.setPointerCapture(event.pointerId);
  previewArea.classList.add("panning");
});
previewArea.addEventListener("pointermove", (event) => {
  if (!panStart) return;
  panX = panStart.panX + event.clientX - panStart.x;
  panY = panStart.panY + event.clientY - panStart.y;
  updateZoom();
});
function stopPanning() {
  panStart = null;
  previewArea.classList.remove("panning");
}
previewArea.addEventListener("pointerup", stopPanning);
previewArea.addEventListener("pointercancel", stopPanning);
previewArea.addEventListener("lostpointercapture", stopPanning);
resultPanel.addEventListener("keydown", (event) => {
  if (!resultUrl || event.ctrlKey || event.metaKey || event.altKey ||
      event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
  if (event.key === "+" || event.key === "=") {
    event.preventDefault();
    setZoom(zoom + 0.5);
    return;
  }
  if (event.key === "-" || event.key === "_") {
    event.preventDefault();
    setZoom(zoom - 0.5);
    return;
  }
  if (event.key === "0") {
    event.preventDefault();
    setZoom(1);
    return;
  }
  if (event.target !== previewArea || zoom <= 1) return;
  const directions = {
    ArrowLeft: [1, 0],
    ArrowRight: [-1, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  };
  const direction = directions[event.key];
  if (!direction) return;
  event.preventDefault();
  const distance = event.shiftKey ? 80 : 20;
  panX += direction[0] * distance;
  panY += direction[1] * distance;
  updateZoom();
});
for (const event of ["dragenter", "dragover"]) {
  dropZone.addEventListener(event, (e) => {
    e.preventDefault();
    dropZone.classList.add("dragging");
  });
}
for (const event of ["dragleave", "drop"]) {
  dropZone.addEventListener(event, (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragging");
  });
}
dropZone.addEventListener("drop", (event) => processImage(event.dataTransfer.files[0]));
document.addEventListener("paste", (event) => {
  const file = [...event.clipboardData.files].find((item) => item.type.startsWith("image/"));
  if (file) {
    event.preventDefault();
    processImage(file);
  }
});
