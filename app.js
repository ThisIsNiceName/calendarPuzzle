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
  const othersBtn = document.getElementById('others');
  const todayBtn = document.getElementById('today');
  const tomorrowBtn = document.getElementById('tomorrow');
  const boardEl = document.getElementById('board');
  if (!form || !monthEl || !dayEl || !weekEl || !solveBtn || !replayBtn || !othersBtn || !todayBtn || !tomorrowBtn || !boardEl) {
    setStatus('页面结构不完整。', 'is-bad');
    return;
  }

  const puzzle = window.CalendarPuzzle;
  const repo = window.CalendarStore.createRepository(window.CalendarStore.createLocalStorageBackend());
  const cellMap = new Map();
  const shown = {};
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
      el.style.boxShadow = '';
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
    const owner = new Map();
    solution.pieces.forEach(function (piece) {
      piece.cells.forEach(function (cell) {
        owner.set(cell[0] + ',' + cell[1], piece.id);
      });
    });
    function rim(id, r, c) {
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
    solution.pieces.forEach(function (piece, order) {
      piece.cells.forEach(function (cell) {
        const key = cell[0] + ',' + cell[1];
        covered.add(key);
        const el = cellMap.get(key);
        if (!el) return;
        el.classList.add('filled');
        el.style.background = piece.color;
        el.style.boxShadow = rim(piece.id, cell[0], cell[1]);
        el.style.animationDelay = (reduce ? 0 : order * 500) + 'ms';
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
    othersBtn.disabled = value;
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
    current = null;
    hideReplay();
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
  othersBtn.addEventListener('click', function () {
    if (busy) return;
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
})();
