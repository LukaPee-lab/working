/* Tile Forge: Anvilheart — 콤보 스킬 v1.0 프로토타입 엔진
 * 위키 「타일포지 무기 50종 콤보 스킬 v1.0」 4장(판정 계약)과 5장(무기 50종)을 그대로 옮겼다.
 * 상태는 순수 데이터라 structuredClone으로 복제해 미리보기(dry run)를 같은 코드로 돌린다.
 */
(function (root) {
  'use strict';
  const N = 6, R = 0, B = 1, G = 2, Y = 3;
  const CN = ['빨강', '파랑', '초록', '노랑'];
  const DIR8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]; // 위부터 시계 방향
  const MAX_TIER = { R01: 0, R: 1, SR: 2, SSR: 3, UR: 3 };
  const BASE_CAP = 40, H0 = 60, VULN = 1.5, MARK_CAP = 4, MARK_TTL = 3;
  // 1칸분 V: 플레이어 기본 공격 7 × 장비 1레벨 계수(등급은 v1.0 기준). 초록은 H×계수.
  const VT = {
    [R]: { R01: 7, R: 7, SR: 11, SSR: 14, UR: 18 },
    [B]: { R01: 6, R: 6, SR: 9, SSR: 12, UR: 15 },
    [G]: { R01: 4, R: 4, SR: 6, SSR: 8, UR: 10 },
    [Y]: { R01: 6, R: 6, SR: 9, SSR: 12, UR: 15 },
  };
  const MARK_NAME = { ember: '불씨', crystal: '결정', sprout: '새싹', charge: '전하' };

  const ix = (x, y) => y * N + x, cx = i => i % N, cy = i => (i / N) | 0;
  const inb = (x, y) => x >= 0 && x < N && y >= 0 && y < N;
  const cheb = (a, b) => Math.max(Math.abs(cx(a) - cx(b)), Math.abs(cy(a) - cy(b)));
  const fmt = v => (Math.round(v * 100) / 100).toString();
  const ceilV = (v, x) => Math.ceil(v * x - 1e-9);

  function rnd(S) {
    S.seed = (S.seed + 0x6D2B79F5) >>> 0;
    let t = S.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ───────────────────────── 무기 50종 ─────────────────────────
  const WEAPONS = [
    // 빨강: 끊어낸다
    { id: 'sword', name: '철검', color: R, grade: 'R01' },
    { id: 'forge_hatchet', name: '대장간 손도끼', color: R, grade: 'R', skill: '장작 쪼개기', concept: '마지막 칸을 한 번 더 찍는다',
      tiers: ['끝 칸 재타격: 피해 0.6칸분'], run(c) { c.dmg(0.6); } },
    { id: 'dagger', name: '그림자 단검', color: R, grade: 'SR', skill: '그림자 걸음', concept: '사선으로만 걷는 암살자. 자세 전용: 모든 이음이 사선일 때만 발동', th: [3, 5], stance: 'diag',
      tiers: ['그림자 일격: 관통 피해 2칸분', '그림자 난무: 관통 2칸분 + 사선 이음마다 관통 0.5칸분'],
      run(c) { c.dmg(2, { pierce: 1 }); if (c.tier === 2) c.dmg(0.5 * c.A.diagLinks, { pierce: 1, label: '사선 ' + c.A.diagLinks + '회' }); } },
    { id: 'garnet_glaive', name: '석류석 월도', color: R, grade: 'SR', skill: '일자 참월', concept: '마지막으로 그은 방향으로 참격을 날린다',
      tiers: ['피해 1칸분 + 마지막 방향 첫 타일 1칸 파쇄', '피해 1칸분 + 참격이 보드 끝까지: 지나는 타일 모두 파쇄, 칸마다 0.3칸분'],
      run(c) { c.dmg(1); const r = c.ray(c.A.lastDir); if (c.tier === 1) c.shatter(r.slice(0, 1), 0, { label: '참월' }); else c.shatter(r, 0.3, { label: '참월' }); } },
    { id: 'cairn_mace', name: '돌무더기 철퇴', color: R, grade: 'SR', skill: '낙석 응수', concept: '강공격 직전이 가장 세다',
      tiers: ['피해 1칸분 (강공격 임박이면 2칸분)', '낙석: 피해 0.5칸분 + 이웃 2칸 파쇄, 칸마다 0.5칸분. 임박이면 피해 1칸분 + 이웃 4칸'],
      run(c) { const im = c.snap.imminent; if (c.tier === 1) c.dmg(im ? 2 : 1, { label: im ? '임박' : '' }); else { c.dmg(im ? 1 : 0.5); c.shatter(c.neighbors().slice(0, im ? 4 : 2), 0.5, { label: '낙석' }); } } },
    { id: 'ember_spear', name: '잿불 창', color: R, grade: 'SR', skill: '잿불 관통', concept: '적 보호막을 꿰뚫고 태운다',
      tiers: ['관통 피해 1칸분', '적 보호막이 있으면 먼저 보호막 3칸분 소각 + 관통 피해 1.5칸분'],
      run(c) { if (c.tier === 1) c.dmg(1, { pierce: 1 }); else { if (c.S.enemy.guard > 0) c.burn(3); c.dmg(1.5, { pierce: 1 }); } } },
    { id: 'saber', name: '불꽃 세이버', color: R, grade: 'SR', skill: '불꽃 마무리', concept: '쓰러지기 직전의 적을 끝낸다',
      tiers: ['피해 1칸분. 기본 타격 뒤 적 HP 30% 이하면 2배', '피해 1.2칸분. 적 HP 50% 이하면 2배'],
      run(c) { const r = c.enemyRatio(); if (c.tier === 1) c.dmg(r <= 0.3 ? 2 : 1, { label: r <= 0.3 ? '마무리 2배' : '' }); else c.dmg(r <= 0.5 ? 2.4 : 1.2, { label: r <= 0.5 ? '마무리 2배' : '' }); } },
    { id: 'bronze_rapier', name: '청동 레이피어', color: R, grade: 'SR', skill: '역습 찌르기', concept: '막은 다음 찌르고 빠진다',
      tiers: ['피해 1칸분. 직전 턴이 초록이면 2칸분', '피해 1칸분(직전 초록이면 관통 2칸분) + 빠지기: 내 보호막 +0.3칸분(초록 V)'],
      run(c) { const g = c.snap.prev === G; if (c.tier === 1) c.dmg(g ? 2 : 1, { label: g ? '역습' : '' }); else { if (g) c.dmg(2, { pierce: 1, label: '역습' }); else c.dmg(1); c.shield(0.3, { greenV: 1, label: '빠지기' }); } } },
    { id: 'kiln_blade', name: '가마 불검', color: R, grade: 'SSR', skill: '담금질', concept: '남은 빨강에 불씨를 심고 다음 빨강으로 터뜨린다. 불씨는 주변 8칸을 폭발시키고 다른 불씨로 연쇄한다', mark: 'ember',
      tiers: ['피해 0.3칸분 + 불씨 1칸', '피해 0.6칸분 + 불씨 2칸', '용광로: 피해 1.5칸분 + 불씨 3칸. 이번 경로가 포함한 불씨는 2배'],
      note: '불씨 폭발(실험): 빨강 경로에 넣은 불씨는 1칸분 피해와 함께 주변 8칸을 폭발(파쇄, 칸마다 0.2칸분)시킨다. 폭발 범위에 다른 불씨가 있으면 그 불씨도 연쇄로 터진다. 폭발을 넣으면서 직접 피해를 v1.0(0.5/1/2)보다 낮췄다.',
      run(c) { c.dmg([0, 0.3, 0.6, 1.5][c.tier]); c.mark('ember', c.tier); } },
    { id: 'sunken_sun', name: '여명 태양륜', color: R, grade: 'SSR', skill: '일출', concept: '충전 중인 적 앞에서 차오르고, 저지하는 순간 떠오른다',
      tiers: ['피해 0.5칸분 (충전 중 1칸분)', '피해 1칸분 (충전 중 1.5칸분). 이 경로로 저지하면 일출 3칸분', '피해 1.5칸분 (충전 중 2.5칸분). 저지하면 일출 5칸분'],
      run(c) { const ch = c.snap.charging, t = c.tier; c.dmg((ch ? [0, 1, 1.5, 2.5] : [0, 0.5, 1, 1.5])[t], { label: ch ? '충전 중' : '' }); if (t >= 2) c.afterInterrupt(() => c.dmg(t === 2 ? 3 : 5, { label: '일출' })); } },
    { id: 'crucible_axe', name: '도가니 쌍도끼', color: R, grade: 'SSR', skill: '쌍도끼 용해', concept: '단계마다 도끼가 하나씩. 도끼는 적 보호막에 2배',
      tiers: ['도끼 1회 (각 0.8칸분)', '도끼 2회. 이번 턴 적 보호막을 0으로 만들면 용해: 다음 내 공격(초록 제외) 피해 +2칸분', '도끼 3회 + 용해'],
      run(c) { for (let n = 0; n < c.tier; n++) c.axe(0.8, n + 1); if (c.tier >= 2 && c.snap.guard0 > 0 && c.S.enemy.guard === 0) c.empower(2, { cond: 'nonGreen', win: 3, label: '용해' }); } },
    { id: 'magma_hammer', name: '용암 망치', color: R, grade: 'SSR', skill: '용암 반동', concept: '방패가 받아 낸 충격을 망치로 되돌린다',
      tiers: ['피해 0.5칸분 + 반동: 직전 적 페이즈 흡수량 S×30%', '피해 1칸분 + 반동 S×50% + 분화: 이웃 2칸 파쇄, 칸마다 0.3칸분', '피해 1.5칸분 + 반동 S×100% + 분화 3칸'],
      run(c) { const t = c.tier; c.dmg([0, 0.5, 1, 1.5][t]); const s = c.snap.Sprev; if (s > 0) c.dmgRaw(Math.ceil(s * [0, 0.3, 0.5, 1][t]), { label: '반동 S=' + s }); else c.line('반동: 직전 흡수 없음'); if (t >= 2) c.shatter(c.neighbors().slice(0, t === 2 ? 2 : 3), 0.3, { label: '분화' }); } },
    { id: 'solar_greatsword', name: '태양 대검', color: R, grade: 'UR', skill: '일식 십자참', concept: '각인: 경로가 스스로 X로 교차하면 단계 +1', accel: 'xCross',
      tiers: ['피해 1칸분', '피해 1칸분 + 끝 칸 가로줄 전체 파쇄, 칸마다 0.25칸분', '피해 1.5칸분 + 끝 칸 십자 전체 파쇄, 칸마다 0.25칸분. 3단계에서 X 교차까지 하면 십자 피해 2배'],
      run(c) { const t = c.tier; if (t === 1) c.dmg(1); else if (t === 2) { c.dmg(1); c.shatter(c.row(), 0.25, { label: '가로 참' }); } else { c.dmg(1.5); c.shatter(c.cross(), c.A.xCross ? 0.5 : 0.25, { label: c.A.xCross ? '일식 십자 2배' : '십자참' }); } } },

    // 파랑: 판을 짠다
    { id: 'staff', name: '지팡이', color: B, grade: 'R01' },
    { id: 'quartz_rod', name: '수정봉', color: B, grade: 'R', skill: '물들이기', concept: '끝 칸 옆을 파랑으로',
      tiers: ['이웃의 다른 색 2칸(가까운 순)을 파랑으로'], run(c) { c.paint(c.neighbors({ notColor: B }).slice(0, 2), B); } },
    { id: 'frost_staff', name: '서리 지팡이', color: B, grade: 'SR', skill: '서리꽃', concept: '각인: 끝 칸이 중앙 4칸이면 단계 +1', accel: 'endCenter',
      tiers: ['피해 1칸분', '피해 0.5칸분 + 상하좌우의 다른 색(최대 4칸)을 파랑으로'],
      run(c) { if (c.tier === 1) c.dmg(1); else { c.dmg(0.5); c.paint(c.plus({ notColor: B }), B); } } },
    { id: 'tide_orb', name: '물결 보주', color: B, grade: 'SR', skill: '밀물 인장', concept: '파랑으로 밀물을 저장하고 노랑으로 터뜨린다',
      tiers: ['인장 2칸분 저장: 다음 턴이 노랑 공격이면 노랑 기본 타격 뒤 마법 피해로 지급', '인장 4칸분: 다음 2턴 안의 첫 노랑 공격까지 유지'],
      run(c) { c.empower(c.tier === 1 ? 2 : 4, { cond: 'yellow', win: c.tier === 1 ? 1 : 2, label: '밀물 인장' }); } },
    { id: 'moon_compass', name: '달빛 나침반', color: B, grade: 'SR', skill: '달빛 인도', concept: '적의 대응 목표를 가리킨다',
      tiers: ['피해 0.5칸분. 이 경로가 충전 대응을 진행하면 +1칸분', '1단계 효과 + 진행 중인 대응의 요구 색으로 이웃 2칸 물들이기(없으면 파랑)'],
      run(c) { c.dmg(0.5); if (c.A.met) c.dmg(1, { label: '대응 진행' }); if (c.tier >= 2) { const ch = c.S.enemy.charge; const col = (ch && !c.A.met) ? ch.color : B; c.paint(c.neighbors({ notColor: col }).slice(0, 2), col); } } },
    { id: 'sapphire_fan', name: '사파이어 부채', color: B, grade: 'SR', skill: '청람 부채질', concept: '파랑을 이어 부칠수록 세진다',
      tiers: ['피해 1칸분. 직전 턴도 파랑이면 2칸분', '피해 0.5칸분(직전 파랑이면 1.5칸분) + 부채꼴 3칸의 다른 색을 파랑으로'],
      run(c) { const b = c.snap.prev === B; if (c.tier === 1) c.dmg(b ? 2 : 1, { label: b ? '연속 파랑' : '' }); else { c.dmg(b ? 1.5 : 0.5, { label: b ? '연속 파랑' : '' }); c.paint(c.fan({ notColor: B }), B); } } },
    { id: 'droplet_scepter', name: '물방울 홀', color: B, grade: 'SR', skill: '낙수', concept: '끝 칸 아래로 파랑 기둥을 세운다',
      tiers: ['피해 0.5칸분 + 끝 칸 바로 아래 다른 색 1칸을 파랑으로', '피해 0.5칸분 + 아래 열의 다른 색을 모두 파랑으로'],
      run(c) { c.dmg(0.5); const col = c.below({ notColor: B }); c.paint(c.tier === 1 ? col.filter(i => i === c.end + N) : col, B); } },
    { id: 'ice_quill', name: '얼음 깃펜', color: B, grade: 'SR', skill: '빙결 서명', concept: '빨강 다음에 쓰고, 다음 빨강을 벼린다',
      tiers: ['피해 1칸분. 직전 턴이 빨강이면 2칸분', '피해 0.5칸분(직전 빨강이면 1.5칸분) + 서명: 다음 2턴 안의 첫 빨강 공격 피해 +1.5칸분(빨강 V)'],
      run(c) { const r = c.snap.prev === R; if (c.tier === 1) c.dmg(r ? 2 : 1, { label: r ? '빨강 다음' : '' }); else { c.dmg(r ? 1.5 : 0.5, { label: r ? '빨강 다음' : '' }); c.empower(1.5, { cond: 'red', win: 2, colorV: R, label: '빙결 서명' }); } } },
    { id: 'prism_tome', name: '프리즘 마도서', color: B, grade: 'SSR', skill: '굴절 광선', concept: '광선이 지나간 자리를 파랑으로',
      tiers: ['피해 0.5칸분 + 마지막 방향에서 처음 만나는 다른 색 1칸을 파랑으로', '피해 1칸분 + 광선이 보드 끝까지: 지나는 다른 색을 모두 파랑으로', '피해 1.5칸분 + 굴절: 가장자리·벽에 닿으면 90° 꺾여 한 번 더 뻗는다(더 긴 쪽)'],
      run(c) { const t = c.tier; c.dmg([0, 0.5, 1, 1.5][t]); if (t === 1) c.paint(c.ray(c.A.lastDir, { notColor: B }).slice(0, 1), B); else if (t === 2) c.paint(c.ray(c.A.lastDir, { notColor: B }), B); else c.paint(c.refract({ notColor: B }), B); } },
    { id: 'lucid_astrolabe', name: '청명 별지도', color: B, grade: 'SSR', skill: '별자리 잇기', concept: '파랑 사이에 빨강·노랑을 끼워 별자리를 완성한다',
      tiers: ['별 1개', '별 2개', '별 3개'],
      note: '파랑 공격마다 먼저 놓인 별을 지급(별 1개당 0.5칸분 × 배율)한 뒤 새 별을 놓는다. 배율: 직전 파랑 이후 빨강·노랑을 둘 다 썼으면 ×3, 하나면 ×1.5, 없으면 ×1. 별은 최대 5개, 단계 미달인 파랑 턴에도 지급한다.',
      onTurn(c) { const st = c.S.st; if (st.stars > 0) { const m = c.starMult(); c.dmg(0.5 * st.stars * m, { label: '별 ' + st.stars + '개 ×' + m }); st.stars = 0; } },
      run(c) { const st = c.S.st; st.stars = Math.min(5, st.stars + c.tier); c.line('별 +' + c.tier + ' (보유 ' + st.stars + ')'); } },
    { id: 'twin_cutlass', name: '적청 쌍월검', color: B, grade: 'SSR', skill: '쌍월 교차', concept: '파랑→빨강→파랑으로 두 달을 겹친다',
      tiers: ['피해 0.5칸분 (직전 빨강이면 1.5칸분)', '피해 1칸분 (직전 빨강 2칸분, 쌍월 3칸분)', '피해 1.5칸분 (직전 빨강 3칸분, 쌍월이면 관통 5칸분)'],
      run(c) { const r = c.snap.prev === R, sw = r && c.snap.prev2 === B, t = c.tier; const lb = sw ? '쌍월' : r ? '직전 빨강' : ''; if (t === 1) c.dmg(r ? 1.5 : 0.5, { label: lb }); else if (t === 2) c.dmg(sw ? 3 : r ? 2 : 1, { label: lb }); else if (sw) c.dmg(5, { pierce: 1, label: lb }); else c.dmg(r ? 3 : 1.5, { label: lb }); } },
    { id: 'glacier_crown', name: '빙하 왕관 홀', color: B, grade: 'SSR', skill: '결정 왕관', concept: '결정은 칸 수를 두 배로 센다', mark: 'crystal',
      tiers: ['피해 0.5칸분 + 결정 1칸', '피해 1칸분 + 결정 2칸', '피해 1.5칸분 + 결정 3칸. 이번 경로의 결정은 기본 타격에서 3칸으로 센다'],
      run(c) { c.dmg([0, 0.5, 1, 1.5][c.tier]); c.mark('crystal', c.tier); } },
    { id: 'rift_wand', name: '균열 지팡이', color: B, grade: 'UR', skill: '차원 균열', concept: '보드의 끝과 끝을 잇는다. 각인: 시작·끝이 마주 보는 가장자리면 단계 +1', accel: 'oppEdges',
      tiers: ['피해 1칸분', '피해 1칸분 + 균열: 다음 내 턴, 파랑 경로가 가장자리를 넘어 맞은편 칸으로 이어진다', '피해 1칸분 + 차원 균열: 다음 내 턴, 모든 색 경로가 맞은편으로 이어진다'],
      run(c) { c.dmg(1); if (c.tier >= 2) { if (c.A.wrapTurn) c.line('균열 턴: 새 균열은 열리지 않음'); else c.openWrap(c.tier === 3); } } },

    // 초록: 버티고 되갚는다
    { id: 'shield', name: '방패', color: G, grade: 'R01' },
    { id: 'oak_buckler', name: '참나무 원형 방패', color: G, grade: 'R', skill: '나이테', concept: '단단한 나이테',
      tiers: ['보호막 +0.6칸분'], run(c) { c.shield(0.6); } },
    { id: 'turtle_shield', name: '현무 방패', color: G, grade: 'SR', skill: '현무의 숨', concept: '막고 숨을 고른다',
      tiers: ['보호막 +1칸분', '보호막 +1칸분 + 다음 내 턴 시작 HP H×5% 회복'],
      run(c) { c.shield(1); if (c.tier === 2) c.healNext(0.05, '현무의 숨'); } },
    { id: 'thorn_aegis', name: '가시 방패', color: G, grade: 'SR', skill: '가시 반격', concept: '때리면 찔린다',
      tiers: ['보호막 +1칸분 (강공격 임박이면 2칸분)', '1단계 효과 + 가시: 이번 적 페이즈에 보호막이 피해를 흡수하면 반격 1칸분(1회)'],
      run(c) { c.shield(c.snap.imminent ? 2 : 1, { label: c.snap.imminent ? '임박' : '' }); if (c.tier === 2) c.arm('thorns', c.k(1), '가시 ' + c.k(1)); } },
    { id: 'mossback', name: '이끼 등껍질 방패', color: G, grade: 'SR', skill: '이끼 재생', concept: '위기에 단단해지고 새싹을 남긴다', mark: 'sprout',
      tiers: ['보호막 +1칸분 (확정 시 내 HP 35% 이하면 2칸분)', '1단계 효과 + 새싹 2칸'],
      run(c) { const low = c.snap.hpRatio <= 0.35; c.shield(low ? 2 : 1, { label: low ? '위기' : '' }); if (c.tier === 2) c.mark('sprout', 2); } },
    { id: 'reed_guard', name: '갈대 방패', color: G, grade: 'SR', skill: '갈대 재기', concept: '꺾여도 다시 선다',
      tiers: ['보호막 +0.8칸분 (확정 시 내 보호막이 0이면 1.6칸분)', '1단계 효과 + 재기: 이번 적 페이즈에 보호막이 모두 깨지면 다음 내 턴 시작 보호막 +1.5칸분'],
      run(c) { const z = c.snap.shield0 === 0; c.shield(z ? 1.6 : 0.8, { label: z ? '맨몸' : '' }); if (c.tier === 2) c.arm('revive', c.k(1.5), '재기 ' + c.k(1.5)); } },
    { id: 'copper_targe', name: '구리 테두리 방패', color: G, grade: 'SR', skill: '피뢰 방벽', concept: '노랑의 전기를 받아 낸다',
      tiers: ['보호막 +1칸분 (직전 턴이 노랑이면 2칸분)', '1단계 효과 + 피뢰: 보드의 전하 1개마다 보호막 +0.5칸분(최대 4개, 소모 없음). 전하가 없으면 +0.5칸분'],
      run(c) { const y = c.snap.prev === Y; c.shield(y ? 2 : 1, { label: y ? '직전 노랑' : '' }); if (c.tier === 2) { const n = Math.min(4, c.countMarks('charge')); c.shield(n > 0 ? 0.5 * n : 0.5, { label: n > 0 ? '피뢰 전하 ' + n : '피뢰' }); } } },
    { id: 'jade_bulwark', name: '비취 성벽 방패', color: G, grade: 'SSR', skill: '성벽 증축', concept: '쓸수록 성벽이 높아진다',
      tiers: ['보호막 +0.5칸분', '보호막 +1칸분 + 증축: 이번 전투 보호막 상한 +1칸분(누적 최대 +3칸분)', '보호막 +2칸분 + 증축 +2칸분. 이번 턴 상한을 넘은 보호막은 보관했다가 다음 내 턴 시작에 상한 안에서 지급'],
      run(c) { const t = c.tier; if (t >= 2) c.capUp(t === 2 ? 1 : 2); c.shield([0, 0.5, 1, 2][t]); if (t === 3) c.carryOverflow(); } },
    { id: 'amber_lattice', name: '호박 격자 갑패', color: G, grade: 'SSR', skill: '격자 방진', concept: '강공격을 정면으로 받아 낸다',
      tiers: ['보호막 +0.5칸분 (강공격 임박이면 1.5칸분)', '보호막 +1칸분 (임박이면 2.5칸분). 실제 강공격을 HP 피해 0으로 막으면 다음 턴 시작 H×8% 회복', '보호막 +1.5칸분 (임박이면 3.5칸분) + 막으면 회복 H×8% + 격자 반사: 막은 강공격 피해의 50% 반격'],
      run(c) { const t = c.tier, im = c.snap.imminent; c.shield((im ? [0, 1.5, 2.5, 3.5] : [0, 0.5, 1, 1.5])[t], { label: im ? '임박' : '' }); if (t >= 2) c.arm('lattice', { reflect: t === 3 }, t === 3 ? '격자 방진·반사' : '격자 방진'); } },
    { id: 'verdant_lantern', name: '초록빛 수호등', color: G, grade: 'SSR', skill: '등불 이자', concept: '남은 방패에 이자가 붙는다',
      tiers: ['보호막 +0.5칸분', '보호막 +1칸분 + 등불 1턴: 다음 내 턴 시작에 남은 보호막의 40% 추가(상한 내)', '보호막 +1.5칸분 + 등불 3턴, 이자 50%'],
      run(c) { const t = c.tier; c.shield([0, 0.5, 1, 1.5][t]); if (t >= 2) c.interest(t === 2 ? 0.4 : 0.5, t === 2 ? 1 : 3); } },
    { id: 'canopy_mirror', name: '수관 거울 방패', color: G, grade: 'SSR', skill: '거울 수관', concept: '받아 낸 만큼 다음 공격에 싣는다',
      tiers: ['보호막 +0.5칸분 + 거울: 이번 적 페이즈 흡수량 S의 30%를 다음 내 공격(초록 제외) 추가 피해로', '보호막 +1칸분 + S의 60%', '보호막 +1.5칸분 + S의 100%'],
      run(c) { const t = c.tier; c.shield([0, 0.5, 1, 1.5][t]); const p = [0, 0.3, 0.6, 1][t]; c.arm('mirror', p, '거울 S×' + Math.round(p * 100) + '%'); } },
    { id: 'worldroot_aegis', name: '세계수 방패', color: G, grade: 'UR', skill: '세계수 뿌리', concept: '상시 규칙: 상한 때문에 버려지는 초록 보호막을 수액으로 저장(최대 H×25%)', passive: 'sap', mark: 'sprout',
      tiers: ['보호막 +1칸분', '보호막 +1.5칸분 + 뿌리 흡수: 다음 내 턴 시작, 이번 적 페이즈에 받은 HP 피해의 50%까지 수액으로 회복', '보호막 +2.5칸분 + 100%까지 회복 + 개화: 남은 초록 전부에 새싹(상한 무시, 이번 1회)'],
      run(c) { const t = c.tier; c.shield([0, 1, 1.5, 2.5][t]); if (t >= 2) c.arm('root', t === 2 ? 0.5 : 1, '뿌리 흡수 ' + (t === 2 ? 50 : 100) + '%'); if (t === 3) c.mark('sprout', 99, { ignoreCap: 1, label: '개화' }); } },

    // 노랑: 튀고 퍼진다
    { id: 'charm', name: '번개 부적', color: Y, grade: 'R01' },
    { id: 'copper_coil', name: '구리 코일', color: Y, grade: 'R', skill: '튀는 불꽃', concept: '가까운 노랑으로 튄다',
      tiers: ['가장 가까운 남은 노랑 1칸으로 튄다: 파쇄 + 피해 0.6칸분'], run(c) { c.chainShatter(1, 0.6); } },
    { id: 'thunder_charm', name: '뇌전 부적', color: Y, grade: 'SR', skill: '연쇄 번개', concept: '각인: 우회 경로면 연쇄 +1칸', accel: 'detour', accelEffect: 'chainPlus',
      tiers: ['남은 노랑 1칸 연쇄: 파쇄 + 피해 1칸분', '최대 3칸 연쇄(이어 튐), 칸마다 파쇄 + 피해 0.6칸분'],
      run(c) { const p = c.accel ? 1 : 0; if (c.tier === 1) c.chainShatter(1 + p, 1); else c.chainShatter(3 + p, 0.6); } },
    { id: 'spark_lantern', name: '섬광 등불', color: Y, grade: 'SR', skill: '전하 점등', concept: '전하를 켜 두고 다음 노랑으로 잇는다', mark: 'charge',
      tiers: ['피해 0.8칸분 + 전하 1칸', '피해 1칸분 + 전하 2칸'], run(c) { c.dmg(c.tier === 1 ? 0.8 : 1); c.mark('charge', c.tier); } },
    { id: 'arc_bell', name: '방전 방울', color: Y, grade: 'SR', skill: '삼색 종', concept: '세 색을 돌고 오면 종이 울린다',
      tiers: ['피해 0.7칸분. 직전 3턴에 빨강·파랑·초록을 모두 썼으면 2칸분', '피해 1칸분. 순환이 성립하면 종소리 3회: 0.9칸분 × 3'],
      run(c) { const cy3 = c.cycle3(); if (c.tier === 1) c.dmg(cy3 ? 2 : 0.7, { label: cy3 ? '삼색 순환' : '' }); else { c.dmg(1); if (cy3) for (let n = 0; n < 3; n++) c.dmg(0.9, { label: '종소리 ' + (n + 1) }); } } },
    { id: 'flash_kite', name: '섬광 연 부적', color: Y, grade: 'SR', skill: '연줄 번개', concept: '모서리에서 보드를 가로지른다',
      tiers: ['피해 1칸분 (경로가 모서리를 지나면 1.5칸분)', '모서리를 지났으면 그 모서리의 대각선으로 번개: 지나는 타일 모두 파쇄, 칸마다 0.3칸분 + 피해 1칸분. 안 지났으면 피해 1.2칸분'],
      run(c) { const k = c.A.corner; if (c.tier === 1) c.dmg(k >= 0 ? 1.5 : 1, { label: k >= 0 ? '모서리' : '' }); else if (k >= 0) { c.shatter(c.cornerDiag(k), 0.3, { label: '연줄 번개' }); c.dmg(1); } else c.dmg(1.2); } },
    { id: 'amber_spindle', name: '호박석 전기추', color: Y, grade: 'SR', skill: '정전기 인력', concept: '흩어진 노랑을 끌어온다',
      tiers: ['피해 0.5칸분 + 끌어오기 1칸: 끝 칸에서 가장 먼 남은 노랑과 이웃의 다른 색 1칸의 색을 맞바꾼다', '피해 1칸분 + 끌어오기 2칸 (끝 칸이 맨 아래 행이면 3칸)'],
      run(c) { if (c.tier === 1) { c.dmg(0.5); c.pull(1); } else { c.dmg(1); c.pull(c.A.endBottom ? 3 : 2); } } },
    { id: 'storm_slate', name: '폭풍 서판', color: Y, grade: 'SSR', skill: '뇌운 서판', concept: '전하를 쌓아 두고 한꺼번에 떨어뜨린다', mark: 'charge',
      tiers: ['피해 0.3칸분 + 전하 1칸', '피해 0.6칸분 + 전하 2칸', '일제 방전: 경로와 무관하게 보드의 모든 전하를 파쇄하며 칸마다 1.2칸분 + 피해 1칸분 + 새 전하 2칸'],
      run(c) { const t = c.tier; if (t < 3) { c.dmg(t === 1 ? 0.3 : 0.6); c.mark('charge', t); } else { const ms = c.markCells('charge'); if (ms.length) c.shatter(ms, 1.2, { marks: 1, label: '일제 방전' }); else c.line('일제 방전: 남은 전하 없음'); c.dmg(1); c.mark('charge', 2); } } },
    { id: 'storm_spool', name: '폭풍 인덕터', color: Y, grade: 'SSR', skill: '축전·방전', concept: '모았다가 한 번에. 각인: 우회 경로면 축전 +1', accel: 'detour', accelEffect: 'storePlus',
      tiers: ['피해 0.3칸분 + 축전 1', '피해 0.5칸분 + 축전 2', '방전: 쌓인 축전마다 0.8칸분 + 피해 1.5칸분, 축전 0으로'],
      note: '축전은 최대 6이며 전투 동안 유지된다. 3단계에서만 방전한다.',
      run(c) { const st = c.S.st, t = c.tier; if (c.accel) c.spool(1, '각인'); if (t < 3) { c.dmg(t === 1 ? 0.3 : 0.5); c.spool(t); } else { const n = st.spool; c.dmg(0.8 * n + 1.5, { label: '방전 축전 ' + n }); st.spool = 0; } } },
    { id: 'resonance_fork', name: '공명 음차', color: Y, grade: 'SSR', skill: '되울림', concept: '노랑이 울리고 빨강이 받는다',
      tiers: ['피해 0.3칸분 + 되울림 1칸분 저장: 다음 턴이 빨강 공격이면 빨강 기본 타격 뒤 번개 피해로 지급', '피해 0.3칸분 + 되울림 2.5칸분', '공명: 되울림 3칸분, 다음 2턴 안의 첫 공격(초록 제외)에 지급, 빨강이면 ×1.5'],
      run(c) { const t = c.tier; if (t < 3) { c.dmg(0.3); c.empower(t === 1 ? 1 : 2.5, { cond: 'red', win: 1, label: '되울림' }); } else c.empower(3, { cond: 'nonGreen', win: 2, redMult: 1.5, label: '공명' }); } },
    { id: 'tempest_trident', name: '폭풍 삼지창', color: Y, grade: 'SSR', skill: '삼지 뇌격', concept: '세 갈래 번개. 파쇄한 칸이 노랑이면 그 칸 피해 2배',
      tiers: ['정면 번개: 마지막 방향 첫 타일 파쇄 + 피해 1칸분', '세 갈래(정면·양옆 45°)의 첫 타일 파쇄, 칸마다 0.5칸분', '세 갈래가 보드 끝까지: 지나는 타일 모두 파쇄, 칸마다 0.3칸분 + 피해 1칸분'],
      run(c) { const t = c.tier, o = { yellowX2: 1, label: '삼지 뇌격' }; if (t === 1) { c.shatter(c.ray(c.A.lastDir).slice(0, 1), 0, o); c.dmg(1); } else if (t === 2) c.shatter(c.forkFirst(), 0.5, o); else { c.shatter(c.forkRays(), 0.3, o); c.dmg(1); } } },
    { id: 'heavenly_conductor', name: '천뢰 전도봉', color: Y, grade: 'UR', skill: '천뢰', concept: '상시 규칙: 노랑 경로는 노랑이 아닌 일반 타일 1칸을 지나갈 수 있다', passive: 'pass',
      tiers: ['피해 1칸분 + 지나간 칸에 낙뢰(파쇄)', '피해 1.5칸분 + 남은 노랑 2칸 연쇄, 칸마다 0.5칸분', '천뢰: 피해 1.5칸분 + 보드에 남은 노랑 전부 낙뢰(파쇄), 칸마다 0.6칸분'],
      note: '통과 칸은 칸 수·기본 타격·대응에서 빠지고 모양 판정(사선·우회)에는 포함된다. 시작·끝 칸, 표식 칸은 통과할 수 없다. 1단계 미만이면 통과 칸은 남는다.',
      run(c) { const t = c.tier; if (t === 1) c.dmg(1); else if (t === 2) { c.dmg(1.5); c.chainShatter(2, 0.5); } else { c.dmg(1.5); const all = c.allColor(Y); if (all.length) c.shatter(all, 0.6, { label: '천뢰' }); } } },
  ];
  const WP = {}; WEAPONS.forEach(w => { WP[w.id] = w; });
  const vOf = w => VT[w.color][w.grade];
  function tierList(w) { const m = MAX_TIER[w.grade]; return m ? (w.th || [4, 6, 8]).slice(0, m) : []; }

  // ───────────────────────── 보드 ─────────────────────────
  const WALL_LAYOUTS = {
    0: [],
    4: ['......', '.#....', '....#.', '.#....', '....#.', '......'],
    6: ['......', '.#..#.', '...#..', '..#...', '.#..#.', '......'],
  };
  function wallSet(n) {
    const rows = WALL_LAYOUTS[n] || [], out = [];
    rows.forEach((line, y) => { for (let x = 0; x < N; x++) if (line[x] === '#') out.push(ix(x, y)); });
    return out;
  }
  function newTile(S) { return { id: S.nextId++, c: Math.floor(rnd(S) * 4), m: null }; }
  const isTile = (S, i) => !!S.cells[i];
  function step(i, d) { const x = cx(i) + d[0], y = cy(i) + d[1]; return inb(x, y) ? ix(x, y) : -1; }

  function hasPair(S) {
    for (let i = 0; i < 36; i++) {
      const t = S.cells[i]; if (!t) continue;
      for (const d of DIR8) { const j = step(i, d); if (j >= 0 && S.cells[j] && S.cells[j].c === t.c) return true; }
    }
    return false;
  }
  function longest(S, color, cap) {
    let best = 0; const seen = new Array(36).fill(false);
    function walk(i, len) {
      if (len >= cap) return len;
      seen[i] = true; let b = len;
      for (const d of DIR8) { const j = step(i, d); if (j >= 0 && !seen[j] && S.cells[j] && S.cells[j].c === color) { b = Math.max(b, walk(j, len + 1)); if (b >= cap) break; } }
      seen[i] = false; return b;
    }
    for (let i = 0; i < 36 && best < cap; i++) if (S.cells[i] && S.cells[i].c === color) best = Math.max(best, walk(i, 1));
    return best;
  }
  function reshuffle(S) {
    const ids = []; for (let i = 0; i < 36; i++) if (S.cells[i]) ids.push(i);
    for (let a = 0; a < 50; a++) {
      const cols = ids.map(i => S.cells[i].c);
      for (let k = cols.length - 1; k > 0; k--) { const j = Math.floor(rnd(S) * (k + 1)); [cols[k], cols[j]] = [cols[j], cols[k]]; }
      ids.forEach((i, k) => { S.cells[i].c = cols[k]; S.cells[i].m = null; });
      if (hasPair(S)) return true;
    }
    const a = ids[0]; const b = DIR8.map(d => step(a, d)).find(j => j >= 0 && S.cells[j]); if (b != null) S.cells[b].c = S.cells[a].c;
    return true;
  }
  function plantRun(S, color, need) {
    const free = []; for (let i = 0; i < 36; i++) if (S.cells[i]) free.push(i);
    for (let a = 0; a < 30; a++) {
      const start = free[Math.floor(rnd(S) * free.length)], path = [start], seen = new Set(path);
      while (path.length < need) {
        const last = path[path.length - 1];
        const nx = DIR8.map(d => step(last, d)).filter(j => j >= 0 && S.cells[j] && !seen.has(j));
        if (!nx.length) break;
        const j = nx[Math.floor(rnd(S) * nx.length)]; path.push(j); seen.add(j);
      }
      if (path.length >= need) { path.forEach(i => { if (S.cells[i].c !== color) { S.cells[i].c = color; S.cells[i].m = null; } }); return true; }
    }
    return false;
  }
  function ensureBoard(S) {
    let shuffled = false;
    if (!hasPair(S)) { reshuffle(S); shuffled = true; }
    const ch = S.enemy.charge;
    if (ch && longest(S, ch.color, ch.need) < ch.need) plantRun(S, ch.color, ch.need);
    return shuffled;
  }

  // ───────────────────────── 전투 생성 ─────────────────────────
  function enemyCycle(need) {
    return [
      { t: 'atk', v: 22 }, { t: 'guard', v: 36 }, { t: 'charge', v: 48, need },
      { t: 'atk', v: 26 }, { t: 'atk', v: 18 }, { t: 'guard', v: 30 }, { t: 'charge', v: 52, need },
    ];
  }
  function createBattle(opt) {
    opt = opt || {};
    const walls = wallSet(opt.walls || 0);
    const practice = opt.mode !== 'boss';
    const hp = practice ? 1500 : (opt.bossHp || 900);
    const S = {
      seed: (opt.seed >>> 0) || 12345, nextId: 1, turn: 0, mode: practice ? 'practice' : 'boss',
      wallCount: walls.length, turnLimit: practice ? 0 : (opt.turnLimit || 18),
      load: (opt.load || ['kiln_blade', 'sapphire_fan', 'canopy_mirror', 'storm_slate']).slice(),
      cells: new Array(36).fill(null), wall: new Array(36).fill(false),
      player: { hp: H0, maxHp: H0, shield: 0, capBonus: 0 },
      enemy: { name: practice ? '수련용 골렘' : '균열의 수호자', hp, maxHp: hp, guard: 0, dead: false, vuln: 0, ai: 0, charge: null, cycle: enemyCycle(walls.length >= 4 ? 4 : 5) },
      hist: [], st: { stars: 0, spool: 0, sap: 0, healNext: 0, shieldNext: 0, interest: null, wrap: null },
      emp: [], arm: {}, last: { absorbed: 0, hpDmg: 0, broken: false },
      stat: { kills: 0, falls: 0, dmg: 0, turns: [] }, outcome: null,
    };
    walls.forEach(i => { S.wall[i] = true; });
    for (let i = 0; i < 36; i++) if (!S.wall[i]) S.cells[i] = newTile(S);
    setIntent(S); ensureBoard(S);
    return S;
  }
  function setIntent(S) {
    const E = S.enemy; if (E.charge) return;
    const a = E.cycle[E.ai % E.cycle.length];
    if (a.t === 'charge') E.charge = { v: a.v, turnsLeft: 2, color: Math.floor(rnd(S) * 4), need: a.need };
  }
  function intentOf(S) {
    const E = S.enemy;
    if (E.charge) return { type: 'charge', value: E.charge.v, turnsLeft: E.charge.turnsLeft, color: E.charge.color, need: E.charge.need, imminent: E.charge.turnsLeft <= 1 };
    const a = E.cycle[E.ai % E.cycle.length];
    return { type: a.t, value: a.v };
  }

  // ───────────────────────── 경로 판정 ─────────────────────────
  function wrapOn(S, color) { const w = S.st.wrap; return !!(w && w.turn === S.turn + 1 && (w.all || color === B)); }
  function link(a, b, wrap) {
    let dx = cx(b) - cx(a), dy = cy(b) - cy(a), wrapped = false;
    if (wrap) {
      if (dx === N - 1) { dx = -1; wrapped = true; } else if (dx === 1 - N) { dx = 1; wrapped = true; }
      if (dy === N - 1) { dy = -1; wrapped = true; } else if (dy === 1 - N) { dy = 1; wrapped = true; }
    }
    if ((dx === 0 && dy === 0) || Math.abs(dx) > 1 || Math.abs(dy) > 1) return null;
    return { d: [dx, dy], wrapped };
  }
  /** 드래그 중 다음 칸을 붙일 수 있는가 (UI 입력과 analyze가 같은 규칙을 쓴다) */
  function canExtend(S, path, i) {
    if (!path.length || path.includes(i)) return false;
    const t = S.cells[i]; if (!t) return false;
    const color = S.cells[path[0]].c, last = path[path.length - 1];
    if (!link(last, i, wrapOn(S, color))) return false;
    if (t.c === color) return true;
    const passUsed = path.some(p => S.cells[p].c !== color);
    return S.load[Y] === 'heavenly_conductor' && color === Y && !passUsed && !t.m;
  }
  function analyze(S, path) {
    if (!path || path.length < 2 || !S.cells[path[0]]) return null;
    const color = S.cells[path[0]].c, wrap = wrapOn(S, color), conductor = S.load[Y] === 'heavenly_conductor';
    const seen = new Set(), links = []; let pass = -1, wrapUsed = false;
    for (let k = 0; k < path.length; k++) {
      const i = path[k], t = S.cells[i];
      if (!t || seen.has(i)) return null; seen.add(i);
      if (t.c !== color) {
        if (!(conductor && color === Y && pass < 0 && k > 0 && k < path.length - 1 && !t.m)) return null;
        pass = i;
      }
      if (k > 0) { const l = link(path[k - 1], i, wrap); if (!l) return null; links.push(l); if (l.wrapped) wrapUsed = true; }
    }
    const tiles = path.filter(i => i !== pass);
    if (tiles.length < 2) return null;
    const turn = S.turn + 1;
    const crystals = tiles.filter(i => S.cells[i].m && S.cells[i].m.t === 'crystal' && S.cells[i].m.born < turn).length;
    const start = path[0], end = path[path.length - 1];
    const diagLinks = links.filter(l => l.d[0] && l.d[1]).length;
    // X 교차: 같은 2×2 칸에서 '\'와 '/' 사선 이음이 모두 있으면 성립
    const blocks = {};
    for (let k = 1; k < path.length; k++) {
      const l = links[k - 1]; if (!(l.d[0] && l.d[1]) || l.wrapped) continue;
      const a = path[k - 1], b = path[k];
      const key = Math.min(cx(a), cx(b)) + ',' + Math.min(cy(a), cy(b));
      blocks[key] = (blocks[key] || 0) | (l.d[0] * l.d[1] > 0 ? 1 : 2);
    }
    const xCross = Object.values(blocks).some(v => v === 3);
    const manhattan = Math.abs(cx(start) - cx(end)) + Math.abs(cy(start) - cy(end));
    const corners = [ix(0, 0), ix(N - 1, 0), ix(0, N - 1), ix(N - 1, N - 1)];
    const corner = path.find(i => corners.includes(i));
    const ch = S.enemy.charge;
    return {
      path: path.slice(), color, tiles, pass, end, start, links, wrapUsed, wrapTurn: wrap,
      L: tiles.length + crystals, crystals, diagLinks, allDiag: diagLinks === links.length,
      lastDir: links[links.length - 1].d, xCross,
      detour: manhattan <= 2 && tiles.length >= 5,
      endCenter: [ix(2, 2), ix(3, 2), ix(2, 3), ix(3, 3)].includes(end),
      oppEdges: (cx(start) === 0 && cx(end) === N - 1) || (cx(start) === N - 1 && cx(end) === 0) || (cy(start) === 0 && cy(end) === N - 1) || (cy(start) === N - 1 && cy(end) === 0),
      corner: corner == null ? -1 : corner, endBottom: cy(end) === N - 1,
      met: !!(ch && color === ch.color && tiles.length >= ch.need),
    };
  }
  function tierInfo(w, A) {
    const th = tierList(w), max = th.length;
    const out = { tier: 0, max, th, accel: false, accelMet: false, stanceFail: false };
    if (!max) return out;
    if (w.stance === 'diag' && !A.allDiag) { out.stanceFail = true; return out; }
    for (let k = 0; k < max; k++) if (A.L >= th[k]) out.tier = k + 1;
    if (w.accel) {
      const met = { xCross: A.xCross, endCenter: A.endCenter, oppEdges: A.oppEdges, detour: A.detour }[w.accel];
      out.accelMet = !!met;
      if (met && out.tier > 0) { out.accel = true; if (!w.accelEffect && out.tier < max) out.tier++; }
    }
    return out;
  }

  // ───────────────────────── 효과 적용 ─────────────────────────
  function hitEnemy(S, amt, o) {
    o = o || {};
    const E = S.enemy; if (E.dead || amt <= 0) return { total: 0, dealt: 0, absorbed: 0 };
    let d = amt; if (!o.noVuln && S.vulnNow) d = Math.ceil(d * VULN);
    let ab = 0; if (!o.pierce) { ab = Math.min(E.guard, d); E.guard -= ab; }
    const dealt = Math.min(E.hp, d - ab); E.hp -= dealt; S.stat.dmg += dealt;
    if (E.hp <= 0) E.dead = true;
    return { total: d, dealt, absorbed: ab };
  }
  function shieldCap(S) { return BASE_CAP + S.player.capBonus; }
  function addShield(S, amt, green) {
    const P = S.player, cap = shieldCap(S);
    const gained = Math.max(0, Math.min(cap - P.shield, amt)); P.shield += gained;
    const over = amt - gained; S.turnOverflow = (S.turnOverflow || 0) + over;
    if (green && over > 0 && S.load[G] === 'worldroot_aegis') S.st.sap = Math.min(Math.floor(P.maxHp * 0.25), S.st.sap + over);
    return { gained, over };
  }
  function hitLine(r, label, x) {
    return (label ? label + ': ' : '') + '피해 ' + r.total + (x != null ? ' (' + fmt(x) + '칸분)' : '') + (r.absorbed ? ' · 적 보호막 흡수 ' + r.absorbed : '');
  }

  function makeCtx(S, A, w, ti, snap, rep) {
    const V = vOf(w), H = S.player.maxHp, end = A.end, turn = S.turn + 1;
    const pathSet = new Set(A.path);
    const ok = (i, o) => {
      o = o || {}; const t = S.cells[i];
      if (!t || pathSet.has(i) || S.claimed.has(i)) return false;
      if (t.m && !o.marks) return false;
      if (o.color != null && t.c !== o.color) return false;
      if (o.notColor != null && t.c === o.notColor) return false;
      return true;
    };
    const nearSort = (list, from) => list.sort((a, b) => cheb(from == null ? end : from, a) - cheb(from == null ? end : from, b) || a - b);
    const around = d => { const k = DIR8.findIndex(e => e[0] === d[0] && e[1] === d[1]); return [DIR8[k], DIR8[(k + 7) % 8], DIR8[(k + 1) % 8]]; };
    const c = {
      S, A, w, V, H, snap, rep, end, tier: ti.tier, accel: ti.accel, _after: [],
      k: x => ceilV(V, x),
      line: t => rep.lines.push(t),
      enemyRatio: () => S.enemy.hp / S.enemy.maxHp,
      cycle3: () => [R, B, G].every(col => snap.hist3.includes(col)),
      starMult() { let r = false, y = false; for (let j = S.hist.length - 1; j >= 0; j--) { const h = S.hist[j]; if (h === B) break; if (h === R) r = true; if (h === Y) y = true; } return r && y ? 3 : (r || y) ? 1.5 : 1; },
      // 대상 모양
      neighbors: o => nearSort(DIR8.map(d => step(end, d)).filter(i => i >= 0 && ok(i, o))),
      plus: o => [[0, -1], [1, 0], [0, 1], [-1, 0]].map(d => step(end, d)).filter(i => i >= 0 && ok(i, o)),
      fan: o => around(A.lastDir).map(d => step(end, d)).filter(i => i >= 0 && ok(i, o)),
      ray(d, o, from) { const out = []; let i = from == null ? end : from; for (;;) { i = step(i, d); if (i < 0 || S.wall[i]) break; if (ok(i, o)) out.push(i); } return out; },
      forkFirst: o => around(A.lastDir).map(d => c.ray(d, o)[0]).filter(i => i != null),
      forkRays(o) { const s = new Set(); around(A.lastDir).forEach(d => c.ray(d, o).forEach(i => s.add(i))); return [...s]; },
      row(o) { const out = [], y = cy(end); for (let x = 0; x < N; x++) if (ok(ix(x, y), o)) out.push(ix(x, y)); return out; },
      cross(o) { const s = new Set(c.row(o)), x = cx(end); for (let y = 0; y < N; y++) if (ok(ix(x, y), o)) s.add(ix(x, y)); return [...s]; },
      below(o) { const out = []; let i = end; for (;;) { i = step(i, [0, 1]); if (i < 0 || S.wall[i]) break; if (ok(i, o)) out.push(i); } return out; },
      cornerDiag(k, o) { return c.ray([cx(k) === 0 ? 1 : -1, cy(k) === 0 ? 1 : -1], o, k); },
      refract(o) {
        // 마지막 방향 광선 → 가장자리·벽 직전 칸에서 90° 꺾기(더 긴 쪽, 같으면 시계 방향)
        const d = A.lastDir, first = c.ray(d, o);
        let i = end; for (;;) { const j = step(i, d); if (j < 0 || S.wall[j]) break; i = j; }
        const k = DIR8.findIndex(e => e[0] === d[0] && e[1] === d[1]);
        const runEnd = dd => { let p = i, n = 0; for (;;) { const q = step(p, dd); if (q < 0 || S.wall[q]) break; p = q; n++; } return { p, n }; };
        const cw = DIR8[(k + 2) % 8], ccw = DIR8[(k + 6) % 8], a = runEnd(cw), b = runEnd(ccw);
        const td = b.n > a.n ? ccw : cw, tip = b.n > a.n ? b.p : a.p;
        const second = c.ray(td, o, i);
        rep.fx.push({ type: 'beam', cells: [end, i, tip] });
        return [...new Set(first.concat(second))];
      },
      chainList(color, n) {
        const out = []; let from = end;
        for (let j = 0; j < n; j++) {
          let best = -1, bd = 99;
          for (let i = 0; i < 36; i++) { if (!ok(i, { color }) || out.includes(i)) continue; const d = cheb(from, i); if (d < bd) { bd = d; best = i; } }
          if (best < 0) break; out.push(best); from = best;
        }
        return out;
      },
      allColor: color => { const out = []; for (let i = 0; i < 36; i++) if (ok(i, { color })) out.push(i); return out; },
      markCells: type => { const out = []; for (let i = 0; i < 36; i++) { const t = S.cells[i]; if (t && t.m && t.m.t === type && !pathSet.has(i) && !S.claimed.has(i)) out.push(i); } return out; },
      countMarks: type => S.cells.filter(t => t && t.m && t.m.t === type).length,
      // 효과
      dmg(x, o) { return c.dmgRaw(c.k(x), o, x); },
      dmgRaw(amt, o, x) {
        o = o || {}; if (S.enemy.dead) return null;
        const r = hitEnemy(S, amt, o); rep.skill += r.dealt; rep.skillAbs += r.absorbed;
        rep.hits.push({ kind: 'skill', amt: r.total, pierce: !!o.pierce });
        rep.lines.push(hitLine(r, (o.pierce ? '관통' : '') + (o.label ? (o.pierce ? ' · ' : '') + o.label : ''), x));
        return r;
      },
      burn(x) { const a = Math.min(S.enemy.guard, c.k(x)); S.enemy.guard -= a; rep.skillAbs += a; rep.lines.push('적 보호막 소각 ' + a + ' (' + fmt(x) + '칸분)'); },
      axe(x, n) {
        if (S.enemy.dead) return;
        const E = S.enemy; let a = c.k(x); if (S.vulnNow) a = Math.ceil(a * VULN);
        let gd = 0; if (E.guard > 0) { gd = Math.min(E.guard, a * 2); E.guard -= gd; a -= Math.ceil(gd / 2); }
        const dealt = Math.min(E.hp, Math.max(0, a)); E.hp -= dealt; S.stat.dmg += dealt; if (E.hp <= 0) E.dead = true;
        rep.skill += dealt; rep.skillAbs += gd; rep.hits.push({ kind: 'skill', amt: dealt + gd });
        rep.lines.push('도끼 ' + n + ': 피해 ' + dealt + (gd ? ' · 적 보호막 ' + gd + ' (2배)' : ''));
      },
      shield(x, o) {
        o = o || {}; const v = o.greenV ? vOf(WP[S.load[G]]) : V;
        const amt = ceilV(v, x), r = addShield(S, amt, w.color === G);
        rep.shieldGain += r.gained;
        rep.lines.push((o.label ? o.label + ': ' : '') + '보호막 +' + r.gained + ' (' + fmt(x) + '칸분' + (r.over ? ', 상한 초과 ' + r.over : '') + ')');
      },
      healNext(r, label) { const a = Math.floor(H * r); S.st.healNext += a; rep.lines.push((label || '회복 예약') + ': 다음 턴 시작 HP +' + a); },
      shatter(list, per, o) {
        o = o || {}; if (S.enemy.dead) return;
        list = list.filter(i => !S.claimed.has(i) && S.cells[i]); if (!list.length) { rep.lines.push((o.label || '파쇄') + ': 대상 없음'); return; }
        let tot = 0;
        for (const i of list) { S.claimed.add(i); S.shatter.add(i); if (per > 0) { let a = ceilV(V, per); if (o.yellowX2 && S.cells[i].c === Y) a *= 2; tot += a; } }
        rep.fx.push({ type: 'shatter', cells: list.slice() });
        if (tot > 0) { const r = hitEnemy(S, tot, {}); rep.skill += r.dealt; rep.skillAbs += r.absorbed; rep.hits.push({ kind: 'skill', amt: r.total }); rep.lines.push((o.label || '파쇄') + ' ' + list.length + '칸: ' + hitLine(r, '', null)); }
        else rep.lines.push((o.label || '파쇄') + ' ' + list.length + '칸');
      },
      paint(list, col) {
        if (S.enemy.dead) return;
        list = list.filter(i => !S.claimed.has(i) && S.cells[i] && S.cells[i].c !== col);
        if (!list.length) { rep.lines.push('물들이기: 대상 없음'); return; }
        for (const i of list) { S.claimed.add(i); const t = S.cells[i]; t.c = col; t.m = null; rep.painted.push({ id: t.id, i, c: col }); }
        rep.fx.push({ type: 'paint', cells: list.slice(), color: col });
        rep.lines.push('물들이기 ' + list.length + '칸 → ' + CN[col]);
      },
      pull(n) {
        if (S.enemy.dead) return;
        let done = 0;
        for (let j = 0; j < n; j++) {
          let far = -1, fd = -1;
          for (let i = 0; i < 36; i++) { if (!ok(i, { color: Y })) continue; const d = cheb(end, i); if (d > fd || (d === fd && i > far)) { fd = d; far = i; } }
          const nb = c.neighbors({ notColor: Y })[0];
          if (far < 0 || nb == null || fd <= 1) break;
          S.claimed.add(far); S.claimed.add(nb);
          const a = S.cells[far], b = S.cells[nb]; [a.c, b.c] = [b.c, a.c];
          rep.painted.push({ id: a.id, i: far, c: a.c }, { id: b.id, i: nb, c: b.c });
          rep.fx.push({ type: 'swap', cells: [far, nb] }); done++;
        }
        rep.lines.push(done ? '끌어오기 ' + done + '칸' : '끌어오기: 대상 없음');
      },
      mark(type, n, o) {
        o = o || {}; if (S.enemy.dead) return;
        const cand = []; for (let i = 0; i < 36; i++) if (ok(i, { color: w.color })) cand.push(i);
        const pick = nearSort(cand).slice(0, n);
        pick.forEach(i => { S.cells[i].m = { t: type, born: turn }; });
        if (!o.ignoreCap) {
          const all = []; for (let i = 0; i < 36; i++) { const t = S.cells[i]; if (t && t.m && t.m.t === type) all.push(i); }
          all.sort((a, b) => S.cells[a].m.born - S.cells[b].m.born || cheb(end, b) - cheb(end, a));
          while (all.length > MARK_CAP) { const i = all.shift(); S.cells[i].m = null; rep.lines.push(MARK_NAME[type] + ' 상한: 오래된 표식 교체'); }
        }
        if (pick.length) rep.fx.push({ type: 'mark', cells: pick, mark: type });
        rep.lines.push((o.label ? o.label + ': ' : '') + MARK_NAME[type] + ' ' + pick.length + '칸' + (pick.length < n && n < 99 ? ' (남은 칸 부족)' : ''));
      },
      empower(x, o) {
        const v = o.colorV != null ? vOf(WP[S.load[o.colorV]]) : V;
        const amt = ceilV(v, x);
        S.emp.push({ amt, cond: o.cond, from: turn + 1, until: turn + o.win, redMult: o.redMult || 1, label: o.label, src: w.name });
        const cond = { nonGreen: '공격(초록 제외)', red: '빨강 공격', yellow: '노랑 공격' }[o.cond];
        rep.lines.push(o.label + ' ' + amt + ' 저장 (' + fmt(x) + '칸분, ' + (o.win === 1 ? '다음 턴' : '다음 ' + o.win + '턴 안') + ' ' + cond + ')');
      },
      arm(key, val, label) { S.arm[key] = val; rep.lines.push(label + ' 준비 (이번 적 페이즈)'); },
      capUp(x) { const add = ceilV(V, x), max = ceilV(V, 3), before = S.player.capBonus; S.player.capBonus = Math.min(max, before + add); rep.lines.push('증축: 보호막 상한 +' + (S.player.capBonus - before) + ' (상한 ' + shieldCap(S) + ')'); },
      carryOverflow() { const o = S.turnOverflow || 0; if (o > 0) { S.st.shieldNext += o; rep.lines.push('초과 보호막 ' + o + ' 보관 → 다음 턴 시작'); } },
      interest(pct, turns) { S.st.interest = { pct, turns }; rep.lines.push('등불 ' + turns + '턴: 남은 보호막 이자 ' + Math.round(pct * 100) + '%'); },
      openWrap(all) { S.st.wrap = { turn: turn + 1, all }; rep.lines.push((all ? '차원 균열: 모든 색' : '균열: 파랑') + ' 경로가 다음 턴 가장자리를 넘는다'); rep.fx.push({ type: 'wrap', all }); },
      spool(n, label) { const b = S.st.spool; S.st.spool = Math.min(6, b + n); rep.lines.push((label ? label + ' ' : '') + '축전 +' + (S.st.spool - b) + ' (보유 ' + S.st.spool + ')'); },
      afterInterrupt(fn) { c._after.push(fn); },
      chainShatter(n, per) {
        const list = c.chainList(Y, n);
        if (!list.length) { rep.lines.push('연쇄: 남은 노랑 없음'); return; }
        rep.fx.push({ type: 'chain', cells: [end].concat(list) });
        c.shatter(list, per, { label: '연쇄' });
      },
    };
    return c;
  }

  /** 한 턴을 처리한다. dry=true면 복제본에서 플레이어 페이즈만 계산해 미리보기로 쓴다. */
  function resolve(S0, path, dry) {
    if (S0.outcome) return null;
    const S = dry ? structuredClone(S0) : S0;
    const A = analyze(S, path); if (!A) return null;
    const turn = S.turn + 1, E = S.enemy, P = S.player;
    const w = WP[S.load[A.color]], ti = tierInfo(w, A), V = vOf(w);
    const rep = {
      turn, color: A.color, L: A.L, tilesN: A.tiles.length, pass: A.pass, weapon: w.id, tier: ti.tier, ti, A,
      base: 0, baseAbs: 0, skill: 0, skillAbs: 0, markDmg: 0, empDmg: 0, shieldGain: 0, lines: [], enemyLines: [], fx: [], hits: [], painted: [],
      met: A.met, interrupt: false, kill: false, removedIds: [], spawned: [], enemyHits: [], startLines: [],
    };
    S.claimed = new Set(); S.shatter = new Set(); S.turnOverflow = 0; S.arm = {};
    S.vulnNow = E.vuln > 0; if (E.vuln > 0) E.vuln--;
    const snap = {
      imminent: !!(E.charge && E.charge.turnsLeft <= 1), charging: !!E.charge,
      prev: S.hist[S.hist.length - 1], prev2: S.hist[S.hist.length - 2], hist3: S.hist.slice(-3),
      guard0: E.guard, hpRatio: P.hp / P.maxHp, shield0: P.shield, Sprev: S.last.absorbed,
    };
    rep.vuln = S.vulnNow;
    const ctx = makeCtx(S, A, w, ti, snap, rep);
    const head = CN[A.color] + ' ' + A.tiles.length + '칸' + (A.crystals ? ' (+결정 ' + A.crystals + ')' : '') + (A.pass >= 0 ? ' (+통과 1)' : '');
    rep.lines.push(head + ' · ' + w.name + (ti.tier ? ' ' + ti.tier + '단계' : ti.max ? (ti.stanceFail ? ' · 자세 불성립' : ' · 단계 미달') : '') + (ti.accel ? ' · 각인' : ''));

    // 3. 기본 타일 타격 (결정은 2칸, 빙하 3단계는 3칸)
    const glacier3 = w.id === 'glacier_crown' && ti.tier === 3;
    const count = A.tiles.length + A.crystals * (glacier3 ? 2 : 1);
    if (A.color === G) { const r = addShield(S, V * count, true); rep.shieldGain += r.gained; rep.base = r.gained; rep.lines.push('기본: 보호막 ' + V + '×' + count + ' → +' + r.gained + (r.over ? ' (상한 초과 ' + r.over + ')' : '')); }
    else { const r = hitEnemy(S, V * count, {}); rep.base = r.dealt; rep.baseAbs = r.absorbed; rep.hits.push({ kind: 'base', amt: r.total }); rep.lines.push('기본: ' + V + '×' + count + ' → ' + hitLine(r, '', null).replace('피해 ', '')); }

    // 4. 경로 안 표식 소비
    const consumed = { ember: 0, sprout: 0, charge: 0, crystal: 0 };
    const emberCells = [];
    for (const i of A.tiles) { const m = S.cells[i].m; if (m && m.born < turn) { consumed[m.t]++; if (m.t === 'ember') emberCells.push(i); S.cells[i].m = null; } }
    if (consumed.ember && A.color === R && !E.dead) {
      // 불씨 폭발: 터진 불씨마다 주변 8칸을 파쇄(칸마다 0.2칸분). 범위 안의 다른 불씨는 연쇄로 터진다.
      // 제외: 경로, 벽, 이미 대상이 된 칸, 불씨가 아닌 표식 칸
      const rv = vOf(WP[S.load[R]]), x2 = w.id === 'kiln_blade' && ti.tier === 3, per = rv * (x2 ? 2 : 1);
      const pathSet = new Set(A.path), queue = emberCells.slice();
      let chained = 0, blastCells = 0;
      while (queue.length) {
        const c0 = queue.shift(), cells = [];
        for (const d of DIR8) {
          const j = step(c0, d);
          if (j < 0 || !S.cells[j] || pathSet.has(j) || S.claimed.has(j)) continue;
          const m = S.cells[j].m;
          if (m && !(m.t === 'ember' && m.born < turn)) continue;
          S.claimed.add(j); S.shatter.add(j); cells.push(j);
          if (m) { S.cells[j].m = null; queue.push(j); chained++; }
        }
        blastCells += cells.length;
        rep.fx.push({ type: 'explode', center: c0, cells });
      }
      const tot = per * (consumed.ember + chained) + ceilV(rv, 0.2) * blastCells;
      const r = hitEnemy(S, tot, {}); rep.markDmg += r.dealt; rep.hits.push({ kind: 'mark', amt: r.total });
      rep.lines.push('불씨 ' + consumed.ember + '개 폭발' + (chained ? ' + 연쇄 ' + chained : '') + (x2 ? ' (용광로 2배)' : '') + ' · 주변 ' + blastCells + '칸 파쇄: ' + hitLine(r, '', null));
    }
    if (consumed.sprout && A.color === G) { const a = Math.floor(P.maxHp * 0.04) * consumed.sprout; S.st.healNext += a; rep.lines.push('새싹 ' + consumed.sprout + '개: 다음 턴 시작 HP +' + a); }
    if (consumed.crystal) rep.lines.push('결정 ' + consumed.crystal + '개 소모');
    if (consumed.charge && A.color === Y && !E.dead) {
      const yv = vOf(WP[S.load[Y]]);
      const outside = ctx.markCells('charge');
      let tot = yv * consumed.charge;
      outside.forEach(i => { S.claimed.add(i); S.shatter.add(i); S.cells[i].m = null; tot += yv; });
      const r = hitEnemy(S, tot, {}); rep.markDmg += r.dealt; rep.hits.push({ kind: 'mark', amt: r.total });
      if (outside.length) rep.fx.push({ type: 'shatter', cells: outside });
      rep.lines.push('전하 방전 (경로 ' + consumed.charge + ' + 경로 밖 ' + outside.length + '): ' + hitLine(r, '', null));
    }

    // 다음 공격 강화 지급 (기본 타격 뒤)
    if (A.color !== G) {
      S.emp = S.emp.filter(e => {
        if (turn < e.from || turn > e.until) return true;
        const okc = e.cond === 'nonGreen' || (e.cond === 'red' && A.color === R) || (e.cond === 'yellow' && A.color === Y);
        if (!okc || E.dead) return true;
        const amt = Math.ceil(e.amt * (A.color === R ? e.redMult : 1));
        const r = hitEnemy(S, amt, {}); rep.empDmg += r.dealt; rep.hits.push({ kind: 'emp', amt: r.total });
        rep.lines.push(e.label + ' 지급 (' + e.src + ')' + (A.color === R && e.redMult > 1 ? ' ×' + e.redMult : '') + ': ' + hitLine(r, '', null));
        return false;
      });
    }

    // 5~7. 스킬 (onTurn은 단계와 무관하게 그 색 턴마다)
    if (w.onTurn && !E.dead) w.onTurn(ctx);
    if (ti.tier > 0 && w.run && !E.dead) w.run(ctx);
    if (A.pass >= 0 && ti.tier > 0) { S.shatter.add(A.pass); rep.fx.push({ type: 'strike', cells: [A.pass] }); rep.lines.push('지나간 칸 낙뢰'); }

    // 9~10. 충전 대응 평가(경로만) → 저지 연동
    if (A.met && E.charge && !E.dead) {
      rep.interrupt = true; E.charge = null; E.ai++; E.vuln = Math.max(E.vuln, 1);
      rep.lines.push('충전 저지! 다음 턴 취약 ×' + VULN);
      ctx._after.forEach(fn => fn());
    }
    rep.kill = E.dead;
    rep.removed = A.tiles.concat(A.pass >= 0 && ti.tier > 0 ? [A.pass] : [], [...S.shatter].filter(i => !A.tiles.includes(i) && i !== A.pass));
    rep.removedIds = rep.removed.map(i => S.cells[i].id);
    rep.dmgTotal = rep.base + rep.markDmg + rep.empDmg + rep.skill;
    if (dry) return rep;

    // ── 확정: 이력, 적 행동, 보충, 다음 턴 시작 ──
    rep.afterPlayer = { hp: E.hp, maxHp: E.maxHp, guard: E.guard, php: P.hp, shield: P.shield, dead: E.dead };
    S.turn = turn; S.hist.push(A.color);
    let victory = false;
    if (E.dead) {
      if (S.mode === 'boss') { victory = true; S.outcome = 'victory'; rep.enemyLines.push(E.name + ' 처치!'); }
      else { S.stat.kills++; rep.enemyLines.push(E.name + ' 처치! 새 골렘이 일어선다'); }
    } else if (S.turnLimit && turn >= S.turnLimit) {
      S.outcome = 'defeat'; rep.enemyLines.push('제한 턴 도달');
    } else if (!rep.interrupt) {
      enemyPhase(S, rep);
    } else rep.enemyLines.push('충전이 끊겨 적이 비틀거린다');

    // 보충
    const rm = new Set(rep.removed);
    for (let x = 0; x < N; x++) {
      const slots = []; for (let y = N - 1; y >= 0; y--) { const i = ix(x, y); if (!S.wall[i]) slots.push(i); }
      const keep = slots.filter(i => !rm.has(i)).map(i => S.cells[i]);
      slots.forEach((i, j) => {
        if (j < keep.length) S.cells[i] = keep[j];
        else { const t = newTile(S); S.cells[i] = t; rep.spawned.push({ id: t.id, x, drop: j - keep.length }); }
      });
    }
    // 표식 만료
    for (let i = 0; i < 36; i++) { const t = S.cells[i]; if (t && t.m && turn - t.m.born >= MARK_TTL) t.m = null; }
    // 연습: 처치 후 재등장
    if (E.dead && S.mode === 'practice') { E.hp = E.maxHp; E.dead = false; E.guard = 0; E.charge = null; }
    if (!S.outcome) { setIntent(S); rep.shuffled = ensureBoard(S); }
    S.emp = S.emp.filter(e => e.until > turn);
    if (S.st.interest && S.st.interest.turns <= 0) S.st.interest = null;

    // 13. 다음 내 턴 시작
    if (!S.outcome) startOfTurn(S, rep);
    if (P.hp <= 0) {
      if (S.mode === 'boss') { S.outcome = 'defeat'; rep.enemyLines.push('쓰러졌다'); }
      else { S.stat.falls++; P.hp = P.maxHp; rep.enemyLines.push('쓰러짐 → 연습 모드라 HP 회복'); }
    }
    S.stat.turns.push({ turn, color: A.color, L: A.L, tier: ti.tier, max: ti.max, weapon: w.id, base: rep.base, skill: rep.skill + rep.markDmg + rep.empDmg, shield: rep.shieldGain, interrupt: rep.interrupt });
    return rep;
  }

  function attackPlayer(S, dmg, heavy, rep, label) {
    const P = S.player, E = S.enemy;
    const ab = Math.min(P.shield, dmg); P.shield -= ab; const hp = dmg - ab; P.hp = Math.max(0, P.hp - hp);
    S.last.absorbed += ab; S.last.hpDmg += hp;
    rep.enemyHits.push({ dmg, ab, hp, heavy });
    rep.enemyLines.push(label + ' ' + dmg + ' → 보호막 흡수 ' + ab + ', HP -' + hp);
    if (S.arm.thorns && ab > 0) { const r = hitEnemy(S, S.arm.thorns, { noVuln: true }); rep.enemyLines.push('가시 반격: 피해 ' + r.total + (r.absorbed ? ' (적 보호막 ' + r.absorbed + ')' : '')); rep.counter = (rep.counter || 0) + r.dealt; S.arm.thorns = 0; }
    if (heavy && S.arm.lattice) {
      if (hp === 0) {
        const a = Math.floor(P.maxHp * 0.08); S.st.healNext += a; rep.enemyLines.push('격자 방진 성공: 다음 턴 HP +' + a);
        if (S.arm.lattice.reflect) { const r = hitEnemy(S, Math.ceil(ab * 0.5), { noVuln: true }); rep.enemyLines.push('격자 반사: 피해 ' + r.total); rep.counter = (rep.counter || 0) + r.dealt; }
      } else rep.enemyLines.push('격자 방진 실패: HP 피해 ' + hp);
    }
    if (E.hp <= 0) E.dead = true;
  }
  function enemyPhase(S, rep) {
    const E = S.enemy, P = S.player;
    S.last = { absorbed: 0, hpDmg: 0, broken: false };
    const sh0 = P.shield;
    if (E.charge) {
      E.charge.turnsLeft--;
      if (E.charge.turnsLeft <= 0) { attackPlayer(S, E.charge.v, true, rep, '충전 강공격!'); E.charge = null; E.ai++; }
      else rep.enemyLines.push('충전 계속 (남은 ' + E.charge.turnsLeft + '턴)');
    } else {
      const a = E.cycle[E.ai % E.cycle.length];
      if (a.t === 'atk') attackPlayer(S, a.v, false, rep, '공격');
      else if (a.t === 'guard') { E.guard += a.v; rep.enemyLines.push('방어: 적 보호막 +' + a.v); }
      E.ai++;
    }
    if (sh0 > 0 && P.shield === 0 && S.last.absorbed > 0) S.last.broken = true;
    if (S.arm.mirror && S.last.absorbed > 0) { const amt = Math.ceil(S.last.absorbed * S.arm.mirror); S.emp.push({ amt, cond: 'nonGreen', from: S.turn + 1, until: S.turn + 3, redMult: 1, label: '거울 수관', src: '수관 거울 방패' }); rep.enemyLines.push('거울 수관: 흡수 ' + S.last.absorbed + ' → 다음 공격 +' + amt); }
    if (S.arm.revive && S.last.broken) { S.st.shieldNext += S.arm.revive; rep.enemyLines.push('갈대 재기: 다음 턴 보호막 +' + S.arm.revive); }
    if (S.arm.root && S.last.hpDmg > 0) { const a = Math.min(S.st.sap, Math.floor(S.last.hpDmg * S.arm.root)); if (a > 0) { S.st.sap -= a; S.st.healNext += a; rep.enemyLines.push('뿌리 흡수: 수액으로 다음 턴 HP +' + a); } }
    if (E.dead && S.mode === 'boss') { S.outcome = 'victory'; rep.enemyLines.push(E.name + ' 처치! (반격)'); }
    else if (E.dead) { S.stat.kills++; }
    S.arm = {};
  }
  function startOfTurn(S, rep) {
    const P = S.player, st = S.st;
    if (st.healNext > 0) { const b = P.hp; P.hp = Math.min(P.maxHp, P.hp + st.healNext); rep.startLines.push('회복 +' + (P.hp - b)); st.healNext = 0; }
    if (st.shieldNext > 0) { const r = addShield(S, st.shieldNext, false); rep.startLines.push('예약 보호막 +' + r.gained); st.shieldNext = 0; }
    if (st.interest && st.interest.turns > 0) { const a = Math.floor(P.shield * st.interest.pct); const r = addShield(S, a, false); st.interest.turns--; rep.startLines.push('등불 이자 +' + r.gained + (st.interest.turns ? ' (남은 ' + st.interest.turns + '턴)' : '')); if (st.interest.turns <= 0) st.interest = null; }
  }

  /** 진행 중 표시용: 장착 무기의 현재 저장 상태 요약 */
  function storeChips(S) {
    const out = [], st = S.st;
    if (st.stars) out.push({ color: B, text: '별 ' + st.stars });
    if (st.spool) out.push({ color: Y, text: '축전 ' + st.spool });
    if (S.load[G] === 'worldroot_aegis') out.push({ color: G, text: '수액 ' + st.sap });
    if (st.interest) out.push({ color: G, text: '등불 ' + st.interest.turns + '턴' });
    if (S.player.capBonus) out.push({ color: G, text: '상한 +' + S.player.capBonus });
    if (st.wrap && st.wrap.turn === S.turn + 1) out.push({ color: B, text: st.wrap.all ? '차원 균열' : '균열(파랑)' });
    S.emp.forEach(e => out.push({ color: e.cond === 'red' ? R : e.cond === 'yellow' ? Y : -1, text: e.label + ' +' + e.amt }));
    return out;
  }

  const API = { N, R, B, G, Y, CN, MARK_NAME, WEAPONS, WP, MAX_TIER, vOf, tierList, createBattle, resolve, analyze, tierInfo, canExtend, intentOf, storeChips, shieldCap, longest, wallSet, cx, cy, ix, wrapOn, link };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TF = API;
})(typeof window !== 'undefined' ? window : globalThis);
