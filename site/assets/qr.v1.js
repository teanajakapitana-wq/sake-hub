/* MamunQR — Pure Offline ISO/IEC 18004 QR Code Encoder (Versions 1–12, Byte Mode, ECC L/M)
 * Zero external requests. Developed by Muhammad Ma'mun, S.Sos
 */
(function (root) {
  "use strict";

  // Version table: [totalCodewords, ecCodewordsPerBlock_L, numBlocksG1_L, dataPerBlockG1_L, numBlocksG2_L, dataPerBlockG2_L, ecPerBlock_M, g1_M, d1_M, g2_M, d2_M]
  const VERSION_TABLE = [
    null,
    [26, 7, 1, 19, 0, 0, 10, 1, 16, 0, 0],
    [44, 10, 1, 34, 0, 0, 16, 1, 28, 0, 0],
    [70, 15, 1, 55, 0, 0, 26, 1, 44, 0, 0],
    [100, 20, 1, 80, 0, 0, 18, 2, 32, 0, 0],
    [134, 26, 1, 108, 0, 0, 24, 2, 43, 0, 0],
    [172, 18, 2, 68, 0, 0, 16, 4, 27, 0, 0],
    [196, 20, 2, 78, 0, 0, 18, 4, 31, 0, 0],
    [242, 24, 2, 97, 0, 0, 22, 2, 38, 2, 39],
    [292, 30, 2, 116, 0, 0, 22, 3, 36, 2, 37],
    [346, 18, 2, 68, 2, 69, 26, 4, 43, 1, 44],
    [404, 20, 4, 81, 0, 0, 30, 1, 50, 4, 51],
    [466, 24, 2, 92, 2, 93, 22, 6, 36, 2, 37]
  ];

  const ALIGNMENT_POS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
    [6, 30, 54],
    [6, 32, 58]
  ];

  // GF(256) tables with primitive polynomial 0x11d
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
      rem[ecLen - 1] = 0;
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return rem;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(String(str)));
    }
    const out = [];
    const s = encodeURIComponent(String(str));
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "%") {
        out.push(parseInt(s.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        out.push(s.charCodeAt(i));
      }
    }
    return out;
  }

  function chooseVersion(byteLen, level) {
    for (let v = 1; v <= 12; v++) {
      const row = VERSION_TABLE[v];
      const cap = level === "L"
        ? row[2] * row[3] + row[4] * row[5]
        : row[7] * row[8] + row[9] * row[10];
      const countBits = v <= 9 ? 8 : 16;
      const neededBytes = Math.ceil((4 + countBits + byteLen * 8) / 8);
      if (neededBytes <= cap) return { version: v, level, capacity: cap, row };
    }
    return null;
  }

  function buildCodewords(bytes, info) {
    const { version, level, capacity, row } = info;
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    // Byte mode indicator = 0100
    pushBits(0b0100, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = capacity * 8;
    const term = Math.min(4, maxBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      dataBytes.push(byte);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (dataBytes.length < capacity) {
      dataBytes.push(pads[p % 2]);
      p++;
    }

    const ecLen = level === "L" ? row[1] : row[6];
    const g1 = level === "L" ? row[2] : row[7];
    const d1 = level === "L" ? row[3] : row[8];
    const g2 = level === "L" ? row[4] : row[9];
    const d2 = level === "L" ? row[5] : row[10];

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < g1; i++) {
      const blk = dataBytes.slice(offset, offset + d1);
      offset += d1;
      dataBlocks.push(blk);
      ecBlocks.push(Array.from(rsEncode(blk, ecLen)));
    }
    for (let i = 0; i < g2; i++) {
      const blk = dataBytes.slice(offset, offset + d2);
      offset += d2;
      dataBlocks.push(blk);
      ecBlocks.push(Array.from(rsEncode(blk, ecLen)));
    }

    const finalBytes = [];
    const maxDataLen = Math.max(d1, d2);
    for (let col = 0; col < maxDataLen; col++) {
      for (const blk of dataBlocks) {
        if (col < blk.length) finalBytes.push(blk[col]);
      }
    }
    for (let col = 0; col < ecLen; col++) {
      for (const blk of ecBlocks) {
        finalBytes.push(blk[col]);
      }
    }
    return finalBytes;
  }

  function createBaseMatrix(version) {
    const size = 17 + version * 4;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    function setFunc(r, c, dark) {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      modules[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    }

    function drawFinder(top, left) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFunc(top + dr, left + dc, inOuter && (onBorder || inCore));
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const pos = ALIGNMENT_POS[version];
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        const r = pos[i];
        const c = pos[j];
        if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) {
          continue;
        }
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(r + dr, c + dc, dark);
          }
        }
      }
    }

    // Reserve format info & dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        if (!isFunc[8][i]) setFunc(8, i, false);
        if (!isFunc[i][8]) setFunc(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i++) {
      if (!isFunc[8][size - 1 - i]) setFunc(8, size - 1 - i, false);
      if (!isFunc[size - 1 - i][8]) setFunc(size - 1 - i, 8, false);
    }
    setFunc(size - 8, 8, true); // Dark module

    // Version info for v >= 7
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const vBits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((vBits >>> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(b, a, bit);
        setFunc(a, b, bit);
      }
    }

    return { size, modules, isFunc };
  }

  function placeData(base, codewords) {
    const { size, modules, isFunc } = base;
    let bitIdx = 0;
    const totalBits = codewords.length * 8;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        const upward = ((size - 1 - right) & 2) === 0;
        const r = upward ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (!isFunc[r][c]) {
            let dark = false;
            if (bitIdx < totalBits) {
              dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
              bitIdx++;
            }
            modules[r][c] = dark ? 1 : 0;
          }
        }
      }
    }
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function drawFormatBits(modules, size, level, mask) {
    const ecBits = level === "L" ? 1 : 0; // L=01, M=00
    const data = (ecBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;

    const getBit = (i) => ((bits >>> i) & 1);

    for (let i = 0; i <= 5; i++) modules[8][i] = getBit(i);
    modules[8][7] = getBit(6);
    modules[8][8] = getBit(7);
    modules[7][8] = getBit(8);
    for (let i = 9; i < 15; i++) modules[14 - i][8] = getBit(i);

    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = getBit(i);
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = getBit(i);
    modules[size - 8][8] = 1;
  }

  function penaltyScore(modules, size) {
    let score = 0;
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (modules[r][c] === modules[r][c - 1]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (modules[r][c] === modules[r - 1][c]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
          score += 3;
        }
      }
    }
    return score;
  }

  function encodeMatrix(text, preferredLevel) {
    const raw = String(text || "").trim();
    if (!raw) throw new Error("Teks atau URL tidak boleh kosong.");
    const bytes = utf8Bytes(raw);
    const levelOrder = preferredLevel === "L" ? ["L"] : ["M", "L"];
    let info = null;
    for (const lvl of levelOrder) {
      info = chooseVersion(bytes.length, lvl);
      if (info) break;
    }
    if (!info) {
      throw new Error("Teks terlalu panjang untuk QR lokal (maks ~360 karakter UTF-8).");
    }

    const codewords = buildCodewords(bytes, info);
    const base = createBaseMatrix(info.version);
    placeData(base, codewords);

    let bestMatrix = null;
    let bestScore = Infinity;

    for (let mask = 0; mask < 8; mask++) {
      const copy = base.modules.map((row) => Uint8Array.from(row));
      for (let r = 0; r < base.size; r++) {
        for (let c = 0; c < base.size; c++) {
          if (!base.isFunc[r][c] && maskBit(mask, r, c)) {
            copy[r][c] ^= 1;
          }
        }
      }
      drawFormatBits(copy, base.size, info.level, mask);
      const sc = penaltyScore(copy, base.size);
      if (sc < bestScore) {
        bestScore = sc;
        bestMatrix = copy;
      }
    }

    return {
      version: info.version,
      level: info.level,
      size: base.size,
      modules: bestMatrix
    };
  }

  function toSVG(text, opts) {
    const options = Object.assign({
      fg: "#0b1120",
      bg: "#ffffff",
      pixelSize: 320,
      margin: 4,
      level: "M"
    }, opts || {});
    const qr = encodeMatrix(text, options.level);
    const total = qr.size + options.margin * 2;
    let path = "";
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          path += `M${c + options.margin},${r + options.margin}h1v1h-1z`;
        }
      }
    }
    const safeFg = String(options.fg).replace(/[^#a-zA-Z0-9(),.% ]/g, "");
    const safeBg = String(options.bg).replace(/[^#a-zA-Z0-9(),.% ]/g, "");
    const px = Math.max(120, Math.min(1200, Number(options.pixelSize) || 320));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${safeBg}"/><path d="${path}" fill="${safeFg}"/></svg>`;
    return { svg, version: qr.version, level: qr.level, size: qr.size };
  }

  const api = { encodeMatrix, toSVG };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.MamunQR = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
