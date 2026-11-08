// 日历拼图：棋盘、拼块，以及只针对某一天的搜索。
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CalendarPuzzle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ROWS = 8;
  const COLS = 7;
  const WEEKDAY_CHAR = ['日', '一', '二', '三', '四', '五', '六'];
  const DAYS_IN_MONTH = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const EXPECTED_SIZES = [5, 5, 5, 4, 5, 4, 5, 4, 5, 5];
  const MISSING_LIST = [[0, 6], [1, 6], [7, 0], [7, 1], [7, 2], [7, 3]];
  const MISSING = new Set(MISSING_LIST.map(function (cell) {
    return cell[0] + ',' + cell[1];
  }));

  const PIECE_DEFS = [
    // ⬛⬜
    // ⬛⬜
    // ⬛⬜
    // ⬛⬛
    { id: 1, color: '#2a77b7', code: '00 10 20 30 31' },
    // ⬛⬛
    // ⬛⬛
    // ⬛⬜
    { id: 2, color: '#b4549f', code: '00 01 10 11 20' },
    // ⬛⬜
    // ⬛⬜
    // ⬛⬛
    // ⬜⬛
    { id: 3, color: '#b4549f', code: '00 10 20 21 31' },
    // ⬛⬛⬛⬛
    { id: 4, color: '#6347af', code: '00 01 02 03' },
    // ⬛⬛⬛
    // ⬛⬜⬛
    { id: 5, color: '#6347af', code: '00 01 02 10 12' },
    // ⬛⬛⬛
    // ⬛⬜⬜
    { id: 6, color: '#527c31', code: '00 01 02 10' },
    // ⬛⬛⬛
    // ⬜⬛⬜
    // ⬜⬛⬜
    { id: 7, color: '#2a77b7', code: '00 01 02 11 21' },
    // ⬛⬛⬜
    // ⬜⬛⬛
    { id: 8, color: '#527c31', code: '00 01 11 12' },
    // ⬛⬛⬛
    // ⬛⬜⬜
    // ⬛⬜⬜
    { id: 9, color: '#e2b522', code: '00 01 02 10 20' },
    // ⬛⬛⬜
    // ⬜⬛⬜
    // ⬜⬛⬛
    { id: 10, color: '#e2b522', code: '00 01 11 21 22' }
  ];

  function parseCode(code) {
    return code.split(' ').map(function (token) {
      if (!/^[0-9][0-9]$/.test(token)) {
        throw new Error('坐标格式错误: ' + token);
      }
      return [Number(token[0]), Number(token[1])];
    });
  }

  const PIECES = PIECE_DEFS.map(function (def, index) {
    const cells = parseCode(def.code);
    const seen = new Set();
    cells.forEach(function (cell) {
      const key = cell[0] + ',' + cell[1];
      if (seen.has(key)) throw new Error('拼块 ' + def.id + ' 有重复格子');
      seen.add(key);
    });
    if (def.id !== index + 1) throw new Error('拼块编号不连续');
    if (cells.length !== EXPECTED_SIZES[index]) {
      throw new Error('拼块 ' + def.id + ' 的格数应为 ' + EXPECTED_SIZES[index]);
    }
    return { id: def.id, color: def.color, code: def.code, cells: cells };
  });

  const PIECE_CELL_SUM = PIECES.reduce(function (sum, piece) {
    return sum + piece.cells.length;
  }, 0);
  if (EXPECTED_SIZES.reduce(function (sum, size) { return sum + size; }, 0) !== 47) {
    throw new Error('预期格数之和不是 47');
  }
  if (PIECE_CELL_SUM !== 47) {
    throw new Error('拼块格数之和必须是 47，现在是 ' + PIECE_CELL_SUM);
  }

  const sizeById = {};
  PIECES.forEach(function (piece) { sizeById[piece.id] = piece.cells.length; });
  const ALL_IDS = (1 << 11) - 2;

  function cellInfo(r, c) {
    if (r < 0 || c < 0 || r >= ROWS || c >= COLS) return null;
    if (MISSING.has(r + ',' + c)) return null;
    if (r === 0 && c <= 5) {
      return { kind: 'month', month: c + 1, label: (c + 1) + '月' };
    }
    if (r === 1 && c <= 5) {
      return { kind: 'month', month: c + 7, label: (c + 7) + '月' };
    }
    if (r >= 2 && r <= 5) {
      const day = (r - 2) * 7 + c + 1;
      return { kind: 'day', day: day, label: String(day) };
    }
    if (r === 6 && c <= 2) {
      const day = 29 + c;
      return { kind: 'day', day: day, label: String(day) };
    }
    if (r === 6 && c >= 3) {
      const weekday = c - 3;
      return { kind: 'weekday', weekday: weekday, label: WEEKDAY_CHAR[weekday] };
    }
    if (r === 7 && c >= 4) {
      const weekday = 4 + (c - 4);
      return { kind: 'weekday', weekday: weekday, label: WEEKDAY_CHAR[weekday] };
    }
    throw new Error('无法标注格子(' + r + ',' + c + ')');
  }

  function daysInMonth(month) {
    return DAYS_IN_MONTH[month] || 0;
  }

  function isInt(n) {
    return typeof n === 'number' && Number.isInteger(n);
  }

  function validateSelection(month, day, weekday) {
    if (!isInt(month) || month < 1 || month > 12 || !isInt(day) || !isInt(weekday) || weekday < 0 || weekday > 6) {
      return { ok: false, message: '请选择月、日和星期。' };
    }
    if (day < 1 || day > daysInMonth(month)) {
      return { ok: false, message: month + '月没有' + day + '日。' };
    }
    return { ok: true, message: '' };
  }

  function dateKey(month, day, weekday) {
    return month + '-' + day + '-' + weekday;
  }

  function describeDate(month, day, weekday) {
    return month + '月' + day + '日 星期' + WEEKDAY_CHAR[weekday];
  }

  function boardCells() {
    const list = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const info = cellInfo(r, c);
        list.push({
          r: r,
          c: c,
          label: info ? info.label : '',
          kind: info ? info.kind : ''
        });
      }
    }
    return list;
  }

  function targetCells(month, day, weekday) {
    let monthCell = null;
    let dayCell = null;
    let weekCell = null;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const info = cellInfo(r, c);
        if (!info) continue;
        if (info.kind === 'month' && info.month === month) monthCell = [r, c];
        else if (info.kind === 'day' && info.day === day) dayCell = [r, c];
        else if (info.kind === 'weekday' && info.weekday === weekday) weekCell = [r, c];
      }
    }
    if (!monthCell || !dayCell || !weekCell) {
      throw new Error('找不到目标日期的格子');
    }
    return [monthCell, dayCell, weekCell];
  }

  function assertBoard() {
    if (MISSING_LIST.length !== 6) throw new Error('缺格数量不对');
    const months = [];
    const days = [];
    const weeks = [];
    let usable = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const info = cellInfo(r, c);
        if (!info) continue;
        usable++;
        if (info.kind === 'month') months.push(info.label);
        else if (info.kind === 'day') days.push(info.label);
        else weeks.push(info.label);
      }
    }
    if (usable !== 50) throw new Error('可用格不是 50，现在是 ' + usable);
    const expectMonths = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
    const expectDays = [];
    for (let day = 1; day <= 31; day++) expectDays.push(String(day));
    if (months.join() !== expectMonths.join()) throw new Error('月份标签错误');
    if (days.join() !== expectDays.join()) throw new Error('日期标签错误');
    if (weeks.join() !== WEEKDAY_CHAR.join()) throw new Error('星期标签错误');

    function expectAt(r, c, label) {
      const info = cellInfo(r, c);
      const got = info ? info.label : null;
      if (got !== label) {
        throw new Error('格子(' + r + ',' + c + ') 应为 ' + label + '，实际是 ' + got);
      }
    }
    expectAt(0, 6, null);
    expectAt(1, 6, null);
    expectAt(7, 0, null);
    expectAt(7, 3, null);
    expectAt(0, 0, '1月');
    expectAt(0, 5, '6月');
    expectAt(1, 0, '7月');
    expectAt(1, 5, '12月');
    expectAt(2, 0, '1');
    expectAt(5, 6, '28');
    expectAt(6, 0, '29');
    expectAt(6, 2, '31');
    expectAt(6, 3, '日');
    expectAt(6, 6, '三');
    expectAt(7, 4, '四');
    expectAt(7, 6, '六');

    const jan = targetCells(1, 1, 0);
    if (jan[0].join() !== '0,0' || jan[1].join() !== '2,0' || jan[2].join() !== '6,3') {
      throw new Error('1月1日星期日的位置不对');
    }
    const end = targetCells(12, 31, 6);
    if (end[0].join() !== '1,5' || end[1].join() !== '6,2' || end[2].join() !== '7,6') {
      throw new Error('12月31日星期六的位置不对');
    }
    const leap = targetCells(2, 29, 4);
    if (leap[0].join() !== '0,1' || leap[1].join() !== '6,0' || leap[2].join() !== '7,4') {
      throw new Error('2月29日星期四的位置不对');
    }
    if (daysInMonth(2) !== 29 || daysInMonth(4) !== 30 || daysInMonth(1) !== 31) {
      throw new Error('月份天数不对');
    }
    if (!validateSelection(2, 29, 0).ok) throw new Error('2月29日应被接受');
    if (validateSelection(2, 30, 0).ok || validateSelection(4, 31, 1).ok) {
      throw new Error('不存在的月日不应被接受');
    }
  }

  function normalize(cells) {
    let minR = Infinity;
    let minC = Infinity;
    cells.forEach(function (cell) {
      if (cell[0] < minR) minR = cell[0];
      if (cell[1] < minC) minC = cell[1];
    });
    return cells.map(function (cell) {
      return [cell[0] - minR, cell[1] - minC];
    }).sort(function (a, b) {
      return a[0] - b[0] || a[1] - b[1];
    });
  }

  function turnShape(cells, flips, rots) {
    let cur = cells.map(function (cell) { return [cell[0], cell[1]]; });
    if (flips) {
      cur = cur.map(function (cell) { return [cell[0], -cell[1]]; });
    }
    let steps = Number(rots) || 0;
    steps = ((steps % 4) + 4) % 4;
    for (let k = 0; k < steps; k++) {
      cur = cur.map(function (cell) { return [cell[1], -cell[0]]; });
    }
    return normalize(cur);
  }

  function orientationsOf(cells) {
    const seen = new Set();
    const list = [];
    for (let flip = 0; flip < 2; flip++) {
      for (let rot = 0; rot < 4; rot++) {
        const turned = cells.map(function (cell) {
          let rr = cell[0];
          let cc = flip ? -cell[1] : cell[1];
          for (let k = 0; k < rot; k++) {
            const nr = cc;
            const nc = -rr;
            rr = nr;
            cc = nc;
          }
          return [rr, cc];
        });
        const norm = normalize(turned);
        const unique = new Set(norm.map(function (cell) { return cell[0] + ',' + cell[1]; }));
        if (unique.size !== norm.length) throw new Error('旋转后格子重叠');
        const key = norm.map(function (cell) { return cell[0] + ',' + cell[1]; }).join(';');
        if (seen.has(key)) continue;
        seen.add(key);
        list.push(norm);
      }
    }
    if (!list.length) throw new Error('拼块没有朝向');
    return list;
  }

  function buildPlacements() {
    const list = [];
    PIECES.forEach(function (piece, pieceIndex) {
      orientationsOf(piece.cells).forEach(function (shape) {
        let maxR = 0;
        let maxC = 0;
        shape.forEach(function (cell) {
          if (cell[0] > maxR) maxR = cell[0];
          if (cell[1] > maxC) maxC = cell[1];
        });
        for (let br = 0; br < ROWS - maxR; br++) {
          for (let bc = 0; bc < COLS - maxC; bc++) {
            const cells = [];
            let ok = true;
            for (let i = 0; i < shape.length; i++) {
              const r = br + shape[i][0];
              const c = bc + shape[i][1];
              if (!cellInfo(r, c)) {
                ok = false;
                break;
              }
              cells.push([r, c]);
            }
            if (!ok) continue;
            cells.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
            list.push({
              pieceIndex: pieceIndex,
              id: piece.id,
              color: piece.color,
              cells: cells
            });
          }
        }
      });
    });
    return list;
  }

  function cellsKey(cells) {
    return cells.map(function (cell) { return cell[0] + ',' + cell[1]; }).join(';');
  }

  function rowsFor(holes, fixedKeyByIndex) {
    const blocked = new Set(holes.map(function (cell) { return cell[0] + ',' + cell[1]; }));
    const colOf = new Map();
    let nextCol = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const key = r + ',' + c;
        if (!cellInfo(r, c) || blocked.has(key)) continue;
        colOf.set(key, nextCol++);
      }
    }
    if (nextCol !== 47) throw new Error('要盖住的格子不是 47');
    const rows = [];
    const payloads = [];
    PLACEMENTS.forEach(function (placement) {
      if (fixedKeyByIndex) {
        const want = fixedKeyByIndex[placement.pieceIndex];
        if (want !== undefined && want !== cellsKey(placement.cells)) return;
      }
      const cols = [];
      for (let i = 0; i < placement.cells.length; i++) {
        const cell = placement.cells[i];
        const col = colOf.get(cell[0] + ',' + cell[1]);
        if (col === undefined) return;
        cols.push(col);
      }
      cols.push(47 + placement.pieceIndex);
      rows.push(cols);
      payloads.push(placement);
    });
    return { rows: rows, payloads: payloads, nCols: 57 };
  }

  // Knuth dancing links. One column per cell to cover, plus one column per piece.
  function dlx(rowList, nCols, deadline, onSolution) {
    let nodeCount = 1 + nCols;
    for (let i = 0; i < rowList.length; i++) nodeCount += rowList[i].length;

    const L = new Int32Array(nodeCount);
    const R = new Int32Array(nodeCount);
    const U = new Int32Array(nodeCount);
    const D = new Int32Array(nodeCount);
    const C = new Int32Array(nodeCount);
    const S = new Int32Array(nCols + 1);
    const ROW = new Int32Array(nodeCount);
    const header = new Int32Array(nCols);

    L[0] = 0;
    R[0] = 0;
    let next = 1;
    for (let col = 0; col < nCols; col++) {
      const h = next++;
      header[col] = h;
      L[h] = L[0];
      R[h] = 0;
      R[L[0]] = h;
      L[0] = h;
      U[h] = h;
      D[h] = h;
      C[h] = h;
      ROW[h] = -1;
    }

    for (let ri = 0; ri < rowList.length; ri++) {
      const cols = rowList[ri];
      let first = -1;
      for (let k = 0; k < cols.length; k++) {
        if (cols[k] < 0 || cols[k] >= nCols) throw new Error('列号越界');
        const h = header[cols[k]];
        const x = next++;
        C[x] = h;
        ROW[x] = ri;
        U[x] = U[h];
        D[x] = h;
        D[U[h]] = x;
        U[h] = x;
        S[h]++;
        if (first < 0) {
          first = x;
          L[x] = x;
          R[x] = x;
        } else {
          L[x] = L[first];
          R[x] = first;
          R[L[first]] = x;
          L[first] = x;
        }
      }
    }
    if (next !== nodeCount) throw new Error('DLX 节点数量不一致');

    const solution = [];
    let nodes = 0;
    let timedOut = false;
    let foundAny = false;

    function cover(col) {
      R[L[col]] = R[col];
      L[R[col]] = L[col];
      for (let i = D[col]; i !== col; i = D[i]) {
        for (let j = R[i]; j !== i; j = R[j]) {
          U[D[j]] = U[j];
          D[U[j]] = D[j];
          S[C[j]]--;
        }
      }
    }

    function uncover(col) {
      for (let i = U[col]; i !== col; i = U[i]) {
        for (let j = L[i]; j !== i; j = L[j]) {
          S[C[j]]++;
          U[D[j]] = j;
          D[U[j]] = j;
        }
      }
      R[L[col]] = col;
      L[R[col]] = col;
    }

    function search() {
      if (timedOut) return false;
      nodes++;
      if (deadline && (nodes & 8191) === 0 && Date.now() > deadline) {
        timedOut = true;
        return false;
      }
      if (R[0] === 0) {
        foundAny = true;
        if (!onSolution) return true;
        return onSolution(solution.slice()) === true;
      }
      let best = R[0];
      let bestSize = S[best];
      for (let col = R[best]; col !== 0; col = R[col]) {
        if (S[col] < bestSize) {
          best = col;
          bestSize = S[col];
        }
      }
      if (bestSize === 0) return false;
      cover(best);
      for (let row = D[best]; row !== best; row = D[row]) {
        solution.push(ROW[row]);
        for (let j = R[row]; j !== row; j = R[j]) cover(C[j]);
        if (search()) return true;
        for (let j = L[row]; j !== row; j = L[j]) uncover(C[j]);
        solution.pop();
      }
      uncover(best);
      return false;
    }

    const stoppedEarly = search();
    return {
      solution: foundAny ? solution.slice() : null,
      nodes: nodes,
      timedOut: timedOut,
      capped: Boolean(stoppedEarly && onSolution)
    };
  }

  function assertDlx() {
    const rows = [[0, 1], [1, 2], [0], [2]];
    const solved = dlx(rows, 3);
    if (!solved.solution) throw new Error('DLX 自检失败');
    const seen = [0, 0, 0];
    solved.solution.forEach(function (ri) {
      rows[ri].forEach(function (col) { seen[col]++; });
    });
    if (seen.join() !== '1,1,1') throw new Error('DLX 自检覆盖错误');
    const none = dlx([[0], [0]], 2);
    if (none.solution) throw new Error('DLX 把无解判成有解');
  }

  function exposedInfos(pieces) {
    const covered = new Set();
    pieces.forEach(function (piece) {
      piece.cells.forEach(function (cell) {
        covered.add(cell[0] + ',' + cell[1]);
      });
    });
    const infos = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const info = cellInfo(r, c);
        if (!info || covered.has(r + ',' + c)) continue;
        infos.push(info);
      }
    }
    return infos;
  }

  function asDate(infos) {
    if (infos.length !== 3) return null;
    let month = 0;
    let day = 0;
    let weekday = -1;
    let monthCount = 0;
    let dayCount = 0;
    let weekCount = 0;
    for (let i = 0; i < infos.length; i++) {
      const info = infos[i];
      if (info.kind === 'month') {
        month = info.month;
        monthCount++;
      } else if (info.kind === 'day') {
        day = info.day;
        dayCount++;
      } else if (info.kind === 'weekday') {
        weekday = info.weekday;
        weekCount++;
      } else {
        return null;
      }
    }
    if (monthCount !== 1 || dayCount !== 1 || weekCount !== 1) return null;
    return { month: month, day: day, weekday: weekday };
  }

  function placementOk(pieces) {
    if (!pieces || pieces.length !== 10) return false;
    let idMask = 0;
    const covered = new Set();
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      if (!piece || !sizeById[piece.id] || piece.cells.length !== sizeById[piece.id]) return false;
      if (typeof piece.color !== 'string' || !piece.color) return false;
      const bit = 1 << piece.id;
      if (idMask & bit) return false;
      idMask |= bit;
      for (let k = 0; k < piece.cells.length; k++) {
        const cell = piece.cells[k];
        if (!cell || cell.length !== 2 || !cellInfo(cell[0], cell[1])) return false;
        const key = cell[0] + ',' + cell[1];
        if (covered.has(key)) return false;
        covered.add(key);
      }
    }
    return idMask === ALL_IDS && covered.size === 47;
  }

  const SOLUTION_LIMIT = 20;

  function tilingKey(pieces) {
    return pieces.map(function (piece) {
      return piece.id + ':' + piece.cells.map(function (cell) {
        return cell[0] + ',' + cell[1];
      }).join(';');
    }).sort().join('|');
  }

  // 已经摆上棋盘的块。编号要是 1..10，每块只用一次，格子必须是生成过的一种放法。
  function prepareFixed(fixed, holes) {
    if (fixed == null) return { ok: true, keys: null };
    if (!Array.isArray(fixed)) return { ok: false, message: '已放的拼块不对。' };
    if (!fixed.length) return { ok: true, keys: null };
    const holeSet = new Set(holes.map(function (cell) { return cell[0] + ',' + cell[1]; }));
    const seenId = {};
    const covered = new Set();
    const keys = new Array(10);
    for (let i = 0; i < fixed.length; i++) {
      const piece = fixed[i];
      if (!piece || !isInt(piece.id) || piece.id < 1 || piece.id > 10) {
        return { ok: false, message: '拼块编号不对。' };
      }
      if (seenId[piece.id]) return { ok: false, message: '同一块不能放两次。' };
      seenId[piece.id] = true;
      if (!Array.isArray(piece.cells) || piece.cells.length !== sizeById[piece.id]) {
        return { ok: false, message: '这块的格子不对。' };
      }
      const cells = [];
      for (let k = 0; k < piece.cells.length; k++) {
        const raw = piece.cells[k];
        if (!raw || !isInt(raw[0]) || !isInt(raw[1]) || !cellInfo(raw[0], raw[1])) {
          return { ok: false, message: '这块超出棋盘了。' };
        }
        const key = raw[0] + ',' + raw[1];
        if (holeSet.has(key)) return { ok: false, message: '这块盖住了要露出的日期。' };
        if (covered.has(key)) return { ok: false, message: '已放的拼块叠在一起了。' };
        covered.add(key);
        cells.push([raw[0], raw[1]]);
      }
      cells.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      const key = cellsKey(cells);
      if (!PLACEMENT_KEYS[piece.id] || !PLACEMENT_KEYS[piece.id].has(key)) {
        return { ok: false, message: '这个朝向放不下。' };
      }
      keys[piece.id - 1] = key;
    }
    return { ok: true, keys: keys };
  }

  function solve(month, day, weekday, options) {
    const check = validateSelection(month, day, weekday);
    if (!check.ok) {
      return { ok: false, message: check.message, solutions: {} };
    }
    const limit = options && options.limit ? options.limit : SOLUTION_LIMIT;
    const holes = targetCells(month, day, weekday);
    const fixedPrep = prepareFixed(options && options.fixed, holes);
    if (!fixedPrep.ok) {
      return { ok: false, message: fixedPrep.message, solutions: {} };
    }
    const requestedKey = dateKey(month, day, weekday);
    const started = Date.now();
    const model = rowsFor(holes, fixedPrep.keys);
    const list = [];
    const seen = new Set();
    let capped = false;
    const result = dlx(model.rows, model.nCols, options && options.deadline, function (rowIndexes) {
      const pieces = rowIndexes.map(function (ri) {
        const placement = model.payloads[ri];
        return {
          id: placement.id,
          color: placement.color,
          cells: placement.cells.map(function (cell) { return [cell[0], cell[1]]; })
        };
      });
      if (!placementOk(pieces)) return false;
      const date = asDate(exposedInfos(pieces));
      if (!date || dateKey(date.month, date.day, date.weekday) !== requestedKey) return false;
      const sig = tilingKey(pieces);
      if (seen.has(sig)) return false;
      seen.add(sig);
      list.push({ pieces: pieces });
      if (list.length >= limit) {
        capped = true;
        return true;
      }
      return false;
    });
    const stats = {
      nodes: result.nodes,
      ms: Date.now() - started,
      rows: model.rows.length,
      count: list.length,
      capped: capped,
      timedOut: Boolean(result.timedOut)
    };
    if (!list.length) {
      return {
        ok: false,
        message: result.timedOut ? '搜索超时。' : '没有找到拼法。',
        solutions: {},
        stats: stats
      };
    }
    const found = {};
    found[requestedKey] = {
      month: month,
      day: day,
      weekday: weekday,
      pieces: list[0].pieces,
      list: list,
      capped: capped
    };
    return {
      ok: true,
      message: capped ? '找到一个拼法。这一天的拼法很多，先记下 ' + limit + ' 种。' : '找到一个拼法。',
      solutions: found,
      stats: stats
    };
  }

  function monthOptions() {
    const list = [];
    for (let month = 1; month <= 12; month++) {
      list.push({ value: month, label: month + '月' });
    }
    return list;
  }

  function dayOptions(month) {
    const max = daysInMonth(month);
    const list = [];
    for (let day = 1; day <= max; day++) {
      list.push({ value: day, label: day + '日' });
    }
    return list;
  }

  function weekdayOptions() {
    return WEEKDAY_CHAR.map(function (ch, index) {
      return { value: index, label: '星期' + ch };
    });
  }

  assertBoard();
  assertDlx();
  const PLACEMENTS = buildPlacements();
  const placed = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  PLACEMENTS.forEach(function (placement) { placed[placement.pieceIndex]++; });
  if (placed.some(function (count) { return count === 0; })) {
    throw new Error('有拼块在棋盘上放不下去');
  }
  function hasPlacement(id, key) {
    return PLACEMENTS.some(function (placement) {
      if (placement.id !== id) return false;
      return placement.cells.map(function (cell) { return cell[0] + ',' + cell[1]; }).join(';') === key;
    });
  }
  if (!hasPlacement(4, '2,0;2,1;2,2;2,3')) throw new Error('直条四格没有放到第 2 行');
  if (!hasPlacement(1, '2,0;3,0;4,0;5,0;5,1')) throw new Error('长条五格样例放不下去');

  const PLACEMENT_KEYS = {};
  const ORIENTATION_LIST = {};
  PIECES.forEach(function (piece) {
    PLACEMENT_KEYS[piece.id] = new Set();
    ORIENTATION_LIST[piece.id] = orientationsOf(piece.cells).map(function (shape) {
      return shape.map(function (cell) { return [cell[0], cell[1]]; });
    });
  });
  PLACEMENTS.forEach(function (placement) {
    PLACEMENT_KEYS[placement.id].add(cellsKey(placement.cells));
  });

  function canonicalShape(id, cells) {
    const list = ORIENTATION_LIST[id];
    if (!list || !Array.isArray(cells)) return null;
    const parsed = [];
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (!cell || !isInt(cell[0]) || !isInt(cell[1])) return null;
      parsed.push([cell[0], cell[1]]);
    }
    const key = cellsKey(normalize(parsed));
    for (let i = 0; i < list.length; i++) {
      if (cellsKey(list[i]) === key) {
        return list[i].map(function (cell) { return [cell[0], cell[1]]; });
      }
    }
    return null;
  }

  function matchesPlacement(id, cells) {
    if (!PLACEMENT_KEYS[id] || !Array.isArray(cells)) return null;
    const parsed = [];
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (!cell || !isInt(cell[0]) || !isInt(cell[1])) return null;
      parsed.push([cell[0], cell[1]]);
    }
    parsed.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (!PLACEMENT_KEYS[id].has(cellsKey(parsed))) return null;
    return parsed;
  }

  const badFixed = solve(1, 1, 0, { fixed: [{ id: 0, cells: [[2, 0]] }] });
  if (badFixed.ok || !badFixed.message) throw new Error('非法固定块应被拒绝');
  const badShape = solve(1, 1, 0, { fixed: [{ id: 4, cells: [[4, 0], [4, 1], [5, 0], [5, 1]] }] });
  if (badShape.ok || badShape.message !== '这个朝向放不下。') throw new Error('不对的朝向应被拒绝');
  const turnedBar = canonicalShape(4, turnShape(PIECES[3].cells, 0, 1));
  if (!turnedBar || cellsKey(turnedBar) !== '0,0;1,0;2,0;3,0') throw new Error('直条旋转后不在允许的朝向里');
  if (!matchesPlacement(4, [[2, 0], [2, 1], [2, 2], [2, 3]])) throw new Error('直条样例应当能对上已有放法');
  const onHole = solve(1, 1, 0, { fixed: [{ id: 4, cells: [[0, 0], [0, 1], [0, 2], [0, 3]] }] });
  if (onHole.ok || !onHole.message) throw new Error('盖住日期的固定块应被拒绝');
  const piled = solve(1, 1, 0, {
    fixed: [
      { id: 4, cells: [[4, 0], [4, 1], [4, 2], [4, 3]] },
      { id: 6, cells: [[4, 0], [4, 1], [4, 2], [5, 0]] }
    ]
  });
  if (piled.ok || !piled.message) throw new Error('重叠的固定块应被拒绝');

  return {
    PIECES: PIECES,
    PIECE_CELL_SUM: PIECE_CELL_SUM,
    USABLE_COUNT: 50,
    PLACEMENT_COUNT: PLACEMENTS.length,
    daysInMonth: daysInMonth,
    cellInfo: cellInfo,
    boardCells: boardCells,
    dateKey: dateKey,
    describeDate: describeDate,
    validateSelection: validateSelection,
    targetCells: targetCells,
    turnShape: turnShape,
    canonicalShape: canonicalShape,
    matchesPlacement: matchesPlacement,
    monthOptions: monthOptions,
    dayOptions: dayOptions,
    weekdayOptions: weekdayOptions,
    SOLUTION_LIMIT: SOLUTION_LIMIT,
    solve: solve
  };
});
