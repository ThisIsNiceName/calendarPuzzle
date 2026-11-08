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
  const replayBtn = document.getElementById('replay');
  const todayBtn = document.getElementById('today');
  const tomorrowBtn = document.getElementById('tomorrow');
  const boardEl = document.getElementById('board');
  if (!form || !monthEl || !dayEl || !weekEl || !solveBtn || !replayBtn || !todayBtn || !tomorrowBtn || !boardEl) {
    setStatus('页面结构不完整。', 'is-bad');
    return;
  }

  const puzzle = window.CalendarPuzzle;
  const repo = window.CalendarStore.createRepository(window.CalendarStore.createLocalStorageBackend());
  const cellMap = new Map();
  let current = null;
  let busy = false;

  function isPlayable(solution) {
    return Boolean(solution && Array.isArray(solution.pieces) && solution.pieces.length === 10 &&
      solution.pieces.every(function (piece) {
        return piece && typeof piece.color === 'string' && Array.isArray(piece.cells) && piece.cells.length > 0;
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
  }

  function clearBoard() {
    cellMap.forEach(function (el) {
      el.classList.remove('filled', 'exposed');
      el.style.background = '';
      el.style.animationDelay = '';
      el.removeAttribute('data-piece');
      el.removeAttribute('data-order');
      el.textContent = el.classList.contains('void') ? '' : (el.dataset.label || '');
    });
  }

  function play(solution) {
    clearBoard();
    void boardEl.offsetWidth;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const covered = new Set();
    solution.pieces.forEach(function (piece, order) {
      piece.cells.forEach(function (cell) {
        const key = cell[0] + ',' + cell[1];
        covered.add(key);
        const el = cellMap.get(key);
        if (!el) return;
        el.classList.add('filled');
        el.style.background = piece.color;
        el.style.animationDelay = (reduce ? 0 : order * 140) + 'ms';
        el.dataset.piece = String(piece.id);
        el.dataset.order = String(order);
        el.textContent = '';
      });
    });
    cellMap.forEach(function (el, key) {
      if (!el.classList.contains('void') && !covered.has(key)) el.classList.add('exposed');
    });
  }

  function showReplay() {
    replayBtn.hidden = false;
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

  function setBusy(value) {
    busy = value;
    solveBtn.disabled = value;
    todayBtn.disabled = value;
    tomorrowBtn.disabled = value;
  }

  function onSolve() {
    if (busy) return;
    const pick = selected();
    const check = puzzle.validateSelection(pick.month, pick.day, pick.weekday);
    if (!check.ok) {
      current = null;
      hideReplay();
      clearBoard();
      setStatus(check.message, 'is-bad');
      return;
    }
    const key = puzzle.dateKey(pick.month, pick.day, pick.weekday);
    const cached = repo.get(key);
    if (isPlayable(cached)) {
      current = cached;
      showReplay();
      setStatus('这一天已经拼过，直接播放。', 'is-good');
      play(cached);
      return;
    }
    setBusy(true);
    current = null;
    hideReplay();
    clearBoard();
    setStatus('正在搜索 ' + puzzle.describeDate(pick.month, pick.day, pick.weekday) + '…');
    window.setTimeout(function () {
      try {
        const result = puzzle.solve(pick.month, pick.day, pick.weekday);
        if (result.solutions) repo.merge(result.solutions);
        const solution = result.solutions && result.solutions[key];
        if (!isPlayable(solution)) {
          current = null;
          hideReplay();
          clearBoard();
          setStatus(result.message || '没有找到拼法。', 'is-bad');
          return;
        }
        current = solution;
        showReplay();
        const ms = result.stats && result.stats.ms;
        const time = ms >= 100 ? '，用时 ' + (ms / 1000).toFixed(1) + ' 秒' : '';
        setStatus('找到一个拼法' + time + '。', 'is-good');
        play(solution);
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

  setOptions(monthEl, puzzle.monthOptions(), 1);
  setOptions(weekEl, puzzle.weekdayOptions(), 0);
  setOptions(dayEl, puzzle.dayOptions(1), 1);
  renderBoard();
  setStatus('点「拼出这一天」开始。');

  monthEl.addEventListener('change', function () {
    const prev = Number(dayEl.value);
    setOptions(dayEl, puzzle.dayOptions(Number(monthEl.value)), prev);
  });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    onSolve();
  });
  replayBtn.addEventListener('click', function () {
    if (busy || !isPlayable(current)) return;
    play(current);
  });
  todayBtn.addEventListener('click', function () {
    applyLocalDate(0);
  });
  tomorrowBtn.addEventListener('click', function () {
    applyLocalDate(1);
  });
})();
