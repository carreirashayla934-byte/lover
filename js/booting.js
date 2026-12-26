// 开机动画：月相混排组件（SVG 莫比乌斯月相 + canvas 星尘 + 三张黑白图渐显）。
// 从用户提供的「月相混排小组件.docx」移植，资源已本地化；每次打开播放，点击进入。
/* ===== 开机动画 ===== */
export function initBooting(container, onEnter) {
  // 结构已静态写在 index.html 里：HTML 解析完即显示，不等待 JS 模块链与数据层初始化。

  let entered = false;
  const enter = () => {
    if (entered) return;
    entered = true;
    container.removeEventListener('click', enter);
    container.classList.add('is-leaving');
    setTimeout(() => {
      container.replaceChildren();  // 清空背景图、月相、画布、文案、提示
      container.remove();          // 节点本身从 DOM 移除，一点不剩
    }, 620);
    onEnter?.();
  };
  container.addEventListener('click', enter);


  const root = container.querySelector('.Qixian-lmg-widget');
  if (!root) return;
  root.dataset.qixianReady = '1';
  // 白色版（默认，照用户参考图）：纸白底 + 灰色细点、黑色星空画框、黑色颗粒边、画框外的月亮是灰色颗粒；
  // 黑色版就是原来的星空壁纸 + 黑白照片。风格由 index.html 首帧前写到 data-boot。
  const white = container.dataset.boot !== 'black';
  if (white) paintWhiteExtras(container, root);

  /* 1. 亚像素级纤细离屏 Canvas 星尘（粒径大幅缩小，化作细腻银雾紧贴画框边缘） */
  const frames = root.querySelectorAll('.Qixian-lmg-frame');
  function renderFrameDust() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    frames.forEach(function(frame, frameIndex) {
      const canvas = frame.querySelector('.Qixian-lmg-dust-canvas');
      if (!canvas) return;
      const rect = frame.getBoundingClientRect();
      const fw = Math.max(220, Math.round(rect.width || 420));
      const fh = Math.max(112, Math.round(rect.height || 215));
      const pad = white ? 20 : 14;
      const cw = fw + pad * 2;
      const ch = fh + pad * 2;

      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      let seed = (frameIndex + 17) * 9371;
      function nextRand() {
        seed = (seed * 48271) % 2147483647;
        return seed / 2147483647;
      }

      function getOutwardXY(side, alongRatio, outwardPx) {
        if (side === 0) {
          return { x: pad + alongRatio * fw, y: pad - outwardPx };
        } else if (side === 1) {
          return { x: pad + fw + outwardPx, y: pad + alongRatio * fh };
        } else if (side === 2) {
          return { x: pad + alongRatio * fw, y: pad + fh + outwardPx };
        }
        return { x: pad - outwardPx, y: pad + alongRatio * fh };
      }

      /* 纤细星尘微粒：半径由 0.4~1.18px 压细至 0.22~0.64px，外晕同步收薄 */
      const maxParticleSpread = white ? 13.5 : 9.0;
      const ink = white ? '20, 20, 22' : '255, 255, 255';
      for (let i = 0; i < (white ? 520 : 155); i++) {
        const side = i % 4;
        const u = Math.pow(nextRand(), 3.45);
        const outward = 0.12 + u * maxParticleSpread;
        const bleed = (outward * 0.24) / 350;
        const along = -bleed + nextRand() * (1 + bleed * 2);
        const falloff = 1 - u;
        const pos = getOutwardXY(side, along, outward);
        const r = 0.22 + nextRand() * 0.42 * (0.45 + 0.55 * falloff);
        const alpha = (0.22 + nextRand() * 0.66) * Math.pow(falloff, 0.82);

        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + ink + ', ' + (alpha * 0.22).toFixed(3) + ')';
        ctx.arc(pos.x, pos.y, r * 1.85, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.fillStyle = 'rgba(' + ink + ', ' + alpha.toFixed(3) + ')';
        ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      /* 雾状微米细砂：半径由 0.28~0.73px 压细至 0.15~0.38px，质感细腻如霜粉 */
      const maxGrainSpread = white ? 12 : 6.8;
      for (let j = 0; j < (white ? 900 : 280); j++) {
        const side = j % 4;
        const u = Math.pow(nextRand(), 3.85);
        const outward = u * maxGrainSpread;
        const bleed = (outward * 0.2) / 350;
        const along = -bleed + nextRand() * (1 + bleed * 2);
        const falloff = 1 - u;
        const pos = getOutwardXY(side, along, outward);
        const gr = 0.15 + nextRand() * 0.23;
        const gAlpha = (0.2 + nextRand() * 0.56) * Math.pow(falloff, 0.76);

        ctx.beginPath();
        ctx.fillStyle = white ? 'rgba(30, 30, 32, ' + (gAlpha * 0.8).toFixed(3) + ')' : 'rgba(248, 248, 252, ' + gAlpha.toFixed(3) + ')';
        ctx.arc(pos.x, pos.y, gr, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
  renderFrameDust();

  /* 2. 沿莫比乌斯环排列完整月相：右上角月亮完整保留，末尾月牙遇中间图精准遮挡 */
  const track = root.querySelector('#Qixian-mobius-track');
  const frontLayer = root.querySelector('.Qixian-moons-front');
  const tailLayer = root.querySelector('.Qixian-moons-tail');

  if (track && frontLayer && tailLayer) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const totalLen = track.getTotalLength();

    const rectOne = { x1: 103, y1: 75, x2: 603, y2: 331 };
    const rectTwo = { x1: 396, y1: 361.5, x2: 896, y2: 618 };
    const rectThree = { x1: 141, y1: 648, x2: 641, y2: 905 };

    function inRect(x, y, r, pad) {
      return x >= r.x1 - pad && x <= r.x2 + pad && y >= r.y1 - pad && y <= r.y2 + pad;
    }

    function buildPhasePath(radius, phase, waxingSide) {
      const absP = Math.min(1, Math.max(0.08, Math.abs(phase)));
      if (absP > 0.96) {
        return 'M 0 ' + (-radius) +
          ' A ' + radius + ' ' + radius + ' 0 1 1 0 ' + radius +
          ' A ' + radius + ' ' + radius + ' 0 1 1 0 ' + (-radius) + ' Z';
      }
      const k = (absP - 0.5) * 2;
      const rx = Math.max(0.5, Math.abs(k) * radius);
      const outerSweep = waxingSide >= 0 ? 1 : 0;
      const innerSweep = k >= 0 ? outerSweep : (1 - outerSweep);

      return 'M 0 ' + (-radius) +
        ' A ' + radius + ' ' + radius + ' 0 0 ' + outerSweep + ' 0 ' + radius +
        ' A ' + rx.toFixed(2) + ' ' + radius + ' 0 0 ' + innerSweep + ' 0 ' + (-radius) + ' Z';
    }

    const stepCount = 26;
    const stepLen = totalLen / stepCount;
    let visibleMoonSeq = 0;

    for (let idx = 0; idx < stepCount; idx++) {
      const dist = idx * stepLen;
      const pt = track.getPointAtLength(dist);
      const ptNext = track.getPointAtLength(Math.min(totalLen, dist + 2));
      const tangentDeg = Math.atan2(ptNext.y - pt.y, ptNext.x - pt.x) * 180 / Math.PI;

      const isTailCrescent = idx >= 19;

      const overOne = inRect(pt.x, pt.y, rectOne, 8);
      const deepInTwo = inRect(pt.x, pt.y, rectTwo, -12);
      const overThree = inRect(pt.x, pt.y, rectThree, 8);

      let shouldShow = true;
      if (overOne) {
        if (!(pt.x >= 511 && pt.y >= 246)) {
          shouldShow = false;
        }
      }
      if (!isTailCrescent && deepInTwo) {
        if (pt.x > 725 && pt.y > 382) {
          shouldShow = false;
        }
      }
      if (isTailCrescent) {
        if (inRect(pt.x, pt.y, rectTwo, -26)) {
          shouldShow = false;
        }
      }
      if (overThree) {
        if (pt.y > 739 || pt.x > 473) {
          shouldShow = false;
        }
      }

      if (!shouldShow) continue;

      const progress = idx / stepCount;
      const wave = Math.sin(progress * Math.PI * 2 - Math.PI * 0.22);
      const phaseVal = 0.16 + 0.84 * Math.pow((wave + 1) / 2, 1.15);
      const waxingDir = Math.cos(progress * Math.PI * 2 - Math.PI * 0.22) >= 0 ? 1 : -1;
      const radius = 18.2 + 9.2 * Math.pow((wave + 1) / 2, 0.9);

      const posGroup = document.createElementNS(svgNS, 'g');
      const tilt = (tangentDeg * 0.28) + (waxingDir > 0 ? -12 : 14);
      posGroup.setAttribute('transform', 'translate(' + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1) + ') rotate(' + tilt.toFixed(1) + ')');

      const revealGroup = document.createElementNS(svgNS, 'g');
      // 白色版：落在白底上的月亮（不在任何画框里）画成灰色颗粒，像参考图里画框之间那串
      const outside = !inRect(pt.x, pt.y, rectOne, -4) && !inRect(pt.x, pt.y, rectTwo, -4) && !inRect(pt.x, pt.y, rectThree, -4);
      revealGroup.setAttribute('class', 'Qixian-moon-reveal' + (outside ? ' is-out' : ''));
      const moonDelay = (white ? 1.15 : 0.2) + visibleMoonSeq * 0.07;  // 白色版等墨框铺开再出月亮
      revealGroup.style.setProperty('--qixian-moon-delay', moonDelay.toFixed(3) + 's');
      visibleMoonSeq++;

      const halo = document.createElementNS(svgNS, 'circle');
      halo.setAttribute('class', 'Qixian-moon-halo');
      halo.setAttribute('r', (radius * 1.65).toFixed(1));
      revealGroup.appendChild(halo);

      if (phaseVal < 0.92) {
        const earthshine = document.createElementNS(svgNS, 'circle');
        earthshine.setAttribute('class', 'Qixian-moon-earthshine');
        earthshine.setAttribute('r', radius.toFixed(1));
        revealGroup.appendChild(earthshine);
      }

      const dStr = buildPhasePath(radius, phaseVal, waxingDir);
      const lit = document.createElementNS(svgNS, 'path');
      lit.setAttribute('class', 'Qixian-moon-lit');
      lit.setAttribute('d', dStr);
      revealGroup.appendChild(lit);

      if (phaseVal > 0.36) {
        const clipId = 'Qixian-mclip-' + idx + '-' + Math.floor(Math.random() * 10000);
        const clip = document.createElementNS(svgNS, 'clipPath');
        clip.setAttribute('id', clipId);
        const clipPathNode = document.createElementNS(svgNS, 'path');
        clipPathNode.setAttribute('d', dStr);
        clip.appendChild(clipPathNode);
        root.querySelector('defs').appendChild(clip);

        const craterGroup = document.createElementNS(svgNS, 'g');
        craterGroup.setAttribute('clip-path', 'url(#' + clipId + ')');

        const craters = [
          { cx: -radius * 0.24, cy: -radius * 0.18, r: radius * 0.26 },
          { cx: radius * 0.18, cy: -radius * 0.32, r: radius * 0.19 },
          { cx: radius * 0.12, cy: radius * 0.24, r: radius * 0.22 },
          { cx: -radius * 0.32, cy: radius * 0.28, r: radius * 0.14 }
        ];
        craters.forEach(function(c) {
          const cEl = document.createElementNS(svgNS, 'circle');
          cEl.setAttribute('class', 'Qixian-moon-crater');
          cEl.setAttribute('cx', c.cx.toFixed(2));
          cEl.setAttribute('cy', c.cy.toFixed(2));
          cEl.setAttribute('r', c.r.toFixed(2));
          craterGroup.appendChild(cEl);
        });
        revealGroup.appendChild(craterGroup);
      }

      const rim = document.createElementNS(svgNS, 'path');
      rim.setAttribute('class', 'Qixian-moon-rim');
      rim.setAttribute('d', dStr);
      revealGroup.appendChild(rim);

      posGroup.appendChild(revealGroup);

      if (isTailCrescent) {
        tailLayer.appendChild(posGroup);
      } else {
        frontLayer.appendChild(posGroup);
      }
    }
  }

  /* 3. 视口滚动检测触发依次浮现 */
  function triggerReveal() {
    if (root.classList.contains('Qixian-is-visible')) return;
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        root.classList.add('Qixian-is-visible');
      });
    });
  }

  // 开机动画：无需滚动检测，入场即主动触发渐显
  requestAnimationFrame(function(){ requestAnimationFrame(triggerReveal); });
}

/* ===== 白色版的额外层：满屏灰色细点 + 画框里的黑色星空 + 月亮颗粒滤镜 ===== */
function paintWhiteExtras(container, root) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let seed = 20261227;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

  // 1. 纸面细点：越靠中间越少一点，边缘略密，深浅不一
  const grain = container.querySelector('.booting__grain');
  if (grain) {
    const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
    grain.width = Math.round(w * dpr); grain.height = Math.round(h * dpr);
    const g = grain.getContext('2d');
    if (g) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(w * h / 120);
      for (let i = 0; i < n; i++) {
        const x = rnd() * w, y = rnd() * h;
        const r = rnd() < 0.08 ? 0.7 + rnd() * 0.7 : 0.25 + rnd() * 0.45;
        g.fillStyle = 'rgba(40, 40, 44, ' + (0.08 + rnd() * 0.4).toFixed(3) + ')';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    }
  }

  // 2. 画框：纯黑星空（替换黑色版里的照片），星星大小亮度随机，少数会闪
  root.querySelectorAll('.Qixian-lmg-picture').forEach((pic) => {
    const rect = pic.getBoundingClientRect();
    const w = Math.max(200, rect.width || 195), h = Math.max(100, rect.height || 100);
    const c = document.createElement('canvas');
    c.className = 'booting__stars';
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const x = c.getContext('2d');
    if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(w * h / 38);
    for (let i = 0; i < n; i++) {
      const big = rnd() < 0.05;
      x.fillStyle = 'rgba(255, 255, 255, ' + (big ? 0.85 : 0.15 + rnd() * 0.55).toFixed(3) + ')';
      x.beginPath(); x.arc(rnd() * w, rnd() * h, big ? 0.6 + rnd() * 0.5 : 0.2 + rnd() * 0.35, 0, Math.PI * 2); x.fill();
    }
    pic.appendChild(c);
    // 闪烁的几颗单独做成元素，交给 CSS 动画
    for (let k = 0; k < 5; k++) {
      const s = document.createElement('i');
      s.className = 'booting__twinkle';
      s.style.left = (6 + rnd() * 88).toFixed(1) + '%';
      s.style.top = (8 + rnd() * 84).toFixed(1) + '%';
      s.style.animationDelay = (1.2 + rnd() * 2.6).toFixed(2) + 's';
      pic.appendChild(s);
    }
  });

  // 3. 白底月亮的颗粒滤镜：噪点做 alpha 门限，月亮变成一粒粒灰点
  const defs = root.querySelector('.Qixian-lmg-moons defs');
  if (defs && !defs.querySelector('#Qixian-moon-grain')) {
    defs.insertAdjacentHTML('beforeend',
      '<filter id="Qixian-moon-grain" x="-30%" y="-30%" width="160%" height="160%">' +
        '<feGaussianBlur in="SourceGraphic" stdDeviation="1.6" result="soft"/>' +
        '<feTurbulence type="fractalNoise" baseFrequency="1.35" numOctaves="2" seed="7" result="noise"/>' +
        '<feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.6 1.75" result="dots"/>' +
        '<feComposite in="soft" in2="dots" operator="in"/>' +
      '</filter>');
  }
}
