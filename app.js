(function () {
  'use strict';

  const statusEl = document.getElementById('status');

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.classList.remove('is-good', 'is-bad');
    if (kind) statusEl.classList.add(kind);
  }

  if (!window.CalendarPuzzle || !window.CalendarStore) {
    setStatus('拼图脚本没有载入。', 'is-bad');
    return;
  }

  const form = document.getElementById('picker');
  const monthEl = document.getElementById('month');
  const dayEl = document.getElementById('day');
  const weekEl = document.getElementById('weekday');
  const solveBtn = document.getElementById('solve');
  const modePuzzleBtn = document.getElementById('mode-puzzle');
  const continueBtn = document.getElementById('continue');
  const replayBtn = document.getElementById('replay');
  const backBtn = document.getElementById('back');
  const othersBtn = document.getElementById('others');
  const todayBtn = document.getElementById('today');
  const tomorrowBtn = document.getElementById('tomorrow');
  const dayJumps = document.getElementById('day-jumps');
  const boardEl = document.getElementById('board');
  const boardBed = boardEl && boardEl.closest('.board-bed');
  const boardStage = boardBed && boardBed.closest('.board-stage');
  const trayEl = document.getElementById('tray');
  const trayWrap = document.getElementById('tray-wrap');
  if (!form || !monthEl || !dayEl || !weekEl || !solveBtn || !modePuzzleBtn || !continueBtn || !replayBtn || !backBtn || !othersBtn || !todayBtn || !tomorrowBtn || !dayJumps || !boardStage || !trayEl || !trayWrap) {
    setStatus('页面结构不完整。', 'is-bad');
    return;
  }

  const puzzle = window.CalendarPuzzle;
  const repo = window.CalendarStore.createRepository(window.CalendarStore.createLocalStorageBackend());
  const boardCells = puzzle.boardCells();
  const boardRows = Math.max(...boardCells.map(function (cell) { return cell.r; })) + 1;
  const boardCols = Math.max(...boardCells.map(function (cell) { return cell.c; })) + 1;
  const edgeTolerance = 1e-7;
  const touchHoldMs = 500;
  const cellMap = new Map();
  const shown = {};
  const colorById = {};
  const trayOrient = {};
  puzzle.PIECES.forEach(function (piece) {
    colorById[piece.id] = piece.color;
    trayOrient[piece.id] = puzzle.canonicalShape(piece.id, piece.cells) || piece.cells.map(function (cell) {
      return [cell[0], cell[1]];
    });
  });
  const placements = new Map();
  let current = null;
  let busy = false;
  let puzzleMode = false;
  let gesture = null;

  const handLayer = document.createElement('div');
  handLayer.className = 'hand-layer';

  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.hidden = true;
  ghost.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ghost);

  function isPlayable(solution) {
    return Boolean(solution && Array.isArray(solution.pieces) && solution.pieces.length === 10 &&
      solution.pieces.every(function (piece) {
        return piece && colorById[piece.id] && Array.isArray(piece.cells) && piece.cells.length > 0;
      }));
  }

  function setOptions(select, options, selected) {
    select.replaceChildren();
    options.forEach(function (opt) {
      const node = document.createElement('option');
      node.value = String(opt.value);
      node.textContent = opt.label;
      select.appendChild(node);
    });
    if (selected != null && Array.prototype.some.call(select.options, function (opt) {
      return opt.value === String(selected);
    })) {
      select.value = String(selected);
    }
  }

  function renderBoard() {
    boardEl.replaceChildren();
    cellMap.clear();
    boardCells.forEach(function (cell) {
      const el = document.createElement('div');
      const key = cell.r + ',' + cell.c;
      el.className = cell.label ? 'cell' : 'cell void';
      el.dataset.r = String(cell.r);
      el.dataset.c = String(cell.c);
      if (cell.label) {
        el.dataset.label = cell.label;
        el.textContent = cell.label;
        if (cell.label.length > 2) el.classList.add('compact');
      } else {
        el.setAttribute('aria-hidden', 'true');
      }
      boardEl.appendChild(el);
      cellMap.set(key, el);
    });
    boardEl.appendChild(handLayer);
  }

  function clearCell(el) {
    el.classList.remove('filled', 'exposed', 'settled');
    el.style.background = '';
    el.style.boxShadow = '';
    el.style.animationDelay = '';
    el.removeAttribute('data-piece');
    el.removeAttribute('data-order');
    el.textContent = el.classList.contains('void') ? '' : (el.dataset.label || '');
  }

  function clearBoard() {
    cellMap.forEach(clearCell);
  }

  function rim(owner, id, r, c) {
    function open(rr, cc) {
      return owner.get(rr + ',' + cc) !== id;
    }
    const parts = [];
    if (open(r - 1, c)) parts.push('inset 0 1px 1px rgba(255,255,255,0.42)');
    if (open(r, c - 1)) parts.push('inset 1px 0 1px rgba(255,255,255,0.3)');
    if (open(r + 1, c)) parts.push('inset 0 -1px 1px rgba(40,18,6,0.34)');
    if (open(r, c + 1)) parts.push('inset -1px 0 1px rgba(40,18,6,0.3)');
    return parts.join(', ');
  }

  function play(solution) {
    const owner = new Map();
    solution.pieces.forEach(function (piece) {
      piece.cells.forEach(function (cell) {
        owner.set(cell[0] + ',' + cell[1], piece.id);
      });
    });
    clearBoard();
    void boardEl.offsetWidth;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    solution.pieces.forEach(function (piece, index) {
      const delay = reduce ? 0 : index * 300;
      piece.cells.forEach(function (cell) {
        const el = cellMap.get(cell[0] + ',' + cell[1]);
        if (!el) return;
        el.style.background = colorById[piece.id];
        el.style.boxShadow = rim(owner, piece.id, cell[0], cell[1]);
        el.dataset.piece = String(piece.id);
        el.textContent = '';
        el.style.animationDelay = delay + 'ms';
        el.classList.add('filled');
      });
    });
    cellMap.forEach(function (el, key) {
      if (el.classList.contains('void') || owner.has(key)) return;
      el.classList.add('exposed');
    });
  }

  function paintPuzzle(animationDelays) {
    clearBoard();
    const holes = holeKeySet();
    if (holes) holes.forEach(function (key) { cellMap.get(key).classList.add('exposed', 'settled'); });
    const conflicts = renderPlacements(holes, null, animationDelays);
    const full = puzzleIsFull(holes, conflicts);
    continueBtn.textContent = full ? '换一种' : '继续';
    return conflicts;
  }

  function showReplay() {
    replayBtn.hidden = puzzleMode;
  }

  function hideReplay() {
    replayBtn.hidden = true;
  }

  function selected() {
    return {
      month: Number(monthEl.value),
      day: Number(dayEl.value),
      weekday: Number(weekEl.value)
    };
  }

  function holeKeySet() {
    const pick = selected();
    const check = puzzle.validateSelection(pick.month, pick.day, pick.weekday);
    if (!check.ok) return null;
    const set = new Set();
    puzzle.targetCells(pick.month, pick.day, pick.weekday).forEach(function (cell) {
      set.add(cell[0] + ',' + cell[1]);
    });
    return set;
  }

  function shapeBounds(shape) {
    let maxR = 0;
    let maxC = 0;
    shape.forEach(function (cell) {
      if (cell[0] > maxR) maxR = cell[0];
      if (cell[1] > maxC) maxC = cell[1];
    });
    return { rows: maxR + 1, cols: maxC + 1 };
  }

  function renderTray() {
    trayEl.replaceChildren();
    puzzle.PIECES.forEach(function (piece) {
      if (placements.has(piece.id)) return;
      const shape = trayOrient[piece.id];
      const bounds = shapeBounds(shape);
      const el = document.createElement('div');
      el.className = 'piece';
      el.dataset.id = String(piece.id);
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', '拼块 ' + piece.id);
      el.style.gridTemplateRows = 'repeat(' + bounds.rows + ', 26px)';
      el.style.gridTemplateColumns = 'repeat(' + bounds.cols + ', 26px)';
      shape.forEach(function (cell) {
        const bit = document.createElement('span');
        bit.className = 'bit';
        bit.dataset.sr = String(cell[0]);
        bit.dataset.sc = String(cell[1]);
        bit.style.gridRow = String(cell[0] + 1);
        bit.style.gridColumn = String(cell[1] + 1);
        bit.style.background = colorById[piece.id];
        el.appendChild(bit);
      });
      trayEl.appendChild(el);
    });
  }

  function applyMode(on) {
    puzzleMode = on;
    boardEl.classList.toggle('is-manual', on);
    solveBtn.hidden = on;
    modePuzzleBtn.hidden = on;
    dayJumps.hidden = on;
    continueBtn.hidden = !on;
    backBtn.hidden = !on;
    trayWrap.hidden = !on;
    if (on) hideReplay();
  }

  function resetBoard() {
    endGesture();
    clearPlacements();
    current = null;
    hideReplay();
    clearBoard();
  }

  function enterPuzzleMode() {
    if (busy || puzzleMode) return;
    applyMode(true);
    resetBoard();
    paintPuzzle();
    setStatus('可自行摆放，也可直接点「继续」。');
  }

  function leavePuzzleMode() {
    if (busy || !puzzleMode) return;
    applyMode(false);
    resetBoard();
    setStatus('点「拼出这一天」开始。');
  }

  function clearPlacements() {
    placements.forEach(function (piece) {
      trayOrient[piece.id] = piece.shape;
    });
    placements.clear();
    handLayer.replaceChildren();
    renderTray();
  }

  function placeByHand(piece, message) {
    placements.delete(piece.id);
    placements.set(piece.id, piece);
    reportPlacement(paintPuzzle(), piece.kind === 'parked' ? '已暂放。' : message);
    renderTray();
  }

  function returnToTray(id) {
    const piece = placements.get(id);
    if (piece) {
      trayOrient[id] = piece.shape;
      placements.delete(id);
      reportPlacement(paintPuzzle(), '已放回拼块盘。');
      renderTray();
    } else {
      setStatus('已放回拼块盘。');
    }
  }

  function onSelectionChange() {
    if (!puzzleMode) return;
    endGesture();
    reportPlacement(paintPuzzle(), '已更新要留出的日期格。');
  }

  function gridConflicts(pieces, holes) {
    const occupied = new Set();
    const conflicts = new Set();
    for (const piece of pieces) {
      if (piece.kind !== 'grid') continue;
      cellsAt(piece).forEach(function ([r, c]) {
        const key = r + ',' + c;
        if (!puzzle.cellInfo(r, c) || occupied.has(key) || (holes && holes.has(key))) conflicts.add(key);
        occupied.add(key);
      });
    }
    return conflicts;
  }

  function puzzleIsFull(holes, conflicts) {
    return Boolean(holes && !conflicts.size && placements.size === puzzle.PIECES.length &&
      Array.from(placements.values()).every(function (piece) { return piece.kind === 'grid'; }));
  }

  function renderPlacements(holes, movingId, animationDelays) {
    handLayer.replaceChildren();
    const visible = Array.from(placements.values()).filter(function (piece) { return piece.id !== movingId; });
    const conflicts = gridConflicts(visible, holes);
    visible.forEach(function (piece) {
      piece.shape.forEach(function ([dr, dc]) {
        const r = piece.row + dr;
        const c = piece.col + dc;
        const bit = document.createElement('div');
        bit.className = 'hand-bit';
        bit.dataset.piece = String(piece.id);
        bit.dataset.sr = String(dr);
        bit.dataset.sc = String(dc);
        bit.style.setProperty('--row', r);
        bit.style.setProperty('--col', c);
        bit.style.backgroundColor = colorById[piece.id];
        if (piece.kind === 'grid' && conflicts.has(r + ',' + c)) {
          bit.classList.add('has-conflict');
        }
        if (animationDelays && animationDelays.has(piece.id)) {
          bit.style.animationDelay = animationDelays.get(piece.id) + 'ms';
          bit.classList.add('is-dropping');
        }
        handLayer.appendChild(bit);
      });
    });
    return conflicts;
  }

  function reportPlacement(conflicts, message) {
    if (conflicts.size) setStatus('红叉标出 ' + conflicts.size + ' 个冲突格。', 'is-bad');
    else setStatus(message);
  }

  function cellsAt(piece) {
    return piece.shape.map(function ([r, c]) {
      return [piece.row + r, piece.col + c];
    });
  }

  function shapeOrigin(cells) {
    return [
      Math.min(...cells.map(function (cell) { return cell[0]; })),
      Math.min(...cells.map(function (cell) { return cell[1]; }))
    ];
  }

  function placementAt(position) {
    const snapped = { ...position, row: Math.round(position.row), col: Math.round(position.col) };
    const gridHits = cellsAt(snapped).filter(function ([r, c]) { return puzzle.cellInfo(r, c); }).length;
    if (gridHits >= 2) return { ...snapped, kind: 'grid', manual: true };
    return { ...position, kind: 'parked', manual: false };
  }

  function rotateCells(cells, pr, pc) {
    return cells.map(function (cell) {
      const dr = cell[0] - pr;
      const dc = cell[1] - pc;
      return [pr + dc, pc - dr];
    });
  }

  function flipCells(cells, pr, pc) {
    return cells.map(function (cell) {
      return [cell[0], pc - (cell[1] - pc)];
    });
  }

  function turnPiece(id, from, pivot, flip) {
    if (from === 'tray') {
      const flips = flip ? 1 : 0;
      const rots = flip ? 0 : 1;
      const next = puzzle.canonicalShape(id, puzzle.turnShape(trayOrient[id], flips, rots));
      if (!next) {
        setStatus('拼块形状异常。', 'is-bad');
        return;
      }
      trayOrient[id] = next;
      renderTray();
      reportPlacement(gridConflicts(placements.values(), holeKeySet()), flip ? '翻好了。' : '转好了。');
      return next;
    }
    const piece = placements.get(id);
    if (!piece) return;
    const turned = flip ? flipCells(piece.shape, pivot[0], pivot[1]) : rotateCells(piece.shape, pivot[0], pivot[1]);
    const shape = puzzle.canonicalShape(id, turned);
    if (!shape) {
      setStatus('拼块形状异常。', 'is-bad');
      return;
    }
    const [row, col] = shapeOrigin(turned);
    const next = placementAt({ id: id, shape: shape, row: piece.row + row, col: piece.col + col });
    if (areaOnBoard(next, boardMetrics().bounds) + edgeTolerance < shape.length) {
      setStatus(flip ? '翻转会越出底板边框。' : '旋转会越出底板边框。', 'is-bad');
      return;
    }
    placeByHand(next, flip ? '翻好了。' : '转好了。');
    return shape;
  }

  function localDate(offsetDays) {
    const now = new Date();
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
    return {
      month: date.getMonth() + 1,
      day: date.getDate(),
      weekday: date.getDay()
    };
  }

  function applyLocalDate(offsetDays) {
    if (busy) return;
    const pick = localDate(offsetDays);
    setOptions(monthEl, puzzle.monthOptions(), pick.month);
    setOptions(dayEl, puzzle.dayOptions(pick.month), pick.day);
    weekEl.value = String(pick.weekday);
    onSolve();
  }

  function storedList(entry) {
    if (!entry) return [];
    if (Array.isArray(entry.list) && entry.list.length) {
      return entry.list.filter(isPlayable);
    }
    if (isPlayable(entry)) return [{ pieces: entry.pieces }];
    return [];
  }

  function tilingSig(pieces) {
    return pieces.map(function (piece) {
      return piece.id + ':' + piece.cells.map(function (cell) {
        return cell[0] + ',' + cell[1];
      }).join(';');
    }).sort().join('|');
  }

  function sameCells(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false;
    }
    return true;
  }

  function bare(item) {
    return {
      pieces: item.pieces.map(function (piece) {
        return {
          id: piece.id,
          cells: piece.cells.map(function (cell) { return [cell[0], cell[1]]; })
        };
      })
    };
  }

  function combineLists(previous, fresh) {
    const cap = puzzle.SOLUTION_LIMIT || 20;
    const out = [];
    const seen = new Set();
    function add(item) {
      if (!isPlayable(item) || out.length >= cap) return;
      const sig = tilingSig(item.pieces);
      if (seen.has(sig)) return;
      seen.add(sig);
      out.push({ pieces: item.pieces });
    }
    previous.forEach(add);
    fresh.forEach(add);
    return out;
  }

  function setBusy(value) {
    busy = value;
    solveBtn.disabled = value;
    modePuzzleBtn.disabled = value;
    continueBtn.disabled = value;
    backBtn.disabled = value;
    othersBtn.disabled = value;
    replayBtn.disabled = value;
    todayBtn.disabled = value;
    tomorrowBtn.disabled = value;
  }

  function onSolve() {
    if (busy) return;
    clearPlacements();
    current = null;
    hideReplay();
    const pick = selected();
    const check = puzzle.validateSelection(pick.month, pick.day, pick.weekday);
    if (!check.ok) {
      clearBoard();
      setStatus(check.message, 'is-bad');
      return;
    }
    const key = puzzle.dateKey(pick.month, pick.day, pick.weekday);
    const cached = repo.get(key);
    const saved = storedList(cached);
    if (cached && Array.isArray(cached.list) && saved.length) {
      shown[key] = 0;
      current = saved[0];
      showReplay();
      setStatus('这一天已经拼过，直接播放。', 'is-good');
      play(current);
      return;
    }
    setBusy(true);
    clearBoard();
    setStatus('正在搜索 ' + puzzle.describeDate(pick.month, pick.day, pick.weekday) + '…');
    window.setTimeout(function () {
      try {
        const result = puzzle.solve(pick.month, pick.day, pick.weekday);
        const fresh = result.solutions && result.solutions[key];
        const list = fresh ? combineLists(saved, fresh.list || []) : [];
        if (!list.length) {
          current = null;
          hideReplay();
          clearBoard();
          setStatus(result.message || '没有找到拼法。', 'is-bad');
          return;
        }
        const entry = {
          month: pick.month,
          day: pick.day,
          weekday: pick.weekday,
          pieces: list[0].pieces,
          list: list,
          capped: Boolean(fresh && fresh.capped)
        };
        const stored = {};
        stored[key] = entry;
        repo.merge(stored);
        shown[key] = 0;
        current = list[0];
        showReplay();
        const ms = result.stats && result.stats.ms;
        const time = ms >= 100 ? '，用时 ' + (ms / 1000).toFixed(1) + ' 秒' : '';
        let text = '找到一个拼法' + time + '。';
        if (entry.capped) text += '这一天的拼法很多，先记下 ' + list.length + ' 种。';
        setStatus(text, 'is-good');
        play(current);
      } catch (err) {
        current = null;
        hideReplay();
        clearBoard();
        setStatus('搜索出错了。', 'is-bad');
      } finally {
        setBusy(false);
      }
    }, 40);
  }

  function fixedHeld(list, fixed) {
    return list.every(function (item) {
      return fixed.every(function (piece) {
        for (let i = 0; i < item.pieces.length; i++) {
          if (item.pieces[i].id === piece.id) return sameCells(item.pieces[i].cells, piece.cells);
        }
        return false;
      });
    });
  }

  function applyPuzzleSolution(solution, fixed) {
    const fixedIds = new Set(fixed.map(function (piece) { return piece.id; }));
    const delays = new Map();
    const next = solution.pieces.map(function (piece) {
      const previous = placements.get(piece.id);
      if (fixedIds.has(piece.id)) return previous;
      const shape = puzzle.canonicalShape(piece.id, piece.cells);
      if (!shape) throw new Error('求解结果中的拼块形状异常');
      const [row, col] = shapeOrigin(piece.cells);
      if (!previous || previous.kind !== 'grid' || !sameCells(cellsAt(previous), piece.cells)) {
        delays.set(piece.id, delays.size * 100);
      }
      return { id: piece.id, shape: shape, row: row, col: col, kind: 'grid', manual: false };
    });
    placements.clear();
    next.forEach(function (piece) { placements.set(piece.id, piece); });
    paintPuzzle(delays);
    renderTray();
  }

  function onContinue() {
    if (busy || gesture || !puzzleMode) return;
    const pick = selected();
    const check = puzzle.validateSelection(pick.month, pick.day, pick.weekday);
    if (!check.ok) {
      setStatus(check.message, 'is-bad');
      return;
    }
    const holes = holeKeySet();
    const full = puzzleIsFull(holes, gridConflicts(placements.values(), holes));
    const manual = Array.from(placements.values()).filter(function (piece) {
      return piece.kind === 'grid' && piece.manual;
    });
    if (!full && gridConflicts(manual, holes).size) {
      setStatus('请先调整有冲突的手摆拼块。', 'is-bad');
      return;
    }
    const key = puzzle.dateKey(pick.month, pick.day, pick.weekday);
    const fixed = full ? [] : manual.map(function (piece) {
      return { id: piece.id, cells: cellsAt(piece) };
    });
    const previousLayout = full ? tilingSig(Array.from(placements.values(), function (piece) {
      return { id: piece.id, cells: cellsAt(piece) };
    })) : '';
    setBusy(true);
    setStatus(full ? '正在找另一种拼法…' : '正在补齐 ' + puzzle.describeDate(pick.month, pick.day, pick.weekday) + '…');
    window.setTimeout(function () {
      try {
        const now = selected();
        if (puzzle.dateKey(now.month, now.day, now.weekday) !== key) return;
        const result = puzzle.solve(pick.month, pick.day, pick.weekday, { fixed: fixed });
        const fresh = result.solutions && result.solutions[key];
        const list = (fresh && fresh.list ? fresh.list : []).map(bare).filter(isPlayable);
        if (!list.length || !fixedHeld(list, fixed)) {
          const message = fixed.length && result.message === '没有找到拼法。'
            ? '按这些手摆拼块，没有找到拼法。' : result.message;
          setStatus(message || '没有找到拼法。', 'is-bad');
          return;
        }
        const index = full ? list.findIndex(function (item) { return tilingSig(item.pieces) === previousLayout; }) : -1;
        if (index >= 0 && list.length === 1) {
          setStatus('这一天只有当前这一种拼法。');
          return;
        }
        applyPuzzleSolution(list[(index + 1) % list.length], fixed);
        setStatus(full ? '换了一种拼法。' : '已拼好，可以直接拖动拼块。', 'is-good');
      } catch (err) {
        setStatus('搜索出错了。', 'is-bad');
      } finally {
        setBusy(false);
      }
    }, 40);
  }

  function boardMetrics() {
    const board = boardEl.getBoundingClientRect();
    const bed = boardBed.getBoundingClientRect();
    const border = window.getComputedStyle(boardBed);
    const stepX = board.width / boardCols;
    const stepY = board.height / boardRows;
    return {
      left: board.left,
      top: board.top,
      stepX: stepX,
      stepY: stepY,
      bounds: {
        left: (bed.left + parseFloat(border.borderLeftWidth) - board.left) / stepX,
        right: (bed.right - parseFloat(border.borderRightWidth) - board.left) / stepX,
        top: (bed.top + parseFloat(border.borderTopWidth) - board.top) / stepY,
        bottom: (bed.bottom - parseFloat(border.borderBottomWidth) - board.top) / stepY
      }
    };
  }

  function areaOnBoard(position, bounds) {
    return cellsAt(position).reduce(function (area, [r, c]) {
      const width = Math.max(0, Math.min(c + 1, bounds.right) - Math.max(c, bounds.left));
      const height = Math.max(0, Math.min(r + 1, bounds.bottom) - Math.max(r, bounds.top));
      return area + width * height;
    }, 0);
  }

  function pointIn(el, x, y) {
    const rect = el.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function topLeftCell(shape) {
    let best = shape[0];
    for (let i = 1; i < shape.length; i++) {
      const cell = shape[i];
      if (cell[0] < best[0] || (cell[0] === best[0] && cell[1] < best[1])) best = cell;
    }
    return [best[0], best[1]];
  }

  function hideGhost() {
    ghost.hidden = true;
    ghost.replaceChildren();
  }

  function buildGhost(active) {
    const metrics = boardMetrics();
    const bounds = shapeBounds(active.shape);
    ghost.style.gridTemplateColumns = 'repeat(' + bounds.cols + ', ' + metrics.stepX + 'px)';
    ghost.style.gridTemplateRows = 'repeat(' + bounds.rows + ', ' + metrics.stepY + 'px)';
    ghost.replaceChildren();
    active.shape.forEach(function (cell) {
      const bit = document.createElement('span');
      bit.className = 'drag-ghost-bit';
      bit.style.gridRow = String(cell[0] + 1);
      bit.style.gridColumn = String(cell[1] + 1);
      bit.style.background = colorById[active.id];
      ghost.appendChild(bit);
    });
    ghost.hidden = false;
  }

  function moveGhost(active, event) {
    const metrics = boardMetrics();
    const position = dragPosition(active, event, metrics);
    ghost.style.left = (metrics.left + position.col * metrics.stepX) + 'px';
    ghost.style.top = (metrics.top + position.row * metrics.stepY) + 'px';

    const candidate = dropCandidate(position, metrics.bounds, event);
    const cells = candidate && candidate.kind === 'grid' ? cellsAt(candidate) : [];
    const conflicts = cells.length ? gridConflicts([
      ...Array.from(placements.values()).filter(function (piece) { return piece.id !== active.id; }),
      candidate
    ], holeKeySet()) : new Set();
    Array.from(ghost.children).forEach(function (bit, index) {
      const cell = cells[index];
      bit.classList.toggle('has-conflict', Boolean(cell && conflicts.has(cell.join(','))));
    });
  }

  function dragPosition(active, event, metrics) {
    return {
      id: active.id,
      shape: active.shape,
      row: (event.clientY - metrics.top) / metrics.stepY - active.grab[0] - active.fy,
      col: (event.clientX - metrics.left) / metrics.stepX - active.grab[1] - active.fx
    };
  }

  function clearLift() {
    const lifted = trayEl.querySelectorAll('.piece.is-lifting');
    for (let i = 0; i < lifted.length; i++) lifted[i].classList.remove('is-lifting');
  }

  function cleanupDrag() {
    document.body.classList.remove('is-dragging');
    hideGhost();
    clearLift();
  }

  function endGesture() {
    const active = gesture;
    if (!active) return;
    gesture = null;
    window.clearTimeout(active.holdTimer);
    cleanupDrag();
    return active;
  }

  function dropCandidate(position, bounds, event) {
    if (pointIn(trayWrap, event.clientX, event.clientY) ||
      areaOnBoard(position, bounds) <= edgeTolerance) return null;
    return placementAt(position);
  }

  function finishDrop(active, event) {
    const metrics = boardMetrics();
    const position = dragPosition(active, event, metrics);
    const candidate = dropCandidate(position, metrics.bounds, event);
    if (!candidate) {
      returnToTray(active.id);
      return;
    }
    placeByHand(candidate, active.from === 'board' ? '挪好了。' : '放下了。');
  }

  function suppressPuzzleHold(event) {
    if (puzzleMode) event.preventDefault();
  }

  function startGesture(event, data, captureEl) {
    handLayer.querySelectorAll('.is-dropping').forEach(function (bit) { bit.classList.remove('is-dropping'); });
    const active = {
      ...data,
      pointerId: event.pointerId,
      isTouch: event.pointerType === 'touch',
      startTime: event.timeStamp,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      holdTriggered: false
    };
    gesture = active;
    if (active.isTouch) {
      active.holdTimer = window.setTimeout(function () {
        if (gesture !== active || active.moved) return;
        active.holdTriggered = true;
        const shape = turnPiece(active.id, active.from, active.grab, true);
        if (shape) {
          // Follow the same grabbed square after mirroring.
          active.grab = [active.grab[0], shapeBounds(shape).cols - 1 - active.grab[1]];
          active.shape = shape;
        }
      }, touchHoldMs);
    }
    if (captureEl.setPointerCapture) {
      try { captureEl.setPointerCapture(event.pointerId); } catch (err) { /* 指针已经松开时忽略 */ }
    }
  }

  function onTrayPointerDown(event) {
    if (!puzzleMode || busy || gesture || (event.button != null && event.button !== 0) || event.isPrimary === false) return;
    const pieceEl = event.target.closest('.piece');
    if (!pieceEl || !trayEl.contains(pieceEl)) return;
    event.preventDefault();
    const id = Number(pieceEl.dataset.id);
    const shape = trayOrient[id];
    if (!shape) return;
    const bit = event.target.closest('.bit');
    let grab;
    let fx = 0.5;
    let fy = 0.5;
    if (bit && pieceEl.contains(bit)) {
      grab = [Number(bit.dataset.sr), Number(bit.dataset.sc)];
      const rect = bit.getBoundingClientRect();
      fx = rect.width ? (event.clientX - rect.left) / rect.width : 0.5;
      fy = rect.height ? (event.clientY - rect.top) / rect.height : 0.5;
    } else {
      grab = topLeftCell(shape);
    }
    startGesture(event, {
      id: id,
      from: 'tray',
      shape: shape,
      grab: grab,
      fx: fx,
      fy: fy
    }, trayEl);
  }

  function onBoardPointerDown(event) {
    if (!puzzleMode || busy || gesture || (event.button != null && event.button !== 0) || event.isPrimary === false) return;
    const cell = event.target.closest('.hand-bit');
    if (!cell || !handLayer.contains(cell)) return;
    const id = Number(cell.dataset.piece);
    const piece = placements.get(id);
    if (!piece) return;
    event.preventDefault();
    const rect = cell.getBoundingClientRect();
    startGesture(event, {
      id: id,
      from: 'board',
      shape: piece.shape,
      grab: [Number(cell.dataset.sr), Number(cell.dataset.sc)],
      fx: rect.width ? (event.clientX - rect.left) / rect.width : 0.5,
      fy: rect.height ? (event.clientY - rect.top) / rect.height : 0.5
    }, boardEl);
  }

  function movedEnough(active, event) {
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    const threshold = active.isTouch ? 8 : 6;
    return dx * dx + dy * dy >= threshold * threshold;
  }

  function onPointerMove(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (!gesture.moved && !movedEnough(gesture, event)) return;
    if (!gesture.moved) {
      gesture.moved = true;
      window.clearTimeout(gesture.holdTimer);
      if (gesture.from === 'board') renderPlacements(holeKeySet(), gesture.id);
      else {
        const pieceEl = trayEl.querySelector('.piece[data-id="' + gesture.id + '"]');
        if (pieceEl) pieceEl.classList.add('is-lifting');
      }
      buildGhost(gesture);
      document.body.classList.add('is-dragging');
    }
    if (event.cancelable) event.preventDefault();
    moveGhost(gesture, event);
  }

  function onPointerUp(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const active = endGesture();
    if (active.moved || movedEnough(active, event)) {
      finishDrop(active, event);
      return;
    }
    if (active.holdTriggered) return;
    const held = active.isTouch && event.timeStamp - active.startTime >= touchHoldMs;
    turnPiece(active.id, active.from, active.grab, event.shiftKey || held);
  }

  function onPointerCancel(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const active = endGesture();
    if (active.moved && active.from === 'board') renderPlacements(holeKeySet());
  }

  setOptions(monthEl, puzzle.monthOptions(), 1);
  setOptions(weekEl, puzzle.weekdayOptions(), 0);
  setOptions(dayEl, puzzle.dayOptions(1), 1);
  renderBoard();
  renderTray();
  setStatus('点「拼出这一天」开始。');

  monthEl.addEventListener('change', function () {
    const prev = Number(dayEl.value);
    setOptions(dayEl, puzzle.dayOptions(Number(monthEl.value)), prev);
    onSelectionChange();
  });
  dayEl.addEventListener('change', onSelectionChange);
  weekEl.addEventListener('change', onSelectionChange);
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (puzzleMode) return;
    onSolve();
  });
  modePuzzleBtn.addEventListener('click', enterPuzzleMode);
  continueBtn.addEventListener('click', onContinue);
  backBtn.addEventListener('click', leavePuzzleMode);
  replayBtn.addEventListener('click', function () {
    if (busy || puzzleMode || !isPlayable(current)) return;
    play(current);
  });
  othersBtn.addEventListener('click', function () {
    if (busy || puzzleMode) return;
    const pick = selected();
    const check = puzzle.validateSelection(pick.month, pick.day, pick.weekday);
    if (!check.ok) {
      setStatus(check.message, 'is-bad');
      return;
    }
    const key = puzzle.dateKey(pick.month, pick.day, pick.weekday);
    const list = storedList(repo.get(key));
    if (!list.length) {
      setStatus('请先拼出这一天。');
      return;
    }
    if (list.length < 2) {
      setStatus('没有更多。');
      return;
    }
    const prev = Object.prototype.hasOwnProperty.call(shown, key) ? shown[key] : -1;
    const next = (prev + 1) % list.length;
    shown[key] = next;
    clearPlacements();
    current = list[next];
    showReplay();
    setStatus('另一种拼法。');
    play(current);
  });
  todayBtn.addEventListener('click', function () {
    applyLocalDate(0);
  });
  tomorrowBtn.addEventListener('click', function () {
    applyLocalDate(1);
  });
  trayEl.addEventListener('pointerdown', onTrayPointerDown);
  boardEl.addEventListener('pointerdown', onBoardPointerDown);
  [boardStage, trayWrap].forEach(function (surface) {
    surface.addEventListener('contextmenu', suppressPuzzleHold);
    surface.addEventListener('selectstart', suppressPuzzleHold);
  });
  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerCancel);
  document.addEventListener('lostpointercapture', onPointerCancel);
})();
