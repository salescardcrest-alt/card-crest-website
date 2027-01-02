/* ============================================================
   Card Crest — pages/admin.js
   Operations panel. Full CRUD across every entity plus the
   status controls the cashback and application lifecycles need.
   ============================================================ */
(function (w, d) {
  'use strict';
  var UI = w.CC.UI, Auth = w.CC.Auth, S = w.CC.Store, C = w.CC.Cards, O = w.CC.Offers,
      CB = w.CC.Cashback, RW = w.CC.Rewards, RF = w.CC.Referrals,
      AP = w.CC.Applications, SP = w.CC.Support;
  w.CC.Pages = w.CC.Pages || {};

  var SECTIONS = [
    ['overview', 'Overview'], ['users', 'Users'], ['cards', 'Cards'], ['stores', 'Stores'],
    ['offers', 'Offers'], ['transactions', 'Transactions'], ['rewards', 'Rewards'],
    ['applications', 'Applications'], ['referrals', 'Referrals'], ['support', 'Support']
  ];

  function table(head, rows, emptyMsg) {
    return '<div class="panel panel--flush"><div class="tbl-wrap"><table class="tbl"><thead><tr>' +
      head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.join('') :
        '<tr><td colspan="' + head.length + '" style="padding:40px; text-align:center" class="muted">' + emptyMsg + '</td></tr>') +
      '</tbody></table></div></div>';
  }

  function statusSelect(attr, id, options, current) {
    return '<select data-' + attr + '="' + id + '" style="height:34px; width:auto; font-size:.82rem">' +
      options.map(function (o) {
        return '<option value="' + o + '"' + (o === current ? ' selected' : '') + '>' +
          o.charAt(0).toUpperCase() + o.slice(1).replace('-', ' ') + '</option>';
      }).join('') + '</select>';
  }

  /* ---------------- section renderers ---------------- */
  /* ---------- charts: inline SVG, colours from the validated palette (see css/pages.css .viz) ---------- */
  var VIZ_SLOTS = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)', 'var(--viz-4)'];
  function compactMoney(n) {
    n = Math.round(n);
    if (n >= 10000000) return '\u20B9' + (n / 10000000).toFixed(1).replace(/\.0$/, '') + 'Cr';
    if (n >= 100000) return '\u20B9' + (n / 100000).toFixed(1).replace(/\.0$/, '') + 'L';
    if (n >= 1000) return '\u20B9' + (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    return '\u20B9' + n;
  }
  function niceMax(v) {
    if (v <= 0) return 100;
    var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }
  /* grouped columns: labels [m], series [{name, values[]}] */
  function groupedBars(labels, series) {
    var W = 560, H = 250, L = 52, R = 10, T = 12, B = 30, pw = W - L - R, ph = H - T - B;
    var max = niceMax(Math.max.apply(null, [1].concat.apply([], series.map(function (s) { return s.values; }))));
    var y = function (v) { return T + ph - (v / max) * ph; };
    var out = '<svg class="viz__svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Revenue and rewards shared by month">';
    for (var g = 0; g <= 4; g++) {
      var gv = (max / 4) * g, gy = y(gv);
      out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '" class="viz__grid"/>' +
        '<text x="' + (L - 8) + '" y="' + (gy + 4) + '" text-anchor="end" class="viz__tick">' + compactMoney(gv) + '</text>';
    }
    var slot = pw / labels.length, barW = Math.min(24, (slot - 16) / series.length - 2);
    labels.forEach(function (lb, i) {
      var groupW = series.length * barW + (series.length - 1) * 2, x0 = L + slot * i + (slot - groupW) / 2;
      series.forEach(function (s, k) {
        var v = s.values[i], h = Math.max(0, (v / max) * ph), x = x0 + k * (barW + 2), top = T + ph - h, r = Math.min(4, h);
        var tip = lb + ' \u00B7 ' + s.name + ' \u00B7 ' + UI.money(v);
        /* square at the baseline, 4px rounded at the data end */
        out += '<path d="M' + x + ' ' + (T + ph) + 'V' + (top + r) + 'Q' + x + ' ' + top + ' ' + (x + r) + ' ' + top + 'H' + (x + barW - r) +
          'Q' + (x + barW) + ' ' + top + ' ' + (x + barW) + ' ' + (top + r) + 'V' + (T + ph) + 'Z" fill="' + VIZ_SLOTS[k] + '" class="viz__mark" data-tip="' + UI.esc(tip) + '"' + (h ? '' : ' opacity="0"') + '/>';
      });
      out += '<text x="' + (L + slot * i + slot / 2) + '" y="' + (H - 9) + '" text-anchor="middle" class="viz__tick">' + UI.esc(lb) + '</text>';
    });
    return out + '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + (T + ph) + '" y2="' + (T + ph) + '" class="viz__axis"/></svg>';
  }
  /* pie: slices [{name, value}] drawn with a 2px surface gap between neighbours */
  function pieChart(slices) {
    var total = slices.reduce(function (a, s) { return a + s.value; }, 0);
    if (!(total > 0)) return '<p class="muted small" style="margin:40px 0; text-align:center">Nothing to show yet.</p>';
    var cx = 100, cy = 100, r = 92, a0 = -Math.PI / 2, out = '<svg class="viz__pie" viewBox="0 0 200 200" role="img" aria-label="Where the money goes">';
    var live = slices.filter(function (s) { return s.value > 0; });
    live.forEach(function (s) {
      var idx = slices.indexOf(s), pct = s.value / total, tip = s.name + ' \u00B7 ' + UI.money(s.value) + ' \u00B7 ' + Math.round(pct * 100) + '%';
      if (live.length === 1) {
        out += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + VIZ_SLOTS[idx] + '" class="viz__mark" data-tip="' + UI.esc(tip) + '"/>';
        return;
      }
      var a1 = a0 + pct * Math.PI * 2, large = pct > 0.5 ? 1 : 0;
      out += '<path d="M' + cx + ' ' + cy + 'L' + (cx + r * Math.cos(a0)) + ' ' + (cy + r * Math.sin(a0)) + 'A' + r + ' ' + r + ' 0 ' + large + ' 1 ' +
        (cx + r * Math.cos(a1)) + ' ' + (cy + r * Math.sin(a1)) + 'Z" fill="' + VIZ_SLOTS[idx] + '" class="viz__slice viz__mark" data-tip="' + UI.esc(tip) + '"/>';
      a0 = a1;
    });
    return out + '</svg>';
  }
  /* one tooltip for every chart: the mark carries its own text; values come from our own numbers, set with textContent */
  (function tooltip() {
    var tip = null;
    function el() { if (!tip) { tip = d.createElement('div'); tip.className = 'viz-tip'; tip.hidden = true; d.body.appendChild(tip); } return tip; }
    d.addEventListener('pointermove', function (e) {
      var m = e.target.closest && e.target.closest('[data-tip]'), t = el();
      if (!m) { t.hidden = true; return; }
      t.textContent = m.getAttribute('data-tip'); t.hidden = false;
      t.style.left = Math.min(w.innerWidth - t.offsetWidth - 8, e.clientX + 14) + 'px'; t.style.top = (e.clientY + 16) + 'px';
    });
    d.addEventListener('pointerleave', function () { if (tip) tip.hidden = true; });
  })();

  var views = {};

  views.overview = function () {
    var users = S.get('users').filter(function (u) { return u.role !== 'admin'; });
    var pt = CB.platformTotals();
    var apps = AP.all();
    var reds = RW.all();
    var refs = RF.all();
    var approved = apps.filter(function (a) { return a.status === 'approved' || a.status === 'completed'; }).length;
    var conv = apps.length ? Math.round((approved / apps.length) * 100) : 0;
    // Platform revenue in the demo model: what we keep after paying users back.
    var revenue = Math.round(pt.confirmed * 0.6);

    var months = ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'];
    var byMonth = months.map(function (_, i) {
      return CB.all().filter(function (t) {
        return new Date(t.createdAt).getMonth() === (2 + i);
      }).reduce(function (a, t) { return a + t.amount; }, 0);
    });
    var peak = Math.max.apply(null, byMonth.concat([1]));

    /* how many people registered and how many are really using the site (opened it in the last 30 days) */
    var DAY = 86400000, nowMs = Date.now();
    var seen = function (u, days) { return u.lastSeen && nowMs - new Date(u.lastSeen).getTime() <= days * DAY; };
    var activeUsers = users.filter(function (u) { return u.active && seen(u, 30); }).length;
    var activeToday = users.filter(function (u) { return u.active && seen(u, 1); }).length;
    var newWeek = users.filter(function (u) { return u.joined && nowMs - new Date(u.joined).getTime() <= 7 * DAY; }).length;
    var switchedOff = users.filter(function (u) { return !u.active; }).length;

    /* money in and out: what the platform keeps, and what is shared back to users */
    var M = w.CC.Market, ledger = (M && M.ledgerAll) ? M.ledgerAll() : [];
    var refOk = refs.filter(function (r) { return r.status === 'successful'; });
    var referralTotal = refOk.reduce(function (a, r) { return a + Number(r.reward || 0); }, 0);
    var marketRevenue = ledger.filter(function (e) { return e.account === 'platform'; }).reduce(function (a, e) { return a + Number(e.credit) - Number(e.debit); }, 0);
    var holderEarnings = ledger.filter(function (e) { return e.kind === 'CARDHOLDER_EARNING'; }).reduce(function (a, e) { return a + Number(e.credit); }, 0);
    var totalRevenue = revenue + marketRevenue, sharedTotal = pt.confirmed + referralTotal + holderEarnings;
    var nowD = new Date(), monthLabels = [], revByMonth = [], rewByMonth = [];
    for (var mi = 5; mi >= 0; mi--) {
      (function (back) {
        var from = new Date(nowD.getFullYear(), nowD.getMonth() - back, 1).getTime(), to = new Date(nowD.getFullYear(), nowD.getMonth() - back + 1, 1).getTime();
        var inM = function (iso) { var t = new Date(iso).getTime(); return t >= from && t < to; };
        var cash = CB.all().filter(function (t) { return t.status === 'confirmed' && inM(t.createdAt); }).reduce(function (a, t) { return a + t.cashback; }, 0);
        var refM = refOk.filter(function (r) { return inM(r.createdAt); }).reduce(function (a, r) { return a + Number(r.reward || 0); }, 0);
        var mkRev = ledger.filter(function (e) { return e.account === 'platform' && inM(e.at); }).reduce(function (a, e) { return a + Number(e.credit) - Number(e.debit); }, 0);
        var hold = ledger.filter(function (e) { return e.kind === 'CARDHOLDER_EARNING' && inM(e.at); }).reduce(function (a, e) { return a + Number(e.credit); }, 0);
        monthLabels.push(new Date(from).toLocaleString('en-IN', { month: 'short' }));
        revByMonth.push(Math.round(cash * 0.6 + mkRev)); rewByMonth.push(Math.round(cash + refM + hold));
      })(mi);
    }
    var pieSlices = [{ name: 'Platform revenue', value: totalRevenue }, { name: 'Cashback rewards', value: pt.confirmed },
      { name: 'Refer & earn rewards', value: referralTotal }, { name: 'Cardholder earnings', value: holderEarnings }];
    var pieTotal = pieSlices.reduce(function (a, s) { return a + s.value; }, 0) || 1;

    return '<div class="grid g-4" style="margin-bottom:20px">' +
      stat('Registered users', users.length, 'Everyone who signed up, staff excluded', true) +
      stat('Active users', activeUsers, activeToday + ' seen today, last 30 days') +
      stat('New this week', newWeek, 'Joined in the last 7 days') +
      stat('Switched off', switchedOff, 'Accounts an admin disabled') +
      '</div>' +
      '<div class="grid g-4" style="margin-bottom:20px">' +
      stat('Total revenue', UI.money(totalRevenue), UI.money(revenue) + ' cashback model + ' + UI.money(marketRevenue) + ' Share &amp; Earn', true) +
      stat('Rewards shared', UI.money(pt.confirmed), 'Confirmed cashback credited to users') +
      stat('Refer &amp; earn rewards', UI.money(referralTotal), refOk.length + ' successful referrals') +
      stat('Total shared with users', UI.money(sharedTotal), 'Cashback, referrals and cardholder earnings') +
      '</div>' +
      '<div class="grid g-2" style="margin-bottom:26px">' +
        '<div class="panel viz"><h3 class="h3">Revenue and rewards by month</h3>' +
        '<p class="small muted" style="margin:4px 0 12px">Last 6 months. Revenue is what we keep, rewards is what we share back.</p>' +
        '<div class="viz__legend"><span><i style="background:' + VIZ_SLOTS[0] + '"></i>Revenue</span><span><i style="background:' + VIZ_SLOTS[1] + '"></i>Rewards shared</span></div>' +
        groupedBars(monthLabels, [{ name: 'Revenue', values: revByMonth }, { name: 'Rewards shared', values: rewByMonth }]) +
        '<details class="viz__table"><summary>View as a table</summary><table class="tbl"><thead><tr><th>Month</th><th class="num">Revenue</th><th class="num">Rewards shared</th></tr></thead><tbody>' +
          monthLabels.map(function (m, i) { return '<tr><td>' + m + '</td><td class="num">' + UI.money(revByMonth[i]) + '</td><td class="num">' + UI.money(rewByMonth[i]) + '</td></tr>'; }).join('') +
        '</tbody></table></details></div>' +
        '<div class="panel viz"><h3 class="h3">Where the money goes</h3>' +
        '<p class="small muted" style="margin:4px 0 12px">Share of everything the platform earned or paid out.</p>' +
        '<div class="viz__pie-wrap">' + pieChart(pieSlices) + '<ul class="viz__list">' + pieSlices.map(function (s, i) {
          return '<li><i style="background:' + VIZ_SLOTS[i] + '"></i><span>' + s.name + '</span><strong>' + UI.money(s.value) + '</strong><em>' + Math.round(s.value / pieTotal * 100) + '%</em></li>';
        }).join('') + '</ul></div></div>' +
      '</div>' +
      '<div class="grid g-3" style="margin-bottom:26px">' +
      stat('Transactions', pt.count, UI.money(pt.gross) + ' gross value') +
      stat('Confirmed cashback', UI.money(pt.confirmed), UI.money(pt.pending) + ' still pending') +
      stat('Applications', apps.length, approved + ' approved') +
      stat('Approval rate', conv + '%', 'Across all applications') +
      stat('Redemptions', reds.length, UI.money(reds.reduce(function (a, r) { return a + r.amount; }, 0)) + ' paid out') +
      stat('Referrals', refs.length, refs.filter(function (r) { return r.status === 'successful'; }).length + ' successful') +
      '</div>' +
      '<div class="grid g-2">' +
        '<div class="panel"><h3 class="h3" style="margin-bottom:18px">Tracked order value by month</h3>' +
        '<div class="bar-chart">' + byMonth.map(function (v, i) {
          return '<div class="bar-chart__c"><div class="bar-chart__b" style="height:' + Math.max(3, (v / peak) * 100) + '%"></div>' +
            '<div class="bar-chart__l">' + months[i] + '</div></div>';
        }).join('') + '</div>' +
        '<p class="small muted" style="margin-top:14px">Total value of orders tracked through Card Crest, by month.</p></div>' +
        '<div class="panel"><h3 class="h3" style="margin-bottom:18px">Cashback by status</h3>' +
        [['Confirmed', pt.confirmed, 'var(--leaf)'], ['Pending', pt.pending, 'var(--warn)'], ['Cancelled or rejected', pt.rejected, 'var(--danger)']]
          .map(function (r) {
            var total = pt.confirmed + pt.pending + pt.rejected || 1;
            return '<div style="margin-bottom:16px"><div class="spread small" style="margin-bottom:6px">' +
              '<span>' + r[0] + '</span><strong>' + UI.money(r[1]) + '</strong></div>' +
              '<div class="progress"><div class="progress__b" style="width:' + ((r[1] / total) * 100).toFixed(0) + '%; background:' + r[2] + '"></div></div></div>';
          }).join('') + '</div>' +
      '</div>';

    function stat(k, v, sub, accent) {
      return '<div class="stat' + (accent ? ' stat--accent' : '') + '"><span class="stat__k">' + k + '</span>' +
        '<span class="stat__v">' + v + '</span><span class="stat__sub">' + sub + '</span></div>';
    }
  };

  views.users = function () {
    var rows = S.get('users').map(function (u) {
      var t = CB.totals(u.id);
      return '<tr><td><div class="row" style="gap:10px"><span class="avatar" style="width:32px;height:32px;font-size:.72rem">' +
        UI.initials(u.name) + '</span><div><strong>' + UI.esc(u.name) + '</strong>' +
        '<div class="small muted">' + UI.esc(u.email) + '</div></div></div></td>' +
        '<td class="muted">' + UI.esc(u.city || '—') + '</td>' +
        '<td>' + (u.role === 'admin' ? '<span class="badge badge--info">Staff</span>' : UI.statusBadge(u.active ? 'active' : 'disabled')) + '</td>' +
        '<td class="num">' + UI.money(t.lifetime) + '</td>' +
        '<td class="num">' + t.count + '</td>' +
        '<td><div class="row" style="gap:6px">' +
        '<button class="btn btn--xs btn--ghost" data-user-view="' + u.id + '">View</button>' +
        (u.role === 'admin' ? '' : '<button class="btn btn--xs ' + (u.active ? 'btn--danger' : 'btn--soft') + '" data-user-toggle="' + u.id + '">' +
          (u.active ? 'Disable' : 'Enable') + '</button>') +
        '</div></td></tr>';
    });
    return '<div class="mkt__bar"><input type="search" id="admSearch" data-filter="users" placeholder="Search users by name or email" style="flex:1"></div>' +
      table(['User', 'City', 'Status', 'Lifetime rewards', 'Transactions', ''], rows, 'No users found.');
  };

  function trackerLink(kind, id) { var r = w.CC.Trackers && w.CC.Trackers.row(kind, id); return r ? r.url : ''; }

  views.cards = function () {
    var rows = C.allIncludingInactive().map(function (c) {
      var bank = C.bank(c.bank);
      return '<tr><td style="min-width:220px"><div class="row" style="gap:10px"><div style="width:52px; flex:none">' + UI.plastic(c, true) + '</div>' +
        '<div><strong>' + UI.esc(c.name) + '</strong><div class="small muted">' + UI.esc(bank ? bank.name : '') + '</div></div></div></td>' +
        '<td class="num">' + (c.annualFee ? UI.money(c.annualFee) : 'Free') + '</td>' +
        '<td class="num">' + UI.pct(c.rewardRate) + '</td>' +
        '<td><div class="row" style="gap:4px"><input type="number" min="0" max="100" step="0.1" data-card-offer="' + c.id + '" value="' + (c.cashback || 0) + '" aria-label="Offer percentage for ' + UI.esc(c.name) + '" style="width:76px; height:36px; font-size:.86rem; text-align:right"><span class="muted">%</span></div></td>' +
        '<td style="min-width:300px"><div class="row" style="gap:6px; flex-wrap:nowrap"><input type="url" data-card-link="' + c.id + '" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://… (backlink)"' + (allow('trackers') ? '' : ' disabled title="You do not have the Tracker links permission"') + ' value="' + UI.esc(trackerLink('card', c.id)) + '" aria-label="Backlink for ' + UI.esc(c.name) + '" style="flex:1; min-width:0; height:36px; font-size:.86rem"><button class="btn btn--xs btn--primary" data-card-save="' + c.id + '">Save</button></div></td>' +
        '<td class="num">' + C.score(c).total + '</td>' +
        '<td>' + UI.statusBadge(c.active === false ? 'disabled' : 'active') + '</td>' +
        '<td><div class="row" style="gap:6px; flex-wrap:nowrap">' +
        '<button class="btn btn--xs btn--ghost" data-card-edit="' + c.id + '">Edit</button>' +
        '<button class="btn btn--xs btn--soft" data-card-toggle="' + c.id + '">' + (c.active === false ? 'Activate' : 'Deactivate') + '</button>' +
        '<button class="btn btn--xs btn--danger" data-card-del="' + c.id + '">Delete</button>' +
        '</div></td></tr>';
    });
    return '<div class="mkt__bar"><input type="search" data-filter="cards" placeholder="Search cards" style="flex:1">' +
      '<button class="btn btn--primary btn--sm" data-card-new>Add a card</button></div>' +
      '<div class="note" style="margin-bottom:14px">Set each card’s <b>offer percentage</b> (the top cashback users see on the card) and its <b>backlink</b> (where Apply sends the applicant), then press <b>Save</b> on that row. Leave the backlink empty to use the bank’s default link or the built-in one. <code>{click}</code>, <code>{ref}</code> and <code>{user}</code> can be used inside a link.</div>' +
      table(['Card', 'Annual fee', 'Reward rate', 'Offer %', 'Backlink', 'Value score', 'Status', ''], rows, 'No cards yet.');
  };

  views.stores = function () {
    var rows = O.allStores().map(function (s) {
      return '<tr><td><div class="row" style="gap:10px">' +
        UI.logo(s, 'logo-badge--sm') +
        '<strong>' + UI.esc(s.name) + '</strong></div></td>' +
        '<td class="muted">' + UI.esc(s.category) + '</td>' +
        '<td class="num">' + UI.cashbackLabel(s) + '</td>' +
        '<td class="num">' + O.forStore(s.id).length + '</td>' +
        '<td>' + UI.statusBadge(s.active === false ? 'disabled' : 'active') + '</td>' +
        '<td><div class="row" style="gap:6px">' +
        '<button class="btn btn--xs btn--ghost" data-store-edit="' + s.id + '">Edit</button>' +
        '<button class="btn btn--xs btn--soft" data-store-toggle="' + s.id + '">' + (s.active === false ? 'Activate' : 'Deactivate') + '</button>' +
        '<button class="btn btn--xs btn--danger" data-store-del="' + s.id + '">Delete</button>' +
        '</div></td></tr>';
    });
    return '<div class="mkt__bar"><input type="search" data-filter="stores" placeholder="Search stores" style="flex:1">' +
      '<button class="btn btn--primary btn--sm" data-store-new>Add a store</button></div>' +
      table(['Store', 'Category', 'Cashback', 'Offers', 'Status', ''], rows, 'No stores yet.');
  };

  views.offers = function () {
    var rows = O.allIncludingInactive().map(function (o) {
      var st = O.store(o.storeId);
      return '<tr><td><strong>' + UI.esc(o.title) + '</strong>' +
        (o.code ? '<div class="small mono muted">' + UI.esc(o.code) + '</div>' : '') + '</td>' +
        '<td class="muted">' + UI.esc(st ? st.name : '—') + '</td>' +
        '<td>' + (o.kind === 'coupon' ? '<span class="badge badge--info">Coupon</span>' : '<span class="badge badge--grey">Deal</span>') + '</td>' +
        '<td class="num">' + UI.cashbackLabel(o) + '</td>' +
        '<td class="num">' + o.expiresInDays + 'd</td>' +
        '<td>' + UI.statusBadge(o.active === false ? 'disabled' : 'active') + '</td>' +
        '<td><div class="row" style="gap:6px">' +
        '<button class="btn btn--xs btn--ghost" data-offer-edit="' + o.id + '">Edit</button>' +
        '<button class="btn btn--xs btn--soft" data-offer-toggle="' + o.id + '">' + (o.active === false ? 'Activate' : 'Deactivate') + '</button>' +
        '<button class="btn btn--xs btn--danger" data-offer-del="' + o.id + '">Delete</button>' +
        '</div></td></tr>';
    });
    return '<div class="mkt__bar"><input type="search" data-filter="offers" placeholder="Search offers" style="flex:1">' +
      '<button class="btn btn--primary btn--sm" data-offer-new>Add an offer</button></div>' +
      table(['Offer', 'Store', 'Type', 'Cashback', 'Expires', 'Status', ''], rows, 'No offers yet.');
  };

  views.transactions = function () {
    var rows = CB.all().map(function (t) {
      var st = CB.describe(t), u = S.find('users', t.userId);
      return '<tr><td class="mono small">' + t.id + '</td>' +
        '<td>' + UI.esc(u ? u.name : '—') + '</td>' +
        '<td>' + UI.esc(st.name) + '</td>' +
        '<td class="muted">' + UI.date(t.createdAt) + '</td>' +
        '<td class="num"><input type="number" min="0" step="1" data-txn-amt="' + t.id + '" value="' + (t.amount || '') + '" placeholder="Unknown" aria-label="Order value for ' + UI.esc(st.name) + '" style="width:92px; height:32px; font-size:.84rem; text-align:right"></td>' +
        '<td class="num"><strong>' + UI.money(t.cashback) + '</strong></td>' +
        '<td>' + statusSelect('txn', t.id, ['clicked', 'tracked', 'pending', 'confirmed', 'cancelled', 'rejected'], t.status) + '</td></tr>';
    });
    return '<div class="mkt__bar"><input type="search" data-filter="transactions" placeholder="Search by user, store or reference" style="flex:1"></div>' +
      '<div class="note" style="margin-bottom:16px">The order value is not known until you enter it here (there is no live merchant network reporting it yet) — a flat-₹ offer\u2019s cashback does not need it. Changing a status sends the user a notification and moves the money in or out of their confirmed balance.</div>' +
      table(['Reference', 'User', 'Store', 'Date', 'Order value', 'Cashback', 'Status'], rows, 'No transactions yet.');
  };

  views.rewards = function () {
    var rows = RW.all().map(function (r) {
      var u = S.find('users', r.userId);
      return '<tr><td class="mono small">' + r.ref + '</td>' +
        '<td>' + UI.esc(u ? u.name : '—') + '</td>' +
        '<td class="muted">' + UI.date(r.createdAt) + '</td>' +
        '<td>' + UI.esc(r.method) + '</td>' +
        '<td class="num"><strong>' + UI.money(r.amount) + '</strong></td>' +
        '<td>' + statusSelect('rdm', r.id, ['requested', 'processing', 'completed', 'rejected'], r.status) + '</td></tr>';
    });
    return '<div class="note" style="margin-bottom:16px">Demo mode — marking a redemption completed does not transfer money. In production this is where the payout API result would be recorded.</div>' +
      table(['Reference', 'User', 'Requested', 'Method', 'Amount', 'Status'], rows, 'No redemptions yet.');
  };

  views.applications = function () {
    var rows = AP.all().map(function (a) {
      var u = S.find('users', a.userId), card = C.byId(a.cardId);
      return '<tr><td class="mono small">' + a.id + '</td>' +
        '<td>' + UI.esc(u ? u.name : '—') + '</td>' +
        '<td>' + UI.esc(card ? card.name : '—') + (C.rewardFor(card) ? '<div class="small muted">Reward ' + UI.money(C.rewardFor(card)) + ' when approved</div>' : '') + '</td>' +
        '<td class="muted">' + UI.date(a.createdAt) + '</td>' +
        '<td>' + statusSelect('app', a.id, ['applied', 'under-review', 'documents', 'approved', 'rejected', 'completed'], a.status) + '</td>' +
        '<td><button class="btn btn--xs btn--ghost" data-app-note="' + a.id + '">Add note</button></td></tr>';
    });
    return table(['Reference', 'User', 'Card', 'Applied', 'Status', ''], rows, 'No applications yet.');
  };

  views.referrals = function () {
    var rows = RF.all().map(function (r) {
      var u = S.find('users', r.userId);
      return '<tr><td>' + UI.esc(u ? u.name : '—') + '</td>' +
        '<td>' + UI.esc(r.name) + '</td>' +
        '<td class="muted">' + UI.date(r.createdAt) + '</td>' +
        '<td class="num">' + (r.reward ? UI.money(r.reward) : '—') + '</td>' +
        '<td>' + statusSelect('ref', r.id, ['pending', 'successful', 'rejected'], r.status) + '</td></tr>';
    });
    return table(['Referrer', 'Friend', 'Joined', 'Reward', 'Status'], rows, 'No referrals yet.');
  };

  views.support = function () {
    var rows = SP.all().map(function (t) {
      return '<tr><td class="mono small">' + t.id + '</td>' +
        '<td><strong>' + UI.esc(t.name) + '</strong><div class="small muted">' + UI.esc(t.email) + '</div></td>' +
        '<td>' + UI.esc(t.category) + '</td>' +
        '<td class="muted" style="max-width:320px">' + UI.esc(t.message) + '</td>' +
        '<td class="muted">' + UI.date(t.createdAt) + '</td>' +
        '<td>' + statusSelect('tkt', t.id, ['open', 'processing', 'resolved'], t.status) + '</td></tr>';
    });
    return table(['Reference', 'From', 'Category', 'Message', 'Received', 'Status'], rows, 'No support tickets.');
  };

  /* ---------------- editors ---------------- */
  function field(id, label, value, type) {
    return '<div class="field"><label for="' + id + '">' + label + '</label>' +
      '<input id="' + id + '" type="' + (type || 'text') + '" value="' + UI.esc(value == null ? '' : value) + '"></div>';
  }

  /* A cashback rate: a number plus a %/₹ unit picker, for a store or an offer. */
  function cashbackField(id, label, value, cashbackType) {
    var flat = cashbackType === 'flat';
    return '<div class="field"><label for="' + id + '">' + label + '</label><div class="row" style="gap:6px">' +
      '<input id="' + id + '" type="number" min="0" step="' + (flat ? '1' : '0.1') + '" value="' + UI.esc(value == null ? '' : value) + '" style="flex:1">' +
      '<select id="' + id + '-unit" style="width:auto" onchange="var n=this.previousElementSibling; n.step = this.value===\'flat\' ? \'1\' : \'0.1\';">' +
      '<option value="percent"' + (flat ? '' : ' selected') + '>%</option>' +
      '<option value="flat"' + (flat ? ' selected' : '') + '>\u20B9 flat</option>' +
      '</select></div></div>';
  }

  function cardEditor(card) {
    var isNew = !card;
    card = card || { name: '', bank: 'hdfc', annualFee: 0, joiningFee: 0, rewardRate: 1, cashback: 0, minIncome: 300000, art: 'cashback', type: ['cashback'], rating: 4, perks: [] };
    UI.modal({
      title: isNew ? 'Add a card' : 'Edit ' + card.name,
      wide: true,
      body: '<div class="form-grid">' +
        field('c-name', 'Card name', card.name) +
        '<div class="field"><label for="c-bank">Bank</label><select id="c-bank">' +
        C.banks().map(function (b) {
          return '<option value="' + b.id + '"' + (b.id === card.bank ? ' selected' : '') + '>' + b.name + '</option>';
        }).join('') + '</select></div>' +
        field('c-af', 'Annual fee (₹)', card.annualFee, 'number') +
        field('c-jf', 'Joining fee (₹)', card.joiningFee, 'number') +
        field('c-rr', 'Base reward rate (%)', card.rewardRate, 'number') +
        field('c-cb', 'Top cashback rate (%)', card.cashback, 'number') +
        field('c-inc', 'Minimum annual income (₹)', card.minIncome, 'number') +
        field('c-rating', 'Rating out of 5', card.rating, 'number') +
        '<div class="field"><label for="c-art">Card artwork</label><select id="c-art">' +
        ['cashback', 'rewards', 'travel', 'premium', 'fuel', 'shopping', 'dining'].map(function (a) {
          return '<option' + (a === card.art ? ' selected' : '') + '>' + a + '</option>';
        }).join('') + '</select></div>' +
        field('c-type', 'Categories (comma separated)', card.type.join(', ')) +
        '</div>' +
        '<div class="field" style="margin-top:16px">' + '<label for="c-perks">Headline perks (comma separated)</label>' +
        '<input id="c-perks" type="text" value="' + UI.esc(card.perks.join(', ')) + '"></div>' +
        '<div class="form-grid" style="margin-top:16px">' +
        field('c-lounge', 'Lounge access', card.lounge || 'Not included') +
        field('c-welcome', 'Welcome benefit', card.welcome || 'No welcome bonus') +
        '</div>',
      foot: '<button class="btn btn--ghost" data-x>Cancel</button>' +
            '<button class="btn btn--primary" data-save>' + (isNew ? 'Add card' : 'Save changes') + '</button>',
      onMount: function (m) {
        m.querySelector('[data-save]').onclick = function () {
          var name = m.querySelector('#c-name').value.trim();
          if (!name) return UI.toast('The card needs a name', 'error');
          var patch = {
            name: name, bank: m.querySelector('#c-bank').value,
            annualFee: Number(m.querySelector('#c-af').value) || 0,
            joiningFee: Number(m.querySelector('#c-jf').value) || 0,
            rewardRate: Number(m.querySelector('#c-rr').value) || 0,
            cashback: Number(m.querySelector('#c-cb').value) || 0,
            minIncome: Number(m.querySelector('#c-inc').value) || 300000,
            rating: Number(m.querySelector('#c-rating').value) || 4,
            art: m.querySelector('#c-art').value,
            type: m.querySelector('#c-type').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
            perks: m.querySelector('#c-perks').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
            lounge: m.querySelector('#c-lounge').value,
            welcome: m.querySelector('#c-welcome').value
          };
          if (isNew) C.create(patch); else C.update(card.id, patch);
          UI.closeModal();
          UI.toast(isNew ? 'Card added' : 'Card updated');
          w.CC.Router.refresh();
        };
      }
    });
  }

  /* A free-text notes field (campaign name, dates, payout terms…) that always previews as a bullet list,
     one bullet per non-empty line, for a store or an offer. Internal: not shown to shoppers. */
  function campaignField(id, value) {
    return '<div class="field" style="margin-top:14px"><label for="' + id + '">Campaign details</label>' +
      '<textarea id="' + id + '" rows="4" placeholder="One point per line — campaign name, dates, payout terms, network notes…">' + UI.esc(value || '') + '</textarea>' +
      '<ul id="' + id + '-preview" class="benefit-list" style="margin-top:8px"></ul>' +
      '<span class="hint">Internal notes for staff only — not shown to shoppers. Each line becomes a bullet point.</span></div>';
  }
  function bindCampaignPreview(m, id) {
    var ta = m.querySelector('#' + id), preview = m.querySelector('#' + id + '-preview');
    function render() {
      var lines = ta.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      preview.innerHTML = lines.map(function (l) { return '<li><span class="tick">&check;</span>' + UI.esc(l) + '</li>'; }).join('');
    }
    ta.oninput = render;
    render();
  }

  var LOGO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

  function storeEditor(store) {
    var isNew = !store;
    store = store || { name: '', category: 'Shopping', cashback: 3, color: '#0e5c3c', popular: false, logoUrl: '' };
    var canTrack = allow('trackers');
    UI.modal({
      title: isNew ? 'Add a store' : 'Edit ' + store.name,
      body: '<div class="form-grid" style="margin-bottom:14px">' +
        (isNew
          ? '<div class="field"><label>Store ID</label><input value="Generated from the name when you save" disabled><span class="hint">Used to key this store’s affiliate link and offers. Cannot be changed after it is created.</span></div>'
          : '<div class="field"><label for="s-id">Store ID</label><input id="s-id" value="' + UI.esc(store.id) + '" readonly onfocus="this.select()"><span class="hint">Used to key this store’s affiliate link and offers (for example in <code>AFFILIATE_LINKS</code> in <code>js/config.js</code>). Cannot be changed.</span></div>') +
        '<div class="field"><label for="s-cat">Category</label><select id="s-cat">' +
        w.CC.DATA.categories.map(function (c) {
          return '<option' + (c === store.category ? ' selected' : '') + '>' + c + '</option>';
        }).join('') + '</select></div></div>' +
        '<div class="form-grid">' +
        field('s-name', 'Store name', store.name) +
        cashbackField('s-cb', 'Cashback rate', store.cashback, store.cashbackType) +
        field('s-color', 'Brand colour', store.color, 'color') +
        '</div>' +
        '<div class="field" style="margin-top:14px"><label for="s-logo">Brand logo</label>' +
        (store.logoUrl ? '<img src="' + UI.esc(store.logoUrl) + '" alt="" style="width:56px; height:56px; object-fit:contain; border-radius:10px; border:1px solid var(--line); background:#fff; display:block; margin-bottom:8px">' : '') +
        '<input id="s-logo" type="file" accept="image/jpeg,image/png,image/webp">' +
        (store.logoUrl ? '<label class="check" style="margin-top:8px"><input type="checkbox" id="s-logo-rm"> Remove the current logo</label>' : '') +
        '<span class="hint">Shown instead of the site icon wherever this store’s logo appears. Square works best, up to 2 MB (JPG, PNG or WebP).</span>' +
        '<p id="s-logo-err" style="color:var(--danger); font-size:.88rem; display:none; margin-top:6px"></p></div>' +
        '<div class="field" style="margin-top:14px"><label for="s-link">Affiliate / tracker link</label>' +
        '<input id="s-link" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://… (where a shopper is sent)"' +
        (canTrack ? '' : ' disabled title="You do not have the Tracker links permission"') +
        ' value="' + UI.esc(isNew ? '' : trackerLink('store', store.id)) + '">' +
        '<span class="hint">Where a shopper is sent when they tap “Go to the store” or activate cashback. Use <code>{click}</code> where the affiliate network wants its tracking reference. Leave blank to use the store’s plain site. Same link as Admin → Catalogue → Tracker links.</span></div>' +
        campaignField('s-campaign', store.campaignDetails) +
        '<label class="check" style="margin-top:16px"><input type="checkbox" id="s-pop"' + (store.popular ? ' checked' : '') + '> Show in popular stores</label>',
      foot: '<button class="btn btn--ghost" data-x>Cancel</button>' +
            '<button class="btn btn--primary" data-save>' + (isNew ? 'Add store' : 'Save changes') + '</button>',
      onMount: function (m) {
        bindCampaignPreview(m, 's-campaign');
        m.querySelector('[data-save]').onclick = function () {
          var name = m.querySelector('#s-name').value.trim();
          if (!name) return UI.toast('The store needs a name', 'error');
          var link = m.querySelector('#s-link').value.trim();
          if (link && !/^https?:\/\/[^\s]+$/i.test(link)) return UI.toast('The affiliate link must start with https://', 'error');
          var logoErr = m.querySelector('#s-logo-err');
          logoErr.style.display = 'none';
          function badLogo(msg) { logoErr.textContent = msg; logoErr.style.display = 'block'; }
          var logoFile = m.querySelector('#s-logo').files[0];
          if (logoFile) {
            if (!LOGO_TYPES[logoFile.type]) return badLogo('The logo must be a JPG, PNG or WebP.');
            if (logoFile.size > 2097152) return badLogo('The logo must be 2 MB or smaller.');
          }
          var rmLogo = m.querySelector('#s-logo-rm');
          var patch = {
            name: name, category: m.querySelector('#s-cat').value,
            cashback: Number(m.querySelector('#s-cb').value) || 0,
            cashbackType: m.querySelector('#s-cb-unit').value,
            color: m.querySelector('#s-color').value,
            campaignDetails: m.querySelector('#s-campaign').value.trim(),
            popular: m.querySelector('#s-pop').checked
          };
          if (!logoFile && rmLogo && rmLogo.checked) patch.logoUrl = '';
          var btn = this; btn.disabled = true;

          function finish() {
            var row = isNew ? O.createStore(patch) : O.updateStore(store.id, patch);
            var T = w.CC.Trackers;
            (canTrack && T ? T.save('store', row.id, link, '') : Promise.resolve({ ok: true })).then(function (res) {
              btn.disabled = false;
              if (!res.ok) return UI.toast(res.error, 'error');
              UI.closeModal();
              UI.toast(isNew ? 'Store added' : 'Store updated');
              w.CC.Router.refresh();
            });
          }

          if (!logoFile) return finish();

          var sbClient = Auth && Auth.client;
          if (!sbClient) {
            // demo mode: no live Supabase storage to upload to, so keep the picture as a local data URL
            var reader = new FileReader();
            reader.onload = function () { patch.logoUrl = String(reader.result); finish(); };
            reader.onerror = function () { btn.disabled = false; badLogo('Could not read that picture.'); };
            reader.readAsDataURL(logoFile);
            return;
          }
          var path = (isNew ? 'new-' + Math.random().toString(16).slice(2, 10) : store.id) + '-' + Date.now().toString(16) + '.' + LOGO_TYPES[logoFile.type];
          sbClient.storage.from('store-logos').upload(path, logoFile, { contentType: logoFile.type, upsert: false }).then(function (u) {
            if (u.error) throw u.error;
            patch.logoUrl = w.CC_CONFIG.SUPABASE_URL + '/storage/v1/object/public/store-logos/' + path;
            finish();
          }).catch(function (e) {
            btn.disabled = false;
            badLogo(/Bucket not found/i.test(e.message || '') ? 'Not set up yet. Run supabase/17_store_logos.sql in Supabase.' : (e.message || 'Could not upload the logo.'));
          });
        };
      }
    });
  }

  function offerEditor(offer) {
    var isNew = !offer;
    offer = offer || { title: '', storeId: O.stores()[0].id, kind: 'deal', code: '', cashback: 3, expiresInDays: 30, terms: '', url: '' };
    UI.modal({
      title: isNew ? 'Add an offer' : 'Edit offer',
      wide: true,
      body: '<div class="field" style="margin-bottom:16px"><label for="o-title">Offer title</label>' +
        '<input id="o-title" type="text" value="' + UI.esc(offer.title) + '" placeholder="What the customer gets"></div>' +
        '<div class="form-grid">' +
        '<div class="field"><label for="o-store">Store</label><select id="o-store">' +
        O.stores().map(function (s) {
          return '<option value="' + s.id + '"' + (s.id === offer.storeId ? ' selected' : '') + '>' + UI.esc(s.name) + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field"><label for="o-kind">Type</label><select id="o-kind">' +
        '<option value="deal"' + (offer.kind === 'deal' ? ' selected' : '') + '>Cashback deal</option>' +
        '<option value="coupon"' + (offer.kind === 'coupon' ? ' selected' : '') + '>Coupon code</option></select></div>' +
        field('o-code', 'Coupon code (leave blank for deals)', offer.code) +
        cashbackField('o-cb', 'Cashback rate', offer.cashback, offer.cashbackType) +
        field('o-exp', 'Expires in (days)', offer.expiresInDays, 'number') +
        field('o-url', 'Retailer URL', offer.url, 'url') +
        '</div>' +
        '<div class="field" style="margin-top:16px"><label for="o-terms">Terms</label>' +
        '<textarea id="o-terms">' + UI.esc(offer.terms) + '</textarea></div>' +
        campaignField('o-campaign', offer.campaignDetails) +
        '<div class="row row--wrap" style="margin-top:14px; gap:18px">' +
        '<label class="check"><input type="checkbox" id="o-feat"' + (offer.featured ? ' checked' : '') + '> Feature it</label>' +
        '<label class="check"><input type="checkbox" id="o-trend"' + (offer.trending ? ' checked' : '') + '> Mark trending</label>' +
        '<label class="check"><input type="checkbox" id="o-flash"' + (offer.flash ? ' checked' : '') + '> Flash deal</label></div>',
      foot: '<button class="btn btn--ghost" data-x>Cancel</button>' +
            '<button class="btn btn--primary" data-save>' + (isNew ? 'Add offer' : 'Save changes') + '</button>',
      onMount: function (m) {
        bindCampaignPreview(m, 'o-campaign');
        m.querySelector('[data-save]').onclick = function () {
          var title = m.querySelector('#o-title').value.trim();
          if (!title) return UI.toast('The offer needs a title', 'error');
          var patch = {
            title: title, storeId: m.querySelector('#o-store').value,
            kind: m.querySelector('#o-kind').value, code: m.querySelector('#o-code').value.trim(),
            cashback: Number(m.querySelector('#o-cb').value) || 0,
            cashbackType: m.querySelector('#o-cb-unit').value,
            expiresInDays: Number(m.querySelector('#o-exp').value) || 30,
            url: m.querySelector('#o-url').value.trim(),
            terms: m.querySelector('#o-terms').value.trim() || 'Standard cashback terms apply.',
            campaignDetails: m.querySelector('#o-campaign').value.trim(),
            featured: m.querySelector('#o-feat').checked,
            trending: m.querySelector('#o-trend').checked,
            flash: m.querySelector('#o-flash').checked
          };
          if (isNew) O.create(patch); else O.update(offer.id, patch);
          UI.closeModal();
          UI.toast(isNew ? 'Offer added' : 'Offer updated');
          w.CC.Router.refresh();
        };
      }
    });
  }

  /* ---------------- page ---------------- */
  /* The admin menu: boxes of related tools, each with an icon and a count of what is waiting. */
  var GROUPS = [
    ['Daily work', ['overview', 'approvals', 'transactions', 'rewards', 'applications', 'referrals', 'support']],
    ['Members and messages', ['users', 'announce', 'claims', 'reports']],
    ['Catalogue', ['cards', 'stores', 'offers', 'banners', 'popup', 'trackers']],
    ['Share & Earn', ['market', 'mk-sharing', 'mk-disputes', 'mk-kyc', 'mk-fees', 'mk-payouts', 'mk-reports']],
    ['Staff', ['activity', 'staff']]
  ];
  var ICON = { overview: '\u25A6', approvals: '\u2713', transactions: '\u21C4', rewards: '\u2605', applications: '\u25A4', referrals: '\u2726', support: '?',
    banners: '▤', popup: '◉', claims: '⚑', reports: '⚐', trackers: '\u21AA', users: '\u263A', announce: '\u2709', cards: '\u25AD', stores: '\u25A3', offers: '%', market: '\u21CC', 'mk-disputes': '!', 'mk-kyc': '\u25C9',
    staff: '⚒','mk-sharing': '%', 'mk-fees': '\u20B9', 'mk-payouts': '\u2197', 'mk-reports': '\u2191', activity: '\u2630' };
  /* main admins see every section; a member with staff permissions sees only the sections they were given */
  function allow(k) { return Auth.isAdmin() || !!(w.CC.Staff && w.CC.Staff.can(k)); }

  function adminNav(active) {
    var AX = w.CC.AdminPlus, c = AX && AX.counts ? AX.counts() : null, n = {};
    if (c) {
      n.approvals = c.cashback.length + c.redemptions.length + c.referrals.length; n.applications = c.apps.length; n.support = c.tickets.length;
      n['mk-disputes'] = c.disputes.length; n['mk-kyc'] = c.kyc.length; n['mk-payouts'] = c.payouts.length;
    }
    var label = {}; SECTIONS.forEach(function (s) { if (allow(s[0])) label[s[0]] = s[1]; });
    var placed = {}, boxes = GROUPS.map(function (g) {
      var items = g[1].filter(function (k) { return label[k]; });
      items.forEach(function (k) { placed[k] = 1; });
      return [g[0], items];
    });
    var rest = SECTIONS.map(function (s) { return s[0]; }).filter(function (k) { return !placed[k] && allow(k);});
    if (rest.length) boxes.push(['More', rest]);
    return '<nav class="adm-nav" aria-label="Admin">' + boxes.filter(function (b) { return b[1].length; }).map(function (b) {
      return '<section class="adm-box"><h3 class="adm-box__h">' + b[0] + '</h3>' + b[1].map(function (k) {
        return '<a class="adm-tile' + (k === active ? ' is-active' : '') + '" href="/admin/' + k + '"><span class="adm-tile__i" aria-hidden="true">' + (ICON[k] || '\u2022') + '</span>' +
          '<span class="adm-tile__t">' + label[k] + '</span>' + (n[k] ? '<span class="adm-tile__n">' + n[k] + '</span>' : '') + '</a>';
      }).join('') + '</section>';
    }).join('') + '</nav>';
  }

  var merged = false;
  w.CC.Pages.admin = function (params) {
    if (!Auth.require()) return false;
    if (!Auth.isAdmin() && !(w.CC.Staff && w.CC.Staff.isStaff())) { UI.toast('That area is for Card Crest staff', 'error'); w.CC.Router.go('/dashboard'); return false; }
    /* extra staff tools plug in here: Reward approvals, announcements, activity log, then the Share & Earn sections */
    if (!merged) {
      merged = true;
      [w.CC.AdminPlus, w.CC.MarketAdmin, w.CC.TrackerAdmin, w.CC.AdminApp, w.CC.StaffAdmin].filter(Boolean).forEach(function (ext) {
        var at = 1;
        ext.sections.forEach(function (s) {
          if (SECTIONS.some(function (x) { return x[0] === s[0]; })) return;
          if (ext.first) SECTIONS.splice(at++, 0, s); else SECTIONS.push(s);
        });
        Object.keys(ext.views).forEach(function (k) {
          var prev = views[k], fn = ext.views[k];
          views[k] = prev && fn.length ? function () { return fn(prev); } : fn;      // a view that takes an argument wraps the one it replaces
        });
      });
    }
    var section = params.section || 'overview';
    if (!views[section] || !allow(section)) section = Auth.isAdmin() ? 'overview' : (w.CC.Staff.sections()[0] || 'overview');
    if (!views[section]) section = 'overview';
    var label = (SECTIONS.filter(function (s) { return s[0] === section; })[0] || SECTIONS[0])[1];

    var html = '<div class="wrap section--tight">' +
      '<div class="admin-hd"><div><h1 class="h2">Card Crest operations</h1>' +
      '<p>Everything users see is managed from here. Changes take effect immediately.</p></div>' +
      '<a class="btn btn--soft btn--sm" href="/dashboard">Back to the app</a></div>' +
      '<div class="admin">' + adminNav(section) +
      '<div><h2 class="h2" style="margin-bottom:18px">' + label + '</h2><div id="admBody">' + views[section]() + '</div></div>' +
      '</div></div>';

    return {
      title: 'Admin · ' + label + ' | Card Crest',
      html: html,
      mount: function (root) {
        /* search filters over the rendered table */
        var search = root.querySelector('[data-filter]');
        if (search) {
          search.addEventListener('input', UI.debounce(function () {
            var q = search.value.toLowerCase();
            root.querySelectorAll('tbody tr').forEach(function (tr) {
              tr.style.display = tr.textContent.toLowerCase().indexOf(q) > -1 ? '' : 'none';
            });
          }, 180));
        }

        [w.CC.AdminPlus, w.CC.MarketAdmin, w.CC.TrackerAdmin, w.CC.AdminApp, w.CC.StaffAdmin].forEach(function (ext) { if (ext) ext.bind(root); });

        /* status selects */
        root.querySelectorAll('[data-txn]').forEach(function (sel) {
          sel.onchange = function () {
            CB.setStatus(sel.dataset.txn, sel.value, true);
            UI.toast('Transaction marked ' + sel.value);
          };
        });
        root.querySelectorAll('[data-txn-amt]').forEach(function (inp) {
          inp.onchange = function () {
            CB.setAmount(inp.dataset.txnAmt, inp.value);
            UI.toast('Order value saved');
            w.CC.Router.refresh();
          };
        });
        root.querySelectorAll('[data-app]').forEach(function (sel) {
          sel.onchange = function () {
            AP.setStatus(sel.dataset.app, sel.value);
            UI.toast('Application marked ' + sel.value.replace('-', ' '));
          };
        });
        root.querySelectorAll('[data-rdm]').forEach(function (sel) {
          sel.onchange = function () {
            RW.setStatus(sel.dataset.rdm, sel.value);
            UI.toast('Redemption marked ' + sel.value);
          };
        });
        root.querySelectorAll('[data-ref]').forEach(function (sel) {
          sel.onchange = function () {
            RF.setStatus(sel.dataset.ref, sel.value);
            UI.toast('Referral marked ' + sel.value);
            w.CC.Router.refresh();
          };
        });
        root.querySelectorAll('[data-tkt]').forEach(function (sel) {
          sel.onchange = function () {
            SP.setStatus(sel.dataset.tkt, sel.value);
            UI.toast('Ticket marked ' + sel.value);
          };
        });

        /* users */
        root.querySelectorAll('[data-user-toggle]').forEach(function (b) {
          b.onclick = function () {
            var u = S.find('users', b.dataset.userToggle);
            S.update('users', u.id, { active: !u.active });
            UI.toast(u.active ? 'Account disabled' : 'Account enabled');
            w.CC.Router.refresh();
          };
        });
        root.querySelectorAll('[data-user-view]').forEach(function (b) {
          b.onclick = function () {
            var u = S.find('users', b.dataset.userView);
            var t = CB.totals(u.id);
            UI.modal({
              title: u.name,
              body: '<div class="grid g-2" style="margin-bottom:18px">' +
                '<div><span class="fact__k">Email</span><span class="fact__v" style="font-size:.85rem">' + UI.esc(u.email) + '</span></div>' +
                '<div><span class="fact__k">Mobile</span><span class="fact__v" style="font-size:.85rem">' + UI.esc(u.mobile || '—') + '</span></div>' +
                '<div><span class="fact__k">City</span><span class="fact__v" style="font-size:.85rem">' + UI.esc(u.city || '—') + '</span></div>' +
                '<div><span class="fact__k">Employment</span><span class="fact__v" style="font-size:.85rem">' + UI.esc(u.employment || '—') + '</span></div>' +
                '<div><span class="fact__k">Joined</span><span class="fact__v" style="font-size:.85rem">' + UI.date(u.joined) + '</span></div>' +
                '<div><span class="fact__k">Status</span><span class="fact__v" style="font-size:.85rem">' + (u.active ? 'Active' : 'Disabled') + '</span></div>' +
                '</div>' +
                '<div class="grid g-3">' +
                '<div class="stat"><span class="stat__k">Confirmed</span><span class="stat__v" style="font-size:1.2rem">' + UI.money(t.confirmed) + '</span></div>' +
                '<div class="stat"><span class="stat__k">Pending</span><span class="stat__v" style="font-size:1.2rem">' + UI.money(t.pending) + '</span></div>' +
                '<div class="stat"><span class="stat__k">Referrals</span><span class="stat__v" style="font-size:1.2rem">' + UI.money(t.referral) + '</span></div>' +
                '</div>' +
                '<p class="small muted" style="margin-top:16px">' + CB.forUser(u.id).length + ' transactions &middot; ' +
                AP.forUser(u.id).length + ' applications &middot; ' + RF.forUser(u.id).length + ' referrals</p>',
              foot: '<button class="btn btn--primary" data-x>Close</button>'
            });
          };
        });

        /* cards */
        var nc = root.querySelector('[data-card-new]');
        if (nc) nc.onclick = function () { cardEditor(null); };
        root.querySelectorAll('[data-card-edit]').forEach(function (b) {
          b.onclick = function () { cardEditor(C.byId(b.dataset.cardEdit)); };
        });
        root.querySelectorAll('[data-card-save]').forEach(function (b) {
          b.onclick = function () {
            var id = b.dataset.cardSave, tr = b.closest('tr'), T = w.CC.Trackers;
            var off = tr.querySelector('[data-card-offer]').value, link = tr.querySelector('[data-card-link]').value.trim();
            var pct = Number(off);
            if (off === '' || !(pct >= 0 && pct <= 100)) return UI.toast('Offer percentage must be between 0 and 100', 'error');
            if (link && !/^https?:\/\/[^\s]+$/i.test(link)) return UI.toast('The backlink must start with https://', 'error');
            b.disabled = true;
            (T && allow('trackers') ? T.save('card', id, link, '') : Promise.resolve({ ok: true })).then(function (res) {
              b.disabled = false;
              if (!res.ok) return UI.toast(res.error, 'error');
              C.update(id, { cashback: pct });
              UI.toast('Card saved');
            });
          };
        });
        root.querySelectorAll('[data-card-link]').forEach(function (i) {
          i.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); i.closest('tr').querySelector('[data-card-save]').click(); } };
        });
        root.querySelectorAll('[data-card-toggle]').forEach(function (b) {
          b.onclick = function () {
            var c = C.byId(b.dataset.cardToggle);
            C.update(c.id, { active: c.active === false });
            UI.toast('Card ' + (c.active === false ? 'activated' : 'deactivated'));
            w.CC.Router.refresh();
          };
        });
        root.querySelectorAll('[data-card-del]').forEach(function (b) {
          b.onclick = function () {
            var c = C.byId(b.dataset.cardDel);
            UI.confirm('Delete ' + c.name + '?', 'It disappears from the marketplace, comparisons and recommendations.',
              'Delete card', function () {
                C.remove(c.id); UI.toast('Card deleted'); w.CC.Router.refresh();
              }, true);
          };
        });

        /* stores */
        var ns = root.querySelector('[data-store-new]');
        if (ns) ns.onclick = function () { storeEditor(null); };
        root.querySelectorAll('[data-store-edit]').forEach(function (b) {
          b.onclick = function () { storeEditor(O.store(b.dataset.storeEdit)); };
        });
        root.querySelectorAll('[data-store-toggle]').forEach(function (b) {
          b.onclick = function () {
            var s = O.store(b.dataset.storeToggle);
            O.updateStore(s.id, { active: s.active === false });
            UI.toast('Store ' + (s.active === false ? 'activated' : 'deactivated'));
            w.CC.Router.refresh();
          };
        });
        root.querySelectorAll('[data-store-del]').forEach(function (b) {
          b.onclick = function () {
            var s = O.store(b.dataset.storeDel);
            UI.confirm('Delete ' + s.name + '?', 'Its offers stay in the database but will no longer have a store page.',
              'Delete store', function () {
                O.removeStore(s.id); UI.toast('Store deleted'); w.CC.Router.refresh();
              }, true);
          };
        });

        /* offers */
        var no = root.querySelector('[data-offer-new]');
        if (no) no.onclick = function () { offerEditor(null); };
        root.querySelectorAll('[data-offer-edit]').forEach(function (b) {
          b.onclick = function () { offerEditor(O.byId(b.dataset.offerEdit)); };
        });
        root.querySelectorAll('[data-offer-toggle]').forEach(function (b) {
          b.onclick = function () {
            var o = O.byId(b.dataset.offerToggle);
            O.update(o.id, { active: o.active === false });
            UI.toast('Offer ' + (o.active === false ? 'activated' : 'deactivated'));
            w.CC.Router.refresh();
          };
        });
        root.querySelectorAll('[data-offer-del]').forEach(function (b) {
          b.onclick = function () {
            var o = O.byId(b.dataset.offerDel);
            UI.confirm('Delete this offer?', UI.esc(o.title) + ' will be removed from the marketplace.',
              'Delete offer', function () {
                O.remove(o.id); UI.toast('Offer deleted'); w.CC.Router.refresh();
              }, true);
          };
        });

        /* application notes */
        root.querySelectorAll('[data-app-note]').forEach(function (b) {
          b.onclick = function () {
            UI.modal({
              title: 'Add a note',
              body: '<div class="field"><label for="a-note">Note for the customer</label>' +
                '<textarea id="a-note" placeholder="What the bank has asked for, or what happens next"></textarea></div>',
              foot: '<button class="btn btn--ghost" data-x>Cancel</button><button class="btn btn--primary" data-add>Add note</button>',
              onMount: function (m) {
                m.querySelector('[data-add]').onclick = function () {
                  var txt = m.querySelector('#a-note').value.trim();
                  if (!txt) return UI.toast('Write something first', 'error');
                  var a = AP.byId(b.dataset.appNote);
                  AP.setStatus(a.id, a.status, txt);
                  UI.closeModal();
                  UI.toast('Note added');
                };
              }
            });
          };
        });
      }
    };
  };
})(window, document);
