const BOARD_SIZE = 8;
const EMPTY = ".";
const BLACK = "B";
const WHITE = "W";
const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1]
];

const POSITION_WEIGHTS = [
  [120, -20, 20, 5, 5, 20, -20, 120],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [120, -20, 20, 5, 5, 20, -20, 120]
];

const LEVEL_CONFIG = {
  1: { depth: 1, randomness: 0.55, jitter: 10 },
  2: { depth: 2, randomness: 0.35, jitter: 6 },
  3: { depth: 3, randomness: 0.18, jitter: 3 },
  4: { depth: 4, randomness: 0.06, jitter: 1.5 },
  5: { depth: 5, randomness: 0.0, jitter: 0 }
};

const elements = {
  board: document.getElementById("board"),
  humanColor: document.getElementById("humanColor"),
  cpuLevel: document.getElementById("cpuLevel"),
  startBtn: document.getElementById("startBtn"),
  undoBtn: document.getElementById("undoBtn"),
  exportBtn: document.getElementById("exportBtn"),
  turnInfo: document.getElementById("turnInfo"),
  scoreInfo: document.getElementById("scoreInfo"),
  cpuThinkInfo: document.getElementById("cpuThinkInfo"),
  cpuTotalInfo: document.getElementById("cpuTotalInfo"),
  resultInfo: document.getElementById("resultInfo"),
  kifuOutput: document.getElementById("kifuOutput")
};

const state = {
  board: createInitialBoard(),
  currentPlayer: BLACK,
  humanColor: BLACK,
  cpuColor: WHITE,
  cpuLevel: 3,
  gameOver: false,
  busyCpu: false,
  moveList: [],
  cpuThinkTimes: [],
  lastCpuThink: 0,
  totalCpuThink: 0,
  history: []
};

function init() {
  createBoardCells();
  elements.startBtn.addEventListener("click", startGame);
  elements.undoBtn.addEventListener("click", undoHumanTurn);
  elements.exportBtn.addEventListener("click", exportKifu);
  render();
}

function startGame() {
  state.humanColor = elements.humanColor.value;
  state.cpuColor = opposite(state.humanColor);
  state.cpuLevel = Number(elements.cpuLevel.value);
  state.board = createInitialBoard();
  state.currentPlayer = BLACK;
  state.gameOver = false;
  state.busyCpu = false;
  state.moveList = [];
  state.cpuThinkTimes = [];
  state.lastCpuThink = 0;
  state.totalCpuThink = 0;
  state.history = [];
  snapshot();
  render();
  maybeProcessTurn();
}

function createInitialBoard() {
  const b = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(EMPTY));
  b[3][3] = WHITE;
  b[3][4] = BLACK;
  b[4][3] = BLACK;
  b[4][4] = WHITE;
  return b;
}

function createBoardCells() {
  elements.board.innerHTML = "";
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const btn = document.createElement("button");
      btn.className = "cell";
      btn.type = "button";
      btn.dataset.r = String(r);
      btn.dataset.c = String(c);
      btn.addEventListener("click", onCellClick);
      elements.board.appendChild(btn);
    }
  }
}

function onCellClick(event) {
  if (state.gameOver || state.busyCpu || state.currentPlayer !== state.humanColor) {
    return;
  }
  const r = Number(event.currentTarget.dataset.r);
  const c = Number(event.currentTarget.dataset.c);
  const legalMoves = getLegalMoves(state.board, state.humanColor);
  const chosen = legalMoves.find((m) => m.r === r && m.c === c);
  if (!chosen) {
    return;
  }
  applyMoveAndAdvance(chosen, state.humanColor, 0, false);
}

function maybeProcessTurn() {
  if (state.gameOver || state.busyCpu) {
    return;
  }
  const legalMoves = getLegalMoves(state.board, state.currentPlayer);

  if (legalMoves.length === 0) {
    const otherMoves = getLegalMoves(state.board, opposite(state.currentPlayer));
    if (otherMoves.length === 0) {
      finishGame();
      return;
    }
    handlePass(state.currentPlayer);
    state.currentPlayer = opposite(state.currentPlayer);
    snapshot();
    render();
    maybeProcessTurn();
    return;
  }

  if (state.currentPlayer === state.cpuColor) {
    runCpuTurn(legalMoves);
  } else {
    render();
  }
}

function runCpuTurn(precomputedLegalMoves) {
  state.busyCpu = true;
  render();
  setTimeout(() => {
    const legalMoves = precomputedLegalMoves || getLegalMoves(state.board, state.cpuColor);
    if (legalMoves.length === 0) {
      state.lastCpuThink = 0;
      state.busyCpu = false;
      maybeProcessTurn();
      return;
    }

    const start = performance.now();
    const move = chooseCpuMove(state.board, state.cpuColor, state.cpuLevel, legalMoves);
    const elapsed = Math.round(performance.now() - start);
    applyMoveAndAdvance(move, state.cpuColor, elapsed, true);
    state.busyCpu = false;
    maybeProcessTurn();
  }, 20);
}

function applyMoveAndAdvance(move, color, thinkMs, isCpu) {
  state.board = applyMove(state.board, move, color);
  state.currentPlayer = opposite(color);
  addMoveToKifu(color, move);

  if (isCpu) {
    state.lastCpuThink = thinkMs;
    state.cpuThinkTimes.push(thinkMs);
    state.totalCpuThink = state.cpuThinkTimes.reduce((sum, v) => sum + v, 0);
  } else {
    state.lastCpuThink = 0;
  }

  snapshot();
  render();
  maybeProcessTurn();
}

function handlePass(color) {
  const moveNumber = Math.floor(state.moveList.length / 2) + 1;
  const prefix = color === BLACK ? `${moveNumber}. 黒` : `${moveNumber}... 白`;
  state.moveList.push(`${prefix}: pass`);
}

function addMoveToKifu(color, move) {
  const moveNumber = Math.floor(state.moveList.length / 2) + 1;
  const notation = `${String.fromCharCode(65 + move.c)}${move.r + 1}`;
  const prefix = color === BLACK ? `${moveNumber}. 黒` : `${moveNumber}... 白`;
  state.moveList.push(`${prefix}: ${notation}`);
}

function undoHumanTurn() {
  if (state.history.length <= 1 || state.busyCpu) {
    return;
  }

  // 人間の意思決定単位で戻すため、CPU手番まで戻った場合はさらに1手戻す。
  state.history.pop();
  restoreFromSnapshot(state.history[state.history.length - 1]);
  if (
    state.currentPlayer === state.cpuColor &&
    state.history.length > 1 &&
    !state.gameOver
  ) {
    state.history.pop();
    restoreFromSnapshot(state.history[state.history.length - 1]);
  }
  state.busyCpu = false;
  render();
}

function exportKifu() {
  const lines = [];
  lines.push("=== リバーシ 棋譜 ===");
  lines.push(`人間: ${state.humanColor === BLACK ? "黒（先手）" : "白（後手）"}`);
  lines.push(`CPU: ${state.cpuColor === BLACK ? "黒（先手）" : "白（後手）"} / Lv${state.cpuLevel}`);
  lines.push("");
  lines.push(...state.moveList);
  lines.push("");
  lines.push(`CPU合計思考時間: ${state.totalCpuThink} ms`);
  if (state.gameOver) {
    lines.push(elements.resultInfo.textContent || "");
  }
  elements.kifuOutput.value = lines.join("\n");
  elements.kifuOutput.focus();
  elements.kifuOutput.select();
}

function snapshot() {
  state.history.push({
    board: cloneBoard(state.board),
    currentPlayer: state.currentPlayer,
    gameOver: state.gameOver,
    moveList: [...state.moveList],
    cpuThinkTimes: [...state.cpuThinkTimes],
    lastCpuThink: state.lastCpuThink,
    totalCpuThink: state.totalCpuThink
  });
  updateButtons();
}

function restoreFromSnapshot(snap) {
  state.board = cloneBoard(snap.board);
  state.currentPlayer = snap.currentPlayer;
  state.gameOver = snap.gameOver;
  state.moveList = [...snap.moveList];
  state.cpuThinkTimes = [...snap.cpuThinkTimes];
  state.lastCpuThink = snap.lastCpuThink;
  state.totalCpuThink = snap.totalCpuThink;
  updateButtons();
}

function finishGame() {
  state.gameOver = true;
  render();
}

function render() {
  const legal = !state.gameOver ? getLegalMoves(state.board, state.currentPlayer) : [];
  const legalKey = new Set(legal.map((m) => `${m.r},${m.c}`));
  const children = elements.board.children;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      const cell = children[idx];
      cell.classList.remove("legal");
      cell.innerHTML = "";
      if (
        !state.gameOver &&
        state.currentPlayer === state.humanColor &&
        legalKey.has(`${r},${c}`)
      ) {
        cell.classList.add("legal");
      }
      if (state.board[r][c] !== EMPTY) {
        const disc = document.createElement("div");
        disc.className = `disc ${state.board[r][c] === BLACK ? "black" : "white"}`;
        cell.appendChild(disc);
      }
    }
  }

  const counts = countDiscs(state.board);
  elements.scoreInfo.textContent = `石数: 黒 ${counts.black} - 白 ${counts.white}`;
  elements.cpuThinkInfo.textContent = `CPU思考時間（直近）: ${state.lastCpuThink} ms`;
  elements.cpuTotalInfo.textContent = `CPU思考時間（合計）: ${state.totalCpuThink} ms`;
  elements.kifuOutput.value = state.moveList.join("\n");

  if (state.gameOver) {
    const winner = judgeWinner(counts);
    elements.turnInfo.textContent = "手番: 対局終了";
    elements.resultInfo.textContent = `結果: ${winner}`;
  } else {
    const playerText = state.currentPlayer === BLACK ? "黒" : "白";
    const sideText = state.currentPlayer === state.humanColor ? "人間" : "CPU";
    const cpuBusyText = state.busyCpu ? "（思考中...）" : "";
    elements.turnInfo.textContent = `手番: ${playerText} (${sideText}) ${cpuBusyText}`;
    elements.resultInfo.textContent = "結果: 対局中";
  }
  updateButtons();
}

function judgeWinner(counts) {
  if (counts.black > counts.white) {
    return "黒の勝ち";
  }
  if (counts.white > counts.black) {
    return "白の勝ち";
  }
  return "引き分け";
}

function updateButtons() {
  elements.undoBtn.disabled = state.history.length <= 1 || state.busyCpu;
  elements.exportBtn.disabled = state.history.length === 0;
}

function getLegalMoves(board, color) {
  const moves = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] !== EMPTY) {
        continue;
      }
      const flips = getFlips(board, r, c, color);
      if (flips.length > 0) {
        moves.push({ r, c, flips });
      }
    }
  }
  return moves;
}

function getFlips(board, r, c, color) {
  const enemy = opposite(color);
  const flips = [];
  for (const [dr, dc] of DIRS) {
    let nr = r + dr;
    let nc = c + dc;
    const line = [];
    while (isInside(nr, nc) && board[nr][nc] === enemy) {
      line.push([nr, nc]);
      nr += dr;
      nc += dc;
    }
    if (line.length > 0 && isInside(nr, nc) && board[nr][nc] === color) {
      flips.push(...line);
    }
  }
  return flips;
}

function applyMove(board, move, color) {
  const next = cloneBoard(board);
  next[move.r][move.c] = color;
  for (const [fr, fc] of move.flips) {
    next[fr][fc] = color;
  }
  return next;
}

function cloneBoard(board) {
  return board.map((row) => [...row]);
}

function countDiscs(board) {
  let black = 0;
  let white = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === BLACK) {
        black++;
      } else if (board[r][c] === WHITE) {
        white++;
      }
    }
  }
  return { black, white };
}

function chooseCpuMove(board, cpuColor, level, legalMoves) {
  const conf = LEVEL_CONFIG[level] || LEVEL_CONFIG[3];
  const scored = legalMoves
    .map((m) => {
      const nextBoard = applyMove(board, m, cpuColor);
      const score = minimax(
        nextBoard,
        opposite(cpuColor),
        conf.depth - 1,
        -Infinity,
        Infinity,
        cpuColor,
        0
      );
      const jitter = conf.jitter > 0 ? (Math.random() * 2 - 1) * conf.jitter : 0;
      return { move: m, score: score + jitter };
    })
    .sort((a, b) => b.score - a.score);

  const limit = Math.max(1, Math.floor(scored.length * conf.randomness) + 1);
  const topChoices = scored.slice(0, limit);
  return topChoices[Math.floor(Math.random() * topChoices.length)].move;
}

function minimax(board, turn, depth, alpha, beta, cpuColor, passCount) {
  const legalMoves = getLegalMoves(board, turn);
  const opp = opposite(turn);
  const gameEnd = legalMoves.length === 0 && getLegalMoves(board, opp).length === 0;
  if (depth <= 0 || gameEnd || passCount >= 2) {
    return evaluateBoard(board, cpuColor);
  }

  if (legalMoves.length === 0) {
    return minimax(board, opp, depth - 1, alpha, beta, cpuColor, passCount + 1);
  }

  const ordered = legalMoves.sort(
    (a, b) => POSITION_WEIGHTS[b.r][b.c] - POSITION_WEIGHTS[a.r][a.c]
  );

  if (turn === cpuColor) {
    let best = -Infinity;
    for (const move of ordered) {
      const score = minimax(
        applyMove(board, move, turn),
        opp,
        depth - 1,
        alpha,
        beta,
        cpuColor,
        0
      );
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
      if (beta <= alpha) {
        break;
      }
    }
    return best;
  }

  let best = Infinity;
  for (const move of ordered) {
    const score = minimax(
      applyMove(board, move, turn),
      opp,
      depth - 1,
      alpha,
      beta,
      cpuColor,
      0
    );
    best = Math.min(best, score);
    beta = Math.min(beta, best);
    if (beta <= alpha) {
      break;
    }
  }
  return best;
}

function evaluateBoard(board, cpuColor) {
  const enemy = opposite(cpuColor);
  let cpuDiscs = 0;
  let enemyDiscs = 0;
  let positional = 0;
  let cpuCorners = 0;
  let enemyCorners = 0;
  let emptyCount = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      if (cell === EMPTY) {
        emptyCount++;
        continue;
      }
      if (cell === cpuColor) {
        cpuDiscs++;
        positional += POSITION_WEIGHTS[r][c];
      } else {
        enemyDiscs++;
        positional -= POSITION_WEIGHTS[r][c];
      }
    }
  }

  const corners = [
    [0, 0], [0, 7], [7, 0], [7, 7]
  ];
  for (const [r, c] of corners) {
    if (board[r][c] === cpuColor) {
      cpuCorners++;
    } else if (board[r][c] === enemy) {
      enemyCorners++;
    }
  }

  const cpuMobility = getLegalMoves(board, cpuColor).length;
  const enemyMobility = getLegalMoves(board, enemy).length;

  const pieceDiff = cpuDiscs - enemyDiscs;
  const mobilityDiff = cpuMobility - enemyMobility;
  const cornerDiff = cpuCorners - enemyCorners;

  let phaseWeight;
  if (emptyCount > 40) {
    phaseWeight = { piece: 1, mobility: 8, corner: 30, positional: 2 };
  } else if (emptyCount > 16) {
    phaseWeight = { piece: 2, mobility: 6, corner: 40, positional: 2.5 };
  } else {
    phaseWeight = { piece: 8, mobility: 3, corner: 55, positional: 1 };
  }

  return (
    phaseWeight.piece * pieceDiff +
    phaseWeight.mobility * mobilityDiff +
    phaseWeight.corner * cornerDiff +
    phaseWeight.positional * positional
  );
}

function opposite(color) {
  return color === BLACK ? WHITE : BLACK;
}

function isInside(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

init();
