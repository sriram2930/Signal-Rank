/* SignalRank web UI. Data: data/snapshot.json (real scored events), data/model.json (GBT), data/world.json (map). */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const when = (t) => { const m = /(\d+)-(\d+)-(\d+)[ T](\d+:\d+)/.exec(t); return m ? `${MON[+m[2] - 1]} ${+m[3]}, ${m[4]} UTC` : t; };

  const CAMEO = { '01': 'Statement', '02': 'Appeal', '03': 'Intent to cooperate', '04': 'Consult', '05': 'Diplomatic cooperation', '06': 'Material cooperation', '07': 'Provide aid', '08': 'Yield', '09': 'Investigate', '10': 'Demand', '11': 'Disapprove', '12': 'Reject', '13': 'Threaten', '14': 'Protest', '15': 'Force posture', '16': 'Reduce relations', '17': 'Coerce', '18': 'Assault', '19': 'Fight', '20': 'Mass violence' };
  const CTRY = { US: 'United States', IN: 'India', UK: 'United Kingdom', RS: 'Russia', NI: 'Nigeria', IS: 'Israel', CA: 'Canada', UP: 'Ukraine', AS: 'Australia', CH: 'China', IR: 'Iran', FR: 'France', PK: 'Pakistan', SA: 'Saudi Arabia', SF: 'South Africa', EI: 'Ireland', RP: 'Philippines', GM: 'Germany', TU: 'Turkey', NO: 'Norway', JA: 'Japan', KE: 'Kenya', MX: 'Mexico', GH: 'Ghana', IT: 'Italy', KS: 'South Korea', ID: 'Indonesia', NZ: 'New Zealand', EG: 'Egypt', SP: 'Spain', UG: 'Uganda', BG: 'Bangladesh', BR: 'Brazil', MY: 'Malaysia', YM: 'Yemen', QA: 'Qatar', SU: 'Sudan', VM: 'Vietnam', AJ: 'Azerbaijan', OTHER: 'Other places' };
  const ACTOR = { US: 'USA', UK: 'GBR', RS: 'RUS', UP: 'UKR', IS: 'ISR', CA: 'CAN', CH: 'CHN', NI: 'NGA', AS: 'AUS', IN: 'IND', IR: 'IRN', FR: 'FRA', PK: 'PAK', SA: 'SAU', TU: 'TUR', GM: 'DEU', EI: 'IRL', NO: 'NOR', JA: 'JPN', EG: 'EGY', RP: 'PHL', KS: 'KOR', IT: 'ITA', QA: 'QAT', SP: 'ESP', ID: 'IDN', MX: 'MEX', KE: 'KEN', NZ: 'NZL', GH: 'GHA', UG: 'UGA', MY: 'MYS', BR: 'BRA', YM: 'YEM', SF: 'ZAF' };
  const FEAT_NAME = { src_1h: 'Publishers in hour 1', geo_country_ix: 'Country', actor1_country_ix: 'Lead actor country', pub_prior_max: 'Best publisher reach', m_1h: 'Mentions in hour 1', pub_prior_mean: 'Average publisher reach', cameo_root_ix: 'Event type', doclen_mean_1h: 'Article length', geo_type: 'Place type', n_themes_1h: 'Themes covered', has_actor2_country: 'Second actor known', tone_mean_1h: 'Tone of coverage' };
  const cname = (c) => CTRY[c] || c;
  const tname = (c) => CAMEO[c] || c;

  let S, M, W, thr = 0.5, events = [], stories = [], shown = 40, FILT = [];

  function headline(url) {
    try {
      const u = new URL(url);
      const segs = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      let best = '';
      segs.forEach((s) => { const t = s.replace(/\.(html?|php|aspx?|cms)$/i, ''); if ((t.match(/[-_]/g) || []).length > (best.match(/[-_]/g) || []).length) best = t; });
      let t = best.replace(/^\d+[.\-_]/, '').replace(/[-_]+/g, ' ').replace(/\b\d{6,}\b/g, '').replace(/\s+/g, ' ').trim();
      t = t.replace(/\b(\w+) s\b/g, "$1's");
      const words = t.split(' '), hexy = words.filter((w) => /^[0-9a-f]{4,}$/i.test(w) && /\d/.test(w)).length;
      if (words.length < 2 || hexy >= 2) t = 'Article on ' + u.hostname.replace(/^www\./, '');
      return t.charAt(0).toUpperCase() + t.slice(1);
    } catch (e) { return url; }
  }
  const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const verdict = (s) => (s >= thr ? 'Likely to matter' : s >= thr * 0.6 ? 'Borderline' : 'Probably fades');
  const color = (s) => (s >= thr ? 'var(--ok)' : s >= thr * 0.6 ? 'var(--warn)' : 'var(--ac)');
  const pct = (s) => (s * 100).toFixed(1) + '%';
  const tier = (s) => (s >= 0.95 ? ['Very high', 'ok'] : s >= thr ? ['High', 'ok'] : s >= thr * 0.6 ? ['Borderline', 'warn'] : ['Low', 'mut']);
  const when2 = (t) => { const m = /(\d+)-(\d+)-(\d+)[ T](\d+:\d+)/.exec(t); return m ? `${MON[+m[2] - 1]} ${+m[3]} · ${m[4]}` : t; };
  function region(e) {
    const g = e.geo_name && e.geo_name !== 'null' ? String(e.geo_name) : '';
    if (!g) return CTRY[e.geo_country] || 'Unknown location';
    const parts = g.split(',').map((x) => x.trim()).filter((x, i, a) => x && a.indexOf(x) === i);
    return parts.length > 2 ? parts[0] + ', ' + parts[parts.length - 1] : parts.join(', ');
  }
  const storyKey = (h) => h.toLowerCase().replace(/[^a-z0-9 ]+/g, '').split(/\s+/).slice(0, 8).join(' ');
  /* Watchlist (kept in this browser only) */
  let WATCH = new Set();
  try { WATCH = new Set(JSON.parse(localStorage.getItem('sr_watch') || '[]')); } catch (e) { /* storage unavailable */ }
  const saveWatch = () => { try { localStorage.setItem('sr_watch', JSON.stringify([...WATCH])); } catch (e) { /* ignore */ } $('#wc').textContent = WATCH.size; };
  const isWatched = (st) => st.members.some((m) => WATCH.has(m.source_url));
  function toggleWatch(st) {
    const on = isWatched(st);
    st.members.forEach((m) => (on ? WATCH.delete(m.source_url) : WATCH.add(m.source_url)));
    saveWatch();
  }

  /* ---------- boot ---------- */
  Promise.all(['snapshot', 'model', 'world'].map((n) => fetch(`data/${n}.json`).then((r) => r.json()))).then(([s, m, w]) => {
    S = s; M = m; W = w; thr = s.threshold; GBT.init(m);
    events = s.events.slice().sort((a, b) => b.score - a.score).map((e) => ({ ...e, hl: headline(e.source_url), pub: host(e.source_url), reg: '' }));
    events.forEach((e) => (e.reg = region(e)));
    const groups = new Map();
    events.forEach((e) => { const k = storyKey(e.hl) || e.source_url; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); });
    stories = [...groups.values()].map((m) => ({ ...m[0], members: m, outlets: [...new Set(m.map((x) => x.pub))] }));
    $('#asofTitle').textContent = 'Snapshot ready';
    $('#asofText').textContent = `${when(s.as_of)} · scored in your browser`;
    $('#fChamp').textContent = s.champion;
    saveWatch(); kpis(); initRanked(); initTabs(); initMap(); initTrends(); initModel(); initTry(); initChrome();
    route();
  }).catch((e) => { $('#asofTitle').textContent = 'Data not loaded'; $('#asofText').textContent = 'Serve this folder over http (python -m http.server)'; console.error(e); });

  /* ---------- tabs ---------- */
  const TITLES = {
    ranked: ['Event feed', 'Events most likely to keep spreading, ranked by the model.'],
    map: ['Map', 'Where flagged events are happening.'],
    trends: ['Analytics', 'How flagged events move over time, place and type.'],
    model: ['Model', 'What the model looks at and how well it works.'],
    try: ['Simulator', 'Describe an event and see how the model scores it.'],
  };
  function initTabs() {
    $$('.nav button[data-tab]').forEach((b) => b.addEventListener('click', () => { $('#onlyWatch').checked = false; draw(); show(b.dataset.tab); }));
    $('.nav button[data-watch]').addEventListener('click', () => { $('#onlyWatch').checked = true; shown = 40; draw(); show('ranked'); });
    addEventListener('hashchange', route);
  }
  function route() { const h = location.hash.slice(1); show($('#v-' + h) ? h : 'ranked', true); }
  function show(t, noHash) {
    $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + t));
    const watchOn = t === 'ranked' && $('#onlyWatch') && $('#onlyWatch').checked;
    $$('.nav button').forEach((b) => b.classList.toggle('on', (b.dataset.tab === t && !watchOn) || (!!b.dataset.watch && watchOn)));
    if (!noHash) history.replaceState(null, '', '#' + t);
    $('#kpis').style.display = t === 'ranked' || t === 'trends' ? '' : 'none';
    $('#pageTitle').textContent = TITLES[t][0]; $('#pageSub').textContent = TITLES[t][1];
    $('#export').style.display = t === 'ranked' ? '' : 'none';
    document.title = `${TITLES[t][0]} · SignalRank`;
  }

  function spark(vals) {
    const w = 84, h = 34, mx = Math.max(...vals), mn = Math.min(...vals), r = mx - mn || 1;
    const pts = vals.map((v, i) => `${(i / (vals.length - 1) * w).toFixed(1)},${(h - 3 - (v - mn) / r * (h - 6)).toFixed(1)}`);
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M${pts.join('L')}"/></svg>`;
  }
  function kpis() {
    const b = S.vs_baseline, ch = S.metrics.find((m) => m.model === S.champion), base = S.metrics.find((m) => m.model === 'baseline_src_1h');
    const k = [
      ['Events scored', fmt(S.n_scored), `last ${S.window_hours} hours of data`, spark(S.hourly.map((d) => d.n))],
      ['Likely to matter', fmt(S.n_flagged), `${(100 * S.n_flagged / S.n_scored).toFixed(1)}% of events, score ≥ ${thr.toFixed(2)}`, spark(S.hourly.map((d) => d.imp))],
      ['Model quality (PR-AUC)', ch['PR-AUC'].toFixed(3), `<span class="up">+${b.diff.ap.mean.toFixed(3)}</span> vs counting publishers (${base['PR-AUC'].toFixed(3)})`, ''],
      ['Data processed', (S.data_size.uncompressed / 1e9).toFixed(1) + ' GB', `${fmt(S.data_size.files)} GDELT files, 1 week`, ''],
    ];
    $('#kpis').innerHTML = k.map((x) => `<div class="kpi"><small>${x[0]}</small><b>${x[1]}</b><span>${x[2]}</span>${x[3]}</div>`).join('');
  }

  /* ---------- ranked ---------- */
  function opts(sel, items, all) { sel.innerHTML = (all ? `<option value="">${all}</option>` : '') + items.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join(''); }
  const STAR = '<svg viewBox="0 0 24 24"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg>';
  function initRanked() {
    const types = [...new Set(stories.map((e) => e.cameo_root))].sort();
    const ctry = [...new Set(stories.map((e) => e.geo_country))].sort((a, b) => cname(a).localeCompare(cname(b)));
    opts($('#fType'), types.map((t) => [t, tname(t)]), 'All event types');
    opts($('#fCountry'), ctry.map((c) => [c, cname(c)]), 'All countries');
    const lo = Math.floor(Math.min(...stories.map((e) => e.score)) * 100) / 100;
    $('#minScore').min = lo; $('#minScore').max = Math.ceil(Math.max(...stories.map((e) => e.score)) * 100) / 100; $('#minScore').value = lo; $('#minScoreV').textContent = pct(lo);
    ['q', 'fSort', 'fType', 'fCountry', 'minScore', 'onlyWatch'].forEach((id) => $('#' + id).addEventListener('input', () => {
      shown = 40;
      if ((id === 'q' || id === 'onlyWatch') && !$('#v-ranked').classList.contains('on')) show('ranked');
      draw();
    }));
    $('#minScore').addEventListener('input', (e) => ($('#minScoreV').textContent = pct(+e.target.value)));
    $('#more').addEventListener('click', () => { shown += 40; draw(); });
    $('#reset').addEventListener('click', () => { $('#q').value = ''; $('#fType').value = ''; $('#fCountry').value = ''; $('#fSort').value = 'score'; $('#minScore').value = lo; $('#minScoreV').textContent = pct(lo); $('#onlyWatch').checked = false; shown = 40; draw(); show('ranked'); });
    $('#list').addEventListener('click', (e) => {
      const r = e.target.closest('.tr'); if (!r) return;
      if (e.target.closest('.star')) { toggleWatch(FILT[+r.dataset.i]); draw(); return; }
      openDrawer(FILT[+r.dataset.i]);
    });
    $('#list').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('tr')) openDrawer(FILT[+e.target.dataset.i]); });
    $('#scrim').addEventListener('click', closeDrawer); $('#dClose').addEventListener('click', closeDrawer);
    addEventListener('keydown', (e) => e.key === 'Escape' && closeDrawer());
    $('#export').addEventListener('click', exportCsv);
    draw();
  }
  function draw() {
    const q = $('#q').value.trim().toLowerCase(), t = $('#fType').value, c = $('#fCountry').value, ms = +$('#minScore').value, w = $('#onlyWatch').checked, so = $('#fSort').value;
    const lo = +$('#minScore').min;
    FILT = stories.filter((e) => (!q || (e.hl + ' ' + e.outlets.join(' ') + ' ' + e.reg).toLowerCase().includes(q)) && (!t || e.cameo_root === t) && (!c || e.geo_country === c) && e.score >= ms && (!w || isWatched(e)));
    if (so === 'reach') FILT.sort((a, b) => b.src_1h - a.src_1h || b.score - a.score);
    else if (so === 'new') FILT.sort((a, b) => b.t0.localeCompare(a.t0) || b.score - a.score);
    else FILT.sort((a, b) => b.score - a.score);
    $('#reset').hidden = !(q || t || c || w || so !== 'score' || ms > lo);
    $('#list').innerHTML = FILT.slice(0, shown).map((e, i) => {
      const [tl, tc] = tier(e.score), on = isWatched(e);
      return `<div class="tr" data-i="${i}" tabindex="0" role="row">
        <button class="star ${on ? 'on' : ''}" aria-label="${on ? 'Remove from' : 'Add to'} watchlist" aria-pressed="${on}">${STAR}</button>
        <div class="story"><div class="hl">${esc(e.hl)}</div>
          <div class="sub"><span>${esc(e.pub)}</span>${e.outlets.length > 1 ? `<span class="grp">+${e.outlets.length - 1} more outlet${e.outlets.length > 2 ? 's' : ''}</span>` : ''}<span class="tag">${esc(tname(e.cameo_root))}</span></div></div>
        <div class="sig"><div class="top"><b>${pct(e.score)}</b><span class="pill ${tc}">${tl}</span></div><div class="meter"><i style="width:${Math.max(4, (e.score - thr) / (1 - thr) * 100).toFixed(1)}%"></i></div></div>
        <div class="num"><b>${e.src_1h} publisher${e.src_1h === 1 ? '' : 's'}</b><small>${e.m_1h} mention${e.m_1h === 1 ? '' : 's'}</small></div>
        <div class="reg" title="${esc(e.reg)}">${esc(e.reg)}</div>
        <div class="ts">${when2(e.t0)}</div></div>`;
    }).join('') || `<div class="empty"><b>No events match</b>Try clearing a filter${w ? ' or add stories to your watchlist with the star' : ''}.</div>`;
    $('#more').style.display = FILT.length > shown ? '' : 'none';
    $('#count').textContent = `Showing ${Math.min(shown, FILT.length)} of ${fmt(FILT.length)} stories`;
  }
  function exportCsv() {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['rank', 'headline', 'outlet', 'extra_outlets', 'region', 'event_type', 'confidence', 'publishers_hour1', 'mentions_hour1', 'first_seen_utc', 'url']]
      .concat(FILT.map((e, i) => [i + 1, e.hl, e.pub, e.outlets.length - 1, e.reg, tname(e.cameo_root), e.score.toFixed(4), e.src_1h, e.m_1h, e.t0, e.source_url]));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(q).join(',')).join('\n')], { type: 'text/csv' }));
    a.download = 'signalrank_events.csv'; a.click(); URL.revokeObjectURL(a.href);
  }

  /* ---------- drawer ---------- */
  function openDrawer(e) {
    if (!e) return;
    const [tl, tc] = tier(e.score), on = isWatched(e);
    $('#dBody').innerHTML = `
      <span class="pill ${tc}">${tl} confidence</span>
      <h2>${esc(e.hl)}</h2>
      <div class="dsub"><span>${esc(e.reg)}</span><span>·</span><span>${when(e.t0)}</span></div>
      <div class="dscore"><div><div class="big">${pct(e.score)}</div><small>chance it reaches ≥${S.pos_threshold || 3} new publishers</small></div><div style="flex:1"><div class="meter"><i style="width:${Math.max(4, (e.score - thr) / (1 - thr) * 100).toFixed(1)}%"></i></div><small>Decision threshold ${pct(thr)}</small></div></div>
      <div class="dgrid">
        <div><small>Publishers, hour 1</small><b>${e.src_1h}</b></div><div><small>Mentions, hour 1</small><b>${e.m_1h}</b></div>
        <div><small>Event type</small><b>${esc(tname(e.cameo_root))}</b></div><div><small>Languages</small><b>${e.lang_1h}</b></div>
        <div><small>Average tone</small><b>${e.avg_tone}</b></div><div><small>Goldstein scale</small><b>${e.goldstein}</b></div>
      </div>
      <h3>${e.members.length > 1 ? `Reported by ${e.members.length} outlets` : 'Source'}</h3>
      <div class="dlist">${e.members.map((m) => `<a href="${esc(m.source_url)}" target="_blank" rel="noopener"><b>${esc(m.pub)}</b><span>${pct(m.score)}</span></a>`).join('')}</div>
      <div class="dacts"><button class="btn pri" id="dWhat">Open in simulator</button><button class="btn" id="dWatch">${on ? 'Remove from watchlist' : 'Add to watchlist'}</button></div>`;
    $('#dWhat').onclick = () => { closeDrawer(); loadIntoTry(e); show('try'); };
    $('#dWatch').onclick = () => { toggleWatch(e); draw(); openDrawer(e); };
    $('#drawer').classList.add('on'); $('#scrim').classList.add('on'); $('#drawer').setAttribute('aria-hidden', 'false');
  }
  function closeDrawer() { $('#drawer').classList.remove('on'); $('#scrim').classList.remove('on'); $('#drawer').setAttribute('aria-hidden', 'true'); }

  /* ---------- chrome: theme, shortcuts ---------- */
  function initChrome() {
    $('#theme').addEventListener('click', () => {
      const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = t; try { localStorage.setItem('sr_theme', t); } catch (e) { /* ignore */ }
    });
    addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('#q').focus(); } });
  }

  /* ---------- map ---------- */
  let vb = { x: 0, y: 0, w: 1000, h: 500 };
  const proj = (lon, lat) => [(lon + 180) / 360 * 1000, (90 - lat) / 180 * 500];
  function initMap() {
    const svg = $('#map');
    const lo = Math.min(...events.map((e) => e.score)), span = Math.max(1e-6, Math.max(...events.map((e) => e.score)) - lo), rel = (s) => (s - lo) / span;
    const dots = events.filter((e) => e.lat != null).slice().reverse();
    svg.innerHTML = `<path class="land" d="${W.d}"/><g id="dots">${dots.map((e, i) => { const [x, y] = proj(e.lon, e.lat); return `<circle data-i="${i}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(3 + rel(e.score) * 5).toFixed(1)}" fill-opacity="${(0.35 + 0.5 * rel(e.score)).toFixed(2)}"/>`; }).join('')}</g>`;
    const tip = $('#tip'), wrap = $('.mapwrap');
    svg.addEventListener('mousemove', (ev) => {
      const c = ev.target.closest('circle'); if (!c) { tip.style.opacity = 0; return; }
      const e = dots[+c.dataset.i], r = wrap.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(e.hl)}</b>${esc(e.reg)} · ${pct(e.score)} · ${e.src_1h} publishers`;
      tip.style.left = ev.clientX - r.left + 'px'; tip.style.top = ev.clientY - r.top + 'px'; tip.style.opacity = 1;
    });
    svg.addEventListener('mouseleave', () => (tip.style.opacity = 0));
    let drag = null;
    svg.addEventListener('click', (ev) => { const c = ev.target.closest('circle'); if (c && !(drag && drag.moved)) openDrawer(stories.find((st) => st.members.includes(dots[+c.dataset.i]))); });
    const apply = () => {
      svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
      const k = vb.w / 1000; $$('#dots circle', svg).forEach((c, i) => c.setAttribute('r', ((3 + rel(dots[i].score) * 5) * Math.max(0.35, Math.sqrt(k))).toFixed(2)));
    };
    const zoom = (f, cx, cy) => {
      const nw = Math.min(1000, Math.max(60, vb.w * f)), nh = nw / 2;
      vb.x = Math.min(1000 - nw, Math.max(0, cx - (cx - vb.x) * nw / vb.w)); vb.y = Math.min(500 - nh, Math.max(0, cy - (cy - vb.y) * nh / vb.h)); vb.w = nw; vb.h = nh; apply();
    };
    const pt = (ev) => { const r = svg.getBoundingClientRect(); return [vb.x + (ev.clientX - r.left) / r.width * vb.w, vb.y + (ev.clientY - r.top) / r.height * vb.h]; };
    svg.addEventListener('wheel', (ev) => { ev.preventDefault(); const [x, y] = pt(ev); zoom(ev.deltaY < 0 ? 0.8 : 1.25, x, y); }, { passive: false });
    svg.addEventListener('pointerdown', (ev) => { drag = { x: ev.clientX, y: ev.clientY, vx: vb.x, vy: vb.y, moved: false, on: true }; });
    addEventListener('pointermove', (ev) => {
      if (!drag || !drag.on) return; const r = svg.getBoundingClientRect(), dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      vb.x = Math.min(1000 - vb.w, Math.max(0, drag.vx - dx / r.width * vb.w)); vb.y = Math.min(500 - vb.h, Math.max(0, drag.vy - dy / r.height * vb.h)); apply();
    });
    addEventListener('pointerup', () => { if (drag) drag.on = false; });
    $('#zin').onclick = () => zoom(0.7, vb.x + vb.w / 2, vb.y + vb.h / 2); $('#zout').onclick = () => zoom(1.4, vb.x + vb.w / 2, vb.y + vb.h / 2);
    $('#zreset').onclick = () => { vb = { x: 0, y: 0, w: 1000, h: 500 }; apply(); };
  }

  /* ---------- charts ---------- */
  function hbars(el, rows) {
    const max = Math.max(...rows.map((r) => r[1]));
    $(el).innerHTML = rows.map(([l, v, lab]) => `<div class="hb"><span title="${esc(l)}">${esc(l)}</span><div class="bar"><i style="width:${(100 * v / max).toFixed(1)}%"></i></div><em>${lab != null ? lab : fmt(v)}</em></div>`).join('');
  }
  function initTrends() {
    const H = S.hourly, w = 900, h = 270, p = { l: 40, r: 40, t: 14, b: 34 }, iw = w - p.l - p.r, ih = h - p.t - p.b;
    const maxI = Math.max(...H.map((d) => d.imp)), maxM = Math.max(...H.map((d) => d.mean)), bw = iw / H.length;
    const X = (i) => p.l + bw * i + bw / 2, Y = (v) => p.t + ih - v / maxI * ih, Y2 = (v) => p.t + ih - v / maxM * ih;
    let g = '';
    for (let k = 0; k <= 4; k++) { const y = p.t + ih * k / 4; g += `<line class="gl" x1="${p.l}" x2="${w - p.r}" y1="${y}" y2="${y}"/><text class="tx" x="${p.l - 8}" y="${y + 4}" text-anchor="end">${Math.round(maxI * (1 - k / 4))}</text><text class="tx" x="${w - p.r + 8}" y="${y + 4}">${(maxM * (1 - k / 4)).toFixed(2)}</text>`; }
    const bars = H.map((d, i) => `<rect x="${(X(i) - bw * 0.36).toFixed(1)}" y="${Y(d.imp).toFixed(1)}" width="${(bw * 0.72).toFixed(1)}" height="${(p.t + ih - Y(d.imp)).toFixed(1)}" rx="3" style="fill:var(--ac);opacity:.85"><title>${when(d.h)} · ${d.imp} flagged of ${fmt(d.n)}</title></rect>`).join('');
    const line = H.map((d, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y2(d.mean).toFixed(1)}`).join('');
    const lbl = H.map((d, i) => (i % 4 === 0 ? `<text class="tx" x="${X(i)}" y="${h - 12}" text-anchor="middle">${MON[+d.h.slice(5, 7) - 1]} ${+d.h.slice(8, 10)} ${d.h.slice(11, 13)}h</text>` : '')).join('');
    $('#cHourly').innerHTML = `<svg viewBox="0 0 ${w} ${h}">${g}${bars}<path d="${line}" style="fill:none;stroke:var(--cy);stroke-width:2.5"/>${lbl}</svg>`;
    hbars('#cCountry', Object.entries(S.countries).map(([c, n]) => [cname(c), n]));
    hbars('#cType', Object.entries(S.types).map(([c, n]) => [tname(c), n]));
  }

  function initModel() {
    const ms = S.metrics.slice().sort((a, b) => b['PR-AUC'] - a['PR-AUC']), max = Math.max(...ms.map((m) => m['PR-AUC hi'])) * 1.04;
    $('#cModels').innerHTML = ms.map((m) => {
      const ch = m.model === S.champion, base = m.model.startsWith('baseline');
      return `<div class="hb" style="grid-template-columns:200px 1fr 130px"><span title="${esc(m.label)}" style="${ch ? 'color:var(--ac);font-weight:700' : ''}">${esc(m.label)}</span>
        <div class="bar" style="overflow:visible"><i style="width:${(100 * m['PR-AUC'] / max).toFixed(1)}%;${base ? 'background:var(--faint)' : ''}"></i><s style="left:${(100 * m['PR-AUC lo'] / max).toFixed(1)}%;width:${(100 * (m['PR-AUC hi'] - m['PR-AUC lo']) / max).toFixed(1)}%;background:var(--ink);opacity:.35;height:4px;top:2px"></s></div>
        <em>${m['PR-AUC'].toFixed(3)} <small style="color:var(--faint);font-weight:500">±${((m['PR-AUC hi'] - m['PR-AUC lo']) / 2).toFixed(3)}</small></em></div>`;
    }).join('');
    hbars('#cImp', S.importance.slice(0, 10).map(([f, v]) => [FEAT_NAME[f] || f, v, (v * 100).toFixed(0) + '%']));
    $('#cBuckets').innerHTML = S.buckets.map((b) => `<div class="hb" style="grid-template-columns:70px 1fr 130px"><span>${b.bucket} pub.</span><div class="bar"><i style="width:${(b.share_of_positives * 100 / 0.4).toFixed(1)}%"></i></div><em>${(b.share_of_positives * 100).toFixed(0)}% <small style="color:var(--faint);font-weight:500">· caught ${(b.recall * 100).toFixed(0)}%</small></em></div>`).join('') + `<p class="hint" style="margin-top:12px">Events with a single publisher at hour one hold ${(S.buckets[0].share_of_positives * 100).toFixed(0)}% of all important events, and the model catches only ${(S.buckets[0].recall * 100).toFixed(0)}% of them.</p>`;
    $('#proof').innerHTML = `<div><b>${S.vs_baseline.diff.ap.mean.toFixed(3)}</b><span>PR-AUC gain over the baseline (95% CI ${S.vs_baseline.diff.ap.lo.toFixed(3)} to ${S.vs_baseline.diff.ap.hi.toFixed(3)})</span></div><div><b>${fmt(S.vs_baseline.n_test)}</b><span>held-out test events, ${(S.vs_baseline.pos_rate * 100).toFixed(1)}% positive</span></div><div><b>${S.parity.max_abs_score_diff}</b><span>max score difference, streaming vs batch on ${fmt(S.parity.compared)} events</span></div>`;
  }

  /* ---------- try an event ---------- */
  const quad = (c) => { const n = +c; return n <= 5 ? 1 : n <= 8 ? 2 : n <= 13 ? 3 : 4; };
  function vector(v) {
    const x = new Array(M.features.length).fill(0), set = (k, val) => (x[GBT.idx[k]] = val), m = Math.max(v.m, v.src);
    set('m_1h', m); set('m_15m', Math.max(1, Math.round(m * 0.4))); set('src_1h', v.src); set('lang_1h', v.lang);
    set('nonen_1h', v.lang > 1 ? Math.min(m, (v.lang - 1) * 2) : 0); set('art_1h', m);
    set('tone_mean_1h', v.tone); set('tone_std_1h', 2); set('conf_mean_1h', 70); set('doclen_mean_1h', 2500);
    set('goldstein', v.gold); set('avg_tone', v.tone); set('quad_class', quad(v.type)); set('is_root_event', 1); set('geo_type', 1);
    set('has_actor1_country', 1); set('has_actor2_country', 1); set('has_geo', 1);
    set('num_mentions_export', m); set('num_sources_export', v.src); set('n_themes_1h', 8);
    set('pub_prior_mean', v.prior); set('pub_prior_max', Math.min(1, v.prior * 2.5)); set('pub_known_frac', 0.8);
    set('cameo_root_ix', GBT.catIndex('cameo_root', v.type)); set('geo_country_ix', GBT.catIndex('geo_country', v.country));
    set('actor1_country_ix', GBT.catIndex('actor1_country', ACTOR[v.country] || 'NA'));
    return x;
  }
  const read = () => ({ src: +$('#i_src').value, m: +$('#i_m').value, lang: +$('#i_lang').value, tone: +$('#i_tone').value, gold: +$('#i_gold').value, prior: +$('#i_prior').value, type: $('#i_type').value, country: $('#i_country').value });
  const PRESETS = {
    'Quiet local item': { src: 1, m: 1, lang: 1, tone: -1, gold: 0, prior: 0.04, type: '01', country: 'US' },
    'Regional story': { src: 4, m: 9, lang: 1, tone: -2.5, gold: -2, prior: 0.12, type: '04', country: 'IN' },
    'Fast wire pickup': { src: 12, m: 30, lang: 2, tone: -3, gold: -4, prior: 0.25, type: '11', country: 'UK' },
    'Breaking world event': { src: 30, m: 90, lang: 5, tone: -6, gold: -8, prior: 0.4, type: '19', country: 'IS' },
  };
  function initTry() {
    opts($('#i_type'), Object.keys(CAMEO).filter((c) => M.categories.cameo_root.includes(c)).map((c) => [c, tname(c)]));
    const cs = M.categories.geo_country.slice().sort((a, b) => cname(a).localeCompare(cname(b)));
    opts($('#i_country'), cs.map((c) => [c, cname(c)]));
    $('#presets').innerHTML = Object.keys(PRESETS).map((k) => `<button type="button">${k}</button>`).join('');
    $$('#presets button').forEach((b) => b.addEventListener('click', () => { setForm(PRESETS[b.textContent]); update(); }));
    $$('.form input,.form select').forEach((el) => el.addEventListener('input', update));
    $('#thrV').textContent = thr.toFixed(2);
    setForm(PRESETS['Regional story']); update();
  }
  function setForm(v) {
    ['src', 'm', 'lang', 'tone', 'gold', 'prior'].forEach((k) => ($('#i_' + k).value = v[k]));
    $('#i_type').value = v.type; $('#i_country').value = v.country;
  }
  function loadIntoTry(e) {
    const c = M.categories.geo_country.includes(e.geo_country) ? e.geo_country : 'OTHER';
    const cl = (v) => Math.round(Math.max(-10, Math.min(10, v)) * 2) / 2;
    setForm({ src: Math.min(40, e.src_1h), m: Math.min(120, e.m_1h), lang: Math.min(8, e.lang_1h), tone: cl(e.avg_tone), gold: cl(e.goldstein), prior: 0.15, type: e.cameo_root, country: c });
    update();
  }
  function update() {
    const v = read(), s = GBT.score(vector(v));
    $('#o_src').textContent = v.src; $('#o_m').textContent = v.m; $('#o_lang').textContent = v.lang; $('#o_tone').textContent = v.tone.toFixed(1); $('#o_gold').textContent = v.gold.toFixed(1); $('#o_prior').textContent = v.prior.toFixed(2);
    const g = $('#gauge'); g.style.setProperty('--p', s); g.style.setProperty('--c', color(s));
    $('#gScore').textContent = s.toFixed(2); $('#gVerdict').textContent = verdict(s); $('#gVerdict').style.color = color(s);
    const pts = []; for (let n = 1; n <= 40; n++) pts.push([n, GBT.score(vector({ ...v, src: n, m: Math.max(v.m, n) }))]);
    const w = 520, h = 210, p = { l: 34, r: 12, t: 12, b: 30 }, X = (n) => p.l + (n - 1) / 39 * (w - p.l - p.r), Y = (q) => p.t + (1 - q) * (h - p.t - p.b);
    let grid = ''; [0, 0.5, 1].forEach((q) => (grid += `<line class="gl" x1="${p.l}" x2="${w - p.r}" y1="${Y(q)}" y2="${Y(q)}"/><text class="tx" x="${p.l - 6}" y="${Y(q) + 4}" text-anchor="end">${q}</text>`));
    [1, 10, 20, 30, 40].forEach((n) => (grid += `<text class="tx" x="${X(n)}" y="${h - 8}" text-anchor="middle">${n}</text>`));
    const d = pts.map(([n, q], i) => `${i ? 'L' : 'M'}${X(n).toFixed(1)},${Y(q).toFixed(1)}`).join('');
    $('#cSweep').innerHTML = `<svg viewBox="0 0 ${w} ${h}">${grid}<line x1="${p.l}" x2="${w - p.r}" y1="${Y(thr)}" y2="${Y(thr)}" style="stroke:var(--warn);stroke-dasharray:5 4"/><path d="${d} L${X(40)},${Y(0)} L${X(1)},${Y(0)}Z" style="fill:var(--ac);opacity:.1;stroke:none"/><path d="${d}" style="fill:none;stroke:var(--ac);stroke-width:2.4"/><circle cx="${X(v.src)}" cy="${Y(s)}" r="6" style="fill:var(--panel);stroke:var(--ac);stroke-width:3"/></svg>`;
  }
})();
