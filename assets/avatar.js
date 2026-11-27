/* ══════════════════════════════════════════════════════════════
   피클 캐릭터 — 귀여운 2D 사람 모양 SVG
   · 머리 · 헤어스타일 12종 · 표정 6종 · 상의 3종(티/후드/칼라) · 팔·다리
   · 고른 색은 옷(상의)과 포인트(모자·리본·헤드셋)에 함께 적용
   · 회의실 아바타 · 접속자 목록 · 오피스 맵 · 설정 모달에서 같은 그림 사용
   ══════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const SKIN = '#ffdcc0';
  const SKIN_D = '#e0a67c';
  const INK = '#3a3226';
  const HAIR = '#4b3a2c';
  const HAIR_D = '#392b20';
  const HAIR_L = '#6b5340';
  const BLUSH = '#ff8fa8';
  const PANTS_DARK = '#3a3226';

  /* 구버전(자음 몸체) 호환: consonant → style 매핑 */
  const LEGACY_CONSONANTS = ['ㅅ', 'ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

  const STYLES = [
    { id: 'bob', name: '단발', outfit: 'tee' },
    { id: 'ponytail', name: '포니테일', outfit: 'tee' },
    { id: 'short', name: '숏컷', outfit: 'hoodie' },
    { id: 'wave', name: '웨이브', outfit: 'collar' },
    { id: 'part', name: '가르마', outfit: 'collar' },
    { id: 'cap', name: '캡모자', outfit: 'tee' },
    { id: 'headset', name: '헤드셋', outfit: 'hoodie' },
    { id: 'beanie', name: '비니', outfit: 'hoodie' },
    { id: 'bun', name: '올림머리', outfit: 'tee' },
    { id: 'spiky', name: '삐죽', outfit: 'hoodie' },
    { id: 'long', name: '생머리', outfit: 'collar' },
    { id: 'curly', name: '곱슬', outfit: 'tee' }
  ];
  const STYLE_BY_ID = {};
  STYLES.forEach(function (s) { STYLE_BY_ID[s.id] = s; });
  const DEFAULT_STYLE = 'bob';

  function styleOf(p) {
    if (!p || typeof p !== 'object') return DEFAULT_STYLE;
    if (p.style && STYLE_BY_ID[p.style]) return p.style;
    if (p.consonant) {
      const i = LEGACY_CONSONANTS.indexOf(String(p.consonant));
      if (i >= 0) return STYLES[i % STYLES.length].id;
    }
    return DEFAULT_STYLE;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function shade(hex, pct) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) h = '7C5CFF';
    const n = parseInt(h, 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const amt = Math.round(255 * (pct / 100));
    r = clamp(r + amt, 0, 255); g = clamp(g + amt, 0, 255); b = clamp(b + amt, 0, 255);
    return '#' + [r, g, b].map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
  }

  /* ───────── 표정 ───────── */
  const EYE_L = 42.6, EYE_R = 57.4, EYE_Y = 37.7;

  function eyesFor(exp) {
    switch (exp) {
      case 'happy':
        return '<path d="M37.9 39 q4.7 -6.4 9.4 0" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
               '<path d="M52.7 39 q4.7 -6.4 9.4 0" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
      case 'focus':
        return '<line x1="38" y1="' + EYE_Y + '" x2="47.2" y2="' + EYE_Y + '" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round"/>' +
               '<line x1="52.8" y1="' + EYE_Y + '" x2="62" y2="' + EYE_Y + '" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round"/>';
      case 'sleep':
        return '<path d="M38 37.4 q4.7 4.4 9.4 0" stroke="' + INK + '" stroke-width="2.8" fill="none" stroke-linecap="round"/>' +
               '<path d="M52.6 37.4 q4.7 4.4 9.4 0" stroke="' + INK + '" stroke-width="2.8" fill="none" stroke-linecap="round"/>';
      case 'surprise':
        return '<path d="M38 31.4 q4.6 -3 9.2 0" stroke="' + INK + '" stroke-width="2" fill="none" stroke-linecap="round" opacity=".7"/>' +
               '<path d="M52.8 31.4 q4.6 -3 9.2 0" stroke="' + INK + '" stroke-width="2" fill="none" stroke-linecap="round" opacity=".7"/>' +
               '<circle cx="' + EYE_L + '" cy="' + EYE_Y + '" r="4.1" fill="' + INK + '"/>' +
               '<circle cx="' + (EYE_L + 1.3) + '" cy="' + (EYE_Y - 1.5) + '" r="1.5" fill="#fff"/>' +
               '<circle cx="' + EYE_R + '" cy="' + EYE_Y + '" r="4.1" fill="' + INK + '"/>' +
               '<circle cx="' + (EYE_R + 1.3) + '" cy="' + (EYE_Y - 1.5) + '" r="1.5" fill="#fff"/>';
      case 'wink':
        return '<path d="M37.9 39.2 q4.7 -6.4 9.4 0" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
               '<circle cx="' + EYE_R + '" cy="' + EYE_Y + '" r="3.3" fill="' + INK + '"/>' +
               '<circle cx="' + (EYE_R + 1) + '" cy="' + (EYE_Y - 1.2) + '" r="1.1" fill="#fff"/>';
      default:
        return '<circle cx="' + EYE_L + '" cy="' + EYE_Y + '" r="3.3" fill="' + INK + '"/>' +
               '<circle cx="' + (EYE_L + 1) + '" cy="' + (EYE_Y - 1.2) + '" r="1.1" fill="#fff"/>' +
               '<circle cx="' + EYE_R + '" cy="' + EYE_Y + '" r="3.3" fill="' + INK + '"/>' +
               '<circle cx="' + (EYE_R + 1) + '" cy="' + (EYE_Y - 1.2) + '" r="1.1" fill="#fff"/>';
    }
  }

  function mouthFor(exp) {
    switch (exp) {
      case 'happy':
        return '<path d="M44.8 44 q5.2 7.4 10.4 0 z" fill="' + INK + '"/>' +
               '<ellipse cx="50" cy="48.4" rx="2.7" ry="1.5" fill="' + BLUSH + '"/>';
      case 'focus':
        return '<line x1="46.6" y1="45.4" x2="53.4" y2="45.4" stroke="' + INK + '" stroke-width="2.6" stroke-linecap="round"/>';
      case 'sleep':
        return '<ellipse cx="50" cy="45" rx="2.4" ry="2" fill="' + INK + '"/>' +
               '<text x="72" y="27" font-size="13" font-weight="700" fill="#9a8f7c" font-family="Galmuri11, sans-serif">z</text>';
      case 'surprise':
        return '<ellipse cx="50" cy="45.4" rx="2.9" ry="3.4" fill="' + INK + '"/>';
      default:
        return '<path d="M45.6 44.4 q4.4 4.3 8.8 0" stroke="' + INK + '" stroke-width="2.8" fill="none" stroke-linecap="round"/>';
    }
  }

  function faceFor(exp) {
    return '<ellipse cx="37.4" cy="43.4" rx="4.4" ry="2.6" fill="' + BLUSH + '" opacity=".45"/>' +
           '<ellipse cx="62.6" cy="43.4" rx="4.4" ry="2.6" fill="' + BLUSH + '" opacity=".45"/>' +
           eyesFor(exp) + mouthFor(exp);
  }

  /* ───────── 헤어 (뒤통수) ───────── */
  function hairBack(style) {
    const ring = function (rx, ry) {
      return '<ellipse cx="50" cy="36.5" rx="' + rx + '" ry="' + ry + '" fill="' + HAIR + '"/>';
    };
    switch (style) {
      case 'bob':
        return ring(21, 21.5) +
          '<rect x="28.2" y="35" width="10" height="18" rx="5" fill="' + HAIR + '"/>' +
          '<rect x="61.8" y="35" width="10" height="18" rx="5" fill="' + HAIR + '"/>';
      case 'ponytail':
        return ring(20.2, 20.8);
      case 'short':
        return ring(18.8, 19.2);
      case 'wave':
        return ring(21, 21.2);
      case 'part':
        return ring(20.4, 20.8);
      case 'cap':
        return ring(19.4, 20);
      case 'headset':
        return ring(20.2, 20.6) +
          '<rect x="27.6" y="40" width="9" height="12" rx="4.5" fill="' + HAIR + '"/>' +
          '<rect x="63.4" y="40" width="9" height="12" rx="4.5" fill="' + HAIR + '"/>';
      case 'beanie':
        return ring(19.4, 20);
      case 'bun':
        return ring(20.4, 21);
      case 'spiky':
        return ring(19.4, 19.6);
      case 'long':
        return ring(21, 21.2);
      case 'curly':
        return '<circle cx="50" cy="17" r="12.4" fill="' + HAIR + '"/>' +
          '<circle cx="35.4" cy="23.4" r="9.6" fill="' + HAIR + '"/>' +
          '<circle cx="64.6" cy="23.4" r="9.6" fill="' + HAIR + '"/>' +
          '<circle cx="29.6" cy="35.4" r="7.4" fill="' + HAIR + '"/>' +
          '<circle cx="70.4" cy="35.4" r="7.4" fill="' + HAIR + '"/>' +
          '<ellipse cx="50" cy="34" rx="18" ry="16.4" fill="' + HAIR + '"/>';
      default:
        return ring(20.4, 21);
    }
  }

  /* ───────── 앞머리 · 모자 · 액세서리 ───────── */
  const FRINGE = '<path d="M30.4 34 C30.4 16.8 38.6 13.4 50 13.4 C61.4 13.4 69.6 16.8 69.6 34 ' +
    'C67 30 61 28.4 55.4 29.9 C52.4 30.7 51 32.8 50 32.8 C49 32.8 47.6 30.7 44.6 29.9 ' +
    'C39 28.4 33 30 30.4 34 Z" fill="' + HAIR + '"/>';

  function hairFront(style, v) {
    const accent = v.accent, accentD = v.accentD, accentL = v.accentL;
    switch (style) {
      case 'bob':
        return '<path d="M30.4 33.6 C30.4 16.6 38.6 13.4 50 13.4 C61.4 13.4 69.6 16.6 69.6 33.6 ' +
          'C68.6 31 66.4 29.6 63.4 30.4 C58.4 31.8 53.4 32.6 50 32.6 C46.6 32.6 41.6 31.8 36.6 30.4 ' +
          'C33.6 29.6 31.4 31 30.4 33.6 Z" fill="' + HAIR + '"/>' +
          '<path d="M43 24 C45.4 27 47.4 29.6 50 32.4 C52.6 29.6 54.6 27 57 24" stroke="' + HAIR_D + '" stroke-width="1.2" fill="none" opacity=".45"/>';
      case 'part':
        return '<path d="M30.4 32 C30.4 16.6 38.6 13.2 50 13.2 C61.4 13.2 69.6 16.6 69.6 33.4 ' +
          'C66.6 25.2 60 21.2 52.4 22.4 C46 23.6 40.6 25.6 36.4 29.6 C34.4 31.4 32.4 30.4 30.4 32 Z" fill="' + HAIR + '"/>' +
          '<path d="M53.4 14 C51 18.6 48.2 22.6 44.6 26.2" stroke="' + HAIR_D + '" stroke-width="1.5" fill="none" stroke-linecap="round" opacity=".45"/>';
      case 'short':
        return '<path d="M31.6 31 C31.6 16.2 39 12.4 50 12.4 C61 12.4 68.4 16.2 68.4 31 ' +
          'C65.6 25.6 60.2 24 54.4 25.4 C51.6 26.1 50.6 27.4 50 27.4 C49.4 27.4 48.4 26.1 45.6 25.4 ' +
          'C39.8 24 34.4 25.6 31.6 31 Z" fill="' + HAIR + '"/>' +
          '<path d="M31.4 29 C30.6 32.4 30.8 35.4 31.8 37.6" stroke="' + HAIR + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
          '<path d="M68.6 29 C69.4 32.4 69.2 35.4 68.2 37.6" stroke="' + HAIR + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
      case 'long':
        return FRINGE +
          '<path d="M29.4 30 C26 44 27.8 54 26.4 62 C25.6 67 30.2 69 32.8 65.8 C35.4 62.6 33.2 52 35 42 C35.8 37.4 35.2 33 34.2 30 Z" fill="' + HAIR + '"/>' +
          '<path d="M70.6 30 C74 44 72.2 54 73.6 62 C74.4 67 69.8 69 67.2 65.8 C64.6 62.6 66.8 52 65 42 C64.2 37.4 64.8 33 65.8 30 Z" fill="' + HAIR + '"/>';
      case 'wave':
        return FRINGE +
          '<path d="M29.4 30 C24.6 40 29.4 48 25.8 56 C23.4 61.6 28.6 65.6 32 62.4 C35.4 59.2 31.6 51 34.2 44 C36.2 38 35 32.6 34.2 30 Z" fill="' + HAIR + '"/>' +
          '<path d="M70.6 30 C75.4 40 70.6 48 74.2 56 C76.6 61.6 71.4 65.6 68 62.4 C64.6 59.2 68.4 51 65.8 44 C63.8 38 65 32.6 65.8 30 Z" fill="' + HAIR + '"/>';
      case 'cap':
        return '<path d="M31.4 29.6 C33 23 40.4 20 50 20 C59.6 20 67 23 68.6 29.6 L68.6 31.4 ' +
          'C63 27.6 56 26.2 50 27 C44 26.2 37 27.6 31.4 31.4 Z" fill="' + HAIR + '"/>' +
          '<path d="M28.6 29.4 C28.6 14 38 9 50 9 C62 9 71.4 14 71.4 29.4 Z" fill="' + accent + '" stroke="' + accentD + '" stroke-width="2.2" stroke-linejoin="round"/>' +
          '<path d="M50 9.2 C56.4 9.2 61 12.4 62.6 17.6 C59 15.2 54.6 14.2 50 14.2 Z" fill="' + accentL + '" opacity=".85"/>' +
          '<ellipse cx="50" cy="30" rx="23.6" ry="3.6" fill="' + accentD + '"/>' +
          '<circle cx="50" cy="9.4" r="2.2" fill="' + accentL + '"/>';
      case 'beanie':
        return '<path d="M31.4 29.6 C33 23 40.4 20 50 20 C59.6 20 67 23 68.6 29.6 L68.6 31.4 ' +
          'C63 27.6 56 26.2 50 27 C44 26.2 37 27.6 31.4 31.4 Z" fill="' + HAIR + '"/>' +
          '<path d="M29.4 28.4 C29.4 14.4 38.4 8.6 50 8.6 C61.6 8.6 70.6 14.4 70.6 28.4 Z" fill="' + accent + '" stroke="' + accentD + '" stroke-width="2.2" stroke-linejoin="round"/>' +
          '<rect x="27.8" y="23.8" width="44.4" height="9" rx="4.5" fill="' + accentL + '" stroke="' + accentD + '" stroke-width="2.2"/>' +
          '<line x1="34" y1="25.4" x2="34" y2="31.2" stroke="' + accentD + '" stroke-width="1.2" opacity=".55"/>' +
          '<line x1="42" y1="25.4" x2="42" y2="31.2" stroke="' + accentD + '" stroke-width="1.2" opacity=".55"/>' +
          '<line x1="50" y1="25.4" x2="50" y2="31.2" stroke="' + accentD + '" stroke-width="1.2" opacity=".55"/>' +
          '<line x1="58" y1="25.4" x2="58" y2="31.2" stroke="' + accentD + '" stroke-width="1.2" opacity=".55"/>' +
          '<line x1="66" y1="25.4" x2="66" y2="31.2" stroke="' + accentD + '" stroke-width="1.2" opacity=".55"/>' +
          '<circle cx="50" cy="6.4" r="4.6" fill="' + accentL + '" stroke="' + accentD + '" stroke-width="1.8"/>';
      case 'headset':
        return FRINGE +
          '<path d="M30.4 31 C30.4 15 39.6 9.2 50 9.2 C60.4 9.2 69.6 15 69.6 31" fill="none" stroke="' + accentD + '" stroke-width="4.4" stroke-linecap="round"/>' +
          '<path d="M30.4 31 C30.4 15 39.6 9.2 50 9.2" fill="none" stroke="' + accent + '" stroke-width="2.4" stroke-linecap="round"/>' +
          '<rect x="26.2" y="31" width="8.8" height="13.4" rx="4.4" fill="' + accent + '" stroke="' + accentD + '" stroke-width="2"/>' +
          '<rect x="65" y="31" width="8.8" height="13.4" rx="4.4" fill="' + accent + '" stroke="' + accentD + '" stroke-width="2"/>' +
          '<path d="M68.6 44.4 C68.6 50.4 62 52.6 56.4 50.4" fill="none" stroke="' + accentD + '" stroke-width="2.4" stroke-linecap="round"/>' +
          '<circle cx="55.4" cy="50.2" r="2.6" fill="' + accent + '" stroke="' + accentD + '" stroke-width="1.4"/>';
      case 'bun':
        return FRINGE +
          '<circle cx="50" cy="10.4" r="7.6" fill="' + HAIR + '"/>' +
          '<circle cx="50" cy="10.4" r="3.2" fill="' + HAIR_L + '"/>' +
          '<rect x="44.6" y="16.2" width="10.8" height="3.8" rx="1.9" fill="' + accent + '" stroke="' + accentD + '" stroke-width="1.2"/>';
      case 'spiky':
        return '<path d="M30.6 33 L33.4 18.6 L38.2 25.6 L42.4 11.8 L47.2 22.6 L50.4 8.6 L54 22.6 L58.6 11.8 L62.8 25.6 L67.4 18.6 L69.6 33 ' +
          'C63.4 28.8 56.6 27.4 50 28.2 C43.4 27.4 36.6 28.8 30.6 33 Z" fill="' + HAIR + '"/>';
      case 'curly':
        return FRINGE +
          '<circle cx="35.6" cy="20.4" r="6.4" fill="' + HAIR + '"/>' +
          '<circle cx="50" cy="14.6" r="7.6" fill="' + HAIR + '"/>' +
          '<circle cx="64.4" cy="20.4" r="6.4" fill="' + HAIR + '"/>' +
          '<circle cx="30.6" cy="31.4" r="5.6" fill="' + HAIR + '"/>' +
          '<circle cx="69.4" cy="31.4" r="5.6" fill="' + HAIR + '"/>';
      case 'ponytail':
        return FRINGE +
          '<path d="M66 26.4 C76.6 29 82.4 41 78.8 54 C77 60.6 70.2 59.6 71.8 53.4 C75.6 40.6 73.2 33.4 65 30.6 Z" fill="' + HAIR + '"/>' +
          '<circle cx="67.2" cy="30.4" r="3.6" fill="' + accent + '" stroke="' + accentD + '" stroke-width="1.4"/>';
      default:
        return FRINGE;
    }
  }

  /* ───────── 몸 (옷 · 팔 · 다리) ───────── */
  function armSVG(outfit, v) {
    const sleeve = v.sleeve;
    if (outfit === 'tee') {
      return '<rect x="28" y="56" width="8.2" height="12" rx="4.1" fill="' + sleeve + '" stroke="' + v.dark + '" stroke-width="2"/>' +
        '<rect x="29.2" y="65.8" width="5.8" height="11" rx="2.9" fill="' + SKIN + '" stroke="' + SKIN_D + '" stroke-width="1.6"/>' +
        '<circle cx="32.1" cy="77.8" r="3.3" fill="' + SKIN + '" stroke="' + SKIN_D + '" stroke-width="1.6"/>';
    }
    return '<rect x="28" y="56" width="8.2" height="20.6" rx="4.1" fill="' + sleeve + '" stroke="' + v.dark + '" stroke-width="2"/>' +
      '<rect x="28.7" y="71.2" width="6.8" height="4.6" rx="2.3" fill="' + v.light + '"/>' +
      '<circle cx="32.1" cy="78.4" r="3.4" fill="' + SKIN + '" stroke="' + SKIN_D + '" stroke-width="1.6"/>';
  }

  function torsoDetail(outfit, v) {
    const color = v.color, dark = v.dark, light = v.light;
    if (outfit === 'hoodie') {
      return '<path d="M37.4 54.6 C37.4 44.2 43 41.2 50 41.2 C57 41.2 62.6 44.2 62.6 54.6 Z" fill="' + light + '" stroke="' + dark + '" stroke-width="2.2" stroke-linejoin="round"/>' +
        '<path d="M46.4 54 V64.2" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".95"/>' +
        '<path d="M53.6 54 V64.2" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".95"/>' +
        '<circle cx="46.4" cy="65.6" r="1.8" fill="#fff"/>' +
        '<circle cx="53.6" cy="65.6" r="1.8" fill="#fff"/>' +
        '<path d="M40.4 70.4 C45 74 55 74 59.6 70.4" fill="none" stroke="' + dark + '" stroke-width="2" stroke-linecap="round"/>';
    }
    if (outfit === 'collar') {
      return '<path d="M43.8 51.6 L50 59.6 L56.2 51.6 L52.8 50.2 L50 53.8 L47.2 50.2 Z" fill="#ffffff" stroke="' + dark + '" stroke-width="1.5" stroke-linejoin="round"/>' +
        '<line x1="50" y1="58.4" x2="50" y2="78.4" stroke="' + light + '" stroke-width="1.6"/>' +
        '<circle cx="50" cy="62.4" r="1.25" fill="#fff" stroke="' + dark + '" stroke-width=".8"/>' +
        '<circle cx="50" cy="67.8" r="1.25" fill="#fff" stroke="' + dark + '" stroke-width=".8"/>' +
        '<circle cx="50" cy="73.2" r="1.25" fill="#fff" stroke="' + dark + '" stroke-width=".8"/>';
    }
    return '<path d="M45.2 51.8 C46.4 54.6 47.8 55.8 50 55.8 C52.2 55.8 53.6 54.6 54.8 51.8" fill="none" stroke="' + light + '" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M33 73.8 C33 77.4 35.6 78.6 39.2 78.6 L60.8 78.6 C64.4 78.6 67 77.4 67 73.8" fill="none" stroke="' + light + '" stroke-width="2.2"/>';
  }

  function bodySVG(style, outfit, v) {
    const color = v.color, dark = v.dark, deep = v.deep;
    const legs = '<rect x="40.4" y="75"' + ' width="9" height="15" rx="4.5" fill="' + deep + '"/>' +
      '<rect x="50.6" y="75" width="9" height="15" rx="4.5" fill="' + deep + '"/>' +
      '<ellipse cx="44.6" cy="90.4" rx="5.7" ry="3.3" fill="' + PANTS_DARK + '"/>' +
      '<ellipse cx="55.4" cy="90.4" rx="5.7" ry="3.3" fill="' + PANTS_DARK + '"/>';
    const arms = '<g>' + armSVG(outfit, v) + '</g>' +
      '<g transform="translate(100,0) scale(-1,1)">' + armSVG(outfit, v) + '</g>';
    const torso = '<path d="M50 51.4 C41.2 51.4 34.6 55.8 33.6 63.4 L32.6 73.6 C32.2 77.6 35 79.8 39 79.8 ' +
      'L61 79.8 C65 79.8 67.8 77.6 67.4 73.6 L66.4 63.4 C65.4 55.8 58.8 51.4 50 51.4 Z" fill="' + color + '" stroke="' + dark + '" stroke-width="2.4" stroke-linejoin="round"/>';
    return '<ellipse cx="50" cy="95" rx="19" ry="3" fill="#000" opacity=".10"/>' +
      hairBack(style) + legs + arms + torso + torsoDetail(outfit, v) +
      '<rect x="45.4" y="45.6" width="9.2" height="9" rx="4.2" fill="' + SKIN_D + '"/>';
  }

  function headSVG(exp) {
    return '<circle cx="32.2" cy="38.6" r="3.9" fill="' + SKIN + '" stroke="' + SKIN_D + '" stroke-width="1.9"/>' +
      '<circle cx="67.8" cy="38.6" r="3.9" fill="' + SKIN + '" stroke="' + SKIN_D + '" stroke-width="1.9"/>' +
      '<ellipse cx="50" cy="36" rx="17.6" ry="17.2" fill="' + SKIN + '" stroke="' + SKIN_D + '" stroke-width="2"/>' +
      faceFor(exp);
  }

  function avatarSVG(profile, size, headOnly) {
    const p = profile || {};
    const style = styleOf(p);
    const st = STYLE_BY_ID[style] || STYLES[0];
    const exp = p.exp || 'smile';
    let color = String(p.color || '#7C5CFF');
    if (!/^#[0-9a-f]{3,8}$/i.test(color)) color = '#7C5CFF';
    const v = {
      color: color,
      dark: shade(color, -24),
      deep: shade(color, -52),
      light: shade(color, 16),
      sleeve: shade(color, -13),
      accent: color,
      accentD: shade(color, -28),
      accentL: shade(color, 22)
    };
    const s = size || 44;
    const vb = headOnly ? '22 0 56 56' : '0 0 100 100';
    const inner = (headOnly ? '' : bodySVG(style, st.outfit, v)) + headSVG(exp) + hairFront(style, v);
    return '<svg viewBox="' + vb + '" width="' + s + '" height="' + s + '" aria-hidden="true" focusable="false">' + inner + '</svg>';
  }

  global.PickleAvatar = {
    STYLES: STYLES,
    STYLE_BY_ID: STYLE_BY_ID,
    DEFAULT_STYLE: DEFAULT_STYLE,
    styleOf: styleOf,
    avatarSVG: avatarSVG,
    shade: shade,
    esc: esc
  };
})(window);
