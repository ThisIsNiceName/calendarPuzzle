// 解法文档。现在整份放在 localStorage；换成文件或接口时，仍用这一份 JSON。
// 只记每块的编号和格子。颜色在 puzzle.js 里，播放时再取，不写进缓存。
// 旧记录里如果还带着 color，读的时候会删掉。
// {
//   version: 1,
//   solutions: {
//     "1-1-0": {
//       month: 1, day: 1, weekday: 0,
//       pieces: [{ id, cells: [[row, col], ...] }], // 第一种，兼容旧数据
//       list: [{ pieces: [{ id, cells: [[row, col], ...] }] }], // 这一天的拼法，最多 20
//       capped: false // 搜到上限停下时为 true
//     }
//   }
// }
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CalendarStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STORAGE_KEY = 'calendarPuzzle.solutions.v1';

  function emptyDocument() {
    return { version: 1, solutions: {} };
  }

  function isDocument(doc) {
    return Boolean(doc) && doc.version === 1 && doc.solutions &&
      typeof doc.solutions === 'object' && !Array.isArray(doc.solutions);
  }

  function clone(doc) {
    return JSON.parse(JSON.stringify(doc));
  }

  function copyCells(cells) {
    if (!Array.isArray(cells)) return cells;
    return cells.map(function (cell) {
      return Array.isArray(cell) ? [cell[0], cell[1]] : cell;
    });
  }

  function positionPiece(piece) {
    if (!piece || typeof piece !== 'object') return piece;
    return { id: piece.id, cells: copyCells(piece.cells) };
  }

  function positionEntry(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
    const next = {};
    Object.keys(entry).forEach(function (key) {
      if (key === 'pieces' && Array.isArray(entry.pieces)) {
        next.pieces = entry.pieces.map(positionPiece);
      } else if (key === 'list' && Array.isArray(entry.list)) {
        next.list = entry.list.map(function (item) {
          if (!item || typeof item !== 'object') return item;
          return {
            pieces: Array.isArray(item.pieces) ? item.pieces.map(positionPiece) : item.pieces
          };
        });
      } else {
        next[key] = entry[key];
      }
    });
    return next;
  }

  function positionsOnly(doc) {
    const solutions = {};
    Object.keys(doc.solutions).forEach(function (key) {
      solutions[key] = positionEntry(doc.solutions[key]);
    });
    return { version: 1, solutions: solutions };
  }

  function piecesCarryColor(pieces) {
    return Array.isArray(pieces) && pieces.some(function (piece) {
      return piece && Object.prototype.hasOwnProperty.call(piece, 'color');
    });
  }

  function entryCarriesColor(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (piecesCarryColor(entry.pieces)) return true;
    return Array.isArray(entry.list) && entry.list.some(function (item) {
      return item && piecesCarryColor(item.pieces);
    });
  }

  function documentCarriesColor(doc) {
    if (!isDocument(doc)) return false;
    return Object.keys(doc.solutions).some(function (key) {
      return entryCarriesColor(doc.solutions[key]);
    });
  }

  function mergeDocuments(doc, found) {
    const solutions = {};
    const prev = doc && doc.solutions && typeof doc.solutions === 'object' ? doc.solutions : {};
    Object.keys(prev).forEach(function (key) {
      solutions[key] = prev[key];
    });
    if (found) {
      Object.keys(found).forEach(function (key) {
        solutions[key] = found[key];
      });
    }
    return { version: 1, solutions: solutions };
  }

  function createRepository(backend) {
    return {
      get: function (key) {
        const doc = backend.read();
        if (!doc || !doc.solutions || !doc.solutions[key]) return null;
        return doc.solutions[key];
      },
      merge: function (found) {
        if (!found || !Object.keys(found).length) return;
        backend.write(mergeDocuments(backend.read(), found));
      }
    };
  }

  function createLocalStorageBackend() {
    let memoryDoc = null;

    function read() {
      if (memoryDoc) return clone(memoryDoc);
      if (typeof localStorage === 'undefined') {
        memoryDoc = emptyDocument();
        return clone(memoryDoc);
      }
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return emptyDocument();
        const doc = JSON.parse(raw);
        if (!isDocument(doc)) return emptyDocument();
        if (documentCarriesColor(doc)) {
          const cleaned = positionsOnly(doc);
          write(cleaned);
          return clone(cleaned);
        }
        return doc;
      } catch (err) {
        memoryDoc = emptyDocument();
        return clone(memoryDoc);
      }
    }

    function write(doc) {
      const copy = isDocument(doc) ? positionsOnly(doc) : clone(doc);
      if (memoryDoc || typeof localStorage === 'undefined') {
        memoryDoc = copy;
        return;
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
      } catch (err) {
        memoryDoc = copy;
      }
    }

    read();
    return { read: read, write: write };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    emptyDocument: emptyDocument,
    mergeDocuments: mergeDocuments,
    createRepository: createRepository,
    createLocalStorageBackend: createLocalStorageBackend
  };
});
