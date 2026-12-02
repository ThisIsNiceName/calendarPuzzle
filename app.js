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
  const trayEl = document.getElementById('tray');
  const trayWrap = document.getElementById('tray-wrap');
  if (!form || !monthEl || !dayEl || !weekEl || !solveBtn || !modePuzzleBtn || !continueBtn || !replayBtn || !backBtn || !othersBtn || !todayBtn || !tomorrowBtn || !dayJumps || !boardEl || !trayEl || !trayWrap) {
    setStatus('页面结构不完整。', 'is-bad');
    return;
  }

  const puzzle = window.CalendarPuzzle;
  const repo = window.CalendarStore.createRepository(window.CalendarStore.createLocalStorageBackend());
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
  const hands = [];
  let current = null;
  let busy = false;
  let puzzleMode = false;
  let continueMode = false;
  let continueList = [];
  let continueIndex = 0;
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
    puzzle.boardCells().forEach(function (cell) {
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
    el.classList.remove('filled', 'exposed', 'settled', 'quick');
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

  function play(solution, stillIds, step = 300) {
    const still = new Set(stillIds);
    const owner = new Map();
    solution.pieces.forEach(function (piece) {
      piece.cells.forEach(function (cell) {
        owner.set(cell[0] + ',' + cell[1], piece.id);
      });
    });
    clearBoard();
    void boardEl.offsetWidth;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let anim = 0;
    solution.pieces.forEach(function (piece) {
      if (still.has(piece.id)) return;
      const delay = reduce ? 0 : anim++ * step;
      piece.cells.forEach(function (cell) {
        const el = cellMap.get(cell[0] + ',' + cell[1]);
        if (!el) return;
        el.style.background = colorById[piece.id];
        el.style.boxShadow = rim(owner, piece.id, cell[0], cell[1]);
        el.dataset.piece = String(piece.id);
        el.textContent = '';
        el.style.animationDelay = delay + 'ms';
        if (step <= 100) el.classList.add('quick');
        el.classList.add('filled');
      });
    });
    cellMap.forEach(function (el, key) {
      if (el.classList.contains('void') || owner.has(key)) return;
      el.classList.add('exposed');
    });
  }

  function paintHands() {
    clearBoard();
    const holes = holeKeySet();
    if (holes) holes.forEach(function (key) { cellMap.get(key).classList.add('exposed', 'settled'); });
    return renderHands(holes);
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

  function handIds() {
    return hands.map(function (hand) { return hand.id; });
  }

  function handById(id) {
    for (let i = 0; i < hands.length; i++) {
      if (hands[i].id === id) return hands[i];
    }
    return null;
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
      if (handById(piece.id)) return;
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

  function leaveContinue() {
    continueMode = false;
    continueList = [];
    continueIndex = 0;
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
    if (gesture) {
      gesture = null;
      cleanupDrag();
    }
    leaveContinue();
    clearHands();
    current = null;
    hideReplay();
    clearBoard();
  }

  function enterPuzzleMode() {
    if (busy || puzzleMode) return;
    applyMode(true);
    resetBoard();
    paintHands();
    setStatus('把拼块拖到棋盘上，再点「继续」。');
  }

  function leavePuzzleMode() {
    if (busy || !puzzleMode) return;
    applyMode(false);
    resetBoard();
    setStatus('点「拼出这一天」开始。');
  }

  function clearHands() {
    hands.forEach(function (hand) {
      trayOrient[hand.id] = hand.shape.map(function (cell) { return [cell[0], cell[1]]; });
    });
    hands.length = 0;
    handLayer.replaceChildren();
    renderTray();
  }

  function rememberHand(id, cells, successMessage) {
    const placement = checkPlacement(id, cells, holeKeySet());
    if (!placement.withinLimit) {
      setStatus('至少一半拼块要留在棋盘内。', 'is-bad');
      return;
    }
    const shape = puzzle.canonicalShape(id, cells);
    if (!shape) {
      setStatus('拼块形状异常。', 'is-bad');
      return;
    }
    const index = hands.findIndex(function (hand) { return hand.id === id; });
    if (index >= 0) hands.splice(index, 1);
    const ordered = cells.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    hands.push({ id: id, cells: ordered, shape: shape });
    leaveContinue();
    current = null;
    hideReplay();
    reportPlacement(paintHands(), successMessage);
    renderTray();
  }

  function removeHand(id) {
    const hand = handById(id);
    if (!hand) return;
    trayOrient[id] = hand.shape.map(function (cell) { return [cell[0], cell[1]]; });
    hands.splice(hands.indexOf(hand), 1);
    leaveContinue();
    current = null;
    hideReplay();
    reportPlacement(paintHands(), '拿回来了。');
    renderTray();
  }

  function onSelectionChange() {
    if (puzzleMode) {
      if (gesture) {
        gesture = null;
        cleanupDrag();
      }
      leaveContinue();
      current = null;
      hideReplay();
      reportPlacement(paintHands(), '已更新要留出的日期格。');
    }
  }

  function coveredByOthers(id, movingId) {
    const set = new Set();
    hands.forEach(function (hand) {
      if (hand.id === id || hand.id === movingId) return;
      hand.cells.forEach(function (cell) {
        set.add(cell[0] + ',' + cell[1]);
      });
    });
    return set;
  }

  function checkPlacement(id, cells, holes, movingId) {
    const occupied = coveredByOthers(id, movingId);
    const conflicts = new Set();
    let outside = 0;
    cells.forEach(function ([r, c], index) {
      const key = r + ',' + c;
      const offBoard = !puzzle.cellInfo(r, c);
      if (offBoard) outside++;
      if (offBoard || (holes && holes.has(key)) || occupied.has(key)) conflicts.add(index);
    });
    return { conflicts, withinLimit: outside * 2 <= cells.length };
  }

  function renderHands(holes, movingId) {
    handLayer.replaceChildren();
    const marked = new Set();
    hands.forEach(function (hand) {
      if (hand.id === movingId) return;
      const { conflicts } = checkPlacement(hand.id, hand.cells, holes, movingId);
      hand.cells.forEach(function ([r, c], index) {
        const bit = document.createElement('div');
        bit.className = 'hand-bit';
        bit.dataset.piece = String(hand.id);
        bit.dataset.r = String(r);
        bit.dataset.c = String(c);
        bit.style.setProperty('--row', r);
        bit.style.setProperty('--col', c);
        bit.style.backgroundColor = colorById[hand.id];
        if (conflicts.has(index)) {
          bit.classList.add('has-conflict');
          marked.add(r + ',' + c);
        }
        handLayer.appendChild(bit);
      });
    });
    return marked.size;
  }

  function reportPlacement(conflicts, message) {
    if (conflicts) setStatus('红叉标出 ' + conflicts + ' 个冲突格。', 'is-bad');
    else setStatus(message);
  }

  function placeShape(shape, r, c) {
    return shape.map(function (cell) {
      return [r + cell[0], c + cell[1]];
    });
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

  function turnPiece(id, from, pivot, shift) {
    const flips = shift ? 1 : 0;
    const rots = shift ? 0 : 1;
    if (from === 'tray') {
      const next = puzzle.canonicalShape(id, puzzle.turnShape(trayOrient[id], flips, rots));
      if (!next) {
        setStatus('拼块形状异常。', 'is-bad');
        return;
      }
      trayOrient[id] = next;
      renderTray();
      reportPlacement(renderHands(holeKeySet()), shift ? '翻好了。' : '转好了。');
      return;
    }
    const hand = handById(id);
    if (!hand || !pivot) return;
    const turned = shift ? flipCells(hand.cells, pivot[0], pivot[1]) : rotateCells(hand.cells, pivot[0], pivot[1]);
    rememberHand(id, turned, shift ? '翻好了。' : '转好了。');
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
    leaveContinue();
    clearHands();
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

  function onContinue() {
    if (busy) return;
    if (!hands.length) {
      setStatus('请先拖一块到棋盘上。');
      return;
    }
    const pick = selected();
    const check = puzzle.validateSelection(pick.month, pick.day, pick.weekday);
    if (!check.ok) {
      setStatus(check.message, 'is-bad');
      return;
    }
    const holes = holeKeySet();
    if (hands.some(function (hand) { return checkPlacement(hand.id, hand.cells, holes).conflicts.size > 0; })) {
      setStatus('请先调整标有红叉的拼块。', 'is-bad');
      return;
    }
    const key = puzzle.dateKey(pick.month, pick.day, pick.weekday);
    const fixed = hands.map(function (hand) {
      return {
        id: hand.id,
        cells: hand.cells.map(function (cell) { return [cell[0], cell[1]]; })
      };
    });
    const sig = tilingSig(fixed);
    setBusy(true);
    setStatus('按已放的拼块继续找 ' + puzzle.describeDate(pick.month, pick.day, pick.weekday) + '…');
    window.setTimeout(function () {
      try {
        const now = selected();
        if (puzzle.dateKey(now.month, now.day, now.weekday) !== key || tilingSig(hands) !== sig) return;
        const result = puzzle.solve(pick.month, pick.day, pick.weekday, { fixed: fixed });
        if (puzzle.dateKey(selected().month, selected().day, selected().weekday) !== key || tilingSig(hands) !== sig) return;
        const fresh = result.solutions && result.solutions[key];
        const list = (fresh && fresh.list ? fresh.list : []).map(bare).filter(isPlayable);
        if (!list.length || !fixedHeld(list, fixed)) {
          leaveContinue();
          current = null;
          hideReplay();
          paintHands();
          const kept = result.message && result.message !== '没有找到拼法。';
          setStatus(kept ? result.message : '按这些块，没有找到拼法。', 'is-bad');
          return;
        }
        continueMode = true;
        continueList = list;
        continueIndex = 0;
        current = continueList[0];
        showReplay();
        const ms = result.stats && result.stats.ms;
        const time = ms >= 100 ? '，用时 ' + (ms / 1000).toFixed(1) + ' 秒' : '';
        let text = '在这些块的位置上找到一个拼法' + time + '。';
        if (fresh.capped) text += '这一天的拼法很多，先记下 ' + continueList.length + ' 种。';
        setStatus(text, 'is-good');
        play(current, handIds(), 100);
      } catch (err) {
        leaveContinue();
        current = null;
        hideReplay();
        paintHands();
        setStatus('搜索出错了。', 'is-bad');
      } finally {
        setBusy(false);
      }
    }, 40);
  }

  function boardMetrics() {
    const origin = cellMap.get('0,0').getBoundingClientRect();
    const right = cellMap.get('0,1').getBoundingClientRect();
    const below = cellMap.get('1,0').getBoundingClientRect();
    return {
      left: origin.left,
      top: origin.top,
      stepX: right.left - origin.left,
      stepY: below.top - origin.top
    };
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
    ghost.style.left = position.left + 'px';
    ghost.style.top = position.top + 'px';
    const overTray = pointIn(trayWrap, event.clientX, event.clientY);
    const conflicts = overTray ? new Set() : checkPlacement(active.id, position.cells, holeKeySet()).conflicts;
    Array.from(ghost.children).forEach(function (bit, index) {
      bit.classList.toggle('has-conflict', conflicts.has(index));
    });
  }

  function dragPosition(active, event, metrics) {
    const left = event.clientX - (active.grab[1] + active.fx) * metrics.stepX;
    const top = event.clientY - (active.grab[0] + active.fy) * metrics.stepY;
    const r = Math.round((top - metrics.top) / metrics.stepY);
    const c = Math.round((left - metrics.left) / metrics.stepX);
    return { left: left, top: top, cells: placeShape(active.shape, r, c) };
  }

  function showOnlyHands() {
    if (!continueMode && !current) return;
    leaveContinue();
    current = null;
    hideReplay();
    paintHands();
  }

  function clearLift() {
    const lifted = trayEl.querySelectorAll('.piece.is-lifting');
    for (let i = 0; i < lifted.length; i++) lifted[i].classList.remove('is-lifting');
  }

  function cleanupDrag(active) {
    document.body.classList.remove('is-dragging');
    hideGhost();
    clearLift();
    if (active && active.moved && active.from === 'board') renderHands(holeKeySet());
  }

  function finishDrop(active, event) {
    if (pointIn(trayWrap, event.clientX, event.clientY)) {
      if (active.from === 'board') {
        removeHand(active.id);
        setStatus('拿回来了。');
      }
      return;
    }
    const { cells } = dragPosition(active, event, boardMetrics());
    rememberHand(active.id, cells, active.from === 'board' ? '挪好了。' : '放下了。');
  }

  function startGesture(event, data, captureEl) {
    gesture = data;
    if (captureEl.setPointerCapture) {
      try { captureEl.setPointerCapture(event.pointerId); } catch (err) { /* 指针已经松开时忽略 */ }
    }
  }

  function onTrayPointerDown(event) {
    if (busy || gesture || (event.button != null && event.button !== 0) || event.isPrimary === false) return;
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
      pointerId: event.pointerId,
      id: id,
      from: 'tray',
      shape: shape.map(function (cell) { return [cell[0], cell[1]]; }),
      grab: grab,
      pivot: null,
      pieceEl: pieceEl,
      startX: event.clientX,
      startY: event.clientY,
      fx: fx,
      fy: fy,
      moved: false
    }, trayEl);
  }

  function onBoardPointerDown(event) {
    if (busy || gesture || (event.button != null && event.button !== 0) || event.isPrimary === false) return;
    const cell = event.target.closest('.hand-bit');
    if (!cell || !handLayer.contains(cell)) return;
    const id = Number(cell.dataset.piece);
    const hand = handById(id);
    if (!hand) return;
    event.preventDefault();
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    let minR = hand.cells[0][0];
    let minC = hand.cells[0][1];
    hand.cells.forEach(function (item) {
      if (item[0] < minR) minR = item[0];
      if (item[1] < minC) minC = item[1];
    });
    const rect = cell.getBoundingClientRect();
    startGesture(event, {
      pointerId: event.pointerId,
      id: id,
      from: 'board',
      shape: hand.shape.map(function (item) { return [item[0], item[1]]; }),
      grab: [r - minR, c - minC],
      pivot: [r, c],
      pieceEl: null,
      startX: event.clientX,
      startY: event.clientY,
      fx: rect.width ? (event.clientX - rect.left) / rect.width : 0.5,
      fy: rect.height ? (event.clientY - rect.top) / rect.height : 0.5,
      moved: false
    }, boardEl);
  }

  function onPointerMove(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.moved && dx * dx + dy * dy < 36) return;
    if (!gesture.moved) {
      gesture.moved = true;
      showOnlyHands();
      if (gesture.from === 'board') renderHands(holeKeySet(), gesture.id);
      else if (gesture.pieceEl) gesture.pieceEl.classList.add('is-lifting');
      buildGhost(gesture);
      document.body.classList.add('is-dragging');
    }
    if (event.cancelable) event.preventDefault();
    moveGhost(gesture, event);
  }

  function onPointerUp(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const active = gesture;
    gesture = null;
    cleanupDrag(active);
    if (!active.moved) {
      turnPiece(active.id, active.from, active.pivot, event.shiftKey);
      return;
    }
    finishDrop(active, event);
  }

  function onPointerCancel(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const active = gesture;
    gesture = null;
    cleanupDrag(active);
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
    if (busy || !isPlayable(current)) return;
    if (continueMode) play(current, handIds(), 100);
    else play(current);
  });
  othersBtn.addEventListener('click', function () {
    if (busy) return;
    const pick = selected();
    const check = puzzle.validateSelection(pick.month, pick.day, pick.weekday);
    if (!check.ok) {
      setStatus(check.message, 'is-bad');
      return;
    }
    if (puzzleMode) {
      if (continueList.length < 2) {
        setStatus(continueList.length ? '没有更多。' : '请先点「继续」。');
        return;
      }
      continueIndex = (continueIndex + 1) % continueList.length;
      current = continueList[continueIndex];
      setStatus('另一种拼法。');
      play(current, handIds(), 100);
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
    leaveContinue();
    clearHands();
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
  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerCancel);
})();
