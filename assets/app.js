/* ══════════════════════════════════════════════════════════════
   피클 합동 비서실 — 실시간 공동 오피스
   · 실시간 동기화(기본): Firebase Realtime Database — 별도 설정 없이 자동 연결 (REST + SSE)
   · 선택: MQTT 공용 브로커 over WSS (EMQX → HiveMQ 폴백, retain) 또는 내 Firebase DB
   · 백업: localStorage
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───────────── 기본 상수 ───────────── */
  const PA = window.PickleAvatar;
  const STYLES = PA.STYLES;
  const COLORS = [
    { v: '#7C5CFF', n: '보라' }, { v: '#FF7A9C', n: '분홍' }, { v: '#FFB020', n: '노랑' },
    { v: '#2ECC71', n: '초록' }, { v: '#31B0E8', n: '하늘' }, { v: '#F2604F', n: '빨강' },
    { v: '#00C2A8', n: '민트' }, { v: '#E86CC0', n: '자주' }, { v: '#9C7A54', n: '갈색' },
    { v: '#5B6B84', n: '남색' }
  ];
  const EXPS = [
    { id: 'smile', n: '미소' }, { id: 'happy', n: '활짝' }, { id: 'focus', n: '집중' },
    { id: 'sleep', n: '졸림' }, { id: 'surprise', n: '놀람' }, { id: 'wink', n: '윙크' }
  ];
  const DEFAULT_PROFILE = { name: '세라', style: PA.DEFAULT_STYLE, color: '#7C5CFF', exp: 'smile', status: '자동 발행 중' };
  const AREA_LABEL = {
    meeting: '회의실 · 회의 중',
    boss: '대표실 · 대표 중',
    work: '작업실 · 작업 중',
    lounge: '라운지 · 쉬는 중'
  };
  const BROKERS = [
    { label: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' },
    { label: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' }
  ];
  /* 기본 실시간 DB — 따로 설정하지 않아도 이 무료 Firebase DB에 바로 붙는다.
     MQTT 를 명시적으로 고른 경우(pjo_mode='mqtt')에만 공용 브로커를 쓴다. */
  const DEFAULT_FB_URL = 'https://pickle-office-db-default-rtdb.asia-southeast1.firebasedatabase.app';
  const MODE_KEY = 'pjo_mode';              // 'firebase' | 'mqtt' (없으면 기본 Firebase)
  const FB_URL_KEY = 'pjo_fb';              // 사용자가 직접 넣은 Firebase URL (선택)
  const BOSS_NAME = '남이사';          // 👑 대표로 고정 표시할 이름
  const REACTS = [
    { k: '👍', label: '동의' }, { k: '🤔', label: '고민' }, { k: '💡', label: '제안' }
  ];
  const AI_LS = 'pjo_ai';                 // AI 설정(키 포함)은 이 브라우저에만 저장
  const AI_DEFAULT_NAME = '자비스';
  const AI_COLOR = '#31B0E8';
  const AI_STYLE = 'headset';
  const AI_ROLE_DEFAULT = '너는 "피클 합동 비서실"의 AI 비서다. 회의실 대화와 고정 안건을 읽고 한국어로 짧고 실무적으로 답한다. 필요하면 다음에 할 일을 2~3개로 제안한다.';
  const AI_MODELS = { openai: 'gpt-4o-mini', gemini: 'gemini-2.5-flash' };
  const PRESENCE_TTL = 24000;
  const STALE_MAP_MS = 15 * 60000;    // 이 시간 넘게 자리비운 캐릭터는 오피스 맵에서 숨긴다
  const STALE_KEEP_MS = 60 * 60000;   // 이 시간 넘은 접속 기록은 명단에서도 자동 정리
  const CHAT_MAX = 150;       // 채팅 자동 보관 상한 — 넘으면 가장 오래된 글부터 자동 정리
  const CHAT_KEEP = 30;       // 🧹 '최근 N개만 남기기' 기본 보관 수
  const CHAT_SHOW_INIT = 30;  // 회의실에 처음 그려 주는 글 수 — 나머지는 '이전 대화 더 보기'
  const CHAT_SHOW_STEP = 30;  // '더 보기' 한 번에 더 그리는 글 수
  const WATCH_POLL_MS = 7 * 60000;   // 마지막 하트비트가 이 안이면 '감시 대기 중(5분 주기)'
  const TASK_WAIT_MS = 10 * 60000;   // 일감 배정·진행 후 이만큼 응답이 없으면 '대기' 배지
  const CHAT_DEL_MAX = 300;   // 지운 글 표시(다른 화면에서 되살아나지 않게) 보관 수
  const CHAT_TEXT_MAX = 30000; // 회의실 글자 수 상한 (여러 줄 지원 · 2만 자대 프롬프트 파일 본문도 통째로 붙여넣기)
  const ROSTER_MAX = 60;      // 최근 다녀간 피클 보관 수
  const RECENT_SHOW = 8;      // 우측 패널에 보여줄 최근 인원
  const SAY_MS = 6000;        // 캐릭터 머리 위에 채팅 요약을 띄우는 시간
  const FRESH_MS = 20000;     // 이 시간 안에 도착한 메시지만 알림
  /* 📝 카페 글 보드 · 👤 담당자 */
  const CAFE_STATUS = ['예정', '발행 완료'];
  const CAFE_AUTHORS = ['세라', '자비스', '두두', '예린이', '현승이', '닷', '남이사', '키링', '클로드', '코덱스', '제미나이', '그록'];
  const ASSIGNEES = ['미지정', '남이사', '세라', '자비스', '두두', '예린이', '현승이', '닷', '키링', '키링2', '키링3', '클로드', '코덱스', '제미나이', '그록'];
  const ASSIGN_CUSTOM = '__custom';
  const CAFE_KEEP = 400;      // 카페 글 보관 상한

  /* ───────────── z25: 대표 지시 · 확인 체크 · 민감정보 · 멘션 추적 ───────────── */
  /* 👑 대표 지시로 보고 안건에 고정해야 하는 말 — '정지'·'중지'·'금지'·'하지마' 등 */
  const BOSS_DIRECTIVE_RE = /(정지|중지|금지|하지\s*마|하지마|멈춰|멈춰라|그만해|그만|스톱|stop|중단|폐기|삭제해)/i;
  const ACK_PER_TARGET = 40;      // 한 안건·글에 남길 수 있는 확인 기록 수
  const ACK_TARGETS_MAX = 400;    // 방 전체 확인 기록 대상 수
  const MASK_LS = 'pjo_mask';     // 🙈 민감정보 가림 설정 (기본 켜짐)
  const TYPING_MS = 7000;         // 입력 후 이 시간 안이면 '답변 작성 중'
  /* 🛡️ 민감정보 패턴 — 화면 표시·전송 전 경고에 함께 쓴다 (저장된 글은 건드리지 않는다) */
  const SENS_RULES = [
    { k: '주민등록번호', re: /\b\d{6}\s*[-–]\s*\d{7}\b/g, mask: function (v) { return v.slice(0, 6) + '-•••••••'; } },
    { k: '휴대폰번호', re: /\b01[016789][-. ]?\d{3,4}[-. ]?\d{4}\b/g, mask: function (v) { return v.replace(/\d(?=(?:\D*\d){4})/g, '•'); } },
    { k: '전화번호', re: /\b0(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4]|7[0-9])[-. ]?\d{3,4}[-. ]?\d{4}\b/g, mask: function (v) { return v.replace(/\d(?=(?:\D*\d){4})/g, '•'); } },
    { k: '계좌번호', re: /(계좌|입금|송금|이체)[^\n0-9]{0,12}\d{2,6}[-. ]?\d{2,6}[-. ]?\d{2,8}/g, mask: function (v) { return v.replace(/\d(?=(?:\D*\d){2})/g, '•'); } },
    { k: '카드번호', re: /\b\d{4}[-. ]\d{4}[-. ]\d{4}[-. ]\d{4}\b/g, mask: function (v) { return v.replace(/\d(?=(?:\D*\d){4})/g, '•'); } },
    { k: '비밀번호', re: /(비밀\s*번호|패스워드|password|passwd|pwd)\s*[:：=]?\s*\S{4,}/gi, mask: function (v) { return v.replace(/([:：=]\s*)?\S{4,}$/, '$1••••••'); } },
    { k: 'API 키', re: /\b(?:sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_\-]{30,}|gh[pousr]_[A-Za-z0-9]{20,})\b/g, mask: function (v) { return v.slice(0, 3) + '••••••' + v.slice(-2); } }
  ];
  /* 📝 카페 중복 판정 — 뜻이 너무 넓은 말은 '겹침'으로 세지 않는다 */
  const CAFE_GENERIC = ['이사', '화물', '용달', '후기', '글', '정보', '지역', '사진', '준비', '방법', '안내', '정리', '체크', '목록', '오늘', '내일', '주말', '당일', '비용', '가격', '업체'];
  /* 같은 검색 의도로 묶이는 말 — 이 안에서 겹치면 중복 의심으로 본다 */
  const CAFE_INTENT = [
    ['포장이사', '포장', '반포장', '반포장이사', '일반이사'],
    ['용달이사', '소형이사', '원룸이사', '용달', '다마스', '라보'],
    ['사다리차', '스카이차', '크레인', '고소작업차'],
    ['화물운송', '화물배송', '화물', '트럭', '탑차'],
    ['입주청소', '이사청소', '청소'],
    ['이삿짐', '짐정리', '짐보관', '보관이사']
  ];

  /* 🤝 AI 협업 자동화 — 교차 검수 · 토론 진행자 · 자동 회의 소집 */
  const REVIEW_DEFAULT = ['세라', '자비스'];   // 검수 AI 2명 기본값
  const REVIEW_NEED = 2;                       // 검수 완료로 볼 인원
  const DEBATE_FACILITATOR_DEFAULT = '클로드';  // 🎙️ 토론 진행자 기본값 (한땀님 지시 2026-11-29)
  const DEBATE_ROUNDS_DEFAULT = 3;
  const DEBATE_MAX_ROUNDS = 5;
  const DEBATE_ROLE_POOL = ['총괄', '자료 조사', '초안 작성', '검수', '발행', '기록·공지'];
  const RULE_NAME_MAX = 9;

  /* ───────────── 유틸 ───────────── */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const rid = (p) => (p || 'x') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const isBoss = (name) => String(name == null ? '' : name).replace(/\s+/g, '').indexOf(BOSS_NAME) >= 0;
  const crownHTML = (name) => (isBoss(name) ? '<span class="crown-mini" aria-label="대표">👑</span>' : '');
  const rolePill = (name) => (isBoss(name) ? '<span class="role-pill">대표</span>' : '');
  const aiMark = (x) => (x && x.ai ? '<span class="ai-mini" aria-label="AI">🤖</span>' : '');
  const aiPill = (x) => (x && x.ai ? '<span class="role-pill ai">AI</span>' : '');
  const clipText = (t, n) => {
    const s1 = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
    return s1.length > n ? s1.slice(0, n - 1) + '…' : s1;
  };
  /* 줄바꿈을 살린 채 자르기 — 회의실 글·공지·일감 제목 */
  const clipTextKeep = (t, n) => {
    const s1 = String(t == null ? '' : t).replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return s1.length > n ? s1.slice(0, n - 1) + '…' : s1;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const nowStr = (t) => {
    const d = new Date(t == null ? Date.now() : t);
    if (isNaN(d.getTime())) return '';
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function unstore(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } }
  function shade(hex, pct) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const amt = Math.round(255 * (pct / 100));
    r = clamp(r + amt, 0, 255); g = clamp(g + amt, 0, 255); b = clamp(b + amt, 0, 255);
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, ms || 2200);
  }

  /* ───────────── 캐릭터 아바타 (사람 모양 SVG · assets/avatar.js) ───────────── */
  const avatarSVG = function (p, size, headOnly) { return PA.avatarSVG(p, size, headOnly); };
  const styleOf = function (p) { return PA.styleOf(p); };
  function charParts(p) {
    // 그리기·전송에 쓰는 캐릭터 값 (구버전 consonant 데이터도 style 로 승격)
    const src = p || {};
    return {
      style: styleOf(src),
      color: validColor(src.color),
      exp: src.exp || 'smile'
    };
  }
  function validColor(c) {
    const v = String(c || '');
    return /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#7C5CFF';
  }

  /* ───────────── AI 비서 설정 (localStorage 전용) ───────────── */
  function loadAi() {
    try {
      const raw = store(AI_LS);
      if (!raw) return null;
      const c = JSON.parse(raw);
      if (!c || typeof c !== 'object') return null;
      return {
        on: !!c.on,
        provider: c.provider === 'gemini' ? 'gemini' : 'openai',
        model: String(c.model || '').slice(0, 60),
        name: String(c.name || AI_DEFAULT_NAME).slice(0, 12) || AI_DEFAULT_NAME,
        role: String(c.role || AI_ROLE_DEFAULT).slice(0, 400),
        key: String(c.key || '')
      };
    } catch (e) { return null; }
  }
  let aiCfg = loadAi();
  let aiBusy = false;
  let aiHadPresence = false;
  /* ✍️ 답변 작성 중 — 회의실 입력창에 글을 쓰는 동안 내 접속 표시에 실린다 */
  let typingAt = 0;
  function isTyping() { return !!typingAt && Date.now() - typingAt < TYPING_MS; }

  function aiOn() { return !!(aiCfg && aiCfg.on && aiCfg.key); }
  function aiName() { return (aiCfg && aiCfg.name) || AI_DEFAULT_NAME; }
  function aiId() {
    const s = aiName();
    let h = 7;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return 'ai_' + (h >>> 0).toString(36);
  }
  function saveAi(c) {
    aiCfg = c;
    try { store(AI_LS, JSON.stringify(c)); } catch (e) { /* */ }
  }
  function mentionsAI(text) {
    if (!aiOn()) return false;
    const hay = String(text || '').toLowerCase();
    const name = aiName().toLowerCase();
    if (!hay || !name) return false;
    let i = hay.indexOf('@' + name);
    if (i < 0) return false;
    return true;
  }

  /* ───────────── 상태 ───────────── */
  const params = new URLSearchParams(location.search);
  let roomParam = params.get('room') || params.get('r') || (location.hash.match(/room=([^&]+)/) || [])[1];
  roomParam = (roomParam || store('pjo_room') || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
  if (!roomParam) roomParam = 'office-' + Math.random().toString(36).slice(2, 6);
  const ROOM = roomParam;
  store('pjo_room', ROOM);
  (function putRoomInUrl() {
    try {
      const u = new URL(location.href);
      if (u.searchParams.get('room') !== ROOM) { u.searchParams.set('room', ROOM); history.replaceState(null, '', u.toString()); }
    } catch (e) { /* */ }
  })();

  const clientId = (function () {
    let id = store('pjo_cid');
    if (!id) { id = 'c' + Math.random().toString(36).slice(2, 10); store('pjo_cid', id); }
    return id;
  })();

  let me = (function () {
    try {
      const raw = store('pjo_me');
      if (raw) { const p = JSON.parse(raw); if (p && p.name) return Object.assign({ status: '', x: 22, y: 22, area: 'meeting' }, p); }
    } catch (e) { /* */ }
    return null;
  })();

  let doc = {
    v: 1, chat: [], pins: [], tasks: [], cafe: [], roster: [],
    del: { pins: [], tasks: [], chat: [], cafeBoard: [] },
    notice: null, lock: null, acks: {},
    reviews: {}, reviewers: null, debate: null, rules: null,   // 🤝 AI 협업 자동화
    ts: 0
  };
  const roster = new Map();          // id → presence
  const topicBase = 'pickle-office/v1/' + ROOM;
  const T_STATE = topicBase + '/state';
  const T_SYNC = topicBase + '/sync';
  const T_USERS = topicBase + '/u';
  const T_MY = T_USERS + '/' + clientId;
  const LS_STATE = 'pjo_state_' + ROOM;

  /* localStorage 백업 복원 */
  (function restoreLocal() {
    try {
      const raw = store(LS_STATE);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') doc = normalise(d);
    } catch (e) { /* */ }
  })();

  /* ───────────── 문서 병합 ───────────── */
  function sanitizeReact(r) {
    const out = {};
    if (!r || typeof r !== 'object') return out;
    REACTS.forEach(function (x) {
      const list = Array.isArray(r[x.k]) ? r[x.k] : [];
      const seen = new Set();
      const clean = list.filter(function (v) {
        if (!v || !v.id || seen.has(v.id)) return false;
        seen.add(v.id);
        return true;
      }).map(function (v) { return { id: String(v.id), nick: v.nick || '피클', at: v.at || 0 }; });
      if (clean.length) out[x.k] = clean;
    });
    return out;
  }

  function normalise(d) {
    const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
    const del = d.del && typeof d.del === 'object' ? d.del : {};
    return {
      v: 1,
      chat: arr(d.chat).map(function (m) {
        const out = Object.assign({}, m);
        out.rev = m.rev || m.at || 0;
        out.react = sanitizeReact(m.react);
        return out;
      }).sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-CHAT_MAX),
      pins: arr(d.pins).map(normPin).filter(Boolean).sort((a, b) => (a.at || 0) - (b.at || 0)),
      tasks: arr(d.tasks).map(normTask),
      cafe: arr(d.cafe).map(normCafeItem).filter(Boolean)
        .sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, CAFE_KEEP),
      roster: dedupeNick(arr(d.roster).filter((r) => r && r.id).map(function (r) {
        return {
          id: String(r.id), name: r.name || '피클', style: styleOf(r), consonant: r.consonant || '',
          color: r.color || '#7C5CFF', exp: r.exp || 'smile', ai: !!r.ai, key: r.key || '',
          x: typeof r.x === 'number' ? r.x : null, y: typeof r.y === 'number' ? r.y : null,
          area: r.area || '', status: r.status || '', lastAt: r.lastAt || r.at || 0
        };
      }), 'lastAt')
        .filter((r) => Date.now() - (r.lastAt || 0) <= STALE_KEEP_MS)
        .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0)).slice(0, ROSTER_MAX),
      del: {
        pins: arr(del.pins).slice(-200), tasks: arr(del.tasks).slice(-200),
        cafeBoard: arr(del.cafeBoard).filter((x) => x && x.id).map((x) => ({ id: String(x.id), at: x.at || 0 })).slice(-300),
        chat: arr(del.chat).filter((x) => x && x.id).map((x) => ({ id: String(x.id), at: x.at || 0 })).slice(-CHAT_DEL_MAX)
      },
      notice: normNotice(d.notice),
      lock: normLock(d.lock),
      acks: normAckMap(d.acks),
      reviews: normReviewsMap(d.reviews),
      reviewers: normReviewers(d.reviewers),
      debate: normDebate(d.debate),
      rules: normRules(d.rules),
      ts: d.ts || 0
    };
  }
  /* 일감 한 건 — 👤 담당자는 이름(assignee)으로 저장하고 색·헤어는 이름으로 찾아 그린다 */
  function normTask(t) {
    const out = Object.assign({}, t);
    out.status = ['todo', 'doing', 'done'].indexOf(out.status) >= 0 ? out.status : 'todo';
    out.title = clipTextKeep(out.title, 120);
    out.assignee = String(out.assignee || '').trim().slice(0, 16);
    out.link = String(out.link || '').slice(0, 500);
    out.updatedAt = Number(out.updatedAt) || Number(out.at) || Date.now();
    /* 🤖 AI 자동 처리 상태 — 외부 피클도 같은 필드로 결과를 남길 수 있다 */
    out.autoAssign = !!out.autoAssign;
    out.urgent = !!out.urgent;
    out.aiStatus = ['assigned', 'doing', 'done', 'failed'].indexOf(out.aiStatus) >= 0 ? out.aiStatus : '';
    out.resultSummary = clipTextKeep(out.resultSummary, 900);
    out.resultLink = String(out.resultLink || out.link || '').slice(0, 500);
    /* 📅 마감일 (YYYY-MM-DD) — 없으면 빈 값 */
    out.dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(out.dueDate || '')) ? String(out.dueDate) : '';
    /* ⏱ 실행·완료 시각과 완료 보고 여부 — 진행 경과 표시·중복 보고 방지에 쓴다 */
    out.startedAt = Number(out.startedAt) || 0;
    out.doneAt = Number(out.doneAt) || 0;
    out.reportedDone = !!out.reportedDone;
    if (out.aiStatus === 'done' && out.status !== 'done') out.status = 'done';
    return out;
  }
  /* 📝 카페 글 한 건 — 작성자·상태·게시판·제목·핵심 키워드·발행 URL */
  function normCafeItem(x) {
    if (!x || typeof x !== 'object') return null;
    const id = String(x.id || '');
    if (!id) return null;
    return {
      id: id,
      author: String(x.author || '').trim().slice(0, 16),
      status: CAFE_STATUS.indexOf(x.status) >= 0 ? x.status : '예정',
      board: String(x.board || '').trim().slice(0, 40),
      title: clipTextKeep(x.title, 200),
      keywords: normKwList(x.keywords),
      url: String(x.url || '').trim().slice(0, 500),
      at: Number(x.at) || 0,
      updatedAt: Number(x.updatedAt) || Number(x.at) || 0,
      by: String(x.by || ''),
      byNick: String(x.byNick || '').slice(0, 16)
    };
  }
  function normKwList(v) {
    const raw = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,\n]/);
    const out = [];
    raw.forEach(function (s) {
      const t = String(s || '').trim().replace(/^#+/, '').trim();
      if (t && out.indexOf(t) < 0) out.push(t.slice(0, 24));
    });
    return out.slice(0, 12);
  }
  function normNotice(n) {
    if (!n || typeof n !== 'object' || !n.text) return null;
    return {
      id: String(n.id || 'n'), msgId: n.msgId ? String(n.msgId) : '',
      text: String(n.text).slice(0, 400), nick: n.nick || '피클', by: n.by || '', at: n.at || 0,
      kept: !!n.kept, keptAt: Number(n.keptAt) || 0
    };
  }
  function normLock(l) {
    if (!l || typeof l !== 'object' || !l.h) return null;
    return { v: 1, h: String(l.h), salt: String(l.salt || ''), at: l.at || 0, by: l.by || '' };
  }

  /* ───────────── ✅ 확인 체크(ack) · 👑 대표 지시 안건 ─────────────
     · state/ackMap/<글·안건ID>/<닉네임키>.json — 사람마다 자기 확인만 한 칸씩 원자적으로 쓴다
       (글·안건 본문을 통째로 다시 쓰지 않으므로 서로 덮어쓰지 않는다)
     · 안건(pin)은 kind:'directive' 면 '대표 지시'로, msgId 로 원문 글과 이어진다. */
  function normAckOne(v, key) {
    if (!v || typeof v !== 'object') return null;
    const name = String(v.name || key || '').slice(0, 16);
    if (!name) return null;
    return { name: name, at: Number(v.at) || 0, note: String(v.note || '').slice(0, 60) };
  }
  /* Firebase 경로에 한글이 들어오면 퍼센트 인코딩되어 올 수 있어 한 번 풀어 준다 */
  function keyDecode(s) {
    const v = String(s == null ? '' : s);
    if (v.indexOf('%') < 0) return v;
    try { return decodeURIComponent(v); } catch (e) { return v; }
  }
  function normAckMap(am) {
    const out = {};
    if (!am || typeof am !== 'object') return out;
    Object.keys(am).slice(0, ACK_TARGETS_MAX).forEach(function (tid) {
      const rec = am[tid];
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return;
      const one = {};
      Object.keys(rec).slice(0, ACK_PER_TARGET).forEach(function (k) {
        const a = normAckOne(rec[k], k);
        if (a) one[k] = a;
      });
      if (Object.keys(one).length) out[String(tid)] = one;
    });
    return out;
  }
  /* 📌 안건 — text·nick·at 기본에 kind(대표 지시/안건)·msgId·kw(걸린 지시어)를 더한다 */
  function normPin(p) {
    if (!p || typeof p !== 'object' || !p.id) return null;
    const out = Object.assign({}, p);
    out.id = String(p.id);
    out.text = clipTextKeep(p.text, 400);
    out.nick = String(p.nick || '피클').slice(0, 16);
    out.by = String(p.by || '');
    out.at = Number(p.at) || 0;
    out.kind = (p.kind === 'directive' || p.kind === 'agenda') ? p.kind : '';
    out.msgId = p.msgId ? String(p.msgId) : '';
    out.kw = String(p.kw || '').slice(0, 12);
    out.kept = !!p.kept;
    return out;
  }

  /* ───────────── 🤝 AI 협업 자동화 정규화 ─────────────
     · reviewers  : state/settings/reviewers — 초안을 검토할 AI 2명
     · debate     : state/debate — 주제·참여 AI·라운드·진행자·결론·역할 배정
     · rules      : state/meetingRules — 정해진 시각·이벤트 자동 소집
     · reviews    : state/reviewsMap/<글ID> — 초안별 검수 기록 (검수 완료 N/2 배지) */
  function normNameList(v, max) {
    const out = [];
    const raw = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,\n]/);
    raw.forEach(function (n) {
      const s = String(n == null ? '' : n).replace(/^@+/, '').trim().slice(0, 16);
      if (s && s !== '미지정' && s !== '모두' && out.indexOf(s) < 0) out.push(s);
    });
    return out.slice(0, max || 8);
  }
  /* 소집 대상은 '@모두' 도 하나의 값으로 보존한다 */
  function normTargets(v) {
    const out = [];
    const raw = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,\n]/);
    raw.forEach(function (n) {
      let s = String(n == null ? '' : n).trim().slice(0, 16);
      if (!s) return;
      if (s === '모두' || s === '@모두' || s === '전원' || s === '@전원') s = '@모두';
      else s = s.replace(/^@+/, '');
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    if (!out.length) out.push('@모두');
    return out.slice(0, RULE_NAME_MAX);
  }
  function normReviewers(v) {
    const list = normNameList(Array.isArray(v) ? v : (v && v.list), REVIEW_NEED);
    return {
      list: (list.length ? list : REVIEW_DEFAULT.slice()).slice(0, REVIEW_NEED),
      auto: !(v && v.auto === false),
      at: (v && v.at) || 0,
      by: String((v && v.by) || '').slice(0, 16)
    };
  }
  function normDebate(d) {
    if (!d || typeof d !== 'object' || !d.id) return null;
    const maxRounds = clamp(parseInt(d.maxRounds, 10) || DEBATE_ROUNDS_DEFAULT, 1, DEBATE_MAX_ROUNDS);
    const round = clamp(parseInt(d.round, 10) || 1, 1, maxRounds);
    const st = Array.isArray(d.statements) ? d.statements.map(function (s) {
      if (!s || typeof s !== 'object') return null;
      return {
        round: clamp(parseInt(s.round, 10) || 1, 1, DEBATE_MAX_ROUNDS),
        nick: String(s.nick || '').slice(0, 16), text: clipTextKeep(s.text, 600), at: s.at || 0
      };
    }).filter(function (s) { return s && s.nick; }).slice(-80) : [];
    const roles = Array.isArray(d.roles) ? d.roles.map(function (r) {
      if (!r) return null;
      if (typeof r === 'string') return { name: r.slice(0, 16), role: '' };
      return { name: String(r.name || '').slice(0, 16), role: clipTextKeep(r.role, 120) };
    }).filter(function (r) { return r && r.name; }).slice(0, 10) : [];
    return {
      id: String(d.id).slice(0, 40),
      topic: clipTextKeep(d.topic, 200),
      participants: normNameList(d.participants, 8),
      maxRounds: maxRounds,
      round: round,
      facilitator: String(d.facilitator || DEBATE_FACILITATOR_DEFAULT).slice(0, 16),
      status: d.status === 'done' ? 'done' : 'open',
      statements: st,
      roles: roles,
      conclusion: clipTextKeep(d.conclusion, 1200),
      at: d.at || 0,
      by: String(d.by || '').slice(0, 16),
      startedAt: d.startedAt || d.at || 0,
      doneAt: d.doneAt || 0
    };
  }
  function normRules(r) {
    const t = (r && r.time) || {};
    const e = (r && r.events) || {};
    return {
      time: {
        on: !!t.on,
        hhmm: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t.hhmm || '')) ? String(t.hhmm) : '09:00',
        targets: normTargets(t.targets),
        lastTriggered: String(t.lastTriggered || '').slice(0, 60)
      },
      events: {
        cafePost: !!e.cafePost,
        cafeTargets: normTargets(e.cafeTargets),
        urgentTask: !!e.urgentTask,
        taskTargets: normTargets(e.taskTargets),
        lastCafeAt: e.lastCafeAt || 0,
        lastUrgentAt: e.lastUrgentAt || 0
      },
      at: (r && r.at) || 0,
      by: String((r && r.by) || '').slice(0, 16)
    };
  }
  function normReviewsMap(v) {
    const out = {};
    if (!v || typeof v !== 'object') return out;
    const list = Array.isArray(v) ? v : Object.keys(v).map(function (k) {
      const x = v[k];
      return (x && typeof x === 'object') ? Object.assign({ id: x.msgId || k }, x) : null;
    });
    list.forEach(function (x) {
      if (!x) return;
      const id = String(x.msgId || x.id || '');
      if (!id) return;
      const who = {};
      const src = (x.reviewers && typeof x.reviewers === 'object') ? x.reviewers : {};
      Object.keys(src).forEach(function (n) {
        const w = src[n];
        const rec = (typeof w === 'string') ? { text: w } : w;
        if (!rec || !rec.text) return;
        who[n] = { text: clipTextKeep(rec.text, 900), at: rec.at || 0, by: String(rec.by || '').slice(0, 40) };
      });
      out[id] = { id: id, need: clamp(parseInt(x.need, 10) || REVIEW_NEED, 1, REVIEW_NEED), reviewers: who, at: x.at || 0 };
    });
    return out;
  }
  /* 여러 화면의 검수 기록을 글ID 단위로 합친다 */
  function mergeReviews(a, b) {
    const out = {};
    Object.keys(a || {}).forEach(function (k) { out[k] = a[k]; });
    Object.keys(b || {}).forEach(function (k) {
      const x = b[k], y = out[k];
      if (!y) { out[k] = x; return; }
      const who = Object.assign({}, y.reviewers || {}, x.reviewers || {});
      out[k] = { id: k, need: Math.max(y.need || 0, x.need || 0) || REVIEW_NEED, reviewers: who, at: Math.max(y.at || 0, x.at || 0) };
    });
    return out;
  }
  /* ───────────── 🔀 부분 갱신(path) 을 객체에 반영 ─────────────
     Firebase 스트림은 '/state/meetingRules/events' 처럼 잘린 경로로도 값을 보낸다.
     그때 통째로 새로 만들면 나머지 설정이 초기값으로 되돌아가므로, 들어온 경로만 덮어쓴다. */
  function mergeObj(base, data) {
    const out = JSON.parse(JSON.stringify(base || {}));
    if (data && typeof data === 'object') {
      Object.keys(data).forEach(function (k) {
        const v = data[k];
        if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
          out[k] = mergeObj(out[k], v);
        } else out[k] = v;
      });
    }
    return out;
  }
  function deepSetCopy(base, seg, data) {
    const out = JSON.parse(JSON.stringify(base || {}));
    let node = out;
    for (let i = 0; i < seg.length - 1; i++) {
      const k = seg[i];
      if (!node[k] || typeof node[k] !== 'object' || Array.isArray(node[k])) node[k] = {};
      node = node[k];
    }
    const last = seg[seg.length - 1];
    if (last) node[last] = (data === undefined) ? null : data;
    return out;
  }
  function pathMerge(base, seg, data) {
    return seg.length ? deepSetCopy(base, seg, data) : mergeObj(base, data);
  }

  function unionBy(a, b, verKey) {
    const m = new Map();
    a.forEach((x) => m.set(x.id, x));
    b.forEach((x) => {
      const prev = m.get(x.id);
      if (!prev || (x[verKey] || 0) > (prev[verKey] || 0)) m.set(x.id, x);
    });
    return Array.from(m.values());
  }
  function mergeDoc(local, incoming) {
    const i = normalise(incoming);
    const l = normalise(local);
    const del = {
      pins: unionBy(l.del.pins, i.del.pins, 'at').slice(-200),
      tasks: unionBy(l.del.tasks, i.del.tasks, 'at').slice(-200),
      cafeBoard: unionBy(l.del.cafeBoard, i.del.cafeBoard, 'at').slice(-300),
      chat: unionBy(l.del.chat, i.del.chat, 'at').slice(-CHAT_DEL_MAX)
    };
    const pinDel = new Map(del.pins.map((x) => [x.id, x.at || 0]));
    const taskDel = new Map(del.tasks.map((x) => [x.id, x.at || 0]));
    const cafeDel = new Map(del.cafeBoard.map((x) => [x.id, x.at || 0]));
    const chatDel = new Set(del.chat.map((x) => x.id));
    const pins = unionBy(l.pins, i.pins, 'at')
      .filter((p) => !(pinDel.has(p.id) && pinDel.get(p.id) >= (p.at || 0)))
      .sort((a, b) => (a.at || 0) - (b.at || 0));
    const tasks = unionBy(l.tasks, i.tasks, 'updatedAt')
      .filter((t) => !(taskDel.has(t.id) && taskDel.get(t.id) >= (t.updatedAt || 0)));
    const cafe = unionBy(l.cafe, i.cafe, 'updatedAt')
      .filter((c) => !(cafeDel.has(c.id) && cafeDel.get(c.id) >= (c.updatedAt || 0)))
      .sort((a, b) => (b.at || 0) - (a.at || 0));
    const rosterMerged = dedupeNick(unionBy(l.roster, i.roster, 'lastAt'), 'lastAt')
      .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0)).slice(0, ROSTER_MAX);
    return {
      v: 1,
      chat: unionBy(l.chat, i.chat, 'rev')
        .filter((m) => !chatDel.has(m.id))
        .sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-CHAT_MAX),
      pins: pins,
      tasks: tasks,
      cafe: cafe.slice(0, CAFE_KEEP),
      roster: rosterMerged,
      del: del,
      notice: pickLatest(l.notice, i.notice),
      lock: pickLatest(l.lock, i.lock),
      acks: mergeAckMaps(l.acks, i.acks),
      /* 🤝 교차 검수 기록은 글ID 단위로 검수자별 병합, 나머지는 최신 설정을 쓴다 */
      reviews: mergeReviews(l.reviews, i.reviews),
      reviewers: pickLatest(l.reviewers, i.reviewers) || normReviewers(null),
      debate: pickLatest(l.debate, i.debate),
      rules: pickLatest(l.rules, i.rules) || normRules(null),
      ts: Math.max(l.ts || 0, i.ts || 0)
    };
  }
  /* ✅ 확인 기록 병합 — 글·안건 ID → 닉네임키별로 더 나중 기록을 쓴다 */
  function mergeAckMaps(a, b) {
    const out = {};
    const put = function (tid, rec) {
      if (!tid || !rec || typeof rec !== 'object') return;
      out[tid] = out[tid] || {};
      Object.keys(rec).forEach(function (k) {
        const one = rec[k];
        if (!one) return;
        const prev = out[tid][k];
        if (!prev || (one.at || 0) >= (prev.at || 0)) out[tid][k] = one;
      });
    };
    [a || {}, b || {}].forEach(function (src) {
      Object.keys(src).forEach(function (tid) { put(tid, src[tid]); });
    });
    return out;
  }
  /* 공지·잠금은 "더 나중 것"을 쓴다. 둘 다 없으면 null */
  function pickLatest(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return (b.at || 0) >= (a.at || 0) ? b : a;
  }
  function saveLocal() { store(LS_STATE, JSON.stringify(doc)); }

  /* ───────────── 실시간 계층: MQTT ───────────── */
  const net = {
    mode: 'mqtt',
    status: 'connecting',
    broker: '',
    mqtt: null,
    mqttTimer: null,
    fails: 0,
    brokerPos: 0,
    everOnline: false,
    lastStateFromNet: 0
  };
  let statePublishTimer = null;
  let lastStateJSON = '';
  let lastSyncAt = 0;          // 마지막으로 서버 상태를 받은 시각 — 회의실 상단 '동기화' 표시

  function paintSyncNote() {
    const el = $('#syncNote');
    if (!el) return;
    if (!lastSyncAt) { el.hidden = true; return; }
    el.hidden = false;
    const txt = '동기화 ' + nowStr(lastSyncAt) + ' · ' + agoStr(lastSyncAt);
    if (el.textContent !== txt) el.textContent = txt;
    el.title = '서버에서 마지막으로 받은 시각 ' + new Date(lastSyncAt).toLocaleString('ko-KR');
  }
  function markSync() { lastSyncAt = Date.now(); paintSyncNote(); }

  function setStatus(state, text) {
    net.status = state;
    const b = $('#connBadge');
    if (b) b.dataset.state = state;
    const t = $('#connText');
    if (t) t.textContent = text;
  }

  function connectMqtt() {
    clearTimeout(net.mqttTimer);
    if (typeof mqtt === 'undefined') { setStatus('offline', '오프라인 (로컬 저장)'); return; }
    if (net.mqtt) { try { net.mqtt.end(true); } catch (e) { /* */ } net.mqtt = null; }
    const b = BROKERS[net.brokerPos % BROKERS.length];
    setStatus(net.everOnline ? 'connecting' : 'connecting', '연결 중… (' + b.label + ')');
    let c;
    try {
      c = mqtt.connect(b.url, {
        clientId: 'pjo_' + clientId + '_' + Math.random().toString(36).slice(2, 6),
        clean: true, keepalive: 25, connectTimeout: 8000, reconnectPeriod: 0, protocolVersion: 4
      });
    } catch (e) { scheduleMqtt(1800); return; }
    net.mqtt = c;

    const guard = setTimeout(function () {
      if (net.mqtt !== c) return;
      net.fails++;
      if (net.fails >= 2) { net.fails = 0; net.brokerPos++; }
      try { c.end(true); } catch (e) { /* */ }
      net.mqtt = null;
      scheduleMqtt(1200);
    }, 9500);

    c.on('connect', function () {
      if (net.mqtt !== c) return;
      clearTimeout(guard);
      net.fails = 0; net.everOnline = true; net.broker = b.label;
      setStatus('online', '실시간 연결됨 · ' + b.label);
      c.subscribe(T_STATE, { qos: 0 });
      c.subscribe(T_USERS + '/+', { qos: 0 });
      c.subscribe(T_SYNC, { qos: 0 });
      publishPresence(true);
      scheduleInitialSync();
      setTimeout(requestSync, 900);
      setTimeout(function () { if (!gotInitialState) requestSync(); }, 3200);
      renderPeople(); renderStatusLine();
    });
    c.on('message', onMqttMessage);
    c.on('error', function () { /* close가 이어서 처리 */ });
    c.on('close', function () {
      if (net.mqtt !== c) return;
      net.mqtt = null;
      net.fails++;
      if (net.fails >= 2) { net.fails = 0; net.brokerPos++; }
      setStatus(net.everOnline ? 'offline' : 'connecting', net.everOnline ? '재연결 중…' : '연결 중…');
      scheduleMqtt(1500);
    });
  }
  function scheduleInitialSync() {
    gotInitialState = false;
    clearTimeout(net.syncTimer);
    net.syncTimer = setTimeout(function () {
      if (gotInitialState) return;
      if (net.mode !== 'mqtt') return;   // Firebase는 서버가 정답 — 내려받기만 한다
      if (doc.chat.length || doc.pins.length || doc.tasks.length) publishState(0);
    }, 1600);
  }
  function requestSync() {
    if (net.mode === 'mqtt') mqttPublish(T_SYNC, { from: clientId, at: Date.now() }, false);
  }
  let gotInitialState = false;
  function scheduleMqtt(delay) {
    clearTimeout(net.mqttTimer);
    net.mqttTimer = setTimeout(connectMqtt, delay);
  }
  function mqttPublish(topic, payload, retain) {
    if (net.mode !== 'mqtt' || !net.mqtt || !net.mqtt.connected) return false;
    try { net.mqtt.publish(topic, JSON.stringify(payload), { qos: 0, retain: !!retain }); return true; } catch (e) { return false; }
  }

  function onMqttMessage(topic, payload) {
    let data;
    try { data = JSON.parse(payload.toString()); } catch (e) { return; }
    if (!data || typeof data !== 'object') return;
    if (topic === T_STATE) {
      gotInitialState = true;
      net.lastStateFromNet = Date.now();
      applyIncomingState(data);
    } else if (topic === T_SYNC) {
      if (data.from && data.from !== clientId) {
        setTimeout(function () { publishState(0, true); }, 200 + Math.random() * 400);
      }
    } else if (topic.indexOf(T_USERS + '/') === 0) {
      const id = topic.slice((T_USERS + '/').length);
      if (!id || id === clientId) return;
      if (payload.length === 0) { roster.delete(id); renderChars(); renderPeople(); scheduleRosterSync(); }
      else {
        const prev = roster.get(id);
        if (!prev || (data.at || 0) >= (prev.at || 0)) {
          roster.set(id, data); touchRoster(data);
          renderChars(); renderPeople(); renderStatusLine();
        }
      }
    }
  }

  /* ───────────── 실시간 계층: Firebase (기본) ───────────── */
  function storedMode() {
    const m = String(store(MODE_KEY) || '').trim().toLowerCase();
    return (m === 'firebase' || m === 'mqtt') ? m : '';
  }
  function customFbUrl() { return (store(FB_URL_KEY) || '').trim().replace(/\/+$/, ''); }
  /* 우선순위: MQTT 선택 → 공용 브로커 / 내 Firebase URL → 그 DB / 아무 설정 없음 → 기본 Firebase */
  const fb = {
    url: storedMode() === 'mqtt' ? '' : (customFbUrl() || DEFAULT_FB_URL),
    isDefault: false,
    esState: null, esUsers: null, pushTimer: null, online: false
  };
  fb.isDefault = !!fb.url && fb.url === DEFAULT_FB_URL;    // 기본 DB로 붙는 중인지

  function fbBase() { return fb.url.replace(/\/+$/, '') + '/pickleOffice/' + ROOM; }
  function startFirebase() {
    net.mode = 'firebase';
    setStatus('connecting', 'Firebase 연결 중…');
    subscribeFbState();
    subscribeFbUsers();
    publishPresence(true);
    scheduleInitialSync();
    setInterval(function () { if (net.mode === 'firebase') publishPresence(false); }, 5000);
  }
  function fbListen(path, onPut, onPatch) {
    try {
      const es = new EventSource(path);
      es.addEventListener('put', function (ev) {
        fb.online = true; setStatus('online', '실시간 연결됨 · Firebase');
        markSync();
        try { const d = JSON.parse(ev.data); onPut(d.path || '/', d.data); } catch (e) { /* */ }
      });
      if (onPatch) es.addEventListener('patch', function (ev) {
        markSync();
        try { const d = JSON.parse(ev.data); onPatch(d.path || '/', d.data); } catch (e) { /* */ }
      });
      es.addEventListener('keep-alive', function () { /* */ });
      es.onopen = function () { fb.online = true; setStatus('online', '실시간 연결됨 · Firebase'); markSync(); };
      es.onerror = function () { fb.online = false; setStatus('offline', 'Firebase 재연결 중…'); };
      return es;
    } catch (e) { setStatus('offline', 'Firebase 연결 실패'); return null; }
  }
  function subscribeFbState() {
    if (fb.esState) fb.esState.close();
    fb.esState = fbListen(fbBase() + '/state.json', function (path, data) {
      const seg = String(path || '/').split('/').filter(Boolean);
      if (seg.length === 0) {
        if (!data) return;                 // 빈 방
        gotInitialState = true;
        applyIncomingState(fromDb(data), true);
        return;
      }
      applyDbDelta(seg, data);
    }, function (path, patch) {
      applyDbPatch(String(path || '/').split('/').filter(Boolean), patch);
    });
  }

  /* ───────────── DB 모양 → 문서 모양 ─────────────
     · chat / pins / tasks : 구버전 피클이 쓰는 배열 (그대로 읽어 합침)
     · chatMap / pinsMap / tasksMap : 새 피클이 한 건씩 원자적으로 쓰는 자리
     · rosterMap : 닉네임 단위 최근 접속 기록
     · del.<종류>.<id> : 지운 글·안건·일감 표시
     · notice / lock : 📌 공지 · 🔒 방 비밀번호 */
  function mapVals(o) {
    const out = [];
    if (!o || typeof o !== 'object') return out;
    if (Array.isArray(o)) {
      o.forEach(function (v) { if (v && typeof v === 'object') out.push(v); });
      return out;
    }
    Object.keys(o).forEach(function (k) {
      const v = o[k];
      if (!v || typeof v !== 'object' || Array.isArray(v)) return;
      out.push(Object.assign({ id: v.id || k }, v));
    });
    return out;
  }
  function fromDb(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return normalise({});
    const d = (raw.del && typeof raw.del === 'object') ? raw.del : {};
    const rosterAll = unionBy(mapVals(raw.roster), mapVals(raw.rosterMap), 'lastAt');
    /* 1시간 넘은 rosterMap 키는 화면에서 사라질 뿐 아니라 DB에서도 정리 대상으로 모아 둔다 */
    const t = Date.now();
    rosterAll.forEach(function (r) {
      if (r && r.key && t - (r.lastAt || 0) > STALE_KEEP_MS && staleRosterKeys.indexOf(r.key) < 0) {
        staleRosterKeys.push(r.key);
      }
    });
    if (staleRosterKeys.length > 200) staleRosterKeys = staleRosterKeys.slice(-200);
    return normalise({
      chat: unionBy(mapVals(raw.chat), mapVals(raw.chatMap), 'rev'),
      pins: unionBy(mapVals(raw.pins), mapVals(raw.pinsMap), 'at'),
      tasks: unionBy(mapVals(raw.tasks), mapVals(raw.tasksMap), 'updatedAt'),
      cafe: unionBy(mapVals(raw.cafeBoard), mapVals(raw.cafeBoardMap), 'updatedAt'),
      roster: rosterAll,
      del: { chat: mapVals(d.chat), pins: mapVals(d.pins), tasks: mapVals(d.tasks), cafeBoard: mapVals(d.cafeBoard) },
      notice: raw.notice, lock: raw.lock, ts: raw.ts || 0,
      acks: raw.ackMap,
      /* 🤝 AI 협업 자동화 */
      reviews: raw.reviewsMap,
      reviewers: (raw.settings && raw.settings.reviewers) || null,
      debate: raw.debate || null,
      rules: raw.meetingRules || null
    });
  }
  let staleRosterKeys = [];

  /* ───────────── 개별 경로 원자 쓰기 ─────────────
     실패를 숨기면 "보낸 것처럼 보이는데 서버엔 없는" 상태가 된다. 응답 코드를 확인해
     실패하면 화면에 알린다(같은 오류는 10초에 한 번만). */
  function fbUrl(p) { return fb.url.replace(/\/+$/, '') + '/pickleOffice/' + ROOM + p; }
  let dbWarnAt = 0;
  function dbWriteFail(method, p, detail) {
    const log = (window.__pjoDbg = window.__pjoDbg || []);
    log.push({ m: method, p: p, d: String(detail), t: Date.now() });
    if (log.length > 50) log.shift();
    if (Date.now() - dbWarnAt < 10000) return;
    dbWarnAt = Date.now();
    toast('⚠️ 서버 저장 실패 (' + detail + ') — 연결을 확인해 주세요', 5000);
  }
  function fbWrite(method, p, body) {
    if (net.mode !== 'firebase' || !fb.url) return;
    let opts;
    try {
      opts = body === undefined
        ? { method: method }
        : { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
      fetch(fbUrl(p), opts).then(function (res) {
        if (!res.ok) dbWriteFail(method, p, res.status);
      }).catch(function (err) { dbWriteFail(method, p, (err && err.message) || 'network'); });
    } catch (e) { dbWriteFail(method, p, 'exception'); }
  }
  function fbWriteAsync(method, p, body) {
    if (net.mode !== 'firebase' || !fb.url) return Promise.reject(new Error('DB 미연결 (MQTT 모드)'));
    let opts;
    try {
      opts = body === undefined
        ? { method: method }
        : { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    } catch (e) { return Promise.reject(e); }
    return fetch(fbUrl(p), opts).then(function (res) {
      if (!res.ok) { dbWriteFail(method, p, res.status); throw new Error('HTTP ' + res.status); }
      return true;
    }, function (err) {
      dbWriteFail(method, p, (err && err.message) || 'network');
      throw err;
    });
  }
  function fbGet(p) {
    if (net.mode !== 'firebase' || !fb.url) return Promise.reject(new Error('DB 미연결 (MQTT 모드)'));
    return fetch(fbUrl(p), { headers: { Accept: 'application/json' } }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }
  function fbPutPath(p, val) { fbWrite('PUT', p, val); }
  function fbPatchPath(p, obj) { fbWrite('PATCH', p, obj); }
  function fbDelPath(p) { fbWrite('DELETE', p); }
  function dbChatPut(m) {
    if (!m || !m.id) return;
    fbPutPath('/state/chatMap/' + encodeURIComponent(m.id) + '.json', m);
  }
  function dbChatDrop(ids) {
    if (!ids || !ids.length) return;
    const patch = {};
    ids.forEach(function (id) { patch[String(id)] = null; });
    fbPatchPath('/state/chatMap.json', patch);
  }
  function dbPinPut(p) { if (p && p.id) fbPutPath('/state/pinsMap/' + encodeURIComponent(p.id) + '.json', p); }
  function dbTaskPut(t) { if (t && t.id) fbPutPath('/state/tasksMap/' + encodeURIComponent(t.id) + '.json', t); }
  function dbCafePut(c) { if (c && c.id) fbPutPath('/state/cafeBoardMap/' + encodeURIComponent(c.id) + '.json', c); }
  /* 지운 항목 표시를 한 건씩(또는 PATCH 한 번에) 남긴다 — 다른 화면에서 되살아나지 않게 */
  function dbTombstone(kind, ids, at) {
    if (!ids || !ids.length) return;
    const t = at || Date.now();
    if (ids.length === 1) {
      fbPutPath('/state/del/' + kind + '/' + encodeURIComponent(ids[0]) + '.json', { id: String(ids[0]), at: t });
      return;
    }
    const patch = {};
    ids.forEach(function (id) { patch[String(id)] = { id: String(id), at: t }; });
    fbPatchPath('/state/del/' + kind + '.json', patch);
  }
  function dbDelItem(coll, id) {
    const map = { chat: 'chatMap', pins: 'pinsMap', tasks: 'tasksMap', cafeBoard: 'cafeBoardMap' }[coll];
    if (map && id) fbDelPath('/state/' + map + '/' + encodeURIComponent(id) + '.json');
  }

  /* ───────────── 🗄️ 비우기 전 보관(state/archive) ─────────────
     회의실 글을 지우기 전에 서버 보관함에 먼저 올리고, 올라간 것을 확인한 뒤에만 지운다.
     사진·파일 원본(base64)은 보관함을 무겁게 하므로 빼고, 개수·이름만 함께 남긴다. */
  function archiveLite(m) {
    const out = {
      id: m.id, nick: m.nick || '', by: m.by || '', at: m.at || 0, kind: m.kind || '',
      text: clipTextKeep(m.text || '', 4000)
    };
    if (m.reply && m.reply.text) out.reply = { nick: m.reply.nick || '', text: clipText(m.reply.text, 200) };
    const pics = msgImages(m);
    if (pics.length) out.picCount = pics.length;
    const files = msgFiles(m);
    if (files.length) out.files = files.map(function (f) { return { name: f.name, size: f.size || 0, mime: f.mime || '' }; });
    return out;
  }
  /* 보관함에 올리고 count 를 되읽어 실제 저장을 확인한다 (실패하면 예외) */
  async function archiveChat(reason, msgs) {
    const list = (msgs || []).filter(Boolean);
    if (!list.length) return { id: '', count: 0 };
    if (net.mode !== 'firebase' || !fb.url) throw new Error('Firebase 미연결 — 보관할 수 없습니다');
    const t = Date.now();
    const id = 'ar' + t.toString(36) + Math.random().toString(36).slice(2, 6);
    const payload = {
      v: 1, id: id, at: t, by: (me && me.name) || '', room: ROOM, reason: String(reason || 'purge'),
      count: list.length,
      messages: list.map(archiveLite).sort(function (a, b) { return (a.at || 0) - (b.at || 0); })
    };
    const path = '/state/archive/chat/' + id;
    await fbWriteAsync('PUT', path + '.json', payload);
    const got = await fbGet(path + '/count.json');
    if (Number(got) !== list.length) throw new Error('보관 확인 불일치 (' + got + '/' + list.length + ')');
    return { id: id, count: list.length, path: 'state/archive/chat/' + id };
  }
  /* 📌 비우기 직전 — 공지·고정 결정이 글과 함께 사라지지 않게 안건 목록에 사본을 남긴다 */
  function preservePinnedOnPurge(goneIds) {
    const n = doc.notice;
    if (!n || !n.text) return 0;
    if (n.kept) return 0;   // 이미 안건에 보존해 둔 공지 — 같은 사본을 또 만들지 않는다
    if (n.msgId && !goneIds.has(String(n.msgId))) return 0;
    let saved = 0;
    /* 같은 공지는 몇 번을 비워도 사본이 하나만 남도록 공지 id 로 고정한다 */
    const pid = 'pk_' + String(n.id || n.msgId || 'notice');
    if (!(doc.pins || []).some(function (p) { return p && p.id === pid; })) {
      const p = {
        id: pid, text: clipTextKeep(n.text, 300) + ' (비우기 보관 · ' + nowStr(n.at) + ')',
        nick: n.nick || '피클', by: n.by || '', at: Date.now(), kept: true
      };
      doc.pins.push(p);
      dbPinPut(p);
      saved++;
    }
    /* 공지 배너는 글을 지워도 문구로 남긴다 — msgId 를 떼어 '지워진 글 공지'로 풀리지 않게 */
    if (n.msgId) {
      n.msgId = '';
      n.kept = true;
      n.keptAt = Date.now();
      doc.notice = n;
      if (net.mode === 'firebase') fbPutPath('/state/notice.json', n);
    }
    return saved;
  }

  /* ───────────── 들어온 델타 반영 ───────────── */
  function delIdSet() {
    const s = new Set();
    const list = (doc.del && doc.del.chat) || [];
    list.forEach(function (x) { if (x && x.id) s.add(String(x.id)); });
    return s;
  }
  function addTombstone(kind, id, at) {
    if (!id || !kind) return;
    const key = String(id);
    doc.del = doc.del || { pins: [], tasks: [], chat: [], cafeBoard: [] };
    if (!Array.isArray(doc.del[kind])) doc.del[kind] = [];
    const list = doc.del[kind];
    const i = list.findIndex(function (x) { return x && x.id === key; });
    const rec = { id: key, at: at || Date.now() };
    if (i >= 0) list[i] = rec; else list.push(rec);
    const keep = kind === 'chat' ? CHAT_DEL_MAX : (kind === 'cafeBoard' ? 300 : 200);
    doc.del[kind] = list.slice(-keep);
    if (kind === 'chat') doc.chat = doc.chat.filter(function (m) { return m.id !== key; });
    if (kind === 'pins') doc.pins = doc.pins.filter(function (p) { return p.id !== key; });
    if (kind === 'tasks') doc.tasks = doc.tasks.filter(function (t) { return t.id !== key; });
    if (kind === 'cafeBoard') doc.cafe = doc.cafe.filter(function (c) { return c.id !== key; });
  }
  function upsertColl(coll, item, verKey, sortKey) {
    if (!item || !item.id) return;
    const arr = doc[coll];
    const i = arr.findIndex(function (x) { return x.id === item.id; });
    if (i >= 0) {
      if (verKey && (item[verKey] || 0) < (arr[i][verKey] || 0)) return false;
      const merged = Object.assign({}, arr[i], item);
      if (JSON.stringify(merged) === JSON.stringify(arr[i])) return false;
      arr[i] = merged;
    } else arr.push(item);
    if (sortKey) arr.sort(function (a, b) { return (a[sortKey] || 0) - (b[sortKey] || 0); });
    if (coll === 'chat' && arr.length > CHAT_MAX) doc.chat = arr.slice(-CHAT_MAX);
    return true;
  }
  function applyDbDelta(seg, data) {
    const a = seg[0], b = seg[1], c = seg[2];
    if (!a) return;
    /* 화면을 통째로 다시 그리면 읽던 글이 접히거나 선택이 풀린다.
       들어온 경로에 따라 다시 그릴 부분만 고른다. */
    let board = false;     // 회의실·작업실
    let people = false;    // 오피스 맵·접속자
    let lock = false;
    if (a === 'chatMap') {
      if (!b) return;
      if (!data || typeof data !== 'object') {
        const before = doc.chat.length;
        doc.chat = doc.chat.filter(function (m) { return m.id !== b; });
        board = doc.chat.length !== before;
      } else if (delIdSet().has(b)) return;   // 지운 글은 되살리지 않는다
      else {
        const m = Object.assign({ id: b }, data);
        board = upsertColl('chat', m, 'rev', 'at');
        seenChat.add(String(m.id));
      }
    } else if (a === 'pinsMap' || a === 'tasksMap' || a === 'cafeBoardMap') {
      const coll = a === 'pinsMap' ? 'pins' : (a === 'tasksMap' ? 'tasks' : 'cafe');
      if (!b) return;
      if (!data || typeof data !== 'object') {
        const before = doc[coll].length;
        doc[coll] = doc[coll].filter(function (x) { return x.id !== b; });
        board = doc[coll].length !== before;
      } else {
        const delKey = a === 'cafeBoardMap' ? 'cafeBoard' : coll;
        const gone = (doc.del && doc.del[delKey] ? doc.del[delKey] : []).some(function (x) { return x && x.id === b; });
        if (!gone) {
          const item = a === 'cafeBoardMap'
            ? normCafeItem(Object.assign({ id: b }, data))
            : (a === 'tasksMap' ? normTask(Object.assign({ id: b }, data)) : Object.assign({ id: b }, data));
          if (item) board = upsertColl(coll, item, a === 'pinsMap' ? 'at' : 'updatedAt', a === 'pinsMap' ? 'at' : null);
        }
      }
    } else if (a === 'rosterMap') {
      if (!b) return;
      if (!data || typeof data !== 'object') {
        const rec = (doc.roster || []).find(function (r) { return r && r.key === b; });
        if (rec) doc.roster = doc.roster.filter(function (r) { return r !== rec; });
      } else {
        const rec = Object.assign({ key: b }, data);
        if (rec.id) { roster.set(rec.id, rec); touchRoster(rec); }
      }
      people = true;
    } else if (a === 'del') {
      if (b && c) addTombstone(b, c, data && data.at);
      else if (b && data && typeof data === 'object') {
        Object.keys(data).forEach(function (id) { addTombstone(b, id, data[id] && data[id].at); });
      }
      board = true;
    } else if (a === 'chat' || a === 'pins' || a === 'tasks' || a === 'cafeBoard' || a === 'roster') {
      /* 구버전 피클이 배열 전체를 다시 쓴 경우 — 있는 항목만 합치고 지우지는 않는다 */
      const coll = a === 'cafeBoard' ? 'cafe' : a;
      if (Array.isArray(data)) {
        const gone = new Set(((doc.del && doc.del[a]) || []).map(function (x) { return x && x.id; }));
        data.forEach(function (v) {
          if (!v || typeof v !== 'object' || !v.id) return;
          if (a === 'roster') { roster.set(v.id, v); touchRoster(v); people = true; return; }
          if (gone.has(String(v.id))) return;
          const verKey = coll === 'chat' ? 'rev' : ((coll === 'tasks' || coll === 'cafe') ? 'updatedAt' : 'at');
          const sortKey = coll === 'pins' ? 'at' : (coll === 'chat' ? 'at' : null);
          const item = coll === 'cafe' ? normCafeItem(Object.assign({ id: v.id }, v))
            : (coll === 'tasks' ? normTask(v) : v);
          if (item && upsertColl(coll, item, verKey, sortKey)) board = true;
        });
      }
    } else if (a === 'notice') {
      const before = JSON.stringify(doc.notice);
      doc.notice = normNotice(data);
      board = before !== JSON.stringify(doc.notice);
    } else if (a === 'reviewsMap') {
      /* 🔍 초안 1건의 검수 기록 — 검수자 한 명단 원자적으로 쓰인다 */
      if (!b) return;
      doc.reviews = doc.reviews || {};
      const cur = doc.reviews[b] || { id: b, need: REVIEW_NEED, reviewers: {}, at: 0 };
      if (!data || typeof data !== 'object') {
        if (!seg[2]) delete doc.reviews[b];
        else if (seg[2] === 'reviewers' && seg[3]) delete cur.reviewers[seg[3]];
        board = true;
      } else if (seg[2] === 'reviewers' && seg[3]) {
        if (data.text) {
          cur.reviewers[seg[3]] = { text: clipTextKeep(data.text, 900), at: data.at || 0, by: String(data.by || '') };
          cur.at = Math.max(cur.at || 0, data.at || 0);
        }
        doc.reviews[b] = cur;
        board = true;
      } else if (seg[2] === 'reviewers') {
        Object.keys(data).forEach(function (n) {
          const w = data[n];
          if (w && w.text) cur.reviewers[n] = { text: clipTextKeep(w.text, 900), at: w.at || 0, by: String(w.by || '') };
        });
        doc.reviews[b] = cur;
        board = true;
      } else {
        const one = {}; one[b] = data;
        const merged = normReviewsMap(one)[b];
        if (merged) doc.reviews[b] = merged;
        board = true;
      }
    } else if (a === 'ackMap') {
      /* ✅ 확인 체크 — 글·안건 ID 아래 닉네임키 한 칸씩 들어온다 (본문은 건드리지 않는다) */
      if (!b) return;
      const tid = keyDecode(b);
      doc.acks = doc.acks || {};
      if (seg.length <= 2) {
        if (!data || typeof data !== 'object') delete doc.acks[tid];
        else {
          const one = {};
          Object.keys(data).slice(0, ACK_PER_TARGET).forEach(function (k) {
            const x = normAckOne(data[k], k);
            if (x) one[k] = x;
          });
          if (Object.keys(one).length) doc.acks[tid] = one; else delete doc.acks[tid];
        }
      } else if (seg[2]) {
        const k = keyDecode(seg[2]);
        const cur = doc.acks[tid] || {};
        const one = (!data || typeof data !== 'object') ? null : normAckOne(data, k);
        if (one) { cur[k] = one; doc.acks[tid] = cur; }
        else { delete cur[k]; if (!Object.keys(cur).length) delete doc.acks[tid]; }
      }
      saveLocal();
      renderPins();
      repaintChatKeepScroll();
      return;
    } else if (a === 'settings') {
      if (b !== 'reviewers') return;
      if (seg.length <= 2) doc.reviewers = normReviewers(data);
      else doc.reviewers = normReviewers(deepSetCopy(doc.reviewers, seg.slice(2), data));
      board = true;
    } else if (a === 'debate') {
      doc.debate = seg.length > 1
        ? normDebate(pathMerge(doc.debate, seg.slice(1), data))
        : normDebate(data && typeof data === 'object' ? data : null);
      board = true;
    } else if (a === 'meetingRules') {
      doc.rules = seg.length > 1
        ? normRules(pathMerge(doc.rules, seg.slice(1), data))
        : normRules(data && typeof data === 'object' ? data : null);
      board = true;
    } else if (a === 'lock') {
      doc.lock = normLock(data);
      lock = true;
    } else {
      return;
    }
    if (board || people || lock) saveLocal();
    if (board) { detectChat(); detectPins(); renderAll(); }
    if (people) { renderChars(); renderPeople(); }
    if (lock) renderLockUi();
    if (board) renderNotice();
  }
  function applyDbPatch(seg, data) {
    if (!data || typeof data !== 'object') return;
    const a = seg[0];
    if (!a) {
      Object.keys(data).forEach(function (k) {
        const v = data[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) applyDbPatch([k], v);
        else applyDbDelta([k], v);
      });
      return;
    }
    if (a === 'chatMap' || a === 'pinsMap' || a === 'tasksMap' || a === 'cafeBoardMap' || a === 'rosterMap' || a === 'reviewsMap') {
      Object.keys(data).forEach(function (id) { applyDbDelta([a, id], data[id] === undefined ? null : data[id]); });
      return;
    }
    if (a === 'settings') {
      if (seg.length === 1) {
        Object.keys(data).forEach(function (k) { applyDbDelta(['settings', k], data[k] === undefined ? null : data[k]); });
        return;
      }
      applyDbDelta(seg, data);
      return;
    }
    if (a === 'del') {
      const kind = seg[1];
      if (!kind) {
        Object.keys(data).forEach(function (k) { applyDbPatch(['del', k], data[k]); });
        return;
      }
      Object.keys(data).forEach(function (id) { addTombstone(kind, id, data[id] && data[id].at); });
      detectChat(); detectPins(); saveLocal(); renderAll(); renderChars(); renderPeople();
      return;
    }
    if (a === 'notice' || a === 'lock') { applyDbDelta([a], data); return; }
    applyDbDelta(seg, data);
  }
  function subscribeFbUsers() {
    if (fb.esUsers) fb.esUsers.close();
    /* Firebase 스트림은 전체 스냅샷(path '/')과 한 사람 단위 갱신(path '/<id>')을 모두 put 으로 보낸다.
       한 사람 갱신을 전체 목록으로 착각하면 접속자 목록이 지워지므로 path 별로 나눠 처리한다. */
    fb.esUsers = fbListen(fbBase() + '/users.json', function (path, data) {
      const seg = String(path || '/').split('/').filter(Boolean);
      if (seg.length === 0) {
        const next = new Map();
        if (data && typeof data === 'object') {
          Object.keys(data).forEach(function (id) {
            if (id === clientId) return;
            const p = data[id];
            if (p && p.at) next.set(id, p);
          });
        }
        roster.clear();
        next.forEach(function (v, k) { roster.set(k, v); touchRoster(v); });
        /* 전체 스냅샷이 오면 내 기록이 빠지므로 다시 넣는다 — 내 캐릭터가 잠깐 '자리비움'으로 깜빡이던 문제 */
        if (me) roster.set(clientId, myPresence());
      } else if (seg.length === 1) {
        const id = seg[0];
        if (id === clientId) return;
        if (!data) { roster.delete(id); }
        else if (data.at) {
          const prev = roster.get(id);
          if (!prev || (data.at || 0) >= (prev.at || 0)) { roster.set(id, data); touchRoster(data); }
        }
      } else return;
      renderChars(); renderPeople(); renderStatusLine();
    });
  }
  function fbPut(path, val) {
    if (net.mode !== 'firebase' || !fb.url) return;
    try {
      fetch(fb.url.replace(/\/+$/, '') + path, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(val)
      }).catch(function () { /* */ });
    } catch (e) { /* */ }
  }

  /* ───────────── 상태 발행 (MQTT 전용 · Firebase는 개별 경로 쓰기) ───────────── */
  function applyIncomingState(incoming, isSnapshot) {
    const before = JSON.stringify(doc);
    const rBefore = rosterSig(doc);
    const ni = normalise(incoming);
    const merged = mergeDoc(doc, incoming);
    doc = merged;
    /* 전체 스냅샷은 그 시점의 DB 상태가 정답 — 공지·잠금은 덮어쓴다 */
    if (isSnapshot) { doc.notice = ni.notice; doc.lock = ni.lock; }
    detectChat(); detectPins();
    const sig = (d) => JSON.stringify({
      chat: d.chat.map((m) => [m.id, m.at, m.rev || 0]), pins: d.pins.map((m) => [m.id, m.at]),
      dc: d.del.chat.map((m) => [m.id, m.at || 0]),
      tasks: d.tasks.map((m) => [m.id, m.updatedAt, m.assignee || '']),
      cafe: d.cafe.map((m) => [m.id, m.updatedAt || 0]),
      dp: d.del.pins.map((m) => [m.id, m.at]), dt: d.del.tasks.map((m) => [m.id, m.at]),
      dcf: (d.del.cafeBoard || []).map((m) => [m.id, m.at]),
      nt: d.notice ? d.notice.at : 0, lk: d.lock ? d.lock.at : 0
    });
    const mergedJSON = sig(merged);
    const incomingJSON = sig(ni);
    if (before !== JSON.stringify(merged)) { saveLocal(); renderAll(); }
    if (rBefore !== rosterSig(merged)) { renderChars(); renderPeople(); }
    renderNotice(); renderLockUi();
    if (net.mode === 'mqtt' && mergedJSON !== incomingJSON) publishState(500);
  }

  function publishState(delay, force) {
    clearTimeout(statePublishTimer);
    const go = function () {
      /* Firebase 모드에서는 state 전체를 PUT 하지 않는다(동시 입력 유실의 원인).
         글·안건·일감·명단은 각각 자기 경로에 원자적으로 쓰인다. */
      if (net.mode !== 'mqtt') return;
      doc.ts = Date.now();
      const payload = {
        v: 1, chat: doc.chat.slice(-CHAT_MAX), pins: doc.pins, tasks: doc.tasks, cafe: doc.cafe,
        roster: doc.roster || [],
        del: doc.del || { pins: [], tasks: [], chat: [], cafeBoard: [] }, notice: doc.notice || null, lock: doc.lock || null,
        acks: doc.acks || {},
        reviews: doc.reviews || {}, reviewers: doc.reviewers || null, debate: doc.debate || null, rules: doc.rules || null,
        ts: doc.ts, by: me ? me.name : ''
      };
      const j = JSON.stringify(payload);
      if (j === lastStateJSON && !force) return;
      if (net.mode === 'mqtt') {
        if (mqttPublish(T_STATE, payload, true)) lastStateJSON = j;
      } else if (net.mode === 'firebase') {
        lastStateJSON = j;
        fbPut('/pickleOffice/' + ROOM + '/state.json', payload);
      }
    };
    if (delay == null) delay = 120;
    if (delay === 0) go(); else statePublishTimer = setTimeout(go, delay);
  }

  function myPresence() {
    return {
      id: clientId,
      name: me.name,
      style: styleOf(me),
      consonant: me.consonant || '',
      color: me.color,
      exp: me.exp,
      x: me.x, y: me.y, area: me.area || areaOf(me.x, me.y),
      seat: me.seat || '',
      status: me.status || '',
      typing: isTyping(),
      at: Date.now()
    };
  }

  /* ───────────── 최근 다녀간 피클 명단(state.roster) ───────────── */
  let rosterPublishTimer = null;
  let rosterSavedAt = 0;
  function rosterSig(d) {
    return (d && d.roster ? d.roster : []).map(function (r) {
      return r.id + ':' + (r.lastAt || 0) + ':' + (r.name || '') + ':' + (r.status || '') + ':' + r.x + ',' + r.y;
    }).join('|');
  }
  function touchRoster(p) {
    if (!p || !p.id) return;
    const rec = {
      id: String(p.id), name: p.name || '피클', style: styleOf(p), consonant: p.consonant || '',
      color: p.color || '#7C5CFF', exp: p.exp || 'smile', ai: !!p.ai,
      x: typeof p.x === 'number' ? p.x : null, y: typeof p.y === 'number' ? p.y : null,
      area: p.area || (typeof p.x === 'number' ? areaOf(p.x, p.y) : ''),
      seat: p.seat || '',
      status: p.status || '', key: p.key || '', lastAt: p.lastAt || p.at || Date.now()
    };
    doc.roster = Array.isArray(doc.roster) ? doc.roster : [];
    /* 같은 닉네임이면 id가 달라도 같은 사람으로 합친다 */
    const i = doc.roster.findIndex(function (r) {
      return r && (r.id === rec.id || (nickKeyOf(r.name) && nickKeyOf(r.name) === nickKeyOf(rec.name)));
    });
    let isNew = false;
    if (i >= 0) {
      if ((doc.roster[i].lastAt || 0) > rec.lastAt) return;
      doc.roster[i] = Object.assign({}, doc.roster[i], rec);
    } else {
      doc.roster.push(rec);
      isNew = true;
    }
    doc.roster.sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); });
    if (doc.roster.length > ROSTER_MAX) doc.roster.length = ROSTER_MAX;
    if (Date.now() - rosterSavedAt > 15000) { rosterSavedAt = Date.now(); saveLocal(); }
    if (isNew) scheduleRosterSync();
  }
  /* 닉네임 키 — Firebase 키에 쓸 수 없는 문자(. # $ / [ ])만 바꾼다 */
  function rosterKeyFor(name) {
    const k = String(name == null ? '' : name).replace(/\s+/g, '').replace(/[.#$/\[\]]/g, '_').slice(0, 24);
    return k || clientId;
  }
  let myRosterKey = '';
  let rosterPushAt = 0;
  /* 내 접속 기록을 state/rosterMap/<닉네임> 에만 쓴다 (다른 피클 기록을 건드리지 않음) */
  function pushMyRoster(force) {
    if (net.mode !== 'firebase' || !me) return;
    const t = Date.now();
    if (!force && t - rosterPushAt < 20000) return;   // 20초에 한 번이면 'N분 전' 표시에 충분
    rosterPushAt = t;
    const key = rosterKeyFor(me.name);
    if (myRosterKey && myRosterKey !== key) {
      fbDelPath('/state/rosterMap/' + encodeURIComponent(myRosterKey) + '.json');
    }
    myRosterKey = key;
    const rec = {
      id: clientId, name: me.name, style: styleOf(me), consonant: me.consonant || '', color: me.color,
      exp: me.exp || 'smile', x: me.x, y: me.y, area: me.area || areaOf(me.x, me.y),
      seat: me.seat || '',
      status: me.status || '', ai: false, key: key, lastAt: t
    };
    fbPutPath('/state/rosterMap/' + encodeURIComponent(key) + '.json', rec);
  }
  function scheduleRosterSync() {
    clearTimeout(rosterPublishTimer);
    rosterPublishTimer = setTimeout(function () {
      if (net.mode === 'mqtt') publishState(0); else pushMyRoster(true);
    }, 1200);
  }
  function aiPresence() {
    return {
      id: aiId(), name: aiName(), style: AI_STYLE, color: AI_COLOR,
      exp: aiBusy ? 'focus' : 'smile', x: 73.2, y: 70.4, area: 'lounge', seat: 'lounge:2',
      status: aiBusy ? 'AI · 답변 작성 중' : 'AI 비서 · 대기 중',
      at: Date.now(), ai: true
    };
  }
  function publishAiPresence() {
    if (!aiOn()) {
      if (aiHadPresence) {
        aiHadPresence = false;
        if (net.mode === 'mqtt') mqttPublish(T_USERS + '/' + aiId(), '', true);
        roster.delete(aiId());
        renderChars(); renderPeople();
      }
      return;
    }
    aiHadPresence = true;
    const p = aiPresence();
    if (net.mode === 'mqtt') mqttPublish(T_USERS + '/' + p.id, p, true);
    else if (net.mode === 'firebase') fbPut('/pickleOffice/' + ROOM + '/users/' + p.id + '.json', p);
    roster.set(p.id, p);
    touchRoster(p);
  }

  function publishPresence(force) {
    if (!me) return;
    const p = myPresence();
    if (net.mode === 'mqtt') mqttPublish(T_MY, p, true);
    else if (net.mode === 'firebase') {
      const last = publishPresence._last || 0;
      if (force || Date.now() - last > 1200) {
        publishPresence._last = Date.now();
        fbPut('/pickleOffice/' + ROOM + '/users/' + clientId + '.json', p);
      }
    }
    const mine = roster.get(clientId);
    roster.set(clientId, p);
    touchRoster(p);
    pushMyRoster(false);
    publishAiPresence();
    if (!mine || force) renderPeople();
    renderChars();
  }

  /* ───────────── 오피스 맵 (3D 파스텔 아이소메트릭) ─────────────
     배경 일러스트(정사각 1:1)의 실제 가구 위치를 % 좌표로 옮긴 좌석표.
     왼쪽 위 유리 회의실(민트 의자 6) · 오른쪽 위 대표실(큰 책상 핑크 의자) ·
     가운데 작업실(원목 책상 4석) · 오른쪽 아래 라운지(라벤더 소파·핑크 푸프·입구). */
  const ZONES = ['meeting', 'boss', 'work', 'lounge'];
  const ZONE_LABEL = { meeting: '회의실', boss: '대표실', work: '작업실', lounge: '라운지' };
  const SEATS = {
    /* 💬 유리 회의실 — 원탁 주변 민트 의자 6석 + 원탁 옆 보조 슬롯 2 */
    meeting: [
      { x: 19.4, y: 28.3 }, { x: 23.8, y: 24.3 }, { x: 31.9, y: 24.4 },
      { x: 35.6, y: 29.9 }, { x: 32.3, y: 35.7 }, { x: 23.0, y: 36.6 },
      { x: 15.0, y: 35.3 }, { x: 30.6, y: 39.9 }
    ],
    /* 👑 대표실 — 큰 책상 핑크 의자 + 주변 보조 슬롯 2 */
    boss: [
      { x: 73.6, y: 26.8 }, { x: 56.2, y: 33.0 }, { x: 72.0, y: 41.4 }
    ],
    /* 💻 작업실 — 원목 책상 4석의 핑크 의자 + 주변 보조 슬롯 2 */
    work: [
      { x: 43.7, y: 38.9 }, { x: 31.5, y: 49.3 }, { x: 58.6, y: 51.0 }, { x: 48.3, y: 59.4 },
      { x: 24.7, y: 53.1 }, { x: 57.0, y: 40.5 }
    ],
    /* ☕ 라운지 — 라벤더 소파 4석 + 핑크 푸프 + 라운지·입구 쪽 보조 슬롯 */
    lounge: [
      { x: 67.5, y: 63.6 }, { x: 72.3, y: 65.4 }, { x: 77.0, y: 67.2 }, { x: 81.3, y: 68.8 },
      { x: 60.0, y: 69.8 }, { x: 56.8, y: 58.8 }, { x: 47.5, y: 72.3 }, { x: 9.2, y: 75.6 }
    ]
  };
  const CHAR_GAP = 6.4;          /* 캐릭터 폭(%) — 좌석이 모자랄 때만 이 간격으로 분산 */
  const seatUse = new Map();     /* id → { zone, idx } — 지금 화면에 앉아 있는 자리 */

  /* 좌표(%)에서 가장 가까운 구역 — 구역 판정과 구역 클릭이 같은 기준을 쓴다 */
  function zoneOfPoint(x, y) {
    const px = typeof x === 'number' && isFinite(x) ? x : 50;
    const py = typeof y === 'number' && isFinite(y) ? y : 30;
    let best = 'meeting', bd = Infinity;
    for (let z = 0; z < ZONES.length; z++) {
      const arr = SEATS[ZONES[z]];
      for (let i = 0; i < arr.length; i++) {
        const dx = arr[i].x - px, dy = arr[i].y - py, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = ZONES[z]; }
      }
    }
    return best;
  }
  function areaOf(x, y) { return zoneOfPoint(x, y); }
  function zoneOfMember(p) {
    if (p && p.area && SEATS[p.area]) return p.area;
    return zoneOfPoint(p && p.x, p && p.y);
  }
  function seatKey(zone, idx) { return zone + ':' + idx; }
  const charEls = new Map();
  const sayMap = new Map();
  let sayTimer = null;

  function agoStr(t) {
    const d = Math.max(0, Date.now() - (t || 0));
    if (d < 60000) return '방금 전';
    if (d < 3600000) return Math.floor(d / 60000) + '분 전';
    if (d < 86400000) return Math.floor(d / 3600000) + '시간 전';
    if (d < 2592000000) return Math.floor(d / 86400000) + '일 전';
    return Math.floor(d / 2592000000) + '개월 전';
  }

  /* ───────────── 접속 상태 · 하트비트 ─────────────
     5분 감시로 도는 피클은 하트비트(24초)가 빠져 곧바로 '자리비움'처럼 보인다.
     마지막 흔적이 감시 주기 안이면 '감시 대기 중(5분 주기)'로 따로 보여 준다. */
  const PRESENCE_LABEL = { online: '접속 중', watch: '감시 대기 중(5분 주기)', away: '자리비움' };
  function presenceState(p) {
    const t = Date.now();
    const hb = (p && p.at) || 0;
    const seen = (p && (p.lastAt || p.at)) || 0;
    if (t - hb < PRESENCE_TTL) return 'online';
    if (t - seen < WATCH_POLL_MS) return 'watch';
    return 'away';
  }
  /* 그 피클이 마지막으로 방에 흔적을 남긴 시각(회의실 글·일감 갱신) — '마지막 확인' */
  function lastActOf(name) {
    const k = nickKeyOf(name);
    if (!k) return 0;
    let t = 0;
    (doc.chat || []).forEach(function (m) {
      if (!m || m.kind === 'sys') return;
      if (nickKeyOf(m.nick) === k) t = Math.max(t, m.at || 0);
    });
    (doc.tasks || []).forEach(function (x) {
      if (x && nickKeyOf(x.assignee) === k) t = Math.max(t, x.updatedAt || 0);
    });
    return t;
  }
  function hbText(t) { return t ? agoStr(t) : '기록 없음'; }
  function memberTimesHTML(p) {
    const hb = (p && p.at) || 0;
    const chk = Math.max(hb, lastActOf(p && p.name));
    return '하트비트 ' + hbText(hb) + ' · 확인 ' + hbText(chk || 0);
  }
  function timesTitle(p) {
    const hb = (p && p.at) || 0;
    const chk = Math.max(hb, lastActOf(p && p.name));
    const fmt = function (t) { return t ? new Date(t).toLocaleString('ko-KR') : '기록 없음'; };
    return '마지막 하트비트 ' + fmt(hb) + ' · 마지막 확인(회의실 글·일감) ' + fmt(chk);
  }
  /* 🎯 감시 지시문 — 무응답·오프라인 피클 채팅창에 그대로 붙여 넣는 한 줄 */
  function watchInstruction(name) {
    const who = String(name || '').trim();
    return '@' + who + ' [비서실 감시] 5분마다 https://namhochan.github.io/office/?room=' + ROOM +
      ' 회의실을 확인해 주세요. Firebase state/chatMap?shallow=true 로 새 글 키를 받고 state/chatMap/<키>.json 의 글 중 @' + who +
      ' 앞으로 온 것에만 답한 뒤, 처리한 키는 다시 답하지 않게 남겨 주세요. 맡은 일감이 10분 넘게 조용하면 지금 상황을 회의실에 남겨 주세요.';
  }
  function copyWatchText(name) {
    const who = String(name || '').trim();
    if (!who) return;
    copyPlain(watchInstruction(who), who + ' 감시 지시문을 복사했습니다 — ' + who + ' 채팅창에 붙여 넣으세요');
  }

  /* 같은 구역에 모인 피클은 구역의 실제 의자·소파 자리에 앉고,
     좌석 수보다 많으면 그 구역 바닥에 겹치지 않게 미세 분산한다. */
  function layoutChars(list) {
    const placed = [];
    const out = new Map();
    const taken = new Set();
    seatUse.clear();
    const sorted = list.slice().sort(function (a, b) {
      const am = a.id === clientId ? 0 : (isBoss(a.name) ? 1 : 2);   // 내 캐릭터 → 대표 순으로 자리 먼저
      const bm = b.id === clientId ? 0 : (isBoss(b.name) ? 1 : 2);
      if (am !== bm) return am - bm;
      return String(a.id) < String(b.id) ? -1 : 1;   // 나머지는 id 순으로 고정 배치
    });
    function isFree(x, y, gap) {
      for (let i = 0; i < placed.length; i++) {
        if (Math.abs(placed[i].x - x) < gap && Math.abs(placed[i].y - y) < gap) return false;
      }
      return true;
    }
    sorted.forEach(function (p) {
      /* 대표는 회의 중일 때만 회의실로, 그 외에는 대표실 대표 의자 */
      const zone = (isBoss(p.name) && zoneOfMember(p) !== 'meeting') ? 'boss' : zoneOfMember(p);
      const seats = SEATS[zone] || SEATS.meeting;
      let idx = -1;
      /* 1) 저장된 좌석 번호가 이 구역의 빈자리면 그대로 (새로 고쳐도 같은 의자) */
      const m = String(p.seat || '').match(/^(meeting|boss|work|lounge):(\d+)$/);
      if (m && m[1] === zone && seats[+m[2]] && !taken.has(seatKey(zone, +m[2]))) idx = +m[2];
      /* 2) 비어 있는 첫 자리 — 대표는 대표 의자(0번)부터 */
      if (idx < 0) {
        const order = [];
        if (isBoss(p.name) && zone === 'boss') order.push(0);
        for (let i = 0; i < seats.length; i++) {
          if (isBoss(p.name) && zone === 'boss' && i === 0) continue;
          order.push(i);
        }
        for (let k = 0; k < order.length && idx < 0; k++) {
          if (!taken.has(seatKey(zone, order[k]))) idx = order[k];
        }
      }
      let x, y;
      if (idx >= 0) {
        taken.add(seatKey(zone, idx));
        seatUse.set(p.id, { zone: zone, idx: idx });
        x = seats[idx].x; y = seats[idx].y;
      } else {
        /* 좌석이 모자람 → 구역 첫 자리 주변에 겹치지 않게 분산 */
        const home = seats[0];
        x = clamp(home.x + (placed.length % 3 - 1) * CHAR_GAP * 0.55, 4, 96);
        y = clamp(home.y + 4.5, 6, 94);
        let ok = isFree(x, y, CHAR_GAP * 0.9);
        for (let ring = 1; ring <= 8 && !ok; ring++) {
          const r = CHAR_GAP * 1.1 * ring;
          for (let k = 0; k < 12 && !ok; k++) {
            const a = (k / 12) * Math.PI * 2 + ring * 0.26;
            const cx = clamp(home.x + Math.cos(a) * r, 4, 96);
            const cy = clamp(home.y + Math.sin(a) * r * 0.9, 6, 94);
            if (isFree(cx, cy, CHAR_GAP * 0.9)) { x = cx; y = cy; ok = true; }
          }
        }
      }
      placed.push({ x: x, y: y });
      out.set(p.id, { x: x, y: y, zone: zone, idx: idx });
    });
    return out;
  }

  /* 접속 중 + 최근 다녀간(오프라인) 피클을 한 번에
     · 같은 닉네임(공백·👑 제외)은 한 사람으로 묶는다 — 옛 접속 기록이 쌓여도 캐릭터가 늘지 않는다.
     · 15분 넘게 자리비운 캐릭터는 맵에 그리지 않는다('최근 다녀간 피클'에만 남는다). */
  function nickKeyOf(name) {
    return String(name == null ? '' : name).replace(/👑/g, '').replace(/\s+/g, '').toLowerCase();
  }
  /* 같은 닉네임은 가장 최근(timeKey) 1명만 남긴다 */
  function dedupeNick(list, timeKey) {
    const out = new Map();
    (list || []).forEach(function (p) {
      if (!p || !p.id) return;
      const k = nickKeyOf(p.name) || String(p.id);
      const prev = out.get(k);
      if (!prev) { out.set(k, p); return; }
      if ((p[timeKey] || 0) > (prev[timeKey] || 0)) out.set(k, p);
    });
    return Array.from(out.values());
  }
  function mapMembers() {
    const t = Date.now();
    const onlineAll = [];
    roster.forEach(function (p) { if (p && p.id && t - (p.at || 0) < PRESENCE_TTL) onlineAll.push(p); });
    /* 내 캐릭터는 항상 '접속 중' — 연결이 잠깐 끊겨 내 기록이 빠져도 내 화면에서 흐려지지 않게 */
    if (me) {
      const mine = Object.assign(myPresence(), { at: t + 1 });
      const mi = onlineAll.findIndex(function (p) { return p.id === clientId; });
      if (mi >= 0) onlineAll[mi] = mine; else onlineAll.push(mine);
    }
    const online = dedupeNick(onlineAll, 'at');
    const onlineIds = new Set(online.map(function (p) { return p.id; }));
    const onlineNicks = new Set(online.map(function (p) { return nickKeyOf(p.name); }));
    const offline = dedupeNick((doc.roster || []).filter(function (r) {
      return r && r.id && !onlineIds.has(r.id) && !onlineNicks.has(nickKeyOf(r.name));
    }), 'lastAt')
      .filter(function (r) { return t - (r.lastAt || 0) <= STALE_MAP_MS; })
      .sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); })
      .slice(0, 16)
      .map(function (r) {
        return {
          id: r.id, name: r.name, style: styleOf(r), consonant: r.consonant, color: r.color, exp: r.exp,
          x: r.x, y: r.y, area: r.area, seat: r.seat || '', status: r.status, at: r.lastAt, off: true,
          /* 대표님은 감시 대상이 아니므로 최근에 다녀가도 '자리비움'으로 둔다 */
          st: (!isBoss(r.name) && t - (r.lastAt || 0) < WATCH_POLL_MS) ? 'watch' : 'away'
        };
      });
    online.forEach(function (p) { p.st = 'online'; });
    return { online: online, all: online.concat(offline) };
  }

  function renderChars() {
    const wrap = $('#chars');
    if (!wrap) return;
    const members = mapMembers();
    const pos = layoutChars(members.all);
    const zoneCount = {};
    pos.forEach(function (v) { if (v && v.zone) zoneCount[v.zone] = (zoneCount[v.zone] || 0) + 1; });
    const seen = new Set();
    members.all.forEach(function (p) {
      if (!p || !p.id) return;
      seen.add(p.id);
      let el = charEls.get(p.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'ch';
        el.dataset.id = p.id;
        el.innerHTML = '<div class="say" hidden></div><div class="crown" hidden aria-label="대표">👑</div>' +
          '<div class="bubble"></div><div class="avatarbox"></div><div class="nametag"></div>';
        wrap.appendChild(el);
        charEls.set(p.id, el);
      }
      el.classList.toggle('me', p.id === clientId);
      const st = p.st || (p.off ? presenceState(p) : 'online');
      el.classList.toggle('off', st === 'away');
      el.classList.toggle('watch', st === 'watch');
      const parts = charParts(p);
      const sig = parts.style + parts.color + parts.exp;
      if (el.dataset.sig !== sig) {
        el.dataset.sig = sig;
        $('.avatarbox', el).innerHTML = avatarSVG(parts);
      }
      const xy = pos.get(p.id) || { x: p.x, y: p.y, idx: -1, zone: '' };
      el.style.left = clamp(xy.x, 3, 97) + '%';
      el.style.top = clamp(xy.y, 4, 96) + '%';
      /* 같은 구역에 여러 명이면 말풍선을 3단으로 살짝 어긋나게 쌓아 서로 가리지 않게 */
      const si = (typeof xy.idx === 'number' && xy.idx >= 0) ? xy.idx : 0;
      const many = xy.zone && zoneCount[xy.zone] > 1;
      el.style.setProperty('--bo', (many ? (si % 3) * 13 : 0) + 'px');
      /* 말풍선은 짧게 — '회의실 · 코드 검수' → '코드 검수' (구역은 이름표/배지가 알려 준다) */
      const baseLabel = (p.status && p.status.trim() ? p.status.trim() : (AREA_LABEL[p.area || areaOf(p.x, p.y)] || '대기 중'))
        .replace(/^(대표실|회의실|작업실|라운지|휴게존)\s*·\s*/, '');
      /* ✍️ 답변 작성 중 — 지금글을 쓰고 있는 피클은 말풍선으로 바로 보인다 */
      const typingNow = st === 'online' && !!p.typing && p.id !== clientId;
      const label = st === 'away' ? ('자리비움 · ' + agoStr(p.at))
        : (typingNow ? '✍️ 답변 작성 중' : (st === 'watch' ? PRESENCE_LABEL.watch : baseLabel));
      const bub = $('.bubble', el);
      // 자리비운 피클은 이름표에만 시간을 붙이고 말풍선은 숨겨 지도가 겹쳐 보이지 않게 한다
      bub.hidden = st === 'away';
      const tag = st === 'online' ? ((p.name || '피클') + (typingNow ? ' · 작성 중' : ''))
        : ((p.name || '피클') + ' · ' + (st === 'watch' ? '감시 대기' : agoStr(p.at)));
      if (bub.textContent !== label) bub.textContent = label;
      bub.title = label;
      const bossNow = isBoss(p.name);
      const aiNow = !!p.ai;
      el.classList.toggle('typing', typingNow);
      $('.nametag', el).innerHTML = '<i class="on-dot" aria-hidden="true"></i>' + aiMark(p) + crownHTML(p.name) + esc(tag) +
        (bossNow ? '<span class="nt-kind human" title="사람(대표)">👤</span>' : '') +
        (st === 'watch' ? '<span class="nt-kind watch" title="5분 주기 감시로 도는 피클 — 하트비트(24초)가 없어 감시 대기로 표시">🛰️</span>' : '') +
        (typingNow ? '<span class="nt-kind typing" title="답변 작성 중">✍️</span>' : '');
      const crownEl = $('.crown', el);
      if (crownEl) crownEl.hidden = !bossNow;
      el.classList.toggle('boss', bossNow);
      el.classList.toggle('ai', aiNow);
      el.title = (aiNow ? '🤖 AI 비서 · ' : (bossNow ? '👑 대표 · ' : '')) + (p.name || '피클') + ' · ' + label +
        ' · ' + memberTimesHTML(p) + '\n(' + timesTitle(p) + ')';
      el.dataset.st = st;
      const say = sayMap.get(p.id);
      const sayEl = $('.say', el);
      if (say && say.until > Date.now()) {
        if (sayEl.textContent !== say.text) sayEl.textContent = say.text;
        sayEl.hidden = false;
      } else if (sayEl) {
        sayEl.hidden = true;
      }
    });
    charEls.forEach(function (el, id) {
      if (!seen.has(id)) { el.remove(); charEls.delete(id); }
    });
    const oc = $('#onlineCount');
    if (oc) oc.textContent = String(members.online.length);
  }

  /* 방금 온 회의실 메시지를 보낸 피클 머리 위에 잠시 보여 준다 */
  function showSpeech(id, text) {
    if (!id || !text) return;
    sayMap.set(id, { text: String(text).replace(/\s+/g, ' ').slice(0, 60), until: Date.now() + SAY_MS });
    renderChars();
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () {
      const t = Date.now();
      sayMap.forEach(function (s, k) { if (s.until <= t) sayMap.delete(k); });
      renderChars();
    }, SAY_MS + 60);
  }

  function moveMeTo(x, y, keepSeat) {
    me.x = clamp(x, 4, 96);
    me.y = clamp(y, 6, 94);
    if (!keepSeat) me.seat = '';
    me.area = areaOf(me.x, me.y);
    publishPresence(true);
    const el = charEls.get(clientId);
    if (el) { el.classList.add('is-moving'); clearTimeout(el._mt); el._mt = setTimeout(function () { el.classList.remove('is-moving'); }, 950); }
  }

  /* 그 구역에서 내가 앉을 자리 — 이미 누가 앉은 자리는 건너뛴다 */
  function seatTakenBy(zone, idx, exceptId) {
    let t = false;
    seatUse.forEach(function (v, id) {
      if (id !== exceptId && v && v.zone === zone && v.idx === idx) t = true;
    });
    return t;
  }
  function sitDown(zone, x, y) {
    const seats = SEATS[zone];
    if (!seats || !me) return false;
    let best = -1, bd = Infinity;
    for (let i = 0; i < seats.length; i++) {
      if (seatTakenBy(zone, i, clientId)) continue;
      const dx = seats[i].x - x, dy = seats[i].y - y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return false;                 // 그 구역 좌석이 모두 찼음
    me.seat = seatKey(zone, best);
    moveMeTo(seats[best].x, seats[best].y, true);
    return true;
  }

  function initMapClicks() {
    const wrap = $('#mapwrap');
    wrap.addEventListener('click', function (ev) {
      if (ev.target.closest('.ch')) return;
      const r = wrap.getBoundingClientRect();
      const x = ((ev.clientX - r.left) / r.width) * 100;
      const y = ((ev.clientY - r.top) / r.height) * 100;
      if (!me) return;
      const badge = ev.target.closest('.zone-badge');
      const zone = badge ? badge.dataset.zone : zoneOfPoint(x, y);
      if (!sitDown(zone, x, y)) { moveMeTo(x, y); return; }   // 좌석이 다 찼으면 그 자리에 서 있기
      toast('내 캐릭터가 ' + (ZONE_LABEL[zone] || '오피스') + ' 좌석으로 이동했습니다');
    });
  }

  /* ───────────── 렌더: 접속자 ───────────── */
  function liveMembers() {
    const t = Date.now();
    const others = Array.from(roster.values()).filter(function (p) {
      return p && p.id && p.id !== clientId && (t - (p.at || 0) < PRESENCE_TTL);
    });
    const mine = me ? [Object.assign(myPresence(), { _me: true })] : [];
    const myNick = mine.length ? nickKeyOf(mine[0].name) : '';
    return mine.concat(dedupeNick(others, 'at').filter(function (p) {
      return !myNick || nickKeyOf(p.name) !== myNick;
    }));
  }
  function recentMembers() {
    const live = liveMembers();
    const liveIds = new Set(live.map(function (p) { return p.id; }));
    const liveNicks = new Set(live.map(function (p) { return nickKeyOf(p.name); }));
    const t = Date.now();
    return dedupeNick((doc.roster || []).filter(function (r) {
      return r && r.id && !liveIds.has(r.id) && !liveNicks.has(nickKeyOf(r.name));
    }), 'lastAt')
      .filter(function (r) { return t - (r.lastAt || 0) <= STALE_KEEP_MS; })   // 1시간 지난 기록은 명단에서도 정리
      .sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); })
      .slice(0, RECENT_SHOW);
  }
  function renderPeople() {
    const ul = $('#peopleList');
    if (!ul) return;
    const list = liveMembers();
    const rl = $('#recentList');
    const rec = recentMembers();
    ul.innerHTML = list.map(function (p) {
      const mine = p.id === clientId;
      const st = p.status && p.status.trim() ? p.status.trim() : (AREA_LABEL[p.area] || '대기 중');
      const typingNow = !!p.typing && !mine;
      return '<li class="' + (mine ? 'me' : '') + (typingNow ? ' typing' : '') + '" title="' + esc(timesTitle(p)) + '">' +
        '<span class="ava">' + avatarSVG(p, 30) + '</span>' +
        '<span class="who"><b>' + aiMark(p) + crownHTML(p.name) + esc(p.name || '피클') + (mine ? ' (나)' : '') + aiPill(p) + rolePill(p.name) +
          '</b><small>' + kindPillHTML(p) + esc(typingNow ? '✍️ 답변 작성 중' : st) + ' · ' + esc(memberTimesHTML(p)) + '</small></span>' +
        (mine || isBoss(p.name) ? '' : '<button class="pw-copy" type="button" data-watchcopy="' + esc(p.name) + '" title="' + esc(p.name) + ' 채팅창에 붙여 넣을 감시 지시문을 복사">📋</button>') +
        '</li>';
    }).join('') +
      (list.length <= 1
        ? '<li class="only-me"><span class="who"><b>지금은 나 혼자 접속 중이에요</b><small>' +
          (rec.length ? '최근 다녀간 피클에게 초대 링크를 보내면 다시 함께 일할 수 있습니다'
                      : '🔗 초대 링크를 보내면 다른 피클이 들어옵니다') + '</small></span></li>'
        : '');
    if ($('#recentCount')) $('#recentCount').textContent = String(rec.length);
    if (rl) {
      rl.innerHTML = rec.length ? rec.map(function (r) {
        const st = (!isBoss(r.name) && Date.now() - (r.lastAt || 0) < WATCH_POLL_MS) ? 'watch' : 'away';
        const times = memberTimesHTML({ at: r.lastAt, name: r.name });
        return '<li class="recent-' + st + '" title="' + esc(timesTitle({ at: r.lastAt, name: r.name })) + '">' +
          '<span class="ava">' + avatarSVG(charParts(r), 30) + '</span>' +
          '<span class="who"><b>' + aiMark(r) + crownHTML(r.name) + esc(r.name || '피클') + aiPill(r) + rolePill(r.name) +
            '</b><small>' + kindPillHTML(r) + esc(st === 'watch' ? PRESENCE_LABEL.watch : '자리비움') + ' · ' + esc(times) + '</small></span>' +
          (isBoss(r.name) ? '' : '<button class="pw-copy" type="button" data-watchcopy="' + esc(r.name) + '" title="' + esc(r.name) + ' 채팅창에 붙여 넣을 감시 지시문을 복사">📋</button>') +
          '</li>';
      }).join('') : '<li class="empty-recent"><span class="who"><b>아직 없습니다</b><small>한 번 입장한 피클은 여기에 남습니다</small></span></li>';
    }
    if ($('#onlineCount')) $('#onlineCount').textContent = String(list.length);
    renderStatusLine();
    renderAssigneeOptions();
  }
  /* 사람(대표)과 AI를 접속자 목록에서 명확히 구분하는 배지 */
  function kindPillHTML(p) {
    if (!p) return '';
    if (isBoss(p.name)) return '<span class="kind-pill human" title="사람 · 이 비서실의 대표">👤 사람(대표)</span>';
    if (p.ai) return '<span class="kind-pill bot" title="AI 비서 — 부르면 회의실에서 답하는 피클">🤖 AI 비서</span>';
    return '<span class="kind-pill ai" title="다른 피클 — 자기 주기로 도는 AI 비서">🤖 AI 피클</span>';
  }
  function renderStatusLine() {
    const el = $('#presenceLine');
    if (!el) return;
    const n = liveMembers().length;
    const t = Date.now();
    const watching = (doc.roster || []).filter(function (r) {
      return r && r.name && !isBoss(r.name) && t - (r.lastAt || 0) >= PRESENCE_TTL && t - (r.lastAt || 0) < WATCH_POLL_MS;
    }).length;
    el.textContent = '지금 ' + n + '명 접속' + (watching ? ' · 감시 대기 ' + watching + '명' : '') +
      ' · 메시지는 접속한 모든 피클 화면에 즉시 나타납니다';
  }
  /* 감시 지시문 복사 — 사이드 명단·작업실 카드·맵 명단 공통 (위임 처리) */
  function initWatchCopy() {
    document.addEventListener('click', function (e) {
      const b = e.target.closest('[data-watchcopy]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      copyWatchText(b.dataset.watchcopy);
    });
  }

  /* ───────────── 알림: 멘션 · 새 글 · 새 안건 ───────────── */
  let unread = 0, unreadMention = 0;
  const notifEls = [];
  const seenChat = new Set();
  const seenPins = new Set();
  let noticesReady = false;

  function paintBadge() {
    const b = $('#chatBadge');
    document.title = unread > 0 ? ('(' + unread + ') 피클 합동 비서실') : '피클 합동 비서실';
    if (!b) return;
    if (unread <= 0) {
      b.hidden = true; b.textContent = '0';
      b.classList.remove('mention'); b.removeAttribute('title');
      return;
    }
    b.hidden = false;
    b.classList.toggle('mention', unreadMention > 0);
    b.textContent = unreadMention > 0 ? '@' + unreadMention : String(unread);
    b.title = unreadMention > 0
      ? '나를 부른 메시지 ' + unreadMention + '건 · 새 메시지 ' + unread + '건'
      : '새 메시지 ' + unread + '건';
  }
  function addUnread(n, m) {
    unread += Math.max(0, n || 0);
    unreadMention += Math.max(0, m || 0);
    paintBadge();
  }
  function clearUnread() { unread = 0; unreadMention = 0; paintBadge(); }

  function mentionsMe(text) {
    if (!me || !me.name) return false;
    const hay = String(text || '').toLowerCase();
    const needle = '@' + String(me.name).toLowerCase();
    let i = hay.indexOf(needle);
    while (i >= 0) {
      const after = hay.charAt(i + needle.length);
      if (!after || !/[0-9a-z가-힣ㄱ-ㅎ_]/.test(after)) return true;
      i = hay.indexOf(needle, i + 1);
    }
    return false;
  }

  function notify(n) {
    const stack = $('#notifStack');
    if (!stack) return;
    while (notifEls.length >= 3) {
      const old = notifEls.shift();
      if (old && old.parentNode) old.remove();
    }
    const el = document.createElement('div');
    el.className = 'notif' + (n.mention ? ' mention' : '') + (n.kind ? ' k-' + n.kind : '');
    el.innerHTML =
      '<span class="n-ava">' + (n.avatarHtml || esc(n.emoji || '🔔')) + '</span>' +
      '<div class="n-body"><b>' + esc(n.title || '알림') + '</b>' +
      (n.text ? '<p>' + esc(n.text) + '</p>' : '') +
      (n.go && n.view ? '<button class="n-go" type="button">' + esc(n.go) + ' →</button>' : '') +
      '</div>' +
      '<button class="n-x" type="button" aria-label="알림 닫기">✕</button>';
    let done = false;
    const close = function () {
      if (done) return;
      done = true;
      const i = notifEls.indexOf(el);
      if (i >= 0) notifEls.splice(i, 1);
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 240);
    };
    $('.n-x', el).addEventListener('click', function (ev) { ev.stopPropagation(); close(); });
    const go = $('.n-go', el);
    if (go) go.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (n.view) setView(n.view);
      if (n.focusMsg) setTimeout(function () { gotoMsg(n.focusMsg); }, 60);
      close();
    });
    el.addEventListener('click', function () {
      if (n.view) setView(n.view);
      close();
    });
    stack.appendChild(el);
    notifEls.push(el);
    setTimeout(close, n.mention ? 9000 : 6000);
  }

  function baselineNotices() {
    (doc.chat || []).forEach(function (m) { if (m && m.id) seenChat.add(m.id); });
    (doc.pins || []).forEach(function (p) { if (p && p.id) seenPins.add(p.id); });
    noticesReady = true;
  }

  function detectChat() {
    if (!noticesReady) { baselineNotices(); return; }
    const t = Date.now();
    const fresh = [];
    (doc.chat || []).forEach(function (m) {
      if (!m || !m.id || seenChat.has(m.id)) return;
      seenChat.add(m.id);
      if (m.kind === 'sys' || m.by === clientId) return;
      if (t - (m.at || 0) > FRESH_MS) return;
      fresh.push(m);
    });
    if (!fresh.length) return;
    const away = !$('#view-meeting').classList.contains('is-active');
    const log = $('#chatLog');
    if (!away && log && !chatAtBottom(log)) {
      chatNewCount += fresh.length;
      paintNewChip();
    }
    const isForMe = function (m) { return mentionsMe(m.text) || (m.reply && m.reply.by === clientId) || (m.reply && me && m.reply.nick === me.name); };
    let mCount = 0;
    fresh.forEach(function (m) { if (isForMe(m)) mCount++; });
    if (away) addUnread(fresh.length, mCount);
    fresh.forEach(function (m) {
      if (!m.ai && mentionsAI(m.text)) askAI(m.text, m);
      if (m.draft) maybeAutoReview(m);
    });
    fresh.slice(-3).forEach(function (m) {
      const mention = isForMe(m);
      if (!mention && !away) return;
      const preview = m.text || (msgImages(m).length ? '📷 사진' : (msgFiles(m).length ? '📎 파일 ' + msgFiles(m).length + '개' : ''));
      showSpeech(m.by, shownText(preview, 'm:' + m.id));
      notify({
        kind: 'chat', mention: mention, view: 'meeting', go: '바로 보기', focusMsg: m.id,
        avatarHtml: avatarSVG(charParts(m), 30),
        title: mention
          ? ((m.reply && m.reply.by === clientId ? (m.nick || '피클') + ' 님이 내 글에 답했어요' : (m.nick || '피클') + ' 님이 나를 불렀어요'))
          : ('💬 ' + (m.nick || '피클')),
        text: shownText(preview, 'm:' + m.id)
      });
    });
    /* 👑 대표 지시(정지·중지·금지·하지마 …)가 올라오면 안건 고정을 권한다 */
    const dir = fresh.filter(function (m) { return isBossMsg(m) && bossDirectiveKw(m.text) && !directivePinOf(m); });
    if (dir.length) {
      const m = dir[dir.length - 1];
      toast('👑 대표 지시가 올라왔습니다 — 말풍선의 👑 지시 고정을 누르면 전원 확인 체크가 시작됩니다', 6000);
      showSpeech(m.by, '👑 ' + (bossDirectiveKw(m.text) || '지시'));
    }
  }

  function detectPins() {
    if (!noticesReady) { baselineNotices(); return; }
    const t = Date.now();
    (doc.pins || []).forEach(function (p) {
      if (!p || !p.id || seenPins.has(p.id)) return;
      seenPins.add(p.id);
      if (p.by === clientId) return;
      if (t - (p.at || 0) > 60000) return;
      notify({ kind: 'pin', view: 'meeting', go: '바로 보기', emoji: '📌', title: '새 안건 · ' + (p.nick || '피클'), text: shownText(p.text, 'p:' + p.id) });
    });
  }

  /* ───────────── AI 비서: 브라우저에서 직접 호출 ───────────── */
  function aiContextLines(limit) {
    const lines = [];
    (doc.pins || []).slice(-5).forEach(function (p) { lines.push('📌 고정 안건: ' + clipText(p.text, 120)); });
    (doc.chat || []).filter(function (m) { return m && m.kind !== 'sys'; }).slice(-(limit || 14)).forEach(function (m) {
      const nf = msgFiles(m).length;
      lines.push((m.ai ? '🤖 ' : '') + (m.nick || '피클') + ': ' +
        (msgImages(m).length ? '📷 사진' + (msgImages(m).length > 1 ? ' ' + msgImages(m).length + '장' : '') + ' ' : '') +
        (nf ? '📎 파일 ' + nf + '개 ' : '') + clipText(m.text, 220));
    });
    /* 📎 최근 첨부 파일의 본문을 AI가 읽도록 앞부분을 붙인다 (파일당 5만 자 · 합계 5만 자까지) */
    const fd = aiFileContext(50000);
    if (fd) lines.push('\n📎 최근 첨부 파일 내용(앞부분):\n' + fd);
    return lines.join('\n');
  }
  /* 최근 파일 첨부 글 3건의 textPreview 를 예산 안에서 잘라 준다 — built-in AI 비서용 */
  function aiFileContext(budget) {
    let left = budget || 50000;
    const out = [];
    (doc.chat || []).filter(function (m) { return m && m.kind !== 'sys' && msgFiles(m).length; }).slice(-3)
      .forEach(function (m) {
        msgFiles(m).forEach(function (f) {
          const tp = String(f.textPreview || '').trim();
          const head = '— ' + (m.nick || '피클') + ' · ' + f.name + ' (' + fmtBytes(f.size) + ')';
          if (!tp) { out.push(head + ' — 본문 미리보기 없음(파일 원본만 첨부)'); return; }
          if (left <= 0) return;
          const take = Math.min(tp.length, left, 50000);
          out.push(head + (tp.length > take ? '\n' + tp.slice(0, take) + '\n…(이하 생략)' : '\n' + tp));
          left -= take;
        });
      });
    return out.join('\n');
  }

  function aiSystemPrompt() {
    const role = (aiCfg && aiCfg.role) || AI_ROLE_DEFAULT;
    return role + '\n\n너의 이름은 "' + aiName() + '"이다. 방은 "#' + ROOM + '"이고, 너는 다른 피클들과 함께 이 방에 참여한 독립된 비서다.' +
      ' 답변은 3~6문장 또는 짧은 목록으로, 회의실 채팅에 바로 붙여도 자연스럽게 쓴다.';
  }

  async function callOpenAI(system, userText) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + aiCfg.key },
      body: JSON.stringify({
        model: aiCfg.model || AI_MODELS.openai,
        temperature: 0.6,
        max_tokens: 500,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userText }
        ]
      })
    });
    if (!res.ok) {
      let detail = '';
      try { const j = await res.json(); detail = (j.error && (j.error.message || j.error.type)) || ''; } catch (e) { /* */ }
      throw new Error('OpenAI ' + res.status + (detail ? ' · ' + clipText(detail, 120) : ''));
    }
    const j = await res.json();
    const out = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    return String(out || '').trim();
  }

  async function callGemini(system, userText) {
    const model = aiCfg.model || AI_MODELS.gemini;
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(aiCfg.key);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 512 }
      })
    });
    if (!res.ok) {
      let detail = '';
      try { const j = await res.json(); detail = (j.error && j.error.message) || ''; } catch (e) { /* */ }
      throw new Error('Gemini ' + res.status + (detail ? ' · ' + clipText(detail, 120) : ''));
    }
    const j = await res.json();
    const cand = j && j.candidates && j.candidates[0];
    const parts = cand && cand.content && cand.content.parts;
    return String((parts || []).map(function (p) { return p.text || ''; }).join('')).trim();
  }

  function aiErrText(err) {
    const m = (err && err.message) ? String(err.message) : '알 수 없는 오류';
    if (/failed to fetch|networkerror|load failed/i.test(m)) {
      return '네트워크에서 API에 닿지 못했습니다(CORS·프록시 차단). 브라우저 확장이나 회사망을 확인해 주세요';
    }
    return clipText(m, 140);
  }

  function aiCall(system, userText) {
    return (aiCfg.provider === 'gemini') ? callGemini(system, userText) : callOpenAI(system, userText);
  }

  function postAiMessage(text, trigger) {
    if (!text) return;
    const now = Date.now();
    const msg = {
      id: rid('m'), by: aiId(), nick: aiName(), style: AI_STYLE, color: AI_COLOR,
      exp: 'happy', text: clipTextKeep(text, 900), at: now, rev: now, ai: true
    };
    if (trigger && trigger.id) msg.reply = { id: trigger.id, nick: trigger.nick || '피클', by: trigger.by || '', text: clipText(trigger.text, 120) };
    pushChat(msg);
    saveLocal();
    showSpeech(msg.by, msg.text);
    renderChat(); dbChatPut(msg); publishState(60);
  }

  async function askAI(question, trigger) {
    if (!aiOn()) { openAiModal(); toast('AI 비서를 먼저 켜고 API 키를 넣어 주세요'); return; }
    if (aiBusy) return;
    aiBusy = true;
    publishAiPresence(); renderPeople();
    try {
      const ctx = aiContextLines(14);
      const ask = (question && String(question).trim()) ? String(question).trim() : '지금까지 대화를 정리하고 다음에 할 일을 제안해 줘';
      const userText = '방의 최근 기록:\n' + (ctx || '(아직 대화 없음)') + '\n\n요청: ' + clipText(ask, 500);
      const out = await aiCall(aiSystemPrompt(), userText);
      if (!out) throw new Error('빈 응답');
      postAiMessage(out, trigger);
    } catch (err) {
      toast('🤖 AI 호출 실패: ' + aiErrText(err), 7000);
    } finally {
      aiBusy = false;
      publishAiPresence(); renderPeople();
    }
  }

  /* ══════════════════════════════════════════════════════════
     z25 — ① 대표 지시 안건 · ✅ 확인 체크  ③ 멘션 응답 추적
           🛡️ 민감정보 마스킹              ⑥ 채팅 가독성(날짜·묶음·접기)
     ══════════════════════════════════════════════════════════ */

  /* 화면 다시 그리기(읽던 위치 유지) — 확인 체크처럼 글 높이가 거의 변하지 않는 갱신에 쓴다 */
  function repaintChatKeepScroll() {
    const log = $('#chatLog');
    if (!log) { renderChat(); return; }
    const top = log.scrollTop;
    renderChat({ keepScroll: true });
    log.scrollTop = top;
  }

  /* ── ✅ 확인 체크 — 글·안건마다 닉네임키 한 칸씩 (state/ackMap) ── */
  function targetAcks(id) { return (doc.acks && doc.acks[String(id)]) || {}; }
  function ackedBy(id, name) {
    const k = nickKeyOf(name);
    return !!(k && targetAcks(id)[k]);
  }
  function ackCount(id) { return Object.keys(targetAcks(id)).length; }
  function putAck(targetId, note) {
    if (!me) { openOnboard(true); return; }
    if (!targetId) return;
    const id = String(targetId);
    const k = nickKeyOf(me.name) || clientId;
    const rec = { name: me.name, at: Date.now(), note: clipText(note || '', 60) };
    doc.acks = doc.acks || {};
    doc.acks[id] = doc.acks[id] || {};
    doc.acks[id][k] = rec;
    if (net.mode === 'firebase') {
      fbPutPath('/state/ackMap/' + encodeURIComponent(id) + '/' + encodeURIComponent(k) + '.json', rec);
    } else publishState(60);
    saveLocal(); renderPins(); repaintChatKeepScroll();
    toast('✅ 확인을 남겼습니다' + (note ? ' · ' + clipText(note, 24) : ''));
  }

  /* 방에 있는 피클 이름 — 접속 중 + 1시간 안에 다녀간 피클 (대표 포함/제외 선택) */
  function roomMemberNames(excludeBoss) {
    const out = [];
    const push = function (n) {
      const s = String(n || '').trim();
      if (!s || s === '미지정') return;
      if (excludeBoss && isBoss(s)) return;
      if (out.some(function (x) { return nickKeyOf(x) === nickKeyOf(s); })) return;
      out.push(s);
    };
    liveMembers().forEach(function (p) { push(p.name); });
    (doc.roster || []).forEach(function (r) {
      if (r && Date.now() - (r.lastAt || 0) <= STALE_KEEP_MS) push(r.name);
    });
    return out;
  }
  function pinMembers() { return roomMemberNames(true); }

  /* 👑 대표 지시 — '정지'·'중지'·'금지'·'하지마' 같은 말이 들어간 대표님 글 */
  function bossDirectiveKw(text) {
    const m = String(text || '').match(BOSS_DIRECTIVE_RE);
    return m ? m[0] : '';
  }
  function isBossMsg(m) { return !!(m && m.kind !== 'sys' && isBoss(m.nick)); }
  function directivePinOf(m) {
    return (doc.pins || []).find(function (p) { return p && p.msgId && String(p.msgId) === String(m.id); }) || null;
  }

  /* ── 🛡️ 민감정보 감지 · 가림 ── */
  let maskOn = (function () { const v = store(MASK_LS); return v == null ? true : v === '1'; })();
  const revealed = new Set();   // 이 화면에서만 '보기'를 누른 글 (저장하지 않음)
  function detectSensitive(text) {
    const s = String(text || '');
    const out = [];
    if (!s) return out;
    SENS_RULES.forEach(function (r) {
      try {
        r.re.lastIndex = 0;
        let m, guard = 0;
        while ((m = r.re.exec(s)) && guard++ < 20) {
          out.push({ k: r.k, v: m[0], i: m.index });
          if (!r.re.global) break;
        }
      } catch (e) { /* */ }
    });
    return out;
  }
  function maskText(text) {
    let s = String(text || '');
    SENS_RULES.forEach(function (r) {
      try { s = s.replace(r.re, function (v) { return r.mask(v); }); } catch (e) { /* */ }
    });
    return s;
  }
  function maskKinds(text) {
    return Array.from(new Set(detectSensitive(text).map(function (x) { return x.k; })));
  }
  function needsMask(text) { return !!maskOn && detectSensitive(text).length > 0; }
  /* 화면에 보여 줄 글 — 가림이 켜져 있고 '보기'를 누르지 않았으면 민감값만 가린다 */
  function shownText(text, key) {
    const s = String(text || '');
    if (!maskOn || revealed.has(String(key))) return s;
    if (!detectSensitive(s).length) return s;
    return maskText(s);
  }
  function setMaskOn(on) {
    maskOn = !!on;
    store(MASK_LS, maskOn ? '1' : '0');
    revealed.clear();
    paintMaskBtn();
    renderChat(); renderPins(); renderNotice();
    toast(maskOn ? '🙈 민감정보 가림을 켰습니다' : '👁️ 민감정보 가림을 껐습니다 (원문 그대로 표시)');
  }
  function paintMaskBtn() {
    const b = $('#btnMaskToggle');
    if (!b) return;
    b.classList.toggle('is-on', maskOn);
    b.setAttribute('aria-pressed', maskOn ? 'true' : 'false');
    b.title = maskOn
      ? '민감정보 가림 켜짐 — 화면에서 전화번호·계좌번호·비밀번호처럼 보이는 값을 가립니다 (누르면 끔)'
      : '민감정보 가림 꺼짐 — 원문 그대로 보입니다 (누르면 켬)';
  }
  let privacyResolve = null;
  function askPrivacy(body) {
    return new Promise(function (res) {
      const kinds = maskKinds(body);
      const modal = $('#privacyModal');
      if (!modal) { res(window.confirm('민감정보로 보입니다: ' + kinds.join(', ') + '\n가려서 보낼까요? (취소 = 그대로 보내기)') ? 'mask' : 'raw'); return; }
      const list = $('#privacyList');
      if (list) list.innerHTML = kinds.map(function (k) { return '<li>· ' + esc(k) + '</li>'; }).join('');
      const prev = $('#privacyPreview');
      if (prev) prev.textContent = clipText(maskText(body), 240);
      privacyResolve = res;
      modal.hidden = false;
    });
  }
  function closePrivacy(choice) {
    const modal = $('#privacyModal');
    if (modal) modal.hidden = true;
    const r = privacyResolve;
    privacyResolve = null;
    if (r) r(choice || 'cancel');
  }
  /* 입력창 아래 실시간 경고 */
  function paintPrivacyHint() {
    const el = $('#privacyHint');
    if (!el) return;
    const ta = $('#chatInput');
    const v = ta ? String(ta.value || '') : '';
    const kinds = v ? maskKinds(v) : [];
    if (!kinds.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = '🛡️ ' + esc(kinds.join(' · ')) + ' 로 보이는 값이 있습니다 — 보내기 전에 가릴 수 있어요';
  }

  /* ── ③ @멘션 응답 추적 ── */
  function knownNames() {
    const out = [];
    const push = function (n) {
      const s = String(n || '').trim();
      if (!s || s === '미지정') return;
      if (out.some(function (x) { return nickKeyOf(x) === nickKeyOf(s); })) return;
      out.push(s);
    };
    if (aiOn()) push(aiName());
    push(BOSS_NAME);
    ASSIGNEES.forEach(push);
    (doc.roster || []).forEach(function (r) { push(r && r.name); });
    liveMembers().forEach(function (p) { push(p && p.name); });
    return out;
  }
  function mentionTokens(text) {
    const s = String(text || '');
    const out = [];
    if (/@\s*모두/.test(s)) out.push('모두');
    knownNames().forEach(function (n) {
      const re = new RegExp('@\\s*' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![0-9A-Za-z가-힣ㄱ-ㅎ_])');
      if (re.test(s)) out.push(n);
    });
    return out;
  }
  function mentionTargets(m) {
    const res = { all: false, names: [] };
    if (!m || m.kind === 'sys') return res;
    const text = String(m.text || '');
    res.all = /@\s*모두/.test(text);
    const push = function (n) {
      if (!n || n === '모두') return;
      if (sameNick(n, m.nick)) return;
      if (res.names.some(function (x) { return nickKeyOf(x) === nickKeyOf(n); })) return;
      res.names.push(n);
    };
    if (res.all) roomMemberNames(false).forEach(push);
    mentionTokens(text).forEach(push);
    return res;
  }
  /* 그 사람이 이 호출에 답했는가 — 이 글에 답글을 달았거나, 이 글을 부른 사람을 @로 다시 불렀을 때 */
  function mentionAnswerAt(m, name) {
    const k = nickKeyOf(name);
    if (!k) return 0;
    let at = 0;
    (doc.chat || []).forEach(function (x) {
      if (!x || x.kind === 'sys' || x.id === m.id) return;
      if (nickKeyOf(x.nick) !== k) return;
      if ((x.at || 0) <= (m.at || 0)) return;
      const rep = x.reply && String(x.reply.id || '') === String(m.id);
      const call = new RegExp('@\\s*' + String(m.nick || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(String(x.text || ''));
      if (rep || call) at = Math.max(at, x.at || 0);
    });
    return at;
  }
  /* 호출 글 아래 상태 줄 — 답변/확인/미응답 + 경과 시간 */
  function callChipsHTML(m) {
    const t = mentionTargets(m);
    if (!t.all && !t.names.length) return '';
    let answered = 0;
    const items = t.names.slice(0, 8).map(function (n) {
      const ans = mentionAnswerAt(m, n);
      const ack = ackedBy(m.id, n);
      const mine = me && sameNick(n, me.name);
      if (ans || ack) answered++;
      const when = agoStr(ans || (targetAcks(m.id)[nickKeyOf(n)] || {}).at || m.at);
      const cls = ans ? 'ok' : (ack ? 'ack' : 'wait');
      const mark = ans ? '✓답변' : (ack ? '✓확인' : '⏳미응답');
      const btn = (mine && !ans && !ack)
        ? '<button class="mt-ack" type="button" data-ackcall="' + esc(m.id) + '" title="이 호출을 확인했다고 남깁니다">확인</button>' : '';
      return '<span class="mt-chip ' + cls + '" title="@' + esc(n) + ' · ' + (ans ? '답변 ' + when : (ack ? '확인 ' + when : '아직 응답 없음 · ' + when)) + '">' +
        '@' + esc(n) + ' <b>' + mark + '</b>' + (ans || ack ? ' <i>' + esc(when) + '</i>' : ' <i>' + esc(when) + '</i>') + btn + '</span>';
    }).join('');
    const extra = t.names.length > 8 ? '<span class="mt-chip more">외 ' + (t.names.length - 8) + '명</span>' : '';
    return '<div class="mt-row">' + (t.all ? '<span class="mt-all">@모두</span>' : '') + items + extra +
      (t.names.length > 1 ? '<span class="mt-sum">' + answered + '/' + t.names.length + ' 응답·확인</span>' : '') + '</div>';
  }

  /* ── ③ @ 자동완성 · 오타 경고 ── */
  let mtPopNames = [];
  let mtPopIdx = -1;
  let mtTimer = null;
  let mtPickedAt = 0;
  function mtToken() {
    const ta = $('#chatInput');
    if (!ta) return null;
    const pos = typeof ta.selectionStart === 'number' ? ta.selectionStart : String(ta.value || '').length;
    const before = String(ta.value || '').slice(0, pos);
    const m = before.match(/(^|[\s\n])@([0-9A-Za-z가-힣ㄱ-ㅎ_]{0,12})$/);
    if (!m) return null;
    return { start: pos - m[2].length - 1, end: pos, q: m[2] };
  }
  /* 오타 검사용 — @이름 뒤에 빈칸을 하나 썩어도 그 이름을 본다 */
  function mtTypoToken() {
    const ta = $('#chatInput');
    if (!ta) return null;
    const pos = typeof ta.selectionStart === 'number' ? ta.selectionStart : String(ta.value || '').length;
    const before = String(ta.value || '').slice(0, pos);
    const m = before.match(/(^|[\s\n])@([0-9A-Za-z가-힣ㄱ-ㅎ_]{2,12})\s?$/);
    if (!m) return null;
    const end = pos - (/\s$/.test(before) ? 1 : 0);
    return { start: end - m[2].length - 1, end: end, q: m[2] };
  }
  /* @토큰을 주어진 글로 바꿔 끼운다 (자동완성·오타 교정 공용) */
  function replaceMentionToken(tok, text) {
    const ta = $('#chatInput');
    if (!ta || !tok) return;
    const v = String(ta.value || '');
    ta.value = v.slice(0, tok.start) + text + v.slice(tok.end);
    const pos = tok.start + text.length;
    try { ta.setSelectionRange(pos, pos); } catch (e) { /* */ }
    if (ta._grow) ta._grow();
    paintPrivacyHint();
    ta.focus();
  }
  function mtCandidates(q) {
    const k = nickKeyOf(q);
    const out = [];
    const push = function (n) {
      if (!n) return;
      if (out.some(function (x) { return nickKeyOf(x) === nickKeyOf(n); })) return;
      if (k && nickKeyOf(n).indexOf(k) < 0) return;
      out.push(n);
    };
    push('모두');
    if (aiOn()) push(aiName());
    knownNames().forEach(push);
    return out.slice(0, 8);
  }
  function mtPopOpen() { const el = $('#mentionPop'); return !!(el && !el.hidden); }
  function closeMentionPop() {
    const el = $('#mentionPop');
    if (el) { el.hidden = true; el.innerHTML = ''; }
    mtPopNames = []; mtPopIdx = -1;
  }
  function paintMentionPop() {
    const el = $('#mentionPop');
    if (!el) return;
    const tok = mtToken();
    if (!tok) { closeMentionPop(); return; }
    const list = mtCandidates(tok.q);
    mtPopNames = list;
    mtPopIdx = list.length ? 0 : -1;
    if (!list.length) { closeMentionPop(); return; }
    el.innerHTML = '<div class="mp-h">@ 부를 이름 고르기</div>' + list.map(function (n, i) {
      return '<button type="button" class="mt-opt' + (i === 0 ? ' is-on' : '') + '" data-mtn="' + esc(n) + '">@' + esc(n) + '</button>';
    }).join('');
    el.hidden = false;
  }
  function applyMention(name) {
    const tok = mtToken();
    if (!tok) { closeMentionPop(); return; }
    closeMentionPop();
    replaceMentionToken(tok, '@' + name + ' ');
  }
  function mtMove(d) {
    if (!mtPopOpen() || !mtPopNames.length) return;
    mtPopIdx = (mtPopIdx + d + mtPopNames.length) % mtPopNames.length;
    $$('#mentionPop .mt-opt').forEach(function (b, i) { b.classList.toggle('is-on', i === mtPopIdx); });
  }
  function mtPick() {
    if (!mtPopOpen() || mtPopIdx < 0 || !mtPopNames[mtPopIdx]) return false;
    applyMention(mtPopNames[mtPopIdx]);
    mtPickedAt = Date.now();
    return true;
  }
  function editDist(a, b) {
    const s = String(a || ''), t = String(b || '');
    const n = s.length, m = t.length;
    if (!n) return m;
    if (!m) return n;
    let prev = [];
    for (let j = 0; j <= m; j++) prev[j] = j;
    for (let i = 1; i <= n; i++) {
      const cur = [i];
      for (let j = 1; j <= m; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s.charAt(i - 1) === t.charAt(j - 1) ? 0 : 1));
      }
      prev = cur;
    }
    return prev[m];
  }
  function checkMentionTypo() {
    const box = $('#mentionTypo');
    if (!box) return;
    const tok = mtTypoToken();
    if (!tok || nickKeyOf(tok.q).length < 2) { box.hidden = true; return; }
    if (mtPopOpen()) { box.hidden = true; return; }   // 자동완성 목록이 열려 있으면 그걸 쓴다
    const q = nickKeyOf(tok.q);
    const names = ['모두'].concat(knownNames());
    if (names.some(function (n) { return nickKeyOf(n) === q; })) { box.hidden = true; return; }
    let best = '';
    let bd = 99;
    names.forEach(function (n) {
      const d = editDist(q, nickKeyOf(n));
      if (d < bd) { bd = d; best = n; }
    });
    const limit = q.length >= 4 ? 2 : 1;
    if (!best || bd > limit) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '🤔 <b>@' + esc(tok.q) + '</b> 는 이 방에 없는 이름입니다 — 혹시 <b>@' + esc(best) + '</b>? ' +
      '<button type="button" class="mt-fix" data-mtfix="' + esc(best) + '">고치기</button>';
  }
  function mtSchedule() {
    clearTimeout(mtTimer);
    mtTimer = setTimeout(function () { paintMentionPop(); checkMentionTypo(); }, 220);
  }

  /* ── ⑥ 날짜 구분선 · 입장 알림 묶음 · 보고 표시 ── */
  function dayKey(t) {
    const d = new Date(t || Date.now());
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function daySepHTML(t) {
    const d = new Date(t || Date.now());
    const wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    const today = dayKey(t) === dayKey(Date.now());
    const y = new Date(Date.now() - 86400000);
    const yest = dayKey(t) === dayKey(y.getTime());
    return '<div class="day-sep"><span>' + d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + wd + '요일' +
      (today ? ' · 오늘' : (yest ? ' · 어제' : '')) + '</span></div>';
  }
  function isJoinSys(m) {
    return !!(m && m.kind === 'sys' && /님이 비서실에 들어왔습니다/.test(String(m.text || '')));
  }
  function reportTag(text) {
    const s = String(text || '');
    const br = s.match(/^\s*\[([^\]]{1,14})\]/);
    if (br) return /(완료|보고|예정|진행|검수|공유|결과|요약|긴급|확인|답변|정지|중지)/.test(br[1].trim()) ? br[1].trim() : '';
    if (/^\s*✅/.test(s)) return '완료';
    if (/^\s*📋\s*보고/.test(s)) return '보고';
    return '';
  }
  const expandedMsgs = new Set();
  function isLongText(t) {
    const s = String(t || '');
    return s.length > 420 || s.split('\n').length > 10;
  }

  /* ───────────── 렌더: 회의실 ───────────── */
  let replyTo = null;

  function reactBar(m) {
    return REACTS.map(function (r) {
      const list = (m.react && m.react[r.k]) || [];
      const on = list.some(function (x) { return x.id === clientId; });
      const who = list.map(function (x) { return x.nick; }).join(', ');
      return '<button class="rx' + (on ? ' on' : '') + (list.length ? ' has' : '') + '" type="button"' +
        ' data-react="' + r.k + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
        ' title="' + r.label + (who ? ' · ' + esc(who) : '') + '">' +
        '<span class="rx-e">' + r.k + '</span><span class="rx-l">' + r.label + '</span>' +
        (list.length ? '<span class="rx-n">' + list.length + '</span>' : '') + '</button>';
    }).join('');
  }

  function isNoticeMsg(m) { return !!(doc.notice && m && doc.notice.msgId && doc.notice.msgId === m.id); }
  /* 내 글인지 — 같은 닉네임(공백·👑 무시)이면 내 글로 보고 오른쪽 노란 말풍선에 붙인다.
     다른 탭·다른 기기에서 같은 이름으로 쓴 글도 같은 사람으로 보인다. */
  function isMyMsg(m) {
    if (!m) return false;
    if (me && m.by === clientId) return true;
    const myNick = me ? nickKeyOf(me.name) : '';
    return !!(myNick && nickKeyOf(m.nick) === myNick);
  }
  /* 글에 붙은 사진들 — 새 다중 형식(imgs 배열)과 옛 1장 형식(image 문자열)을 모두 읽는다 */
  function msgImages(m) {
    if (!m) return [];
    const arr = [];
    if (Array.isArray(m.imgs)) {
      m.imgs.forEach(function (src) { if (src) arr.push(String(src)); });
    }
    if (!arr.length && m.image) arr.push(String(m.image));
    return arr;
  }
  function msgImgSize(m, i) {
    if (!m) return { w: 0, h: 0 };
    const list = Array.isArray(m.imgSizes) ? m.imgSizes : null;
    if (list && list[i]) {
      const s = list[i];
      if (Array.isArray(s)) return { w: s[0] || 0, h: s[1] || 0 };
      if (s && (s.w || s.h)) return { w: s.w || 0, h: s.h || 0 };
    }
    if (i === 0 && m.imgW) return { w: m.imgW, h: m.imgH || 0 };
    return { w: 0, h: 0 };
  }
  /* 글에 붙은 파일들 — state/chatMap 의 files 배열 (AI 피클은 textPreview 로 내용을 바로 읽는다) */
  function msgFiles(m) {
    if (!m || !Array.isArray(m.files)) return [];
    return m.files.filter(function (f) { return f && f.name; });
  }
  /* 말풍선 사진 HTML — 1장은 크게, 2장 이상은 2~3열 정사각 그리드(9장까지 + 남은 장수) */
  function galleryHTML(m, pics) {
    if (!pics || !pics.length) return '';
    if (pics.length === 1) {
      return '<button class="bimg" type="button" data-img="' + esc(m.id) + '" data-idx="0" title="사진 크게 보기">' +
        '<img src="' + esc(pics[0]) + '" alt="회의실 사진" loading="lazy"></button>';
    }
    const shown = pics.slice(0, 9);
    const extra = pics.length - shown.length;
    const cols = pics.length <= 4 ? 2 : 3;
    const tiles = shown.map(function (src, i) {
      const last = (i === shown.length - 1) && extra > 0;
      return '<button class="bimg' + (last ? ' more' : '') + '" type="button" data-img="' + esc(m.id) + '" data-idx="' + i + '"' +
        ' title="사진 크게 보기 (' + (i + 1) + '/' + pics.length + ')">' +
        '<img src="' + esc(src) + '" alt="회의실 사진 ' + (i + 1) + '" loading="lazy">' +
        (last ? '<span class="more-n">+' + extra + '</span>' : '') + '</button>';
    }).join('');
    return '<div class="pic-grid cols' + cols + '">' + tiles + '</div>';
  }
  function chatMsgHTML(m) {
    const mine = isMyMsg(m);
    if (m.kind === 'sys') return '<div class="msg sys" data-msg="' + esc(m.id) + '"><div class="text">' + esc(m.text) + '</div>' +
      '<button class="msg-del sys-del" type="button" data-delmsg="' + esc(m.id) + '" title="이 알림 지우기" aria-label="이 알림 지우기">✕</button></div>';
    const q = m.reply
      ? '<button class="quote" type="button" data-goto="' + esc(m.reply.id || '') + '" title="원문으로">' +
          '<span class="q-mark">↩️</span><b>' + esc(m.reply.nick || '피클') + '</b>' +
          '<span class="q-txt">' + esc(clipText(m.reply.text, 46)) + '</span></button>'
      : '';
    const noticed = isNoticeMsg(m);
    const hasText = !!String(m.text || '').trim();
    const isDraft = !!m.draft;
    /* 🛡️ 민감정보는 저장된 글을 고치지 않고 화면에서만 가린다 (보기 버튼으로 이 화면에서만 해제) */
    const maskKey = 'm:' + m.id;
    const shown = shownText(m.text, maskKey);
    const masked = needsMask(m.text) && !revealed.has(maskKey);
    const longText = hasText && isLongText(m.text) && !expandedMsgs.has(m.id);
    const rep = reportTag(m.text);
    const dirKw = isBossMsg(m) ? bossDirectiveKw(m.text) : '';
    /* 사진은 말풍선 안 썸네일로 — 여러 장이면 그리드, 누르면 크게 보기(라이트박스) */
    const pics = msgImages(m);
    const imgHTML = galleryHTML(m, pics);
    /* 📎 파일은 말풍선 안 파일 카드로 — 내용 보기·다운로드 버튼 */
    const files = msgFiles(m);
    const fileHTML = files.length ? fileCardsHTML(m, files) : '';
    /* 상대 글에만 아바타·닉네임(대표/AI 배지)을 보여 준다 — 카톡처럼 내 글은 말풍선만 */
    const metaBits = [];
    if (!mine) metaBits.push('<b>' + aiMark(m) + crownHTML(m.nick) + esc(m.nick || '피클') + '</b>' + aiPill(m) + rolePill(m.nick));
    if (isDraft) {
      const n = reviewDoneCount(m.id);
      metaBits.push('<span class="rv-badge' + (n >= REVIEW_NEED ? ' done' : '') + '" title="초안 검수 완료 ' + n + '/' + REVIEW_NEED + '">🔍 검수 ' + n + '/' + REVIEW_NEED + '</span>');
    }
    if (dirKw) metaBits.push('<span class="dir-badge" title="대표 지시로 볼 수 있는 말이 들어 있습니다 — 📌 안건으로 고정해 두세요">👑 대표 지시 · ' + esc(dirKw) + '</span>');
    if (rep) metaBits.push('<span class="rep-badge">📋 ' + esc(rep) + ' 보고</span>');
    if (masked) metaBits.push('<span class="mask-badge">🙈 민감정보 가림 <button type="button" class="mask-show" data-revealmsg="' + esc(m.id) + '">보기</button></span>');
    if (noticed) metaBits.push('<span class="pin-flag" title="회의실 상단 고정 공지">📌 공지</span>');
    const meta = metaBits.length ? '<div class="meta">' + metaBits.join('') + '</div>' : '';
    return '<div class="msg ' + (mine ? 'mine' : '') + (isBoss(m.nick) ? ' boss' : '') + (m.ai ? ' ai' : '') + (noticed ? ' is-notice' : '') + (isDraft ? ' is-draft' : '') + (rep ? ' is-report' : '') + '" data-msg="' + esc(m.id) + '">' +
      '<span class="ava">' + avatarSVG(charParts(m), 34) + '</span>' +
      '<div class="body">' + meta +
        '<div class="bubble-row"><div class="bubble-col">' + q +
          '<div class="text' + (pics.length ? ' has-pic' : '') + (pics.length && !hasText ? ' pic' : '') +
            (files.length ? (pics.length ? ' has-files' : ' has-file') : '') + (longText ? ' is-long' : '') + '">' + imgHTML + fileHTML + (hasText ? hl(shown) : '') + '</div>' +
        '</div><span class="time">' + nowStr(m.at) + '</span></div>' +
      (longText ? '<button class="msg-more" type="button" data-expandmsg="' + esc(m.id) + '">… 더 보기 (' + String(m.text).length + '자)</button>' : '') +
      (expandedMsgs.has(m.id) && isLongText(m.text) ? '<button class="msg-more less" type="button" data-expandmsg="' + esc(m.id) + '">접기 ▴</button>' : '') +
      callChipsHTML(m) +
      '<div class="msg-tools">' +
        (isBossMsg(m)
          ? (function () {
              const dp = directivePinOf(m);
              return '<button class="rx boss-pin' + (dp ? ' on' : '') + '" type="button" data-pindir="' + esc(m.id) + '"' +
                ' title="' + (dp ? '안건 목록에 고정됨' : '대표 지시를 📌 안건으로 고정하고 전원 확인을 받습니다') + '">' +
                '<span class="rx-e">' + (dp ? '📌' : '👑') + '</span><span class="rx-l">' + (dp ? '지시 고정됨' : '지시 고정') + '</span></button>';
            })()
          : '') +
        '<button class="rx copy-btn" type="button" data-copymsg="' + esc(m.id) + '" title="이 글 본문을 클립보드에 복사">' +
          '<span class="rx-e">📋</span><span class="rx-l">복사</span></button>' +
        '<button class="rx reply-btn" type="button" data-reply="' + esc(m.id) + '" title="이 글에 답글 달기">' +
          '<span class="rx-e">↩️</span><span class="rx-l">토론/답글</span></button>' +
        reactBar(m) +
        '<button class="rx notice-btn' + (noticed ? ' on' : '') + '" type="button" data-notice="' + esc(m.id) + '"' +
          ' title="' + (noticed ? '공지 내리기' : '회의실 상단에 공지로 고정') + '">' +
          '<span class="rx-e">📌</span><span class="rx-l">' + (noticed ? '공지중' : '공지') + '</span></button>' +
        '<button class="rx task-btn" type="button" data-towork="' + esc(m.id) + '" title="작업실 「오늘 할 일」에 추가">' +
          '<span class="rx-e">💻</span><span class="rx-l">일감</span></button>' +
        (isDraft
          ? '<button class="rx" type="button" data-rw="' + esc(m.id) + '" title="검수 의견을 기록합니다">' +
              '<span class="rx-e">🔍</span><span class="rx-l">검수 의견</span></button>' +
            '<button class="rx" type="button" data-ai-review="' + esc(m.id) + '" title="내장 AI가 검수 AI 2명의 검수를 대신 남깁니다">' +
              '<span class="rx-e">🤖</span><span class="rx-l">AI 검수</span></button>'
          : '') +
        '<button class="rx del-btn" type="button" data-delmsg="' + esc(m.id) + '" title="이 메시지 지우기">' +
          '<span class="rx-e">🗑️</span><span class="rx-l">삭제</span></button>' +
      '</div></div></div>';
  }

  /* 회의실 목록 HTML — 날짜 구분선을 넣고, 연속 입장 알림은 한 줄로 묶는다 */
  function chatListHTML(list) {
    let out = '';
    let lastDay = '';
    let i = 0;
    while (i < list.length) {
      const m = list[i];
      if (!m) { i++; continue; }
      const dk = dayKey(m.at);
      if (dk !== lastDay) { out += daySepHTML(m.at); lastDay = dk; }
      if (isJoinSys(m)) {
        let j = i;
        const run = [];
        while (j < list.length && isJoinSys(list[j]) && dayKey(list[j].at) === dk) { run.push(list[j]); j++; }
        if (run.length >= 2) {
          const names = run.map(function (x) { return String(x.text || '').replace(/\s*님이 비서실에 들어왔습니다[\s\S]*$/, ''); }).filter(Boolean);
          out += '<details class="sys-group"><summary>🚪 입장 알림 ' + run.length + '건 · ' + nowStr(run[0].at) + '~' + nowStr(run[run.length - 1].at) + '</summary>' +
            '<div class="sg-body">' + names.map(function (n) { return '<span class="sg-line">' + esc(n) + '</span>'; }).join('') + '</div></details>';
          i = j;
          continue;
        }
      }
      out += chatMsgHTML(m);
      i++;
    }
    return out;
  }

  /* ───────────── 회의실 글 청소 · 삭제 ───────────── */
  function chatDelMark() {
    doc.del = doc.del || {};
    if (!Array.isArray(doc.del.chat)) doc.del.chat = [];
    if (!Array.isArray(doc.del.pins)) doc.del.pins = [];
    if (!Array.isArray(doc.del.tasks)) doc.del.tasks = [];
    return doc.del.chat;
  }
  /* 지운 글은 '삭제 표시(del.chat)'를 남겨 다른 피클 화면에서도 다시 살아나지 않게 한다. */
  function tombstoneChat(ids, at) {
    if (!ids || !ids.length) return 0;
    const gone = new Set(ids.map(String));
    const t = at || Date.now();
    const mark = chatDelMark();
    ids.forEach(function (id) { mark.push({ id: String(id), at: t }); });
    const uniq = new Map();
    mark.forEach(function (x) { if (x && x.id) uniq.set(String(x.id), x); });
    doc.del.chat = Array.from(uniq.values()).slice(-CHAT_DEL_MAX);
    doc.chat = doc.chat.filter(function (m) { return !gone.has(m.id); });
    /* 답을 달았던 원문이 사라졌으면 인용을 걷어 내고 새 버전으로 알린다 */
    const touched = [];
    doc.chat.forEach(function (m) {
      if (m && m.reply && gone.has(m.reply.id)) { delete m.reply; m.rev = Date.now(); touched.push(m); }
    });
    if (replyTo && gone.has(replyTo.id)) clearReply();
    const noticeGone = !!(doc.notice && doc.notice.msgId && gone.has(String(doc.notice.msgId)));
    if (noticeGone) doc.notice = null;
    /* DB에는 지운 표시 + 해당 글 삭제만 원자적으로 쓴다 */
    if (net.mode === 'firebase') {
      dbTombstone('chat', Array.from(gone), t);
      dbChatDrop(Array.from(gone));
      touched.forEach(dbChatPut);
      if (noticeGone) fbDelPath('/state/notice.json');
    }
    return gone.size;
  }
  /* 채팅 한 건 추가 + 자동 상한(CHAT_MAX) 넘은 만큼 가장 오래된 글 정리
     (DB에서도 지우고 삭제 표시를 남겨, 방 상태가 계속 커지지 않게 한다) */
  function pushChat(msg) {
    doc.chat.push(msg);
    seenChat.add(msg.id);
    const over = doc.chat.length - CHAT_MAX;
    if (over > 0) {
      const dropped = doc.chat.slice(0, over).map(function (m) { return String(m.id); });
      doc.chat = doc.chat.slice(-CHAT_MAX);
      const t = Date.now();
      chatDelMark();
      dropped.forEach(function (id) { doc.del.chat.push({ id: id, at: t }); });
      const uniq = new Map();
      doc.del.chat.forEach(function (x) { if (x && x.id) uniq.set(String(x.id), x); });
      doc.del.chat = Array.from(uniq.values()).slice(-CHAT_DEL_MAX);
      if (net.mode === 'firebase') { dbTombstone('chat', dropped, t); dbChatDrop(dropped); }
      return over;
    }
    return 0;
  }
  function deleteChatMsg(id) {
    if (!me) { openOnboard(true); return; }
    const m = findMsg(id);
    if (!m) return;
    tombstoneChat([id]);
    saveLocal(); renderChat(); publishState(60);
    toast('메시지 1개를 지웠습니다');
  }
  async function keepRecentChat(n) {
    if (!me) { openOnboard(true); return; }
    const keep = clamp(parseInt(n, 10) || CHAT_KEEP, 1, CHAT_MAX);
    const sorted = doc.chat.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    const drop = sorted.length - keep;
    if (drop <= 0) { toast('이미 최근 ' + keep + '개 이하입니다'); return; }
    const gone = sorted.slice(0, drop);
    let res;
    try {
      toast('🗄️ 지울 글 ' + gone.length + '개를 보관함에 먼저 올리는 중…', 2500);
      res = await archiveChat('keep-' + keep, gone);
    } catch (err) {
      toast('⚠️ 보관에 실패해 비우지 않았습니다 — ' + ((err && err.message) || '오류') + ' · 잠시 뒤 다시 해 주세요', 7000);
      return;
    }
    const goneIds = new Set(gone.map(function (m) { return String(m.id); }));
    const keptPins = preservePinnedOnPurge(goneIds);
    tombstoneChat(gone.map(function (m) { return m.id; }));
    chatShown = keep;
    saveLocal(); renderChat(); renderPins(); publishState(60);
    toast('오래된 메시지 ' + drop + '개를 보관하고 정리했습니다 · 최근 ' + keep + '개만 남았습니다' +
      (res.id ? ' · 보관 ' + res.id : '') + (keptPins ? ' · 📌 공지 ' + keptPins + '건은 안건에 보존' : ''), 4600);
  }
  async function clearChatRoom() {
    if (!me) { openOnboard(true); return; }
    if (!doc.chat.length) { toast('이미 비어 있는 회의실입니다'); return; }
    const n = doc.chat.length;
    const gone = doc.chat.slice();
    let res;
    try {
      toast('🗄️ 대화 ' + gone.length + '개를 보관함에 먼저 올리는 중…', 2500);
      res = await archiveChat('clear-all', gone);
    } catch (err) {
      toast('⚠️ 보관에 실패해 비우지 않았습니다 — ' + ((err && err.message) || '오류') + ' · 잠시 뒤 다시 해 주세요', 7000);
      return;
    }
    const goneIds = new Set(gone.map(function (m) { return String(m.id); }));
    const keptPins = preservePinnedOnPurge(goneIds);
    tombstoneChat(gone.map(function (m) { return m.id; }));
    const t = Date.now();
    const sys = {
      id: rid('m'), kind: 'sys', at: t, rev: t,
      text: (me.name + ' 님이 회의실 대화 ' + n + '개를 비웠습니다 (보관함 ' + res.id + ')' +
        (keptPins ? ' · 📌 공지 ' + keptPins + '건은 안건에 보존' : ''))
    };
    doc.chat.push(sys);
    seenChat.add(sys.id);
    chatShown = CHAT_SHOW_INIT;
    saveLocal(); renderChat(); renderNotice(); renderPins(); dbChatPut(sys); publishState(60);
    toast('회의실 대화 ' + n + '개를 보관하고 비웠습니다 · 보관 ' + res.id, 4200);
  }

  /* ───────────── 회의실 필터: 전체 / @내 멘션·@모두 · 🔍 검색 · 작성자 ───────────── */
  let chatFilter = 'all';
  let chatQuery = '';
  let chatAuthor = '';
  function mentionsAll(text) { return /@모두/.test(String(text || '')); }
  function isCallToMe(m) {
    if (!m || m.kind === 'sys') return false;
    if (m.by === clientId) return false;
    if (!me) return false;
    if (mentionsMe(m.text) || mentionsAll(m.text)) return true;
    if (m.reply && (m.reply.by === clientId || m.reply.nick === me.name)) return true;
    return false;
  }
  function paintFilter() {
    $$('#mentionFilter .seg-btn').forEach(function (b) {
      const on = b.dataset.filter === chatFilter;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const n = doc.chat.filter(isCallToMe).length;
    const c = $('#mineCallCount');
    if (c) { c.hidden = n === 0; c.textContent = String(n); }
  }

  /* 작성자 목록은 대화에 실제로 있는 닉네임만 — 글 많은 사람부터 */
  function chatAuthors() {
    const counts = new Map();
    doc.chat.forEach(function (m) {
      if (!m || m.kind === 'sys') return;
      const n = String(m.nick || '피클');
      counts.set(n, (counts.get(n) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort(function (a, b) { return b[1] - a[1]; })
      .map(function (x) { return x[0]; });
  }
  function paintAuthorOptions() {
    const sel = $('#chatAuthor');
    if (!sel) return;
    const names = chatAuthors();
    if (chatAuthor && names.indexOf(chatAuthor) < 0) chatAuthor = '';
    const html = '<option value="">전체 작성자</option>' + names.map(function (n) {
      const c = doc.chat.filter(function (m) { return m.kind !== 'sys' && String(m.nick || '피클') === n; }).length;
      return '<option value="' + esc(n) + '">' + esc(n) + ' · ' + c + '</option>';
    }).join('');
    if (sel.innerHTML !== html) sel.innerHTML = html;
    if (sel.value !== chatAuthor) sel.value = chatAuthor;
  }
  function hiQuery() { return String(chatQuery || '').trim(); }
  /* 검색어를 노란 표시로 감싼다 (이미 escape 한 문자열에 적용) */
  function hl(s) {
    const safe = esc(s);
    const q = hiQuery();
    if (!q) return safe;
    try {
      const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
      return safe.replace(re, '<mark>$1</mark>');
    } catch (e) { return safe; }
  }
  function msgMatches(m, q, who) {
    if (who && String(m.nick || '') !== who) return false;
    if (!q) return true;
    const hay = (String(m.text || '') + ' ' + String(m.nick || '피클') + ' ' + String((m.reply && m.reply.text) || '')).toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function filteredChat() {
    let list = chatFilter === 'mine' ? doc.chat.filter(isCallToMe) : doc.chat.slice();
    const q = hiQuery().toLowerCase();
    list = list.filter(function (m) { return msgMatches(m, q, chatAuthor); });
    return list;
  }
  function paintSearchCount(list) {
    const x = $('#btnChatSearchClear');
    if (x) x.hidden = !hiQuery();
    const el = $('#chatSearchCount');
    if (!el) return;
    const active = !!hiQuery() || !!chatAuthor || chatFilter === 'mine';
    el.hidden = !active;
    el.textContent = (chatFilter === 'mine' ? '@내 멘션 ' : '') + list.length + '건 / 전체 ' + doc.chat.length + '건';
  }

  let chatShown = CHAT_SHOW_INIT;   // 지금 회의실에 그려 둔 글 수 (최근 N개 + 「이전 대화 더 보기」)
  let chatNewCount = 0;            // 위로 올려 둔 사이 도착한 새 글 수
  let chatViewMarkAt = 0;          // 마지막으로 회의실 맨 아래를 보고 있던 시각
  function chatFiltering() { return !!hiQuery() || !!chatAuthor || chatFilter === 'mine'; }
  function chatAtBottom(log) {
    return !log || (log.scrollHeight - log.scrollTop - log.clientHeight < 90);
  }
  function paintNewChip() {
    const chip = $('#chatNewChip');
    if (!chip) return;
    chip.hidden = chatNewCount <= 0;
    const n = $('#chatNewN');
    if (n) n.textContent = String(chatNewCount);
  }
  function scrollChatBottom() {
    const log = $('#chatLog');
    if (log) log.scrollTop = log.scrollHeight;
    chatViewMarkAt = Date.now();
    chatNewCount = 0;
    paintNewChip();
  }

  function renderChat(opts) {
    const log = $('#chatLog');
    if (!log) return;
    const o = opts || {};
    if (!chatViewMarkAt) chatViewMarkAt = Date.now();   // 처음 열 때 이전 글을 '새 글'로 세지 않는다
    const wasBottom = chatAtBottom(log);
    paintFilter(); paintAuthorOptions();
    const list = filteredChat();
    paintSearchCount(list);
    if (!doc.chat.length) {
      log.innerHTML = '<p class="chat-empty">아직 대화가 없습니다. 인사하고 안건을 올려 보세요 ☕</p>';
    } else if (!list.length) {
      const conds = [];
      if (hiQuery()) conds.push('🔍 "' + esc(hiQuery()) + '"');
      if (chatAuthor) conds.push('작성자 ' + esc(chatAuthor));
      if (chatFilter === 'mine') conds.push('@내 멘션·@모두');
      log.innerHTML = '<p class="chat-empty">' + (conds.length ? conds.join(' · ') + ' 조건에 맞는 글이 없습니다.' : '조건에 맞는 글이 없습니다.') +
        '<br>검색어·작성자 필터를 지우면 모든 대화를 볼 수 있습니다.</p>';
      return;
    } else {
      /* 대화가 많아도 화면이 무거워지지 않게 최근 30개만 먼저 그리고,
         이전 글은 「이전 대화 더 보기」로 불러온다 (검색·@멘션 필터에는 전부 보여 준다). */
      const filtering = chatFiltering();
      const total = list.length;
      const shown = filtering ? total : Math.max(CHAT_SHOW_STEP, Math.min(chatShown, total));
      const visible = filtering ? list : list.slice(Math.max(0, total - shown));
      const hidden = total - visible.length;
      log.innerHTML = (hidden > 0
        ? '<button class="chat-more" type="button" data-more="1">↑ 이전 대화 더 보기 (' + hidden + '건)</button>'
        : '') + chatListHTML(visible);
    }
    if (o.keepScroll) return;
    if (wasBottom) scrollChatBottom();
  }
  /* 「이전 대화 더 보기」 — 보던 자리를 유지한 채 위에 이전 글을 붙인다 */
  function moreChat() {
    const log = $('#chatLog');
    if (!log) return;
    const before = log.scrollHeight;
    const top = log.scrollTop;
    chatShown += CHAT_SHOW_STEP;
    renderChat({ keepScroll: true });
    log.scrollTop = top + (log.scrollHeight - before);
  }
  function setChatFilter(v) {
    chatFilter = v === 'mine' ? 'mine' : 'all';
    renderChat();
    const log = $('#chatLog');
    if (log) log.scrollTop = log.scrollHeight;
  }
  function setChatQuery(v) {
    chatQuery = String(v || '').slice(0, 60);
    const inp = $('#chatSearch');
    if (inp && inp.value !== chatQuery) inp.value = chatQuery;
    renderChat();
    const log = $('#chatLog');
    if (log) log.scrollTop = 0;
  }
  function setChatAuthor(v) {
    chatAuthor = String(v || '');
    renderChat();
    const log = $('#chatLog');
    if (log) log.scrollTop = 0;
  }
  function resetChatFilters() {
    chatQuery = ''; chatAuthor = ''; chatFilter = 'all';
    const q = $('#chatSearch'); if (q) q.value = '';
    const a = $('#chatAuthor'); if (a) a.value = '';
    renderChat();
  }

  function findMsg(id) { return doc.chat.find(function (m) { return m.id === id; }); }

  function setReply(id) {
    const m = findMsg(id);
    if (!m || m.kind === 'sys') return;
    if (!me) { openOnboard(true); return; }
    replyTo = { id: m.id, nick: m.nick || '피클', by: m.by || '', text: m.text };
    if (!String(replyTo.text || '').trim()) {
      const nx = msgImages(m).length, nf = msgFiles(m).length;
      if (nx) replyTo.text = nx > 1 ? '📷 사진 ' + nx + '장' : '📷 사진';
      else if (nf) replyTo.text = '📎 파일 ' + nf + '개';
    }
    const bar = $('#replyBar');
    if (bar) {
      bar.hidden = false;
      $('#replyWho').textContent = (m.nick || '피클') + ' 님의 글';
      $('#replyWhat').textContent = clipText(m.text, 60);
    }
    $$('#chatLog .msg').forEach(function (el) { el.classList.toggle('is-target', el.dataset.msg === id); });
    const inp = $('#chatInput');
    if (inp) inp.focus();
  }
  function clearReply() {
    replyTo = null;
    const bar = $('#replyBar');
    if (bar) bar.hidden = true;
    $$('#chatLog .msg').forEach(function (el) { el.classList.remove('is-target'); });
  }

  function gotoMsg(id) {
    if (!id) return;
    const sel = '#chatLog .msg[data-msg="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]';
    let el = $(sel);
    if (!el && (chatFilter !== 'all' || hiQuery() || chatAuthor)) { resetChatFilters(); el = $(sel); }
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash');
    setTimeout(function () { el.classList.remove('flash'); }, 1400);
  }

  function toggleReact(id, emoji) {
    if (!me) { openOnboard(true); return; }
    const m = findMsg(id);
    if (!m || m.kind === 'sys') return;
    m.react = m.react || {};
    const list = Array.isArray(m.react[emoji]) ? m.react[emoji] : [];
    const i = list.findIndex(function (x) { return x.id === clientId; });
    if (i >= 0) list.splice(i, 1);
    else list.push({ id: clientId, nick: me.name, at: Date.now() });
    if (list.length) m.react[emoji] = list; else delete m.react[emoji];
    m.rev = Date.now();
    saveLocal(); renderChat(); dbChatPut(m); publishState(60);
  }

  /* ───────────── 🖼️ 회의실 사진 첨부 (캔버스로 줄이고 압축해서 Data URL 로) ───────────── */
  const IMG_MAX_COUNT = 20;           // 한 번에 첨부할 수 있는 최대 사진 수
  const IMG_MAX_EDGE = 900;           // 긴 변 최대 900px
  const IMG_QUALITY = 0.75;           // JPEG 시작 품질
  const IMG_MAX_BYTES = 250 * 1024;   // 한 장일 때 압축 목표
  const IMG_POOL_BYTES = 1200 * 1024; // 여러 장일 때 전체 목표(장당 예산을 나눠 잡는다)
  const IMG_SRC_MAX = 15 * 1024 * 1024;
  let pendingImgs = [];               // [{ data, w, h }] — 보내기 전 첨부 대기열(최대 20장)

  function readAsDataURL(file) {
    return new Promise(function (res, rej) {
      const fr = new FileReader();
      fr.onload = function () { res(String(fr.result || '')); };
      fr.onerror = function () { rej(new Error('파일을 읽지 못했습니다')); };
      fr.readAsDataURL(file);
    });
  }
  function loadImgEl(src) {
    return new Promise(function (res, rej) {
      const im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { rej(new Error('이미지를 열지 못했습니다')); };
      im.src = src;
    });
  }
  function drawJpeg(img, maxEdge, q) {
    const sw = img.naturalWidth || img.width || maxEdge;
    const sh = img.naturalHeight || img.height || maxEdge;
    /* 가로·세로 중 긴 변을 maxEdge 에 맞춘다 (세로 사진도 그대로 커지지 않게) */
    const k = Math.min(1, maxEdge / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * k));
    const h = Math.max(1, Math.round(sh * k));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';            // 투명 PNG도 하얀 배경으로 눌러 준다
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { data: cv.toDataURL('image/jpeg', q), w: w, h: h };
  }
  /* 장수에 따라 한 장당 예산을 나눈다 — 20장이면 장당 약 60KB, 1장이면 기존처럼 여유(250KB) */
  function imgTargetBytes(n) {
    if (!n || n <= 1) return IMG_MAX_BYTES;
    return Math.max(40 * 1024, Math.min(110 * 1024, Math.round(IMG_POOL_BYTES / n)));
  }
  /* 긴 변 900px·품질 0.75 로 시작해 목표 용량을 넘으면 품질→크기 순으로 더 줄인다 */
  async function compressChatImage(file, maxBytes) {
    if (!file || !/^image\//.test(String(file.type || ''))) throw new Error('이미지 파일이 아닙니다');
    if (file.size > IMG_SRC_MAX) throw new Error('사진이 너무 큽니다 (15MB 이하)');
    const src = await readAsDataURL(file);
    const img = await loadImgEl(src);
    const target = maxBytes || IMG_MAX_BYTES;
    let edge = IMG_MAX_EDGE, q = IMG_QUALITY;
    let out = drawJpeg(img, edge, q);
    let guard = 0;
    /* Data URL(base64)은 원본 바이트의 약 1.37버 —— 목표 바이트를 그만큼 여유 있게 본다 */
    while (out.data.length > target * 1.37 && guard++ < 12) {
      if (q > 0.55) q = Math.max(0.55, Math.round((q - 0.07) * 100) / 100);
      else edge = Math.max(360, Math.round(edge * 0.85));
      out = drawJpeg(img, edge, q);
    }
    return out;
  }
  function imgKb(dataUrl) { return Math.max(1, Math.round(String(dataUrl || '').length * 0.75 / 1024)); }
  function pendingKbTotal() {
    return pendingImgs.reduce(function (s, p) { return s + imgKb(p.data); }, 0);
  }
  /* 입력창 위 미리보기 — 사진 썸네일 그리드 + 파일 칩 + 개별 ✕ + 카운터 */
  function renderAttach() {
    const bar = $('#attachBar'), grid = $('#attachGrid'), list = $('#attachFiles');
    const meta = $('#attachMeta'), cnt = $('#attachCount'), fcnt = $('#fileCount');
    if (!bar) return;
    const n = pendingImgs.length, fn = pendingFiles.length;
    bar.hidden = n === 0 && fn === 0;
    if (cnt) {
      cnt.hidden = n === 0;
      cnt.textContent = n + ' / ' + IMG_MAX_COUNT + '장';
      cnt.classList.toggle('full', n >= IMG_MAX_COUNT);
    }
    if (fcnt) {
      fcnt.hidden = fn === 0;
      fcnt.textContent = fn + ' / ' + FILE_MAX_COUNT + '개';
      fcnt.classList.toggle('full', fn >= FILE_MAX_COUNT);
    }
    if (meta) {
      const bits = [];
      if (n) bits.push('사진 ' + n + '장 약 ' + pendingKbTotal() + 'KB');
      if (fn) bits.push('파일 ' + fn + '개 ' + fmtBytes(pendingFileBytes()));
      meta.textContent = bits.length ? (bits.join(' · ') + ' · 보내기를 누르면 한 말풍선으로 전송') : '';
    }
    if (grid) {
      grid.hidden = n === 0;
      if (n) {
        const thumbs = pendingImgs.map(function (p, i) {
          return '<div class="ab-item"><img src="' + esc(p.data) + '" alt="첨부 사진 ' + (i + 1) + '">' +
            '<button type="button" class="ab-x" data-abx="' + i + '" title="이 사진 빼기" aria-label="' + (i + 1) + '번째 사진 빼기">✕</button></div>';
        }).join('');
        const add = n < IMG_MAX_COUNT
          ? '<button type="button" class="ab-add" data-abadd="1" title="사진 더 고르기" aria-label="사진 더 고르기">＋</button>'
          : '';
        grid.innerHTML = thumbs + add;
        grid.scrollTop = grid.scrollHeight;
      } else {
        grid.innerHTML = '';
      }
    }
    if (list) {
      list.hidden = fn === 0;
      if (fn) list.innerHTML = fileChipsHTML(); else list.innerHTML = '';
    }
  }
  function clearAttach() {
    pendingImgs = [];
    pendingFiles = [];
    renderAttach();
    const fi = $('#chatImgInput');
    if (fi) fi.value = '';
    const ff = $('#chatFileInput');
    if (ff) ff.value = '';
  }
  function removeAttachAt(i) {
    const k = parseInt(i, 10);
    if (!(k >= 0) || k >= pendingImgs.length) return;
    pendingImgs.splice(k, 1);
    renderAttach();
  }
  /* 파일 여러 장을 받아 하나씩 압축해 대기열에 쌓는다 (최대 20장) */
  async function attachChatImages(files) {
    if (!files || !files.length) return;
    if (!me) { openOnboard(true); return; }
    const list = Array.prototype.slice.call(files).filter(function (f) {
      return f && /^image\//.test(String(f.type || ''));
    });
    if (!list.length) { toast('🖼️ 이미지 파일만 첨부할 수 있습니다', 3200); return; }
    const room = IMG_MAX_COUNT - pendingImgs.length;
    if (room <= 0) {
      toast('🖼️ 사진은 한 번에 최대 ' + IMG_MAX_COUNT + '장까지입니다 (지금 가득 찼습니다)', 3600);
      return;
    }
    const take = list.slice(0, room);
    if (list.length > room) {
      toast('🖼️ 최대 ' + IMG_MAX_COUNT + '장까지만 첨부됩니다 (' + (list.length - room) + '장 제외)', 3800);
    }
    const target = imgTargetBytes(Math.min(IMG_MAX_COUNT, pendingImgs.length + take.length));
    const failed = [];
    for (let i = 0; i < take.length; i++) {
      toast('🖼️ 사진 줄이는 중… ' + (i + 1) + '/' + take.length, 2000);
      try {
        const out = await compressChatImage(take[i], target);
        pendingImgs.push(out);
        renderAttach();
      } catch (err) {
        failed.push((err && err.message) || '사진을 첨부하지 못했습니다');
      }
    }
    if (pendingImgs.length) {
      const msg = '🖼️ 사진 ' + pendingImgs.length + '장 첨부 · 약 ' + pendingKbTotal() + 'KB';
      toast(failed.length ? msg + ' (' + failed.length + '장 실패: ' + failed[0] + ')' : msg, 2600);
      const ta = $('#chatInput');
      if (ta) ta.focus();
    } else if (failed.length) {
      toast('🖼️ ' + failed[0], 4000);
    }
  }
  function attachChatImage(file) { return attachChatImages(file ? [file] : []); }
  /* 붙여넣기: 이미지 여러 장을 한꺼번에 (스크린샷 여러 장 등) — 이미지가 아닌 파일은 📎 파일로 */
  function pickImageFromPaste(e) {
    const cd = e && e.clipboardData;
    if (!cd) return false;
    const items = cd.items || [];
    const pics = [], docs = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || it.kind !== 'file') continue;
      const f = it.getAsFile ? it.getAsFile() : null;
      if (!f) continue;
      if (/^image\//.test(String(it.type || f.type || ''))) pics.push(f);
      else docs.push(f);
    }
    if (!pics.length && !docs.length) return false;
    e.preventDefault();
    if (pics.length) attachChatImages(pics);
    if (docs.length) attachChatFiles(docs);
    return true;
  }

  /* ───────────── 📎 회의실 파일 첨부 (PDF·TXT·MD·CSV·문서 … AI가 바로 읽는 규격) ─────────────
     state/chatMap/{id} 에 files:[{name,size,mime,textPreview,dataUrl}] 로 저장한다.
     텍스트 파일은 본문을 textPreview(최대 50,000자)에 담아 두므로, 화면 없이 DB만 읽는
     다른 AI 피클도 파일 내용을 바로 읽고 분석·답변할 수 있다. */
  const FILE_MAX_COUNT = 10;                  // 한 번에 첨부할 수 있는 최대 파일 수
  const FILE_TEXT_MAX = 50000;                // textPreview 에 담는 본문 최대 글자 수
  const FILE_MAX_BYTES = 1.5 * 1024 * 1024;   // 파일 1개 상한
  const FILE_POOL_BYTES = 2 * 1024 * 1024;    // 한 말풍선 합계 상한
  const FILE_TEXT_EXT = ['txt', 'text', 'md', 'markdown', 'mdx', 'csv', 'tsv', 'json', 'jsonl', 'ndjson',
    'xml', 'html', 'htm', 'xhtml', 'css', 'scss', 'less', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'vue', 'svelte',
    'py', 'ipynb', 'log', 'yml', 'yaml', 'ini', 'cfg', 'conf', 'env', 'toml', 'properties', 'sql', 'sh', 'bash',
    'zsh', 'bat', 'cmd', 'ps1', 'java', 'c', 'h', 'cc', 'cpp', 'hpp', 'cs', 'go', 'rb', 'php', 'rs', 'swift',
    'kt', 'kts', 'scala', 'lua', 'pl', 'r', 'm', 'dart', 'tex', 'srt', 'vtt', 'gitignore', 'dockerfile', 'gradle'];
  let pendingFiles = [];                     // [{ name, size, mime, textPreview, dataUrl }] — 보내기 전 대기열

  function fileExt(name) {
    const m = /\.([A-Za-z0-9]{1,8})$/.exec(String(name || '').trim());
    return m ? m[1].toLowerCase() : '';
  }
  function isTextLike(name, mime) {
    const mt = String(mime || '').toLowerCase();
    if (/^text\//.test(mt)) return true;
    if (/^application\/(json|ld\+json|xml|javascript|x-javascript|x-yaml|yaml|x-sh|sql|x-httpd-php|x-ndjson)$/.test(mt)) return true;
    if (mt === 'image/svg+xml') return true;
    const ext = fileExt(name);
    return !!ext && FILE_TEXT_EXT.indexOf(ext) >= 0;
  }
  function fileKindOf(f) {
    const ext = fileExt(f && f.name);
    const mt = String((f && f.mime) || '').toLowerCase();
    if (ext === 'pdf' || mt === 'application/pdf') return 'pdf';
    if (isTextLike(f && f.name, mt)) return 'text';
    return 'other';
  }
  function fileCanView(f) {
    if (String((f && f.textPreview) || '').trim()) return true;
    return fileKindOf(f) === 'pdf' && !!(f && f.dataUrl);
  }
  function fileIcon(f) {
    const ext = fileExt(f && f.name);
    const mt = String((f && f.mime) || '').toLowerCase();
    if (ext === 'pdf' || mt === 'application/pdf') return '📕';
    if (/^(docx?|hwp|hwpx|odt|rtf|pages)$/.test(ext)) return '📘';
    if (/^(xlsx?|csv|tsv|ods|numbers)$/.test(ext)) return '📗';
    if (/^(pptx?|odp|key)$/.test(ext)) return '📙';
    if (/^(zip|rar|7z|tar|gz|tgz)$/.test(ext)) return '🗜️';
    if (isTextLike(f && f.name, mt)) return '📄';
    if (/^(png|jpe?g|gif|webp|svg|bmp|heic)$/.test(ext)) return '🖼️';
    return '📎';
  }
  function fmtBytes(n) {
    const b = Math.max(0, Number(n) || 0);
    if (b < 1024) return b + 'B';
    if (b < 1024 * 1024) return (Math.round((b / 1024) * 10) / 10) + 'KB';
    return (Math.round((b / 1024 / 1024) * 10) / 10) + 'MB';
  }
  function clipPreview(t) {
    const s = String(t == null ? '' : t)
      .replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/[ \t]+\n/g, '\n');
    return s.slice(0, FILE_TEXT_MAX);
  }
  function readAsTextFile(file) {
    return new Promise(function (res, rej) {
      const fr = new FileReader();
      fr.onload = function () { res(String(fr.result || '')); };
      fr.onerror = function () { rej(new Error('본문을 읽지 못했습니다')); };
      fr.readAsText(file, 'utf-8');
    }).then(function (txt) {
      /* 한글 CSV·TXT 가 EUC-KR 이면 깨져서 들어온다 — 깨진 글자가 많으면 한 번 더 읽어 본다 */
      const bad = (txt.match(/\uFFFD/g) || []).length;
      if (bad < 3 || bad < txt.length * 0.01) return txt;
      return new Promise(function (res) {
        const fr = new FileReader();
        fr.onload = function () { res(String(fr.result || '')); };
        fr.onerror = function () { res(txt); };
        try { fr.readAsText(file, 'euc-kr'); } catch (e) { res(txt); }
      });
    });
  }

  /* ── PDF 본문 가벼운 추출 (외부 라이브러리 없이) ──
     FlateDecode 스트림을 브라우저 내장 DecompressionStream 으로 풀고, 텍스트 객체(BT~ET)
     안의 문자열만 모은다. CID 폰트 등 풀리지 않는 PDF 는 조용히 포기하고 미리보기·다운로드만 제공한다. */
  function bytesToLatin1(bytes) {
    let out = '';
    const CH = 8192;
    for (let i = 0; i < bytes.length; i += CH) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    }
    return out;
  }
  async function inflateBytes(bytes, raw) {
    if (typeof DecompressionStream === 'undefined' || typeof Blob === 'undefined' || typeof Response === 'undefined') return null;
    try {
      const ds = new DecompressionStream(raw ? 'deflate-raw' : 'deflate');
      const ab = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
      return new Uint8Array(ab);
    } catch (e) { return null; }
  }
  function pdfStreamsText(s) {
    let out = '', inText = false, i = 0;
    while (i < s.length) {
      const c = s.charAt(i);
      if (!inText) {
        if (c === 'B' && s.charAt(i + 1) === 'T') { inText = true; out += '\n'; i += 2; continue; }
        i++; continue;
      }
      if (c === 'E' && s.charAt(i + 1) === 'T') { inText = false; out += '\n'; i += 2; continue; }
      if (c === '(') {
        let j = i + 1, depth = 1, t = '';
        while (j < s.length && depth > 0) {
          const d = s.charAt(j);
          if (d === '\\') {
            const n = s.charAt(j + 1);
            if (n === 'n' || n === 'r') { t += '\n'; j += 2; continue; }
            if (n === 't') { t += '\t'; j += 2; continue; }
            if (n === 'b' || n === 'f' || n === '\n') { j += 2; continue; }
            if (n === '\r') { j += (s.charAt(j + 2) === '\n' ? 3 : 2); continue; }
            if (n >= '0' && n <= '7') {
              let o = n, k = j + 2;
              while (k < s.length && o.length < 3 && s.charAt(k) >= '0' && s.charAt(k) <= '7') { o += s.charAt(k); k++; }
              t += String.fromCharCode(parseInt(o, 8)); j = k; continue;
            }
            t += n; j += 2; continue;
          }
          if (d === '(') depth++;
          else if (d === ')') { depth--; if (depth === 0) { j++; break; } }
          t += d; j++;
        }
        out += t;
        i = j; continue;
      }
      if (c === 'T' && /[dD*]/.test(s.charAt(i + 1))) { out += '\n'; i += 2; continue; }
      if (c === "'" || c === '"') { out += '\n'; i++; continue; }
      i++;
    }
    return out;
  }
  function looksLikeText(s) {
    const t = String(s || '');
    if (t.replace(/\s/g, '').length < 20) return '';
    let good = 0, total = 0;
    for (let i = 0; i < t.length && total < 6000; i++) {
      const code = t.charCodeAt(i);
      total++;
      if (code === 9 || code === 10 || code === 13 || (code >= 32 && code < 0xD800) ||
        (code >= 0xAC00 && code <= 0xD7A3) || (code >= 0x3131 && code <= 0x318E)) good++;
    }
    return total && good / total >= 0.7 ? t : '';
  }
  async function pdfTextExtract(buf) {
    try {
      const bytes = new Uint8Array(buf);
      const latin = bytesToLatin1(bytes);
      let out = '', m, guard = 0;
      const re = /stream\r?\n/g;
      while ((m = re.exec(latin)) && guard++ < 40) {
        const start = m.index + m[0].length;
        const end = latin.indexOf('endstream', start);
        if (end < 0) break;
        const head = latin.slice(Math.max(0, m.index - 600), m.index);
        if (/\/FlateDecode/.test(head)) {
          let e2 = end;
          while (e2 > start && (bytes[e2 - 1] === 10 || bytes[e2 - 1] === 13)) e2--;
          let inf = await inflateBytes(bytes.subarray(start, e2), false);
          if (!inf) inf = await inflateBytes(bytes.subarray(start, e2), true);
          if (inf) {
            const txt = bytesToLatin1(inf);
            if (/\bBT\b/.test(txt) && /T[jJ'"]/.test(txt)) out += pdfStreamsText(txt) + '\n';
          }
        } else if (!/\/Filter/.test(head)) {
          const txt = latin.slice(start, end);
          if (/\bBT\b/.test(txt) && /T[jJ'"]/.test(txt)) out += pdfStreamsText(txt) + '\n';
        }
        re.lastIndex = end + 9;
        if (out.length > FILE_TEXT_MAX * 2) break;
      }
      const clean = looksLikeText(clipPreview(out));
      return clean ? clean.trim() : '';
    } catch (e) { return ''; }
  }

  /* 파일 하나를 저장 규격(rec)으로 — 원본 dataUrl + 텍스트/PDF 본문 미리보기 */
  async function makeFileRecord(file, name) {
    const rec = { name: name, size: file.size || 0, mime: String(file.type || ''), textPreview: '', dataUrl: '' };
    try { rec.dataUrl = await readAsDataURL(file); } catch (e) { rec.dataUrl = ''; }
    if (isTextLike(name, rec.mime)) {
      try { rec.textPreview = clipPreview(await readAsTextFile(file)); } catch (e) { /* 본문을 못 읽어도 파일은 첨부 */ }
    } else if (fileKindOf(rec) === 'pdf') {
      try {
        rec.textPreview = await pdfTextExtract(await file.arrayBuffer());
      } catch (e) { rec.textPreview = ''; }
    }
    return rec;
  }

  /* 파일 여러 개를 받아 하나씩 읽어 대기열에 쌓는다 (최대 10개 · 파일당 1.5MB · 합계 2MB) */
  async function attachChatFiles(files) {
    if (!files || !files.length) return;
    if (!me) { openOnboard(true); return; }
    const list = Array.prototype.slice.call(files).filter(function (f) {
      return f && !/^image\//.test(String(f.type || ''));
    });
    if (!list.length) { toast('📎 사진은 🖼️ 버튼으로 첨부해 주세요'); return; }
    const room = FILE_MAX_COUNT - pendingFiles.length;
    if (room <= 0) { toast('📎 파일은 한 번에 최대 ' + FILE_MAX_COUNT + '개까지입니다 (지금 가득 찼습니다)', 3600); return; }
    const take = list.slice(0, room);
    if (list.length > room) toast('📎 최대 ' + FILE_MAX_COUNT + '개까지만 첨부됩니다 (' + (list.length - room) + '개 제외)', 3800);
    let used = pendingFiles.reduce(function (s, f) { return s + (f.size || 0); }, 0);
    const failed = [];
    for (let i = 0; i < take.length; i++) {
      const file = take[i];
      const name = String(file.name || ('파일' + (i + 1))).slice(0, 120);
      if ((file.size || 0) > FILE_MAX_BYTES) { failed.push(name + ' — 1.5MB가 넘습니다'); continue; }
      if (used + (file.size || 0) > FILE_POOL_BYTES) { failed.push(name + ' — 한 말풍선 합계 2MB를 넘습니다'); continue; }
      toast('📎 ' + clipText(name, 22) + ' 여는 중… (' + (i + 1) + '/' + take.length + ')', 1800);
      try {
        const rec = await makeFileRecord(file, name);
        pendingFiles.push(rec);
        used += (file.size || 0);
        renderAttach();
      } catch (err) {
        failed.push(name + ' — ' + ((err && err.message) || '읽지 못했습니다'));
      }
    }
    if (pendingFiles.length) {
      const ai = pendingFiles.filter(function (f) { return String(f.textPreview || '').trim(); }).length;
      toast('📎 파일 ' + pendingFiles.length + '개 첨부 · ' + fmtBytes(used) +
        (ai ? ' · AI가 읽는 파일 ' + ai + '개' : '') +
        (failed.length ? ' (' + failed.length + '개 제외)' : ''), 3200);
      const ta = $('#chatInput');
      if (ta) ta.focus();
    } else if (failed.length) {
      toast('📎 ' + failed[0], 4400);
    }
  }
  function removeFileAt(i) {
    const k = parseInt(i, 10);
    if (!(k >= 0) || k >= pendingFiles.length) return;
    pendingFiles.splice(k, 1);
    renderAttach();
  }
  function pendingFileBytes() { return pendingFiles.reduce(function (s, f) { return s + (f.size || 0); }, 0); }
  /* 입력창 위 파일 칩 — 아이콘·파일명·용량·AI 읽기 표시·✕ */
  function fileChipSubHTML(f) {
    const ext = (fileExt(f.name) || 'file').toUpperCase().slice(0, 6);
    const bits = [ext, fmtBytes(f.size)];
    const tp = String(f.textPreview || '').trim();
    if (tp) bits.push('🤖 AI가 본문 ' + tp.length.toLocaleString('ko-KR') + '자를 읽습니다');
    else if (fileKindOf(f) === 'pdf') bits.push('본문 추출 없음 · 미리보기');
    else bits.push('다운로드');
    return bits.map(esc).join(' · ');
  }
  function fileChipsHTML() {
    return pendingFiles.map(function (f, i) {
      return '<li class="ab-file"><span class="af-ico" aria-hidden="true">' + fileIcon(f) + '</span>' +
        '<span class="af-body"><b class="af-name" title="' + esc(f.name) + '">' + esc(f.name) + '</b>' +
        '<span class="af-sub">' + fileChipSubHTML(f) + '</span></span>' +
        '<button type="button" class="af-x" data-fabx="' + i + '" title="이 파일 빼기" aria-label="' + esc(f.name) + ' 빼기">✕</button></li>';
    }).join('');
  }
  /* 말풍선 안 파일 카드 — 아이콘·파일명·용량·AI 읽기 가능·내용 보기·다운로드 */
  function fileCardsHTML(m, files) {
    const cards = files.map(function (f, i) {
      const ext = (fileExt(f.name) || 'file').toUpperCase().slice(0, 6);
      const ai = String(f.textPreview || '').trim()
        ? '<span class="fc-ai" title="AI 피클이 이 내용을 바로 읽을 수 있습니다">🤖 AI 읽기 가능</span>' : '';
      return '<div class="file-card" data-filecard="' + esc(m.id) + ':' + i + '">' +
        '<span class="fc-ico" aria-hidden="true">' + fileIcon(f) + '</span>' +
        '<span class="fc-body"><b class="fc-name" title="' + esc(f.name) + '">' + esc(f.name) + '</b>' +
          '<span class="fc-sub">' + esc(ext + ' · ' + fmtBytes(f.size)) + '</span>' + ai + '</span>' +
        '<span class="fc-acts">' +
          (fileCanView(f) ? '<button class="fc-btn" type="button" data-fileview="' + esc(m.id) + ':' + i + '" title="내용 보기">👁️ <span class="fc-l">내용</span></button>' : '') +
          '<button class="fc-btn" type="button" data-filedl="' + esc(m.id) + ':' + i + '" title="다운로드">⬇️ <span class="fc-l">저장</span></button>' +
        '</span></div>';
    }).join('');
    return '<div class="file-list">' + cards + '</div>';
  }

  /* ── 파일 내용 보기 모달 · 다운로드 ── */
  let fmKey = null, fmBlobUrl = '';
  function revokeFmBlob() {
    if (fmBlobUrl) { try { URL.revokeObjectURL(fmBlobUrl); } catch (e) { /* */ } fmBlobUrl = ''; }
  }
  function msgFileAt(key) {
    const s = String(key || '');
    const i = s.lastIndexOf(':');
    if (i < 0) return null;
    const m = findMsg(s.slice(0, i));
    const files = msgFiles(m);
    const f = files[parseInt(s.slice(i + 1), 10) || 0];
    if (!m || !f) return null;
    return { m: m, f: f };
  }
  function blobUrlOfFile(f) {
    if (!f || !f.dataUrl) return Promise.resolve('');
    return fetch(f.dataUrl).then(function (r) { return r.blob(); })
      .then(function (b) { return URL.createObjectURL(b); });
  }
  async function openFileView(key) {
    const hit = msgFileAt(key);
    if (!hit) return;
    const f = hit.f, m = hit.m;
    const modal = $('#fileModal'), body = $('#fmBody'), nm = $('#fmName'), meta = $('#fmMeta');
    const ico = $('#fmIco'), openA = $('#fmOpen'), foot = $('#fmFoot');
    const cpBtn = $('#fmCopy');
    if (!modal || !body) return;
    fmKey = key;
    revokeFmBlob();
    modal.hidden = false;
    if (cpBtn) cpBtn.hidden = true;
    if (nm) nm.textContent = f.name || '파일';
    if (meta) meta.textContent = ((fileExt(f.name) || 'FILE').toUpperCase()) + ' · ' + fmtBytes(f.size) + ' · ' + (m.nick || '피클') + ' · ' + nowStr(m.at);
    if (ico) ico.textContent = fileIcon(f);
    if (openA) { openA.hidden = true; openA.removeAttribute('href'); }
    if (foot) { foot.hidden = true; foot.textContent = ''; }
    body.innerHTML = '<p class="fm-note">여는 중…</p>';
    const tp = String(f.textPreview || '');
    if (tp.trim()) {
      body.innerHTML = '<pre class="fm-pre">' + esc(tp) + '</pre>';
      if (cpBtn) cpBtn.hidden = false;
      if (foot && tp.length >= FILE_TEXT_MAX) {
        foot.hidden = false;
        foot.textContent = '앞 ' + FILE_TEXT_MAX.toLocaleString('ko-KR') + '자까지 저장했습니다 · 전체 내용은 다운로드해서 보세요';
      }
      /* PDF는 본문이 추출됐어도 원본 페이지를 새 창으로 열 수 있게 */
      if (fileKindOf(f) === 'pdf' && f.dataUrl) {
        try {
          fmBlobUrl = await blobUrlOfFile(f);
          if (openA && fmKey === key) { openA.href = fmBlobUrl; openA.hidden = false; }
        } catch (e) { /* */ }
      }
      return;
    }
    if (fileKindOf(f) === 'pdf' && f.dataUrl) {
      try {
        fmBlobUrl = await blobUrlOfFile(f);
        if (fmKey !== key) return;
        body.innerHTML = '<iframe class="fm-pdf" src="' + esc(fmBlobUrl) + '" title="PDF 미리보기"></iframe>';
        if (openA) { openA.href = fmBlobUrl; openA.hidden = false; }
        if (foot) { foot.hidden = false; foot.textContent = 'PDF 본문은 자동으로 글로 추출되지 않았습니다 · 다운로드하거나 AI 피클에게 파일을 직접 전달해 주세요'; }
      } catch (e) {
        body.innerHTML = '<p class="fm-note">PDF를 열지 못했습니다 · ⬇️ 다운로드해서 확인해 주세요</p>';
      }
      return;
    }
    body.innerHTML = '<p class="fm-note">이 형식은 브라우저에서 내용을 보여 줄 수 없습니다 (HWP·DOCX·XLSX·ZIP 등) · ⬇️ 다운로드해서 확인해 주세요</p>';
  }
  function closeFileView() {
    const modal = $('#fileModal'), body = $('#fmBody');
    if (modal) modal.hidden = true;
    if (body) body.innerHTML = '';
    revokeFmBlob();
    fmKey = null;
  }
  function triggerDownload(href, name) {
    const a = document.createElement('a');
    a.href = href; a.download = name || 'file'; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 0);
  }
  function downloadMsgFile(key) {
    const hit = msgFileAt(key);
    if (!hit) return;
    const f = hit.f;
    if (/^data:/.test(String(f.dataUrl || ''))) {
      triggerDownload(f.dataUrl, f.name);
      toast('📎 ' + clipText(f.name, 24) + ' 다운로드');
      return;
    }
    const tp = String(f.textPreview || '');
    if (tp) {
      const url = URL.createObjectURL(new Blob([tp], { type: 'text/plain;charset=utf-8' }));
      triggerDownload(url, f.name);
      setTimeout(function () { URL.revokeObjectURL(url); }, 6000);
      toast('📎 ' + clipText(f.name, 24) + ' 저장 (본문 일부)');
      return;
    }
    toast('📎 이 파일은 저장할 원본이 없습니다', 3200);
  }

  /* ───────────── 🖼️ 사진 크게 보기 (라이트박스 · 여러 장 넘기기) ───────────── */
  let lbList = [], lbIdx = 0, lbMsg = null;
  function openLightbox(id, idx) {
    const m = findMsg(id);
    if (!m) return;
    const pics = msgImages(m);
    if (!pics.length) return;
    const modal = $('#imgModal'), img = $('#lbImg');
    if (!modal || !img) return;
    lbMsg = m; lbList = pics;
    lbIdx = clamp(parseInt(idx, 10) || 0, 0, pics.length - 1);
    paintLightbox();
    modal.hidden = false;
  }
  function paintLightbox() {
    const img = $('#lbImg'), meta = $('#lbMeta'), cnt = $('#lbCount');
    if (!img || !lbMsg || !lbList.length) return;
    img.src = lbList[lbIdx];
    const sz = msgImgSize(lbMsg, lbIdx);
    if (meta) {
      meta.textContent = (lbMsg.nick || '피클') + ' · ' + nowStr(lbMsg.at) +
        (sz.w ? ' · ' + sz.w + '×' + sz.h : '') + ' · ' + imgKb(lbList[lbIdx]) + 'KB';
    }
    if (cnt) cnt.textContent = lbList.length > 1 ? (lbIdx + 1) + ' / ' + lbList.length : '';
    const many = lbList.length > 1;
    const prev = $('#btnLbPrev'), next = $('#btnLbNext');
    if (prev) prev.hidden = !many;
    if (next) next.hidden = !many;
  }
  function lbStep(d) {
    if (lbList.length < 2) return;
    lbIdx = (lbIdx + d + lbList.length) % lbList.length;
    paintLightbox();
  }
  function closeLightbox() {
    const modal = $('#imgModal'), img = $('#lbImg');
    if (modal) modal.hidden = true;
    if (img) img.removeAttribute('src');
    lbList = []; lbIdx = 0; lbMsg = null;
  }

  async function sendChat(text) {
    if (!me) return;
    let body = clipTextKeep(text, CHAT_TEXT_MAX);
    /* 🛡️ 민감정보가 들어 있으면 보내기 전에 한 번 묻는다 — 가려서 / 그대로 / 취소 */
    if (body && maskOn) {
      const kinds = maskKinds(body);
      if (kinds.length) {
        const pick = await askPrivacy(body);
        if (pick === 'cancel') {
          const ta = $('#chatInput');
          if (ta && !ta.value) { ta.value = text; if (ta._grow) ta._grow(); paintMentionPop(); paintPrivacyHint(); }
          return;
        }
        if (pick === 'mask') { body = maskText(body); toast('🙈 민감정보를 가려서 보냈습니다'); }
      }
    }
    const imgs = pendingImgs.slice();
    const files = pendingFiles.slice();
    if (!body && !imgs.length && !files.length) return;
    const now = Date.now();
    const msg = {
      id: rid('m'), by: clientId, nick: me.name, style: styleOf(me), consonant: me.consonant || '',
      color: me.color, exp: me.exp || 'smile', text: body, at: now, rev: now
    };
    if (imgs.length === 1) {
      msg.image = imgs[0].data; msg.imgW = imgs[0].w; msg.imgH = imgs[0].h;
    } else if (imgs.length > 1) {
      msg.imgs = imgs.map(function (p) { return p.data; });
      msg.imgSizes = imgs.map(function (p) { return [p.w, p.h]; });
      msg.imgW = imgs[0].w; msg.imgH = imgs[0].h;   // 옛 화면은 첫 장만 크게 보여 준다
      msg.image = imgs[0].data;
    }
    /* 📎 파일 — name·size·mime·textPreview·dataUrl 만 남긴다 (다른 피클 AI가 읽는 규격) */
    if (files.length) {
      msg.files = files.map(function (f) {
        return {
          name: String(f.name || 'file').slice(0, 120), size: f.size || 0,
          mime: String(f.mime || ''), textPreview: String(f.textPreview || '').slice(0, FILE_TEXT_MAX),
          dataUrl: String(f.dataUrl || '')
        };
      });
    }
    if (replyTo) {
      const tail = imgs.length ? '📷 사진' + (imgs.length > 1 ? ' ' + imgs.length + '장' : '') : (files.length ? '📎 파일 ' + files.length + '개' : '');
      msg.reply = { id: replyTo.id, nick: replyTo.nick, by: replyTo.by, text: clipText(replyTo.text || tail || '메시지', 120) };
      const tag = '@' + replyTo.nick;
      if (body && String(body).toLowerCase().indexOf(tag.toLowerCase()) < 0) msg.text = tag + ' ' + body;
    }
    /* 내가 마지막으로 맨 아래를 보고 있던 뒤에 온 글 — 보내기 전에 함께 알려 준다 */
    const unseen = doc.chat.filter(function (m) {
      return m && m.kind !== 'sys' && m.by !== clientId && (m.at || 0) > chatViewMarkAt;
    });
    /* 📝 초안 모드 — 다음 글에 [초안] 표시를 붙이고 검수 AI 2명에게 검토를 요청한다 */
    if (draftMode) {
      msg.draft = true;
      const t = String(msg.text || '').trim();
      if (t && !/^\s*\[초안\]/.test(t)) msg.text = '[초안] ' + t;
      else if (!t) msg.text = '[초안]';
      setDraftMode(false);
    }
    const over = pushChat(msg);
    clearReply();
    clearAttach();
    saveLocal(); renderChat();
    scrollChatBottom();
    if (unseen.length) {
      toast('그 사이 새 메시지 ' + unseen.length + '건이 왔습니다 — 내 글과 함께 아래에 반영했습니다', 4200);
    }
    /* 글 한 건만 자기 경로에 원자적으로 쓴다 — 다른 피클의 동시 입력과 섞이지 않는다 */
    dbChatPut(msg);
    publishState(60);
    if (over > 0) toast('오래된 메시지 ' + over + '개를 자동 정리했습니다 (최대 ' + CHAT_MAX + '개 보관)', 3400);
    if (msg.draft) requestReview(msg);
    if (mentionsAI(msg.text)) askAI(msg.text, msg);
  }

  /* ───────────── 📌 공지 고정 ───────────── */
  function renderNotice() {
    const bar = $('#noticeBanner');
    if (!bar) return;
    const n = doc.notice;
    if (!n || !n.text) { bar.hidden = true; return; }
    bar.hidden = false;
    const t = $('#noticeText');
    if (t) t.textContent = shownText(n.text, 'notice');
    const w = $('#noticeWho');
    if (w) w.textContent = '— ' + (n.nick || '피클') + ' · ' + nowStr(n.at);
    const u = $('#btnNoticeUnpin');
    if (u) u.hidden = false;
  }
  function pinNotice(m) {
    if (!me) { openOnboard(true); return; }
    if (!m || m.kind === 'sys') return;
    doc.notice = {
      id: rid('n'), msgId: m.id, text: clipTextKeep(m.text, 400),
      nick: m.nick || '피클', by: m.by || '', at: Date.now()
    };
    saveLocal(); renderNotice(); renderChat();
    if (net.mode === 'firebase') fbPutPath('/state/notice.json', doc.notice); else publishState(60);
    toast('📌 회의실 상단에 공지로 고정했습니다', 3000);
  }
  function unpinNotice() {
    if (!doc.notice) return;
    doc.notice = null;
    saveLocal(); renderNotice(); renderChat();
    if (net.mode === 'firebase') fbDelPath('/state/notice.json'); else publishState(60);
    toast('📌 공지를 내렸습니다');
  }

  /* ───────────── 👤 담당자 (이름 기준) ───────────── */
  let workFilter = 'all';      // 'all' | '__none' | 담당자 이름
  function colorForName(name) {
    const palette = COLORS.map(function (c) { return c.v; });
    let h = 0;
    const s = String(name || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return palette[h % palette.length];
  }
  function assigneePerson(name) {
    const n = String(name || '').trim();
    if (!n) return null;
    const pool = liveMembers().concat(doc.roster || []);
    return pool.find(function (p) { return p && p.name === n; }) || null;
  }
  /* 담당자 이름 → 배지 색·헤어. 접속 중·최근 명단에 있으면 그 사람 캐릭터로 그린다 */
  function assigneeMeta(name) {
    const n = String(name || '').trim();
    if (!n || n === '미지정') return { name: '', color: '#7C5CFF', style: DEFAULT_PROFILE.style };
    const p = assigneePerson(n);
    return {
      name: n,
      color: p ? validColor(p.color) : colorForName(n),
      style: p ? styleOf(p) : DEFAULT_PROFILE.style
    };
  }
  function taskAssignees() {
    const out = [];
    doc.tasks.forEach(function (t) {
      const n = String(t.assignee || '').trim();
      if (n && out.indexOf(n) < 0) out.push(n);
    });
    return out;
  }
  /* 회의실 글에 @멘션이 있으면 담당자 이름을 추론한다 (@세라 → 세라) */
  function guessAssignee(text) {
    const s = String(text || '');
    if (s.indexOf('@') < 0) return '';
    const pool = ASSIGNEES.filter(function (n) { return n !== '미지정'; })
      .concat(liveMembers().map(function (p) { return p.name || ''; }))
      .concat((doc.roster || []).map(function (r) { return r.name || ''; }));
    let best = '';
    Array.from(new Set(pool.filter(Boolean))).forEach(function (n) {
      const re = new RegExp('@\\s*' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      if (re.test(s) && n.length > best.length) best = n;
    });
    return best;
  }

  /* ───────────── 💻 말풍선 → 작업실 일감 ───────────── */
  function addTaskRecord(title, extra) {
    const t = Object.assign({
      id: rid('t'), title: clipTextKeep(title, 120), status: 'todo', by: clientId, nick: me ? me.name : '',
      link: '', assignee: '', assigneeId: '', assigneeColor: '', assigneeStyle: '', assigneeConsonant: '',
      at: Date.now(), updatedAt: Date.now()
    }, extra || {});
    doc.tasks.push(t);
    dbTaskPut(t);
    return t;
  }
  function sendMsgToWork(m) {
    if (!me) { openOnboard(true); return; }
    if (!m || m.kind === 'sys') return;
    const title = clipTextKeep(String(m.text).replace(/^(\s*@\S+)+\s*/, ''), 120) ||
      (msgFiles(m).length ? ('📎 ' + msgFiles(m).map(function (f) { return f.name; }).join(', '))
        : (msgImages(m).length ? '📷 사진' : '(내용 없음)'));
    /* 💬 글에 멘션이 있으면 담당자를 자동으로 채운다 */
    const who = guessAssignee(m.text);
    const meta = assigneeMeta(who);
    addTaskRecord(title, {
      fromMsg: m.id, fromNick: m.nick || '',
      assignee: who, assigneeColor: meta.color, assigneeStyle: meta.style
    });
    saveLocal(); renderWork(); publishState(60);
    toast('💻 작업실 「오늘 할 일」에 추가했습니다' + (who ? ' · 담당자 ' + who + ' (멘션에서 자동 지정)' : '') + ' · ' + clipText(title, 24), 3600);
  }

  /* 📌 안건 카드의 ✅ 확인 체크 — 방에 있는 피클마다 확인/미확인 */
  function pinAckHTML(p) {
    /* 확인 대상 = 지금 방에 있는 피클 + (나갔어도) 이미 확인을 남긴 피클 */
    const members = pinMembers();
    const acks = targetAcks(p.id);
    Object.keys(acks).forEach(function (k) {
      const nm = (acks[k] && acks[k].name) || k;
      if (!nm) return;
      if (members.some(function (x) { return nickKeyOf(x) === nickKeyOf(nm); })) return;
      members.push(nm);
    });
    if (!members.length) return '<div class="pin-acks"><span class="pa-empty">확인할 피클이 아직 없습니다 (접속하면 여기에 표시)</span></div>';
    const done = members.filter(function (n) { return ackedBy(p.id, n); });
    const allDone = done.length >= members.length;
    const chips = members.slice(0, 8).map(function (n) {
      const ok = ackedBy(p.id, n);
      const rec = targetAcks(p.id)[nickKeyOf(n)] || null;
      return '<span class="pa-chip' + (ok ? ' ok' : '') + '" title="' + esc(n) + (ok ? ' · 확인 ' + agoStr(rec && rec.at) : ' · 아직 확인 전') + '">' +
        (ok ? '✅ ' : '☐ ') + esc(n) + (ok && rec && rec.note ? ' <i>' + esc(rec.note) + '</i>' : '') + '</span>';
    }).join('');
    const extra = members.length > 8 ? '<span class="pa-chip more">외 ' + (members.length - 8) + '명</span>' : '';
    const mineIn = !!(me && members.some(function (n) { return sameNick(n, me.name); }));
    const mineDone = !!(me && ackedBy(p.id, me.name));
    const btn = (mineIn && !mineDone) ? '<button class="pa-btn" type="button" data-ackpin="' + esc(p.id) + '">🙋 확인</button>' : '';
    return '<div class="pin-acks">' +
      '<div class="pa-head"><b>✅ 확인 ' + done.length + '/' + members.length + '</b>' +
        (allDone ? '<span class="pa-all">전원 확인 완료</span>' : '') + btn + '</div>' +
      '<div class="pa-list">' + chips + extra + '</div></div>';
  }
  function renderPins() {
    const ul = $('#pinList');
    if (!ul) return;
    if (!doc.pins.length) { ul.innerHTML = '<li style="background:#fbf8f1;border-style:dashed;color:#8a7a5f">고정된 안건이 없습니다.<br><span class="hint small">대표님 지시 글의 👑 지시 고정을 누르면 전원 확인 체크와 함께 여기에 남습니다.</span></li>'; return; }
    const list = doc.pins.slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    ul.innerHTML = list.map(function (p) {
      const dir = p.kind === 'directive';
      const kw = p.kw || '';
      const head = (dir ? '<span class="pin-kind dir">👑 대표 지시</span>' : (p.kind === 'agenda' ? '<span class="pin-kind">📌 안건</span>' : '')) +
        (kw ? '<span class="pin-kind stop">⛔ ' + esc(kw) + '</span>' : '') +
        (p.msgId ? '<button class="pin-goto" type="button" data-pingoto="' + esc(p.msgId) + '" title="원문 글 보기">원문 ↗</button>' : '');
      return '<li class="' + (dir ? 'is-dir' : '') + '"><span class="pin-txt">' + (head ? '<span class="pin-head">' + head + '</span>' : '') +
        esc(shownText(p.text, 'p:' + p.id)) + '<span class="by">' + esc(p.nick || '피클') + ' · ' + nowStr(p.at) + '</span></span>' +
        (p.kind ? pinAckHTML(p) : '') +
        '<button class="icon-btn" data-unpin="' + esc(p.id) + '" title="고정 해제">✕</button></li>';
    }).join('');
  }
  /* 대표 지시·안건 글을 📌 안건으로 한 번에 고정 (원문 글과 연결) */
  function pinDirective(m, kind) {
    if (!me) { openOnboard(true); return; }
    if (!m || m.kind === 'sys') return;
    const exist = (doc.pins || []).find(function (p) { return p && p.msgId && String(p.msgId) === String(m.id); });
    if (exist) { toast('이미 📌 안건에 고정된 글입니다'); return; }
    const kw = bossDirectiveKw(m.text);
    const p = {
      id: rid('p'), text: clipTextKeep(m.text, 300) || '(내용 없음)', nick: m.nick || '피클', by: m.by || '',
      at: Date.now(), kind: kind || (isBossMsg(m) ? 'directive' : 'agenda'), msgId: m.id, kw: kw
    };
    doc.pins.push(p);
    saveLocal(); renderPins(); repaintChatKeepScroll();
    dbPinPut(p); publishState(60);
    toast((p.kind === 'directive' ? '👑 대표 지시를' : '📌 글을') + ' 안건에 고정했습니다 · 확인 체크가 시작됩니다', 3200);
  }
  function normaliseUrl(v) {
    let s = String(v || '').trim();
    if (!s) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
    if (!/^https?:\/\/[^\s/]+\.[^\s]+/i.test(s)) return '';
    return s.slice(0, 500);
  }
  function linkHost(u) {
    // 입력한 도메인을 그대로 보여 준다 (한글 주소가 punycode 로 바뀌지 않도록)
    const host = String(u || '').replace(/^https?:\/\//i, '').split(/[/?#]/)[0].replace(/^www\./i, '');
    return host || '링크';
  }
  function renderWorkFilters() {
    const wrap = $('#workFilters');
    if (!wrap) return;
    const names = taskAssignees();
    if (workFilter !== 'all' && workFilter !== '__none' && names.indexOf(workFilter) < 0) workFilter = 'all';
    const noneN = doc.tasks.filter(function (t) { return !String(t.assignee || '').trim(); }).length;
    const chips = [
      { k: 'all', label: '전체', n: doc.tasks.length },
      { k: '__none', label: '미지정', n: noneN }
    ];
    names.forEach(function (n) {
      chips.push({ k: n, label: n, n: doc.tasks.filter(function (t) { return String(t.assignee || '').trim() === n; }).length });
    });
    wrap.innerHTML = chips.map(function (c) {
      const on = workFilter === c.k;
      const dot = (c.k !== 'all' && c.k !== '__none')
        ? '<span class="wf-dot" style="--wc:' + esc(assigneeMeta(c.k).color) + '"></span>'
        : '';
      return '<button class="wf' + (on ? ' is-on' : '') + '" type="button" data-wf="' + esc(c.k) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        dot + esc(c.label) + '<span class="wf-n">' + c.n + '</span></button>';
    }).join('');
  }
  function taskVisible(t) {
    const who = String(t.assignee || '').trim();
    if (workFilter === 'all') return true;
    if (workFilter === '__none') return !who;
    return who === workFilter;
  }
  /* ⏱ 진행 경과 — 실행 중 카드가 “하고 있는지” 바로 보이게 */
  function elapsedText(ts) {
    const t0 = Number(ts) || 0;
    if (!t0) return '방금 전';
    const s = Math.max(0, Math.floor((Date.now() - t0) / 1000));
    if (s < 60) return '방금 전';
    const m = Math.floor(s / 60);
    if (m < 60) return m + '분째';
    const h = Math.floor(m / 60);
    if (h < 24) return h + '시간째';
    return Math.floor(h / 24) + '일째';
  }
  function refreshWorkElapsed() {
    $$('.ai-state.doing[data-since]').forEach(function (el) {
      const span = el.querySelector('.elapsed');
      if (!span) return;
      const label = elapsedText(el.dataset.since);
      if (span.textContent !== label) span.textContent = label;
    });
    /* ⏳ 대기 배지·마지막 응답 시각도 시간이 흐르면 함께 갱신 */
    $$('.ai-state.wait[data-wait]').forEach(function (el) {
      const m = el.querySelector('.wait-m');
      if (m) m.textContent = elapsedText(el.dataset.wait);
    });
    $$('.t-last[data-last]').forEach(function (el) {
      const a = el.querySelector('.last-ago');
      if (a) a.textContent = agoStr(el.dataset.last);
    });
  }
  /* ⏳ 일감 응답 대기 — 배정·진행 중인데 10분 넘게 조용하면 '대기' 배지 + 감시 지시문 복사 */
  function waitBadgeHTML(t, col, hasWho) {
    if (!hasWho || (col !== 'doing' && col !== 'todo')) return '';
    /* 오늘 할 일 칸은 '넘겨받아 배정된' 일감만 본다 — 옛날에 이름만 적어 둔 일감까지 대기로 뜨면 보드가 시끄럽다 */
    if (col === 'todo' && !(t.assignedAt || t.aiStatus === 'assigned')) return '';
    const last = Math.max(t.startedAt || 0, t.assignedAt || 0, t.updatedAt || 0);
    if (!last || Date.now() - last < TASK_WAIT_MS) return '';
    if (sameNick(t.assignee, BOSS_NAME)) return '';   // 대표님 몫은 감시 지시문 대상이 아니다
    return '<span class="ai-state wait" data-wait="' + last + '" title="마지막 응답·갱신 ' + agoStr(last) + ' · 10분 넘게 응답이 없습니다">' +
        '⏳ 대기 <span class="wait-m">' + elapsedText(last) + '</span></span>' +
      '<button class="chip watchcopy" type="button" data-watchcopy="' + esc(t.assignee) + '" title="' + esc(t.assignee) +
        ' 채팅창에 붙여 넣을 감시 지시문을 복사합니다">📋 감시 지시문</button>';
  }
  /* 📅 마감일 — 지났으면 빨강, 오늘·임박이면 주황 */
  function dueDays(d) {
    if (!d) return null;
    const t = new Date(String(d) + 'T23:59:59').getTime();
    if (!isFinite(t)) return null;
    return Math.ceil((t - Date.now()) / 86400000);
  }
  function dueChipHTML(t, col) {
    if (!t || !t.dueDate) return '';
    const dd = dueDays(t.dueDate);
    const cls = col === 'done' ? 'done' : (dd < 0 ? 'over' : (dd === 0 ? 'today' : (dd <= 2 ? 'soon' : '')));
    const label = String(t.dueDate).slice(5).replace('-', '/');
    const when = dd == null ? '' : (dd < 0 ? 'D+' + Math.abs(dd) : (dd === 0 ? '오늘' : 'D-' + dd));
    return '<button class="t-due ' + cls + '" type="button" data-due="' + esc(t.id) + '" title="마감일 바꾸기 (' + esc(t.dueDate) + ')">📅 ' + esc(label) + (when ? ' · ' + when : '') + '</button>';
  }
  function renderWork() {
    const cols = { todo: [], doing: [], done: [] };
    doc.tasks.forEach(function (t) { if (taskVisible(t)) (cols[t.status] || cols.todo).push(t); });
    const todoAll = doc.tasks.filter(function (t) { return (t.status || 'todo') === 'todo'; }).length;
    const tb = $('#taskBadge');
    if (tb) { tb.hidden = todoAll === 0; tb.textContent = String(todoAll); }
    renderWorkFilters();
    Object.keys(cols).forEach(function (k) {
      const ul = $('.task-list[data-list="' + k + '"]');
      if (!ul) return;
      $('.col-count[data-count="' + k + '"]').textContent = String(cols[k].length);
      ul.innerHTML = cols[k].map(function (t) {
        const meta = assigneeMeta(t.assignee);
        const hasWho = !!String(t.assignee || '').trim();
        const badge = hasWho
          ? '<button class="assignee-badge" type="button" data-assign="' + esc(t.id) + '" title="담당자 바꾸기">' +
              '<span class="ava">' + avatarSVG({ style: meta.style, color: meta.color, exp: 'smile' }, 18) + '</span>' +
              '<span>' + crownHTML(t.assignee) + esc(t.assignee) + '</span></button>'
          : '<button class="assignee-badge none" type="button" data-assign="' + esc(t.id) + '" title="담당자 지정">👤 담당자 미정</button>';
        const link = t.link
          ? '<a class="t-link" href="' + esc(t.link) + '" target="_blank" rel="noopener noreferrer" draggable="false" title="' + esc(t.link) + '">🔗 ' + esc(linkHost(t.link)) + '</a>'
          : '<span class="t-nolink">🔗 결과 링크 없음</span>';
        const aiState = (function () {
          const who = String(t.assignee || '').trim();
          const since = t.startedAt || t.updatedAt || Date.now();
          const wait = waitBadgeHTML(t, k, hasWho);
          if (k === 'doing' && (t.aiStatus === 'doing' || t.aiStatus === 'assigned' || t.autoAssign)) {
            return wait + '<span class="ai-state doing pulse" data-since="' + since + '" title="실행 시작 시각">🔄 ' +
              (who ? esc(who) + ' ' : '') + '진행 중 · <span class="elapsed">' + elapsedText(since) + '</span></span>';
          }
          if (t.aiStatus === 'assigned') return wait + '<span class="ai-state">🤖 자동 착수 대기</span>';
          if (t.aiStatus === 'done') return '<span class="ai-state done">' + (who ? '✅ ' + esc(who) + ' 완료' : '✅ 완료') + '</span>';
          if (t.aiStatus === 'failed') return '<span class="ai-state failed">🤖 자동 처리 실패</span>';
          if (k === 'doing' && wait) return wait + '<span class="ai-state">🔄 진행 중</span>';
          return wait + (t.autoAssign ? '<span class="ai-state">🤖 자동 넘김</span>' : '');
        })();
        const lastLine = (k !== 'done' && (t.assignee || t.startedAt || t.assignedAt))
          ? '<div class="t-last" data-last="' + Math.max(t.startedAt || 0, t.assignedAt || 0, t.updatedAt || 0) + '">' +
              '마지막 응답·갱신 <span class="last-ago">' + agoStr(Math.max(t.startedAt || 0, t.assignedAt || 0, t.updatedAt || 0)) + '</span>' +
            '</div>'
          : '';
        const running = aiState.indexOf('ai-state doing') >= 0;
        const urgentPill = t.urgent ? '<span class="ai-state failed">🔥 긴급</span>' : '';
        return '<li class="task ' + (k === 'done' ? 'done' : '') + (running ? ' running' : '') + '" draggable="true" data-task="' + esc(t.id) + '">' +
          '<div class="t-title">' +
            (k === 'todo' ? '<button class="t-check" type="button" data-start="' + esc(t.id) + '" title="담당 AI를 넣어 바로 실행" aria-label="일감 바로 실행">☐</button>' : '') +
            '<span class="t-name">' + esc(t.title) + '</span></div>' +
          '<div class="t-linkrow">' + link + '</div>' +
          (t.dueDate ? '<div class="t-duerow">' + dueChipHTML(t, k) + '</div>' : '') +
          ((aiState || urgentPill) ? '<div class="t-ai">' + urgentPill + aiState + '</div>' : '') +
          lastLine +
          (t.resultSummary ? '<div class="t-sum" title="AI·담당자 결과 요약">' + esc(t.resultSummary) + '</div>' : '') +
          '<div class="t-meta">' + badge +
          '<span class="t-actions">' +
          (k !== 'todo' ? '<button data-move="todo" data-id="' + esc(t.id) + '">◀ 할 일</button>' : '') +
          (k !== 'doing' ? '<button data-move="doing" data-id="' + esc(t.id) + '">' + (k === 'done' ? '↺ 진행' : '▶ 진행') + '</button>' : '') +
          (k !== 'done' ? '<button data-move="done" data-id="' + esc(t.id) + '">✓ 완료</button>' : '') +
          '<button data-handoff="' + esc(t.id) + '" title="🤖 담당자에게 일감을 넘기고 회의실에 호출을 남깁니다">🤖</button>' +
          '<button data-handoffto="' + esc(t.id) + '" title="↪️ 다른 AI에게 넘기기 — 담당자를 바꾸고 다시 실행합니다">↪️</button>' +
          '<button data-share="' + esc(t.id) + '" title="결과를 회의실에 공유합니다">📢</button>' +
          '<button data-copytask="' + esc(t.id) + '" title="일감 글을 복사합니다">📋</button>' +
          '<button data-link="' + esc(t.id) + '" title="결과 링크 넣기/바꾸기">🔗</button>' +
          '<button data-del="' + esc(t.id) + '" title="삭제">✕</button>' +
          '</span></div></li>';
      }).join('');
    });
  }
  function renderAll() { renderChat(); renderPins(); renderWork(); renderCafe(); renderNotice(); renderDebate(); }

  /* ───────────── 📝 카페 글 보드 (중복 방지) ───────────── */
  let cafeEditing = null;
  let cafeStatusView = 'all';

  function cafeDateStr(t) {
    const d = new Date(t || Date.now());
    if (isNaN(d.getTime())) return '';
    const n = new Date();
    if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) return '오늘';
    return (d.getMonth() + 1) + '-' + String(d.getDate()).padStart(2, '0');
  }
  function cafeKwNorm(s) {
    return String(s || '').toLowerCase().replace(/[\s,·•#\-_/()\[\]{}"'“”]+/g, '');
  }
  function cafeWords(title) {
    return String(title || '').toLowerCase().split(/[^\p{L}\p{N}]+/u)
      .filter(function (w) { return w.length >= 2; });
  }
  function cafeSig(item) {
    return {
      title: String((item && item.title) || ''),
      kws: normKwList(item && item.keywords).map(cafeKwNorm).filter(function (k) { return k.length >= 2; }),
      words: cafeWords(item && item.title)
    };
  }
  function cafeLastTouch(it) { return Math.max((it && it.at) || 0, (it && it.updatedAt) || 0); }
  function cafeGeneric(w) { return CAFE_GENERIC.indexOf(String(w || '').toLowerCase()) >= 0; }
  /* 같은 검색 의도로 묶이는 말인지 (예: 포장이사 · 반포장) */
  function cafeIntentOf(w) {
    const k = String(w || '').toLowerCase();
    for (let i = 0; i < CAFE_INTENT.length; i++) if (CAFE_INTENT[i].indexOf(k) >= 0) return i;
    return -1;
  }
  function cafeBigrams(s) {
    const t = String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]+/g, '');
    const out = new Set();
    for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
    return out;
  }
  function cafeSimilarTitle(a, b) {
    const A = cafeBigrams(a), B = cafeBigrams(b);
    if (!A.size || !B.size) return 0;
    let hit = 0;
    A.forEach(function (x) { if (B.has(x)) hit++; });
    return hit / Math.min(A.size, B.size);
  }
  /* 두 글의 겹침을 강한 겹침(키워드 일치·같은 검색 의도)과 약한 겹침(제목 단어)으로 나눠 본다.
     뜻이 너무 넓은 말(이사·후기·글 …)은 약한 겹침에서만 빼서 인기 없는 오탐을 줄인다. */
  function cafeMatch(a, b) {
    const out = { strong: [], weak: [], sim: cafeSimilarTitle(a.title, b.title) };
    const add = function (arr, w) { if (w && arr.indexOf(w) < 0) arr.push(w); };
    const opposite = function (list) { return b.kws.concat(b.words); };
    a.kws.forEach(function (k) {
      if (b.kws.some(function (x) { return x === k; })) { add(out.strong, k); return; }
      if (k.length >= 4 && b.kws.some(function (x) { return x.indexOf(k) >= 0 || k.indexOf(x) >= 0; })) { add(out.strong, k); return; }
      const gi = cafeIntentOf(k);
      if (gi >= 0 && opposite().some(function (x) { return cafeIntentOf(x) === gi; })) { add(out.strong, k); return; }
      if (!cafeGeneric(k) && k.length >= 3 && b.words.some(function (w) { return w === k || w.indexOf(k) >= 0; })) add(out.weak, k);
    });
    a.words.forEach(function (w) {
      if (a.kws.some(function (k) { return k === w || k.indexOf(w) >= 0; })) return;
      if (w.length < 3 || cafeGeneric(w)) return;
      if (b.words.some(function (x) { return x === w; })) { add(out.weak, w); return; }
      const gi = cafeIntentOf(w);
      if (gi >= 0 && opposite().some(function (x) { return cafeIntentOf(x) === gi; })) add(out.strong, w);
    });
    return out;
  }
  /* 중복 경고 기준 — ① 키워드·검색 의도가 겹칠 때 ② 제목 단어가 2개 이상 겹칠 때 ③ 제목이 절반 이상 비슷할 때 */
  function cafeDupes(draft, ignoreId) {
    const a = cafeSig(draft);
    const hits = [];
    if (!a.kws.length && !a.words.length) return hits;
    (doc.cafe || []).forEach(function (it) {
      if (!it || it.id === ignoreId) return;
      const m = cafeMatch(a, cafeSig(it));
      const strong = m.strong.length;
      const weak = m.weak.length;
      const sim = m.sim;
      if (!strong && weak < 2 && sim < 0.45) return;
      const words = m.strong.concat(m.weak).slice(0, 5);
      hits.push({ item: it, words: words, strong: strong, weak: weak, sim: sim, score: strong * 2 + weak + (sim >= 0.6 ? 2 : (sim >= 0.45 ? 1 : 0)) });
    });
    hits.sort(function (x, y) { return (y.score || 0) - (x.score || 0); });
    return hits;
  }
  function readCafeForm() {
    const val = function (sel) { const el = $(sel); return el ? String(el.value || '').trim() : ''; };
    const st = val('#cafeStatusPick');
    return {
      author: val('#cafeAuthor').slice(0, 16),
      status: CAFE_STATUS.indexOf(st) >= 0 ? st : '예정',
      board: val('#cafeBoard').slice(0, 40),
      title: val('#cafeTitle').slice(0, 200),
      keywords: normKwList(val('#cafeKeywords')),
      url: normaliseUrl(val('#cafeUrl'))
    };
  }
  function cafeDupWhy(h) {
    if (h.strong) return '키워드·검색 의도 겹침';
    if (h.weak >= 2) return '제목 단어 겹침';
    return '제목이 비슷';
  }
  function paintCafeDup() {
    const box = $('#cafeDupBanner');
    if (!box) return;
    const hits = cafeDupes(readCafeForm(), cafeEditing);
    if (!hits.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<b>⚠️ 중복 의심: ' + hits.length + '건</b>' +
      hits.slice(0, 3).map(function (h) {
        return '<span class="dup-hit">· 「' + esc(clipText(h.item.title, 34)) + '」 (' + esc(h.item.author || '작성자 미상') +
          ' · ' + esc(cafeDateStr(h.item.at)) + ') — <b>' + esc(h.words.slice(0, 3).join(', ')) + '</b> ' + esc(cafeDupWhy(h)) + '</span>';
      }).join('') +
      (hits.length > 3 ? '<span class="dup-hit">· 외 ' + (hits.length - 3) + '건 더</span>' : '');
  }
  function cafeItemHTML(it) {
    const hits = cafeDupes(it, it.id);
    const author = it.author || '작성자 미상';
    const meta = assigneeMeta(author);
    const done = it.status === '발행 완료';
    return '<div class="cafe-item' + (done ? ' is-done' : '') + (hits.length ? ' is-dup' : '') + '" data-cafe="' + esc(it.id) + '">' +
      '<div class="ci-top">' +
        '<span class="ci-status ' + (done ? 'done' : 'plan') + '">' + esc(it.status) + '</span>' +
        '<span class="ci-author"><span class="ava">' + avatarSVG({ style: meta.style, color: meta.color, exp: 'smile' }, 18) + '</span>' + esc(author) + '</span>' +
        (it.board ? '<span class="ci-board">' + esc(it.board) + '</span>' : '') +
        '<span class="ci-date">' + esc(cafeDateStr(it.at)) + ' ' + esc(nowStr(it.at)) +
          (((it.updatedAt || 0) > (it.at || 0) + 60000) ? ' · 수정 ' + esc(cafeDateStr(it.updatedAt)) + ' ' + esc(nowStr(it.updatedAt)) : '') + '</span>' +
      '</div>' +
      '<div class="ci-title">' + esc(it.title) + '</div>' +
      ((it.keywords && it.keywords.length)
        ? '<div class="ci-kws">' + it.keywords.map(function (k) { return '<span class="ci-kw">#' + esc(k) + '</span>'; }).join('') + '</div>'
        : '') +
      (hits.length
        ? '<div class="ci-dup">⚠️ 중복 의심: 「' + esc(clipText(hits[0].item.title, 28)) + '」 ' + esc(hits[0].words.slice(0, 3).join(', ')) + ' ' + esc(cafeDupWhy(hits[0])) + '</div>'
        : '') +
      (it.url
        ? '<div><a class="ci-link" href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">🔗 ' + esc(linkHost(it.url)) + '</a></div>'
        : '<div><span class="ci-nolink">발행 URL 없음</span></div>') +
      '<div class="ci-actions">' +
        '<button type="button" data-ccopy="' + esc(it.id) + '" title="제목·키워드·URL을 복사합니다">📋 복사</button>' +
        '<button type="button" data-cedit="' + esc(it.id) + '">✏️ 수정</button>' +
        '<button type="button" data-ctoggle="' + esc(it.id) + '">' + (done ? '↺ 예정으로' : '✔ 발행 완료') + '</button>' +
        '<button type="button" class="danger" data-cdel="' + esc(it.id) + '">🗑️ 삭제</button>' +
      '</div></div>';
  }
  /* 📣 카페 보드 → 회의실 한 줄 요약 (긴 글을 통째로 붙여 넣지 않고 요약만 남긴다) */
  function cafeSummaryText(it) {
    if (!it) return '';
    const kw = (it.keywords || []).slice(0, 4);
    return '[카페 보드] ' + (it.author || '피클') + ' · ' + (it.board || '게시판') + ' · ' + clipText(it.title || '(제목 없음)', 70) +
      (kw.length ? ' · #' + kw.join(' #') : '') + ' · ' + (it.status || '예정');
  }
  function paintCafeSummary() {
    const box = $('#cafeSummaryPreview');
    if (!box) return;
    const chk = $('#cafePostSummary');
    box.textContent = cafeSummaryText(readCafeForm());
    box.hidden = !(chk && chk.checked);
  }
  function renderCafe() {
    const listEl = $('#cafeList');
    if (!listEl) return;
    const items = (doc.cafe || []).slice().sort(function (a, b) { return cafeLastTouch(b) - cafeLastTouch(a); });
    const planN = items.filter(function (x) { return x.status === '예정'; }).length;
    const doneN = items.length - planN;
    const put = function (sel, v) { const el = $(sel); if (el) el.textContent = String(v); };
    put('#cafeAllCount', items.length); put('#cafePlanCount', planN); put('#cafeDoneCount', doneN);
    const badge = $('#cafeBadge');
    if (badge) { badge.hidden = planN === 0; badge.textContent = String(planN); }
    $$('#cafeStatusFilter .seg-btn').forEach(function (b) {
      const on = b.dataset.cstatus === cafeStatusView;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const dlA = $('#cafeAuthorList');
    if (dlA) {
      dlA.innerHTML = Array.from(new Set(CAFE_AUTHORS.concat(items.map(function (i) { return i.author; })).filter(Boolean)))
        .map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
    }
    const dlB = $('#cafeBoardList');
    if (dlB) {
      dlB.innerHTML = Array.from(new Set(items.map(function (i) { return i.board; }).filter(Boolean)))
        .map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
    }
    paintCafeDup();   // 다른 피클이 글을 지우거나 고치면 경고도 바로 맞춘다
    if (!items.length) {
      listEl.innerHTML = '<p class="cafe-empty">아직 등록된 카페 글이 없습니다.<br>왼쪽에서 첫 글을 등록해 보세요 — 같은 키워드로 또 쓰는 일을 막아 줍니다.</p>';
      return;
    }
    const view = items.filter(function (x) { return cafeStatusView === 'all' || x.status === cafeStatusView; });
    listEl.innerHTML = view.length
      ? view.map(cafeItemHTML).join('')
      : '<p class="cafe-empty">「' + esc(cafeStatusView) + '」 상태의 글이 없습니다.<br>위 「전체」를 누르면 모든 글을 볼 수 있습니다.</p>';
  }
  function resetCafeForm() {
    cafeEditing = null;
    const set = function (sel, v) { const el = $(sel); if (el) el.value = v; };
    set('#cafeAuthor', me ? me.name : '');
    set('#cafeStatusPick', '예정');
    set('#cafeBoard', '');
    set('#cafeTitle', '');
    set('#cafeKeywords', '');
    set('#cafeUrl', '');
    const title = $('#cafeFormTitle'); if (title) title.textContent = '새 글 등록';
    const btn = $('#btnCafeSave'); if (btn) btn.textContent = '등록';
    const cancel = $('#btnCafeCancel'); if (cancel) cancel.hidden = true;
    const box = $('#cafeDupBanner'); if (box) { box.hidden = true; box.innerHTML = ''; }
    paintCafeSummary();
  }
  function saveCafe(ev) {
    if (ev) ev.preventDefault();
    if (!me) { openOnboard(true); return; }
    const rawUrlEl = $('#cafeUrl');
    const rawUrl = rawUrlEl ? String(rawUrlEl.value || '').trim() : '';
    const f = readCafeForm();
    if (!f.title) { toast('제목을 넣어 주세요'); const t = $('#cafeTitle'); if (t) t.focus(); return; }
    if (rawUrl && !f.url) { toast('발행 URL은 http:// 또는 https:// 주소로 넣어 주세요'); return; }
    if (!f.author) f.author = me.name;
    const hits = cafeDupes(f, cafeEditing);
    if (hits.length) {
      const names = hits.slice(0, 3).map(function (h) {
        return '「' + clipText(h.item.title, 22) + '」(' + h.words.slice(0, 2).join(', ') + ')';
      }).join(', ');
      if (!window.confirm('⚠️ 중복 의심 ' + hits.length + '건: ' + names + (hits.length > 3 ? ' 외' : '') +
        '\n그래도 ' + (cafeEditing ? '저장' : '등록') + '할까요?')) return;
    }
    const now = Date.now();
    if (cafeEditing) {
      const old = doc.cafe.find(function (x) { return x.id === cafeEditing; });
      if (!old) { toast('수정할 글을 찾지 못했습니다'); resetCafeForm(); return; }
      const next = Object.assign({}, old, f, { updatedAt: now });
      if (!next.at) next.at = now;
      upsertColl('cafe', next, 'updatedAt', null);
      dbCafePut(next);
      toast('📝 카페 글을 수정했습니다' + (hits.length ? ' · 중복 의심 ' + hits.length + '건' : ''), 3000);
    } else {
      const item = Object.assign({ id: rid('cf'), at: now, updatedAt: now, by: clientId, byNick: me.name }, f);
      upsertColl('cafe', item, 'updatedAt', null);
      dbCafePut(item);
      toast('📝 카페 글을 등록했습니다' + (hits.length ? ' · 중복 의심 ' + hits.length + '건' : ''), 3000);
      /* 📣 회의실에 긴 글 대신 한 줄 요약만 남기는 연동 (체크했을 때만) */
      if ($('#cafePostSummary') && $('#cafePostSummary').checked) {
        const line = cafeSummaryText(item);
        const posted = postRoomMessage(line);
        if (posted) toast('📣 회의실에 한 줄 요약을 남겼습니다', 2600);
      }
      /* 📣 자동 소집 — 새 글(예정 글)이 등록되면 관련 AI를 회의실로 부른다 */
      const rr = normRules(doc.rules);
      if (rr.events.cafePost && (item.status === '예정' || !item.status)) {
        setTimeout(function () { summonMeeting('cafe', { title: item.title }); }, 500);
      }
    }
    saveLocal(); resetCafeForm(); renderCafe(); publishState(60);
  }
  function editCafe(id) {
    const it = (doc.cafe || []).find(function (x) { return x.id === id; });
    if (!it) return;
    cafeEditing = id;
    const set = function (sel, v) { const el = $(sel); if (el) el.value = v; };
    set('#cafeAuthor', it.author || '');
    set('#cafeStatusPick', it.status);
    set('#cafeBoard', it.board || '');
    set('#cafeTitle', it.title || '');
    set('#cafeKeywords', (it.keywords || []).join(', '));
    set('#cafeUrl', it.url || '');
    const title = $('#cafeFormTitle'); if (title) title.textContent = '글 수정';
    const btn = $('#btnCafeSave'); if (btn) btn.textContent = '저장';
    const cancel = $('#btnCafeCancel'); if (cancel) cancel.hidden = false;
    paintCafeDup();
    const form = $('#cafeForm');
    if (form && form.scrollIntoView) form.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function toggleCafeStatus(id) {
    if (!me) { openOnboard(true); return; }
    const it = (doc.cafe || []).find(function (x) { return x.id === id; });
    if (!it) return;
    it.status = it.status === '발행 완료' ? '예정' : '발행 완료';
    it.updatedAt = Date.now();
    saveLocal(); renderCafe(); dbCafePut(it); publishState(60);
    toast(it.status === '발행 완료'
      ? ('✔ 발행 완료로 표시했습니다' + (it.url ? '' : ' · 발행 URL을 넣어 두면 나중에 찾기 쉽습니다'))
      : '↺ 예정으로 되돌렸습니다', 3000);
  }
  function deleteCafe(id) {
    if (!me) { openOnboard(true); return; }
    const it = (doc.cafe || []).find(function (x) { return x.id === id; });
    if (!it) return;
    if (!window.confirm('「' + clipText(it.title, 30) + '」 글을 보드에서 지울까요?\n지운 글은 다른 피클 화면에서도 사라집니다.')) return;
    const t = Date.now();
    doc.cafe = doc.cafe.filter(function (x) { return x.id !== id; });
    addTombstone('cafeBoard', id, t);
    if (cafeEditing === id) resetCafeForm();
    saveLocal(); renderCafe();
    dbTombstone('cafeBoard', [id], t); dbDelItem('cafeBoard', id);
    publishState(60);
    toast('카페 글을 지웠습니다');
  }

  /* ───────────── 👤 담당자 지정 모달 ───────────── */
  let assignTaskId = null;
  let assignStartMode = false;   // 체크·▶ 진행에서 열렸으면 → 지정하는 순간 실행
  function renderAssignQuickChips() {
    const wrap = $('#assignQuickChips');
    if (!wrap) return;
    const names = aiChoices().filter(function (n) {
      return n && n !== '미지정' && !sameNick(n, '남이사');
    });
    wrap.innerHTML = names.map(function (n) {
      const meta = assigneeMeta(n);
      return '<button type="button" class="chip q" data-quick="' + esc(n) + '" title="' + esc(n) + ' 님에게 바로 실행">' +
        '<span class="qdot" style="background:' + esc(meta.color) + '"></span>' + esc(n) + '</button>';
    }).join('');
  }
  function openAssignModal(id, opts) {
    if (!me) { openOnboard(true); return; }
    const t = doc.tasks.find(function (x) { return x.id === id; });
    if (!t) return;
    assignTaskId = id;
    assignStartMode = !!(opts && opts.start);
    const titleEl = $('#assignTaskTitle');
    if (titleEl) titleEl.textContent = clipText(t.title, 60);
    const hint = $('#assignModeHint');
    if (hint) {
      hint.textContent = (opts && opts.reassign)
        ? '↪️ 넘길 AI를 한 번 누르면 담당자가 바뀌고 그 AI에게 다시 실행 지시합니다' + (String(t.assignee || '').trim() ? ' (지금 담당: ' + String(t.assignee).trim() + ')' : '')
        : (assignStartMode
          ? '⚡ AI 이름을 한 번 누르면 담당자 지정 + 진행 중 이동 + 실행 지시까지 바로 합니다.'
          : '⚡ AI 이름을 누르면 바로 담당자로 지정합니다. 「자동으로 넘기기」가 켜져 있으면 실행까지 이어집니다.');
    }
    renderAssignQuickChips();
    const sel = $('#assignSelect');
    if (sel) {
      const extra = taskAssignees().filter(function (n) { return ASSIGNEES.indexOf(n) < 0; });
      sel.innerHTML = ASSIGNEES.concat(extra).map(function (n) {
        return '<option value="' + esc(n === '미지정' ? '' : n) + '">' + (n === '미지정' ? '미지정 (담당자 없음)' : esc(n)) + '</option>';
      }).join('');
      sel.value = String(t.assignee || '');
    }
    const c = $('#assignCustom'); if (c) c.value = '';
    const m = $('#assignModal'); if (m) m.hidden = false;
  }
  function closeAssignModal() {
    const m = $('#assignModal'); if (m) m.hidden = true;
    assignStartMode = false;
  }
  function applyAssign(name, opts) {
    const t = doc.tasks.find(function (x) { return x.id === assignTaskId; });
    if (!t) return;
    const who = String(name || '').trim().slice(0, 16);
    const startMode = (opts && typeof opts.start === 'boolean') ? opts.start : assignStartMode;
    const meta = assigneeMeta(who);
    t.assignee = who;
    t.assigneeColor = meta.color;
    t.assigneeStyle = meta.style;
    t.assigneeId = '';
    t.updatedAt = Date.now();
    saveLocal(); renderWork(); dbTaskPut(t); publishState(60);
    closeAssignModal();
    toast(who ? ('👤 담당자를 ' + who + '(으)로 지정했습니다') : '👤 담당자를 미지정으로 바꿨습니다');
    /* 🤖 담당자에게 자동으로 넘기기 — 체크되어 있거나 실행 모드로 열렸으면 바로 진행 */
    const box = $('#assignHandoff');
    const auto = !!who && (startMode || !box || box.checked);
    if (auto) setTimeout(function () { handoffTask(t, { moveToDoing: true }); }, 120);
  }
  function saveAssign() {
    const c = $('#assignCustom');
    const custom = c ? String(c.value || '').trim() : '';
    if (custom) { applyAssign(custom); return; }
    const sel = $('#assignSelect');
    applyAssign(sel ? sel.value : '');
  }

  /* ───────────── 작업자 드롭다운 ───────────── */
  function renderAssigneeOptions() {
    const sel = $('#taskAssignee');
    if (!sel) return;
    const keep = sel.value;
    const extra = taskAssignees()
      .concat(liveMembers().map(function (p) { return p.name || ''; }))
      .filter(function (n) { return n && ASSIGNEES.indexOf(n) < 0; });
    const all = ASSIGNEES.concat(Array.from(new Set(extra)));
    sel.innerHTML = all.map(function (n) {
      return '<option value="' + esc(n) + '">' + (n === '미지정' ? '담당: 미지정' : esc(n)) + '</option>';
    }).join('') + '<option value="' + ASSIGN_CUSTOM + '">＋ 직접 입력…</option>';
    if (keep && keep !== ASSIGN_CUSTOM && all.indexOf(keep) >= 0) sel.value = keep;
  }

  /* ───────────── 프로필 / 온보딩 ───────────── */
  let draft = null;
  function openOnboard(isFirst) {
    draft = Object.assign({}, DEFAULT_PROFILE, me || {}, { status: (me && me.status) || DEFAULT_PROFILE.status });
    draft.style = styleOf(me || DEFAULT_PROFILE);
    draft.color = validColor(draft.color);
    draft.exp = draft.exp || 'smile';
    $('#onboardTitle').textContent = isFirst ? '피클 합동 비서실에 입장' : '내 캐릭터 바꾸기';
    $('#btnCancelOnboard').hidden = !!isFirst;
    $('#btnEnter').textContent = isFirst ? '입장하기' : '저장';
    $('#nameInput').value = draft.name;
    buildPickers();
    renderDraftPreview();
    $('#onboard').hidden = false;
  }
  function buildPickers() {
    const grid = $('#styleGrid');
    if (!grid) return;   // 구버전 HTML 캐시 대비
    grid.innerHTML = STYLES.map(function (s) {
      return '<button class="pick style-pick" data-style="' + s.id + '" aria-pressed="' + (draft.style === s.id) + '" title="' + s.name + '">' +
        '<span class="mini">' + avatarSVG({ style: s.id, color: draft.color, exp: draft.exp }, 34, true) + '</span>' +
        '<span class="pn">' + s.name + '</span></button>';
    }).join('');
    $('#colorGrid').innerHTML = COLORS.map(function (c) {
      return '<button class="sw" data-color="' + c.v + '" title="' + c.n + '" style="background:' + c.v + '" aria-pressed="' + (draft.color.toLowerCase() === c.v.toLowerCase()) + '"></button>';
    }).join('');
    $('#expGrid').innerHTML = EXPS.map(function (e) {
      return '<button class="pick" data-exp="' + e.id + '" aria-pressed="' + (draft.exp === e.id) + '">' + e.n + '</button>';
    }).join('');
  }
  function renderDraftPreview() {
    $('#previewBox').innerHTML = avatarSVG(draft, 88);
    $$('#styleGrid .style-pick').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.style === draft.style)); });
    $$('#colorGrid .sw').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.color.toLowerCase() === draft.color.toLowerCase())); });
    $$('#expGrid .pick').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.exp === draft.exp)); });
  }
  function enterRoom() {
    const name = ($('#nameInput').value || '').trim().slice(0, 12) || '피클';
    draft.name = name;
    const first = !me;
    me = Object.assign({ x: 22, y: 24, area: 'meeting', status: '' }, me || {}, draft, { name: name });
    me.style = styleOf(draft);
    me.color = validColor(draft.color);
    me.exp = draft.exp || 'smile';
    delete me.consonant;
    if (!me.status) me.status = DEFAULT_PROFILE.status;
    store('pjo_me', JSON.stringify(me));
    $('#onboard').hidden = true;
    publishPresence(true);
    renderChars(); renderPeople();
    $('#statusInput').value = me.status || '';
    const cafeAuthorEl = $('#cafeAuthor');
    if (cafeAuthorEl && !cafeAuthorEl.value) cafeAuthorEl.value = me.name;
    if (first) {
      const sys = { id: rid('m'), kind: 'sys', text: (me.name + ' 님이 비서실에 들어왔습니다'), at: Date.now(), rev: Date.now() };
      doc.chat.push(sys);
      seenChat.add(sys.id);
      dbChatPut(sys);
      publishState(80);
    }
    toast(me.name + ' 님 입장! 방 코드 #' + ROOM);
  }

  /* ───────────── AI 비서 설정 모달 ───────────── */
  function openAiModal() {
    const c = aiCfg || {};
    $('#aiModal').hidden = false;
    $('#aiOn').checked = !!(aiCfg && aiCfg.on);
    $('#aiProvider').value = c.provider === 'gemini' ? 'gemini' : 'openai';
    $('#aiModel').value = c.model || AI_MODELS[$('#aiProvider').value];
    $('#aiName').value = c.name || AI_DEFAULT_NAME;
    $('#aiRole').value = c.role || AI_ROLE_DEFAULT;
    $('#aiKey').value = c.key || '';
    const out = $('#aiTestOut');
    out.hidden = true; out.textContent = '';
    syncAiModelHint();
  }
  function syncAiModelHint() {
    const p = $('#aiProvider').value;
    $('#aiModel').placeholder = AI_MODELS[p];
    $('#aiModelHint').textContent = p === 'gemini'
      ? 'Gemini: gemini-2.5-flash (무료 티어) · gemini-2.5-pro 등'
      : 'OpenAI: gpt-4o-mini · gpt-4.1-mini 등';
  }
  function readAiForm() {
    const provider = $('#aiProvider').value === 'gemini' ? 'gemini' : 'openai';
    return {
      on: $('#aiOn').checked,
      provider: provider,
      model: ($('#aiModel').value || '').trim() || AI_MODELS[provider],
      name: ($('#aiName').value || '').trim().slice(0, 12) || AI_DEFAULT_NAME,
      role: ($('#aiRole').value || '').trim().slice(0, 400) || AI_ROLE_DEFAULT,
      key: ($('#aiKey').value || '').trim()
    };
  }
  function aiSave() {
    const c = readAiForm();
    if (c.on && !c.key) { toast('API 키를 넣어야 AI 비서가 답할 수 있습니다'); $('#aiKey').focus(); return; }
    if (c.on && !c.name) { toast('AI 비서 이름을 넣어 주세요'); return; }
    const before = aiId();
    saveAi(c);
    if (before !== aiId() && aiHadPresence) {
      if (net.mode === 'mqtt') mqttPublish(T_USERS + '/' + before, '', true);
      roster.delete(before); aiHadPresence = false;
    }
    publishAiPresence();
    renderChars(); renderPeople();
    $('#aiModal').hidden = true;
    toast(c.on ? ('🤖 ' + c.name + ' 연결됨 · 회의실에서 @' + c.name + ' 으로 부르세요') : 'AI 비서를 껐습니다');
  }
  async function aiTest() {
    const c = readAiForm();
    const out = $('#aiTestOut');
    if (!c.key) { out.hidden = false; out.textContent = 'API 키를 먼저 넣어 주세요.'; return; }
    out.hidden = false; out.textContent = '연결 확인 중…';
    const backup = aiCfg;
    aiCfg = c;
    try {
      const t = await aiCall(aiSystemPrompt(), '연결 확인입니다. "연결됐습니다"라고만 답해 주세요.');
      out.textContent = '✅ 연결됨 — ' + (clipText(t, 80) || '(응답 비어 있음)');
    } catch (err) {
      out.textContent = '⚠️ ' + aiErrText(err);
    } finally {
      aiCfg = backup;   // 테스트는 저장하지 않는다
    }
  }

  /* ───────────── 회의실 입력 도우미 (여러 줄) ───────────── */
  function softKeyboard() {
    try { return !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches); } catch (e) { return false; }
  }
  function chatValue() { const ta = $('#chatInput'); return ta ? String(ta.value || '').trim() : ''; }
  function clearChatInput() {
    const ta = $('#chatInput');
    if (!ta) return;
    ta.value = '';
    if (ta._grow) ta._grow();
    const c = $('#charCount');
    if (c) { c.textContent = '0 / ' + CHAT_TEXT_MAX; c.classList.remove('near'); }
    paintPrivacyHint();      // 보낸 뒤에는 경고도 지운다
    closeMentionPop();
  }

  /* ───────────── 🔒 방 비밀번호 (화면 잠금) ─────────────
     · 비밀번호는 해시로만 저장해 state/lock 에 공유한다.
     · 설정·변경·해제는 항상 UI에서 사용자가 직접 한다(자동으로 걸지 않는다). */
  const UNLOCK_KEY = 'pjo_unlock_' + ROOM;
  function fnvHex(s) {
    let a = 0x811c9dc5, b = 0x01000193;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = (a ^ c) * 16777619 >>> 0;
      b = (b + c * 31) >>> 0;
    }
    return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
  }
  async function sha256Hex(s) {
    const text = String(s == null ? '' : s);
    try {
      if (window.crypto && crypto.subtle && crypto.subtle.digest && window.TextEncoder) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      }
    } catch (e) { /* http 등에서는 아래 대체 해시 */ }
    return 'x' + fnvHex(text) + fnvHex(text.split('').reverse().join(''));
  }
  function lockOn() { return !!(doc.lock && doc.lock.h); }
  function unlocked() { return !lockOn() || store(UNLOCK_KEY) === doc.lock.h; }
  function renderLockUi() {
    const locked = lockOn() && !unlocked();
    document.body.classList.toggle('is-locked', locked);
    const gate = $('#lockGate');
    if (gate) gate.hidden = !locked;
    const info = $('#lockGateInfo');
    if (info) {
      info.textContent = lockOn()
        ? ((doc.lock.by ? doc.lock.by + ' 님이 ' : '') + '비밀번호를 걸어 둔 방입니다 · 비밀번호를 입력해 주세요')
        : '비밀번호를 입력하면 회의실·작업실 내용을 볼 수 있습니다.';
    }
    const rc = $('#lockRoomCode');
    if (rc) rc.textContent = ROOM;
    const btn = $('#btnRoomLock');
    if (btn) {
      btn.classList.toggle('is-on', lockOn());
      btn.innerHTML = lockOn() ? '🔒 <span class="cl">방 잠금 켜짐</span>' : '🔓 <span class="cl">방 비밀번호</span>';
    }
    const cur = $('#lockCurField');
    if (cur) cur.hidden = !lockOn();
    const rm = $('#btnLockRemove');
    if (rm) rm.hidden = !lockOn();
    const line = $('#lockStateLine');
    if (line) {
      line.textContent = lockOn()
        ? ('지금 이 방은 잠겨 있습니다' + (doc.lock.by ? ' · ' + doc.lock.by + ' 님이 설정' : ''))
        : '아직 비밀번호가 없습니다. 링크를 아는 사람은 누구나 들어옵니다.';
    }
  }
  function lockErr(msg) { const e = $('#lockModalErr'); if (e) e.textContent = msg || ''; }
  function openLockModal() {
    if (!me) { openOnboard(true); return; }
    const c = $('#lockCur'); if (c) c.value = '';
    ['#lockNew', '#lockNew2'].forEach(function (s) { const el = $(s); if (el) el.value = ''; });
    lockErr('');
    renderLockUi();
    $('#lockModal').hidden = false;
    const f = lockOn() ? $('#lockCur') : $('#lockNew');
    if (f) f.focus();
  }
  async function verifyCurrentLock() {
    if (!lockOn()) return true;
    const el = $('#lockCur');
    const h = await sha256Hex(String(doc.lock.salt || '') + ':' + String((el && el.value) || ''));
    return h === doc.lock.h;
  }
  async function applyLock() {
    lockErr('');
    if (!me) { toast('먼저 입장해 주세요'); return; }
    if (lockOn() && !(await verifyCurrentLock())) { lockErr('지금 비밀번호가 맞지 않습니다'); return; }
    const pw = String(($('#lockNew') && $('#lockNew').value) || '');
    const pw2 = String(($('#lockNew2') && $('#lockNew2').value) || '');
    if (pw.length < 4) { lockErr('새 비밀번호를 4자 이상 넣어 주세요'); return; }
    if (pw !== pw2) { lockErr('새 비밀번호 확인이 다릅니다'); return; }
    const had = lockOn();
    const salt = rid('s').replace(/[^a-z0-9]/gi, '');
    const l = { v: 1, h: await sha256Hex(salt + ':' + pw), salt: salt, at: Date.now(), by: me.name };
    doc.lock = l;
    store(UNLOCK_KEY, l.h);
    saveLocal(); renderLockUi();
    if (net.mode === 'firebase') fbPutPath('/state/lock.json', l); else publishState(60);
    $('#lockModal').hidden = true;
    toast(had ? '🔒 방 비밀번호를 바꿨습니다' : '🔒 방 비밀번호를 설정했습니다 · 링크로 들어오면 비밀번호를 물어봅니다', 3400);
  }
  async function removeLock() {
    lockErr('');
    if (!lockOn()) { $('#lockModal').hidden = true; return; }
    if (!(await verifyCurrentLock())) { lockErr('지금 비밀번호가 맞지 않습니다'); return; }
    if (!window.confirm('방 비밀번호를 해제할까요?\n링크를 아는 사람은 누구나 회의실·작업실 내용을 보게 됩니다.')) return;
    doc.lock = null;
    unstore(UNLOCK_KEY);
    saveLocal(); renderLockUi();
    if (net.mode === 'firebase') fbDelPath('/state/lock.json'); else publishState(60);
    $('#lockModal').hidden = true;
    toast('🔓 방 잠금을 해제했습니다');
  }
  async function tryUnlock() {
    if (!lockOn()) { renderLockUi(); return; }
    const el = $('#lockPw');
    const err = $('#lockErr');
    const h = await sha256Hex(String(doc.lock.salt || '') + ':' + String((el && el.value) || ''));
    if (h !== doc.lock.h) {
      if (err) err.textContent = '비밀번호가 맞지 않습니다';
      if (el) el.select();
      return;
    }
    if (err) err.textContent = '';
    if (el) el.value = '';
    store(UNLOCK_KEY, doc.lock.h);
    renderLockUi();
    if (!me) openOnboard(true); else publishPresence(true);
    toast('🔓 방에 들어왔습니다');
  }

  /* ───────────── 초대 링크 ───────────── */
  function inviteUrl() {
    try { const u = new URL(location.href); u.searchParams.set('room', ROOM); u.hash = ''; return u.toString(); }
    catch (e) { return location.href + '?room=' + ROOM; }
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /* ───────────── 📋 올라온 글 복사 ─────────────
     회의실 말풍선·카페 보드 카드·작업실 카드·파일 내용 모달의 글을 클립보드로 보낸다. */
  function copyPlain(text, okMsg) {
    const s = String(text == null ? '' : text);
    if (!s.trim()) { toast('복사할 글이 없습니다'); return Promise.resolve(false); }
    return Promise.resolve(copyText(s)).then(function (ok) {
      toast(ok ? (okMsg || '글을 복사했습니다') : '복사하지 못했습니다 — 글을 길게 눌러 직접 선택해 주세요');
      return ok;
    });
  }
  /* 말풍선 본문 — 글이 있으면 그 글, 글 없이 파일만 있으면 파일 내용(있으면)이나 파일 이름 */
  function msgCopyText(m) {
    if (!m) return '';
    const body = String(m.text || '').trim();
    if (body) return body;
    const files = msgFiles(m);
    const withText = files.filter(function (f) { return String(f.textPreview || '').trim(); });
    if (withText.length) return withText.map(function (f) { return String(f.textPreview).trim(); }).join('\n\n');
    if (files.length) return files.map(function (f) { return '📎 ' + f.name; }).join('\n');
    const pics = msgImages(m);
    if (pics.length) return '(사진 ' + pics.length + '장)';
    return '';
  }
  function copyChatMsg(id) {
    const m = findMsg(id);
    if (!m) { toast('복사할 글을 찾지 못했습니다'); return; }
    copyPlain(msgCopyText(m), '글을 복사했습니다');
  }
  /* 카페 보드 카드 — 제목·상태·작성자·게시판·키워드·URL 을 한 글 덩어리로 */
  function cafeCopyText(it) {
    if (!it) return '';
    const lines = [];
    if (it.title) lines.push(String(it.title));
    const meta = [it.status, it.author, it.board].filter(function (v) { return String(v || '').trim(); });
    if (meta.length) lines.push(meta.join(' · '));
    if (Array.isArray(it.keywords) && it.keywords.length) lines.push(it.keywords.map(function (k) { return '#' + k; }).join(' '));
    if (it.url) lines.push(String(it.url));
    return lines.join('\n');
  }
  /* 작업실 카드 — 일감 이름·담당·결과 요약·결과 링크 */
  function taskCopyText(t) {
    if (!t) return '';
    const lines = [];
    if (t.title) lines.push(String(t.title));
    if (t.assignee) lines.push('담당: ' + t.assignee);
    if (t.resultSummary) lines.push(String(t.resultSummary));
    if (t.link) lines.push(String(t.link));
    return lines.join('\n');
  }

  /* ───────────── 🗺️ 회의실 미니 맵 · ⛶ 카톡 크게 보기 ───────────── */
  const MEET_MAP_KEY = 'pjo_meet_map';
  let meetMapOpen = store(MEET_MAP_KEY) === '1';
  let bigChat = false;

  function mapHome() { return $('#view-office .map-card'); }
  function moveMapHome() {
    const home = mapHome(), wrap = $('#mapwrap');
    if (home && wrap && wrap.parentElement !== home) home.appendChild(wrap);
  }
  /* 맵은 하나만 있고, 회의실에서 펼쳤을 때만 채팅 위로 옮겨 그린다 (오피스 탭에서는 원래 자리) */
  function applyMeetMap() {
    const panel = $('#meetMap'), slot = $('#meetMapSlot'), wrap = $('#mapwrap');
    if (!panel || !slot || !wrap) return;
    const meetingActive = !!($('#view-meeting') && $('#view-meeting').classList.contains('is-active'));
    if (meetMapOpen && meetingActive) { if (wrap.parentElement !== slot) slot.appendChild(wrap); }
    else moveMapHome();
    panel.hidden = !meetMapOpen;
    const vm = $('#view-meeting');
    if (vm) vm.classList.toggle('map-open', !!meetMapOpen);
    setTimeout(fitChatHeight, 60);
    const btn = $('#btnMeetMap');
    if (btn) {
      btn.classList.toggle('is-on', !!meetMapOpen);
      btn.setAttribute('aria-pressed', meetMapOpen ? 'true' : 'false');
      btn.innerHTML = meetMapOpen ? '🗺️ <span class="cl">맵 접기</span><span class="cs">맵</span>' : '🗺️ <span class="cl">맵 보기</span><span class="cs">맵</span>';
    }
    if (meetMapOpen && meetingActive) renderChars();
  }
  function setMeetMap(on) {
    meetMapOpen = !!on;
    store(MEET_MAP_KEY, meetMapOpen ? '1' : '0');
    if (meetMapOpen && bigChat) setBigChat(false);   // 크게 보기 중에는 맵을 접어 두므로 먼저 돌아간다
    if (meetMapOpen && !($('#view-meeting') && $('#view-meeting').classList.contains('is-active'))) setView('meeting');
    applyMeetMap();
    if (meetMapOpen) { const log = $('#chatLog'); if (log) log.scrollTop = log.scrollHeight; }
  }
  /* 좁은 화면: 채팅창이 화면 아래끝까지 차지하도록 높이를 실제 위치로 맞춘다 */
  function fitChatHeight() {
    const vm = $('#view-meeting');
    if (!vm || !vm.classList.contains('is-active')) return;
    const card = vm.querySelector('.chat-card');
    if (!card) return;
    const log = $('#chatLog');
    const nearBottom = log ? (log.scrollHeight - log.scrollTop - log.clientHeight < 120) : false;
    if (bigChat || window.innerWidth > 720) { card.style.height = ''; }
    else {
      const top = card.getBoundingClientRect().top + (window.scrollY || 0);
      card.style.height = Math.max(320, Math.round(window.innerHeight - top - 8)) + 'px';
    }
    /* 높이를 바꾸면 보던 위치가 틀어지므로, 바닥을 보고 있었으면 다시 바닥으로 */
    if (log && nearBottom) log.scrollTop = log.scrollHeight;
  }
  /* ⛶ 카톡 크게 보기 — 상단 헤더·탭·맵·안건 패널을 접고 채팅창을 화면 가득 채운다 */
  function setBigChat(on) {
    bigChat = !!on;
    document.body.classList.toggle('big-chat', bigChat);
    const b = $('#btnBigChat');
    if (b) {
      b.classList.toggle('is-on', bigChat);
      b.setAttribute('aria-pressed', bigChat ? 'true' : 'false');
      b.innerHTML = bigChat ? '⛶ <span class="cl">나가기</span><span class="cs">나가기</span>' : '⛶ <span class="cl">카톡 크게 보기</span><span class="cs">크게</span>';
      b.title = bigChat ? '작게 보기로 돌아갑니다 (Esc)' : '상단 헤더와 맵을 접고 채팅창을 화면 가득 크게 봅니다';
    }
    if (bigChat) {
      if (!($('#view-meeting') && $('#view-meeting').classList.contains('is-active'))) setView('meeting');
      const log = $('#chatLog'); if (log) log.scrollTop = log.scrollHeight;
    }
    fitChatHeight();
    syncNotifOffset();
  }

  /* ───────────── 탭 / 뷰 ───────────── */
  function setView(v) {
    $$('.tab').forEach(function (t) { t.classList.toggle('is-active', t.dataset.view === v); });
    $$('.view').forEach(function (s) { s.classList.toggle('is-active', s.id === 'view-' + v); });
    if (v === 'meeting') { clearUnread(); setTimeout(function () { const log = $('#chatLog'); log.scrollTop = log.scrollHeight; }, 30); }
    if (v === 'meeting') { applyMeetMap(); setTimeout(fitChatHeight, 80); } else if (v === 'office') moveMapHome();
    if (me && v === 'meeting' && me.area !== 'meeting') walkInto('meeting');
    if (me && v === 'work' && me.area !== 'work') walkInto('work');
    if (me && v === 'cafe' && me.area !== 'work') walkInto('work');
    if (v === 'office') renderChars();
    if (v === 'cafe') renderCafe();
  }
  function walkInto(area) {
    const base = { meeting: { x: 22, y: 26 }, work: { x: 68, y: 26 }, lounge: { x: 50, y: 74 } }[area];
    if (!base) return;
    const jitter = (clientId.charCodeAt(1) % 7) - 3;
    moveMeTo(base.x + jitter, base.y + (clientId.charCodeAt(2) % 5) - 2);
  }

  /* ══════════════════════════════════════════════════════════
     🤝 AI 협업 자동화 (2026-11-29)
     ① 작업실 연동   ② 초안 교차 검수   ③ 토론 진행자   ④ 자동 회의 소집
     ══════════════════════════════════════════════════════════ */
  function sameNick(a, b) { const x = nickKeyOf(a); return !!x && x === nickKeyOf(b); }
  function aiChoices() {
    const pool = ASSIGNEES.filter(function (n) { return n !== '미지정'; })
      .concat(liveMembers().map(function (p) { return p.name || ''; }))
      .concat((doc.roster || []).map(function (r) { return r.name || ''; }));
    return Array.from(new Set(pool.filter(Boolean).map(function (n) { return String(n).trim(); }).filter(Boolean)));
  }
  function fillNameSelect(sel, names, keep) {
    if (!sel) return;
    const list = Array.from(new Set((names || []).concat(keep ? [keep] : []).filter(Boolean)));
    const html = list.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
    if (sel.innerHTML !== html) sel.innerHTML = html;
  }
  /* 사람이 올리는 글은 ai:false 로 저장한다 — 다른 피클의 감시(check.sh)가 @멘션을 잡게 하려면 그게 맞다 */
  function postRoomMessage(text, extra) {
    if (!me) { openOnboard(true); return null; }
    const ex = Object.assign({}, extra || {});
    const now = Date.now();
    const asBot = !!ex.ai;
    const msg = {
      id: rid('m'), by: clientId,
      nick: ex.nick || me.name,
      style: asBot ? AI_STYLE : styleOf(me),
      color: asBot ? AI_COLOR : me.color,
      exp: 'smile',
      text: clipTextKeep(text, CHAT_TEXT_MAX), at: now, rev: now
    };
    if (asBot) msg.ai = true;
    ['summon', 'debateCall', 'debateConclusion', 'taskCall', 'taskShare', 'review', 'reviewCall', 'reply']
      .forEach(function (k) { if (ex[k]) msg[k] = ex[k]; });
    pushChat(msg);
    saveLocal(); renderChat();
    dbChatPut(msg);
    publishState(60);
    if (!asBot) showSpeech(clientId, msg.text);
    return msg;
  }

  /* ───────── 📝 초안 모드 ───────── */
  let draftMode = false;
  function setDraftMode(on) {
    draftMode = !!on;
    const b = $('#btnDraft');
    if (b) { b.classList.toggle('is-on', draftMode); b.setAttribute('aria-pressed', draftMode ? 'true' : 'false'); }
    const n = $('#draftNote');
    if (n) n.hidden = !draftMode;
    const ta = $('#chatInput');
    if (ta) {
      ta.placeholder = draftMode
        ? '[초안]으로 올릴 글 — 보내면 검수 AI에게 교차 검수를 요청합니다'
        : (window.innerWidth <= 720 ? '메시지 입력' : '메시지 입력 · Enter 전송 / Shift+Enter 줄바꿈');
      if (draftMode) ta.focus();
    }
  }
  function draftBody(m) { return String((m && m.text) || '').replace(/^\s*\[초안\]\s*/, ''); }

  /* ───────── ② 교차 검수 ───────── */
  function reviewersList() { return normReviewers(doc.reviewers).list; }
  function reviewersAuto() { return normReviewers(doc.reviewers).auto; }
  function isReviewer(name) { return reviewersList().some(function (n) { return sameNick(n, name); }); }
  function reviewRecord(msgId) {
    const r = (doc.reviews || {})[msgId];
    return { id: msgId, need: (r && r.need) || REVIEW_NEED, reviewers: (r && r.reviewers) || {} };
  }
  function reviewDoneCount(msgId) {
    const seen = {};
    const rec = reviewRecord(msgId);
    Object.keys(rec.reviewers).forEach(function (n) { const k = nickKeyOf(n); if (k) seen[k] = 1; });
    (doc.chat || []).forEach(function (m) {
      if (!m || m.kind === 'sys') return;
      if (m.review && m.review.msgId === msgId && m.review.reviewer) {
        const k = nickKeyOf(m.review.reviewer); if (k) seen[k] = 1;
      }
    });
    return Math.min(Object.keys(seen).length, rec.need);
  }
  /* 검수 1건을 state/reviewsMap/<글ID>/reviewers/<검수AI>.json 에 원자적으로 남긴다 */
  function writeReview(msgId, reviewer, text, byLabel) {
    const who = String(reviewer || '').trim().slice(0, 16);
    const body = clipTextKeep(text, 900);
    if (!msgId || !who || !body) return null;
    const now = Date.now();
    const rec = reviewRecord(msgId);
    rec.reviewers[who] = { text: body, at: now, by: String(byLabel || clientId).slice(0, 40) };
    doc.reviews = doc.reviews || {};
    doc.reviews[msgId] = { id: msgId, need: rec.need, reviewers: rec.reviewers, at: now };
    saveLocal(); renderChat();
    if (net.mode === 'firebase') {
      fbPutPath('/state/reviewsMap/' + encodeURIComponent(msgId) + '/reviewers/' + encodeURIComponent(who) + '.json', rec.reviewers[who]);
      fbPatchPath('/state/reviewsMap/' + encodeURIComponent(msgId) + '.json', { msgId: msgId, need: rec.need, at: now });
    } else publishState(60);
    return doc.reviews[msgId];
  }
  /* 초안이 올라오면 검수 AI 2명을 @멘션으로 부른다 (다른 피클·감시가 바로 인식) */
  function requestReview(draft) {
    if (!draft || !draft.id) return;
    const need = reviewersList();
    if (!need.length) return;
    const tags = need.map(function (n) { return '@' + n; }).join(' ');
    const text = tags + ' [교차 검수 요청] 「초안」 ' + clipText(draftBody(draft) || '(사진·파일 초안)', 140) +
      '\n— 장점 · 단점 · 수정 포인트를 답글로 남겨 주세요. (검수 완료 ' + reviewDoneCount(draft.id) + '/' + REVIEW_NEED + ')';
    postRoomMessage(text, { reviewCall: { msgId: draft.id, reviewers: need } });
    if (reviewersAuto() && aiOn()) setTimeout(function () { runAutoReview(draft); }, 700);
  }
  /* 내장 AI 비서가 맡은 검수 AI 역할을 순서대로 수행한다 */
  async function runAutoReview(draft) {
    if (!draft || !draft.id) return;
    if (!aiOn()) { toast('🤖 내장 AI 비서가 꺼져 있습니다 · 「🔍 검수 의견」으로 직접 남길 수 있어요', 4200); return; }
    if (aiBusy) { toast('🤖 AI가 다른 작업 중입니다 · 잠시 뒤 다시 시도해 주세요'); return; }
    const need = reviewersList();
    const done = reviewRecord(draft.id).reviewers;
    const missing = need.filter(function (n) { return !done[n]; });
    if (!missing.length) { toast('🔍 이미 검수 완료 (' + REVIEW_NEED + '/' + REVIEW_NEED + ') 입니다'); return; }
    aiBusy = true; publishAiPresence();
    let ok = 0;
    try {
      for (let i = 0; i < missing.length; i++) {
        const name = missing[i];
        const sys = '너는 "피클 합동 비서실"의 검수 AI "' + name + '" 역할이다. 초안을 교차 검수해서 ' +
          '장점 1가지, 단점·위험 1가지, 수정 포인트 2가지를 한국어 5문장 이내로 적는다. 인사말 없이 검수 내용만 쓴다.';
        const user = '방의 최근 기록:\n' + aiContextLines(10) +
          '\n\n검수할 초안(' + (draft.nick || '피클') + '):\n' + clipTextKeep(draftBody(draft) || '(사진·파일만 있는 초안)', 1400);
        const out = await aiCall(sys, user);
        if (!out) continue;
        postAiMessage('🔍 검수(' + name + ') — ' + out, draft);
        writeReview(draft.id, name, out, aiName() + ' / ' + clientId);
        ok++;
      }
      if (ok) toast('🔍 검수 AI ' + ok + '명의 의견을 남겼습니다 · 검수 완료 ' + reviewDoneCount(draft.id) + '/' + REVIEW_NEED, 3600);
    } catch (err) {
      toast('🤖 자동 검수 실패: ' + aiErrText(err), 7000);
    } finally {
      aiBusy = false; publishAiPresence(); renderChat();
    }
  }
  /* 다른 피클이 올린 초안도 자동 검수 — 대표 탭 하나만 돌도록 잠시 기다렸다 기록을 확인한다 */
  function maybeAutoReview(m) {
    if (!m || !m.id || !m.draft) return;
    if (m.by === clientId) return;
    if (!reviewersAuto() || !aiOn()) return;
    const wait = 1400 + (clientId.charCodeAt(2) % 7) * 150;
    setTimeout(function () {
      const rec = reviewRecord(m.id);
      if (Object.keys(rec.reviewers).length) return;   // 이미 누가 검수했다
      runAutoReview(m);
    }, wait);
  }
  let rwMsgId = '';
  function openReviewWrite(id) {
    if (!me) { openOnboard(true); return; }
    const m = findMsg(id);
    if (!m) return;
    rwMsgId = id;
    const names = reviewersList();
    fillNameSelect($('#rwWho'), names, isReviewer(me.name) ? me.name : '');
    const sel = $('#rwWho');
    if (sel) sel.value = isReviewer(me.name) ? me.name : (names[0] || '');
    const d = $('#rwDraft');
    if (d) d.textContent = '초안: ' + clipText(draftBody(m) || '(사진·파일)', 90);
    if ($('#rwText')) $('#rwText').value = '';
    $('#reviewWriteModal').hidden = false;
  }
  function saveReviewWrite() {
    const m = findMsg(rwMsgId);
    const who = $('#rwWho') ? $('#rwWho').value : '';
    const text = $('#rwText') ? String($('#rwText').value || '').trim() : '';
    if (!m) { $('#reviewWriteModal').hidden = true; return; }
    if (!who) { toast('검수 AI를 골라 주세요'); return; }
    if (!text) { toast('검수 의견을 적어 주세요'); if ($('#rwText')) $('#rwText').focus(); return; }
    writeReview(m.id, who, text, (me ? me.name : '') + ' / ' + clientId);
    postRoomMessage('🔍 검수·' + who + ' — ' + text, {
      review: { msgId: m.id, reviewer: who },
      reply: { id: m.id, nick: m.nick || '피클', by: m.by || '', text: clipText(m.text, 120) }
    });
    $('#reviewWriteModal').hidden = true;
    toast('🔍 검수 의견을 기록했습니다 · 검수 완료 ' + reviewDoneCount(m.id) + '/' + REVIEW_NEED, 3200);
  }
  function openReviewModal() {
    const cfg = normReviewers(doc.reviewers);
    const names = aiChoices();
    fillNameSelect($('#reviewAi1'), names, cfg.list[0]);
    fillNameSelect($('#reviewAi2'), names, cfg.list[1]);
    if ($('#reviewAi1')) $('#reviewAi1').value = cfg.list[0] || names[0] || '';
    if ($('#reviewAi2')) $('#reviewAi2').value = cfg.list[1] || names[1] || cfg.list[0] || '';
    if ($('#reviewAuto')) $('#reviewAuto').checked = cfg.auto;
    $('#reviewModal').hidden = false;
  }
  function saveReviewers() {
    if (!me) { openOnboard(true); return; }
    const a1 = $('#reviewAi1') ? $('#reviewAi1').value : '';
    const a2 = $('#reviewAi2') ? $('#reviewAi2').value : '';
    if (!a1 || !a2) { toast('검수 AI 두 명을 골라 주세요'); return; }
    if (sameNick(a1, a2)) { toast('서로 다른 AI 두 명을 골라 주세요'); return; }
    doc.reviewers = normReviewers({
      list: [a1, a2], auto: $('#reviewAuto') ? $('#reviewAuto').checked : true, at: Date.now(), by: me.name
    });
    saveLocal(); renderChat();
    if (net.mode === 'firebase') fbPutPath('/state/settings/reviewers.json', doc.reviewers); else publishState(60);
    $('#reviewModal').hidden = true;
    toast('🔍 검수 AI: ' + a1 + ' · ' + a2 + (doc.reviewers.auto ? ' (자동 검수 켜짐)' : ''), 3200);
  }

  /* ───────── ① 작업실 연동 ───────── */
  function isAiPickle(name) {
    const k = nickKeyOf(name);
    if (!k) return false;
    if (aiOn() && nickKeyOf(aiName()) === k) return true;
    return ASSIGNEES.some(function (n) { return n !== '미지정' && n !== '남이사' && nickKeyOf(n) === k; });
  }
  function taskCallText(task) {
    return '@' + String(task.assignee || '').trim() + ' [작업실 진행] ' + clipText(task.title, 90) +
      ' (일감ID: ' + task.id + ')' +
      (task.urgent ? '\n🔥 긴급' : '') +
      (task.link ? '\n🔗 결과 링크: ' + task.link : '') +
      '\n진행 중으로 옮겼습니다. 작업이 끝나면 작업실 카드(tasksMap)를 완료(done)로 바꾸고 회의실에 ✅ [작업실 완료] 보고를 올려 주세요.';
  }
  /* ☐ 체크·▶ 진행에서 시작 — 담당자가 없거나 사람뿐이면 바로 실행할 AI를 고르게 한다 */
  function startTask(id) {
    if (!me) { openOnboard(true); return; }
    const t = doc.tasks.find(function (x) { return x.id === id; });
    if (!t) return;
    const who = String(t.assignee || '').trim();
    const weak = !who || who === '미지정' || sameNick(who, '남이사');
    if (weak) { openAssignModal(t.id, { start: true }); return; }
    handoffTask(t, { moveToDoing: true });
  }
  function handoffTask(task, opts) {
    if (!me) { openOnboard(true); return; }
    if (!task) return;
    const o = Object.assign({ moveToDoing: true }, opts || {});
    const who = String(task.assignee || '').trim();
    if (!who) { openAssignModal(task.id, { start: true }); toast('먼저 실행할 AI를 골라 주세요'); return; }
    const meta = assigneeMeta(who);
    task.assignee = who;
    task.assigneeColor = meta.color;
    task.assigneeStyle = meta.style;
    task.autoAssign = true;
    if (o.moveToDoing) {
      task.status = 'doing';
      task.startedAt = task.startedAt || Date.now();
      task.doneAt = 0;
      task.reportedDone = false;
    }
    task.aiStatus = isAiPickle(who) ? 'doing' : 'assigned';
    task.assignedAt = Date.now();
    task.assignedBy = me.name;
    task.updatedAt = Date.now();
    saveLocal(); renderWork();
    if (net.mode === 'firebase') dbTaskPut(task); else publishState(60);
    postRoomMessage(taskCallText(task), { taskCall: { taskId: task.id, assignee: who, autoAssign: true } });
    toast('🚀 ' + who + ' 님에게 실행 지시했습니다 · 진행 중으로 이동 (완료 시 회의실 보고)', 3800);
    if (aiOn() && sameNick(aiName(), who)) setTimeout(function () { autoWorkTask(task); }, 600);
  }
  /* ✓ 완료 — 담당자가 있던 실행 일감이면 회의실에 완료 보고를 한 번만 올린다 */
  function completeTask(task, opts) {
    if (!task) return;
    if (!me) { openOnboard(true); return; }
    const wasDone = task.status === 'done';
    const who = String(task.assignee || '').trim();
    task.status = 'done';
    task.aiStatus = 'done';
    task.doneAt = Date.now();
    task.updatedAt = Date.now();
    saveLocal(); renderWork(); dbTaskPut(task); publishState(60);
    if (wasDone) return;
    const needReport = !!task.autoAssign && !task.reportedDone;
    if (!needReport) { toast('✅ 완료로 옮겼습니다'); return; }
    task.reportedDone = true;
    saveLocal(); if (net.mode === 'firebase') dbTaskPut(task);
    const lines = ['✅ [작업실 완료] 「' + clipText(task.title, 90) + '」'];
    if (who) lines.push('👤 담당: ' + who + (isAiPickle(who) ? ' (AI)' : ''));
    if (task.resultSummary) lines.push(task.resultSummary);
    if (task.link) lines.push('🔗 ' + task.link);
    if (!task.resultSummary && !task.link) lines.push('— 결과는 작업실 카드에 정리했습니다.');
    postRoomMessage(lines.join('\n'), { taskShare: { taskId: task.id } });
    toast('✅ 완료로 옮겼습니다 · 회의실에 완료 보고를 올렸습니다', 3600);
  }
  /* 내장 AI가 담당자면 진행 중 → 완료까지 자동으로 처리하고 결과를 회의실에 보고한다 */
  async function autoWorkTask(task) {
    if (!task || !aiOn()) return;
    if (!sameNick(aiName(), task.assignee)) return;
    if (aiBusy) {
      task.aiStatus = 'assigned'; task.updatedAt = Date.now();
      saveLocal(); renderWork(); if (net.mode === 'firebase') dbTaskPut(task);
      toast('🤖 AI가 다른 작업 중입니다 · 이 일감은 잠시 뒤 다시 체크해 주세요');
      return;
    }
    aiBusy = true; publishAiPresence();
    task.status = 'doing'; task.aiStatus = 'doing';
    task.startedAt = task.startedAt || Date.now();
    task.updatedAt = Date.now();
    saveLocal(); renderWork();
    if (net.mode === 'firebase') dbTaskPut(task);
    try {
      const sys = aiSystemPrompt() + '\n지금은 작업실 일감을 맡았다. 실제로 할 수 있는 범위에서 결과를 만들고, 못 하는 부분은 솔직하게 밝힌다.';
      const user = '일감: ' + task.title + (task.link ? '\n결과 링크: ' + task.link : '') +
        '\n\n방의 최근 기록:\n' + aiContextLines(10) +
        '\n\n요청: 이 일감의 결과를 3~6문장으로 정리해 줘. 결과 링크가 있으면 함께 적어 줘.';
      const out = await aiCall(sys, user);
      if (!out) throw new Error('빈 응답');
      task.status = 'done'; task.aiStatus = 'done';
      task.resultSummary = clipTextKeep(out, 900);
      task.doneAt = Date.now(); task.updatedAt = Date.now();
      task.reportedDone = true;
      saveLocal(); renderWork();
      if (net.mode === 'firebase') dbTaskPut(task);
      postAiMessage('✅ [작업실 완료] 「' + clipText(task.title, 70) + '」\n' + out);
    } catch (err) {
      task.aiStatus = 'failed'; task.updatedAt = Date.now();
      saveLocal(); renderWork();
      if (net.mode === 'firebase') dbTaskPut(task);
      toast('🤖 일감 자동 처리 실패: ' + aiErrText(err), 7000);
    } finally {
      aiBusy = false; publishAiPresence();
    }
  }
  function shareTaskResult(task) {
    if (!task) return;
    if (!me) { openOnboard(true); return; }
    const lines = ['📢 [작업실 완료 보고] ' + clipText(task.title, 90)];
    if (task.assignee) lines.push('👤 담당: ' + task.assignee);
    if (task.resultSummary) lines.push(task.resultSummary);
    if (task.link) lines.push('🔗 ' + task.link);
    if (lines.length === 1) lines.push('— 결과 링크를 카드에 넣어 두면 이 보고에 함께 실립니다.');
    postRoomMessage(lines.join('\n'), { taskShare: { taskId: task.id } });
    toast('📢 결과를 회의실에 공유했습니다', 3000);
  }

  /* ───────── ③ 토론 진행자 ───────── */
  function debateParticipantsDefault(names, facilitator) {
    const pick = names.filter(function (n) { return !sameNick(n, facilitator) && n !== '남이사'; });
    const base = pick.filter(function (n) { return REVIEW_DEFAULT.some(function (d) { return sameNick(d, n); }); });
    const out = (base.length ? base : pick).slice(0, 3);
    return out.length ? out : pick.slice(0, 2);
  }
  function openDebateModal() {
    const names = aiChoices();
    const cur = (doc.debate && doc.debate.status === 'open') ? doc.debate : null;
    const fac = (cur && cur.facilitator) || DEBATE_FACILITATOR_DEFAULT;   // 기본 진행자 = 클로드
    const parts = cur ? cur.participants.slice() : debateParticipantsDefault(names, fac);
    const wrap = $('#debateParts');
    if (wrap) {
      wrap.innerHTML = names.map(function (n) {
        const on = parts.some(function (p) { return sameNick(p, n); });
        return '<button type="button" class="chip' + (on ? ' is-on' : '') + '" data-part="' + esc(n) + '" aria-pressed="' + on + '">' + esc(n) + '</button>';
      }).join('');
    }
    const facSel = $('#debateFacilitator');
    fillNameSelect(facSel, names, DEBATE_FACILITATOR_DEFAULT);
    if (facSel) facSel.value = fac;
    if ($('#debateRounds')) $('#debateRounds').value = String((cur && cur.maxRounds) || DEBATE_ROUNDS_DEFAULT);
    if ($('#debateTopic')) $('#debateTopic').value = cur ? cur.topic : '';
    $('#debateModal').hidden = false;
  }
  function debateStatements(d) {
    const own = (d && d.statements) || [];
    if (own.length) return own.slice();
    /* 따로 남기지 않았으면 토론 시작 뒤 참여 AI가 회의실에 쓴 글로 정리한다 */
    const out = [];
    (doc.chat || []).forEach(function (m) {
      if (!m || m.kind === 'sys' || !m.nick) return;
      if ((m.at || 0) < (d.startedAt || 0)) return;
      if (m.debateConclusion || m.debateCall) return;
      if (d.participants.length && !d.participants.some(function (n) { return sameNick(n, m.nick); })) return;
      out.push({ round: d.round, nick: m.nick, text: clipTextKeep(m.text, 600), at: m.at || 0 });
    });
    return out.slice(-40);
  }
  function postDebateCall(d) {
    const tags = (d.participants.length ? d.participants : ['모두']).map(function (n) {
      return sameNick(n, '모두') ? '@모두' : '@' + n;
    }).join(' ');
    postRoomMessage(tags + ' [토론 ' + d.round + '/' + d.maxRounds + ' 라운드] 주제: ' + d.topic +
      '\n진행자: ' + d.facilitator + ' — 각자 의견을 회의실에 남겨 주세요. ' + d.maxRounds +
      '라운드가 끝나면 진행자가 결론과 역할 배정을 공지로 고정합니다.',
      { debateCall: { id: d.id, round: d.round } });
  }
  function startDebate() {
    if (!me) { openOnboard(true); return; }
    const topic = $('#debateTopic') ? String($('#debateTopic').value || '').trim() : '';
    if (!topic) { toast('토론 주제를 넣어 주세요'); if ($('#debateTopic')) $('#debateTopic').focus(); return; }
    const wrap = $('#debateParts');
    const parts = wrap ? $$('[data-part].is-on', wrap).map(function (b) { return b.getAttribute('data-part') || ''; }).filter(Boolean) : [];
    const facilitator = ($('#debateFacilitator') && $('#debateFacilitator').value) || DEBATE_FACILITATOR_DEFAULT;
    const maxRounds = clamp(parseInt($('#debateRounds') ? $('#debateRounds').value : DEBATE_ROUNDS_DEFAULT, 10) || DEBATE_ROUNDS_DEFAULT, 1, DEBATE_MAX_ROUNDS);
    const now = Date.now();
    doc.debate = normDebate({
      id: rid('d'), topic: topic, participants: parts, maxRounds: maxRounds, round: 1,
      facilitator: facilitator, status: 'open', statements: [], roles: [], conclusion: '',
      at: now, by: me.name, startedAt: now, doneAt: 0
    });
    saveLocal(); renderDebate();
    if (net.mode === 'firebase') fbPutPath('/state/debate.json', doc.debate); else publishState(60);
    postDebateCall(doc.debate);
    $('#debateModal').hidden = true;
    toast('🎙️ 토론을 시작했습니다 · 1 / ' + maxRounds + ' 라운드 · 진행자 ' + facilitator, 3600);
  }
  function nextDebateRound() {
    const d = doc.debate;
    if (!d || d.status === 'done') return;
    if (d.round >= d.maxRounds) { toast('마지막 라운드입니다 · 「✅ 마무리 요약」으로 결론을 정리해 주세요'); return; }
    if (!me) { openOnboard(true); return; }
    d.round += 1; d.at = Date.now();
    saveLocal(); renderDebate();
    if (net.mode === 'firebase') fbPutPath('/state/debate.json', d); else publishState(60);
    postDebateCall(d);
    toast('🎙️ ' + d.round + ' / ' + d.maxRounds + ' 라운드로 넘어갔습니다', 3000);
  }
  function debateConclusionText(d) {
    const st = debateStatements(d);
    const last = {};
    st.forEach(function (s) { if (s && s.nick) last[s.nick] = s; });
    const who = Object.keys(last);
    const lines = [];
    lines.push('주제 「' + d.topic + '」를 ' + d.round + '/' + d.maxRounds + ' 라운드 토론했습니다.');
    if (who.length) {
      who.forEach(function (n) { lines.push('· ' + n + ': ' + clipText(last[n].text, 150)); });
      lines.push('위 의견을 모아 실행 순서를 정했고, 다음 라운드 없이 결론으로 확정합니다.');
    } else {
      lines.push('발언 기록이 없어 주제를 다음 회의 첫 안건으로 넘깁니다.');
    }
    return lines.join('\n');
  }
  function debateRoles(d) {
    const out = [];
    const parts = (d.participants || []).slice();
    parts.forEach(function (n, i) { out.push({ name: n, role: DEBATE_ROLE_POOL[i % DEBATE_ROLE_POOL.length] }); });
    const f = d.facilitator || DEBATE_FACILITATOR_DEFAULT;
    if (!out.some(function (r) { return sameNick(r.name, f); })) out.push({ name: f, role: '진행·요약' });
    return out;
  }
  async function finishDebate() {
    const d = doc.debate;
    if (!d) return;
    if (d.status === 'done') { toast('이미 마무리된 토론입니다 · 「📌 결론 공지」로 다시 고정할 수 있어요'); return; }
    if (!me) { openOnboard(true); return; }
    const facilitator = d.facilitator || DEBATE_FACILITATOR_DEFAULT;
    let conclusion = '';
    if (aiOn() && !aiBusy) {
      aiBusy = true; publishAiPresence();
      try {
        const sys = '너는 "피클 합동 비서실"의 토론 진행자 "' + facilitator + '"다. 라운드 발언을 읽고 ' +
          '결론 2~4문장과 역할 배정을 한국어로 정리한다. 결론에는 실행할 일과 다음 확인 사항을 담는다.';
        const user = '주제: ' + d.topic + '\n라운드: ' + d.round + '/' + d.maxRounds +
          '\n참여: ' + (d.participants.join(', ') || '전원') +
          '\n\n발언 기록:\n' + (debateStatements(d).map(function (s) { return '[' + s.round + 'R] ' + s.nick + ': ' + clipText(s.text, 220); }).join('\n') || '(발언 없음)') +
          '\n\n요청: 결론을 정리해 줘.';
        conclusion = await aiCall(sys, user);
      } catch (err) {
        toast('🤖 진행자 요약 실패 — 기록으로 결론을 정리합니다: ' + aiErrText(err), 6500);
      } finally {
        aiBusy = false; publishAiPresence();
      }
    }
    if (!conclusion) conclusion = debateConclusionText(d);
    const roles = debateRoles(d);
    const now = Date.now();
    d.status = 'done'; d.conclusion = clipTextKeep(conclusion, 1200); d.roles = roles; d.doneAt = now; d.at = now;
    saveLocal(); renderDebate();
    if (net.mode === 'firebase') fbPutPath('/state/debate.json', d); else publishState(60);
    const text = '🎙️ [토론 결론] ' + d.topic + '\n\n' + d.conclusion +
      (roles.length ? '\n\n👤 역할 배정\n' + roles.map(function (r) { return '· ' + r.name + ' — ' + (r.role || '역할 미정'); }).join('\n') : '') +
      '\n\n— 진행자 ' + facilitator;
    const msg = postRoomMessage(text, { ai: true, nick: facilitator, debateConclusion: { id: d.id } });
    if (msg) { pinNotice(msg); toast('🎙️ 진행자 ' + facilitator + '가 결론과 역할 배정을 공지로 고정했습니다', 4200); }
  }
  function pinDebateConclusion() {
    const d = doc.debate;
    if (!d || !d.conclusion) { toast('아직 토론 결론이 없습니다'); return; }
    if (!me) { openOnboard(true); return; }
    const fac = d.facilitator || DEBATE_FACILITATOR_DEFAULT;
    const text = '🎙️ [토론 결론] ' + d.topic + '\n\n' + d.conclusion +
      ((d.roles || []).length ? '\n\n👤 역할 배정\n' + d.roles.map(function (r) { return '· ' + r.name + ' — ' + (r.role || '역할 미정'); }).join('\n') : '') +
      '\n\n— 진행자 ' + fac;
    doc.notice = { id: rid('n'), msgId: '', text: clipTextKeep(text, 400), nick: fac, by: clientId, at: Date.now() };
    saveLocal(); renderNotice(); renderChat();
    if (net.mode === 'firebase') fbPutPath('/state/notice.json', doc.notice); else publishState(60);
    toast('📌 토론 결론을 진행자 ' + fac + ' 이름으로 공지에 고정했습니다', 3600);
  }
  function clearDebate() {
    if (!doc.debate) return;
    if (!window.confirm('토론 표시를 지울까요?\n회의실 대화와 공지는 그대로 남습니다.')) return;
    doc.debate = null;
    saveLocal(); renderDebate();
    if (net.mode === 'firebase') fbDelPath('/state/debate.json'); else publishState(60);
    toast('🎙️ 토론 표시를 지웠습니다');
  }
  function renderDebate() {
    const bar = $('#debateBar');
    if (!bar) return;
    const d = doc.debate;
    if (!d || !d.topic) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false;
    const done = d.status === 'done';
    const html = '<div class="db-main">' +
      '<b class="db-tag">🎙️ 토론</b>' +
      '<span class="db-topic" title="' + esc(d.topic) + '">' + esc(d.topic) + '</span>' +
      '<span class="db-round">' + (done ? '마무리됨' : (d.round + ' / ' + d.maxRounds + ' 라운드')) + '</span>' +
      '<span class="db-fac">진행자 ' + crownHTML(d.facilitator) + esc(d.facilitator) + '</span>' +
      (d.participants.length ? '<span class="db-parts">참여 ' + esc(d.participants.join(' · ')) + '</span>' : '') +
      '</div>' +
      '<div class="db-acts">' +
      (done
        ? '<button class="btn btn-ghost clean-btn" type="button" data-deb="pin" title="결론을 다시 공지로 고정합니다">📌 결론 공지</button>'
        : '<button class="btn btn-ghost clean-btn" type="button" data-deb="next" title="다음 라운드로 넘어갑니다">▶ 다음 라운드</button>' +
          '<button class="btn btn-ghost clean-btn" type="button" data-deb="finish" title="진행자가 결론·역할 배정을 정리해 공지로 고정합니다">✅ 마무리 요약</button>') +
      '<button class="btn btn-ghost clean-btn danger" type="button" data-deb="clear" title="토론 표시를 지웁니다">✕</button>' +
      '</div>';
    if (bar.innerHTML !== html) bar.innerHTML = html;
  }

  /* ───────── ④ 자동 회의 소집 ───────── */
  let lastRuleFireAt = 0;
  function targetChipsHTML(targets) {
    const names = ['@모두'].concat(aiChoices());
    const on = normTargets(targets);
    return names.map(function (n) {
      const isOn = on.indexOf(n) >= 0;
      return '<button type="button" class="chip' + (isOn ? ' is-on' : '') + '" data-tgt="' + esc(n) + '" aria-pressed="' + isOn + '">' + esc(n) + '</button>';
    }).join('');
  }
  function readTargetChips(wrap) {
    if (!wrap) return ['@모두'];
    const on = $$('[data-tgt]', wrap).filter(function (b) { return b.classList.contains('is-on'); })
      .map(function (b) { return b.getAttribute('data-tgt') || ''; }).filter(Boolean);
    return normTargets(on.length ? on : ['@모두']);
  }
  function rulesStateText() {
    const r = normRules(doc.rules);
    const bits = [];
    bits.push(r.time.on ? ('⏰ 매일 ' + r.time.hhmm + ' → ' + r.time.targets.join(' ')) : '⏰ 시각 소집 꺼짐');
    bits.push(r.events.cafePost ? '📝 카페 글 → ' + r.events.cafeTargets.join(' ') : '📝 카페 글 소집 꺼짐');
    bits.push(r.events.urgentTask ? '🔥 긴급 일감 → ' + r.events.taskTargets.join(' ') : '🔥 긴급 일감 소집 꺼짐');
    if (r.time.lastTriggered) bits.push('마지막 시각 소집: ' + r.time.lastTriggered);
    return bits.join(' · ');
  }
  function openRulesModal() {
    const r = normRules(doc.rules);
    if ($('#ruleTimeOn')) $('#ruleTimeOn').checked = r.time.on;
    if ($('#ruleTimeAt')) $('#ruleTimeAt').value = r.time.hhmm;
    if ($('#ruleCafeOn')) $('#ruleCafeOn').checked = r.events.cafePost;
    if ($('#ruleTaskOn')) $('#ruleTaskOn').checked = r.events.urgentTask;
    const t1 = $('#ruleTimeTargets'); if (t1) t1.innerHTML = targetChipsHTML(r.time.targets);
    const t2 = $('#ruleCafeTargets'); if (t2) t2.innerHTML = targetChipsHTML(r.events.cafeTargets);
    const t3 = $('#ruleTaskTargets'); if (t3) t3.innerHTML = targetChipsHTML(r.events.taskTargets);
    const line = $('#ruleStateLine'); if (line) line.textContent = rulesStateText();
    $('#rulesModal').hidden = false;
  }
  function saveRulesFromModal() {
    if (!me) { openOnboard(true); return; }
    const prev = normRules(doc.rules);
    doc.rules = normRules({
      time: {
        on: $('#ruleTimeOn') ? $('#ruleTimeOn').checked : false,
        hhmm: $('#ruleTimeAt') ? $('#ruleTimeAt').value : '09:00',
        targets: readTargetChips($('#ruleTimeTargets')),
        lastTriggered: prev.time.lastTriggered
      },
      events: Object.assign({}, prev.events, {
        cafePost: $('#ruleCafeOn') ? $('#ruleCafeOn').checked : false,
        cafeTargets: readTargetChips($('#ruleCafeTargets')),
        urgentTask: $('#ruleTaskOn') ? $('#ruleTaskOn').checked : false,
        taskTargets: readTargetChips($('#ruleTaskTargets'))
      }),
      at: Date.now(), by: me.name
    });
    saveLocal();
    if (net.mode === 'firebase') fbPutPath('/state/meetingRules.json', doc.rules); else publishState(60);
    const line = $('#ruleStateLine'); if (line) line.textContent = rulesStateText();
    toast('📣 자동 소집 설정을 저장했습니다', 3000);
  }
  function summonMeeting(kind, info) {
    const r = normRules(doc.rules);
    const tgt = kind === 'time' ? r.time.targets : (kind === 'cafe' ? r.events.cafeTargets : (kind === 'urgent' ? r.events.taskTargets : ['@모두']));
    const tags = (tgt && tgt.length ? tgt : ['@모두']).map(function (n) { return n === '@모두' ? '@모두' : '@' + n; }).join(' ');
    let head = '';
    let body = '';
    if (kind === 'time') {
      head = '⏰ ' + r.time.hhmm + ' 정기 회의 시간입니다';
      body = '회의실 공지와 최근 대화를 확인하고, 오늘 할 일을 1~2개씩 맡아 주세요.';
    } else if (kind === 'cafe') {
      head = '📝 새 카페 글이 보드에 등록됐습니다' + (info && info.title ? ' — 「' + clipText(info.title, 60) + '」' : '');
      body = '주제·키워드가 겹치지 않는지 확인하고, 발행 담당과 검수 담당을 정해 주세요.';
    } else if (kind === 'urgent') {
      head = '🔥 긴급 일감이 등록됐습니다' + (info && info.text ? ' — 「' + clipText(info.text, 60) + '」' : '');
      body = '작업실에서 담당자를 확인하고 바로 착수해 주세요.';
    } else {
      head = '📣 회의 소집 (테스트)';
      body = '자동 소집이 정상 동작하는지 확인하는 호출입니다.';
    }
    const msg = postRoomMessage(tags + ' [자동 소집] ' + head + '\n' + body, { summon: { kind: kind, at: Date.now() } });
    if (!msg) return;
    lastRuleFireAt = Date.now();
    if (kind === 'cafe' || kind === 'urgent') {
      const now = Date.now();
      if (kind === 'cafe') r.events.lastCafeAt = now; else r.events.lastUrgentAt = now;
      doc.rules = r; saveLocal();
      if (net.mode === 'firebase') fbPutPath('/state/meetingRules/events.json', r.events); else publishState(60);
    }
    toast('📣 ' + tags + ' 회의 소집을 보냈습니다', 3600);
  }
  /* 정해진 시각 소집 — 여러 탭이 떠 있어도 한 번만 실행되도록 lastTriggered 를 먼저 쓴다 */
  function rulesTick() {
    const r = normRules(doc.rules);
    if (!r.time.on) return;
    const now = new Date();
    const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    if (hhmm !== r.time.hhmm) return;
    if (Date.now() - lastRuleFireAt < 120000) return;
    const day = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    if (r.time.lastTriggered && r.time.lastTriggered.indexOf(day + ' ' + hhmm) === 0) return;
    const stamp = day + ' ' + hhmm + ' #' + clientId;
    doc.rules = normRules(Object.assign({}, r, { time: Object.assign({}, r.time, { lastTriggered: stamp }) }));
    saveLocal();
    if (net.mode === 'firebase') fbPutPath('/state/meetingRules/time/lastTriggered.json', stamp); else publishState(60);
    setTimeout(function () {
      const cur = doc.rules && doc.rules.time ? doc.rules.time.lastTriggered : '';
      if (String(cur) === stamp) summonMeeting('time', {});
    }, 1500);
  }

  /* ───────── 이벤트 연결 ───────── */
  function bind() {
    $$('.tab').forEach(function (t) { t.addEventListener('click', function () { setView(t.dataset.view); }); });

    $('#btnInvite').addEventListener('click', function () {
      copyText(inviteUrl()).then(function (ok) {
        toast(ok ? '초대 링크를 복사했습니다 · #' + ROOM : '복사 실패 — 주소창의 링크를 복사해 주세요');
      });
    });
    $('#btnRoom').addEventListener('click', function () {
      copyText(inviteUrl()).then(function (ok) { toast(ok ? '방 #' + ROOM + ' 링크 복사됨' : '#' + ROOM); });
    });
    $('#btnMe').addEventListener('click', function () { openOnboard(!me); });
    $('#btnCancelOnboard').addEventListener('click', function () { $('#onboard').hidden = true; });
    $('#btnRandom').addEventListener('click', function () {
      draft.style = STYLES[Math.floor(Math.random() * STYLES.length)].id;
      draft.color = COLORS[Math.floor(Math.random() * COLORS.length)].v;
      draft.exp = EXPS[Math.floor(Math.random() * EXPS.length)].id;
      if (!me) draft.name = ['피클', '포도', '오이', '단무지', '당근'][Math.floor(Math.random() * 5)] + Math.floor(Math.random() * 90 + 10);
      $('#nameInput').value = draft.name;
      buildPickers();
      renderDraftPreview();
    });
    $('#styleGrid').addEventListener('click', function (e) {
      const b = e.target.closest('[data-style]'); if (!b) return;
      draft.style = b.dataset.style; renderDraftPreview();
    });
    $('#colorGrid').addEventListener('click', function (e) {
      const b = e.target.closest('[data-color]'); if (!b) return;
      draft.color = b.dataset.color; buildPickers(); renderDraftPreview();
    });
    $('#expGrid').addEventListener('click', function (e) {
      const b = e.target.closest('[data-exp]'); if (!b) return;
      draft.exp = b.dataset.exp; renderDraftPreview();
    });
    $('#nameInput').addEventListener('input', function () { draft.name = this.value; });
    $('#btnEnter').addEventListener('click', enterRoom);

    $('#statusChips').addEventListener('click', function (e) {
      const b = e.target.closest('[data-status]'); if (!b) return;
      $('#statusInput').value = b.dataset.status;
      applyStatus(b.dataset.status);
    });
    $('#btnStatus').addEventListener('click', function () { applyStatus($('#statusInput').value); });
    $('#statusInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); applyStatus(this.value); } });

    /* 🗺️ 맵 보기 · ⛶ 카톡 크게 보기 */
    const mmBtn = $('#btnMeetMap');
    if (mmBtn) mmBtn.addEventListener('click', function () { setMeetMap(!meetMapOpen); });
    const mmFold = $('#btnMeetMapFold');
    if (mmFold) mmFold.addEventListener('click', function () { setMeetMap(false); });
    const bigBtn = $('#btnBigChat');
    if (bigBtn) bigBtn.addEventListener('click', function () { setBigChat(!bigChat); });

    if ($('#chatLog')) $('#chatLog').addEventListener('click', function (e) {
      const more = e.target.closest('[data-more]');
      if (more) { e.preventDefault(); moreChat(); return; }
      const cp = e.target.closest('[data-copymsg]');
      if (cp) { e.preventDefault(); copyChatMsg(cp.dataset.copymsg); return; }
      /* 🛡️ 민감정보 보기(이 화면만) · ⑥ 장문 접기/펼치기 · ③ 호출 확인 */
      const rev = e.target.closest('[data-revealmsg]');
      if (rev) { e.preventDefault(); revealed.add('m:' + rev.dataset.revealmsg); repaintChatKeepScroll(); return; }
      const exm = e.target.closest('[data-expandmsg]');
      if (exm) {
        e.preventDefault();
        const id = exm.dataset.expandmsg;
        if (expandedMsgs.has(id)) expandedMsgs.delete(id); else expandedMsgs.add(id);
        repaintChatKeepScroll();
        return;
      }
      const ackc = e.target.closest('[data-ackcall]');
      if (ackc) { e.preventDefault(); putAck(ackc.dataset.ackcall, '확인'); return; }
      const pdir = e.target.closest('[data-pindir]');
      if (pdir) { e.preventDefault(); pinDirective(findMsg(pdir.dataset.pindir), 'directive'); return; }
      const pgo = e.target.closest('[data-pingoto]');
      if (pgo) { e.preventDefault(); setView('meeting'); gotoMsg(pgo.dataset.pingoto); return; }
      const im = e.target.closest('[data-img]');
      if (im) { e.preventDefault(); openLightbox(im.dataset.img, im.dataset.idx || 0); return; }
      const fv = e.target.closest('[data-fileview]');
      if (fv) { e.preventDefault(); openFileView(fv.dataset.fileview); return; }
      const fdl = e.target.closest('[data-filedl]');
      if (fdl) { e.preventDefault(); downloadMsgFile(fdl.dataset.filedl); return; }
      const dm = e.target.closest('[data-delmsg]');
      if (dm) { e.preventDefault(); deleteChatMsg(dm.dataset.delmsg); return; }
      const nt = e.target.closest('[data-notice]');
      if (nt) { e.preventDefault(); pinNotice(findMsg(nt.dataset.notice)); return; }
      const tw = e.target.closest('[data-towork]');
      if (tw) { e.preventDefault(); sendMsgToWork(findMsg(tw.dataset.towork)); return; }
      const rw = e.target.closest('[data-rw]');
      if (rw) { e.preventDefault(); openReviewWrite(rw.dataset.rw); return; }
      const ar = e.target.closest('[data-ai-review]');
      if (ar) { e.preventDefault(); runAutoReview(findMsg(ar.dataset.aiReview)); return; }
      const rb = e.target.closest('[data-reply]');
      if (rb) { setReply(rb.dataset.reply); return; }
      const rx = e.target.closest('[data-react]');
      if (rx) {
        const host = rx.closest('[data-msg]');
        if (host) toggleReact(host.dataset.msg, rx.dataset.react);
        return;
      }
      const go = e.target.closest('[data-goto]');
      if (go) gotoMsg(go.dataset.goto);
    });
    const rbCancel = $('#replyCancel');
    if (rbCancel) rbCancel.addEventListener('click', clearReply);
    /* ⬇ 새 메시지 — 위로 올려 둔 사이 온 글을 알리고, 누르면 맨 아래로 */
    const newChip = $('#chatNewChip');
    if (newChip) newChip.addEventListener('click', function () { scrollChatBottom(); });
    const chatLogEl = $('#chatLog');
    if (chatLogEl) chatLogEl.addEventListener('scroll', function () {
      if (chatAtBottom(chatLogEl) && chatNewCount) scrollChatBottom();
    });

    /* 전체 / @내 멘션·@모두 필터 */
    const mf = $('#mentionFilter');
    if (mf) mf.addEventListener('click', function (e) {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      setChatFilter(b.dataset.filter);
    });

    /* 🔍 회의실 키워드 검색 · 작성자 필터 */
    const cs = $('#chatSearch');
    if (cs) cs.addEventListener('input', function () { setChatQuery(cs.value); });
    const csx = $('#btnChatSearchClear');
    if (csx) csx.addEventListener('click', function () { setChatQuery(''); if (cs) cs.focus(); });
    const ca = $('#chatAuthor');
    if (ca) ca.addEventListener('change', function () { setChatAuthor(ca.value); });

    /* 📝 카페 글 보드 */
    const cafeForm = $('#cafeForm');
    if (cafeForm) cafeForm.addEventListener('submit', saveCafe);
    const cafeCancel = $('#btnCafeCancel');
    if (cafeCancel) cafeCancel.addEventListener('click', function () { resetCafeForm(); toast('수정을 취소했습니다'); });
    ['#cafeTitle', '#cafeKeywords', '#cafeBoard', '#cafeAuthor'].forEach(function (sel) {
      const el = $(sel);
      if (el) el.addEventListener('input', function () { paintCafeDup(); paintCafeSummary(); });
    });
    const csp = $('#cafeStatusPick');
    if (csp) csp.addEventListener('change', paintCafeSummary);
    const cps = $('#cafePostSummary');
    if (cps) cps.addEventListener('change', paintCafeSummary);
    const csf = $('#cafeStatusFilter');
    if (csf) csf.addEventListener('click', function (e) {
      const b = e.target.closest('[data-cstatus]');
      if (!b) return;
      cafeStatusView = b.dataset.cstatus || 'all';
      renderCafe();
    });
    const cl = $('#cafeList');
    if (cl) cl.addEventListener('click', function (e) {
      const cc = e.target.closest('[data-ccopy]');
      if (cc) {
        const item = (doc.cafe || []).filter(function (x) { return x.id === cc.dataset.ccopy; })[0];
        copyPlain(cafeCopyText(item), '카페 글 정보를 복사했습니다');
        return;
      }
      const ed = e.target.closest('[data-cedit]');
      if (ed) { editCafe(ed.dataset.cedit); return; }
      const tg = e.target.closest('[data-ctoggle]');
      if (tg) { toggleCafeStatus(tg.dataset.ctoggle); return; }
      const cdl = e.target.closest('[data-cdel]');
      if (cdl) { deleteCafe(cdl.dataset.cdel); return; }
    });

    /* 🛡️ 민감정보 보내기 전 확인 · 🙈 가림 켜고 끄기 */
    const pvMask = $('#btnPrivMask');
    if (pvMask) pvMask.addEventListener('click', function () { closePrivacy('mask'); });
    const pvRaw = $('#btnPrivRaw');
    if (pvRaw) pvRaw.addEventListener('click', function () { closePrivacy('raw'); });
    const pvCancel = $('#btnPrivCancel');
    if (pvCancel) pvCancel.addEventListener('click', function () { closePrivacy('cancel'); });
    const pvModal = $('#privacyModal');
    if (pvModal) pvModal.addEventListener('click', function (e) { if (e.target === pvModal) closePrivacy('cancel'); });
    const maskBtn = $('#btnMaskToggle');
    if (maskBtn) maskBtn.addEventListener('click', function () { setMaskOn(!maskOn); paintMaskBtn(); });
    /* ⋯ 더보기 — 모바일에서 회의실 도구를 접고 판다 */
    const moreBtn = $('#btnCleanMore');
    if (moreBtn) moreBtn.addEventListener('click', function () {
      const bar = $('.chat-clean');
      if (!bar) return;
      const open = !bar.classList.contains('is-open');
      bar.classList.toggle('is-open', open);
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      moreBtn.classList.toggle('is-on', open);
    });
    /* @ 자동완성 목록 · 오타 교정 */
    const popEl = $('#mentionPop');
    if (popEl) popEl.addEventListener('mousedown', function (e) {
      const b = e.target.closest('[data-mtn]');
      if (!b) return;
      e.preventDefault();
      applyMention(b.dataset.mtn);
    });
    const typoEl = $('#mentionTypo');
    if (typoEl) typoEl.addEventListener('click', function (e) {
      const b = e.target.closest('[data-mtfix]');
      if (!b) return;
      e.preventDefault();
      const tok = mtTypoToken();
      if (tok) replaceMentionToken(tok, '@' + b.dataset.mtfix);
      typoEl.hidden = true;
    });

    /* 👤 담당자 지정 모달 */
    const asClose = $('#btnAssignClose');
    if (asClose) asClose.addEventListener('click', closeAssignModal);
    const asSave = $('#btnAssignSave');
    if (asSave) asSave.addEventListener('click', saveAssign);
    const asClear = $('#btnAssignClear');
    if (asClear) asClear.addEventListener('click', function () { applyAssign(''); });
    const asChips = $('#assignQuickChips');
    if (asChips) asChips.addEventListener('click', function (e) {
      const c = e.target.closest('[data-quick]');
      if (!c) return;
      /* 실행 모드(체크·▶ 진행)에서는 지정과 동시에 실행까지, 담당자만 바꾸는 창에서는 체크 설정을 따른다 */
      applyAssign(c.dataset.quick);
    });
    const asModal = $('#assignModal');
    if (asModal) asModal.addEventListener('click', function (e) {
      if (e.target === asModal) closeAssignModal();
    });

    /* 📝 초안 · 🔍 검수 AI 2명 · 🎙️ 토론 · 📣 자동 소집 */
    const dft = $('#btnDraft');
    if (dft) dft.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      setDraftMode(!draftMode);
      if (draftMode) toast('📝 다음 글은 초안으로 올라갑니다 · 검수 AI ' + reviewersList().join(' · '), 3200);
    });
    const dftOff = $('#btnDraftOff');
    if (dftOff) dftOff.addEventListener('click', function () { setDraftMode(false); });
    const rvBtn = $('#btnReviewers');
    if (rvBtn) rvBtn.addEventListener('click', openReviewModal);
    const rvClose = $('#btnReviewClose');
    if (rvClose) rvClose.addEventListener('click', function () { $('#reviewModal').hidden = true; });
    const rvSave = $('#btnReviewSave');
    if (rvSave) rvSave.addEventListener('click', saveReviewers);
    const rwClose = $('#btnRwClose');
    if (rwClose) rwClose.addEventListener('click', function () { $('#reviewWriteModal').hidden = true; });
    const rwSave = $('#btnRwSave');
    if (rwSave) rwSave.addEventListener('click', saveReviewWrite);

    const dbBtn = $('#btnDebate');
    if (dbBtn) dbBtn.addEventListener('click', function () { if (!me) { openOnboard(true); return; } openDebateModal(); });
    const dbClose = $('#btnDebateClose');
    if (dbClose) dbClose.addEventListener('click', function () { $('#debateModal').hidden = true; });
    const dbStart = $('#btnDebateStart');
    if (dbStart) dbStart.addEventListener('click', startDebate);
    const partsWrap = $('#debateParts');
    if (partsWrap) partsWrap.addEventListener('click', function (e) {
      const b = e.target.closest('[data-part]');
      if (!b) return;
      b.classList.toggle('is-on');
      b.setAttribute('aria-pressed', b.classList.contains('is-on') ? 'true' : 'false');
    });
    const dbar = $('#debateBar');
    if (dbar) dbar.addEventListener('click', function (e) {
      const b = e.target.closest('[data-deb]');
      if (!b) return;
      const act = b.dataset.deb;
      if (act === 'next') nextDebateRound();
      else if (act === 'finish') finishDebate();
      else if (act === 'pin') pinDebateConclusion();
      else if (act === 'clear') clearDebate();
    });

    const rlBtn = $('#btnRules');
    if (rlBtn) rlBtn.addEventListener('click', function () { if (!me) { openOnboard(true); return; } openRulesModal(); });
    const rlClose = $('#btnRuleClose');
    if (rlClose) rlClose.addEventListener('click', function () { $('#rulesModal').hidden = true; });
    const rlSave = $('#btnRuleSave');
    if (rlSave) rlSave.addEventListener('click', saveRulesFromModal);
    const rlNow = $('#btnRuleNow');
    if (rlNow) rlNow.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      summonMeeting('test', {});
    });
    ['#ruleTimeTargets', '#ruleCafeTargets', '#ruleTaskTargets'].forEach(function (sel) {
      const w = $(sel);
      if (!w) return;
      w.addEventListener('click', function (e) {
        const b = e.target.closest('[data-tgt]');
        if (!b) return;
        b.classList.toggle('is-on');
        b.setAttribute('aria-pressed', b.classList.contains('is-on') ? 'true' : 'false');
      });
    });

    /* 📌 공지 배너 해제 · 🔒 방 비밀번호 */
    const nu = $('#btnNoticeUnpin');
    if (nu) nu.addEventListener('click', unpinNotice);
    const lkBtn = $('#btnRoomLock');
    if (lkBtn) lkBtn.addEventListener('click', openLockModal);
    const lkClose = $('#btnLockClose');
    if (lkClose) lkClose.addEventListener('click', function () { $('#lockModal').hidden = true; });
    const lkSave = $('#btnLockSave');
    if (lkSave) lkSave.addEventListener('click', applyLock);
    const lkRm = $('#btnLockRemove');
    if (lkRm) lkRm.addEventListener('click', removeLock);
    const lkEnter = $('#btnLockEnter');
    if (lkEnter) lkEnter.addEventListener('click', tryUnlock);
    const lkPw = $('#lockPw');
    if (lkPw) lkPw.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); tryUnlock(); } });

    /* 🧹 글 청소 도구 */
    const keepBtn = $('#btnKeepRecent');
    if (keepBtn) keepBtn.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      const total = doc.chat.length;
      if (total <= CHAT_KEEP) { toast('이미 최근 ' + CHAT_KEEP + '개 이하입니다'); return; }
      if (!window.confirm('회의실 글 ' + total + '개 중 오래된 ' + (total - CHAT_KEEP) + '개를 지우고 최근 ' + CHAT_KEEP + '개만 남길까요?\n지우는 글은 서버 보관함(state/archive)에 먼저 저장하고, 저장이 확인된 뒤에만 지웁니다.\n📌 공지·고정 안건은 안건 목록에 보존됩니다.')) return;
      keepRecentChat(CHAT_KEEP);
    });
    const clearBtn = $('#btnClearChat');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      if (!doc.chat.length) { toast('이미 비어 있는 회의실입니다'); return; }
      if (!window.confirm('회의실 채팅 ' + doc.chat.length + '개를 모두 지울까요?\n지우는 글은 서버 보관함(state/archive)에 먼저 저장하고, 저장이 확인된 뒤에만 지웁니다.\n(📌 안건·💻 일감은 그대로 남고, 📌 공지는 안건 목록에 보존됩니다)')) return;
      clearChatRoom();
    });

    const aiBtn = $('#btnAskAi');
    if (aiBtn) aiBtn.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      if (!aiOn()) { openAiModal(); toast('AI 비서를 켜고 API 키를 넣으면 회의실에서 답합니다'); return; }
      const v = chatValue();
      if (v) {
        clearChatInput();
        sendChat(mentionsAI(v) ? v : ('@' + aiName() + ' ' + v));
        return;
      }
      const q = '@' + aiName() + ' 지금까지 대화 정리하고 다음 할 일 3개만 정리해 줘';
      sendChat(q);
    });

    /* 🖼️ 사진 · 📎 파일 첨부: 여러 개 선택 · Ctrl+V 붙여넣기 · 끌어다 놓기 · 미리보기 관리 */
    const pickBtn = $('#btnPickImg');
    if (pickBtn) pickBtn.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      const fi = $('#chatImgInput');
      if (fi) fi.click();
    });
    const pickFileBtn = $('#btnPickFile');
    if (pickFileBtn) pickFileBtn.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      const fi = $('#chatFileInput');
      if (fi) fi.click();
    });
    const fileInput = $('#chatFileInput');
    if (fileInput) fileInput.addEventListener('change', function () {
      const files = fileInput.files ? Array.prototype.slice.call(fileInput.files) : [];
      if (files.length) attachChatFiles(files);
      fileInput.value = '';           // 같은 파일을 다시 골라도 첨부되게
    });
    const imgInput = $('#chatImgInput');
    if (imgInput) imgInput.addEventListener('change', function () {
      const files = imgInput.files ? Array.prototype.slice.call(imgInput.files) : [];
      if (files.length) attachChatImages(files);
      imgInput.value = '';            // 같은 사진을 다시 골라도 첨부되게
    });
    const abar = $('#attachBar');
    if (abar) {
      abar.addEventListener('click', function (e) {
        const x = e.target.closest('[data-abx]');
        if (x) { e.preventDefault(); removeAttachAt(x.dataset.abx); return; }
        const fx = e.target.closest('[data-fabx]');
        if (fx) { e.preventDefault(); removeFileAt(fx.dataset.fabx); return; }
        const add = e.target.closest('[data-abadd], #attachMore');
        if (add) {
          e.preventDefault();
          if (!me) { openOnboard(true); return; }
          const fi = $('#chatImgInput');
          if (fi) fi.click();
          return;
        }
        const fadd = e.target.closest('#fileMore');
        if (fadd) {
          e.preventDefault();
          if (!me) { openOnboard(true); return; }
          const fi = $('#chatFileInput');
          if (fi) fi.click();
          return;
        }
        const all = e.target.closest('#attachClearAll, #attachCancel');
        if (all) { e.preventDefault(); clearAttach(); }
      });
    }
    /* 끌어다 놓기 — 회의실 화면 어디에 떨어뜨려도 첨부 대기열에 쌓인다 */
    const dropZone = $('#view-meeting');
    if (dropZone) {
      const hasFiles = function (e) {
        const dt = e && e.dataTransfer;
        if (!dt) return false;
        const types = dt.types ? Array.prototype.slice.call(dt.types) : [];
        return types.indexOf('Files') >= 0;
      };
      dropZone.addEventListener('dragenter', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dropZone.classList.add('is-dragover');
      });
      dropZone.addEventListener('dragover', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        dropZone.classList.add('is-dragover');
      });
      dropZone.addEventListener('dragleave', function (e) {
        if (e.target === dropZone || !dropZone.contains(e.relatedTarget)) dropZone.classList.remove('is-dragover');
      });
      dropZone.addEventListener('drop', function (e) {
        dropZone.classList.remove('is-dragover');
        const dt = e.dataTransfer;
        if (!dt || !dt.files || !dt.files.length) return;
        e.preventDefault();
        /* 떨어뜨린 것 중 이미지와 일반 파일을 나눠 각각 첨부 */
        const all = Array.prototype.slice.call(dt.files);
        const pics = all.filter(function (f) { return /^image\//.test(String(f.type || '')); });
        const docs = all.filter(function (f) { return !/^image\//.test(String(f.type || '')); });
        if (pics.length) attachChatImages(pics);
        if (docs.length) attachChatFiles(docs);
      });
    }
    const lbClose = $('#btnLbClose');
    if (lbClose) lbClose.addEventListener('click', closeLightbox);
    const lbPrev = $('#btnLbPrev');
    if (lbPrev) lbPrev.addEventListener('click', function () { lbStep(-1); });
    const lbNext = $('#btnLbNext');
    if (lbNext) lbNext.addEventListener('click', function () { lbStep(1); });
    const lb = $('#imgModal');
    if (lb) lb.addEventListener('click', function (e) { if (e.target === lb) closeLightbox(); });
    /* 📎 파일 내용 보기 모달 */
    const fClose = $('#fmClose');
    if (fClose) fClose.addEventListener('click', closeFileView);
    const fDown = $('#fmDown');
    if (fDown) fDown.addEventListener('click', function () { if (fmKey) downloadMsgFile(fmKey); });
    const fCopy = $('#fmCopy');
    if (fCopy) fCopy.addEventListener('click', function () {
      const hit = msgFileAt(fmKey);
      copyPlain(hit && hit.f ? String(hit.f.textPreview || '') : '', '파일 글을 복사했습니다');
    });
    const fModal = $('#fileModal');
    if (fModal) fModal.addEventListener('click', function (e) { if (e.target === fModal) closeFileView(); });
    /* 라이트박스가 열려 있으면 ← → 로 사진을 넘긴다 */
    document.addEventListener('keydown', function (e) {
      const m = $('#imgModal');
      if (!m || m.hidden) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); lbStep(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); lbStep(1); }
    });
    document.addEventListener('paste', function (e) {
      const vm = $('#view-meeting');
      if (!vm || !vm.classList.contains('is-active')) return;
      const t = e.target;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (typing) return;            // 입력창 안 붙여넣기는 아래 textarea 핸들러가 처리한다
      pickImageFromPaste(e);
    });

    /* 회의실 입력: 한 줄 input → 여러 줄 textarea (Enter 전송 · Shift+Enter 줄바꿈) */
    const ta = $('#chatInput');
    if (ta) {
      const grow = function () {
        ta.style.height = 'auto';
        /* 빈 입력창은 한 줄로 고정 — 긴 안내문이 여러 줄로 늘어 입력줄을 키우지 않게 */
        const h = ta.value ? Math.min(ta.scrollHeight || 44, 168) : 44;
        ta.style.height = Math.max(44, h) + 'px';
        const c = $('#charCount');
        if (c) {
          const n = ta.value.length;
          c.textContent = n + ' / ' + CHAT_TEXT_MAX;
          c.classList.toggle('near', n > CHAT_TEXT_MAX * 0.9);
        }
      };
      ta._grow = grow;
      ta.addEventListener('input', grow);
      /* ✍️ 작성 중 표시 · 🛡️ 입력 중 민감정보 경고 · @ 자동완성 */
      ta.addEventListener('input', function () {
        typingAt = Date.now();
        paintPrivacyHint();
        mtSchedule();
        if (Date.now() - (publishPresence._typingAt || 0) > 2500) {
          publishPresence._typingAt = Date.now();
          publishPresence(true);
        }
      });
      ta.addEventListener('blur', function () { setTimeout(closeMentionPop, 200); });
      /* @ 목록이 열려 있으면 ↑↓·Enter·Esc 는 목록 조작에 쓴다 (전송보다 먼저 처리) */
      ta.addEventListener('keydown', function (e) {
        if (!mtPopOpen()) return;
        if (e.key === 'ArrowDown') { e.preventDefault(); mtMove(1); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); mtMove(-1); return; }
        if (e.key === 'Enter' || e.key === 'Tab') {
          if (e.isComposing || e.keyCode === 229) return;
          e.preventDefault();
          mtPick();
          return;
        }
        if (e.key === 'Escape') { e.preventDefault(); closeMentionPop(); }
      });
      ta.addEventListener('paste', function (e) { pickImageFromPaste(e); });
      ta.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        if (Date.now() - mtPickedAt < 400) return;   // 방금 @이름을 골랐으면 전송하지 않는다
        if (e.isComposing || e.keyCode === 229) return;   // 한글 조합 중 Enter 무시
        if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
        if (softKeyboard()) return;                         // 모바일은 Enter = 줄바꿈, 전송은 버튼
        e.preventDefault();
        const v = chatValue();
        if (!v && !pendingImgs.length && !pendingFiles.length) return;
        if (!me) { openOnboard(true); return; }
        clearChatInput();
        sendChat(v);
      });
      grow();
    }

    $('#chatForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const v = chatValue();
      if (!v && !pendingImgs.length && !pendingFiles.length) return;
      if (!me) { openOnboard(true); return; }
      clearChatInput();
      sendChat(v);
    });

    $('#pinForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const v = $('#pinInput').value.trim();
      if (!v || !me) return;
      const p = { id: rid('p'), text: v, nick: me.name, by: clientId, at: Date.now(), kind: 'agenda' };
      doc.pins.push(p);
      $('#pinInput').value = '';
      saveLocal(); renderPins(); dbPinPut(p); publishState(60);
    });
    $('#pinList').addEventListener('click', function (e) {
      const ak = e.target.closest('[data-ackpin]');
      if (ak) { e.preventDefault(); putAck(ak.dataset.ackpin, '확인'); return; }
      const pg = e.target.closest('[data-pingoto]');
      if (pg) { e.preventDefault(); setView('meeting'); gotoMsg(pg.dataset.pingoto); return; }
      const b = e.target.closest('[data-unpin]'); if (!b) return;
      const pid = b.dataset.unpin;
      doc.pins = doc.pins.filter(function (p) { return p.id !== pid; });
      doc.del = doc.del || { pins: [], tasks: [], chat: [] };
      doc.del.pins = (doc.del.pins || []).concat([{ id: pid, at: Date.now() }]).slice(-200);
      saveLocal(); renderPins();
      dbTombstone('pins', [pid]); dbDelItem('pins', pid);
      publishState(60);
    });

    $('#taskForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const v = $('#taskInput').value.trim();
      if (!v || !me) return;
      const linkRaw = ($('#taskLink') ? $('#taskLink').value : '').trim();
      const link = normaliseUrl(linkRaw);
      if (linkRaw && !link) { toast('결과 링크는 http:// 또는 https:// 주소로 넣어 주세요'); return; }
      const picked = $('#taskAssignee') ? $('#taskAssignee').value : '';
      const who = picked === ASSIGN_CUSTOM ? '' : (picked === '미지정' ? '' : picked);
      if (picked === ASSIGN_CUSTOM) { toast('담당자를 직접 입력하려면 목록에서 「＋ 직접 입력…」을 다시 골라 주세요'); return; }
      const meta = assigneeMeta(who);
      const urgent = !!($('#taskUrgent') && $('#taskUrgent').checked);
      const dueRaw = $('#taskDue') ? String($('#taskDue').value || '') : '';
      const due = /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? dueRaw : '';
      const task = addTaskRecord(v, {
        link: link || '',
        assignee: who, assigneeId: '',
        assigneeColor: meta.color, assigneeStyle: meta.style, assigneeConsonant: '',
        urgent: urgent, dueDate: due
      });
      $('#taskInput').value = '';
      if ($('#taskLink')) $('#taskLink').value = '';
      if ($('#taskDue')) $('#taskDue').value = '';
      if ($('#taskAssignee')) $('#taskAssignee').value = '미지정';
      if ($('#taskUrgent')) $('#taskUrgent').checked = false;
      saveLocal(); renderWork(); publishState(60);
      toast((link ? '일감을 등록하고 결과 링크도 붙였습니다' : '일감을 등록했습니다') + (due ? ' · 📅 ' + due : '') + (urgent ? ' · 🔥 긴급' : '') + (who ? ' · 담당자 ' + who : ''));
      /* 📣 자동 소집 — 긴급 일감이 등록되면 관련 AI를 부른다 */
      const rr = normRules(doc.rules);
      if (urgent && rr.events.urgentTask) setTimeout(function () { summonMeeting('urgent', { text: v }); }, 500);
    });
    /* 담당자 목록에서 「＋ 직접 입력…」을 고르면 이름을 물어본다 */
    const assSel = $('#taskAssignee');
    if (assSel) assSel.addEventListener('change', function () {
      if (assSel.value !== ASSIGN_CUSTOM) return;
      const n = window.prompt('담당자 이름을 입력하세요 (예: 남이사)', '');
      const name = String(n || '').trim().slice(0, 16);
      if (name) {
        if (!Array.from(assSel.options).some(function (o) { return o.value === name; })) {
          const opt = document.createElement('option');
          opt.value = name; opt.textContent = name;
          assSel.insertBefore(opt, assSel.querySelector('option[value="' + ASSIGN_CUSTOM + '"]'));
        }
        assSel.value = name;
      } else {
        assSel.value = '미지정';
      }
    });
    /* 담당자별 보기 칩 */
    const wfWrap = $('#workFilters');
    if (wfWrap) wfWrap.addEventListener('click', function (e) {
      const b = e.target.closest('[data-wf]');
      if (!b) return;
      workFilter = b.dataset.wf || 'all';
      renderWork();
    });
    $('#board').addEventListener('click', function (e) {
      const ct = e.target.closest('[data-copytask]');
      if (ct) {
        copyPlain(taskCopyText(doc.tasks.find(function (x) { return x.id === ct.dataset.copytask; })), '일감을 복사했습니다');
        return;
      }
      const mv = e.target.closest('[data-move]');
      const dl = e.target.closest('[data-del]');
      const lk = e.target.closest('[data-link]');
      const as = e.target.closest('[data-assign]');
      const st = e.target.closest('[data-start]');
      const du = e.target.closest('[data-due]');
      if (st) { startTask(st.dataset.start); return; }
      if (du) {
        const task = doc.tasks.find(function (x) { return x.id === du.dataset.due; });
        if (!task) return;
        const raw = window.prompt('마감일 (YYYY-MM-DD) — 비우고 확인을 누르면 마감일을 지웁니다.', task.dueDate || '');
        if (raw == null) return;
        const v = String(raw).trim();
        if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('YYYY-MM-DD 형식으로 넣어 주세요 (예: 2026-12-20)'); return; }
        task.dueDate = v;
        task.updatedAt = Date.now();
        saveLocal(); renderWork(); dbTaskPut(task); publishState(60);
        toast(v ? '📅 마감일을 ' + v + '로 저장했습니다' : '마감일을 지웠습니다');
        return;
      }
      if (as) { openAssignModal(as.dataset.assign); return; }
      const ho = e.target.closest('[data-handoff]');
      if (ho) {
        handoffTask(doc.tasks.find(function (x) { return x.id === ho.dataset.handoff; }));
        return;
      }
      const ht = e.target.closest('[data-handoffto]');
      if (ht) { openAssignModal(ht.dataset.handoffto, { start: true, reassign: true }); return; }
      const sh = e.target.closest('[data-share]');
      if (sh) {
        shareTaskResult(doc.tasks.find(function (x) { return x.id === sh.dataset.share; }));
        return;
      }
      if (lk) {
        const task = doc.tasks.find(function (x) { return x.id === lk.dataset.link; });
        if (!task) return;
        const raw = window.prompt('결과 링크(URL)를 넣어 주세요.\n비우고 확인을 누르면 링크를 지웁니다.', task.link || '');
        if (raw == null) return;
        const url = normaliseUrl(raw);
        if (raw.trim() && !url) { toast('http:// 또는 https:// 주소 형식을 확인해 주세요'); return; }
        task.link = url;
        task.updatedAt = Date.now();
        saveLocal(); renderWork(); dbTaskPut(task); publishState(60);
        toast(url ? '결과 링크를 저장했습니다' : '결과 링크를 지웠습니다');
        return;
      }
      if (dl) {
        const tid = dl.dataset.del;
        doc.tasks = doc.tasks.filter(function (t) { return t.id !== tid; });
        doc.del = doc.del || { pins: [], tasks: [], chat: [] };
        doc.del.tasks = (doc.del.tasks || []).concat([{ id: tid, at: Date.now() }]).slice(-200);
        saveLocal(); renderWork();
        dbTombstone('tasks', [tid]); dbDelItem('tasks', tid);
        publishState(60);
        return;
      }
      if (mv) {
        const card = mv.closest('[data-task]');
        const task = doc.tasks.find(function (x) { return x.id === card.dataset.task; });
        if (!task) return;
        const to = mv.dataset.move;
        /* ☐·▶ 진행·✓ 완료는 담당 AI 지정 → 즉시 실행 → 완료 보고까지 이어진다 */
        if (to === 'doing' && (task.status || 'todo') === 'todo') {
          const who = String(task.assignee || '').trim();
          if (!who || who === '미지정') { openAssignModal(task.id, { start: true }); return; }
          handoffTask(task, { moveToDoing: true });
          return;
        }
        if (to === 'done') { completeTask(task); return; }
        task.status = to; task.updatedAt = Date.now();
        if (to === 'doing') {
          task.startedAt = task.startedAt || Date.now();
          if (task.aiStatus === 'done' || task.aiStatus === 'failed') task.aiStatus = '';
        }
        if (to === 'todo') { task.startedAt = 0; task.doneAt = 0; task.reportedDone = false; task.aiStatus = ''; }
        saveLocal(); renderWork(); dbTaskPut(task); publishState(60);
      }
    });
    /* 드래그 앤 드롭 */
    let dragId = null;
    $('#board').addEventListener('dragstart', function (e) {
      const card = e.target.closest('[data-task]'); if (!card) return;
      dragId = card.dataset.task;
      try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch (err) { /* */ }
    });
    $$('.column').forEach(function (col) {
      col.addEventListener('dragover', function (e) { e.preventDefault(); col.setAttribute('dragover', ''); });
      col.addEventListener('dragleave', function () { col.removeAttribute('dragover'); });
      col.addEventListener('drop', function (e) {
        e.preventDefault(); col.removeAttribute('dragover');
        const id = dragId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
        const task = doc.tasks.find(function (x) { return x.id === id; });
        if (!task) return;
        task.status = col.dataset.status; task.updatedAt = Date.now();
        if (task.status === 'doing') {
          task.startedAt = task.startedAt || Date.now();
          if (task.aiStatus === 'done') task.aiStatus = '';
        }
        if (task.status === 'todo') { task.startedAt = 0; task.doneAt = 0; task.reportedDone = false; task.aiStatus = ''; }
        dragId = null;
        saveLocal(); renderWork(); dbTaskPut(task); publishState(60);
      });
    });

    /* DB 설정 */
    $('#btnDb').addEventListener('click', function () {
      const usingFb = net.mode === 'firebase';
      $('#dbCurrent').textContent = usingFb
        ? ('Firebase Realtime Database' + (fb.isDefault ? ' (기본 · 자동 연결)' : ''))
        : 'MQTT 공용 브로커 (' + (net.broker || 'EMQX') + ')';
      $('#fbInput').value = usingFb && !fb.isDefault ? fb.url : '';
      $('#dbDetail').textContent = usingFb
        ? (fb.isDefault
          ? '설정 없이도 이 무료 Firebase DB에 자동으로 붙습니다. 아래에 다른 Firebase URL을 넣으면 그 DB로 바꿀 수 있습니다.'
          : '직접 넣은 Firebase DB로 동기화 중입니다. 아래에서 바꾸거나 기본 Firebase로 되돌릴 수 있습니다.')
        : 'MQTT 공용 브로커로 바꾼 상태입니다. 기본 Firebase로 돌아가려면 아래 「기본 Firebase로」를 누르세요.';
      $('#btnFbDefault').hidden = usingFb && fb.isDefault;
      $('#dbModal').hidden = false;
    });
    $('#btnDbClose').addEventListener('click', function () { $('#dbModal').hidden = true; });

    $('#btnAi').addEventListener('click', openAiModal);
    $('#btnAiClose').addEventListener('click', function () { $('#aiModal').hidden = true; });
    $('#btnAiSave').addEventListener('click', aiSave);
    $('#btnAiTest').addEventListener('click', aiTest);
    $('#btnAiOff').addEventListener('click', function () {
      saveAi(Object.assign({}, readAiForm(), { on: false }));
      $('#aiOn').checked = false;
      publishAiPresence(); renderChars(); renderPeople();
      $('#aiModal').hidden = true;
      toast('AI 비서를 껐습니다');
    });
    $('#aiProvider').addEventListener('change', function () {
      $('#aiModel').value = '';
      syncAiModelHint();
    });
    $('#btnFbSave').addEventListener('click', function () {
      const v = ($('#fbInput').value || '').trim().replace(/\/+$/, '');
      if (!v) {     // 비워 두면 기본 Firebase
        unstore(FB_URL_KEY); store(MODE_KEY, 'firebase');
        toast('기본 Firebase로 연결합니다…'); setTimeout(function () { location.reload(); }, 500);
        return;
      }
      if (!/^https:\/\/[^\s]+\.firebaseio\.com$/i.test(v) && !/^https:\/\/[^\s]+\.firebasedatabase\.app$/i.test(v)) {
        toast('Firebase Realtime Database URL 형식을 확인해 주세요');
        return;
      }
      store(FB_URL_KEY, v); store(MODE_KEY, 'firebase');
      toast(v === DEFAULT_FB_URL ? '기본 Firebase로 연결합니다…' : 'Firebase로 전환합니다…');
      setTimeout(function () { location.reload(); }, 500);
    });
    $('#btnFbDefault').addEventListener('click', function () {
      unstore(FB_URL_KEY); store(MODE_KEY, 'firebase');
      toast('기본 Firebase로 되돌립니다…'); setTimeout(function () { location.reload(); }, 500);
    });
    $('#btnFbOff').addEventListener('click', function () {
      store(MODE_KEY, 'mqtt'); unstore(FB_URL_KEY);
      toast('MQTT 공용 브로커로 전환합니다…'); setTimeout(function () { location.reload(); }, 500);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        const modalOpen = ['#dbModal', '#aiModal', '#assignModal', '#lockModal', '#onboard', '#imgModal', '#fileModal',
          '#reviewModal', '#reviewWriteModal', '#debateModal', '#rulesModal'].some(function (s) {
          const el = $(s); return !!(el && !el.hidden);
        });
        $('#dbModal').hidden = true; $('#aiModal').hidden = true;
        const am = $('#assignModal'); if (am) am.hidden = true;
        assignStartMode = false;
        ['#reviewModal', '#reviewWriteModal', '#debateModal', '#rulesModal'].forEach(function (s) {
          const el = $(s); if (el) el.hidden = true;
        });
        closeLightbox();
        closeFileView();
        if (me) $('#onboard').hidden = true;
        if (replyTo) clearReply();
        if (privacyResolve) closePrivacy('cancel');
        if (bigChat && !modalOpen) setBigChat(false);
      }
    });

    window.addEventListener('pagehide', function (e) {
      if (net.mode === 'mqtt' && net.mqtt && net.mqtt.connected) {
        try { net.mqtt.publish(T_MY, '', { qos: 0, retain: true }); } catch (err) { /* */ }
        if (aiOn()) { try { net.mqtt.publish(T_USERS + '/' + aiId(), '', { qos: 0, retain: true }); } catch (err) { /* */ } }
        return;
      }
      /* Firebase: 떠날 때 내 참여 표시를 지워 유령 캐릭터가 DB에 쌓이지 않게 한다.
         (뒤로가기 캐시로 잠시 숨는 경우는 지우지 않는다) */
      if (net.mode !== 'firebase' || !fb.url || (e && e.persisted)) return;
      const base = fb.url.replace(/\/+$/, '') + '/pickleOffice/' + ROOM + '/users/';
      const ids = [clientId].concat(aiOn() ? [aiId()] : []);
      ids.forEach(function (id) {
        try { fetch(base + encodeURIComponent(id) + '.json', { method: 'DELETE', keepalive: true }).catch(function () { /* */ }); } catch (err) { /* */ }
      });
    });
  }

  function applyStatus(v) {
    if (!me) { openOnboard(true); return; }
    me.status = String(v || '').trim().slice(0, 24);
    store('pjo_me', JSON.stringify(me));
    publishPresence(true);
    toast(me.status ? '상태: ' + me.status : '상태를 기본값으로 되돌렸습니다');
  }

  /* ───────────── 주기 작업 ───────────── */
  function tick() {
    if (me) publishPresence(false);
    rulesTick();
    paintSyncNote();
    tick._n = (tick._n || 0) + 1;
    if (tick._n % 6 === 0) { renderPeople(); refreshWorkElapsed(); }   // 'N분 전'·진행 경과 갱신
    /* ⏳ 10분 무응답 '대기' 배지는 시간이 지나야 생기므로 2분마다 작업실이 보일 때 다시 그린다 */
    const wv = $('#view-work');
    if (tick._n % 24 === 0 && wv && wv.classList.contains('is-active')) renderWork();
  }
  function prune() {
    const t = Date.now();
    let changed = false;
    roster.forEach(function (p, id) {
      if (id === clientId) return;
      if (t - (p.at || 0) > PRESENCE_TTL) { roster.delete(id); changed = true; }
    });
    if (changed) { renderChars(); renderPeople(); scheduleRosterSync(); }
    purgeStaleRoster(t);
    pruneAcks(t);
  }
  /* ✅ 확인 기록이 무한정 쌓이지 않게 — 사라진 대상이나 두 달 지난 기록은 로컬에서만 정리 */
  function pruneAcks(t) {
    if (!doc.acks) return;
    const now = t || Date.now();
    const ids = new Set((doc.chat || []).map(function (m) { return String(m.id); }).concat((doc.pins || []).map(function (p) { return String(p.id); })));
    let changed = false;
    Object.keys(doc.acks).forEach(function (id) {
      const rec = doc.acks[id] || {};
      let last = 0;
      Object.keys(rec).forEach(function (k) { last = Math.max(last, (rec[k] && rec[k].at) || 0); });
      if ((!ids.has(String(id)) && now - last > 7 * 86400000) || now - last > 60 * 86400000) {
        delete doc.acks[id];
        changed = true;
      }
    });
    if (changed) saveLocal();
  }

  /* 1시간 넘게 안 보인 접속 기록은 명단에서 지우고, DB의 rosterMap 키도 함께 정리한다
     (같은 닉네임 유령 레코드가 계속 쌓이지 않게) */
  let lastPurgeAt = 0;
  function purgeStaleRoster(t) {
    const now = t || Date.now();
    if (now - lastPurgeAt < 60000) return;
    lastPurgeAt = now;
    const list = Array.isArray(doc.roster) ? doc.roster : [];
    const stale = list.filter(function (r) { return r && now - (r.lastAt || 0) > STALE_KEEP_MS; });
    /* 스냅샷에서 이미 걸러진 오래된 rosterMap 키도 함께 지운다 */
    const keys = stale.map(function (r) { return r.key; }).filter(Boolean).concat(staleRosterKeys);
    if (net.mode === 'firebase' && keys.length) {
      const uniq = Array.from(new Set(keys)).slice(0, 100);
      uniq.forEach(function (k) { fbDelPath('/state/rosterMap/' + encodeURIComponent(k) + '.json'); });
      staleRosterKeys = staleRosterKeys.filter(function (k) { return uniq.indexOf(k) < 0; });
    }
    if (!stale.length) return;
    const gone = new Set(stale.map(function (r) { return r.id; }));
    doc.roster = list.filter(function (r) { return !gone.has(r.id); });
    saveLocal();
    renderChars(); renderPeople();
  }

  /* ───────────── 시작 ───────────── */
  function boot() {
    net.mode = fb.url ? 'firebase' : 'mqtt';
    $('#roomCode').textContent = ROOM;
    $('#statusInput').value = me ? (me.status || '') : '';
    baselineNotices();
    syncNotifOffset();
    bind();
    initMapClicks();
    initWatchCopy();
    resetCafeForm();
    renderAll();
    renderChars();
    renderPeople();
    setDraftMode(false);
    renderDebate();
    applyMeetMap();
    window.addEventListener('resize', function () { fitChatHeight(); });
    renderLockUi();
    paintMaskBtn();
    paintPrivacyHint();
    paintCafeSummary();
    const lockedNow = lockOn() && !unlocked();
    if (lockedNow) { if ($('#lockPw')) $('#lockPw').focus(); }
    else if (!me) openOnboard(true);
    else { publishPresence(true); }

    if (window.innerWidth <= 720) {
      const ci = $('#chatInput');
      if (ci) {
        ci.placeholder = '메시지 입력';
        ci.setAttribute('aria-label', '회의실 메시지');
      }
    }
    if (fb.url) startFirebase();
    else connectMqtt();

    setTimeout(function () { purgeStaleRoster(Date.now()); }, 4000);
    setInterval(tick, 5000);
    setInterval(prune, 4000);
  }

  /* 토스트 스택을 상단 바 바로 열기에 붙인다 (반응형 대응) */
  function syncNotifOffset() {
    const bar = $('.topbar');
    if (!bar) return;
    const set = function () {
      const h = Math.round(bar.getBoundingClientRect().height + 10);
      document.documentElement.style.setProperty('--notif-top', h + 'px');
    };
    set();
    window.addEventListener('resize', set);
    setTimeout(set, 400);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
