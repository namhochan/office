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
    work: '작업실 · 작업 중',
    lounge: '휴게존 · 쉬는 중'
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
  const CHAT_MAX = 150;       // 채팅 자동 보관 상한 — 넘으면 가장 오래된 글부터 자동 정리
  const CHAT_KEEP = 30;       // 🧹 '최근 N개만 남기기' 기본 보관 수
  const CHAT_DEL_MAX = 300;   // 지운 글 표시(다른 화면에서 되살아나지 않게) 보관 수
  const ROSTER_MAX = 60;      // 최근 다녀간 피클 보관 수
  const RECENT_SHOW = 8;      // 우측 패널에 보여줄 최근 인원
  const SAY_MS = 6000;        // 캐릭터 머리 위에 채팅 요약을 띄우는 시간
  const FRESH_MS = 20000;     // 이 시간 안에 도착한 메시지만 알림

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
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const nowStr = (t) => {
    const d = new Date(t || Date.now());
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

  let doc = { v: 1, chat: [], pins: [], tasks: [], roster: [], del: { pins: [], tasks: [], chat: [] }, ts: 0 };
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
      pins: arr(d.pins).sort((a, b) => (a.at || 0) - (b.at || 0)),
      tasks: arr(d.tasks),
      roster: arr(d.roster).filter((r) => r && r.id).map(function (r) {
        return {
          id: String(r.id), name: r.name || '피클', style: styleOf(r), consonant: r.consonant || '',
          color: r.color || '#7C5CFF', exp: r.exp || 'smile', ai: !!r.ai,
          x: typeof r.x === 'number' ? r.x : null, y: typeof r.y === 'number' ? r.y : null,
          area: r.area || '', status: r.status || '', lastAt: r.lastAt || r.at || 0
        };
      }).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0)).slice(0, ROSTER_MAX),
      del: {
        pins: arr(del.pins).slice(-200), tasks: arr(del.tasks).slice(-200),
        chat: arr(del.chat).filter((x) => x && x.id).map((x) => ({ id: String(x.id), at: x.at || 0 })).slice(-CHAT_DEL_MAX)
      },
      ts: d.ts || 0
    };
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
      chat: unionBy(l.del.chat, i.del.chat, 'at').slice(-CHAT_DEL_MAX)
    };
    const pinDel = new Map(del.pins.map((x) => [x.id, x.at || 0]));
    const taskDel = new Map(del.tasks.map((x) => [x.id, x.at || 0]));
    const chatDel = new Set(del.chat.map((x) => x.id));
    const pins = unionBy(l.pins, i.pins, 'at')
      .filter((p) => !(pinDel.has(p.id) && pinDel.get(p.id) >= (p.at || 0)))
      .sort((a, b) => (a.at || 0) - (b.at || 0));
    const tasks = unionBy(l.tasks, i.tasks, 'updatedAt')
      .filter((t) => !(taskDel.has(t.id) && taskDel.get(t.id) >= (t.updatedAt || 0)));
    const rosterMerged = unionBy(l.roster, i.roster, 'lastAt')
      .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0)).slice(0, ROSTER_MAX);
    return {
      v: 1,
      chat: unionBy(l.chat, i.chat, 'rev')
        .filter((m) => !chatDel.has(m.id))
        .sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-CHAT_MAX),
      pins: pins,
      tasks: tasks,
      roster: rosterMerged,
      del: del,
      ts: Math.max(l.ts || 0, i.ts || 0)
    };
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
        try { const d = JSON.parse(ev.data); onPut(d.path || '/', d.data); } catch (e) { /* */ }
      });
      if (onPatch) es.addEventListener('patch', function (ev) {
        try { const d = JSON.parse(ev.data); onPatch(d.path || '/', d.data); } catch (e) { /* */ }
      });
      es.addEventListener('keep-alive', function () { /* */ });
      es.onopen = function () { fb.online = true; setStatus('online', '실시간 연결됨 · Firebase'); };
      es.onerror = function () { fb.online = false; setStatus('offline', 'Firebase 재연결 중…'); };
      return es;
    } catch (e) { setStatus('offline', 'Firebase 연결 실패'); return null; }
  }
  function subscribeFbState() {
    if (fb.esState) fb.esState.close();
    fb.esState = fbListen(fbBase() + '/state.json', function (path, data) {
      if (path === '/' || path === '') { if (data) { gotInitialState = true; applyIncomingState(data); } }
      else { mergePatch(path, data); renderAll(); }
    }, function (path, patch) {
      if (path === '/' || path === '') { applyIncomingState(Object.assign({}, doc, patch)); }
      else { mergePatch(path, patch); renderAll(); }
    });
  }
  function mergePatch(path, patch) {
    // path 예: "/chat/-Nabc" 또는 "/pins"
    const seg = path.split('/').filter(Boolean);
    const coll = seg[0];
    if (coll === 'chat' || coll === 'pins' || coll === 'tasks') {
      if (seg.length === 2) {
        const id = seg[1];
        if (patch === null) doc[coll] = doc[coll].filter((x) => x.id !== id);
        else {
          const cur = doc[coll].find((x) => x.id === id);
          const merged = Object.assign({}, cur || {}, patch);
          if (!merged.id) merged.id = id;
          const rest = doc[coll].filter((x) => x.id !== id);
          rest.push(merged);
          doc[coll] = coll === 'chat' ? rest.sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-CHAT_MAX)
            : coll === 'pins' ? rest.sort((a, b) => (a.at || 0) - (b.at || 0)) : rest;
        }
      }
    }
    detectChat(); detectPins();
    saveLocal();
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

  /* ───────────── 상태 발행 ───────────── */
  function applyIncomingState(incoming) {
    const before = JSON.stringify(doc);
    const rBefore = rosterSig(doc);
    const merged = mergeDoc(doc, incoming);
    doc = merged;
    const ni = normalise(incoming);
    detectChat(); detectPins();
    const sig = (d) => JSON.stringify({
      chat: d.chat.map((m) => [m.id, m.at, m.rev || 0]), pins: d.pins.map((m) => [m.id, m.at]),
      dc: d.del.chat.map((m) => [m.id, m.at || 0]),
      tasks: d.tasks.map((m) => [m.id, m.updatedAt]),
      dp: d.del.pins.map((m) => [m.id, m.at]), dt: d.del.tasks.map((m) => [m.id, m.at])
    });
    const mergedJSON = sig(merged);
    const incomingJSON = sig(ni);
    if (before !== JSON.stringify(merged)) { saveLocal(); renderAll(); }
    if (rBefore !== rosterSig(merged)) { renderChars(); renderPeople(); }
    if (mergedJSON !== incomingJSON) publishState(500);
  }

  function publishState(delay, force) {
    clearTimeout(statePublishTimer);
    const go = function () {
      doc.ts = Date.now();
      const payload = {
        v: 1, chat: doc.chat.slice(-CHAT_MAX), pins: doc.pins, tasks: doc.tasks,
        roster: doc.roster || [],
        del: doc.del || { pins: [], tasks: [], chat: [] }, ts: doc.ts, by: me ? me.name : ''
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
      status: me.status || '',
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
      status: p.status || '', lastAt: p.at || Date.now()
    };
    doc.roster = Array.isArray(doc.roster) ? doc.roster : [];
    const i = doc.roster.findIndex(function (r) { return r.id === rec.id; });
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
  function scheduleRosterSync() {
    clearTimeout(rosterPublishTimer);
    rosterPublishTimer = setTimeout(function () { publishState(0); }, 1200);
  }
  function aiPresence() {
    return {
      id: aiId(), name: aiName(), style: AI_STYLE, color: AI_COLOR,
      exp: aiBusy ? 'focus' : 'smile', x: 64, y: 69, area: 'lounge',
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
    publishAiPresence();
    if (!mine || force) renderPeople();
    renderChars();
  }

  /* ───────────── 오피스 맵 ───────────── */
  function areaOf(x, y) {
    if (y >= 50) return 'lounge';
    return x < 42 ? 'meeting' : 'work';
  }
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

  /* 같은 자리에 모인 피클끼리 얼굴이 가려지지 않도록 자동 분산(충돌 회피) */
  const MAP_W = 1000, MAP_H = 620, CHAR_GAP = 66;
  function layoutChars(list) {
    const box = { x0: 44, x1: 956, y0: 48, y1: 572 };
    const placed = [];
    const out = new Map();
    const sorted = list.slice().sort(function (a, b) {
      const am = a.id === clientId ? 0 : 1;
      const bm = b.id === clientId ? 0 : 1;
      if (am !== bm) return am - bm;                 // 내 캐릭터 자리 우선
      return String(a.id) < String(b.id) ? -1 : 1;   // 나머지는 id 순으로 고정 배치
    });
    function isFree(x, y) {
      for (let i = 0; i < placed.length; i++) {
        if (Math.abs(placed[i].x - x) < CHAR_GAP && Math.abs(placed[i].y - y) < CHAR_GAP) return false;
      }
      return true;
    }
    sorted.forEach(function (p) {
      const bx = clamp(((p.x == null ? 50 : p.x) / 100) * MAP_W, box.x0, box.x1);
      const by = clamp(((p.y == null ? 50 : p.y) / 100) * MAP_H, box.y0, box.y1);
      let px = bx, py = by;
      if (!isFree(bx, by)) {
        let ok = false;
        for (let ring = 1; ring <= 9 && !ok; ring++) {
          const r = ring * 66;
          for (let k = 0; k < 12 && !ok; k++) {
            const a = (k / 12) * Math.PI * 2 + ring * 0.2618;
            const cx = clamp(bx + Math.cos(a) * r, box.x0, box.x1);
            const cy = clamp(by + Math.sin(a) * r, box.y0, box.y1);
            if (isFree(cx, cy)) { px = cx; py = cy; ok = true; }
          }
        }
      }
      placed.push({ x: px, y: py });
      out.set(p.id, { x: (px / MAP_W) * 100, y: (py / MAP_H) * 100 });
    });
    return out;
  }

  /* 접속 중 + 최근 다녀간(오프라인) 피클을 한 번에 */
  function mapMembers() {
    const t = Date.now();
    const online = [];
    roster.forEach(function (p) { if (p && p.id && t - (p.at || 0) < PRESENCE_TTL) online.push(p); });
    const onlineIds = new Set(online.map(function (p) { return p.id; }));
    const offline = (doc.roster || []).filter(function (r) {
      return r && r.id && !onlineIds.has(r.id);
    }).slice(0, 24).map(function (r) {
      return {
        id: r.id, name: r.name, style: styleOf(r), consonant: r.consonant, color: r.color, exp: r.exp,
        x: r.x, y: r.y, area: r.area, status: r.status, at: r.lastAt, off: true
      };
    });
    return { online: online, all: online.concat(offline) };
  }

  function renderChars() {
    const wrap = $('#chars');
    if (!wrap) return;
    const members = mapMembers();
    const pos = layoutChars(members.all);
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
      el.classList.toggle('off', !!p.off);
      const parts = charParts(p);
      const sig = parts.style + parts.color + parts.exp;
      if (el.dataset.sig !== sig) {
        el.dataset.sig = sig;
        $('.avatarbox', el).innerHTML = avatarSVG(parts);
      }
      const xy = pos.get(p.id) || { x: p.x, y: p.y };
      el.style.left = clamp(xy.x, 3, 97) + '%';
      el.style.top = clamp(xy.y, 4, 96) + '%';
      const baseLabel = p.status && p.status.trim() ? p.status.trim() : (AREA_LABEL[p.area || areaOf(p.x, p.y)] || '대기 중');
      const label = p.off ? ('자리비움 · ' + agoStr(p.at)) : baseLabel;
      const bub = $('.bubble', el);
      // 자리비운 피클은 이름표에만 시간을 붙이고 말풍선은 숨겨 지도가 겹쳐 보이지 않게 한다
      bub.hidden = !!p.off;
      const tag = p.off ? ((p.name || '피클') + ' · ' + agoStr(p.at)) : (p.name || '피클');
      if (bub.textContent !== label) bub.textContent = label;
      bub.title = label;
      const bossNow = isBoss(p.name);
      const aiNow = !!p.ai;
      $('.nametag', el).innerHTML = aiMark(p) + crownHTML(p.name) + esc(tag);
      const crownEl = $('.crown', el);
      if (crownEl) crownEl.hidden = !bossNow;
      el.classList.toggle('boss', bossNow);
      el.classList.toggle('ai', aiNow);
      el.title = (aiNow ? '🤖 AI 비서 · ' : (bossNow ? '👑 대표 · ' : '')) + (p.name || '피클') + ' · ' + label;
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

  function moveMeTo(x, y) {
    me.x = clamp(x, 5, 95);
    me.y = clamp(y, 8, 92);
    me.area = areaOf(me.x, me.y);
    publishPresence(true);
    const el = charEls.get(clientId);
    if (el) { el.classList.add('is-moving'); clearTimeout(el._mt); el._mt = setTimeout(function () { el.classList.remove('is-moving'); }, 950); }
  }

  function initMapClicks() {
    const wrap = $('#mapwrap');
    wrap.addEventListener('click', function (ev) {
      if (ev.target.closest('.ch')) return;
      const r = wrap.getBoundingClientRect();
      const x = ((ev.clientX - r.left) / r.width) * 100;
      const y = ((ev.clientY - r.top) / r.height) * 100;
      if (!me) return;
      moveMeTo(x, y);
    });
  }

  /* ───────────── 렌더: 접속자 ───────────── */
  function liveMembers() {
    const t = Date.now();
    const out = Array.from(roster.values()).filter(function (p) { return p && p.id && p.id !== clientId && (t - (p.at || 0) < PRESENCE_TTL); });
    if (me) out.unshift(Object.assign(myPresence(), { _me: true }));
    return out;
  }
  function recentMembers() {
    const liveIds = new Set(liveMembers().map(function (p) { return p.id; }));
    liveIds.add(clientId);
    return (doc.roster || []).filter(function (r) {
      return r && r.id && !liveIds.has(r.id);
    }).slice(0, RECENT_SHOW);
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
      return '<li class="' + (mine ? 'me' : '') + '">' +
        '<span class="ava">' + avatarSVG(p, 30) + '</span>' +
        '<span class="who"><b>' + aiMark(p) + crownHTML(p.name) + esc(p.name || '피클') + (mine ? ' (나)' : '') + aiPill(p) + rolePill(p.name) +
          '</b><small>' + esc(st) + '</small></span>' +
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
        return '<li>' +
          '<span class="ava">' + avatarSVG(charParts(r), 30) + '</span>' +
          '<span class="who"><b>' + aiMark(r) + crownHTML(r.name) + esc(r.name || '피클') + aiPill(r) + rolePill(r.name) +
            '</b><small>자리비움 · ' + agoStr(r.lastAt) + '</small></span>' +
          '</li>';
      }).join('') : '<li class="empty-recent"><span class="who"><b>아직 없습니다</b><small>한 번 입장한 피클은 여기에 남습니다</small></span></li>';
    }
    if ($('#onlineCount')) $('#onlineCount').textContent = String(list.length);
    renderStatusLine();
    renderAssigneeOptions();
  }
  function renderStatusLine() {
    const el = $('#presenceLine');
    if (!el) return;
    const n = liveMembers().length;
    el.textContent = '지금 ' + n + '명 접속 · 메시지는 접속한 모든 피클 화면에 즉시 나타납니다';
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
    const isForMe = function (m) { return mentionsMe(m.text) || (m.reply && m.reply.by === clientId) || (m.reply && me && m.reply.nick === me.name); };
    let mCount = 0;
    fresh.forEach(function (m) { if (isForMe(m)) mCount++; });
    if (away) addUnread(fresh.length, mCount);
    fresh.forEach(function (m) {
      if (!m.ai && mentionsAI(m.text)) askAI(m.text, m);
    });
    fresh.slice(-3).forEach(function (m) {
      const mention = isForMe(m);
      if (!mention && !away) return;
      showSpeech(m.by, m.text);
      notify({
        kind: 'chat', mention: mention, view: 'meeting', go: '바로 보기', focusMsg: m.id,
        avatarHtml: avatarSVG(charParts(m), 30),
        title: mention
          ? ((m.reply && m.reply.by === clientId ? (m.nick || '피클') + ' 님이 내 글에 답했어요' : (m.nick || '피클') + ' 님이 나를 불렀어요'))
          : ('💬 ' + (m.nick || '피클')),
        text: m.text
      });
    });
  }

  function detectPins() {
    if (!noticesReady) { baselineNotices(); return; }
    const t = Date.now();
    (doc.pins || []).forEach(function (p) {
      if (!p || !p.id || seenPins.has(p.id)) return;
      seenPins.add(p.id);
      if (p.by === clientId) return;
      if (t - (p.at || 0) > 60000) return;
      notify({ kind: 'pin', view: 'meeting', go: '바로 보기', emoji: '📌', title: '새 안건 · ' + (p.nick || '피클'), text: p.text });
    });
  }

  /* ───────────── AI 비서: 브라우저에서 직접 호출 ───────────── */
  function aiContextLines(limit) {
    const lines = [];
    (doc.pins || []).slice(-5).forEach(function (p) { lines.push('📌 고정 안건: ' + clipText(p.text, 120)); });
    (doc.chat || []).filter(function (m) { return m && m.kind !== 'sys'; }).slice(-(limit || 14)).forEach(function (m) {
      lines.push((m.ai ? '🤖 ' : '') + (m.nick || '피클') + ': ' + clipText(m.text, 220));
    });
    return lines.join('\n');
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
      exp: 'happy', text: clipText(text, 900), at: now, rev: now, ai: true
    };
    if (trigger && trigger.id) msg.reply = { id: trigger.id, nick: trigger.nick || '피클', by: trigger.by || '', text: clipText(trigger.text, 120) };
    pushChat(msg);
    saveLocal();
    showSpeech(msg.by, msg.text);
    renderChat(); publishState(60);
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

  function chatMsgHTML(m) {
    const mine = m.by === clientId || (me && m.nick === me.name && !m.by);
    if (m.kind === 'sys') return '<div class="msg sys" data-msg="' + esc(m.id) + '"><div class="text">' + esc(m.text) + '</div>' +
      '<button class="msg-del sys-del" type="button" data-delmsg="' + esc(m.id) + '" title="이 알림 지우기" aria-label="이 알림 지우기">✕</button></div>';
    const q = m.reply
      ? '<button class="quote" type="button" data-goto="' + esc(m.reply.id || '') + '" title="원문으로">' +
          '<span class="q-mark">↩️</span><b>' + esc(m.reply.nick || '피클') + '</b>' +
          '<span class="q-txt">' + esc(clipText(m.reply.text, 46)) + '</span></button>'
      : '';
    return '<div class="msg ' + (mine ? 'mine' : '') + (isBoss(m.nick) ? ' boss' : '') + (m.ai ? ' ai' : '') + '" data-msg="' + esc(m.id) + '">' +
      '<span class="ava">' + avatarSVG(charParts(m), 34) + '</span>' +
      '<div class="body"><div class="meta"><b>' + aiMark(m) + crownHTML(m.nick) + esc(m.nick || '피클') + '</b>' + aiPill(m) + rolePill(m.nick) +
      '<span>' + nowStr(m.at) + '</span></div>' +
      q +
      '<div class="text">' + esc(m.text) + '</div>' +
      '<div class="msg-tools">' +
        '<button class="rx reply-btn" type="button" data-reply="' + esc(m.id) + '" title="이 글에 답글 달기">' +
          '<span class="rx-e">↩️</span><span class="rx-l">토론/답글</span></button>' +
        reactBar(m) +
        '<button class="rx del-btn" type="button" data-delmsg="' + esc(m.id) + '" title="이 메시지 지우기">' +
          '<span class="rx-e">🗑️</span><span class="rx-l">삭제</span></button>' +
      '</div></div></div>';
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
    const gone = new Set(ids);
    const t = at || Date.now();
    const mark = chatDelMark();
    ids.forEach(function (id) { mark.push({ id: String(id), at: t }); });
    const uniq = new Map();
    mark.forEach(function (x) { if (x && x.id) uniq.set(String(x.id), x); });
    doc.del.chat = Array.from(uniq.values()).slice(-CHAT_DEL_MAX);
    doc.chat = doc.chat.filter(function (m) { return !gone.has(m.id); });
    /* 답글 대상이 사라졌으면 인용을 걷어 내고 새 버전으로 알린다 */
    doc.chat.forEach(function (m) {
      if (m && m.reply && gone.has(m.reply.id)) { delete m.reply; m.rev = Date.now(); }
    });
    if (replyTo && gone.has(replyTo.id)) clearReply();
    return gone.size;
  }
  /* 채팅 한 건 추가 + 자동 상한(CHAT_MAX) 넘은 만큼 가장 오래된 글 정리 */
  function pushChat(msg) {
    doc.chat.push(msg);
    seenChat.add(msg.id);
    const over = doc.chat.length - CHAT_MAX;
    if (over > 0) {
      doc.chat = doc.chat.slice(-CHAT_MAX);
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
  function keepRecentChat(n) {
    if (!me) { openOnboard(true); return; }
    const keep = clamp(parseInt(n, 10) || CHAT_KEEP, 1, CHAT_MAX);
    const sorted = doc.chat.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    const drop = sorted.length - keep;
    if (drop <= 0) { toast('이미 최근 ' + keep + '개 이하입니다'); return; }
    tombstoneChat(sorted.slice(0, drop).map(function (m) { return m.id; }));
    saveLocal(); renderChat(); publishState(60);
    toast('오래된 메시지 ' + drop + '개를 정리했습니다 · 최근 ' + keep + '개만 남았습니다', 3400);
  }
  function clearChatRoom() {
    if (!me) { openOnboard(true); return; }
    if (!doc.chat.length) { toast('이미 비어 있는 회의실입니다'); return; }
    const n = doc.chat.length;
    tombstoneChat(doc.chat.map(function (m) { return m.id; }));
    const t = Date.now();
    const sys = { id: rid('m'), kind: 'sys', text: (me.name + ' 님이 회의실 대화 ' + n + '개를 비웠습니다'), at: t, rev: t };
    doc.chat.push(sys);
    seenChat.add(sys.id);
    saveLocal(); renderChat(); publishState(60);
    toast('회의실 대화를 비웠습니다', 3000);
  }

  function renderChat() {
    const log = $('#chatLog');
    if (!log) return;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 90;
    if (!doc.chat.length) {
      log.innerHTML = '<p class="chat-empty">아직 대화가 없습니다. 인사하고 안건을 올려 보세요 ☕</p>';
    } else {
      log.innerHTML = doc.chat.map(chatMsgHTML).join('');
    }
    if (nearBottom) log.scrollTop = log.scrollHeight;
  }

  function findMsg(id) { return doc.chat.find(function (m) { return m.id === id; }); }

  function setReply(id) {
    const m = findMsg(id);
    if (!m || m.kind === 'sys') return;
    if (!me) { openOnboard(true); return; }
    replyTo = { id: m.id, nick: m.nick || '피클', by: m.by || '', text: m.text };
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
    const el = $('#chatLog .msg[data-msg="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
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
    saveLocal(); renderChat(); publishState(60);
  }

  function sendChat(text) {
    if (!me) return;
    const now = Date.now();
    const msg = {
      id: rid('m'), by: clientId, nick: me.name, style: styleOf(me), consonant: me.consonant || '',
      color: me.color, exp: me.exp || 'smile', text: text, at: now, rev: now
    };
    if (replyTo) {
      msg.reply = { id: replyTo.id, nick: replyTo.nick, by: replyTo.by, text: clipText(replyTo.text, 120) };
      const tag = '@' + replyTo.nick;
      if (String(text).toLowerCase().indexOf(tag.toLowerCase()) < 0) msg.text = tag + ' ' + text;
    }
    const over = pushChat(msg);
    clearReply();
    saveLocal(); renderChat(); publishState(60);
    if (over > 0) toast('오래된 메시지 ' + over + '개를 자동 정리했습니다 (최대 ' + CHAT_MAX + '개 보관)', 3400);
    if (mentionsAI(msg.text)) askAI(msg.text, msg);
  }

  function renderPins() {
    const ul = $('#pinList');
    if (!ul) return;
    if (!doc.pins.length) { ul.innerHTML = '<li style="background:#fbf8f1;border-style:dashed;color:#8a7a5f">고정된 안건이 없습니다.</li>'; return; }
    ul.innerHTML = doc.pins.map(function (p) {
      return '<li><span class="pin-txt">' + esc(p.text) + '<span class="by">' + esc(p.nick || '피클') + ' · ' + nowStr(p.at) + '</span></span>' +
        '<button class="icon-btn" data-unpin="' + esc(p.id) + '" title="고정 해제">✕</button></li>';
    }).join('');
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
  function renderWork() {
    const cols = { todo: [], doing: [], done: [] };
    doc.tasks.forEach(function (t) { (cols[t.status] || cols.todo).push(t); });
    Object.keys(cols).forEach(function (k) {
      const ul = $('.task-list[data-list="' + k + '"]');
      if (!ul) return;
      $('.col-count[data-count="' + k + '"]').textContent = String(cols[k].length);
      ul.innerHTML = cols[k].map(function (t) {
        const who = t.assignee ? t.assignee : '담당 미정';
        const av = t.assigneeColor ? avatarSVG({ style: t.assigneeStyle, color: t.assigneeColor, exp: 'smile' }, 18) : '';
        const link = t.link
          ? '<a class="t-link" href="' + esc(t.link) + '" target="_blank" rel="noopener noreferrer" draggable="false" title="' + esc(t.link) + '">🔗 ' + esc(linkHost(t.link)) + '</a>'
          : '<span class="t-nolink">🔗 결과 링크 없음</span>';
        return '<li class="task ' + (k === 'done' ? 'done' : '') + '" draggable="true" data-task="' + esc(t.id) + '">' +
          '<div class="t-title">' + esc(t.title) + '</div>' +
          '<div class="t-linkrow">' + link + '</div>' +
          '<div class="t-meta">' + av + '<span>' + crownHTML(t.assignee) + esc(who) + '</span>' +
          '<span class="t-actions">' +
          (k !== 'todo' ? '<button data-move="todo" data-id="' + esc(t.id) + '">◀ 할 일</button>' : '') +
          (k !== 'doing' ? '<button data-move="doing" data-id="' + esc(t.id) + '">' + (k === 'done' ? '↺ 진행' : '▶ 진행') + '</button>' : '') +
          (k !== 'done' ? '<button data-move="done" data-id="' + esc(t.id) + '">✓ 완료</button>' : '') +
          '<button data-link="' + esc(t.id) + '" title="결과 링크 넣기/바꾸기">🔗</button>' +
          '<button data-del="' + esc(t.id) + '" title="삭제">✕</button>' +
          '</span></div></li>';
      }).join('');
    });
  }
  function renderAll() { renderChat(); renderPins(); renderWork(); }

  /* ───────────── 작업자 드롭다운 ───────────── */
  function renderAssigneeOptions() {
    const sel = $('#taskAssignee');
    if (!sel) return;
    const keep = sel.value;
    const list = liveMembers();
    sel.innerHTML = '<option value="">담당: 미정</option>' + list.map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.name || '피클') + (p.id === clientId ? ' (나)' : '') + '</option>';
    }).join('');
    if (keep) sel.value = keep;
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
    if (first) {
      doc.chat.push({ id: rid('m'), kind: 'sys', text: (me.name + ' 님이 비서실에 들어왔습니다'), at: Date.now(), rev: Date.now() });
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

  /* ───────────── 탭 / 뷰 ───────────── */
  function setView(v) {
    $$('.tab').forEach(function (t) { t.classList.toggle('is-active', t.dataset.view === v); });
    $$('.view').forEach(function (s) { s.classList.toggle('is-active', s.id === 'view-' + v); });
    if (v === 'meeting') { clearUnread(); setTimeout(function () { const log = $('#chatLog'); log.scrollTop = log.scrollHeight; }, 30); }
    if (me && v === 'meeting' && me.area !== 'meeting') walkInto('meeting');
    if (me && v === 'work' && me.area !== 'work') walkInto('work');
    if (v === 'office') renderChars();
  }
  function walkInto(area) {
    const base = { meeting: { x: 22, y: 26 }, work: { x: 68, y: 26 }, lounge: { x: 50, y: 74 } }[area];
    if (!base) return;
    const jitter = (clientId.charCodeAt(1) % 7) - 3;
    moveMeTo(base.x + jitter, base.y + (clientId.charCodeAt(2) % 5) - 2);
  }

  /* ───────────── 이벤트 연결 ───────────── */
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

    if ($('#chatLog')) $('#chatLog').addEventListener('click', function (e) {
      const dm = e.target.closest('[data-delmsg]');
      if (dm) { e.preventDefault(); deleteChatMsg(dm.dataset.delmsg); return; }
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

    /* 🧹 글 청소 도구 */
    const keepBtn = $('#btnKeepRecent');
    if (keepBtn) keepBtn.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      const total = doc.chat.length;
      if (total <= CHAT_KEEP) { toast('이미 최근 ' + CHAT_KEEP + '개 이하입니다'); return; }
      if (!window.confirm('회의실 글 ' + total + '개 중 오래된 ' + (total - CHAT_KEEP) + '개를 지우고 최근 ' + CHAT_KEEP + '개만 남길까요?\n지운 글은 다른 피클 화면에서도 사라지고 되돌릴 수 없습니다.')) return;
      keepRecentChat(CHAT_KEEP);
    });
    const clearBtn = $('#btnClearChat');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      if (!doc.chat.length) { toast('이미 비어 있는 회의실입니다'); return; }
      if (!window.confirm('회의실 채팅 ' + doc.chat.length + '개를 모두 지울까요?\n모든 피클 화면에서 사라지고 되돌릴 수 없습니다. (📌 안건·💻 일감은 그대로 남습니다)')) return;
      clearChatRoom();
    });

    const aiBtn = $('#btnAskAi');
    if (aiBtn) aiBtn.addEventListener('click', function () {
      if (!me) { openOnboard(true); return; }
      if (!aiOn()) { openAiModal(); toast('AI 비서를 켜고 API 키를 넣으면 회의실에서 답합니다'); return; }
      const v = ($('#chatInput').value || '').trim();
      if (v) {
        $('#chatInput').value = '';
        sendChat(mentionsAI(v) ? v : ('@' + aiName() + ' ' + v));
        return;
      }
      const q = '@' + aiName() + ' 지금까지 대화 정리하고 다음 할 일 3개만 정리해 줘';
      sendChat(q);
    });

    $('#chatForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const v = $('#chatInput').value.trim();
      if (!v) return;
      if (!me) { openOnboard(true); return; }
      $('#chatInput').value = '';
      sendChat(v);
    });

    $('#pinForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const v = $('#pinInput').value.trim();
      if (!v || !me) return;
      doc.pins.push({ id: rid('p'), text: v, nick: me.name, by: clientId, at: Date.now() });
      $('#pinInput').value = '';
      saveLocal(); renderPins(); publishState(60);
    });
    $('#pinList').addEventListener('click', function (e) {
      const b = e.target.closest('[data-unpin]'); if (!b) return;
      const pid = b.dataset.unpin;
      doc.pins = doc.pins.filter(function (p) { return p.id !== pid; });
      doc.del = doc.del || { pins: [], tasks: [], chat: [] };
      doc.del.pins = (doc.del.pins || []).concat([{ id: pid, at: Date.now() }]).slice(-200);
      saveLocal(); renderPins(); publishState(60);
    });

    $('#taskForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const v = $('#taskInput').value.trim();
      if (!v || !me) return;
      const linkRaw = ($('#taskLink') ? $('#taskLink').value : '').trim();
      const link = normaliseUrl(linkRaw);
      if (linkRaw && !link) { toast('결과 링크는 http:// 또는 https:// 주소로 넣어 주세요'); return; }
      const assId = $('#taskAssignee').value;
      const ass = assId ? liveMembers().find(function (p) { return p.id === assId; }) : null;
      doc.tasks.push({
        id: rid('t'), title: v, status: 'todo', by: clientId, nick: me.name, link: link || '',
        assignee: ass ? ass.name : '', assigneeId: ass ? ass.id : '',
        assigneeColor: ass ? ass.color : '', assigneeStyle: ass ? styleOf(ass) : '', assigneeConsonant: ass ? (ass.consonant || '') : '',
        at: Date.now(), updatedAt: Date.now()
      });
      $('#taskInput').value = '';
      if ($('#taskLink')) $('#taskLink').value = '';
      saveLocal(); renderWork(); publishState(60);
      toast(link ? '일감을 등록하고 결과 링크도 붙였습니다' : '일감을 등록했습니다');
    });
    $('#board').addEventListener('click', function (e) {
      const mv = e.target.closest('[data-move]');
      const dl = e.target.closest('[data-del]');
      const lk = e.target.closest('[data-link]');
      if (lk) {
        const task = doc.tasks.find(function (x) { return x.id === lk.dataset.link; });
        if (!task) return;
        const raw = window.prompt('결과 링크(URL)를 넣어 주세요.\n비우고 확인을 누르면 링크를 지웁니다.', task.link || '');
        if (raw == null) return;
        const url = normaliseUrl(raw);
        if (raw.trim() && !url) { toast('http:// 또는 https:// 주소 형식을 확인해 주세요'); return; }
        task.link = url;
        task.updatedAt = Date.now();
        saveLocal(); renderWork(); publishState(60);
        toast(url ? '결과 링크를 저장했습니다' : '결과 링크를 지웠습니다');
        return;
      }
      if (dl) {
        const tid = dl.dataset.del;
        doc.tasks = doc.tasks.filter(function (t) { return t.id !== tid; });
        doc.del = doc.del || { pins: [], tasks: [], chat: [] };
        doc.del.tasks = (doc.del.tasks || []).concat([{ id: tid, at: Date.now() }]).slice(-200);
        saveLocal(); renderWork(); publishState(60);
        return;
      }
      if (mv) {
        const card = mv.closest('[data-task]');
        const task = doc.tasks.find(function (x) { return x.id === card.dataset.task; });
        if (!task) return;
        task.status = mv.dataset.move; task.updatedAt = Date.now();
        saveLocal(); renderWork(); publishState(60);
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
        dragId = null;
        saveLocal(); renderWork(); publishState(60);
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
        $('#dbModal').hidden = true; $('#aiModal').hidden = true;
        if (me) $('#onboard').hidden = true;
        if (replyTo) clearReply();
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
    tick._n = (tick._n || 0) + 1;
    if (tick._n % 6 === 0) renderPeople();   // 'N분 전' 등 상대 시간 갱신
  }
  function prune() {
    const t = Date.now();
    let changed = false;
    roster.forEach(function (p, id) {
      if (id === clientId) return;
      if (t - (p.at || 0) > PRESENCE_TTL) { roster.delete(id); changed = true; }
    });
    if (changed) { renderChars(); renderPeople(); scheduleRosterSync(); }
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
    renderAll();
    renderChars();
    renderPeople();
    if (!me) openOnboard(true);
    else { publishPresence(true); }

    if (fb.url) startFirebase();
    else connectMqtt();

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
