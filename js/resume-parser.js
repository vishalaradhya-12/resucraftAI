/**
 * ResuCraft Universal Client-Side Resume Parser
 * Parses plain text, PDF, and DOCX resumes into structured candidate data.
 * Local parsing is the default; Gemini calls require explicit user opt-in.
 */

class ResumeParser {
  constructor() {
    this.pdfjsLib = window.pdfjsLib || null;
    this.mammoth = window.mammoth || null;
    this.migrateLegacyGeminiKey();
  }

  migrateLegacyGeminiKey() {
    try {
      const legacy = localStorage.getItem('resucraft_gemini_key');
      if (legacy) {
        if (!sessionStorage.getItem('resucraft_gemini_key')) {
          sessionStorage.setItem('resucraft_gemini_key', legacy);
        }
        localStorage.removeItem('resucraft_gemini_key');
      }
    } catch (e) { }
  }

  getStoredGeminiKey() {
    this.migrateLegacyGeminiKey();
    try { return sessionStorage.getItem('resucraft_gemini_key') || ''; } catch (e) { return ''; }
  }

  setStoredGeminiKey(key) {
    try {
      if (key) sessionStorage.setItem('resucraft_gemini_key', key);
      else sessionStorage.removeItem('resucraft_gemini_key');
      localStorage.removeItem('resucraft_gemini_key');
    } catch (e) { }
  }

  assertAiConsent() {
    // In a browser, AI is opt-in. Node-based unit tests inject their own fetch mocks
    // and have no localStorage, so they are not treated as user sessions.
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('resucraft_ai_consent') !== 'true') {
        const err = new Error('Gemini AI processing is off. Enable it explicitly before sending resume or job-description content to Google.');
        err.code = 'AI_CONSENT_REQUIRED';
        throw err;
      }
    } catch (e) {
      if (e && e.code === 'AI_CONSENT_REQUIRED') throw e;
    }
  }

  /**
   * Quality-first Gemini routing. This mirrors netlify/functions/parse-resume.js
   * exactly for the direct-browser parse path. Interactive modes run through
   * the server, which applies the same catalog plus env overrides.
   * Parse/repair: Carbon HIGH. Tailor/JD/chat/cover: Neon HIGH.
   * Carbon and Neon require a paid key (no free tier); Helium is the first
   * free-tier fallback. Typical parse: Carbon ~₹13, Neon ~₹10, Helium ~₹5.
   */
  aiModelCatalog() {
    return [
      { model: 'gemini-4-carbon', label: 'Gemini 4 Carbon', maxThinking: 'HIGH', defaultThinking: 'HIGH', freeTier: false },
      { model: 'gemini-4-neon', label: 'Gemini 4 Neon', maxThinking: 'XHIGH', defaultThinking: 'HIGH', freeTier: false },
      { model: 'gemini-helium', label: 'Gemini Helium', maxThinking: 'XHIGH', defaultThinking: 'HIGH', freeTier: true },
      { model: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', maxThinking: 'HIGH', defaultThinking: 'HIGH', freeTier: true },
      { model: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', maxThinking: 'MINIMAL', defaultThinking: 'MINIMAL', freeTier: true }
    ];
  }

  aiModelRoute(task = 'parse') {
    const catalog = this.aiModelCatalog();
    const primaryModel = task === 'parse' ? 'gemini-4-carbon' : 'gemini-4-neon';
    const startIdx = catalog.findIndex(m => m.model === primaryModel);
    return {
      task: task === 'parse' ? 'parse' : 'interactive',
      primaryModel,
      primaryThinking: 'HIGH',
      chain: catalog.slice(startIdx).map(info => ({
        ...info,
        thinkingLevel: info.defaultThinking,
        url: `https://generativelanguage.googleapis.com/v1beta/models/${info.model}:generateContent`
      }))
    };
  }

  aiMetaLabel(meta) {
    if (!meta || !meta.usedModel) return '';
    const info = this.aiModelCatalog().find(m => m.model === meta.usedModel);
    const label = info ? info.label : meta.usedModel;
    return `${label}${meta.thinkingLevel ? ` · ${String(meta.thinkingLevel).toLowerCase()} thinking` : ''}${meta.fallbackReason ? ' · fallback' : ''}`;
  }

  /**
   * Main entry point to extract text from any uploaded File
   * @param {File} file - PDF, DOCX, TXT, or MD file
   * @returns {Promise<string>} Extracted plain text
   */
  detectResumeFormat(file) {
    const name = String((file && file.name) || '').toLowerCase();
    const type = String((file && file.type) || '').toLowerCase();
    const ext = (name.match(/\.([a-z0-9]+)$/) || [])[1] || '';
    if (ext === 'pdf' || type === 'application/pdf') return 'pdf';
    if (ext === 'docx' || type.includes('wordprocessingml')) return 'docx';
    if (ext === 'doc' || type === 'application/msword') return 'doc';
    if (ext === 'odt' || type.includes('opendocument.text')) return 'odt';
    if (ext === 'rtf' || type.includes('rtf')) return 'rtf';
    if (['html', 'htm'].includes(ext) || type === 'text/html') return 'html';
    if (ext === 'json' || type === 'application/json') return 'json';
    if (['txt', 'md', 'markdown', 'csv', 'tsv', 'xml'].includes(ext) || type.startsWith('text/')) return ext || 'text';
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif', 'tif', 'tiff'].includes(ext) || type.startsWith('image/')) return 'image';
    return ext || 'unknown';
  }

  extractRtfText(rtf) {
    return String(rtf || '')
      .replace(/\'([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\u(-?\d+)\??/g, (_, code) => String.fromCharCode(Number(code) < 0 ? Number(code) + 65536 : Number(code)))
      .replace(/\par[d]?\b/g, '\n')
      .replace(/\tab\b/g, '\t')
      .replace(/\bullet\b/g, '• ')
      .replace(/\{\\\*[^}]*\}/g, '')
      .replace(/\\[a-z]+-?\d* ?/gi, '')
      .replace(/[{}]/g, '')
      .replace(/\r/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  extractHtmlText(html) {
    let text = String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n• ')
      .replace(/<\/(?:p|div|section|article|header|footer|h[1-6]|li|tr)>/gi, '\n')
      .replace(/<\/(?:td|th)>/gi, ' | ')
      .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
      .replace(/<[^>]+>/g, ' ');
    const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    text = text.replace(/&(#\d+|[a-z]+);/gi, (_, entity) => entity[0] === '#'
      ? String.fromCharCode(Number(entity.slice(1)))
      : (entities[entity.toLowerCase()] || ' '));
    return text.split('\n').map(line => line.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
  }

  async extractOdtText(file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Invalid ODT file.');
    const count = view.getUint16(eocd + 10, true);
    let offset = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (view.getUint32(offset, true) !== 0x02014b50) break;
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLength));
      if (name === 'content.xml') {
        const localNameLength = view.getUint16(localOffset + 26, true);
        const localExtraLength = view.getUint16(localOffset + 28, true);
        const start = localOffset + 30 + localNameLength + localExtraLength;
        const compressed = bytes.slice(start, start + compressedSize);
        let xmlBytes = compressed;
        if (method === 8) {
          if (typeof DecompressionStream === 'undefined') throw new Error('ODT decompression is not supported in this browser.');
          const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          xmlBytes = new Uint8Array(await new Response(stream).arrayBuffer());
        } else if (method !== 0) {
          throw new Error('Unsupported ODT compression method.');
        }
        const xml = decoder.decode(xmlBytes)
          .replace(/<text:list-item[^>]*>/g, '\n• ')
          .replace(/<\/text:(?:p|h|list-item)>/g, '\n')
          .replace(/<text:tab\/>/g, '\t')
          .replace(/<text:s(?:\s+text:c="(\d+)")?\/>/g, (_, n) => ' '.repeat(Number(n || 1)));
        return this.extractHtmlText(xml);
      }
      offset += 46 + nameLength + extraLength + commentLength;
    }
    throw new Error('ODT content.xml was not found.');
  }

  async extractTextFromFile(file) {
    const format = this.detectResumeFormat(file);
    if (format === 'pdf') return await this.extractFromPDF(file);
    if (format === 'docx') return await this.extractFromDOCX(file);
    if (format === 'odt') return await this.extractOdtText(file);
    if (format === 'doc') throw new Error('Legacy .doc files cannot be read reliably in the browser. Please save it as .docx or PDF and upload again.');
    if (format === 'image') return '';
    const raw = await this.readTextFile(file);
    if (format === 'rtf') return this.extractRtfText(raw);
    if (format === 'html' || format === 'xml') return this.extractHtmlText(raw);
    return raw;
  }

  readImageFileAsPart(file, maxWidth = 1400, quality = 0.78) {
    return new Promise((resolve) => {
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target && e.target.result ? String(e.target.result) : '';
        if (!dataUrl) return resolve(null);
        if (typeof Image === 'undefined' || typeof document === 'undefined' || typeof document.createElement !== 'function') {
          const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
          return resolve({ mimeType: mimeMatch ? mimeMatch[1] : (file.type || 'image/jpeg'), data: dataUrl });
        }
        const img = new Image();
        img.onload = () => {
          try {
            const maxH = 2000;
            const scale = Math.min(1, maxWidth / Math.max(img.width || 1, 1), maxH / Math.max(img.height || 1, 1));
            const w = Math.max(1, Math.round((img.width || maxWidth) * scale));
            const h = Math.max(1, Math.round((img.height || maxH) * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas 2D unavailable');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            return resolve({ mimeType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', quality) });
          } catch (canvasErr) {
            const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
            return resolve({ mimeType: mimeMatch ? mimeMatch[1] : (file.type || 'image/jpeg'), data: dataUrl });
          }
        };
        img.onerror = () => {
          const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
          resolve({ mimeType: mimeMatch ? mimeMatch[1] : (file.type || 'image/jpeg'), data: dataUrl });
        };
        img.src = dataUrl;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  async extractFileText(file) {
    return this.extractTextFromFile(file);
  }

  readTextFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (err) => reject(err);
      reader.readAsText(file);
    });
  }

  loadExternalScript(src) {
    if (typeof document === 'undefined') return Promise.reject(new Error('Document reader unavailable.'));
    this._scriptPromises = this._scriptPromises || {};
    if (!this._scriptPromises[src]) {
      this._scriptPromises[src] = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Could not load the document reader. Check your connection and try again.'));
        document.head.appendChild(script);
      });
    }
    return this._scriptPromises[src];
  }

  async ensurePdfJs() {
    if (!window.pdfjsLib) {
      await this.loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
    }
    if (!window.pdfjsLib) throw new Error('PDF reader could not be loaded.');
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    return window.pdfjsLib;
  }

  async ensureMammoth() {
    if (!window.mammoth) {
      await this.loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js');
    }
    if (!window.mammoth) throw new Error('Word document reader could not be loaded.');
    return window.mammoth;
  }

  async extractFromPDF(file) {
    await this.ensurePdfJs();

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let fullText = '';

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      // Build normalized visual items with (x, y, width, height, bold, str) so paint-order PDFs read cleanly
      const styles = textContent.styles || {};
      const items = (textContent.items || [])
        .map(it => {
          const tx = it.transform || [1, 0, 0, 1, 0, 0];
          const height = Math.max(Math.abs(tx[3]) || Math.abs(tx[0]) || it.height || 10, 6);
          const fontInfo = `${it.fontName || ''} ${(styles[it.fontName] && styles[it.fontName].fontFamily) || ''}`;
          const bold = /bold|black|heavy|semibold|demi|medi|-b$|\.b$|_b\b/i.test(fontInfo);
          return {
            str: it.str || '',
            x: tx[4] || 0,
            y: tx[5] || 0,
            w: it.width || 0,
            h: height,
            bold
          };
        })
        .filter(it => it.str.length > 0);

      // Sort strictly top-to-bottom (Y descending), then left-to-right (X ascending)
      items.sort((a, b) => {
        const yDiff = b.y - a.y;
        const tol = Math.max(3.5, Math.min(a.h, b.h) * 0.45);
        if (Math.abs(yDiff) > tol) return yDiff;
        return a.x - b.x;
      });

      // Cluster sorted items into visual lines
      const lines = [];
      for (const it of items) {
        const cur = lines[lines.length - 1];
        const tol = Math.max(3.5, it.h * 0.45);
        if (!cur || Math.abs(it.y - cur.y) > tol) {
          lines.push({ y: it.y, items: [it] });
        } else {
          cur.items.push(it);
        }
      }

      // Estimate true glyph end X (table/Canva PDF boxes often pad `it.w` across the entire column width)
      const effEndX = (it) => {
        const tLen = it.str.trim().length;
        const capW = Math.max(tLen * it.h * 0.95, it.h * 1.4);
        const w = (tLen > 0 && tLen <= 28 && !it.str.includes('  ') && it.w > capW * 1.45) ? capW : it.w;
        return it.x + w;
      };

      // Reconstruct each visual line preserving true spacing without mid-word kerning splits
      const renderItemsToLines = (subsetItems) => {
        const grouped = [];
        const sorted = [...subsetItems].sort((a, b) => {
          const yDiff = b.y - a.y;
          const tol = Math.max(3.5, Math.min(a.h, b.h) * 0.45);
          if (Math.abs(yDiff) > tol) return yDiff;
          return a.x - b.x;
        });

        for (const it of sorted) {
          // Skip pure visual horizontal rules/borders rendered as repeated divider characters
          const tStr = it.str.trim();
          if (tStr.length >= 3 && !/[a-zA-Z0-9@]/.test(tStr) && /^(?:[-_=─━—–~*•·.|\\/\s\u23af\u2015\u2500-\u257f])+$/.test(tStr)) {
            continue;
          }
          const cur = grouped[grouped.length - 1];
          const tol = Math.max(3.5, it.h * 0.45);
          if (!cur || Math.abs(it.y - cur.y) > tol) {
            grouped.push({ y: it.y, items: [it] });
          } else {
            cur.items.push(it);
          }
        }

        const out = [];
        const trackedChunkEndRe = /(?:^|\s)(?:[A-Z0-9,&.-]\s+){2,}[A-Z0-9,&.-]$/;
        for (const line of grouped) {
          line.items.sort((a, b) => a.x - b.x);
          const visibleItems = line.items.filter(it => it.str && it.str.trim().length > 0);
          const singleCaps = visibleItems.filter(it => /^[A-Z0-9,&]$/.test(it.str.trim())).length;
          const isTrackedRow = singleCaps >= 4 && singleCaps / Math.max(visibleItems.length, 1) >= 0.45;
          let lineStr = '';
          let prevEnd = null;
          for (const it of visibleItems) {
            if (prevEnd !== null) {
              const gap = it.x - prevEnd;
              const spaceThreshold = Math.max(1.2, it.h * 0.16);
              if (gap > spaceThreshold && !lineStr.endsWith(' ') && !it.str.startsWith(' ')) {
                const prevTrackedChunk = isTrackedRow || trackedChunkEndRe.test(lineStr);
                const wordBoundaryGap = prevTrackedChunk ? it.h * 0.28 : it.h * 2.2;
                lineStr += (gap > wordBoundaryGap) ? '  ' : ' ';
              }
            }
            lineStr += it.str;
            prevEnd = effEndX(it);
          }
          const cleanedLine = this.collapseTrackedCaps(this.stripInlineDividers(lineStr).trim());
          const allBold = visibleItems.length > 0 && visibleItems.every(i => i.bold);
          if (cleanedLine) out.push({ y: line.y, text: cleanedLine, allBold });
        }
        return out;
      };

      // Recursive X-Y Cut Layout Segmentation: handles 1-col, 2-col, 3-col, top/bottom banners, and nested boxes
      const isDividerText = (s) => /^(?:[-_=─━—–~*•·.|\\/\s\u23af\u2015\u2500-\u257f]){3,}$/.test(s);
      const groupYRows = (subsetItems) => {
        const rows = [];
        for (const it of [...subsetItems].sort((a, b) => b.y - a.y || a.x - b.x)) {
          const cur = rows[rows.length - 1];
          const tol = Math.max(3.5, it.h * 0.45);
          if (!cur || Math.abs(it.y - cur.y) > tol) rows.push({ y: it.y, items: [it] });
          else cur.items.push(it);
        }
        return rows;
      };

      const segmentRegionXY = (regionItems, depth = 0) => {
        const cleanRegion = regionItems.filter(it => it.str && it.str.trim().length > 0 && !isDividerText(it.str.trim()));
        if (cleanRegion.length < 8 || depth >= 4) {
          return renderItemsToLines(cleanRegion);
        }

        const nonHdr = cleanRegion.filter(it => it.h <= 16);
        const metricPool = nonHdr.length >= 8 ? nonHdr : cleanRegion;
        const minX = Math.min(...metricPool.map(i => i.x));
        const maxX = Math.max(...metricPool.map(effEndX));
        const spanX = maxX - minX;
        const minY = Math.min(...metricPool.map(i => i.y));
        const maxY = Math.max(...metricPool.map(i => i.y));
        if (spanX <= 210 || (maxY - minY) <= 40) {
          return renderItemsToLines(cleanRegion);
        }

        const allRows = groupYRows(cleanRegion);
        if (allRows.length < 4) return renderItemsToLines(cleanRegion);

        // Scan candidate X-cuts across [22%, 68%] of region width
        let bestCut = null;
        for (let frac = 0.22; frac <= 0.68; frac += 0.02) {
          const gx = minX + spanX * frac;

          const rowHasSplit = (r) => {
            if (r.items.some(i => i.h >= 17)) return false;
            if (r.items.some(i => i.x < gx - 4 && effEndX(i) > gx + 4)) return false;
            const left = r.items.filter(i => effEndX(i) <= gx + 4);
            const right = r.items.filter(i => i.x >= gx - 4);
            if (left.length === 0 || right.length === 0) return false;
            const gap = Math.min(...right.map(i => i.x)) - Math.max(...left.map(effEndX));
            return gap >= 22;
          };

          const firstSplitIdx = allRows.findIndex(rowHasSplit);
          if (firstSplitIdx === -1) continue;

          let lastSplitIdx = firstSplitIdx;
          for (let ri = allRows.length - 1; ri >= firstSplitIdx; ri--) {
            if (rowHasSplit(allRows[ri])) { lastSplitIdx = ri; break; }
          }

          // Trailing bottom band only starts if full-width spanning lines resume BELOW lastSplitIdx
          let footerStartIdx = allRows.length;
          for (let ri = lastSplitIdx + 1; ri < allRows.length; ri++) {
            const rItems = allRows[ri].items;
            const spansGx = rItems.some(i => i.x < gx - 4 && effEndX(i) > gx + 4);
            const l = rItems.filter(i => effEndX(i) <= gx + 2);
            const rr = rItems.filter(i => i.x >= gx - 2);
            const closelyBridged = l.length > 0 && rr.length > 0 && (Math.min(...rr.map(i => i.x)) - Math.max(...l.map(effEndX))) < 14;
            if (spansGx || closelyBridged) {
              footerStartIdx = ri;
              // Include short section header row immediately introducing the full-width footer band (e.g. "PROJECTS")
              while (footerStartIdx - 1 > lastSplitIdx) {
                const prevRow = allRows[footerStartIdx - 1];
                const prevText = renderItemsToLines(prevRow.items).map(l2 => l2.text).join(' ').trim();
                const isShortHeading = prevText.length > 0 && prevText.length <= 36 && prevRow.items.every(i => effEndX(i) <= gx + 4);
                const gapBelowPrev = prevRow.y - allRows[footerStartIdx].y;
                const gapAbovePrev = allRows[footerStartIdx - 2].y - prevRow.y;
                if (isShortHeading && (gapAbovePrev >= gapBelowPrev * 1.1 || prevRow.items[0].h >= 10.5 || prevRow.items.every(i => i.bold))) {
                  footerStartIdx--;
                } else {
                  break;
                }
              }
              break;
            }
          }

          const bodyRows = allRows.slice(firstSplitIdx, footerStartIdx);
          const bodyItems = bodyRows.flatMap(r => r.items).filter(i => i.h <= 16);
          if (bodyItems.length < 8) continue;

          const crosses = bodyItems.filter(it => it.x < gx - 3 && effEndX(it) > gx + 3).length;
          if (crosses / bodyItems.length > 0.14) continue;

          let spanningRows = 0;
          let bridgedRows = 0;
          const rowGaps = [];
          for (const row of bodyRows) {
            const rowCross = row.items.some(it => it.x < gx - 2 && effEndX(it) > gx + 2);
            const left = row.items.filter(it => effEndX(it) <= gx + 2);
            const right = row.items.filter(it => it.x >= gx - 2);
            if (rowCross || (left.length > 0 && right.length > 0)) {
              spanningRows++;
              if (rowCross) {
                bridgedRows++;
                rowGaps.push(0);
              } else {
                const gap = Math.min(...right.map(it => it.x)) - Math.max(...left.map(effEndX));
                rowGaps.push(gap);
                if (gap < 12) bridgedRows++;
              }
            }
          }
          if (spanningRows === 0) continue;
          rowGaps.sort((a, b) => a - b);
          const medGap = rowGaps[Math.floor(rowGaps.length / 2)];
          if (bridgedRows / spanningRows > 0.22 || medGap < 12) continue;

          const bodyAll = bodyRows.flatMap(r => r.items);
          const leftItems = bodyAll.filter(it => effEndX(it) <= gx + 4);
          const rightItems = bodyAll.filter(it => it.x >= gx - 4);
          const leftLines = renderItemsToLines(leftItems);
          const rightLines = renderItemsToLines(rightItems);
          const nonDateRight = rightLines.filter(l => l.text.length > 18 || /^[A-Z\s]{4,}$/.test(l.text)).length;

          if (leftLines.length >= 3 && rightLines.length >= 3 && nonDateRight >= 2) {
            const score = Math.min(leftLines.length, rightLines.length) * 2 - crosses - bridgedRows * 3;
            if (!bestCut || score > bestCut.score) {
              bestCut = { gx, score, firstSplitIdx, footerStartIdx };
            }
          }
        }

        if (!bestCut) return renderItemsToLines(cleanRegion);

        const topItems = allRows.slice(0, bestCut.firstSplitIdx).flatMap(r => r.items);
        const bodyItemsAll = allRows.slice(bestCut.firstSplitIdx, bestCut.footerStartIdx).flatMap(r => r.items);
        const footerItems = allRows.slice(bestCut.footerStartIdx).flatMap(r => r.items);

        const leftBody = bodyItemsAll.filter(it => effEndX(it) <= bestCut.gx + 4);
        const rightBody = bodyItemsAll.filter(it => it.x >= bestCut.gx - 4);

        return [
          ...renderItemsToLines(topItems),
          ...segmentRegionXY(leftBody, depth + 1),
          ...segmentRegionXY(rightBody, depth + 1),
          ...segmentRegionXY(footerItems, depth + 1)
        ];
      };

      const lineObjs = segmentRegionXY(items, 0);
      let pageLines = lineObjs.map(l => l.text);

      // Extract clickable PDF hyperlink annotations across ALL sections (contact badges + inline project/repo links)
      const annots = (typeof page.getAnnotations === 'function') ? await page.getAnnotations().catch(() => []) : [];
      if (Array.isArray(annots) && annots.length > 0) {
        const joinedText = pageLines.join('\n').toLowerCase();
        const headerHint = pageLines.slice(0, 6).join(' ').toLowerCase();
        const viewportH = (typeof page.getViewport === 'function') ? (page.getViewport({ scale: 1.0 }).height || 792) : 792;
        const annotLines = [];
        const handledBareUrls = new Set();
        for (const a of annots) {
          if (!a || a.subtype !== 'Link' || typeof a.url !== 'string') continue;
          const url = a.url.trim();
          if (!/^https?:\/\//i.test(url)) continue;
          const bareUrl = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
          if (joinedText.includes(bareUrl) || handledBareUrls.has(bareUrl)) continue;
          handledBareUrls.add(bareUrl);
          if (/linkedin\.com\/in\//i.test(url)) {
            annotLines.push('LinkedIn: ' + url);
          } else if (/github\.com\//i.test(url) && (!a.rect || a.rect[1] > viewportH * 0.65 || a.url.split('/').filter(Boolean).length <= 3)) {
            annotLines.push('GitHub: ' + url);
          } else if (!a.rect || a.rect[1] > viewportH * 0.65 || /portfolio|website/i.test(headerHint)) {
            annotLines.push('Portfolio: ' + url);
          } else if (a.rect && Array.isArray(a.rect) && a.rect.length >= 4) {
            // Associate mid-page hyperlinks (e.g. Project GitHub repos behind "(link)" / project title) with nearest visual line
            const midY = (a.rect[1] + a.rect[3]) / 2;
            let bestIdx = -1;
            let bestDist = 12;
            for (let li = 0; li < lineObjs.length; li++) {
              const d = Math.abs((lineObjs[li].y || 0) - midY);
              if (d < bestDist) { bestDist = d; bestIdx = li; }
            }
            if (bestIdx >= 0 && pageLines[bestIdx] && !pageLines[bestIdx].toLowerCase().includes(bareUrl)) {
              pageLines[bestIdx] = `${pageLines[bestIdx]} ${url}`;
            }
          }
        }
        if (annotLines.length > 0) {
          pageLines.splice(Math.min(2, pageLines.length), 0, ...Array.from(new Set(annotLines)));
        }
      }

      fullText += pageLines.join('\n') + '\n\n';
    }

    return fullText;
  }

  /**
   * Converts Mammoth HTML into column-aware, bullet-preserved plain text so 2-column
   * Word table resumes stay ordered vertically by column instead of scrambling rows.
   */
  htmlToStructuredResumeText(html) {
    if (!html || typeof html !== 'string') return '';
    const decodeEntities = (s) => s
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;|&apos;/gi, "'")
      .replace(/&ndash;/gi, '–')
      .replace(/&mdash;/gi, '—')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

    if (typeof DOMParser !== 'undefined') {
      try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const outLines = [];

        const extractBlockLines = (node) => {
          const lines = [];
          const walk = (el) => {
            if (!el) return;
            if (el.nodeType === 3) {
              const t = el.textContent.replace(/\s+/g, ' ').trim();
              if (t) lines.push(t);
              return;
            }
            if (el.nodeType !== 1) return;
            const tag = el.tagName.toUpperCase();
            if (tag === 'TABLE') {
              const rows = Array.from(el.querySelectorAll(':scope > tbody > tr, :scope > tr'));
              const grid = rows.map(tr => Array.from(tr.children).filter(c => c.tagName === 'TD' || c.tagName === 'TH'));
              const maxCols = grid.reduce((m, r) => Math.max(m, r.length), 0);
              const isLayoutTable = maxCols >= 2 && maxCols <= 3 && grid.some(r => r.some(cell =>
                cell.querySelectorAll('p, li, h1, h2, h3, h4, ul, ol').length >= 2 || (cell.textContent || '').trim().length > 90
              ));
              if (isLayoutTable) {
                for (let c = 0; c < maxCols; c++) {
                  for (const row of grid) {
                    if (row[c]) lines.push(...extractBlockLines(row[c]));
                  }
                }
              } else {
                for (const row of grid) {
                  const rowParts = row.map(cell => extractBlockLines(cell).join(' ')).filter(Boolean);
                  if (rowParts.length > 0) lines.push(rowParts.join('  |  '));
                }
              }
              return;
            }
            if (tag === 'UL' || tag === 'OL') {
              Array.from(el.children).forEach(li => {
                if (li.tagName === 'LI') {
                  const liLines = extractBlockLines(li);
                  if (liLines.length > 0) {
                    const first = liLines[0].replace(/^[•\-*]\s*/, '');
                    lines.push(`• ${first}`, ...liLines.slice(1));
                  }
                }
              });
              return;
            }
            if (/^(?:P|H[1-6]|DIV|LI|SECTION|HEADER)$/.test(tag)) {
              const txt = el.innerHTML
                ? decodeEntities(el.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
                : (el.textContent || '');
              const innerComplex = el.querySelector && el.querySelector('table, ul, ol, p, div');
              if (innerComplex) {
                Array.from(el.childNodes).forEach(walk);
              } else {
                txt.split('\n').forEach(l => {
                  const clean = l.replace(/\s+/g, ' ').trim();
                  if (clean) lines.push(clean);
                });
              }
              return;
            }
            Array.from(el.childNodes).forEach(walk);
          };
          walk(node);
          return lines;
        };

        if (doc.body) outLines.push(...extractBlockLines(doc.body));
        const joined = outLines.join('\n').trim();
        if (joined) return joined;
      } catch (e) { }
    }

    // Non-DOM fallback: reorder multi-block layout tables column-by-column before flattening HTML
    const stripTagsToLines = (frag) => decodeEntities(
      frag
        .replace(/<li[^>]*>/gi, '\n• ')
        .replace(/<\/(?:p|div|h[1-6]|tr|li|ul|ol|table)>/gi, '\n')
        .replace(/<\/(?:td|th)>/gi, '  |  ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
    ).replace(/\n{3,}/g, '\n\n').trim();

    const reorderedHtml = html.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_, tblInner) => {
      const trMatches = [...tblInner.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
      if (trMatches.length === 0) return tblInner;
      const grid = trMatches.map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cm => cm[1]));
      const maxCols = grid.reduce((mx, r) => Math.max(mx, r.length), 0);
      const isLayout = maxCols >= 2 && maxCols <= 3 && grid.some(r => r.some(cell => (cell.match(/<(?:p|li|h[1-6]|ul|ol)/gi) || []).length >= 2 || cell.replace(/<[^>]+>/g, '').trim().length > 90));
      if (!isLayout) return tblInner;
      const colChunks = [];
      for (let c = 0; c < maxCols; c++) {
        for (const row of grid) {
          if (row[c]) colChunks.push(stripTagsToLines(row[c]));
        }
      }
      return '\n' + colChunks.filter(Boolean).join('\n') + '\n';
    });

    return stripTagsToLines(reorderedHtml);
  }

  async extractFromDOCX(file) {
    await this.ensureMammoth();
    const arrayBuffer = await file.arrayBuffer();
    if (typeof window.mammoth.convertToHtml === 'function') {
      try {
        const htmlResult = await window.mammoth.convertToHtml({ arrayBuffer });
        const structured = this.htmlToStructuredResumeText(htmlResult && htmlResult.value ? htmlResult.value : '');
        if (structured && structured.trim().length > 0) return structured;
      } catch (htmlErr) { }
    }
    const result = await window.mammoth.extractRawText({ arrayBuffer });
    return result.value || '';
  }

  /**
   * Collapses letter-spaced uppercase lines when double spaces separate words
   * (e.g. "G A G A N A  M A T T A D  S" -> "GAGANA MATTAD S")
   */
  collapseTrackedCaps(line) {
    if (!line || !line.includes('  ') || !/^(?:[A-Z0-9,&.-]\s+){3,}/.test(line)) return line;
    const collapsed = line.split(/\s{2,}/).map(chunk =>
      /^(?:[A-Z0-9,&.-]\s+)*[A-Z0-9,&.-]$/.test(chunk.trim()) ? chunk.trim().replace(/\s+/g, '') : chunk.trim()
    ).join(' ').replace(/\s+([,.:])/g, '$1').trim();
    return collapsed.length >= 4 ? collapsed : line;
  }

  /**
   * Strips visual horizontal rule lines and inline divider sequences (----, ____, ====, ────)
   */
  stripInlineDividers(text) {
    if (!text) return '';
    return text
      .replace(/[-_=─━—–~*]{4,}/g, ' ')
      .replace(/[ \t]{2,}$/g, '')
      .trim();
  }

  /**
   * Consistent bullet-line regex: matches bullet glyphs, dash/asterisk bullets with space,
   * or numbered list prefixes (e.g. "1. ") without misclassifying bare years like "2022 - 2025".
   */
  getBulletRegex(capture = false) {
    return capture
      ? /^(?:[•▸✓●▪■◆◇►✔]|[-–—*+]\s+|\d+[.)]\s+)\s*(.+)/
      : /^(?:[•▸✓●▪■◆◇►✔]|[-–—*+]\s+|\d+[.)]\s+)/;
  }

  /**
   * Sanitizes extracted text and fixes punctuation and PDF artifacts
   */
  cleanText(text) {
    if (!text) return '';
    return this.stripInlineDividers(text)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\s+([,.:;!?%])/g, '$1')   // Remove space before punctuation: "10% ." -> "10%."
      .replace(/([(\[{])\s+/g, '$1')      // Remove space after open bracket: "( pandas" -> "(pandas"
      .replace(/\s+([)\]}])/g, '$1')      // Remove space before close bracket: "NumPy )" -> "NumPy)"
      .replace(/([a-zA-Z])[ \t]+-([a-z]{2,})/g, '$1-$2') // Fix left-spaced compound hyphens ("SQL -based" -> "SQL-based") without merging "Name - Title"
      .replace(/₹\s+/g, '₹')              // "₹ 1.2 Cr" -> "₹1.2 Cr"
      .replace(/\$\s+/g, '$')              // "$ 100" -> "$100"
      .replace(/\b(\d{1,3}),\s+(\d{3})\b/g, '$1,$2') // "10, 000+" -> "10,000+"
      .replace(/\s{2,}/g, ' ')            // Multiple spaces to single space
      .trim();
  }

  preCleanText(text) {
    if (!text) return '';
    return text
      .replace(/[\u00a0\u200b\u200e\u200f]/g, ' ')
      .replace(/([a-zA-Z0-9])\ufffd([a-zA-Z0-9])/g, '$1-$2')
      .replace(/\ufffd+/g, ' ')
      .split('\n')
      .map(l => this.collapseTrackedCaps(l))
      .join('\n')
      // Strip pure visual divider lines (----, ____, ====, ────, - - - -, • • • •) anywhere in input
      .replace(/^[ \t]*(?:[-_=─━—–~*•·.|\\/+][ \t]*){3,}$/gm, '')
      // Strip inline rule runs (4+ repeated rule chars) without touching normal dashes/date ranges
      .replace(/[-_=─━~]{4,}/g, ' ')
      // Fix spaced 4-digit years from PDF kerning (horizontal whitespace ONLY — never cross newlines!)
      .replace(/\b(19|20)(\d)[ \t]+(\d{2})\b/g, '$1$2$3')
      .replace(/\b(19|20)(\d{2})[ \t]+(\d)\b/g, '$1$2$3')
      .replace(/\b(19|20)[ \t]+(\d{2})\b/g, '$1$2')
      .replace(/\b(19|20)[ \t]+(\d)[ \t]+(\d)\b/g, '$1$2$3')
      .replace(/((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?)[ \t]+(\d{2,3})[ \t]+(\d{1,2})/gi, '$1 $2$3')
      // Fix hyphen line breaks: "Book -\n in" -> "Book-in", "End - to - End" -> "End-to-End"
      .replace(/([a-zA-Z0-9])[ \t]*-[ \t]*\n[ \t]*([a-zA-Z0-9])/g, '$1-$2')
      // Fix multi-word hyphenated joins
      .replace(/\b(Book)[ \t]*-[ \t]*(in)\b/gi, '$1-$2')
      .replace(/\b(Post)[ \t]*-[ \t]*(Marketing)\b/gi, '$1-$2')
      .replace(/\b(Cross)[ \t]*-[ \t]*(functional)\b/gi, '$1-$2')
      .replace(/\b(End)[ \t]*-[ \t]*to[ \t]*-[ \t]*(End)\b/gi, '$1-to-$2')
      .replace(/\b(WHO)[ \t]*-[ \t]*(DD)\b/gi, '$1-$2')
      .replace(/\b(follow)[ \t]*-[ \t]*(up)\b/gi, '$1-$2')
      .replace(/\b(dose)[ \t]*-[ \t]*(response)\b/gi, '$1-$2')
      // Trailing single lowercase letter kerning split (skip enumerators like plan b, grade c, objective c)
      .replace(/\b(?!(?:plan|phase|part|type|class|grade|level|tier|series|option|vitamin|hepatitis|model|group|stage|section|objective|team|unit|zone|block|wave|track|shift|batch|clause|annex|schedule|appendix)\b)([a-zA-Z]{4,})[ \t]+([b-z])\b/g, '$1$2')
      // Leading single uppercase letter kerning split (never merge English pronouns/articles "A"/"I" or "C"/"R")
      .replace(/\b(?![AICR]\b)([A-Z])[ \t]+([a-z]{3,})\b/g, '$1$2')
      // Known justified PDF fragments
      .replace(/\b(Redo)[ \t]+(care)\b/gi, '$1$2')
      .replace(/\b(Ph)[ \t]+(armacy)\b/gi, '$1$2')
      .replace(/\b(an)[ \t]+(d)\b/gi, '$1$2')
      .replace(/\b(Certificat)[ \t]+(ion)\b/gi, '$1$2')
      .replace(/\b(Trave)[ \t]+(lling)\b/gi, '$1$2')
      .replace(/\b(Lt)[ \t]+(d)\b/gi, '$1$2')
      // Fix uppercase name breaks preceded by a lowercase word: "Vivek A RADHYA" -> "Vivek ARADHYA"
      .replace(/([a-z]{2,}[ \t]+)([A-Z])[ \t]+([A-Z]{3,})\b/g, '$1$2$3')
      // Fix spaced LinkedIn URLs
      .replace(/linkedin\.com\/in\/([a-zA-Z0-9_-]+)[ \t]*-[ \t]*([a-zA-Z0-9_-]+)/gi, 'linkedin.com/in/$1-$2')
      // Join line-broken conjunctions / ampersands in lists
      .replace(/(&|and)[ \t]*\n[ \t]*([a-zA-Z])/g, '$1 $2')
      .replace(/\b(A\/B)(testing)\b/gi, '$1 $2')
      .replace(/[ \t]+([,.:;!?%])/g, '$1');
  }

  /**
   * Normalizes Unicode bullet symbols into standard bullet representation
   */
  normalizeBullets(text) {
    if (!text) return '';
    return text
      .replace(/[\u2022\u25cf\u25aa\uf0b7\u2219\u25cb\u00b7▪●■◆◇►▸✓✔]/g, '• ')
      .replace(/^[ \t]*[-*]\s+/gm, '• ');
  }

  /**
   * Unwraps lines that were wrapped mid-sentence in PDFs
   */
  unwrapSectionLines(lines) {
    const bulletRe = this.getBulletRegex();
    const dateRe = /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\b\d{4}|\d{1,2}\/\d{4})\s*[-–—to\s]+\s*(Present|Current|\b\d{4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4})/i;
    // Capitalized action verbs indicating a bullet point even without bullet symbol
    const actionVerbsList = [
      'Identified', 'Analysed', 'Analyzed', 'Built', 'Designed', 'Automated',
      'Spearheaded', 'Uncovered', 'Reduced', 'Improved', 'Increased', 'Architected',
      'Engineered', 'Developed', 'Led', 'Created', 'Implemented', 'Achieved',
      'Collaborated', 'Drove', 'Optimized', 'Maintained', 'Delivered', 'Managed',
      'Formulated', 'Executed', 'Coordinated', 'Established', 'Streamlined',
      'Pioneered', 'Directed', 'Authored', 'Mentored', 'Trained', 'Scaled',
      'Resolved', 'Migrated', 'Administered', 'Negotiated', 'Constructed',
      'Transformed', 'Generated', 'Accelerated', 'Facilitated', 'Modernized',
      'Programmed', 'Performed', 'Ran', 'Conducted', 'Supervised', 'Overhauled',
      'Synthesized', 'Orchestrated', 'Initiated', 'Partnered', 'Produced', 'Monitored',
      'Defined', 'Translated', 'Wrote', 'Presented', 'Acted', 'Compiled',
      'Prepared', 'Supported', 'Applied', 'Reported', 'Extracted', 'Evaluated',
      'Contributed', 'Book-in', 'Completed', 'Reviewed', 'Validated', 'Verified',
      'Visualized', 'Cleaned', 'Processed', 'Consolidated', 'Reconciled',
      'Quantified', 'Forecasted', 'Audited', 'Tracked', 'Mapped', 'Documented',
      'Structured', 'Assessed', 'Recommended', 'Secured', 'Enhanced', 'Participated',
      'Assisted', 'Configured', 'Provisioned', 'Deployed', 'Handled', 'Utilized',
      'Leveraged', 'Organized', 'Ensured', 'Tested', 'Debugged', 'Launched',
      'Demonstrated', 'Published', 'Obtained', 'Guided', 'Advised', 'Converted',
      'Expanded', 'Eliminated', 'Mitigated', 'Scheduled', 'Liaised', 'Researched',
      'Investigated', 'Diagnosed', 'Cultivated', 'Represented', 'Operated'
    ];
    const actionVerbStart = new RegExp('^(?:' + actionVerbsList.join('|') + ')\\b');
    const pastTenseVerbStartRe = /^[A-Z][a-z]{2,}ed\b/;
    const jobTitleKeywords = /\b(?:Analyst|Engineer|Manager|Developer|Director|Lead|Consultant|Executive|Specialist|Intern|Architect|Designer|Scientist|Associate|Officer|Coordinator|Administrator|VP|Trainee|Accountant|Auditor|Strategist|Researcher|Planner|Representative|Recruiter|Technician)\b/i;
    const companyHintRe = /\b(pvt\.?\s*ltd|llc|inc\.?|corp\.?|ltd\.?|limited|llp|gmbh|technologies|solutions|services|systems|pharma|pharmaceuticals|labs|laboratories|group|company|hospital|clinic|bank|university|institute)\b/i;

    const unwrapped = [];

    for (let i = 0; i < lines.length; i++) {
      let line = this.stripInlineDividers(lines[i]);
      if (!line || !/[a-zA-Z0-9]/.test(line)) continue;

      const isBullet = bulletRe.test(line);
      const isDate = dateRe.test(line);
      const nextLineIsDate = (i + 1 < lines.length) && dateRe.test(lines[i + 1]);
      const looksLikeHeader = line.includes('@') || line.includes(' | ') ||
        (line.length < 65 && (jobTitleKeywords.test(line) || companyHintRe.test(line) || nextLineIsDate));
      const prevLine = unwrapped.length > 0 ? unwrapped[unwrapped.length - 1] : '';
      const prevEndedCleanly = prevLine && /[.!?]['"]?\s*$/.test(prevLine);
      const startsWithCapVerb = actionVerbStart.test(line) || (prevEndedCleanly && pastTenseVerbStartRe.test(line));

      // Check if this line is an implied bullet without symbol (common when PDFs render vector dot graphics)
      if (!isBullet && !isDate && !looksLikeHeader && startsWithCapVerb && line.length > 22) {
        line = '• ' + line;
      }

      const nowBullet = bulletRe.test(line);

      if (!nowBullet && !isDate && unwrapped.length > 0) {
        const prev = unwrapped[unwrapped.length - 1];
        const prevIsBullet = bulletRe.test(prev);

        if (prevIsBullet) {
          const prevEndsWithTerminator = /[.!?]['"]?\s*$/.test(prev);
          const startsWithLower = /^[a-z]/.test(line);
          const isHeader = !startsWithLower && (line.includes('@') || line.includes(' | ') || (prevEndsWithTerminator && looksLikeHeader));

          if (!isHeader || !prevEndsWithTerminator || startsWithLower) {
            if (prev.endsWith('-')) {
              unwrapped[unwrapped.length - 1] = prev.slice(0, -1) + line;
            } else {
              unwrapped[unwrapped.length - 1] = prev + ' ' + line;
            }
            continue;
          }
        }
      }

      unwrapped.push(line);
    }
    return unwrapped;
  }

  splitSkills(str) {
    if (!str) return [];
    const tokens = [];
    let current = '';
    let parenDepth = 0;

    const pushToken = (raw) => {
      const cleaned = this.cleanText(raw).replace(/^[,.;:|\-–—•\s]+|[,.;:|\-–—•\s]+$/g, '').trim();
      if (!cleaned || !/[a-zA-Z0-9]/.test(cleaned)) return;
      if (cleaned.length > 1 || /^[RC]$/i.test(cleaned)) {
        tokens.push(cleaned);
      }
    };

    for (let i = 0; i < str.length; i++) {
      const char = str[i];
      if (char === '(') {
        // Only treat '(' as grouping if a matching ')' appears ahead in string
        if (str.indexOf(')', i + 1) !== -1) parenDepth++;
      } else if (char === ')' && parenDepth > 0) {
        parenDepth--;
      }

      if ((char === ',' || char === '|' || char === '•' || char === ';') && parenDepth === 0) {
        pushToken(current);
        current = '';
      } else {
        current += char;
      }
    }
    pushToken(current);
    return tokens;
  }

  /**
   * Formats ALL-CAPS headlines/titles nicely while preserving acronyms (SQL, BI, AI, ML, etc.)
   */
  formatTitleHeadline(str) {
    if (!str) return '';
    const trimmed = this.cleanText(str);
    if (!trimmed) return '';
    // Only normalize when entire string is uppercase alphabetic (> 4 chars)
    if (trimmed.length > 4 && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed)) {
      const acronyms = new Set(['SQL', 'BI', 'AI', 'ML', 'QA', 'QE', 'SRE', 'IT', 'HR', 'VP', 'CEO', 'CTO', 'CFO', 'COO', 'UI', 'UX', 'API', 'ETL', 'AWS', 'GCP', 'SAP', 'ERP', 'CRM', 'NLP', 'LLM', 'CA', 'CPA', 'CFA', 'MBA']);
      const specialCase = { DEVOPS: 'DevOps', GENAI: 'GenAI', FINOPS: 'FinOps', MLOPS: 'MLOps', IOS: 'iOS' };
      return trimmed.split(/(\s+|,|\/|-)/).map(part => {
        if (/^[A-Z]+$/.test(part)) {
          if (specialCase[part]) return specialCase[part];
          if (acronyms.has(part)) return part;
          return part.charAt(0) + part.slice(1).toLowerCase();
        }
        return part;
      }).join('');
    }
    return trimmed;
  }

  /**
   * Splits top candidate line patterns like "NAME - DATA ANALYST", "NAME-DATA ANALYST",
   * or "Name | Senior Analyst | Bengaluru" into clean { name, title, location }.
   */
  extractNameAndTitle(rawLine) {
    if (!rawLine) return { name: '', title: '', location: '' };
    let line = this.stripInlineDividers(rawLine)
      .replace(/^[•\-\*▸📞✉🔗💻🌐#\s]+/, '')
      .replace(/^(?:resume|curriculum\s+vitae|cv)\s*[-:|]?\s*/i, '')
      .trim();
    if (!line) return { name: '', title: '', location: '' };

    const roleHintRe = /\b(?:analyst|engineer|developer|manager|director|lead|architect|scientist|consultant|specialist|designer|associate|intern|officer|coordinator|administrator|executive|pharmacist|accountant|auditor|strategist|researcher|trainee|representative|recruiter|controller|planner|advisor|technician|programmer|devops|sre|qa|tester|product|project|program|data|business|software|analytics|marketing|finance|operations|sales|cloud|full[- ]?stack|front[- ]?end|back[- ]?end)\b/i;

    // 1. Delimited with spaces / pipes / bullets / dashes: "NAME | TITLE", "NAME - TITLE", "NAME – TITLE"
    if (/\s+[|•–—-]\s+/.test(line) || line.includes('|') || line.includes('•') || line.includes('–') || line.includes('—')) {
      const parts = line.split(/\s*(?:\||•|–|—|\s-\s)\s*/).map(p => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const namePart = parts[0];
        let titlePart = '';
        let locPart = '';
        for (let k = 1; k < parts.length; k++) {
          const p = parts[k];
          if (!titlePart && roleHintRe.test(p)) {
            titlePart = this.formatTitleHeadline(p);
          } else if (!locPart && /^[A-Za-z.\s]{2,}(?:,\s*[A-Za-z.\s]{2,})?$/.test(p) && !roleHintRe.test(p)) {
            locPart = this.cleanText(p);
          } else if (!titlePart && p.length <= 55) {
            titlePart = this.formatTitleHeadline(p);
          }
        }
        return { name: this.cleanText(namePart), title: titlePart, location: locPart };
      }
    }

    // 2. Unspaced hyphen between Name and Role Title (e.g. "KEERTHNA ANNADURAI JAYA-DATA ANALYST")
    const tightDashMatch = line.match(/^([A-Za-z][A-Za-z.'\s]{2,45}?)\s*-\s*([A-Za-z][A-Za-z\s/&]{2,50})$/);
    if (tightDashMatch && roleHintRe.test(tightDashMatch[2])) {
      return {
        name: this.cleanText(tightDashMatch[1]),
        title: this.formatTitleHeadline(tightDashMatch[2]),
        location: ''
      };
    }

    return { name: this.cleanText(line), title: '', location: '' };
  }


  /**
   * Deterministic label-first extraction.
   * Explicit labels are stronger evidence than layout or GenAI guesses:
   * "Phone Number: ...", "Mobile No - ...", a label on the next line, and
   * Canva-style value-then-label pairs ("98765 43210" followed by "Phone").
   */
  extractLabelledFields(text) {
    const fields = {};
    if (!text || typeof text !== 'string') return fields;
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
      .split('\n').map(line => line.trim()).filter(Boolean);
    const synonyms = {
      name: ['name of candidate', 'candidate name', 'applicant name', 'full name', 'candidate', 'name'],
      phone: ['phone number', 'phone no', 'mobile number', 'mobile no', 'contact number', 'contact no', 'telephone number', 'telephone no', 'cell number', 'cell no', 'whatsapp number', 'whatsapp no', 'whatsapp', 'telephone', 'phone', 'mobile', 'contact', 'cell', 'tel', 'mob', 'ph'],
      email: ['email address', 'email id', 'e-mail address', 'e-mail id', 'email', 'e-mail', 'mail id', 'mail'],
      location: ['current location', 'present address', 'permanent address', 'current city', 'location', 'address', 'city'],
      linkedin: ['linkedin profile', 'linkedin url', 'linkedin'],
      github: ['github profile', 'github url', 'github'],
      portfolio: ['portfolio url', 'portfolio', 'personal website', 'website', 'web site']
    };
    const normaliseLabel = value => String(value || '').toLowerCase()
      .replace(/[^a-z]+/g, ' ').replace(/\s+/g, ' ').trim();
    const labelToField = new Map();
    for (const [field, labels] of Object.entries(synonyms)) {
      // Keys must go through the same normalisation as input labels,
      // otherwise hyphenated synonyms ("e-mail id") can never match.
      for (const label of labels) labelToField.set(normaliseLabel(label), field);
    }
    // Section headings / bare labels are never field values. Without this,
    // a "GitHub" skill line followed by "Areas of Interest" invents
    // github.com/Areas, and that invention overrides the GenAI parse.
    const nonValueRe = /^(?:areas? of (?:interest|expertise)|interests?|hobbies|skills?|technical skills|education|experience|work experience|summary|profile|contact(?: details| info| information)?|phone|mobile|email|e mail|address|location|name|linkedin|github|portfolio|website|languages?|certifications?|projects?|references?|declaration)$/i;
    const cleanValue = value => String(value || '').trim()
      .replace(/^[:|•\-–—\s]+/, '').replace(/[|•\s]+$/, '').trim();
    const valid = (field, value, adjacent = false) => {
      const v = cleanValue(value);
      if (!v || v.length > 180 || nonValueRe.test(normaliseLabel(v))) return '';
      if (field === 'phone') {
        const match = v.match(/\+?[\d][\d\s().-]{6,}\d/);
        if (!match) return '';
        const digits = match[0].replace(/\D/g, '');
        return digits.length >= 7 && digits.length <= 15 ? match[0].trim() : '';
      }
      if (field === 'email') {
        const match = v.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
        return match ? match[0] : '';
      }
      if (field === 'name') {
        if (/\d|@|https?:|www\.|^(?:resume|cv|profile|contact|summary|experience|skills|education)$/i.test(v)) return '';
        return v.split(/\s+/).length <= 6 ? v : '';
      }
      if (field === 'linkedin' || field === 'github' || field === 'portfolio') {
        const token = v.split(/[\s|•]+/).filter(Boolean)[0] || '';
        // A bare username is only trusted on the same line as its label
        // ("GitHub: asha"). On an adjacent line it must look like a handle
        // (contains - _ . or a digit), so the next section heading or skill
        // after a "GitHub"/"LinkedIn" skill line is never turned into a URL.
        const bareOk = /^[a-zA-Z0-9_.-]+$/.test(token) && (!adjacent || /[-_.\d]/.test(token));
        if (field === 'linkedin') {
          const match = token.match(/linkedin\.com\/in\/([a-zA-Z0-9_.-]+)/i);
          return match ? `linkedin.com/in/${match[1].replace(/\/+$/, '')}` : (bareOk ? `linkedin.com/in/${token}` : '');
        }
        if (field === 'github') {
          const match = token.match(/github\.com\/([a-zA-Z0-9_.-]+)/i);
          return match ? `github.com/${match[1].replace(/\/+$/, '')}` : (bareOk ? `github.com/${token}` : '');
        }
        return /[a-z0-9-]+\.[a-z]{2,}/i.test(token) ? token : '';
      }
      return v;
    };
    const setField = (field, value, adjacent = false) => {
      const checked = valid(field, value, adjacent);
      if (checked && !fields[field]) fields[field] = checked;
    };

    lines.forEach((line, index) => {
      // Label and value on the same line: "Contact Number: +91 ...",
      // "Mobile No.: ...", "• Phone: ... | Email: ..." (each | segment).
      for (const segment of line.split(/[|;]/)) {
        const sameLine = segment.trim().replace(/^[^A-Za-z]+/, '')
          .match(/^([A-Za-z][A-Za-z\s.-]{1,30}?)\s*(?:[:=]|[-–—])\s*(.+)$/);
        if (sameLine) {
          const field = labelToField.get(normaliseLabel(sameLine[1]));
          if (field) setField(field, sameLine[2]);
        }
      }

      const field = labelToField.get(normaliseLabel(line));
      if (!field) return;
      const previous = lines[index - 1] || '';
      const next = lines[index + 1] || '';
      // Canva sidebars often print value first, label second. An address-like
      // previous line is stronger evidence than a following candidate name.
      if (field === 'location' && /[,0-9]/.test(previous)) setField(field, previous, true);
      // Label first, value next: "Phone" / "+91 ..."
      if (next) setField(field, next, true);
      // Value first, label next (common in Canva sidebars): "+91 ..." / "Phone"
      if (previous) setField(field, previous, true);
    });
    return fields;
  }

  /**
   * Intelligently parses raw resume text into structured ResuCraft candidate object
   * @param {string} text - Raw unformatted text
   * @returns {Object} Structured resumeData
   */
  parseText(text) {
    if (!text || typeof text !== 'string') return null;
    const labelled = this.extractLabelledFields(text);
    const v3 = window.ResumeParserV3;
    if (!v3) return this.parseTextLegacy(text);
    const candidates = [v3.parseText(text, labelled), this.parseTextLegacy(text)]
      .map(c => c && v3.sanitize(c, text, labelled));
    return v3.selectCandidate(candidates, text);
  }

  parseTextLegacy(text) {
    if (!text || typeof text !== 'string') return null;

    const cleaned = this.preCleanText(text);
    const normalized = this.normalizeBullets(cleaned);
    const rawLines = normalized
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map(l => this.stripInlineDividers(l))
      .filter(l => l.length > 0 && /[a-zA-Z0-9@]/.test(l));

    const result = {
      id: 'custom_' + Date.now(),
      name: '',
      targetTitle: '',
      email: '',
      phone: '',
      location: '',
      linkedin: '',
      github: '',
      portfolio: '',
      summary: '',
      skills: {},
      experience: [],
      projects: [],
      education: [],
      certifications: []
    };

    if (rawLines.length === 0) return result;
    Object.assign(result, this.extractLabelledFields(normalized));

    // Contact extraction patterns
    const emailRe = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;
    const phoneRe = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s.-]?\d{3,5}[\s.-]?\d{4,5}|\d{10}|\d{5}[\s-]?\d{5})/;
    const linkedinRe = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9_.-]*[a-zA-Z0-9_-])/i;
    const linkedinLabelRe = /LinkedIn:\s*([a-zA-Z0-9_.-]*[a-zA-Z0-9_-])/i;
    const githubRe = /(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_.-]*[a-zA-Z0-9_-])/i;

    const cityCountryRe = /^[A-Za-z.\s]{2,25},\s*(?:[A-Z]{2}|[A-Za-z.\s]{2,25})$/;
    const headlineKeywordRe = /\b(?:admin|infra|infrastructure|devops|cloud|linux|sql|python|power\s*bi|tableau|aws|azure|gcp|analytics|engineer|developer|analyst|architect|consultant|specialist|scientist|manager)\b/i;

    const isNameInvalid = (n) => {
      if (!n) return true;
      const cleanN = n.replace(/[.,]+$/, '').trim();
      const spacelessN = cleanN.replace(/\s+/g, '').toLowerCase();
      const roleOnlyRe = /^(?:senior|sr\.?|junior|jr\.?|lead|principal|chief|staff|associate|assistant|intern)?\s*(?:data|business|software|systems|financial|qa|product|project|program|marketing|operations|sales|cloud|clinical|process|linux)?\s*(?:analyst|engineer|developer|manager|director|architect|scientist|consultant|specialist|designer|officer|trainee|intern|coordinator|administrator|admin|executive|pharmacist|accountant|auditor|devops|infra)s?$/i;
      const headerBlobRe = /^(?:contact(?:profile|info|details|information)?|profilesummary|professionalsummary|executivesummary|careerobjective|aboutme|technicalskills|keyskills|coreskills|skillsummary|workexperience|professionalexperience|employmenthistory|keyprojects|personalprojects|languagesknown)$/i;
      const isCommaHeadline = cleanN.includes(',') && (cleanN.split(',').length >= 3 || headlineKeywordRe.test(cleanN));
      return /^(?:phone|mobile|email|e-?mail|address|location|linkedin|github|portfolio|website|whatsapp|telephone|cell|tel|mob|name)$/i.test(cleanN)
        || /^\d/.test(cleanN)
        || /\b(?:street|st\.|road|rd\.|avenue|ave\.|cross|nagar|layout)\b/i.test(cleanN)
        || /^(?:professional\s+|executive\s+|career\s+|profile\s+|personal\s+|contact\s+)?(?:summary|profile\s*summary|executive\s*profile|profile|statement|objective|about\s+me|contact(?:\s+(?:info|details|information|profile))?|experience|work\s+experience|internships?|skills|key\s+skills|technical\s+skills|education|projects?|projects?\s*(?:&|and)\s*virtual\s+experience|achievements?|courses?|certifications?|curriculum\s+vitae|resume|cv)\b/i.test(cleanN)
        || headerBlobRe.test(spacelessN)
        || roleOnlyRe.test(cleanN)
        || isCommaHeadline
        || cityCountryRe.test(cleanN);
    };

    // Comprehensive Section Classification Headers (singular/plural + common variations)
    const secHeaders = [
      { key: 'contact', regex: /^contact(?:\s*(?:details|info|information))?$/i },
      { key: 'summary', regex: /^(?:professional\s+|executive\s+|career\s+|profile\s+|personal\s+)?(?:summary|profile\s+summary|executive\s+profile|profile|statement|objective|career\s+objective|career\s+overview|professional\s+overview|career\s+snapshot|summary\s+of\s+qualifications|about\s+me|about|highlights|career\s+highlights|bio|overview)$/i },
      { key: 'skills', regex: /^(?:technical\s+|core\s+|key\s+|functional\s+)?(?:skills|skill\s+set|technologies|tools|tech\s+stack|technical\s+stack|competencies|proficiencies|expertise|areas\s+of\s+expertise|skills\s+summary|summary\s+of\s+skills)(?:\s*(?:&|and|\/)\s*(?:tools|technologies|skills|competencies|expertise|abilities))?$/i },
      { key: 'languages', regex: /^(?:languages|languages\s+known|spoken\s+languages)$/i },
      { key: 'experience', regex: /^(?:work\s+|professional\s+|employment\s+|relevant\s+|industry\s+)?(?:experience|employment|employment\s+history|career\s+history|work\s+history|professional\s+background|internships?(?:\s*(?:&|and)\s*(?:training|experience))?|experience\s*(?:&|and)\s*internships?)$/i },
      { key: 'projects', regex: /^(?:key\s+|selected\s+|technical\s+|featured\s+|personal\s+|academic\s+|major\s+|capstone\s+|independent\s+)?projects?(?:\s+undertaken)?(?:\s*(?:&|and|\/)\s*(?:virtual\s+experience|research|case\s+studies|publications|initiatives|experience))?(?:\s+work)?$/i },
      { key: 'education', regex: /^(?:education|education\s+details|academic\s+(?:background|details|profile|credentials|qualifications?|history)|academics|educational\s+qualifications?|qualifications|scholastic\s+record|education\s*(?:&|and)\s*training)$/i },
      { key: 'certifications', regex: /^(?:certifications?|certificates?|courses?|training|licen[cs]es?|credentials|achievements?|accomplishments?|key\s+achievements?|honors?|awards?|publications?)(?:\s*(?:&|and|\/)\s*(?:short\s+courses|courses|training|licen[cs]es?|awards?|certifications?|certificates?|achievements?|honors?|publications?))*$/i },
      { key: 'other', regex: /^(?:hobbies|interests|extracurricular(?:\s+activities)?|declaration|personal\s+details|personal\s+information|references|strengths|key\s+strengths|volunteering|volunteer\s+experience)$/i }
    ];

    const spacelessHeaderMap = [
      { key: 'contact', regex: /^contact(?:details|info|information)?$/i },
      { key: 'summary', regex: /^(?:professional|executive|career|profile|personal)?(?:summary|profilesummary|profile|objective|careerobjective|aboutme)$/i },
      { key: 'skills', regex: /^(?:technical|core|key|functional)?(?:skills|skillset|technologies|tools|techstack|competencies|expertise|skillsummary|keyskills|technicalskills|coreskills)$/i },
      { key: 'languages', regex: /^languages(?:known)?$/i },
      { key: 'experience', regex: /^(?:work|professional|employment|relevant|industry)?(?:experience|workexperience|professionalexperience|employmenthistory|internships?)$/i },
      { key: 'projects', regex: /^(?:key|selected|technical|featured|personal|academic|major|capstone)?projects?$/i },
      { key: 'education', regex: /^(?:education|academicbackground|academics|qualifications)$/i },
      { key: 'certifications', regex: /^(?:certifications?|certificates?|courses?|achievements?|honors?|awards?)$/i },
      { key: 'other', regex: /^(?:hobbies|interests|declaration|personaldetails|references|strengths|volunteering)$/i }
    ];

    const isSectionHeader = (line) => {
      let clean = line
        .replace(/^[•\-\*#\d\.\)\(\[\]_=─━—–|\s]+/, '')
        .replace(/[:\-–—_=─━\]\|\s]+$/, '')
        .trim();
      // Normalize tracked-out uppercase letters ("S K I L L S" -> "SKILLS", "K E Y S K I L L S" -> "KEYSKILLS")
      if (/^(?:[A-Z]\s+){3,}[A-Z](?:\s+(?:[A-Z]\s+)*[A-Z])*$/.test(clean)) {
        clean = clean.split(/\s{2,}/).map(w => w.replace(/\s+/g, '')).join(' ');
      }
      if (!clean || clean.length > 65) return null;
      for (const h of secHeaders) {
        if (h.regex.test(clean)) return h.key;
      }
      const spaceless = clean.replace(/\s+/g, '');
      if (spaceless.length >= 5 && spaceless.length <= 32) {
        for (const h of spacelessHeaderMap) {
          if (h.regex.test(spaceless)) return h.key;
        }
      }
      return null;
    };

    // Helper: returns true only when a line is purely contact info / header repetition (never drops content bullets)
    const portfolioLabelRe = /Portfolio:\s*(https?:\/\/[^\s|•]+)/i;
    const isPureContactOrNameLine = (line, candidateName) => {
      const hasContact = emailRe.test(line) || phoneRe.test(line) || linkedinRe.test(line) || linkedinLabelRe.test(line) || githubRe.test(line) || portfolioLabelRe.test(line);
      const normLine = line.replace(/\s+/g, ' ').trim().toLowerCase();
      const normName = (candidateName || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (normName && normLine === normName) return true;
      if (!hasContact && !(normName && normLine.includes(normName))) return false;
      if (line.length > 120) return false;
      const stripped = line
        .replace(emailRe, ' ')
        .replace(phoneRe, ' ')
        .replace(linkedinRe, ' ')
        .replace(linkedinLabelRe, ' ')
        .replace(githubRe, ' ')
        .replace(portfolioLabelRe, ' ')
        .replace(/\b(?:e-?mail|phone|mobile|mob|tel|contact|linkedin|github|portfolio|location|address)\b[:\s]*/gi, ' ')
        .replace(/[|•,.\-–—\/:+()\[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const words = stripped ? stripped.split(/\s+/).filter(w => /[a-zA-Z]{2,}/.test(w)) : [];
      // Treat as header-only if <= 3 leftover words (e.g. "Bengaluru, Karnataka") or exact match to candidate name
      if (words.length <= 3) return true;
      if (normName && stripped.toLowerCase() === normName) return true;
      return false;
    };

    // Scan all lines for contact info and associated candidate name
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      const em = line.match(emailRe);
      const ph = line.match(phoneRe);
      const li = line.match(linkedinRe) || line.match(linkedinLabelRe);
      const gh = line.match(githubRe);
      const pf = line.match(portfolioLabelRe);

      if (em && !result.email) result.email = em[1].trim();
      if (ph && !result.phone) result.phone = ph[0].trim();
      if (li && !result.linkedin) result.linkedin = 'linkedin.com/in/' + li[1];
      if (gh && !result.github) result.github = 'github.com/' + gh[1];
      if (pf && !result.portfolio) result.portfolio = pf[1].replace(/\/+$/, '').trim();

      // Also extract city/location from top contact bar if present (e.g. "Bengaluru, Karnataka")
      if (i < 6 && !result.location && (em || ph || li || gh)) {
        const contactParts = line.split(/[|•]/).map(p => p.trim()).filter(Boolean);
        for (const cp of contactParts) {
          if (!emailRe.test(cp) && !phoneRe.test(cp) && !linkedinRe.test(cp) && !githubRe.test(cp) && !linkedinLabelRe.test(cp)) {
            if (/^[A-Za-z\s.]{2,28},\s*[A-Za-z\s.]{2,28}$/.test(cp) && !headlineKeywordRe.test(cp)) {
              result.location = this.cleanText(cp.replace(/\.$/, ''));
              break;
            }
          }
        }
      }

      // If contact info found on same line as name OR up to 3 lines below name (check top-down so Row 0 Name wins over Row 1 Headline!)
      if ((em || ph || li) && (!result.name || isNameInvalid(result.name))) {
        const startIdx = Math.max(0, i - 3);
        for (let k = startIdx; k < i; k++) {
          const rawCand = rawLines[k];
          if (rawCand.split('|').length >= 3) continue;
          const splitCand = this.extractNameAndTitle(rawCand);
          const candName = splitCand.name;
          if (candName.length > 2 && candName.length < 48 && !isSectionHeader(candName) && !isNameInvalid(candName) && !emailRe.test(candName) && !phoneRe.test(candName) && !linkedinRe.test(candName) && !githubRe.test(candName) && !candName.includes(':')) {
            result.name = candName;
            if (splitCand.title && !result.targetTitle) result.targetTitle = splitCand.title;
            if (splitCand.location && !result.location) result.location = splitCand.location;
            break;
          }
        }
        // Fallback: if contact info shared the exact same PDF line as the name (e.g. "John Doe | john@example.com")
        if (!result.name || isNameInvalid(result.name)) {
          const strippedSame = line
            .replace(emailRe, '').replace(phoneRe, '').replace(linkedinRe, '').replace(githubRe, '').replace(linkedinLabelRe, '').replace(portfolioLabelRe, '')
            .replace(/[|•]/g, ' ').replace(/\s+/g, ' ').trim();
          if (strippedSame.length > 2 && strippedSame.length < 85 && !isSectionHeader(strippedSame) && !isNameInvalid(strippedSame)) {
            const splitSame = this.extractNameAndTitle(strippedSame);
            if (splitSame.name && !isNameInvalid(splitSame.name) && splitSame.name.length < 48 && !splitSame.name.includes(':')) {
              result.name = splitSame.name;
              if (splitSame.title && !result.targetTitle) result.targetTitle = splitSame.title;
              if (splitSame.location && !result.location) result.location = splitSame.location;
            }
          }
        }
      }
    }

    // Name extraction fallback: first non-header, non-contact line from the top before body sections
    if (!result.name || isNameInvalid(result.name)) {
      for (let i = 0; i < Math.min(6, rawLines.length); i++) {
        const line = rawLines[i];
        const secHit = isSectionHeader(line);
        if (i > 0 && secHit && secHit !== 'contact') break;
        if (!secHit && !isNameInvalid(line) && !emailRe.test(line) && !phoneRe.test(line) && !linkedinRe.test(line) && !linkedinLabelRe.test(line) && !githubRe.test(line) && !portfolioLabelRe.test(line) && !/https?:\/\//i.test(line) && !line.includes(':')) {
          const splitCand = this.extractNameAndTitle(line);
          if (splitCand.name && splitCand.name.length > 2 && splitCand.name.length < 48 && !isNameInvalid(splitCand.name)) {
            result.name = splitCand.name;
            if (splitCand.title && !result.targetTitle) result.targetTitle = splitCand.title;
            if (splitCand.location && !result.location) result.location = splitCand.location;
            break;
          }
        }
      }
    }

    // Last-resort candidate name recovery if name banner in PDF was a vector graphic / omitted from text
    if ((!result.name || isNameInvalid(result.name)) && result.linkedin) {
      const slug = result.linkedin.replace(/^.*linkedin\.com\/in\//i, '').replace(/\/+$/, '');
      const cleanSlug = slug
        .replace(/-(?:[a-f0-9]{6,}|[0-9]{4,}|[a-z0-9]*\d[a-z0-9]{4,})$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      if (cleanSlug.length >= 3 && !isNameInvalid(cleanSlug)) {
        result.name = cleanSlug.split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
      }
    }

    // Target title and location from top header lines ONLY (stop before any section header)
    const prefaceIntroLines = [];
    let collectingPreface = false;
    for (let i = 0; i < Math.min(14, rawLines.length); i++) {
      const line = rawLines[i];
      if (isSectionHeader(line)) break;
      const extracted = this.extractNameAndTitle(line);
      if (line === result.name || extracted.name === result.name) continue;
      if (/^(?:contact|profile)/i.test(line.replace(/\s+/g, ''))) continue;
      if (emailRe.test(line) || phoneRe.test(line) || linkedinRe.test(line) || linkedinLabelRe.test(line) || githubRe.test(line) || portfolioLabelRe.test(line)) continue;
      if (cityCountryRe.test(line) && !headlineKeywordRe.test(line)) {
        if (!result.location) result.location = this.cleanText(line);
        continue;
      }

      if (!collectingPreface && !result.targetTitle && line.length > 2 && line.length < 85 && !line.endsWith('.') && line.split(/\s+/).length <= 12) {
        const parts = line.split(/[|•–—]/);
        const cand = line.length < 85 && line.includes('|') ? line.trim() : parts[0].trim();
        if (cand.length > 2 && cand.length < 85 && !cand.endsWith('.')) {
          result.targetTitle = this.formatTitleHeadline(cand);
        }
        if (!line.includes('|') && parts.length >= 2 && !result.location) {
          result.location = this.cleanText(parts[1]);
        }
      } else if (collectingPreface || line.length > 60 || (line.endsWith('.') && line.split(/\s+/).length >= 9)) {
        collectingPreface = true;
        prefaceIntroLines.push(line);
      }
    }

    const sections = {
      contact: [],
      summary: [],
      skills: [],
      languages: [],
      experience: [],
      projects: [],
      education: [],
      certifications: [],
      other: []
    };

    let currentSec = null;
    const summaryBioHintRe = /\b(?:enthusiastic|motivated|self-motivated|results-driven|experienced|years of experience|skilled in|fresher|willingness to learn|creative mindset)\b/i;

    for (let i = 0; i < rawLines.length; i++) {
      let line = rawLines[i];
      // Split embedded tracked-out uppercase header fused onto previous prose (e.g. "...lines. K E Y S K I L L S LINUX: ...")
      const trackedMatch = line.match(/\b((?:[A-Z]\s+){4,}[A-Z])(?=\s|$)/);
      if (trackedMatch && trackedMatch.index > 0 && isSectionHeader(trackedMatch[1])) {
        const beforePart = line.slice(0, trackedMatch.index).trim();
        const headerPart = trackedMatch[1].trim();
        const afterPart = line.slice(trackedMatch.index + trackedMatch[1].length).trim();
        if (beforePart && currentSec && sections[currentSec]) sections[currentSec].push(beforePart);
        currentSec = isSectionHeader(headerPart);
        if (afterPart) {
          if (currentSec && sections[currentSec]) sections[currentSec].push(afterPart);
        }
        continue;
      }

      const detectedSec = isSectionHeader(line);

      if (detectedSec) {
        currentSec = detectedSec;
        continue;
      }

      // Prevent narrative bio paragraphs from being swallowed into LANGUAGES
      if (currentSec === 'languages' && ((line.length > 65 && /[.!?]/.test(line)) || summaryBioHintRe.test(line))) {
        currentSec = 'summary';
      }

      // If an un-colonized ALL-CAPS subheading appears inside SKILLS (e.g. "TECHNICAL TOOLS"), keep inside skills as a labeled header rather than dropping lines
      const trimmedHead = line.trim();
      if (currentSec === 'skills' && /^[A-Z][A-Z\s&\/\-]{3,32}$/.test(trimmedHead) && !/[:.,•|]/.test(trimmedHead)) {
        line = `${trimmedHead}:`;
      }

      if (isPureContactOrNameLine(line, result.name)) {
        continue;
      }

      if (currentSec && sections[currentSec]) {
        sections[currentSec].push(line);
      }
    }

    // Recover City, State from CONTACT section if it stood on its own line below phone/email/linkedin
    if (!result.location && sections.contact.length > 0) {
      for (const cLine of sections.contact) {
        const cleanLoc = this.cleanText(cLine.replace(/^[•\-\*📍\s]+/, '').replace(/\.$/, ''));
        if (cityCountryRe.test(cleanLoc)) {
          result.location = cleanLoc;
          break;
        }
      }
    }

    // 1. Process Summary (with fallback to unlabeled intro prose above first section heading)
    if (sections.summary.length > 0) {
      result.summary = this.cleanText(sections.summary.join(' '));
    } else if (prefaceIntroLines.length > 0) {
      const introText = this.cleanText(prefaceIntroLines.join(' '));
      if (introText.length >= 65 && introText.split(/\s+/).length >= 10) {
        result.summary = introText;
      }
    }

    // 2. Process Skills
    const unwrappedSkills = [];
    const skillBulletRe = this.getBulletRegex();
    for (const rawLine of sections.skills) {
      let line = this.stripInlineDividers(rawLine);
      if (!line || !/[a-zA-Z0-9]/.test(line)) continue;
      // Guard: never glue narrative bio paragraphs onto a Languages: or Skills: row
      if (unwrappedSkills.length > 0 && /^languages?\s*:/i.test(unwrappedSkills[unwrappedSkills.length - 1]) && ((line.length > 65 && /[.!?]/.test(line)) || summaryBioHintRe.test(line))) {
        if (!result.summary) {
          sections.summary.push(line);
        }
        continue;
      }
      if (/^(?:[•▸✓●▪■◆◇►✔]|[-–—*+]\s+)?[A-Za-z0-9][A-Za-z0-9\s&/+.#()-]{1,40}:(?!\/)/.test(line)) {
        unwrappedSkills.push(line);
      } else if (unwrappedSkills.length > 0) {
        if (skillBulletRe.test(line)) {
          const cleanItem = line.replace(skillBulletRe, '').trim();
          if (/[a-zA-Z0-9]/.test(cleanItem)) {
            unwrappedSkills[unwrappedSkills.length - 1] += ' • ' + cleanItem;
          }
        } else {
          // Wrapped continuation line
          unwrappedSkills[unwrappedSkills.length - 1] += ' ' + line;
        }
      } else {
        unwrappedSkills.push(line);
      }
    }
    if (!result.summary && sections.summary.length > 0) {
      result.summary = this.cleanText(sections.summary.join(' '));
    }

    const skillsObj = {};
    for (const line of unwrappedSkills) {
      if (line.includes(':')) {
        const [cat, rawVals] = line.split(/:(.+)/);
        const cleanCat = this.cleanText(cat.replace(/^[•\-\*#\d\.\s]+/, ''));
        const vals = this.splitSkills(rawVals);
        if (vals.length > 0 && cleanCat) {
          skillsObj[cleanCat] = [...(skillsObj[cleanCat] || []), ...vals];
        }
      } else {
        const vals = this.splitSkills(line);
        if (vals.length > 0) {
          if (!skillsObj['Technical Skills']) skillsObj['Technical Skills'] = [];
          skillsObj['Technical Skills'].push(...vals);
        }
      }
    }
    if (sections.languages.length > 0) {
      const langVals = this.splitSkills(sections.languages.join(', ').replace(/^languages?\s*:\s*/i, ''));
      if (langVals.length > 0) {
        skillsObj['Languages'] = [...(skillsObj['Languages'] || []), ...langVals];
      }
    }
    for (const cat in skillsObj) {
      skillsObj[cat] = Array.from(new Set(skillsObj[cat]));
    }
    result.skills = Object.keys(skillsObj).length > 0 ? skillsObj : { 'Core Competencies': [] };

    // 3. Process Work Experience
    result.experience = this.parseExperience(sections.experience);

    // 4. Process Projects
    result.projects = this.parseProjects(sections.projects);

    // 5. Process Education
    result.education = this.parseEducation(sections.education);

    // 6. Process Certifications
    result.certifications = this.parseCertifications(sections.certifications);

    // 7. Fallback targetTitle from most recent role if not explicitly listed in header
    if (!result.targetTitle && result.experience.length > 0 && result.experience[0].title) {
      result.targetTitle = result.experience[0].title;
    }

    return this.sanitizeParsedResume(result, text);
  }

  parseExperience(rawLines) {
    const lines = this.unwrapSectionLines(rawLines);
    const expList = [];
    let currentJob = null;
    const bulletRe = this.getBulletRegex(true);
    const dateRe = /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\b\d{4}|\d{1,2}\/\d{4})\s*[-–—to\s]+\s*(Present|Current|\b\d{4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4})/i;
    const jobTitleKeywords = /\b(?:Analyst|Engineer|Manager|Developer|Director|Lead|Consultant|Executive|Specialist|Intern|Architect|Designer|Scientist|Associate|Officer|Coordinator|Administrator|VP|Trainee|Accountant|Auditor|Strategist|Researcher|Planner|Representative|Recruiter|Technician)\b/i;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const dMatch = line.match(dateRe);
      const bMatch = !dMatch ? line.match(bulletRe) : null;
      if (bMatch) {
        const cleanBullet = this.cleanText(bMatch[1]);
        if (!cleanBullet || !/[a-zA-Z0-9]/.test(cleanBullet)) continue;
        if (!currentJob) {
          currentJob = { id: 'exp-' + Date.now(), title: 'Experience', company: '', period: '', location: '', bullets: [] };
          expList.push(currentJob);
        }
        currentJob.bullets.push(cleanBullet);
        continue;
      }

      // If a line contains a date range ONLY inside a prose bullet (e.g. "2022 - 2025 should stay intact..."), treat as bullet when inside an active job
      if (dMatch && currentJob && currentJob.bullets.length > 0) {
        const remAfterDate = line.replace(dMatch[0], '').replace(/^[•|\s,-]+|[•|\s,-]+$/g, '').trim();
        if (/^[a-z]/.test(remAfterDate) && remAfterDate.length >= 20) {
          currentJob.bullets.push(this.cleanText(line));
          continue;
        }
      }

      const nextIsBullet = (i + 1 < lines.length) && bulletRe.test(lines[i + 1]);
      const nextNextIsBullet = (i + 2 < lines.length) && bulletRe.test(lines[i + 2]);
      const nextDMatch = !dMatch && !nextIsBullet && (i + 1 < lines.length) && lines[i + 1].match(dateRe);
      const nextNextDMatch = !dMatch && !nextIsBullet && !nextNextIsBullet && (i + 2 < lines.length) && lines[i + 2].match(dateRe);

      if (dMatch || nextDMatch || nextNextDMatch || line.includes('@') || line.includes(' | ') || (line.length < 65 && !line.endsWith('.'))) {
        let title = '';
        let company = '';
        let period = '';
        let location = '';

        if (nextNextDMatch) {
          // Line i: Title (or Title | Company), Line i+1: Company or Client note, Line i+2: Date / Location
          if (line.includes(' | ')) {
            const parts = line.split(' | ').map(p => p.trim());
            title = parts[0];
            company = parts.slice(1).join(' | ');
            if (lines[i + 1] && !bulletRe.test(lines[i + 1])) {
              company = `${company} ${lines[i + 1].trim()}`.trim();
            }
          } else {
            title = line;
            company = lines[i + 1];
          }
          const dateLine = lines[i + 2];
          const m = dateLine.match(dateRe);
          period = m ? m[0] : '';
          location = dateLine.replace(dateRe, '').replace(/^[•|\s,-]+|[•|\s,-]+$/g, '').trim();
          i += 2;
        } else if (nextDMatch) {
          title = line;
          const secondLine = lines[i + 1];
          const m = secondLine.match(dateRe);
          period = m ? m[0] : '';
          const remaining = secondLine.replace(dateRe, '').replace(/^[•|\s,-]+|[•|\s,-]+$/g, '').trim();

          if (remaining.includes('@')) {
            const parts = remaining.split('@');
            company = parts[0].trim();
            location = parts[1].trim();
          } else if (/\s+at\s+/i.test(remaining)) {
            const atMatch = remaining.match(/^(.+?)\s+at\s+(.+)$/i);
            if (atMatch) {
              title = title ? `${atMatch[1].trim()} (${title})` : atMatch[1].trim();
              company = atMatch[2].trim();
            }
          } else if (remaining.includes('•') || remaining.includes('|')) {
            const parts = remaining.split(/[•|]/);
            company = parts[0].trim();
            location = parts.slice(1).join(', ').trim();
          } else {
            company = remaining;
          }

          if (line.includes('@')) {
            const parts = line.split('@');
            title = parts[0].trim();
            if (!company) company = parts[1].trim();
          } else if (line.includes(' - ') && !line.includes('–')) {
            const parts = line.split(' - ');
            title = parts[0].trim();
            if (!company) company = parts[1].trim();
          }

          i += 1;
        } else if (dMatch) {
          period = dMatch[0];
          let remaining = line.replace(dMatch[0], '').replace(/^[•|\s,-]+|[•|\s,-]+$/g, '').trim();

          if (i + 1 < lines.length && !bulletRe.test(lines[i + 1]) && !dateRe.test(lines[i + 1])) {
            const nextLine = lines[i + 1];
            company = remaining;

            if (nextLine.includes('@')) {
              const parts = nextLine.split('@');
              title = parts[0].trim();
              location = parts[1].trim();
            } else if (nextLine.includes('  ')) {
              const parts = nextLine.split(/\s{2,}/);
              title = parts[0].trim();
              location = parts.slice(1).join(', ').trim();
            } else if (jobTitleKeywords.test(nextLine)) {
              const m = nextLine.match(jobTitleKeywords);
              const idx = m.index + m[0].length;
              title = nextLine.substring(0, idx).trim();
              location = nextLine.substring(idx).replace(/^[•|\s,-]+|[•|\s,-]+$/g, '').trim();
            } else {
              title = nextLine;
            }
            i += 1;
          } else {
            // Standard single line header: support @, |, •, –, —, " - ", and " at "
            if (remaining.includes('@')) {
              const parts = remaining.split('@');
              title = parts[0].trim();
              company = parts[1].trim();
            } else if (/\s*(?:\||•)\s*/.test(remaining)) {
              const parts = remaining.split(/\s*(?:\||•)\s*/).map(p => p.trim()).filter(Boolean);
              title = parts[0] || '';
              company = parts[1] || '';
              if (parts.length > 2) location = parts.slice(2).join(', ');
            } else if (/\s+at\s+/i.test(remaining)) {
              const atM = remaining.match(/^(.+?)\s+at\s+(.+)$/i);
              title = atM ? atM[1].trim() : remaining;
              company = atM ? atM[2].trim() : '';
            } else if (/\s+[-–—]\s+/.test(remaining)) {
              const parts = remaining.split(/\s+[-–—]\s+/);
              title = parts[0].trim();
              company = parts.slice(1).join(' - ').trim();
            } else {
              title = remaining;
            }
          }
        } else {
          if (line.includes('@')) {
            const parts = line.split('@');
            title = parts[0].trim();
            company = parts[1].trim();
          } else if (line.includes(' | ')) {
            const parts = line.split(' | ');
            title = parts[0].trim();
            company = parts.slice(1).join(' | ').trim();
          } else {
            title = line;
          }
        }

        // Swap if Company appeared on line 1 and Job Title appeared on line 2
        const companyHintRe = /\b(pvt\.?\s*ltd|llc|inc\.?|corp\.?|ltd\.?|limited|llp|gmbh|technologies|solutions|services|systems|pharma|pharmaceuticals|labs|laboratories|group|company|hospital|clinic|bank|university|institute)\b/i;
        const roleHintRe = /\b(officer|pharmacist|engineer|developer|analyst|manager|director|lead|architect|specialist|associate|executive|consultant|intern|coordinator|scientist|administrator|representative|trainee|accountant|auditor|strategist|researcher)\b/i;
        if (title && company && companyHintRe.test(title) && !companyHintRe.test(company) && roleHintRe.test(company)) {
          const tmp = title;
          title = company;
          company = tmp;
        }

        currentJob = {
          id: 'exp-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          title: this.cleanText(title || 'Professional Role'),
          company: this.cleanText(company),
          period: this.cleanText(period),
          location: this.cleanText(location),
          bullets: []
        };
        expList.push(currentJob);
      } else {
        if (!currentJob) {
          currentJob = { id: 'exp-' + Date.now(), title: 'Experience', company: '', period: '', location: '', bullets: [] };
          expList.push(currentJob);
        }
        currentJob.bullets.push(this.cleanText(line));
      }
    }

    return expList.filter(job => job.title || job.bullets.length > 0);
  }

  // Project period helpers: a date belongs in projects[].period,
  // rendered beside the title — never in role/tech (bold line below
  // the title) and never glued onto the project name.
  projectPeriodOnly(raw) {
    const token = '(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?[\\s.,/-]+\\d{4}|\\d{1,2}[/-]\\d{4}|\\d{4})';
    const re = new RegExp(`^\\(?\\s*(${token}(?:\\s*(?:[-–—]|to)\\s*(?:${token}|present|current))?)\\s*\\)?$`, 'i');
    const m = String(raw || '').trim().match(re);
    return m ? m[1].trim() : '';
  }

  normalizeProjectPeriod(project) {
    const item = { ...(project || {}) };
    item.name = String(item.name || '').trim();
    item.role = String(item.role || '').trim();
    item.tech = String(item.tech || item.techStack || '').trim();
    item.period = String(item.period || item.date || item.duration || '').trim();
    delete item.date; delete item.duration;
    for (const key of ['role', 'tech']) {
      const dateOnly = this.projectPeriodOnly(item[key]);
      if (dateOnly) {
        if (!item.period) item.period = dateOnly;
        item[key] = '';
      }
    }
    if (item.name && !this.projectPeriodOnly(item.name)) {
      const token = '(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?[\\s.,/-]+\\d{4}|\\d{1,2}[/-]\\d{4}|\\d{4})';
      const range = `${token}(?:\\s*(?:[-–—]|to)\\s*(?:${token}|present|current))?`;
      const trailing = item.name.match(new RegExp(`^(.*?)\\s*(?:\\(\\s*(${range})\\s*\\)|[|•,\\-–—:]\\s*(${range})|\\s+(${range}))$`, 'i'));
      if (trailing) {
        const cleanName = trailing[1].replace(/[|•,\-–—:\s]+$/, '').trim();
        const date = (trailing[2] || trailing[3] || trailing[4] || '').trim();
        if (date && cleanName.length >= 3 && /[A-Za-z]/.test(cleanName)) {
          item.name = cleanName;
          if (!item.period) item.period = date;
        }
      }
    }
    return item;
  }

  parseProjects(rawLines) {
    const bulletRe = this.getBulletRegex(true);
    const bulletPrefixRe = this.getBulletRegex(false);
    const urlRe = /(?:https?:\/\/)?(?:www\.)?(?:github\.com\/[^\s]+|[a-zA-Z0-9-]+\.(?:dev|io|tech|app|com)(?:\/[^\s]*)?)/i;
    const projDateOnlyRe = /^(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s.,-]+\d{4}|\d{1,2}\/\d{4})(?:\s*[-–—to\s]+\s*(?:Present|Current|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s.,-]+\d{4}|\d{1,2}\/\d{4}))?$/i;
    const projDateToken = '(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\\s.,-]+\\d{4}|\\d{1,2}\\/\\d{4})';
    const trailingDateRe = new RegExp(`\\s*(?:\\((${projDateToken}(?:\\s*(?:[-–—]|to)\\s*(?:${projDateToken}|Present|Current))?)\\)|(${projDateToken}(?:\\s*(?:[-–—]|to)\\s*(?:${projDateToken}|Present|Current))?))$`, 'i');
    // Capitalized action verbs that begin project bullets
    const actionVerbStart = /^(?:Architected|Engineered|Built|Designed|Developed|Implemented|Created|Optimized|Trained|Scaled|Resolved|Identified|Spearheaded|Automated|Integrated|Deployed|Formulated|Constructed|Performed|Cleaned|Processed|Used|Analyzed|Visualized|Managed|Conducted|Completed|Applied|Enabled|Executed|Leveraged|Utilized|Generated|Evaluated|Extracted|Streamlined|Tracked|Documented|Led|The\s+project|This\s+project)\b/;

    // Pre-process unwrapping for projects
    const lines = [];
    for (let i = 0; i < rawLines.length; i++) {
      let line = this.stripInlineDividers(rawLines[i]);
      if (!line || !/[a-zA-Z0-9]/.test(line)) continue;

      const isStandaloneUrl = urlRe.test(line) && line.split(/\s+/).length <= 4;

      // Turn bulleted Project Title line (e.g. "• Deploying Web App (APR-2025)") into a clean unbulleted title
      const bTitleCand = line.match(bulletRe);
      if (bTitleCand) {
        const inner = bTitleCand[1].trim();
        const nextRawLine = (i + 1 < rawLines.length) ? rawLines[i + 1].trim() : '';
        if (inner.length < 95 && !inner.endsWith('.') && (trailingDateRe.test(inner) || (!bulletPrefixRe.test(nextRawLine) && /^[A-Z]/.test(nextRawLine) && nextRawLine.length > 35))) {
          line = inner;
        }
      }

      // Turn capitalized action-verb / project-description lines into bullets if length > 35
      if (!bulletPrefixRe.test(line) && !isStandaloneUrl && !trailingDateRe.test(line) && actionVerbStart.test(line) && line.length > 35) {
        line = '• ' + line;
      }

      const nextRaw = (i + 1 < rawLines.length) ? rawLines[i + 1].trim() : '';
      const prevRaw = lines.length > 0 ? lines[lines.length - 1] : '';
      const prevIsPartialTitle = Boolean(prevRaw) && !bulletPrefixRe.test(prevRaw) && !urlRe.test(prevRaw) &&
        !trailingDateRe.test(prevRaw) && !projDateOnlyRe.test(prevRaw) && !prevRaw.endsWith('.') && !prevRaw.includes('•') && !prevRaw.includes(' | ');
      if (prevIsPartialTitle && !bulletPrefixRe.test(line) && !isStandaloneUrl && !projDateOnlyRe.test(line) && !actionVerbStart.test(line) &&
        line.length < 48 && !line.endsWith('.') && (trailingDateRe.test(line) || line.length < 25)) {
        lines[lines.length - 1] = prevRaw + ' ' + line;
        continue;
      }

      const nextIsWrappedTitleEnd = nextRaw.length > 0 && nextRaw.length < 48 && !nextRaw.endsWith('.') &&
        (trailingDateRe.test(nextRaw) || projDateOnlyRe.test(nextRaw));
      const looksLikeNewProject = !bulletPrefixRe.test(line) && /^[A-Z]/.test(line) && !line.endsWith('.') && line.length < 95 &&
        (projDateOnlyRe.test(nextRaw) || bulletPrefixRe.test(nextRaw) || projDateOnlyRe.test(line) || trailingDateRe.test(line) || nextIsWrappedTitleEnd);

      if (lines.length > 0 && !looksLikeNewProject) {
        const prev = lines[lines.length - 1];
        // Hyphen-wrapped URL continuation is a lowercase path token; a lone
        // capitalized word ("Engine") is the wrapped project-title tail.
        if (prev.endsWith('-') && !line.includes(' ') && line.length < 30 && !/^[A-Z]/.test(line)) {
          lines[lines.length - 1] = prev + line;
          continue;
        }
        if (bulletPrefixRe.test(prev) && !bulletPrefixRe.test(line) && !isStandaloneUrl && !line.includes('•') && !line.includes(' | ')) {
          if (prev.endsWith('-')) {
            lines[lines.length - 1] = prev.slice(0, -1) + line;
          } else {
            lines[lines.length - 1] = prev + ' ' + line;
          }
          continue;
        }
      }
      lines.push(line);
    }

    const projList = [];
    let currentProj = null;

    for (const line of lines) {
      const bMatch = line.match(bulletRe);
      if (bMatch) {
        const cleanB = this.cleanText(bMatch[1]);
        if (!cleanB || !/[a-zA-Z0-9]/.test(cleanB)) continue;

        // Detect bulleted project title + trailing date (e.g. "• App Name (APR-2025)")
        if (cleanB.length < 95 && !cleanB.endsWith('.') && trailingDateRe.test(cleanB)) {
          const dm = cleanB.match(trailingDateRe);
          currentProj = {
            id: 'proj-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
            name: this.cleanText(cleanB.slice(0, dm.index)),
            role: '',
            period: (dm[1] || dm[2] || '').trim(),
            tech: '',
            link: '',
            bullets: []
          };
          projList.push(currentProj);
          continue;
        }

        // Detect named bullet project format: "• Project Title : Description sentence..."
        const namedBulletMatch = cleanB.match(/^([A-Za-z0-9][A-Za-z0-9\s&\/(),.'+-]{2,72}?)\s*:\s+([A-Z].{15,})$/);
        const isMetaLabel = namedBulletMatch && /^(?:Tech(?:\s*Stack)?|Tools|Technologies|Role|Link|GitHub|Duration|Stack|Platform|Environment|Overview|Description)$/i.test(namedBulletMatch[1].trim());
        if (namedBulletMatch && !isMetaLabel) {
          currentProj = {
            id: 'proj-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
            name: this.cleanText(namedBulletMatch[1]),
            role: '',
            period: '',
            tech: '',
            link: '',
            bullets: [this.cleanText(namedBulletMatch[2])]
          };
          projList.push(currentProj);
          continue;
        }

        if (!currentProj) {
          currentProj = {
            id: 'proj-' + Date.now(),
            name: 'Key Project',
            role: '',
            period: '',
            tech: '',
            link: '',
            bullets: []
          };
          projList.push(currentProj);
        }
        currentProj.bullets.push(cleanB);
        continue;
      }

      const urlMatch = line.match(urlRe);
      const isLinkOnlyLine = urlMatch && line.length < 95 && line.split(/\s+/).length <= 5;
      if (isLinkOnlyLine) {
        if (!currentProj) {
          currentProj = { id: 'proj-' + Date.now(), name: 'Key Project', role: '', period: '', tech: '', link: urlMatch[0], bullets: [] };
          projList.push(currentProj);
        } else {
          currentProj.link = urlMatch[0];
        }
        continue;
      }

      if (line.includes('•') || line.includes(' | ') || /^(?:Tech(?:\s*Stack)?|Technologies|Tools):/i.test(line)) {
        if (!currentProj) {
          currentProj = { id: 'proj-' + Date.now(), name: 'Key Project', role: '', period: '', tech: '', link: '', bullets: [] };
          projList.push(currentProj);
        }
        const cleanLine = line.replace(/^(?:Tech(?:\s*Stack)?|Technologies|Tools):\s*/i, '');
        const sep = cleanLine.includes('•') ? '•' : '|';
        const parts = cleanLine.split(sep).map(p => p.trim()).filter(Boolean);
        const dateParts = parts.filter(p => this.projectPeriodOnly(p));
        const restParts = parts.filter(p => !this.projectPeriodOnly(p));
        if (dateParts.length && !currentProj.period) currentProj.period = this.projectPeriodOnly(dateParts[0]);
        if (restParts.length > 1) {
          currentProj.role = this.cleanText(restParts[0]);
          currentProj.tech = this.cleanText(restParts.slice(1).join(', '));
        } else if (restParts.length === 1) {
          currentProj.tech = this.cleanText(restParts[0]);
        }
        continue;
      }

      // Comma-separated tech stack line immediately below a project title (e.g. "Python, OpenCV, TensorFlow")
      const commaTechItems = line.includes(',') && !line.endsWith('.') ? line.split(',').map(p => p.trim()).filter(Boolean) : [];
      if (currentProj && currentProj.name && currentProj.name !== 'Key Project' && !currentProj.tech && currentProj.bullets.length === 0 &&
        commaTechItems.length >= 2 && commaTechItems.length <= 7 && line.length < 75 &&
        commaTechItems.every(it => it.length >= 1 && it.length <= 24 && it.split(/\s+/).length <= 3)) {
        currentProj.tech = this.cleanText(line);
        continue;
      }

      if (projDateOnlyRe.test(line)) {
        if (currentProj && !currentProj.period) {
          currentProj.period = line;
        }
        continue;
      }

      const inlineProjDate = line.match(trailingDateRe);
      const cleanProjLine = inlineProjDate ? line.slice(0, inlineProjDate.index).trim() : line;
      const inlineProjPeriod = inlineProjDate ? (inlineProjDate[1] || inlineProjDate[2] || '').trim() : '';

      if (cleanProjLine.length < 95 && !cleanProjLine.endsWith('.')) {
        if (currentProj && (currentProj.bullets.length > 0 || (currentProj.name && currentProj.name !== 'Key Project'))) {
          currentProj = {
            id: 'proj-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
            name: this.cleanText(cleanProjLine),
            role: '',
            period: inlineProjPeriod,
            tech: '',
            link: '',
            bullets: []
          };
          projList.push(currentProj);
        } else {
          if (!currentProj) {
            currentProj = {
              id: 'proj-' + Date.now(),
              name: this.cleanText(cleanProjLine),
              role: '',
              period: inlineProjPeriod,
              tech: '',
              link: '',
              bullets: []
            };
            projList.push(currentProj);
          } else {
            currentProj.name = this.cleanText(cleanProjLine);
            if (inlineProjPeriod && !currentProj.period) currentProj.period = inlineProjPeriod;
          }
        }
      } else {
        if (!currentProj) {
          currentProj = { id: 'proj-' + Date.now(), name: 'Key Project', role: '', period: '', tech: '', link: '', bullets: [] };
          projList.push(currentProj);
        }
        currentProj.bullets.push(this.cleanText(line));
      }
    }

    return projList.filter(p => p.name || p.bullets.length > 0);
  }

  parseEducation(rawLines) {
    const eduList = [];
    const yearRe = /(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+)?\b(?:19|20)\d{2}\b(?:\s*[-–—to]+\s*(?:(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+)?\b(?:19|20)\d{2}\b|Present|Current))?/i;
    const degreeKeywords = /\b(?:B\.?E\.?|B\.?Tech\.?|M\.?Tech\.?|B\.?Sc\.?|M\.?Sc\.?|B\.?Com\.?|B\.?C\.?A\.?|M\.?C\.?A\.?|Bachelor|Master|Doctor|Ph\.?D\.?|MBA|Degree|Diploma|PGDM|PUC|Pre-?University|Plus\s*Two|Intermediate|HSC|SSC|SSLC|Class\s*(?:XII|XI|X|12|10)|12th|10th|Matriculation|Higher\s+Secondary|High\s+School)\b/i;
    const institutionKeywords = /\b(?:University|College|Institute|School|Academy|Vidyalaya|Polytechnic)\b/i;
    const scoreOnlyRe = /^(?:CGPA|GPA|Percentage|Score|Marks|Aggregate)\s*[:\-–]?\s*[\d.%()A-Za-z+\/\s]+$/i;

    for (let i = 0; i < rawLines.length; i++) {
      const line = this.stripInlineDividers(rawLines[i]);
      if (!line || !/[a-zA-Z0-9]/.test(line)) continue;

      let year = '';
      const yMatch = line.match(yearRe);
      if (yMatch) year = yMatch[0];

      // If this line is ONLY a year/period (e.g. "2015 - 2019"), attach it to previous entry
      const lineWithoutYear = line.replace(yearRe, '').replace(/[•|\s,–—-]+/g, '').trim();
      if (!lineWithoutYear && year) {
        if (eduList.length > 0 && !eduList[eduList.length - 1].year) {
          eduList[eduList.length - 1].year = year;
        }
        continue;
      }

      // If this line is ONLY CGPA / GPA / Percentage (e.g. "CGPA: 8.52 / 10"), attach to previous education entry
      if (scoreOnlyRe.test(line) && eduList.length > 0) {
        const last = eduList[eduList.length - 1];
        const cleanScore = this.cleanText(line.replace(yearRe, '').replace(/\b(?:Graduated|Graduation|Passed\s*Out|Batch)\s*:?\s*/gi, ''));
        if (cleanScore && !last.degree.includes(cleanScore)) {
          last.degree = `${last.degree} (${cleanScore})`.replace(/\(\(/g, '(').replace(/\)\)/g, ')');
        }
        if (year && !last.year) last.year = year;
        continue;
      }

      // Case A: Line i is Degree and Line i+1 is Institution (must not be year-only or score-only)
      const nextRawTrimmed = (i + 1 < rawLines.length) ? this.stripInlineDividers(rawLines[i + 1]) : '';
      const nextIsYearOnly = Boolean(nextRawTrimmed) && !nextRawTrimmed.replace(yearRe, '').replace(/[•|\s,–—-]+/g, '').trim();
      if (degreeKeywords.test(line) && !institutionKeywords.test(line) && nextRawTrimmed && !degreeKeywords.test(nextRawTrimmed) && !scoreOnlyRe.test(nextRawTrimmed) && !nextIsYearOnly) {
        const nyMatch = nextRawTrimmed.match(yearRe);
        if (nyMatch && !year) year = nyMatch[0];
        const instOnly = nextRawTrimmed.replace(yearRe, '').replace(/^[,|–—\s-]+|[,|–—\s-]+$/g, '').trim();
        const degOnly = line.replace(yearRe, '').replace(/\b(?:Graduated|Graduation|Passed\s*Out|Batch)\s*:?\s*/gi, '').replace(/^[,|–—\s-]+|[,|–—\s-]+$/g, '').trim();
        eduList.push({
          id: 'edu-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          degree: this.cleanText(degOnly),
          institution: this.cleanText(instOnly),
          year: year,
          location: ''
        });
        i += 1;
        continue;
      }

      // Case B: Line i is Institution (possibly with Location) and Line i+1 is Degree (possibly with "Graduated: YYYY")
      if (!degreeKeywords.test(line) && i + 1 < rawLines.length && degreeKeywords.test(rawLines[i + 1])) {
        const nextLine = this.stripInlineDividers(rawLines[i + 1]);
        const nyMatch = nextLine.match(yearRe);
        if (nyMatch && !year) year = nyMatch[0];

        let degreeText = nextLine
          .replace(yearRe, '')
          .replace(/\b(?:Graduated|Graduation|Passed\s*Out|Batch)\s*:?\s*/gi, '')
          .replace(/[,|–—:\s]+$/, '')
          .trim();
        let location = '';
        let instText = line.trim();

        const instLocMatch = instText.match(/\s{2,}([A-Z][a-zA-Z]+,\s*[A-Z][a-zA-Z\s]+)$/);
        if (instLocMatch) {
          location = instLocMatch[1].trim();
          instText = instText.slice(0, instLocMatch.index).trim();
        }

        if (degreeText.includes('–') || degreeText.includes('—') || degreeText.includes('|')) {
          const parts = degreeText.split(/[|–—]/).map(p => p.trim()).filter(Boolean);
          degreeText = parts[0] || '';
          if (!location) location = parts.slice(1).join(', ');
        } else if (!location) {
          const locMatch = degreeText.match(/\b([A-Z][a-z]{2,}),\s*([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)$/);
          if (locMatch) {
            location = locMatch[0].trim();
            degreeText = degreeText.substring(0, locMatch.index).trim();
          }
        }

        eduList.push({
          id: 'edu-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          degree: this.cleanText(degreeText),
          institution: this.cleanText(instText),
          year: year,
          location: this.cleanText(location)
        });
        i += 1;
        continue;
      }

      let clean = line.replace(yearRe, '').replace(/\b(?:Graduated|Graduation|Passed\s*Out|Batch)\s*:?\s*/gi, '').replace(/[,|–—:\s]+$/, '').trim();
      let parts = clean.split(/[|–—]/).map(p => p.trim()).filter(Boolean);
      if (parts.length === 1 && clean.includes(':')) {
        const colonIdx = clean.indexOf(':');
        const left = clean.slice(0, colonIdx).trim();
        const right = clean.slice(colonIdx + 1).trim();
        if (left && right && !/^(?:cgpa|gpa|score|percentage|marks)\b/i.test(left) && /[a-zA-Z]{3,}/.test(right)) {
          parts = [left, right];
        }
      }

      eduList.push({
        id: 'edu-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
        degree: this.cleanText(parts[0] || line),
        institution: this.cleanText(parts.length > 1 ? parts[1] : ''),
        year: year,
        location: ''
      });
    }
    return eduList;
  }

  parseCertifications(rawLines) {
    const bulletPrefixRe = this.getBulletRegex(false);
    const bulletRe = this.getBulletRegex(true);
    // Unwrap wrapped prose inside unbulleted certification blocks as well as bulleted lines
    const mergedLines = [];
    for (const raw of rawLines) {
      const line = this.stripInlineDividers(raw);
      if (!line || !/[a-zA-Z0-9]/.test(line)) continue;
      const isB = bulletPrefixRe.test(line);
      if (!isB && mergedLines.length > 0) {
        const prev = mergedLines[mergedLines.length - 1];
        const prevIsB = bulletPrefixRe.test(prev);
        const prevEndsTerm = /[.!?]['"]?\s*$/.test(prev);
        const looksLikeSeparateItem = prevEndsTerm && /\s+[–\-:]\s+/.test(line) && /^[A-Z]/.test(line);
        if (!looksLikeSeparateItem && (!prevEndsTerm || /^[a-z]/.test(line) || !prevIsB)) {
          mergedLines[mergedLines.length - 1] = prev.endsWith('-') ? prev.slice(0, -1) + line : prev + ' ' + line;
          continue;
        }
      }
      mergedLines.push(line);
    }

    const lines = this.unwrapSectionLines(mergedLines);
    const certList = [];

    for (const line of lines) {
      if (!line.trim()) continue;
      let clean = this.cleanText(line.replace(bulletRe, '$1').trim());
      if (!clean || !/[a-zA-Z0-9]/.test(clean)) continue;
      if (clean.includes('–') || clean.includes(' - ')) {
        const parts = clean.split(/[–\-]/).map(p => p.trim());
        if (parts.length === 2 && parts[0].toLowerCase().includes(parts[1].toLowerCase())) {
          clean = parts[0];
        }
      }
      if (clean.length > 2) {
        certList.push(clean);
      }
    }
    return certList;
  }

  /**
   * AI Deep Parse using Google Gemini Flash via Netlify Serverless Function
   * @param {string} rawText Raw text of the resume
   * @param {Object} [options]
   * @param {string} [options.apiKey] Optional user-provided Gemini API key
   * @param {Array} [options.images] Optional base64 images for visual/scanned PDF parsing
   * @returns {Promise<Object>} ResuCraft-structured resume object
   */
  /**
   * Direct Client-Side Gemini Fallback (0 Netlify Function Credits Used)
   * Connects directly from the browser to Google Gemini API
   */
  /**
   * Renders up to maxPages pages of a PDF to compact JPEG base64 images for scanned/image PDF Vision AI fallback
   */
  async renderPDFPageImages(file, maxPages = 2, scale = 0.95, quality = 0.72) {
    if (!file || !file.name.toLowerCase().endsWith('.pdf')) return [];
    try {
      await this.ensurePdfJs();
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const images = [];
      const count = Math.min(pdf.numPages, maxPages);
      for (let p = 1; p <= count; p++) {
        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport }).promise;
        images.push({ mimeType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', quality) });
      }
      return images;
    } catch (e) {
      return [];
    }
  }

  /**
   * Returns compact visual image parts for any PDF (up to 4 pages) or image resume so multimodal AI sees exact layout.
   */
  async extractVisualParts(file) {
    if (!file || !file.name) return [];
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf')) {
      return this.renderPDFPageImages(file, 3, 1.05, 0.72);
    }
    if (/\.(?:png|jpe?g|webp)$/i.test(lower)) {
      const part = await this.readImageFileAsPart(file);
      return part ? [part] : [];
    }
    return [];
  }


  async fileAsBase64Part(file, mimeType) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return { mimeType, data: btoa(binary) };
  }

  async extractPdfLayout(file) {
    try {
      await this.ensurePdfJs();
      const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = [];
      for (let pageNum = 1; pageNum <= Math.min(pdf.numPages, 8); pageNum++) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const annotations = await page.getAnnotations().catch(() => []);
        const lines = new Map();
        for (const item of content.items || []) {
          const text = String(item.str || '').trim();
          if (!text) continue;
          const x = Math.round(item.transform?.[4] || 0);
          const y = Math.round(viewport.height - (item.transform?.[5] || 0));
          const fontSize = Math.round(Math.abs(item.transform?.[3] || item.height || 0) * 10) / 10;
          const key = `${Math.round(y / 4) * 4}`;
          if (!lines.has(key)) lines.set(key, []);
          lines.get(key).push({ text, x, y, width: Math.round(item.width || 0), fontSize, font: item.fontName || '' });
        }
        const blocks = Array.from(lines.values())
          .flatMap(parts => {
            parts.sort((a, b) => a.x - b.x);
            const groups = [];
            for (const part of parts) {
              const last = groups[groups.length - 1];
              const lastEnd = last ? Math.max(...last.map(p => p.x + p.width)) : 0;
              if (!last || part.x - lastEnd > 42) groups.push([part]);
              else last.push(part);
            }
            return groups.map(group => ({
              text: group.map(part => part.text).join(' ').replace(/\s+/g, ' ').trim(),
              x: Math.min(...group.map(part => part.x)),
              y: group[0].y,
              width: Math.max(...group.map(part => part.x + part.width)) - Math.min(...group.map(part => part.x)),
              fontSize: Math.max(...group.map(part => part.fontSize)),
              fonts: Array.from(new Set(group.map(part => part.font).filter(Boolean))).slice(0, 3)
            }));
          })
          .filter(block => block.text)
          .sort((a, b) => a.y - b.y || a.x - b.x)
          .slice(0, 180);
        const links = annotations.filter(a => a.url).map(a => a.url).slice(0, 30);
        pages.push({ page: pageNum, width: Math.round(viewport.width), height: Math.round(viewport.height), blocks, links });
      }
      return { type: 'pdf-layout', pageCount: pdf.numPages, pages };
    } catch (e) {
      return { type: 'pdf-layout', pageCount: 0, pages: [], warning: 'PDF layout extraction unavailable.' };
    }
  }

  async extractDocument(file) {
    const format = this.detectResumeFormat(file);
    const warnings = [];
    let text = '';
    let images = [];
    let document = null;
    let layout = { type: format, lines: [] };
    let structured = null;

    if (format === 'json') {
      text = await this.readTextFile(file);
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && (parsed.name || parsed.experience || parsed.skills)) {
          structured = this.normalizeGeminiOutput(parsed);
        }
      } catch (e) { warnings.push('JSON could not be parsed locally; GenAI will interpret the raw content.'); }
    } else if (format !== 'image') {
      text = await this.extractTextFromFile(file);
    }

    if (format === 'pdf') {
      layout = await this.extractPdfLayout(file);
      images = await this.renderPDFPageImages(file, 5, 1.05, 0.72);
      const hasStrongTextAndImages = String(text || '').trim().length >= 200 && images.length > 0;
      if (!hasStrongTextAndImages && file.size <= 2_200_000) {
        document = await this.fileAsBase64Part(file, 'application/pdf');
      } else if (hasStrongTextAndImages) {
        warnings.push('Original PDF omitted because extracted text plus rendered pages gave GenAI a cleaner layout bundle.');
      } else {
        warnings.push('Original PDF is large, so GenAI receives extracted text, layout blocks and rendered pages instead.');
      }
      if (layout.pageCount > 5) warnings.push(`Resume has ${layout.pageCount} pages; visual parsing covers the first 5 pages and text/layout covers up to 8 pages.`);
    } else if (format === 'image') {
      const part = await this.readImageFileAsPart(file, 1600, 0.82);
      if (part) images = [part];
      else warnings.push('This image format could not be decoded by the browser. Try PNG, JPG or WebP.');
      layout = { type: 'image', lines: [] };
    } else {
      layout = {
        type: `${format}-structure`,
        lines: String(text || '').split('\n').slice(0, 500).map((line, index) => ({
          index,
          text: line.slice(0, 500),
          kind: /^•\s/.test(line) ? 'bullet' : (/^[A-Z][A-Z &/]{3,}$/.test(line.trim()) ? 'heading' : 'text')
        }))
      };
    }

    return { format, fileName: file.name || '', text: text || '', images, document, layout, warnings, structured };
  }

  layoutToOrderedText(layout, fallbackText = '') {
    if (window.ResumeParserV3) return window.ResumeParserV3.layoutToOrderedText(layout, fallbackText);
    const pages = layout?.pages || [];
    if (!pages.length) return fallbackText;
    const ordered = [];
    for (const page of pages) {
      const blocks = [...(page.blocks || [])].filter(b => b.text).sort((a, b) => a.y - b.y || a.x - b.x);
      if (!blocks.length) continue;
      const width = page.width || 612;
      const header = blocks.filter(b => b.y < 95);
      const body = blocks.filter(b => b.y >= 95);
      const sidebar = body.filter(b => b.x < width * 0.38);
      const main = body.filter(b => b.x >= width * 0.38);
      const twoColumn = sidebar.length >= 4 && main.length >= 4;
      ordered.push(...header.map(b => b.text));
      if (twoColumn) {
        // Main narrative first, sidebar sections after: prevents row interleaving.
        ordered.push(...main.map(b => b.text), ...sidebar.map(b => b.text));
      } else {
        ordered.push(...body.map(b => b.text));
      }
      for (const link of page.links || []) ordered.push(link);
    }
    return ordered.join('\n') || fallbackText;
  }

  parseBundleLocally(bundle) {
    if (!bundle) return null;
    if (bundle.structured) return this.sanitizeParsedResume(bundle.structured, bundle.text || '');
    const ordered = this.layoutToOrderedText(bundle.layout, bundle.text || '');
    if (!ordered || ordered.trim().length < 20) return null;
    const labelled = this.extractLabelledFields(bundle.text || ordered);
    const v3 = window.ResumeParserV3;
    if (!v3) return this.sanitizeParsedResume(this.parseText(ordered), bundle.text || ordered);
    const source = bundle.text || ordered;
    const candidates = [v3.parseLayout(bundle.layout, source, labelled), v3.parseText(ordered, labelled), this.parseTextLegacy(ordered)]
      .map(c => c && v3.sanitize(c, source, labelled));
    return v3.selectCandidate(candidates, source);
  }

  sanitizeParsedResume(parsed, sourceText = '') {
    const v3 = window.ResumeParserV3;
    if (v3) return v3.sanitize(parsed, sourceText, this.extractLabelledFields(sourceText || ''));
    return this.sanitizeLegacy(parsed, sourceText);
  }

  sanitizeLegacy(parsed, sourceText = '') {
    if (!parsed) return parsed;
    const data = { ...parsed };
    const source = String(sourceText || '');
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const tokens = s => new Set(norm(s).split(/\s+/).filter(w => w.length >= 3));
    const overlap = (a, b) => {
      const A = tokens(a), B = tokens(b);
      if (!A.size || !B.size) return 0;
      let hit = 0; for (const w of A) if (B.has(w)) hit++;
      return hit / Math.min(A.size, B.size);
    };
    const dedupeStrings = list => {
      const out = [];
      for (const item of list || []) {
        const text = this.cleanText(String(item || ''));
        if (!text) continue;
        const n = norm(text);
        const idx = out.findIndex(x => {
          const xn = norm(x);
          return xn === n || (Math.min(xn.length, n.length) >= 8 && (xn.includes(n) || n.includes(xn))) || overlap(x, text) >= 0.88;
        });
        if (idx === -1) out.push(text);
        else if (text.length > out[idx].length && overlap(out[idx], text) >= 0.75) out[idx] = text;
      }
      return out;
    };

    if (/^(data\s*analyst|dataanalyst|business\s*analyst|software\s*engineer)$/i.test(data.name || '') || /\d{4}|@/.test(data.name || '')) {
      if (data.targetTitle && !/analyst|engineer|developer|manager/i.test(data.targetTitle)) { data.name = data.targetTitle; data.targetTitle = ''; }
      else data.name = '';
    }
    if (/^(present|current|india)$/i.test(data.location || '')) data.location = '';
    if (data.summary) {
      data.summary = this.cleanText(data.summary)
        .replace(/\b(?:contact|phone|email|address)\b\s*[:|-]?\s*/gi, ' ')
        .replace(/#\d+[^.]{0,90}\b\d{6}\b/g, ' ')
        .replace(/\s+/g, ' ').trim();
    }

    // Skills must be grounded in a skills section when one can be located.
    const skillSection = source.match(/(?:^|\n)\s*(?:technical\s+|core\s+|key\s+)?skills?\s*\n([\s\S]*?)(?=\n\s*(?:experience|education|projects?|certifications?|languages|summary)\b|$)/i)?.[1] || '';
    if (data.skills && typeof data.skills === 'object' && !Array.isArray(data.skills)) {
      const seen = new Set();
      for (const [cat, list] of Object.entries(data.skills)) {
        const cleanedSkills = dedupeStrings(list).filter(skill => {
          const key = norm(skill) || String(skill).toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          const categoryIsSkillSection = !/language|linux|operating|soft/i.test(cat);
          if (skillSection && categoryIsSkillSection && skill.length > 2 && !norm(skillSection).includes(key)) return false;
          return true;
        });
        if (cleanedSkills.length !== list.length || cleanedSkills.some((skill, i) => skill !== list[i])) data.skills[cat] = cleanedSkills;
        if (!data.skills[cat].length) delete data.skills[cat];
      }
    }

    // Experience: merge same company/title/period; drop bullet-less stubs.
    const expOut = [];
    for (const exp of data.experience || []) {
      const item = { ...exp, bullets: dedupeStrings(exp.bullets || []) };
      item.title = this.cleanText(String(item.title || '').replace(/\|\|.*$/, '').trim());
      item.company = this.cleanText(String(item.company || '').replace(/\|\|.*$/, '').trim());
      if (!item.company && /\|\|/.test(exp.title || '')) item.company = item.title;
      item.period = this.cleanText(String(item.period || '').replace(/(\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*)\s*\/\s*(\d{4})/i, '$1 $2'));
      const previous = expOut[expOut.length - 1];
      const isCompanyStub = !item.bullets.length && previous?.bullets?.length && (!previous.company || !previous.period) &&
        (/engineering|technologies|solutions|company|labs|systems|analytics/i.test(item.title || '') || item.company || item.period);
      if (isCompanyStub) {
        if (!previous.company) previous.company = item.company || item.title;
        if (!previous.period) previous.period = item.period;
        if (!previous.location && item.location) previous.location = item.location;
        continue;
      }
      const match = expOut.find(x =>
        (item.company && x.company && overlap(item.company, x.company) >= 0.6) ||
        (item.title && x.title && overlap(item.title, x.title) >= 0.75 && overlap(item.period, x.period) >= 0.5) ||
        overlap(`${item.title} ${item.company}`, `${x.title} ${x.company}`) >= 0.72
      );
      if (match) {
        if (!match.title || /engineering|technologies|solutions|company/i.test(match.title)) match.title = item.title || match.title;
        if (!match.company) match.company = item.company;
        if (!match.period || item.period?.length > match.period.length) match.period = item.period;
        match.bullets = dedupeStrings([...(match.bullets || []), ...item.bullets]);
      } else expOut.push(item);
    }
    data.experience = expOut.filter(exp => !/^(email|phone|contact|address|#\d+)/i.test(exp.title || '') && !/\b(?:cross|road|street|extension)\b/i.test(exp.title || '')).filter((exp, i, arr) =>
      exp.bullets?.length || !arr.some((x, j) => j !== i && x.bullets?.length && overlap(`${exp.title} ${exp.company}`, `${x.title} ${x.company}`) >= 0.45)
    );

    // Projects: dedupe bullets/fragments and remove non-project interest lines.
    const projectOut = [];
    for (const project of data.projects || []) {
      const item = this.normalizeProjectPeriod({ ...project, bullets: dedupeStrings(project.bullets || []).filter(b =>
        !/^(areas of interest|analyze large datasets|data analysis and exploration|statistical knowledge|creating dashboards)/i.test(b)
      ) });
      const dateName = this.projectPeriodOnly(item.name);
      if (dateName) {
        item.period = item.period || dateName;
        const prevProj = projectOut[projectOut.length - 1];
        if (prevProj) {
          if (!prevProj.period) prevProj.period = item.period;
          prevProj.bullets = dedupeStrings([...(prevProj.bullets || []), ...item.bullets]);
          continue;
        }
        item.name = 'Key Project';
      }
      const name = String(item.name || '').trim();
      if (!name || /^(areas of interest|certifications?|education)$/i.test(name) || /\bGPA\b|bootcamp|getting started|practical guide/i.test(name)) continue;
      const isFragment = /^(here|this|the dashboard|types such|analyze large|creating dashboards|data analysis and exploration|statistical knowledge)\b/i.test(name) || /\bwas used\.?$|\bwas$/.test(name);
      if (isFragment && projectOut.length) {
        if (!/^(analyze large|creating dashboards|data analysis and exploration|statistical knowledge)/i.test(name)) {
          projectOut[projectOut.length - 1].bullets = dedupeStrings([...projectOut[projectOut.length - 1].bullets, name, ...item.bullets]);
        }
        continue;
      }
      if (/^[a-z]/.test(name)) continue;
      projectOut.push(item);
    }
    data.projects = projectOut;

    // Education: drop coursework/GPA fragments that duplicate a degree entry.
    const eduOut = [];
    for (const edu of data.education || []) {
      const item = { ...edu };
      const label = `${item.degree || ''} ${item.institution || ''}`;
      if (/^(course\s*work|gpa|cgpa)/i.test(label.trim())) continue;
      const match = eduOut.find(x => overlap(label, `${x.degree} ${x.institution}`) >= 0.72);
      if (match) {
        if (!match.year && item.year) match.year = item.year;
        if ((item.degree || '').length > (match.degree || '').length) match.degree = item.degree;
        if ((item.institution || '').length > (match.institution || '').length) match.institution = item.institution;
      } else eduOut.push(item);
    }
    data.education = eduOut;

    // Certifications: strip issuer suffixes invented by AI when absent from source.
    data.certifications = dedupeStrings((data.certifications || []).map(cert => {
      let name = typeof cert === 'string' ? cert : (cert?.name || '');
      name = name.replace(/\s*-\s*(udemy(?:\/online)?|online|coursera|linkedin learning)\s*(?:-\s*\d{4})?$/i, (m, issuer) =>
        norm(source).includes(norm(issuer)) ? m : '');
      return name;
    }));

    const labelled = this.extractLabelledFields(source);
    for (const key of ['name', 'email', 'phone', 'location', 'linkedin', 'github', 'portfolio']) {
      if (labelled[key]) data[key] = labelled[key];
    }
    if (!data.location) {
      const city = source.match(/\b(Bengaluru|Bangalore|Mumbai|Delhi|Hyderabad|Chennai|Pune|Kolkata|Ahmedabad|Jaipur|Kochi|Coimbatore)\b/i)?.[1];
      if (city) data.location = city;
    }
    return data;
  }

  assessParseQuality(parsed, sourceText = '') {
    const issues = [];
    let score = 0;
    const data = parsed || {};
    const source = String(sourceText || '');
    if (data.name && !/^(resume|profile|contact|candidate|data\s*analyst|dataanalyst|software\s*engineer|business\s*analyst)$/i.test(data.name) && !/\d{4}|@/.test(data.name)) score += 15; else issues.push('Candidate name is missing or looks like a heading/title.');
    const sourceEmail = (source.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [])[0];
    if (!sourceEmail || String(data.email || '').toLowerCase() === sourceEmail.toLowerCase()) score += 10; else issues.push('Email in source was not preserved.');
    if ((data.experience || []).length && (data.experience || []).length <= 12) score += 20;
    else if ((data.experience || []).length > 12) issues.push(`Experience was over-split into ${(data.experience || []).length} entries.`);
    else issues.push('No experience entries were extracted.');
    const bullets = (data.experience || []).reduce((sum, exp) => sum + (exp.bullets || []).length, 0)
      + (data.projects || []).reduce((sum, project) => sum + (project.bullets || []).length, 0);
    if (bullets >= 3) score += 20; else if (bullets > 0) { score += 10; issues.push('Very few bullets were extracted.'); } else issues.push('No accomplishment bullets were extracted.');
    const skillCount = Array.isArray(data.skills) ? data.skills.length : Object.values(data.skills || {}).flat().length;
    if (skillCount >= 5) score += 15; else if (skillCount > 0) { score += 8; issues.push('Skill extraction looks incomplete.'); } else issues.push('No skills were extracted.');
    if ((data.education || []).length || !/education|degree|university|college|b\.?tech|bachelor|master/i.test(source)) score += 10;
    else issues.push('Education appears in the source but was not extracted.');
    if (/\b(?:contact|phone|email|address)\b/i.test(data.summary || '')) { score -= 10; issues.push('Summary is polluted with contact labels/address.'); }
    if (/certification/i.test(source) && !(data.certifications || []).length) { score -= 10; issues.push('Certifications appear in the source but were not extracted.'); }
    if (/academic project|key projects|projects/i.test(source) && !(data.projects || []).length) { score -= 10; issues.push('Projects appear in the source but were not extracted.'); }
    if ((data.experience || []).some(exp => String(exp.title || '').length > 80 || /\bwait:|let's stick|title is\b/i.test(exp.title || ''))) { score -= 15; issues.push('Experience title contains reasoning or merged role text.'); }
    const sourceYears = Array.from(new Set(source.match(/\b(?:19|20)\d{2}\b/g) || []));
    const parsedText = JSON.stringify(data);
    const preservedYears = sourceYears.filter(year => parsedText.includes(year)).length;
    if (!sourceYears.length || preservedYears / sourceYears.length >= 0.7) score += 10;
    else issues.push('Several dates from the source were not preserved.');
    return { score: Math.max(0, Math.min(100, score)), issues, bullets, skillCount };
  }

  async parseFileWithGenAI(file, options = {}) {
    const bundle = await this.extractDocument(file);
    if (bundle.structured && options.preferStructuredJson !== false) {
      return { parsed: bundle.structured, bundle, quality: this.assessParseQuality(bundle.structured, bundle.text), repaired: false };
    }
    const localParsed = this.parseBundleLocally(bundle);
    let aiMeta = null;
    let parsed = await this.parseWithGemini(bundle.text || '', {
      images: bundle.images,
      document: bundle.document,
      layout: bundle.layout,
      format: bundle.format,
      warnings: bundle.warnings,
      apiKey: options.apiKey
    });
    aiMeta = parsed._parseMeta || null;
    if (localParsed) parsed = this.reconcileWithFallback(parsed, localParsed, bundle.text || '');
    let quality = this.assessParseQuality(parsed, bundle.text);
    let repaired = false;
    if (quality.score < 85 && (bundle.text || bundle.images.length || bundle.document)) {
      try {
        const repairedParsed = await this.parseWithGemini(bundle.text || '', {
          images: bundle.images,
          document: bundle.document,
          layout: bundle.layout,
          format: bundle.format,
          warnings: bundle.warnings,
          apiKey: options.apiKey,
          repairContext: { previous: parsed, issues: quality.issues }
        });
        const candidate = localParsed ? this.reconcileWithFallback(repairedParsed, localParsed, bundle.text || '') : repairedParsed;
        if (repairedParsed._parseMeta) candidate._parseMeta = repairedParsed._parseMeta;
        const candidateQuality = this.assessParseQuality(candidate, bundle.text);
        if (candidateQuality.score >= quality.score) {
          parsed = candidate;
          quality = candidateQuality;
          repaired = true;
        }
      } catch (e) { /* Keep first parse if repair is unavailable. */ }
    }
    parsed = this.sanitizeParsedResume(parsed, bundle.text || '');
    quality = this.assessParseQuality(parsed, bundle.text);
    parsed._parseMeta = {
      ...(aiMeta || {}),
      ...(parsed._parseMeta || {}),
      sourceFormat: bundle.format,
      layoutType: bundle.layout?.type || bundle.format,
      qualityScore: quality.score,
      qualityIssues: quality.issues,
      repaired,
      warnings: bundle.warnings
    };
    return { parsed, bundle, quality, repaired };
  }


  resumeResponseSchema() {
    const string = { type: 'STRING' };
    const stringArray = { type: 'ARRAY', items: string };
    return {
      type: 'OBJECT',
      properties: {
        name: string, targetTitle: string, email: string, phone: string, location: string,
        linkedin: string, github: string, portfolio: string, summary: string,
        skills: { type: 'OBJECT', properties: { 'Technical Skills': stringArray, 'Tools & Platforms': stringArray, 'Domain Expertise': stringArray, 'Core Competencies': stringArray, 'Soft Skills': stringArray, Languages: stringArray } },
        experience: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
          title: string, company: string, location: string, period: string, bullets: stringArray
        } } },
        projects: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
          name: string, role: string, period: string, link: string, tech: string, techStack: string, description: string, bullets: stringArray
        } } },
        education: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
          degree: string, institution: string, location: string, year: string
        } } },
        certifications: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
          name: string, issuer: string, year: string
        } } },
        parseMeta: { type: 'OBJECT', properties: {
          layoutType: string, confidence: { type: 'NUMBER' }, warnings: stringArray, uncertainFields: stringArray
        } }
      },
      required: ['name', 'skills', 'experience', 'projects', 'education', 'certifications']
    };
  }

  async parseDirectWithGemini(rawText, apiKey, images = [], options = {}) {
    const route = this.aiModelRoute('parse');
    const modelUrls = route.chain;

    const systemPrompt = `You are an expert ATS Resume Parsing Engine. Extract 100% of information from the provided raw resume across ALL pages into a strictly structured JSON object.
Rules:
0. STRICT ZERO-TRIMMING: NEVER summarize, shorten, paraphrase, condense, or omit ANY bullet, job role, project, skill, certification, award, or education entry across any page. Copy every bullet and full date range (e.g. "2018 - 2022") verbatim.
1. Fix OCR, kerning, and line-wrapping errors.
2. STRICT GROUNDING: Extract ONLY facts, metrics, job titles, companies, skills, projects, certifications, and education explicitly stated in the resume. NEVER invent or hallucinate information.
3. Extract all experiences with exact job title, company name, location, and dates.
4. Every bullet must be a clean, complete individual statement verbatim from the resume.
5. Group explicitly stated skills into clean Title Case category arrays (e.g., "Technical Skills", "Tools & Platforms", "Soft Skills", "Languages", never raw lowercase keys like "technical") without inventing tools or dropping skills.
6. Extract ALL projects (name, role, period/date, link, tech, all bullets; a project date goes in period, never in role or name), ALL education entries (degrees, PUC/12th, high school, CGPA/percentage, full year range; omit location if already inside institution), and ALL certifications/awards.
7. LAYOUT AWARENESS: Read 2-column/sidebar/Canva/table sections independently. NEVER merge Skills, Key Skills, Profile, Languages, Contact, Certifications, or Education text into an experience or project bullet. The name is the person's name, never "CONTACT", "PROFILE", or "RESUME".
Create one experience entry per employer/role, never one per line or sentence; split accomplishment paragraphs into faithful bullets and do not leave bullets empty when accomplishment text exists. The candidate name and target title are different fields; never put a job title such as Data Analyst in name. Sidebar Education and Certification sections must be extracted even when extracted-text order interleaves columns. Never include reasoning, alternatives or self-correction text in any field. Use the supplied layout blocks and visual/document evidence to resolve columns, sidebars, tables, headers/footers, icons, skill bars, timelines and reading order. Include parseMeta with layoutType, confidence (0-1), warnings and uncertainFields. Output ONLY a raw JSON object with keys: name, targetTitle, email, phone, location, linkedin, github, portfolio, summary, skills (object of Title Case category arrays), experience (array of objects with title, company, location, period, bullets), projects (array with name, role, period, link, tech, bullets), education (array with degree, institution, location, year), certifications (array of strings or {name, issuer, year}), parseMeta ({layoutType, confidence, warnings, uncertainFields}).`;

    const parts = [
      { text: systemPrompt },
      { text: `Source format: ${options.format || 'unknown'}\nWarnings: ${JSON.stringify(options.warnings || [])}\n\nResume content to parse:\n\n${rawText || ''}` }
    ];
    if (options.layout) parts.push({ text: `LAYOUT EVIDENCE (coordinates/structure; use for reading order, do not copy metadata into resume fields):\n${JSON.stringify(options.layout).slice(0, 60000)}` });
    if (options.repairContext) parts.push({ text: `REPAIR PASS: The previous parse had these quality issues: ${JSON.stringify(options.repairContext.issues || [])}. Re-read the source and return a complete corrected resume, preserving every correct field and fixing omissions. Previous parse:\n${JSON.stringify(options.repairContext.previous || {}).slice(0, 60000)}` });
    if (options.document && options.document.data) {
      parts.push({ inline_data: { mime_type: options.document.mimeType || 'application/pdf', data: options.document.data.replace(/^data:[^;]+;base64,/, '') } });
    }

    if (Array.isArray(images) && images.length > 0) {
      for (const img of images.slice(0, 5)) {
        if (img && img.data && img.mimeType) {
          parts.push({
            inline_data: {
              mime_type: img.mimeType,
              data: img.data.replace(/^data:[^;]+;base64,/, '')
            }
          });
        }
      }
    }

    const startedAt = Date.now();
    const TOTAL_BUDGET_MS = 115000;
    const postDirect = async (endpointObj, thinkingLevel) => {
      const genConfig = {
        responseMimeType: 'application/json',
        responseSchema: this.resumeResponseSchema(),
        temperature: 0.1,
        // Thinking + structured output both need room.
        maxOutputTokens: 32768
      };
      if (thinkingLevel && thinkingLevel !== 'DEFAULT') {
        genConfig.thinkingConfig = { thinkingLevel };
      }
      const opts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: genConfig })
      };
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
        opts.signal = AbortSignal.timeout(Math.max(4000, Math.min(110000, remaining)));
      }
      return fetch(endpointObj.url, opts);
    };

    let resp = null;
    let lastErrMsg = '';
    let usedModel = route.primaryModel;
    let usedThinkingLevel = route.primaryThinking;
    let fallbackReason = null;
    const attempts = [];
    for (const endpointObj of modelUrls) {
      if (Date.now() - startedAt > TOTAL_BUDGET_MS - 4000) break;
      const t0 = Date.now();
      try {
        let thinkingLevel = endpointObj.thinkingLevel;
        let r = await postDirect(endpointObj, thinkingLevel);
        if (!r.ok && r.status === 400) {
          const errBody = await r.clone().json().catch(() => ({}));
          const msg = errBody?.error?.message || `HTTP ${r.status}`;
          if (/thinking/i.test(msg)) {
            thinkingLevel = 'DEFAULT';
            r = await postDirect(endpointObj, thinkingLevel);
          }
        }
        attempts.push({ model: endpointObj.model, thinkingLevel, status: r.status, ms: Date.now() - t0 });
        if (r.ok) {
          resp = r;
          usedModel = endpointObj.model;
          usedThinkingLevel = thinkingLevel;
          if (usedModel !== route.primaryModel && !fallbackReason) {
            fallbackReason = `${route.primaryModel} unavailable or quota-limited`;
          }
          break;
        }
        const errBody = await r.json().catch(() => ({}));
        lastErrMsg = errBody?.error?.message || `HTTP ${r.status}`;
        // Auth/malformed errors surface; only quota/unavailable may downgrade.
        if (![404, 408, 429, 500, 502, 503, 504].includes(r.status)) break;
        if (!fallbackReason) fallbackReason = `${endpointObj.model} returned HTTP ${r.status}: ${lastErrMsg.slice(0, 120)}`;
      } catch (err) {
        lastErrMsg = err.message || String(err);
        attempts.push({ model: endpointObj.model, thinkingLevel: endpointObj.thinkingLevel, status: 'ERR', ms: Date.now() - t0, err: lastErrMsg.slice(0, 140) });
        if (!fallbackReason) fallbackReason = `${endpointObj.model} request failed: ${lastErrMsg.slice(0, 120)}`;
        if (Date.now() - startedAt > TOTAL_BUDGET_MS - 4000) break;
      }
    }

    if (!resp) {
      throw new Error(lastErrMsg || 'All Gemini model endpoints failed.');
    }

    const jsonResp = await resp.json();
    const textOutput = jsonResp?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    let parsedObj;
    try {
      parsedObj = JSON.parse(textOutput);
    } catch (e) {
      const cleaned = textOutput.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
      parsedObj = JSON.parse(cleaned);
    }

    const normalized = this.normalizeGeminiOutput(parsedObj);
    normalized._parseMeta = {
      ...(normalized._parseMeta || {}),
      usedModel,
      thinkingLevel: usedThinkingLevel,
      fallbackReason,
      attempts
    };
    return normalized;
  }

  /**
   * AI Deep Parse: Gemini 4 Carbon HIGH via server, or direct-browser Carbon
   * HIGH when the user supplied their own (paid) key.
   */
  async parseWithGemini(rawText, options = {}) {
    const hasImages = Array.isArray(options.images) && options.images.length > 0;
    if ((!rawText || rawText.trim().length < 15) && !hasImages) {
      throw new Error('Resume content is too short for AI parsing.');
    }

    this.assertAiConsent();
    const apiKey = options.apiKey || this.getStoredGeminiKey();

    // Direct Client-Side First: If user entered an API key, call Gemini directly (0 Netlify credits used!)
    if (apiKey) {
      try {
        return await this.parseDirectWithGemini(rawText, apiKey, options.images, options);
      } catch (directErr) {
        console.warn('Direct client Gemini call failed, attempting serverless fallback:', directErr);
      }
    }

    let imgs = Array.isArray(options.images) ? options.images : [];
    let payload = {
      text: rawText,
      images: imgs,
      document: options.document || null,
      layout: options.layout || null,
      format: options.format || 'unknown',
      warnings: options.warnings || [],
      repairContext: options.repairContext || null
    };
    // Guard against Vercel serverless 4.5MB body limit on multi-page visual payloads
    while ((imgs.length > 0 || payload.document) && JSON.stringify(payload).length > 3400000) {
      if (payload.document && JSON.stringify(payload).length > 3400000) payload.document = null;
      if (imgs.length === 1 && rawText && rawText.trim().length >= 200) {
        imgs = [];
      } else if (imgs.length > 1) {
        imgs = imgs.slice(0, imgs.length - 1);
      } else {
        break;
      }
      payload = { ...payload, images: imgs };
    }

    const headers = {
      'Content-Type': 'application/json'
    };
    if (apiKey) {
      headers['x-gemini-key'] = apiKey;
    }

    const fetchParseEndpoint = (url) => {
      const opts = { method: 'POST', headers, body: JSON.stringify(payload) };
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        // Carbon HIGH is deliberate; allow the full quality budget.
        opts.signal = AbortSignal.timeout(125000);
      }
      return fetch(url, opts);
    };
    let response;
    try {
      response = await fetchParseEndpoint('/api/parse-resume');
      if (response.status === 404) {
        response = await fetchParseEndpoint('/.netlify/functions/parse-resume');
      }
    } catch (netErr) {
      // Fallback to Netlify function endpoint if /api/parse-resume failed on network
      try {
        response = await fetchParseEndpoint('/.netlify/functions/parse-resume');
      } catch (err2) {
        if (apiKey) {
          return await this.parseDirectWithGemini(rawText, apiKey, options.images, options);
        }
        throw new Error('Network error reaching resume parsing service. Please check your internet connection.');
      }
    }

    // If Netlify credit limit is reached (402 Payment Required or 429)
    if (response.status === 402 || response.status === 429) {
      if (apiKey) {
        return await this.parseDirectWithGemini(rawText, apiKey, options.images, options);
      }
      const customErr = new Error('AI quota or hosting limit reached. Carbon/Neon quality models require a paid Gemini key; enter your own paid key, or pin the server to Gemini Helium for its free tier.');
      customErr.code = 'NO_API_KEY';
      throw customErr;
    }

    const result = await response.json().catch(() => ({}));

    if (!response.ok || !result.success) {
      if (result.error === 'NO_API_KEY') {
        const customErr = new Error(result.message || 'Gemini API key is required.');
        customErr.code = 'NO_API_KEY';
        throw customErr;
      }
      if (apiKey) {
        return await this.parseDirectWithGemini(rawText, apiKey, options.images, options);
      }
      throw new Error(result.message || `AI parsing failed (HTTP ${response.status}).`);
    }

    const data = result.data;
    if (!data || typeof data !== 'object') {
      throw new Error('AI returned an invalid response structure.');
    }

    // Sanitize and ensure full ResuCraft schema compliance, preserving the
    // actual model/thinking/fallback metadata returned by the server.
    const normalized = this.normalizeGeminiOutput(data);
    normalized._parseMeta = {
      ...(normalized._parseMeta || {}),
      usedModel: result.usedModel || result.model || null,
      thinkingLevel: result.thinkingLevel || null,
      fallbackReason: result.fallbackReason || null,
      attempts: Array.isArray(result.attempts) ? result.attempts : []
    };
    return normalized;
  }

  /**
   * Shared POST to the serverless Gemini endpoint (Vercel /api first, Netlify fallback), with timeout.
   */
  async postAI(payload, timeoutMs = 95000) {
    this.assertAiConsent();
    const apiKey = this.getStoredGeminiKey();
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers['x-gemini-key'] = apiKey;
    const body = JSON.stringify(payload);
    const withTimeout = (url) => {
      const opts = { method: 'POST', headers, body };
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        opts.signal = AbortSignal.timeout(timeoutMs);
      }
      return fetch(url, opts);
    };
    let res;
    try {
      res = await withTimeout('/api/parse-resume');
      if (res.status === 404) res = await withTimeout('/.netlify/functions/parse-resume');
    } catch (e) {
      res = await withTimeout('/.netlify/functions/parse-resume');
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success || !json.data) {
      const err = new Error(json.message || `AI request failed (HTTP ${res.status})`);
      err.usedModel = json.usedModel || null;
      err.thinkingLevel = json.thinkingLevel || null;
      err.fallbackReason = json.fallbackReason || null;
      throw err;
    }
    if (json.data && typeof json.data === 'object') {
      json.data._aiMeta = {
        usedModel: json.usedModel || json.model || null,
        thinkingLevel: json.thinkingLevel || null,
        fallbackReason: json.fallbackReason || null,
        attempts: Array.isArray(json.attempts) ? json.attempts : []
      };
    }
    return json.data;
  }

  /**
   * AI JD analysis: returns clean ATS keywords [{term, importance, category, aliases}] or throws.
   */
  async analyzeJDWithAI(jdText) {
    const data = await this.postAI({ mode: 'jd', jdText: String(jdText || '') }, 95000);
    const list = Array.isArray(data.keywords) ? data.keywords : [];
    const seen = new Set();
    const out = [];
    for (const k of list) {
      const term = String((k && k.term) || '').replace(/\s+/g, ' ').trim();
      const low = term.toLowerCase();
      if (!term || term.length > 40 || term.split(' ').length > 5 || seen.has(low)) continue;
      seen.add(low);
      const aliases = Array.from(new Set([low, ...(Array.isArray(k.aliases) ? k.aliases : [])
        .map(a => String(a || '').toLowerCase().trim())
        .filter(a => a.length >= 1 && a.length <= 40)]));
      out.push({
        term,
        importance: ['must', 'high', 'nice'].includes(k.importance) ? k.importance : 'high',
        category: String(k.category || 'Core Competencies').trim(),
        aliases
      });
    }
    if (out.length === 0) throw new Error('AI returned no JD keywords');
    return out.slice(0, 15);
  }

  /**
   * AI truthful full tailoring: summary + evidenced skills + bullet edits + gaps.
   */
  async tailorWithAI(resumeData, missingKeywords, jdText) {
    const r = resumeData || {};
    const compact = {
      targetTitle: r.targetTitle || '',
      summary: r.summary || '',
      skills: r.skills || {},
      experience: (r.experience || []).map((e, expIdx) => ({
        expIdx,
        title: e.title || '',
        company: e.company || '',
        period: e.period || '',
        bullets: (e.bullets || []).map((text, bIdx) => ({ bIdx, text }))
      })),
      projects: (r.projects || []).map(p => ({ name: p.name || '', role: p.role || '', period: p.period || '', tech: p.tech || '', bullets: p.bullets || [] })),
      certifications: r.certifications || []
    };
    return this.postAI({
      mode: 'tailor_full',
      resume: compact,
      missingKeywords: (missingKeywords || []).map(k => (typeof k === 'string' ? k : k.term)).filter(Boolean),
      jdText: String(jdText || '')
    }, 95000);
  }

  /**
   * AI correction chat: free-form instruction -> validated operations.
   * Consent-gated via postAI/assertAiConsent. The model never returns a
   * whole resume; the app validates/applies operations locally.
   */
  async chatWithAI(message, resumeData, history, context) {
    this.assertAiConsent();
    const r = resumeData || {};
    const compact = {
      name: r.name || '', targetTitle: r.targetTitle || '', location: r.location || '',
      email: r.email || '', phone: r.phone || '', linkedin: r.linkedin || '',
      github: r.github || '', portfolio: r.portfolio || '', summary: r.summary || '',
      skills: r.skills || {},
      experience: (r.experience || []).map(e => ({
        title: e.title || '', company: e.company || '', location: e.location || '',
        period: e.period || '', bullets: (e.bullets || []).slice(0, 12)
      })),
      projects: (r.projects || []).map(p => ({
        name: p.name || '', role: p.role || '', period: p.period || '', tech: p.tech || '', link: p.link || '',
        bullets: (p.bullets || []).slice(0, 8)
      })),
      education: (r.education || []).map(e => ({
        degree: e.degree || '', institution: e.institution || '', year: e.year || ''
      })),
      certifications: (r.certifications || []).map(c =>
        typeof c === 'string' ? c : [c && c.name, c && c.issuer, c && c.year].filter(Boolean).join(' — '))
    };
    const data = await this.postAI({
      mode: 'chat',
      message: String(message || '').slice(0, 2000),
      resume: compact,
      history: (Array.isArray(history) ? history : []).slice(-8)
        .map(t => ({ role: t.role === 'user' ? 'user' : 'assistant', content: String(t.content || '').slice(0, 2000) })),
      context: context && typeof context === 'object'
        ? { lastField: context.lastField || null, lastChange: context.lastChange || null }
        : null
    }, 95000);
    if (!data || typeof data !== 'object') throw new Error('AI chat returned an invalid response.');
    return {
      reply: typeof data.reply === 'string' ? data.reply.slice(0, 2000) : '',
      question: typeof data.question === 'string' ? data.question.slice(0, 1000) : '',
      operations: Array.isArray(data.operations) ? data.operations.slice(0, 20) : [],
      _aiMeta: data._aiMeta || null
    };
  }

  formatSkillCategoryName(rawKey) {
    const k = String(rawKey || '').trim();
    if (!k) return 'Technical Skills';
    const low = k.toLowerCase().replace(/[\s_-]+/g, ' ').trim();
    const map = {
      'technical': 'Technical Skills',
      'technical skills': 'Technical Skills',
      'tech': 'Technical Skills',
      'tools': 'Tools & Platforms',
      'tools & platforms': 'Tools & Platforms',
      'tools and platforms': 'Tools & Platforms',
      'soft': 'Soft Skills',
      'soft skills': 'Soft Skills',
      'domain': 'Domain Expertise',
      'domain expertise': 'Domain Expertise',
      'domain knowledge': 'Domain Knowledge',
      'languages': 'Languages',
      'programming': 'Programming Languages',
      'programming languages': 'Programming Languages',
      'frameworks': 'Frameworks & Libraries',
      'frameworks & libraries': 'Frameworks & Libraries',
      'libraries': 'Frameworks & Libraries',
      'databases': 'Databases',
      'cloud': 'Cloud & DevOps',
      'devops': 'DevOps',
      'methodologies': 'Methodologies'
    };
    if (map[low]) return map[low];
    if (/[A-Z]/.test(k) && !/^[a-z]/.test(k)) return k;
    const ACRONYMS = new Set(['ai', 'ml', 'dl', 'nlp', 'sql', 'bi', 'ui', 'ux', 'api', 'aws', 'gcp', 'os', 'ci', 'cd', 'etl', 'it']);
    return k.replace(/[_-]+/g, ' ').split(/\s+/).map(w => ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  dedupeLocationAgainstEntity(entity, rawLocation) {
    const ent = String(entity || '').trim();
    const loc = String(rawLocation || '').trim();
    if (!loc) return '';
    if (!ent) return loc;
    const entLow = ent.toLowerCase();
    const parts = loc.split(',').map(p => p.trim()).filter(Boolean);
    const remaining = parts.filter(part => {
      const pLow = part.toLowerCase();
      if (!pLow || entLow === pLow) return false;
      const esc = pLow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return !(new RegExp(`(?:^|[^a-z0-9])${esc}(?:$|[^a-z0-9])`, 'i')).test(entLow);
    });
    return remaining.join(', ');
  }

  normalizeGeminiOutput(d) {
    const rawSkills = d.skills || {};
    const skills = {};
    if (Array.isArray(rawSkills)) {
      const cleaned = rawSkills.map(s => this.cleanText(String(s))).filter(s => s && /[a-zA-Z0-9]/.test(s));
      if (cleaned.length > 0) skills['Technical Skills'] = Array.from(new Set(cleaned));
    } else if (rawSkills && typeof rawSkills === 'object') {
      for (const [k, v] of Object.entries(rawSkills)) {
        if (!Array.isArray(v)) continue;
        const cleaned = v.map(s => this.cleanText(String(s))).filter(s => s && /[a-zA-Z0-9]/.test(s));
        const seenSkills = new Set(Object.values(skills).flat().map(x => x.toLowerCase()));
        const uniqueCleaned = cleaned.filter(x => !seenSkills.has(x.toLowerCase()));
        if (cleaned.length > 0) {
          const label = this.formatSkillCategoryName(k);
          skills[label] = Array.from(new Set([...(skills[label] || []), ...uniqueCleaned]));
        }
      }
    }
    const cleanSocialPath = (u) => (u || '').trim().replace(/\/+$/, '');
    const cleanOpt = (v) => {
      const s = String(v || '').trim();
      return /^(?:not\s+specified|n\/a|na|none|null|undefined|unknown|-+|—+)$/i.test(s) ? '' : s;
    };
    return {
      name: cleanOpt(d.name) || 'Candidate',
      targetTitle: cleanOpt(d.targetTitle) || 'Professional',
      email: cleanOpt(d.email),
      phone: cleanOpt(d.phone),
      location: cleanOpt(d.location),
      linkedin: cleanSocialPath(cleanOpt(d.linkedin)),
      github: cleanSocialPath(cleanOpt(d.github)),
      portfolio: cleanOpt(d.portfolio),
      summary: cleanOpt(d.summary),
      skills,
      experience: Array.isArray(d.experience) ? d.experience.filter(exp => exp && (exp.title || exp.company || (exp.bullets || []).length)).slice(0, 30).map((exp, idx) => {
        const company = cleanOpt(exp.company);
        return {
          id: 'exp-ai-' + Date.now() + '-' + idx,
          title: cleanOpt(String(exp.title || '').replace(/^.*\bTitle is\s*/i, '').split(/\s+-\s+wait:/i)[0]).slice(0, 90),
          company,
          location: this.dedupeLocationAgainstEntity(company, cleanOpt(exp.location)),
          period: cleanOpt(exp.period),
          bullets: Array.isArray(exp.bullets) ? exp.bullets.map(b => this.cleanText(String(b))).filter(b => b.length > 3) : []
        };
      }) : [],
      projects: Array.isArray(d.projects) ? d.projects.map((proj, idx) => this.normalizeProjectPeriod({
        id: 'proj-ai-' + Date.now() + '-' + idx,
        name: cleanOpt(proj.name),
        role: cleanOpt(proj.role),
        period: cleanOpt(proj.period || proj.date || proj.duration),
        link: cleanOpt(proj.link),
        tech: cleanOpt(proj.tech || proj.techStack),
        description: cleanOpt(proj.description),
        bullets: Array.isArray(proj.bullets) ? proj.bullets.map(b => this.cleanText(String(b))).filter(b => b.length > 3) : []
      })) : [],
      education: Array.isArray(d.education) ? d.education.map((edu, idx) => {
        const institution = (edu.institution || edu.school || '').trim();
        return {
          id: 'edu-ai-' + Date.now() + '-' + idx,
          degree: (edu.degree || '').trim(),
          institution,
          location: this.dedupeLocationAgainstEntity(institution, edu.location),
          year: (edu.year || '').trim()
        };
      }) : [],
      certifications: Array.isArray(d.certifications) ? d.certifications.map(c => {
        if (typeof c === 'string') return this.cleanText(c);
        if (c && typeof c === 'object') {
          return this.cleanText([c.name, c.issuer, c.year].filter(Boolean).join(' - '));
        }
        return '';
      }).filter(Boolean) : [],
      _parseMeta: (d.parseMeta && typeof d.parseMeta === 'object') ? d.parseMeta : (d._parseMeta || null)
    };
  }

  /**
   * Anti-trimming lossless reconciliation: merges multimodal AI output with complete local X-Y Cut parse
   * so partial AI truncation NEVER drops roles, bullets, projects, degrees, certifications, skills, or URLs.
   */
  reconcileWithFallback(aiParsed, localParsed, sourceText = '') {
    if (!aiParsed) return localParsed;
    if (!localParsed) return aiParsed;
    const v3 = window.ResumeParserV3;
    if (v3) {
      const source = sourceText || JSON.stringify(localParsed);
      const labelled = this.extractLabelledFields(source);
      const merged = this.reconcileLegacy(v3.sanitize(aiParsed, source, labelled), v3.sanitize(localParsed, source, labelled));
      const weighted = [
        { data: v3.sanitize(aiParsed, source, labelled), prior: 10 },
        { data: v3.sanitize(merged, source, labelled), prior: 16 },
        { data: v3.sanitize(localParsed, source, labelled), prior: 0 }
      ];
      return weighted.map(c => ({ ...c, score: v3.scoreCandidate(c.data, source) + c.prior })).sort((a, b) => b.score - a.score)[0].data;
    }
    return this.reconcileLegacy(aiParsed, localParsed);
  }

  reconcileLegacy(aiParsed, localParsed) {
    if (!aiParsed) return localParsed;
    if (!localParsed) return aiParsed;
    const merged = { ...aiParsed };

    const tokSet = (s) => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 2));
    const overlapRatio = (a, b) => {
      const sa = tokSet(a);
      const sb = tokSet(b);
      if (sa.size === 0 || sb.size === 0) return 0;
      let hit = 0;
      for (const w of sa) if (sb.has(w)) hit++;
      return hit / Math.min(sa.size, sb.size);
    };

    for (const k of ['email', 'phone', 'linkedin', 'github', 'portfolio', 'location']) {
      if (!merged[k] && localParsed[k]) merged[k] = localParsed[k];
    }

    // Quality gate: never let heuristic-parser junk (section blobs, merged sidebars, headers) leak into AI output
    const looksLikeCleanItem = (s, maxLen = 420) => {
      const t = String(s || '').trim();
      if (t.length < 4 || t.length > maxLen) return false;
      if (/\b(?:[A-Z]\s){3,}[A-Z]\b/.test(t)) return false; // spaced-letter headings like "K E Y S K I L L S"
      if (/(?:^|\s)(?:KEY SKILLS|SKILLS|EDUCATION|PROJECTS|EXPERIENCE|CERTIFICATIONS|LANGUAGES|PROFILE|CONTACT|DECLARATION|INTERNSHIPS|ACHIEVEMENTS)(?:\s|:|$)/.test(t)) return false;
      if (/-{6,}|_{6,}|={6,}/.test(t)) return false;
      return true;
    };
    localParsed = {
      ...localParsed,
      experience: (localParsed.experience || [])
        .map(e => ({ ...e, bullets: (e.bullets || []).filter(b => looksLikeCleanItem(b)) }))
        .filter(e => e.title && looksLikeCleanItem(e.title, 90) && looksLikeCleanItem(e.company || e.title, 120)),
      projects: (localParsed.projects || [])
        .map(p => ({ ...p, bullets: (p.bullets || []).filter(b => looksLikeCleanItem(b)) }))
        .filter(p => p.name && looksLikeCleanItem(p.name, 140)),
      education: (localParsed.education || []).filter(ed => looksLikeCleanItem(`${ed.degree || ''} ${ed.institution || ''}`, 220)),
      certifications: (localParsed.certifications || []).filter(c => looksLikeCleanItem(typeof c === 'string' ? c : (c && c.name), 260)),
      summary: looksLikeCleanItem(localParsed.summary, 1400) ? localParsed.summary : ''
    };
    if (!merged.summary || (localParsed.summary && localParsed.summary.length > merged.summary.length * 1.35 && overlapRatio(merged.summary, localParsed.summary) >= 0.45)) {
      if (localParsed.summary) merged.summary = localParsed.summary;
    }
    if ((!merged.targetTitle || merged.targetTitle === 'Professional') && localParsed.targetTitle && localParsed.targetTitle !== 'Professional') {
      merged.targetTitle = localParsed.targetTitle;
    }

    // Cross-section index (symmetric Jaccard) so regex misclassifications never duplicate content across sections
    const jaccard = (a, b) => {
      const sa = tokSet(a), sb = tokSet(b);
      if (sa.size === 0 || sb.size === 0) return 0;
      let hit = 0;
      for (const w of sa) if (sb.has(w)) hit++;
      return hit / (sa.size + sb.size - hit);
    };
    const aiBlocksBySection = {
      experience: (merged.experience || []).flatMap(e => [`${e.title || ''} ${e.company || ''}`, ...(e.bullets || [])]),
      projects: (merged.projects || []).flatMap(p => [p.name || '', ...(p.bullets || [])]),
      education: (merged.education || []).map(ed => `${ed.degree || ''} ${ed.institution || ''}`),
      certifications: (merged.certifications || []).map(c => typeof c === 'string' ? c : (c && c.name) || '')
    };
    const alreadyInAiElsewhere = (text, extraBullets = [], excludeSection = '') => {
      const pool = Object.entries(aiBlocksBySection)
        .filter(([sec]) => sec !== excludeSection)
        .flatMap(([, list]) => list)
        .filter(s => String(s).trim().length >= 6);
      const probes = [text, ...(extraBullets || [])].filter(p => String(p || '').trim().length >= 8);
      return probes.some(p => pool.some(ab => jaccard(ab, p) >= 0.48));
    };

    // Experience: rescue omitted roles, omitted full periods, and any bullets dropped by AI
    if (!Array.isArray(merged.experience) || merged.experience.length === 0) {
      if (localParsed.experience?.length) {
        merged.experience = localParsed.experience.filter(lExp => !alreadyInAiElsewhere(`${lExp.title} ${lExp.company}`, lExp.bullets, 'experience'));
      }
    } else if (Array.isArray(localParsed.experience)) {
      merged.experience = merged.experience.map(e => ({ ...e, bullets: [...(e.bullets || [])] }));
      for (const lExp of localParsed.experience) {
        const matchAi = merged.experience.find(ae => {
          const bothHaveCompany = Boolean(ae.company && lExp.company);
          const companyMatches = bothHaveCompany && overlapRatio(ae.company, lExp.company) >= 0.5;
          const bulletMatches = Array.isArray(lExp.bullets) && Array.isArray(ae.bullets) && lExp.bullets.some(lb => ae.bullets.some(ab => overlapRatio(ab, lb) >= 0.55));
          if (companyMatches || bulletMatches) return true;
          // Never merge two roles with identical generic titles (e.g. "Data Analyst") at DIFFERENT companies
          if (bothHaveCompany && !companyMatches) return false;
          return overlapRatio(`${ae.title} ${ae.company}`, `${lExp.title} ${lExp.company}`) >= 0.6;
        });
        if (!matchAi) {
          if (!alreadyInAiElsewhere(`${lExp.title} ${lExp.company}`, lExp.bullets, 'experience')) {
            merged.experience.push(lExp);
          }
        } else {
          if (lExp.period && (!matchAi.period || (lExp.period.includes(matchAi.period) && lExp.period.length > matchAi.period.length))) {
            matchAi.period = lExp.period;
          }
          if (Array.isArray(lExp.bullets)) {
            for (const lb of lExp.bullets) {
              const covered = matchAi.bullets.some(ab => overlapRatio(ab, lb) >= 0.62) || alreadyInAiElsewhere(lb, [], 'experience');
              if (!covered) matchAi.bullets.push(lb);
            }
          }
        }
      }
    }

    // Projects: rescue any omitted projects, project links, or dropped bullets
    if (!Array.isArray(merged.projects) || merged.projects.length === 0) {
      if (localParsed.projects?.length) {
        merged.projects = localParsed.projects.filter(lProj => !alreadyInAiElsewhere(lProj.name, lProj.bullets, 'projects'));
      }
    } else if (Array.isArray(localParsed.projects)) {
      merged.projects = merged.projects.map(p => ({ ...p, bullets: [...(p.bullets || [])] }));
      for (const lProj of localParsed.projects) {
        const matchAi = merged.projects.find(ap =>
          (ap.name && lProj.name && overlapRatio(ap.name, lProj.name) >= 0.45) ||
          (ap.tech && lProj.name && overlapRatio(ap.tech, lProj.name) >= 0.5) ||
          (ap.link && lProj.link && ap.link === lProj.link) ||
          (Array.isArray(lProj.bullets) && Array.isArray(ap.bullets) && lProj.bullets.some(lb => ap.bullets.some(ab => overlapRatio(ab, lb) >= 0.55)))
        );
        if (!matchAi) {
          if (!alreadyInAiElsewhere(lProj.name, lProj.bullets, 'projects')) {
            merged.projects.push(lProj);
          }
        } else {
          if (!matchAi.link && lProj.link) matchAi.link = lProj.link;
          if (!matchAi.role && lProj.role) matchAi.role = lProj.role;
          if (!matchAi.period && lProj.period) matchAi.period = lProj.period;
          if (!matchAi.tech && lProj.tech) matchAi.tech = lProj.tech;
          if (Array.isArray(lProj.bullets)) {
            for (const lb of lProj.bullets) {
              const covered = matchAi.bullets.some(ab => overlapRatio(ab, lb) >= 0.6) || alreadyInAiElsewhere(lb, [], 'projects');
              if (!covered) matchAi.bullets.push(lb);
            }
          }
        }
      }
    }

    // Education: rescue omitted degrees/schooling (e.g. 12th/10th) and full year ranges (2018 - 2022 vs 2022)
    if (!Array.isArray(merged.education) || merged.education.length === 0) {
      if (localParsed.education?.length) merged.education = localParsed.education;
    } else if (Array.isArray(localParsed.education)) {
      merged.education = merged.education.map(ed => ({ ...ed }));
      for (const lEdu of localParsed.education) {
        const matchAi = merged.education.find(ae =>
          overlapRatio(`${ae.degree} ${ae.institution}`, `${lEdu.degree} ${lEdu.institution}`) >= 0.45
        );
        if (!matchAi) {
          if (!alreadyInAiElsewhere(`${lEdu.degree} ${lEdu.institution}`, [], 'education')) {
            merged.education.push(lEdu);
          }
        } else if (lEdu.year && (!matchAi.year || (lEdu.year.includes(matchAi.year) && lEdu.year.length > matchAi.year.length))) {
          matchAi.year = lEdu.year;
        }
      }
    }

    // Certifications: append any missing certification/honor not covered in AI list
    if (!Array.isArray(merged.certifications) || merged.certifications.length === 0) {
      if (localParsed.certifications?.length) {
        merged.certifications = localParsed.certifications.filter(lc => !alreadyInAiElsewhere(lc, [], 'certifications'));
      }
    } else if (Array.isArray(localParsed.certifications)) {
      merged.certifications = [...merged.certifications];
      for (const lc of localParsed.certifications) {
        if (!merged.certifications.some(ac => overlapRatio(ac, lc) >= 0.5) && !alreadyInAiElsewhere(lc, [], 'certifications')) {
          merged.certifications.push(lc);
        }
      }
    }

    // Skills: rescue valid missing local skills if AI trimmed skill items (strictly filtered against section bleed)
    const aiSkillSet = new Set();
    if (merged.skills && !Array.isArray(merged.skills)) {
      for (const arr of Object.values(merged.skills)) {
        if (Array.isArray(arr)) arr.forEach(s => aiSkillSet.add(String(s).toLowerCase().trim()));
      }
    }
    const aiSkillCount = aiSkillSet.size;
    if (aiSkillCount === 0 && localParsed.skills) {
      merged.skills = localParsed.skills;
    } else if (localParsed.skills && !Array.isArray(localParsed.skills) && merged.skills && !Array.isArray(merged.skills)) {
      for (const [lCat, lArr] of Object.entries(localParsed.skills)) {
        const cleanCat = String(lCat || '').trim();
        if (!Array.isArray(lArr) || cleanCat.length < 2 || cleanCat.length > 55) continue;
        if (/\b(?:[A-Z]\s){3,}[A-Z]\b|-{4,}|(?:^|\s)(?:EXPERIENCE|EDUCATION|PROJECTS|CERTIFICATIONS|ACHIEVEMENTS|INTERNSHIPS|PROFILE|CONTACT|DECLARATION)(?:\s|:|$)/.test(cleanCat)) continue;
        const cleanMissing = lArr.filter(item => {
          const t = String(item || '').trim();
          const low = t.toLowerCase();
          if (t.length < 2 || t.length > 42 || t.split(/\s+/).length > 5) return false;
          if (/https?:\/\/|@|cgpa|\b20\d{2}\b|-{4,}|[!?]/i.test(t)) return false;
          if (/^(?:and|or|the|with|using|understood|configured|implemented|managed|basic|familiar|exposure)\b/i.test(t)) return false;
          if (/(?:^|\s)(?:KEY SKILLS|EXPERIENCE|EDUCATION|PROJECTS|CERTIFICATIONS|ACHIEVEMENTS|INTERNSHIPS|PROFILE|CONTACT)(?:\s|:|$)/.test(t)) return false;
          return !aiSkillSet.has(low) && !Array.from(aiSkillSet).some(as => as.includes(low) || low.includes(as));
        });
        if (cleanMissing.length > 0) {
          const normCat = this.formatSkillCategoryName(lCat);
          const targetCat = Object.keys(merged.skills).find(c => c.toLowerCase() === normCat.toLowerCase()) || normCat;
          if (!merged.skills[targetCat]) merged.skills[targetCat] = [];
          cleanMissing.forEach(s => {
            merged.skills[targetCat].push(s);
            aiSkillSet.add(s.toLowerCase());
          });
        }
      }
    }
    return merged;
  }
}

// Global singleton instance
window.resumeParser = new ResumeParser();
