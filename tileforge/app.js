/* Tile Forge: Anvilheart — 콤보 스킬 프로토타입 UI (터치 드래그, 미리보기, 연출) */
(function () {
  'use strict';
  const T = window.TF, { R, B, G, Y, CN, WP, WEAPONS } = T;
  const $ = id => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const COLOR_HEX = ['#ef4f54', '#3d8bfd', '#2fb37a', '#f4c542'];
  const MK = { ember: '불', crystal: '결', sprout: '싹', charge: '전' };
  const GRADE_ORDER = { UR: 0, SSR: 1, SR: 2, R: 3, R01: 4 };
  const store = {
    get(k, d) { try { const v = localStorage.getItem('tfproto.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('tfproto.' + k, JSON.stringify(v)); } catch (e) { /* 저장 불가 환경 */ } },
  };
  const PRESETS = [
    { name: '판 짜기', desc: '불씨 폭발 연쇄 · 부채꼴 물들이기 · 거울 반격 · 전하 일제 방전', load: ['kiln_blade', 'sapphire_fan', 'canopy_mirror', 'storm_slate'] },
    { name: 'UR 시그니처', desc: '일식 십자참 · 차원 균열 · 세계수 뿌리 · 천뢰 통과', load: ['solar_greatsword', 'rift_wand', 'worldroot_aegis', 'heavenly_conductor'] },
    { name: '위협 응수', desc: '임박 낙석 · 달빛 인도 · 격자 방진 · 연쇄 번개', load: ['cairn_mace', 'moon_compass', 'amber_lattice', 'thunder_charm'] },
    { name: '색 연계', desc: '초록→빨강 역습 · 빨강→파랑 서명 · 노랑→초록 피뢰 · 노랑→빨강 되울림', load: ['bronze_rapier', 'ice_quill', 'copper_targe', 'resonance_fork'] },
    { name: '저장·축적', desc: '도가니 용해 · 별자리 · 등불 이자 · 축전 방전', load: ['crucible_axe', 'lucid_astrolabe', 'verdant_lantern', 'storm_spool'] },
    { name: '시작 장비 (스킬 없음)', desc: '비교 기준: 콤보 스킬 없이 기본 타격만', load: ['sword', 'staff', 'shield', 'charm'] },
  ];
  const cfg = Object.assign({ mode: 'practice', walls: 0, load: PRESETS[0].load.slice(), sound: true, vib: true, fast: false }, store.get('cfg', {}));
  if (!Array.isArray(cfg.load) || cfg.load.length !== 4 || cfg.load.some((id, c) => !WP[id] || WP[id].color !== c)) cfg.load = PRESETS[0].load.slice();

  let S = null, path = [], dragging = false, busy = false, prevTier = 0, cell = 56, W = 336, lastPt = null;
  let els = {}, logs = [];

  // ───── 소리·진동 ─────
  let AC = null;
  function audioInit() { if (!cfg.sound || AC) return; try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  function tone(f, d, type, vol, delay) {
    if (!cfg.sound || !AC) return;
    try {
      const t0 = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
      o.type = type || 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(vol || 0.12, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + (d || 0.12));
      o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + (d || 0.12) + 0.02);
    } catch (e) { /* 무시 */ }
  }
  function boomSound(n) {
    if (!cfg.sound || !AC) return;
    try {
      const len = 0.4, buf = AC.createBuffer(1, Math.floor(AC.sampleRate * len), AC.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.6);
      const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
      src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 700 + Math.min(n, 10) * 60; g.gain.value = Math.min(0.55, 0.18 + n * 0.035);
      src.connect(f); f.connect(g); g.connect(AC.destination); src.start();
      tone(62, 0.32, 'sine', 0.22);
    } catch (e) { /* 무시 */ }
  }
  const TIER_F = [0, 523.25, 659.25, 783.99];
  const buzz = ms => { if (cfg.vib && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { /* 무시 */ } };
  const wait = ms => new Promise(r => setTimeout(r, ms * (cfg.fast ? 0.45 : 1)));

  // ───── 배치 ─────
  function layout() {
    // 폭과 화면 높이 둘 다 맞춘다: 보드 위 패널 약 260px, 아래 HP 패널 약 90px가 한 화면에 들어오게
    const avail = Math.min($('boardWrap').clientWidth, 440), byH = Math.max(46, Math.floor((window.innerHeight - 350) / 6));
    cell = Math.min(Math.floor(avail / 6), byH); W = cell * 6;
    document.documentElement.style.setProperty('--cell', cell + 'px');
    $('svg').setAttribute('viewBox', '0 0 ' + W + ' ' + W);
  }
  const center = i => [T.cx(i) * cell + cell / 2, T.cy(i) * cell + cell / 2];
  function place(el, i, rowsAbove) { el.style.transform = 'translate(' + (T.cx(i) * cell) + 'px,' + ((T.cy(i) - (rowsAbove || 0)) * cell) + 'px)'; }

  // ───── 전투 ─────
  function newBattle() {
    S = T.createBattle({ seed: (Date.now() % 2147483647) >>> 0, load: cfg.load, walls: cfg.walls, mode: cfg.mode });
    els = {}; logs = []; path = []; busy = false;
    const tl = $('tiles'); tl.innerHTML = '';
    for (let i = 0; i < 36; i++) if (S.wall[i]) { const w = document.createElement('div'); w.className = 'wall'; w.innerHTML = '<i></i>'; place(w, i); w.dataset.wall = i; tl.appendChild(w); }
    renderBoard(null); renderAll(); clearPreview(); renderHud(null);
    $('logBody').textContent = '같은 색 타일을 손가락으로 이어 그리세요. 드래그 중에 단계 눈금과 보드 위 표시가 손을 뗐을 때 일어날 일을 보여 줍니다.';
  }
  function tileEl(t) {
    const d = document.createElement('div');
    d.className = 'tile c' + t.c; d.innerHTML = '<div class="face"><i class="shape"></i></div>';
    return d;
  }
  function renderMark(el, t) {
    let mk = el.querySelector('.mk');
    if (!t.m) { if (mk) mk.remove(); return; }
    if (!mk) { mk = document.createElement('b'); el.querySelector('.face').appendChild(mk); }
    const rem = Math.max(0, t.m.born + 3 - S.turn);
    mk.className = 'mk ' + t.m.t;
    mk.innerHTML = MK[t.m.t] + '<span class="ttl">' + '<s></s>'.repeat(Math.min(3, rem)) + '</span>';
  }
  function renderBoard(spawned) {
    const seen = new Set(), tl = $('tiles');
    for (let i = 0; i < 36; i++) {
      const t = S.cells[i]; if (!t) continue; seen.add(t.id);
      let el = els[t.id];
      if (!el) {
        el = tileEl(t); els[t.id] = el; tl.appendChild(el);
        const sp = spawned && spawned.find(s => s.id === t.id);
        if (sp) {
          el.style.transition = 'none'; place(el, i, T.cy(i) + sp.drop + 1); void el.offsetWidth; el.style.transition = '';
          requestAnimationFrame(() => place(el, i));
        } else place(el, i);
      } else place(el, i);
      el.className = 'tile c' + t.c;
      renderMark(el, t);
    }
    Object.keys(els).forEach(id => { if (!seen.has(+id)) { els[id].remove(); delete els[id]; } });
    tl.querySelectorAll('.wall').forEach(w => place(w, +w.dataset.wall));
    const wr = S.st.wrap && S.st.wrap.turn === S.turn + 1 ? S.st.wrap : null;
    $('board').classList.toggle('wrapB', !!wr && !wr.all);
    $('board').classList.toggle('wrapAll', !!wr && wr.all);
  }

  // ───── 상단·하단 패널 ─────
  function renderEnemy(v) {
    const E = S.enemy, hp = v ? v.hp : E.hp, mx = E.maxHp, guard = v ? v.guard : E.guard;
    $('eName').textContent = E.name;
    $('eMeta').textContent = S.mode === 'boss' ? '보스전 · 턴 ' + Math.min(S.turn + 1, S.turnLimit) + '/' + S.turnLimit : '연습 · 턴 ' + (S.turn + 1) + ' · 처치 ' + S.stat.kills;
    const pct = Math.max(0, hp / mx * 100);
    $('eFill').style.width = pct + '%';
    $('eGhost').style.width = pct + '%';
    $('eGuardBar').style.width = Math.min(100, guard / mx * 100) + '%';
    $('eTxt').textContent = hp + ' / ' + mx + (guard ? '  · 보호막 ' + guard : '');
    const it = T.intentOf(S), row = [];
    if (it.type === 'atk') row.push('<span class="chip intent atk">⚔️ 다음: 공격 ' + it.value + '</span>');
    else if (it.type === 'guard') row.push('<span class="chip intent guard">🛡️ 다음: 방어 +' + it.value + '</span>');
    else if (it.type === 'charge') row.push('<span class="chip intent charge' + (it.imminent ? ' imm' : '') + '">⚡ 충전 ' + it.value + (it.imminent ? ' · 마지막 턴' : ' · ' + it.turnsLeft + '턴') + '</span><span class="chip"><span class="dot c' + it.color + '"></span>' + CN[it.color] + ' ' + it.need + '칸+ 저지</span>');
    if (guard > 0) row.push('<span class="chip guard">적 보호막 ' + guard + '</span>');
    if (E.vuln > 0) row.push('<span class="chip vuln">취약 ×1.5</span>');
    $('eRow').innerHTML = row.join('');
  }
  function renderPlayer(v) {
    const P = S.player, hp = v ? v.php : P.hp, sh = v ? v.shield : P.shield, cap = T.shieldCap(S);
    $('pHp').style.width = (hp / P.maxHp * 100) + '%'; $('pHpT').textContent = hp + ' / ' + P.maxHp;
    $('pSh').style.width = Math.min(100, sh / cap * 100) + '%'; $('pShT').textContent = sh + ' / ' + cap;
    const chips = T.storeChips(S).map(c => '<span class="chip">' + (c.color >= 0 ? '<span class="dot c' + c.color + '"></span>' : '') + c.text + '</span>');
    $('pRow').innerHTML = chips.join('') || '<span class="chip" style="opacity:.6">저장·예약 없음</span>';
    $('pRow').style.display = '';
  }
  function renderSlots(activeColor) {
    $('slots').innerHTML = S.load.map((id, c) => {
      const w = WP[id], th = T.tierList(w);
      return '<button class="slot c' + c + (activeColor === c ? ' active' : '') + '" data-c="' + c + '"><div class="n">' + w.name + '</div><div class="g"><span class="grade ' + w.grade + '">' + (w.grade === 'R01' ? 'R' : w.grade) + '</span>' + (th.length ? '<b>' + th.join('/') + '</b>칸' : '스킬 없음') + '</div></button>';
    }).join('');
  }
  function renderStats() {
    const ts = S.stat.turns, n = ts.length;
    if (!n) { $('stats').innerHTML = '<h4 style="margin:0 0 4px;font-size:12px;color:var(--sub);font-weight:600">이번 전투 통계</h4>아직 턴이 없습니다.'; return; }
    const dmg = ts.reduce((a, t) => a + t.base + t.skill, 0), sk = ts.reduce((a, t) => a + t.skill, 0);
    const withSkill = ts.filter(t => t.max > 0), dist = [0, 0, 0, 0]; withSkill.forEach(t => dist[t.tier]++);
    const avgL = ts.reduce((a, t) => a + t.L, 0) / n, ints = ts.filter(t => t.interrupt).length;
    $('stats').innerHTML = '<h4 style="margin:0 0 4px;font-size:12px;color:var(--sub);font-weight:600">이번 전투 통계</h4>' +
      '턴 <b>' + n + '</b> · 턴당 피해 <b>' + Math.round(dmg / n) + '</b> · 스킬 비중 <b>' + (dmg ? Math.round(sk / dmg * 100) : 0) + '%</b> · 평균 <b>' + avgL.toFixed(1) + '</b>칸 · 저지 <b>' + ints + '</b>' +
      (S.mode === 'practice' ? ' · 처치 <b>' + S.stat.kills + '</b> · 쓰러짐 <b>' + S.stat.falls + '</b>' : '') +
      '<div class="tierdist"><span>미발동 ' + dist[0] + '</span><span>1단계 ' + dist[1] + '</span><span>2단계 ' + dist[2] + '</span><span>3단계 ' + dist[3] + '</span></div>';
  }
  function renderAll() { renderEnemy(); renderPlayer(); renderSlots(); renderStats(); }

  // ───── HUD와 미리보기 ─────
  function renderHud(rep, rawLen) {
    const hud = $('hud');
    if (!rep) {
      hud.classList.remove('on');
      const it = T.intentOf(S);
      hud.innerHTML = '<div class="idle">같은 색 타일을 이어 그리세요 (8방향, 2칸 이상). 끝 구간 색의 무기가 <b style="color:var(--gold)">4/6/8칸</b>에서 단계를 올립니다.' +
        (it.type === 'charge' ? '<br>⚡ 충전 저지: <span class="dot c' + it.color + '"></span>' + CN[it.color] + ' ' + it.need + '칸 이상' : '') + '</div>';
      return;
    }
    const w = WP[S.load[rep.color]], ti = rep.ti, t = rep.tier;
    hud.classList.add('on'); hud.style.setProperty('--hc', COLOR_HEX[rep.color]);
    let pips = '';
    for (let k = 0; k < ti.max; k++) pips += '<span class="pip' + (k < t ? (ti.accel && k === t - 1 && !w.accelEffect ? ' gold' : ' on') : '') + '"></span>';
    let next;
    if (!ti.max) next = '스킬 없음';
    else if (ti.stanceFail) next = '자세 불성립: 모든 이음을 사선으로';
    else if (t < ti.max) next = (t + 1) + '단계까지 ' + Math.max(1, ti.th[t] - rep.L) + '칸';
    else next = '최대 단계';
    let l2;
    if (!ti.max) l2 = '시작 장비: 기본 타격만 (' + T.vOf(w) + ' × 칸 수)';
    else if (t > 0) l2 = '<em>' + t + '단계</em> ' + w.tiers[t - 1];
    else l2 = '<span style="color:var(--sub)">' + ti.th[0] + '칸부터 1단계:</span> ' + w.tiers[0];
    const tags = [];
    if (ti.accel) tags.push('<span class="tag">각인</span>');
    if (rep.met) tags.push('<span class="tag">저지!</span>');
    if (rep.A.wrapUsed) tags.push('<span class="tag">균열</span>');
    if (rep.pass >= 0) tags.push('<span class="tag">통과</span>');
    const est = rep.color === G ? '보호막 <b>+' + rep.shieldGain + '</b>' + (rep.dmgTotal ? ' · 피해 <b>' + rep.dmgTotal + '</b>' : '') : '피해 <b>' + rep.dmgTotal + '</b>' + (rep.shieldGain ? ' · 보호막 +' + rep.shieldGain : '');
    hud.innerHTML = '<div class="l1"><span class="dot c' + rep.color + '"></span><span class="wname">' + w.name + (w.skill ? ' · ' + w.skill : '') + '</span><span class="pips">' + pips + '</span></div>' +
      '<div class="l1"><span class="next">' + rep.L + '칸 · ' + next + '</span>' + tags.join('') + '<span style="flex:1"></span><span class="est">예상 ' + est + '</span></div>' +
      '<div class="l2">' + l2 + '</div>';
  }
  function clearPreview() {
    $('pv').innerHTML = '';
    const svg = $('svg'); while (svg.firstChild) svg.removeChild(svg.firstChild);
    Object.values(els).forEach(el => el.classList.remove('sel', 'pass'));
  }
  function svgEl(tag, attrs) { const e = document.createElementNS(SVGNS, tag); Object.keys(attrs).forEach(k => e.setAttribute(k, attrs[k])); return e; }
  function drawPath(p) {
    const svg = $('svg'); if (!p.length) return;
    const color = COLOR_HEX[S.cells[p[0]].c], wrap = T.wrapOn(S, S.cells[p[0]].c), wd = Math.max(6, cell * 0.16);
    const segs = [];
    for (let k = 1; k < p.length; k++) {
      const a = center(p[k - 1]), b = center(p[k]), l = T.link(p[k - 1], p[k], wrap);
      if (l && l.wrapped) {
        const ex = [a[0] + l.d[0] * cell * 0.7, a[1] + l.d[1] * cell * 0.7], en = [b[0] - l.d[0] * cell * 0.7, b[1] - l.d[1] * cell * 0.7];
        segs.push([a, ex, true], [en, b, true]);
      } else segs.push([a, b, false]);
    }
    segs.forEach(([a, b, wr]) => {
      svg.appendChild(svgEl('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: '#000', 'stroke-width': wd + 4, 'stroke-linecap': 'round', opacity: 0.45 }));
      svg.appendChild(svgEl('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: color, 'stroke-width': wd, 'stroke-linecap': 'round', 'stroke-dasharray': wr ? '6 6' : '' }));
    });
    p.forEach(i => { const c = center(i); svg.appendChild(svgEl('circle', { cx: c[0], cy: c[1], r: wd * 0.75, fill: '#fff', opacity: 0.9 })); });
  }
  function drawFx(rep) {
    const pv = $('pv'), svg = $('svg');
    const box = (i, cls, inner, style) => { const d = document.createElement('div'); d.className = 'pv ' + cls; d.style.transform = 'translate(' + T.cx(i) * cell + 'px,' + T.cy(i) * cell + 'px)'; if (style) d.setAttribute('style', d.getAttribute('style') + ';' + style); d.innerHTML = inner || '<i></i>'; pv.appendChild(d); };
    rep.fx.forEach(f => {
      if (f.type === 'shatter') f.cells.forEach(i => box(i, 'shatter'));
      else if (f.type === 'paint') f.cells.forEach(i => box(i, 'paint', '<i></i>', '--pc:' + COLOR_HEX[f.color]));
      else if (f.type === 'mark') f.cells.forEach(i => box(i, 'mark', '<i>+' + MK[f.mark] + '</i>'));
      else if (f.type === 'strike') f.cells.forEach(i => box(i, 'strike'));
      else if (f.type === 'explode') { box(f.center, 'blast'); f.cells.forEach(i => box(i, 'shatter')); }
      else if (f.type === 'chain' || f.type === 'beam') {
        const pts = f.cells.map(center).map(c => c.join(',')).join(' ');
        svg.appendChild(svgEl('polyline', { points: pts, fill: 'none', stroke: f.type === 'chain' ? '#fff27a' : '#9cc6f2', 'stroke-width': 3, 'stroke-dasharray': '7 5', 'stroke-linejoin': 'round', opacity: 0.95 }));
      } else if (f.type === 'swap') {
        const a = center(f.cells[0]), b = center(f.cells[1]);
        svg.appendChild(svgEl('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: '#fff', 'stroke-width': 2.5, 'stroke-dasharray': '3 5', opacity: 0.9 }));
        [a, b].forEach(c => svg.appendChild(svgEl('circle', { cx: c[0], cy: c[1], r: cell * 0.3, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-dasharray': '4 4' })));
      }
    });
  }
  function updateDrag() {
    clearPreview();
    path.forEach(i => { const t = S.cells[i], el = t && els[t.id]; if (el) el.classList.add(t.c === S.cells[path[0]].c ? 'sel' : 'pass'); });
    drawPath(path);
    let p = path.slice();
    if (p.length && S.cells[p[p.length - 1]].c !== S.cells[p[0]].c) p.pop();
    const rep = p.length >= 2 ? T.resolve(S, p, true) : null;
    renderHud(rep); renderSlots(rep ? rep.color : (path.length ? S.cells[path[0]].c : -1));
    if (path.length && T.wrapOn(S, S.cells[path[0]].c)) {
      const last = path[path.length - 1];
      for (let j = 0; j < 36; j++) { const l = T.link(last, j, true); if (l && l.wrapped && T.canExtend(S, path, j)) { const d = document.createElement('div'); d.className = 'pv portal' + (jumping ? ' on' : ''); d.style.transform = 'translate(' + T.cx(j) * cell + 'px,' + T.cy(j) * cell + 'px)'; d.innerHTML = '<i></i>'; $('pv').appendChild(d); } }
      if (jumping) { const h = document.createElement('div'); h.className = 'jumphint'; h.textContent = '균열 이동 중: 빛나는 맞은편 칸으로'; $('pv').appendChild(h); }
    }
    if (rep) {
      drawFx(rep);
      const e = center(path[path.length - 1]);
      const b = document.createElement('div'); b.className = 'lenbadge'; b.style.left = e[0] + 'px'; b.style.top = e[1] + 'px'; b.style.setProperty('--hc', COLOR_HEX[rep.color]); b.textContent = rep.L; $('pv').appendChild(b);
      if (rep.tier > prevTier) { tone(TIER_F[rep.tier], 0.2, 'sine', 0.2); buzz(rep.tier === 3 ? [20, 30, 30] : 18); }
      prevTier = rep.tier;
    } else prevTier = 0;
  }

  // ───── 입력 ─────
  function local(e) { const r = $('board').getBoundingClientRect(); return [(e.clientX - r.left) * (W / r.width), (e.clientY - r.top) * (W / r.height)]; }
  function cellAt(x, y, strict) {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    if (gx < 0 || gy < 0 || gx > 5 || gy > 5) return -1;
    if (strict) { const fx = x / cell - gx - 0.5, fy = y / cell - gy - 0.5; if (fx * fx + fy * fy > 0.43 * 0.43) return -1; }
    return T.ix(gx, gy);
  }
  let jumping = false;
  /** 균열 턴: 끝 칸이 가장자리에 있을 때 그 바깥으로 손가락을 빼면 '균열 이동' 상태가 되고, 맞은편 칸에 닿을 때까지 중간 칸(끝 칸 자신 포함)은 무시한다. 그 상태에서 손을 떼면 균열 없이 확정한다 */
  function exitsEdge(x, y, last) {
    const lx = T.cx(last), ly = T.cy(last), m = cell * 0.15;
    return (x < -m && lx === 0) || (x > W + m && lx === 5) || (y < -m && ly === 0) || (y > W + m && ly === 5);
  }
  function feed(x, y) {
    const last = path[path.length - 1], color = S.cells[path[0]].c;
    if (T.wrapOn(S, color)) {
      if (!jumping && exitsEdge(x, y, last)) { jumping = true; updateDrag(); return; }
      if (jumping) {
        const j = cellAt(x, y, true); if (j < 0) return;
        const l = T.link(last, j, true);
        if (l && l.wrapped && T.canExtend(S, path, j)) { path.push(j); jumping = false; tone(880, 0.12, 'sine', 0.12); updateDrag(); }
        return;
      }
    }
    const i = cellAt(x, y, true); if (i < 0) return;
    if (i === last) return;
    if (path.length >= 2 && i === path[path.length - 2]) { path.pop(); updateDrag(); return; }
    if (T.link(last, i, false) && T.canExtend(S, path, i)) { path.push(i); tone(260 + path.length * 35, 0.05, 'triangle', 0.05); updateDrag(); }
  }
  const board = $('board');
  board.addEventListener('pointerdown', e => {
    if (busy || S.outcome) return;
    audioInit();
    const [x, y] = local(e), i = cellAt(x, y, false);
    if (i < 0 || !S.cells[i]) return;
    e.preventDefault();
    try { board.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ }
    dragging = true; jumping = false; path = [i]; prevTier = 0; lastPt = [x, y]; updateDrag();
  });
  function track(e) {
    // 브라우저가 한 프레임 안의 이동을 합쳐 보내므로 합쳐진 이벤트를 모두 풀고, 그 사이도 1/5칸 간격으로 채운다
    const list = (e.getCoalescedEvents && e.getCoalescedEvents().length) ? e.getCoalescedEvents() : [e];
    for (const ev of list) {
      const [x, y] = local(ev), [px, py] = lastPt, d = Math.hypot(x - px, y - py), n = Math.max(1, Math.ceil(d / (cell / 5)));
      for (let k = 1; k <= n; k++) feed(px + (x - px) * k / n, py + (y - py) * k / n);
      lastPt = [x, y];
    }
  }
  board.addEventListener('pointermove', e => { if (!dragging) return; e.preventDefault(); track(e); });
  function endDrag(cancel, e) {
    if (!dragging) return;
    if (!cancel && e) track(e);
    dragging = false;
    const p = path.slice(); path = [];
    if (p.length && S.cells[p[p.length - 1]].c !== S.cells[p[0]].c) p.pop();
    if (!cancel && T.analyze(S, p)) commit(p);
    else { clearPreview(); renderHud(null); renderSlots(); }
  }
  board.addEventListener('pointerup', e => endDrag(false, e));
  board.addEventListener('pointercancel', () => endDrag(true));
  document.addEventListener('touchmove', e => { if (dragging) e.preventDefault(); }, { passive: false });

  // ───── 연출 ─────
  function floatText(host, text, cls, dx) {
    const f = document.createElement('div'); f.className = 'float ' + (cls || '');
    f.textContent = text; f.style.left = (40 + (dx || 0) + Math.random() * 30) + '%'; f.style.top = '30%';
    host.appendChild(f); setTimeout(() => f.remove(), 1000);
  }
  function burst(i, c, big) {
    const layer = $('fxl'), p = center(i), col = COLOR_HEX[c] || '#ffcf6b', n = big ? 14 : 9;
    const fb = document.createElement('i'); fb.className = 'flashbox';
    fb.style.left = (p[0] - cell / 2) + 'px'; fb.style.top = (p[1] - cell / 2) + 'px'; fb.style.width = fb.style.height = cell + 'px';
    layer.appendChild(fb); setTimeout(() => fb.remove(), 400);
    for (let k = 0; k < n; k++) {
      const sp = document.createElement('i'), a = Math.random() * Math.PI * 2, dist = cell * (0.55 + Math.random() * (big ? 1.4 : 0.9));
      sp.className = 'spark'; sp.style.left = p[0] + 'px'; sp.style.top = p[1] + 'px'; sp.style.background = k % 3 === 0 ? '#ffe2a6' : col;
      sp.style.setProperty('--dx', (Math.cos(a) * dist).toFixed(1) + 'px'); sp.style.setProperty('--dy', (Math.sin(a) * dist).toFixed(1) + 'px');
      layer.appendChild(sp); setTimeout(() => sp.remove(), 700);
    }
  }
  function ring(i, scale) {
    const r = document.createElement('i'), p = center(i), sz = cell * scale;
    r.className = 'ring'; r.style.left = (p[0] - sz / 2) + 'px'; r.style.top = (p[1] - sz / 2) + 'px'; r.style.width = r.style.height = sz + 'px';
    $('fxl').appendChild(r); setTimeout(() => r.remove(), 560);
  }
  function shake(big) { const b = $('board'), c = big ? 'shake2' : 'shake'; b.classList.remove(c); void b.offsetWidth; b.classList.add(c); setTimeout(() => b.classList.remove(c), 450); }
  function banner(html, cls, color, ms) {
    const b = document.createElement('div'); b.className = 'b ' + (cls || ''); b.innerHTML = html; b.style.setProperty('--bc', color);
    $('banner').innerHTML = ''; $('banner').appendChild(b);
    requestAnimationFrame(() => b.classList.add('show'));
    setTimeout(() => { b.classList.remove('show'); setTimeout(() => b.remove(), 250); }, ms);
  }
  async function commit(p) {
    busy = true; clearPreview();
    const idAt = S.cells.map(t => t && t.id), colAt = S.cells.map(t => t && t.c), pathIds = p.map(i => idAt[i]);
    const rep = T.resolve(S, p, false);
    if (!rep) { busy = false; renderAll(); renderHud(null); return; }
    renderHud(null); renderSlots(rep.color);
    const w = WP[rep.weapon], col = COLOR_HEX[rep.color];
    // 1) 경로 타격
    for (const id of pathIds) { const el = els[id]; if (el) { el.classList.add('hit'); } await wait(Math.max(14, 60 - p.length * 4)); }
    if (rep.color === G) floatText($('player'), '+' + rep.base, 'heal');
    else if (rep.base) floatText($('enemy'), rep.base, 'dmg', -20);
    // 1-2) 불씨 폭발: 중심마다 충격파, 연쇄 순서대로
    const blasts = rep.fx.filter(f => f.type === 'explode');
    for (const b of blasts) {
      ring(b.center, 3.4); burst(b.center, R, true);
      b.cells.forEach(i => { const el = els[idAt[i]]; if (el) el.classList.add('boom'); burst(i, colAt[i]); });
      boomSound(b.cells.length + 3); buzz(30); shake(b.cells.length >= 4);
      await wait(170);
    }
    if (blasts.length) floatText($('enemy'), '폭발 ' + rep.markDmg, 'skill', -5);
    // 2) 스킬
    if (rep.tier > 0) {
      const t3 = rep.tier === 3;
      banner((t3 ? '「' + w.skill + '」' : w.skill) + '<small>' + rep.tier + '단계' + (rep.ti.accel && !w.accelEffect ? ' · 각인' : '') + '</small>', t3 ? 't3' : '', col, t3 ? 900 : 600);
      if (t3) { tone(523.25, 0.35, 'sine', 0.16); tone(659.25, 0.35, 'sine', 0.14, 0.04); tone(783.99, 0.45, 'sine', 0.14, 0.08); buzz([25, 40, 40]); $('board').classList.add('shake'); setTimeout(() => $('board').classList.remove('shake'), 400); }
      else tone(TIER_F[rep.tier], 0.2, 'triangle', 0.14);
    }
    rep.painted.forEach(pt => { const el = els[pt.id]; if (el) { el.className = 'tile c' + pt.c + ' flash'; } });
    const shCells = rep.fx.filter(f => f.type === 'shatter' || f.type === 'strike').reduce((a, f) => a.concat(f.cells), []);
    shCells.forEach((i, k) => setTimeout(() => { const el = els[idAt[i]]; if (el) el.classList.add('boom'); burst(i, colAt[i], shCells.length <= 2); }, k * 28 * (cfg.fast ? 0.5 : 1)));
    if (shCells.length) { boomSound(shCells.length); buzz(shCells.length >= 5 ? [30, 30, 40] : 20); if (shCells.length >= 4) shake(shCells.length >= 7); }
    const extra = rep.skill + (blasts.length ? 0 : rep.markDmg) + rep.empDmg;
    if (extra) floatText($('enemy'), extra, 'skill', 15);
    if (rep.color !== G && rep.shieldGain) floatText($('player'), '+' + rep.shieldGain, 'heal small');
    if (rep.color === G && rep.shieldGain > rep.base) floatText($('player'), '+' + (rep.shieldGain - rep.base), 'heal small', 20);
    if (rep.interrupt) banner('충전 저지!<small>다음 턴 취약 ×1.5</small>', '', '#2fb37a', 700);
    renderEnemy(rep.afterPlayer); renderPlayer(rep.afterPlayer);
    await wait(rep.tier || shCells.length ? 340 + Math.min(shCells.length, 10) * 15 : 160);
    // 3) 제거와 보충
    rep.removedIds.forEach(id => { const el = els[id]; if (el) el.classList.add('pop'); });
    await wait(200);
    renderBoard(rep.spawned);
    await wait(260);
    // 4) 적 행동
    rep.enemyHits.forEach((h, k) => {
      setTimeout(() => {
        if (h.hp > 0) { floatText($('player'), '-' + h.hp, 'hurt'); $('player').classList.add('hurt'); setTimeout(() => $('player').classList.remove('hurt'), 450); buzz(h.heavy ? 60 : 30); tone(h.heavy ? 110 : 160, 0.25, 'sawtooth', 0.08); }
        else floatText($('player'), '막음 ' + h.ab, 'heal small');
      }, k * 200);
    });
    if (rep.enemyHits.some(h => h.heavy)) banner('충전 강공격!', '', '#ff6b3d', 650);
    if (rep.counter) floatText($('enemy'), rep.counter, 'skill small', 30);
    renderAll(); renderBoard(null);
    logTurn(rep);
    busy = false;
    if (S.outcome) setTimeout(showResult, 500);
  }
  function esc(s) { return String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
  function logTurn(rep) {
    const html = '<div class="t"><div><b>턴 ' + rep.turn + '</b></div>' + rep.lines.map(l => '<div>' + esc(l) + '</div>').join('') +
      rep.enemyLines.map(l => '<div class="e">' + esc(l) + '</div>').join('') +
      rep.startLines.map(l => '<div class="log-start">다음 턴 시작: ' + esc(l) + '</div>').join('') + '</div>';
    logs.unshift(html); logs = logs.slice(0, 4);
    $('logBody').innerHTML = logs.join('');
  }

  // ───── 모달 ─────
  function openSheet(html, bind) {
    $('sheet').innerHTML = html; $('modal').hidden = false; $('sheet').scrollTop = 0;
    $('sheet').querySelectorAll('.x').forEach(x => x.onclick = closeSheet);
    if (bind) bind($('sheet'));
  }
  function closeSheet() { $('modal').hidden = true; }
  $('modal').addEventListener('click', e => { if (e.target === $('modal')) closeSheet(); });
  function weaponDetail(w) {
    const th = T.tierList(w);
    if (!w.skill) return '<div class="cc">콤보 스킬 없음: 스킬이 있는 무기를 장착하면 칸 수에 따라 발동한다. 1칸분 V = ' + T.vOf(w) + '</div>';
    return th.map((n, k) => '<div class="tt"><b>' + (k + 1) + '단계 ' + n + '칸</b><span>' + esc(w.tiers[k]) + '</span></div>').join('') +
      (w.note ? '<div class="cc">' + esc(w.note) + '</div>' : '') + '<div class="cc">1칸분 V = ' + T.vOf(w) + (w.color === G ? ' (보호막)' : '') + (w.stance ? ' · 자세 전용' : '') + '</div>';
  }
  function openPicker(c) {
    const list = WEAPONS.filter(w => w.color === c).sort((a, b) => GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade]);
    openSheet('<h3><span><span class="dot c' + c + '"></span>' + CN[c] + ' 무기 ' + list.length + '종</span><button class="x">×</button></h3>' +
      list.map(w => '<div class="witem c' + c + (S.load[c] === w.id ? ' eq open' : '') + '" data-id="' + w.id + '"><div class="h"><div><div class="nm"><span class="grade ' + w.grade + '">' + (w.grade === 'R01' ? 'R' : w.grade) + '</span>' + w.name + '</div>' +
        (w.skill ? '<div class="sk">「' + w.skill + '」 ' + T.tierList(w).join('/') + '칸</div><div class="cc">' + esc(w.concept) + '</div>' : '<div class="cc">시작 장비 · 스킬 없음</div>') +
        '</div><button class="eqbtn' + (S.load[c] === w.id ? ' on' : '') + '" data-eq="' + w.id + '">' + (S.load[c] === w.id ? '장착 중' : '장착') + '</button></div><div class="det">' + weaponDetail(w) + '</div></div>').join(''),
    sh => {
      sh.querySelectorAll('.witem').forEach(it => it.addEventListener('click', e => { if (e.target.closest('[data-eq]')) return; it.classList.toggle('open'); }));
      sh.querySelectorAll('[data-eq]').forEach(b => b.addEventListener('click', () => {
        const id = b.dataset.eq; S.load[c] = id; cfg.load[c] = id; store.set('cfg', cfg); closeSheet(); renderAll(); renderHud(null);
      }));
    });
  }
  $('slots').addEventListener('click', e => { const b = e.target.closest('.slot'); if (b && !busy) openPicker(+b.dataset.c); });
  function openSettings() {
    const seg = (k, opts) => '<div class="seg" data-k="' + k + '">' + opts.map(([v, l]) => '<button data-v="' + v + '" class="' + (String(cfg[k]) === String(v) ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
    const tg = (k, l) => '<label class="toggle"><span>' + l + '</span><input type="checkbox" data-t="' + k + '"' + (cfg[k] ? ' checked' : '') + '></label>';
    openSheet('<h3>설정<button class="x">×</button></h3>' +
      '<div class="lab">모드</div>' + seg('mode', [['practice', '연습 (끝없이)'], ['boss', '보스전 900 HP · 18턴']]) +
      '<div class="lab">벽 배치 (실제 스테이지 상위 배치)</div>' + seg('walls', [[0, '없음'], [4, '벽 4개'], [6, '벽 6개']]) +
      '<div class="lab">장착 프리셋 (누르면 새 전투)</div>' + PRESETS.map((p, k) => '<button class="preset" data-p="' + k + '"><b>' + p.name + '</b><small>' + p.desc + '</small></button>').join('') +
      '<div class="lab">기타</div>' + tg('sound', '소리') + tg('vib', '진동 (안드로이드)') + tg('fast', '빠른 연출') +
      '<button class="primary" id="btnNew">새 전투 시작</button>',
    sh => {
      sh.querySelectorAll('.seg').forEach(sg => sg.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = sg.dataset.k; cfg[k] = k === 'walls' ? +b.dataset.v : b.dataset.v; sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); store.set('cfg', cfg); }));
      sh.querySelectorAll('[data-t]').forEach(t => t.addEventListener('change', () => { cfg[t.dataset.t] = t.checked; store.set('cfg', cfg); if (t.dataset.t === 'sound' && t.checked) audioInit(); }));
      sh.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => { cfg.load = PRESETS[+b.dataset.p].load.slice(); store.set('cfg', cfg); closeSheet(); newBattle(); }));
      sh.querySelector('#btnNew').addEventListener('click', () => { closeSheet(); newBattle(); });
    });
  }
  function openHelp() {
    openSheet('<h3>규칙<button class="x">×</button></h3><div class="help">' +
      '<p>같은 색 타일을 <b>8방향</b>으로 이어 그립니다(2칸 이상). 손가락을 한 칸 뒤로 되돌리면 취소됩니다.</p>' +
      '<p>그 색에 장착한 무기의 <b>콤보 스킬</b>이 칸 수에 따라 발동합니다. 기본 <b>4/6/8칸</b>, 등급 최대 단계 R 1 · SR 2 · SSR·UR 3. 시작 장비는 스킬이 없습니다.</p>' +
      '<p>드래그 중 위쪽 눈금과 보드 위 표시가 <b>손을 뗐을 때 일어날 일</b>을 그대로 보여 줍니다: 금색 점선 = 파쇄, 빗금 = 물들이기, 노랑 점선 = 연쇄, 배지 = 새 표식.</p>' +
      '<p><b>각인</b>: 일부 무기는 모양 조건을 맞추면 단계 +1 (서리 지팡이 끝 칸 중앙, 태양 대검 X 교차, 균열 지팡이 마주 보는 가장자리). 뇌전 부적·폭풍 인덕터는 우회 경로(시작·끝 맨해튼 2 이하, 5칸 이상)면 연쇄·축전 +1.</p>' +
      '<p><b>표식</b> (3턴, 타일을 따라 떨어짐): 불씨는 빨강 경로에 넣으면 1칸분 피해와 함께 <b>주변 8칸 폭발</b>(범위 안의 다른 불씨는 연쇄), 결정은 파랑 경로에서 2칸으로 셈, 새싹은 초록 경로에서 다음 턴 HP 4% 회복, 전하는 노랑 경로가 하나라도 포함하면 보드 전체가 방전.</p>' +
      '<p><b>충전</b>: 2턴 안에 요구 색을 요구 칸 수 이상 한 번에 이으면 저지 → 적 행동 없음, 다음 턴 취약 ×1.5. 실패하면 충전 강공격.</p>' +
      '<p><b>균열</b>이 열린 턴에는 가장자리 밖으로 손가락을 빼면 맞은편 칸으로 이어집니다. <b>천뢰 전도봉</b>을 장착하면 노랑 경로가 노랑이 아닌 칸 1개를 지나갈 수 있습니다.</p>' +
      '<p>무기 슬롯을 누르면 그 색 무기 12~13종을 고르고 단계별 효과를 볼 수 있습니다. 전투 중에 바꿔도 됩니다.</p></div>' +
      '<button class="primary x" style="font-size:15px;color:#160c03">시작하기</button>');
  }
  function showResult() {
    const ts = S.stat.turns, n = ts.length, dmg = ts.reduce((a, t) => a + t.base + t.skill, 0), sk = ts.reduce((a, t) => a + t.skill, 0);
    const win = S.outcome === 'victory';
    openSheet('<h3>' + (win ? '승리' : '패배') + '<button class="x">×</button></h3><div class="res"><div class="big" style="color:' + (win ? 'var(--gold)' : '#ff7a7a') + '">' + (win ? n + '턴 만에 처치' : '18턴 안에 처치하지 못함') + '</div>' +
      '<div style="color:var(--sub);font-size:13px">턴당 피해 ' + Math.round(dmg / Math.max(1, n)) + ' · 스킬 비중 ' + (dmg ? Math.round(sk / dmg * 100) : 0) + '% · 남은 HP ' + S.player.hp + '</div></div>' +
      '<button class="primary" id="btnAgain">같은 설정으로 다시</button>', sh => sh.querySelector('#btnAgain').addEventListener('click', () => { closeSheet(); newBattle(); }));
  }
  $('btnMenu').addEventListener('click', () => { if (!busy) openSettings(); });
  $('btnHelp').addEventListener('click', openHelp);

  // ───── 시작 ─────
  window.addEventListener('resize', () => { layout(); if (S) { renderBoard(null); clearPreview(); } });
  layout(); newBattle();
  if (!store.get('seenHelp', false)) { store.set('seenHelp', true); openHelp(); }
  window.__tf = { get S() { return S; }, commit, cfg };
})();
