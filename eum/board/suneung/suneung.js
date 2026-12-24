'use strict';
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var stacked = window.matchMedia('(max-width:900px), (orientation:portrait)');
  var slots = Array.prototype.slice.call(document.querySelectorAll('.slot'));

  // [시작 시각, 지금 표시, 이 시각이 될 때 부르는 이름]
  var PLAN = [
    ['00:00', '시험 전', ''],
    ['08:10', '입실 완료 · 1교시 대기', '입실 완료'],
    ['08:25', '1교시 국어 준비', '1교시 예비령'],
    ['08:35', '1교시 국어 준비', '1교시 준비령'],
    ['08:40', '1교시 국어 시험 중', '1교시 본령'],
    ['10:00', '쉬는 시간', '1교시 종료령'],
    ['10:20', '2교시 수학 준비', '2교시 예비령'],
    ['10:25', '2교시 수학 준비', '2교시 준비령'],
    ['10:30', '2교시 수학 시험 중', '2교시 본령'],
    ['12:10', '점심 시간', '2교시 종료령'],
    ['13:00', '3교시 영어 준비', '3교시 예비령'],
    ['13:05', '3교시 영어 준비', '3교시 준비령'],
    ['13:07', '3교시 영어 듣기평가 안내방송', '듣기평가 방송(타종 없음)'],
    ['13:10', '3교시 영어 시험 중', '3교시 본령'],
    ['14:20', '쉬는 시간', '3교시 종료령'],
    ['14:40', '4교시 한국사 준비', '4교시 한국사 예비령'],
    ['14:45', '4교시 한국사 준비', '4교시 한국사 준비령'],
    ['14:50', '4교시 한국사 시험 중', '4교시 한국사 본령'],
    ['15:20', '4교시 한국사 문제지 회수', '한국사 종료령'],
    ['15:25', '4교시 통합사회 준비', '통합사회 예비령'],
    ['15:35', '4교시 통합사회 시험 중', '통합사회 본령'],
    ['16:15', '4교시 답안지 회수·배부', '통합사회 종료령'],
    ['16:25', '4교시 통합과학 준비', '통합과학 준비령'],
    ['16:30', '4교시 통합과학 시험 중', '통합과학 본령'],
    ['17:10', '쉬는 시간', '4교시 종료령'],
    ['17:25', '5교시 제2외국어/한문 준비', '5교시 예비령'],
    ['17:30', '5교시 제2외국어/한문 준비', '5교시 준비령'],
    ['17:35', '5교시 제2외국어/한문 시험 중', '5교시 본령'],
    ['18:05', '시험 종료', '5교시 종료령']
  ];
  function sec(hm) { var p = hm.split(':'); return p[0] * 3600 + p[1] * 60 + (+p[2] || 0); }
  function two(n) { return (n < 10 ? '0' : '') + n; }

  // 연습·확인용: 주소 뒤에 ?t=13:07 을 붙이면 그 시각부터 흐른다.
  var test = /[?&]t=(\d{1,2}:\d{2}(?::\d{2})?)/.exec(location.search);
  var loaded = Date.now();
  function nowSec() {
    if (test) return (sec(test[1]) + Math.floor((Date.now() - loaded) / 1000)) % 86400;
    var d = new Date();
    return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
  }

  function tick() {
    var t = nowSec(), i = 0;
    while (i + 1 < PLAN.length && sec(PLAN[i + 1][0]) <= t) i++;
    var next = PLAN[i + 1];
    $('clock').textContent = two(Math.floor(t / 3600)) + ':' + two(Math.floor(t / 60) % 60) + ':' + two(t % 60);
    $('now').textContent = PLAN[i][1];
    var left = '';
    if (next) {
      var s = sec(next[0]) - t, h = Math.floor(s / 3600);
      left = (h ? h + ':' : '') + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
    }
    $('nextName').textContent = next ? next[2] + '까지' : '';
    $('left').textContent = left;
  }

  // 종이 안 글자를 종이에 꽉 차게 맞춘다.
  function fitText() {
    slots.forEach(function (slot) {
      var p = slot.firstElementChild;
      p.style.fontSize = '';
      if (stacked.matches || !slot.clientHeight) return;
      var lo = 12, hi = 28;
      while (hi - lo > 0.2) {
        var mid = (lo + hi) / 2;
        p.style.fontSize = mid + 'px';
        if (p.scrollHeight > p.clientHeight || p.scrollWidth > p.clientWidth) hi = mid; else lo = mid;
      }
      p.style.fontSize = lo + 'px';
    });
  }
  function scalePapers() {
    slots.forEach(function (slot) {
      var p = slot.firstElementChild, big = slot.classList.contains('big');
      if (!slot.clientHeight) return;
      var w = slot.clientWidth - (big ? 24 : 0), h = slot.clientHeight - (big ? 24 : 0);
      p.style.setProperty('--s', Math.min(w / p.offsetWidth, h / p.offsetHeight));
    });
  }

  function toggle(slot) {
    if (stacked.matches) return;
    var open = !slot.classList.contains('big');
    slots.forEach(function (s) { s.classList.remove('big'); });
    slot.classList.toggle('big', open);
    layout();
  }
  slots.forEach(function (slot) {
    slot.addEventListener('click', function () { toggle(slot); });
    slot.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(slot); }
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') slots.forEach(function (s) { if (s.classList.contains('big')) toggle(s); });
  });

  // 칠판 안에 띄운 경우: 돌아가기는 창을 닫기만 합니다.
  if (window.self !== window.top) {
    document.querySelector('.top a.btn').addEventListener('click', function (e) {
      e.preventDefault();
      window.parent.postMessage('suneung-close', location.origin);
    });
  }

  var full = $('full'), root = document.documentElement;
  if (!root.requestFullscreen) full.hidden = true;
  full.addEventListener('click', function () {
    var p = document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen();
    if (p && p.catch) p.catch(function () {});
  });
  document.addEventListener('fullscreenchange', function () {
    full.textContent = document.fullscreenElement ? '전체 화면 끝' : '전체 화면';
  });

  // 화면 켜짐 유지
  var lock = null, asking = false;
  function keepAwake() {
    if (!navigator.wakeLock || asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
    asking = true;
    navigator.wakeLock.request('screen')
      .then(function (l) { lock = l; }, function () {})
      .then(function () { asking = false; });
  }
  document.addEventListener('visibilitychange', keepAwake);
  document.addEventListener('click', keepAwake);
  keepAwake();

  function layout() { fitText(); scalePapers(); }
  window.addEventListener('resize', layout);
  tick();
  layout();
  if (document.fonts) document.fonts.ready.then(layout);
  setInterval(tick, 250);
})();
