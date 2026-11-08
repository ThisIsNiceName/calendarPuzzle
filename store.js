// 解法文档。现在整份放在 localStorage；换成文件或接口时，仍用这一份 JSON。
// {
//   version: 1,
//   solutions: {
//     "1-1-0": {
//       month: 1, day: 1, weekday: 0,
//       pieces: [{ id, color, cells: [[row, col], ...] }], // 第一种，兼容旧数据
//       list: [{ pieces: [{ id, color, cells: [[row, col], ...] }] }], // 这一天的拼法，最多 20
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
        return doc;
      } catch (err) {
        memoryDoc = emptyDocument();
        return clone(memoryDoc);
      }
    }

    function write(doc) {
      const copy = clone(doc);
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
