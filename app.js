const TOTAL_COMBINATIONS = 8145060; // C(45, 6)

/**
 * 조합 nCr 계산
 */
function comb(n, r) {
  if (r < 0 || r > n) return 0;
  if (r === 0 || r === n) return 1;
  if (r > n / 2) r = n - r;
  let res = 1;
  for (let i = 1; i <= r; i++) {
    res = (res * (n - r + i)) / i;
  }
  return Math.round(res);
}

/**
 * 1 ~ 8,145,060 사이의 순번을 [1,2,3,4,5,6] (1번째) ~ [40,41,42,43,44,45] (8145060번째)
 * 사전식 로또 6/45 번호 배열로 변환
 */
function indexToLottoNumbers(index) {
  if (index < 1 || index > TOTAL_COMBINATIONS) {
    throw new Error(`순번은 1에서 ${TOTAL_COMBINATIONS} 사이여야 합니다.`);
  }

  let rem = index - 1; // 0-based
  const numbers = [];
  let current = 1;

  for (let i = 0; i < 6; i++) {
    const remainingPicks = 6 - i;
    while (true) {
      const count = comb(45 - current, remainingPicks - 1);
      if (rem < count) {
        numbers.push(current);
        current++;
        break;
      }
      rem -= count;
      current++;
    }
  }

  return numbers;
}

/**
 * 문자열 시드를 32비트 해시(xmur3)로 변환
 */
function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

/**
 * Mulberry32 PRNG (32비트 균등 난수 생성기)
 */
function mulberry32(seedInt) {
  let a = seedInt >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/**
 * 모듈로 편향(Modulo Bias) 없이 1 ~ 8,145,060 사이에서 균등하게 1개 추출
 */
function getUniformIndexFromSeed(seedStr) {
  const seedFn = xmur3(seedStr);
  const randUint32 = mulberry32(seedFn());

  const maxUint32 = 4294967296; // 2^32
  const limit = Math.floor(maxUint32 / TOTAL_COMBINATIONS) * TOTAL_COMBINATIONS;

  let r;
  do {
    r = randUint32();
  } while (r >= limit);

  return (r % TOTAL_COMBINATIONS) + 1;
}

// ==========================================
// 캔버스 로또 추첨기 & 공 굴러나오는 애니메이션
// ==========================================
const canvas = document.getElementById("lottoCanvas");
const ctx = canvas.getContext("2d");

let width = 0;
let height = 0;

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!isAnimating) {
    renderFrame(false);
  }
}
window.addEventListener("resize", resizeCanvas);

function getBallColors(num) {
  if (num <= 10) return { light: "#fde047", main: "#eab308", text: "#1e293b" };
  if (num <= 20) return { light: "#60a5fa", main: "#2563eb", text: "#ffffff" };
  if (num <= 30) return { light: "#f87171", main: "#dc2626", text: "#ffffff" };
  if (num <= 40) return { light: "#94a3b8", main: "#475569", text: "#ffffff" };
  return { light: "#a3e635", main: "#65a30d", text: "#1e293b" };
}

function drawBall(x, y, r, num, angle = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);

  // 그림자
  ctx.beginPath();
  ctx.arc(2, 4, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.fill();

  // 공 본체 그라데이션
  const { light, main, text } = getBallColors(num);
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  grad.addColorStop(0, light);
  grad.addColorStop(1, main);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // 회전하는 숫자
  ctx.rotate(angle);
  ctx.fillStyle = text;
  ctx.font = `800 ${Math.round(r * 0.85)}px Pretendard, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(num), 0, 1);

  ctx.restore();
}

// 드럼 내부 45개 공 초기화
const drumBalls = Array.from({ length: 45 }, (_, i) => {
  const angle = Math.random() * Math.PI * 2;
  const dist = Math.random() * 0.7;
  return {
    num: i + 1,
    nx: Math.cos(angle) * dist,
    ny: Math.sin(angle) * dist,
    vx: (Math.random() - 0.5) * 0.025,
    vy: (Math.random() - 0.5) * 0.025,
    spin: Math.random() * Math.PI * 2,
    vSpin: (Math.random() - 0.5) * 0.12,
  };
});

let rollingBalls = [];
let drumBoost = 0;
let isAnimating = false;
let animFrameId = null;

function triggerRollingBalls(numbers) {
  if (animFrameId !== null) {
    cancelAnimationFrame(animFrameId);
  }
  drumBoost = 1.0;
  rollingBalls = numbers.map((num, idx) => ({
    num,
    delay: idx * 20, // 순차적으로 굴러나옴
    progress: 0,
    x: 0,
    y: 0,
    angle: 0,
  }));
  isAnimating = true;
  animate();
}

function renderFrame(updatePhysics) {
  ctx.clearRect(0, 0, width, height);

  const drumX = width * 0.24;
  const drumY = height * 0.5;
  const drumR = Math.min(width * 0.18, height * 0.38);

  // 추첨기계 아크릴 구체
  ctx.save();
  const sphereGrad = ctx.createRadialGradient(
    drumX - drumR * 0.25,
    drumY - drumR * 0.25,
    drumR * 0.1,
    drumX,
    drumY,
    drumR
  );
  sphereGrad.addColorStop(0, "rgba(255, 255, 255, 0.15)");
  sphereGrad.addColorStop(0.7, "rgba(56, 189, 248, 0.08)");
  sphereGrad.addColorStop(1, "rgba(15, 23, 42, 0.45)");

  ctx.beginPath();
  ctx.arc(drumX, drumY, drumR, 0, Math.PI * 2);
  ctx.fillStyle = sphereGrad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
  ctx.stroke();
  ctx.restore();

  // 드럼 내부 공
  const speedMult = updatePhysics ? 1 + drumBoost * 2.5 : 0;
  if (updatePhysics) {
    drumBoost = Math.max(0, drumBoost - 0.012);
  }
  const innerBallR = Math.max(7, drumR * 0.11);

  for (const b of drumBalls) {
    if (updatePhysics) {
      b.vy += 0.0006;
      b.nx += b.vx * speedMult;
      b.ny += b.vy * speedMult;
      b.spin += b.vSpin * speedMult;

      const dist = Math.hypot(b.nx, b.ny);
      const maxDist = 0.86;
      if (dist > maxDist) {
        const nx = b.nx / dist;
        const ny = b.ny / dist;
        b.nx = nx * maxDist;
        b.ny = ny * maxDist;
        const dot = b.vx * nx + b.vy * ny;
        b.vx -= 2 * dot * nx;
        b.vy -= 2 * dot * ny;
        b.vy -= 0.015 * speedMult;
      }
    }

    drawBall(
      drumX + b.nx * drumR,
      drumY + b.ny * drumR,
      innerBallR,
      b.num,
      b.spin,
      0.7
    );
  }

  // 레일(출구) 그리기
  const railStartX = drumX + drumR * 0.9;
  const railEndX = width * 0.97;
  const railY = height * 0.62;

  ctx.save();
  ctx.strokeStyle = "rgba(245, 158, 11, 0.4)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(railStartX, drumY + drumR * 0.25);
  ctx.quadraticCurveTo(railStartX + 14, railY, railStartX + 28, railY);
  ctx.lineTo(railEndX, railY);
  ctx.stroke();
  ctx.restore();

  // 추천된 6개 공 굴러나오는 애니메이션
  const railContentStart = railStartX + 24;
  const availableW = Math.max(60, railEndX - railContentStart);
  const spacing = availableW / 6;
  const outBallR = Math.min(22, spacing * 0.42);
  const firstTargetX = railContentStart + spacing * 0.5;

  let allDone = rollingBalls.length > 0;

  rollingBalls.forEach((rb, idx) => {
    if (updatePhysics) {
      if (rb.delay > 0) {
        rb.delay--;
        allDone = false;
        return;
      }
      if (rb.progress < 1) {
        rb.progress = Math.min(1, rb.progress + 0.028);
        allDone = false;
      }
    } else if (rb.progress < 1) {
      return;
    }

    const p = rb.progress;
    const easeP = 1 - Math.pow(1 - p, 2.5);
    const targetX = firstTargetX + idx * spacing;

    rb.x = railStartX + (targetX - railStartX) * easeP;
    rb.y = railY - outBallR - Math.abs(Math.sin(p * Math.PI * 2)) * (1 - p) * 12;
    rb.angle = easeP * Math.PI * 4;

    drawBall(rb.x, rb.y, outBallR, rb.num, rb.angle, 1);
  });

  return allDone;
}

function animate() {
  const allDone = renderFrame(true);
  if (allDone) {
    isAnimating = false;
    animFrameId = null;
    renderFrame(false);
    return;
  }
  animFrameId = requestAnimationFrame(animate);
}

resizeCanvas();

// ==========================================
// DOM 요소 및 이벤트
// ==========================================
const seedInput = document.getElementById("seedInput");
const seedError = document.getElementById("seedError");
const clearSeedBtn = document.getElementById("clearSeedBtn");
const generateBtn = document.getElementById("generateBtn");
const rankDisplay = document.getElementById("rankDisplay");
const usedSeedDisplay = document.getElementById("usedSeedDisplay");
const historySection = document.getElementById("historySection");
const historyList = document.getElementById("historyList");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");

function renderResult(seedStr) {
  const index = getUniformIndexFromSeed(seedStr);
  const numbers = indexToLottoNumbers(index);

  rankDisplay.textContent = `${index.toLocaleString("ko-KR")}번째 / ${TOTAL_COMBINATIONS.toLocaleString("ko-KR")}`;
  usedSeedDisplay.textContent = seedStr;
  canvas.setAttribute("aria-label", `추첨된 로또 번호: ${numbers.join(", ")}`);

  addHistoryItem(seedStr, index, numbers);
  triggerRollingBalls(numbers);
}

function addHistoryItem(seedStr, index, numbers) {
  historySection.hidden = false;
  const tr = document.createElement("tr");

  const seedTd = document.createElement("td");
  seedTd.textContent = seedStr;

  const rankTd = document.createElement("td");
  rankTd.textContent = `${index.toLocaleString("ko-KR")}번째`;

  const numsTd = document.createElement("td");
  numsTd.className = "history-nums";
  numsTd.textContent = numbers.join(", ");

  tr.appendChild(seedTd);
  tr.appendChild(rankTd);
  tr.appendChild(numsTd);
  historyList.prepend(tr);

  if (historyList.children.length > 10) {
    historyList.removeChild(historyList.lastElementChild);
  }
}

clearSeedBtn.addEventListener("click", () => {
  seedInput.value = "";
  seedError.hidden = true;
  seedError.textContent = "";
  seedInput.focus();
});

seedInput.addEventListener("input", () => {
  if (!seedError.hidden) {
    seedError.hidden = true;
    seedError.textContent = "";
  }
});

generateBtn.addEventListener("click", () => {
  const raw = seedInput.value.trim();
  if (!/^[1-9]\d*$/.test(raw)) {
    seedError.textContent = "1 이상의 자연수를 입력해 주세요.";
    seedError.hidden = false;
    seedInput.focus();
    return;
  }
  seedError.hidden = true;
  seedError.textContent = "";
  renderResult(raw);
});

seedInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    generateBtn.click();
  }
});

clearHistoryBtn.addEventListener("click", () => {
  historyList.innerHTML = "";
  historySection.hidden = true;
});
