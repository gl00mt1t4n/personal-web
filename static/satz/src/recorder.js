function pickWebmMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

const TEXT_ENCODER = new TextEncoder();

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || null), type, quality);
    } catch {
      resolve(null);
    }
  });
}

function buildSvgBlob(canvas) {
  const width = canvas.width || 1080;
  const height = canvas.height || 1350;
  const pngDataUrl = canvas.toDataURL('image/png');
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <image href="${pngDataUrl}" xlink:href="${pngDataUrl}" width="${width}" height="${height}" preserveAspectRatio="none"/>`,
    '</svg>',
    '',
  ].join('\n');
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}

function buildPdfBlob(jpegBytes, width, height) {
  const chunks = [];
  const offsets = [];
  let offset = 0;

  const pushBytes = (bytes) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushText = (str) => pushBytes(TEXT_ENCODER.encode(str));
  const beginObj = (id) => {
    offsets[id] = offset;
    pushText(`${id} 0 obj\n`);
  };

  pushBytes(new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
    0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
  ]));

  beginObj(1);
  pushText('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  beginObj(2);
  pushText('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  beginObj(3);
  pushText(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] `
    + '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
  );

  beginObj(4);
  pushText(
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} `
    + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
  );
  pushBytes(jpegBytes);
  pushText('\nendstream\nendobj\n');

  const content = `q\n${width} 0 0 ${height} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = TEXT_ENCODER.encode(content);
  beginObj(5);
  pushText(`<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushText('endstream\nendobj\n');

  const xrefStart = offset;
  let xref = 'xref\n0 6\n0000000000 65535 f \n';
  for (let id = 1; id <= 5; id += 1) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pushText(`${xref}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  return new Blob(chunks, { type: 'application/pdf' });
}

export function createRecorderController({
  canvas,
  onStatusChange,
  onEnsurePlayback,
} = {}) {
  let mediaRecorder = null;
  let recordStream = null;
  let recordChunks = [];
  let recording = false;

  function releaseStream() {
    if (recordStream) {
      for (const track of recordStream.getTracks()) {
        track.stop();
      }
      recordStream = null;
    }
  }

  function stop({ discard = false } = {}) {
    if (!mediaRecorder) {
      recording = false;
      releaseStream();
      onStatusChange?.({ recording: false, status: 'idle' });
      return;
    }

    recording = false;
    if (discard) {
      recordChunks = [];
      mediaRecorder.onstop = null;
    }

    try {
      if (mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
      }
    } catch (err) {
      console.warn('[satz/recorder] Failed to stop MediaRecorder cleanly:', err);
    }

    if (discard) {
      releaseStream();
      mediaRecorder = null;
    }

    onStatusChange?.({ recording: false, status: discard ? 'disposed' : 'stopping' });
  }

  function start() {
    if (recording) return false;
    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      console.warn('[satz/recorder] Canvas captureStream or MediaRecorder unavailable');
      onStatusChange?.({ recording: false, status: 'unsupported' });
      return false;
    }

    try {
      recordStream = canvas.captureStream(60);
      const mimeType = pickWebmMimeType();
      const options = mimeType ? { mimeType, videoBitsPerSecond: 12_000_000 } : {};
      mediaRecorder = new MediaRecorder(recordStream, options);
      recordChunks = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordChunks.push(event.data);
        }
      };

      mediaRecorder.onerror = (event) => {
        console.warn('[satz/recorder] MediaRecorder error:', event?.error || event);
      };

      mediaRecorder.onstop = () => {
        const type = mediaRecorder?.mimeType || 'video/webm';
        if (recordChunks.length > 0) {
          downloadBlob(new Blob(recordChunks, { type }), 'satz-clip.webm');
        }
        releaseStream();
        mediaRecorder = null;
        recordChunks = [];
        recording = false;
        onStatusChange?.({ recording: false, status: 'saved' });
      };

      mediaRecorder.start(100);
      recording = true;
      onEnsurePlayback?.();
      onStatusChange?.({ recording: true, status: 'recording' });
      return true;
    } catch (err) {
      console.warn('[satz/recorder] Failed to start WebM recording:', err);
      releaseStream();
      mediaRecorder = null;
      recordChunks = [];
      recording = false;
      onStatusChange?.({ recording: false, status: 'error' });
      return false;
    }
  }

  return {
    isRecording() {
      return recording;
    },

    start,
    stop,

    toggle() {
      if (recording) {
        stop();
      } else {
        start();
      }
    },

    async exportImage(format = 'png', baseName = 'satz-frame') {
      if (!canvas) return false;
      const fmt = String(format || 'png').toLowerCase();
      const ext = fmt === 'jpeg' ? 'jpg' : fmt;
      const cleanBase = String(baseName || 'satz-frame').replace(/\.(png|jpe?g|webp|svg|pdf)$/i, '');

      try {
        let blob = null;
        if (ext === 'png') {
          blob = await canvasToBlob(canvas, 'image/png');
        } else if (ext === 'jpg') {
          blob = await canvasToBlob(canvas, 'image/jpeg', 0.95);
        } else if (ext === 'webp') {
          blob = await canvasToBlob(canvas, 'image/webp', 0.95);
        } else if (ext === 'svg') {
          blob = buildSvgBlob(canvas);
        } else if (ext === 'pdf') {
          const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.95);
          if (!jpegBlob) return false;
          const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
          blob = buildPdfBlob(jpegBytes, canvas.width || 1080, canvas.height || 1350);
        } else {
          return false;
        }

        if (!blob) return false;
        downloadBlob(blob, `${cleanBase}.${ext}`);
        return true;
      } catch (err) {
        console.warn(`[satz/recorder] Failed to export ${ext}:`, err);
        return false;
      }
    },

    async copyToClipboard() {
      if (!canvas) return false;
      if (
        typeof navigator === 'undefined'
        || !navigator.clipboard
        || typeof navigator.clipboard.write !== 'function'
        || typeof ClipboardItem === 'undefined'
      ) {
        return false;
      }
      try {
        const blob = await canvasToBlob(canvas, 'image/png');
        if (!blob) return false;
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return true;
      } catch (err) {
        console.warn('[satz/recorder] Failed to copy image to clipboard:', err);
        return false;
      }
    },

    exportPng(filename = 'satz-frame.png') {
      const baseName = String(filename || 'satz-frame').replace(/\.png$/i, '');
      return this.exportImage('png', baseName);
    },

    dispose() {
      stop({ discard: true });
    },
  };
}
