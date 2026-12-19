/* ============================================================
   Card Crest — pages/adminApp.js
   Admin sections shared with the Android app's admin: Banners (home slideshow), Popup (shown when the app opens),
   Missing cashback claims, User reports. Both admins read and write the same Supabase tables, so a change in one shows in the other.
   Tables: home_banners (+ storage bucket "banners"), app_popup (+ storage bucket "popups"), cashback_claims, user_reports.
   Needs Supabase (not available in demo mode).
   ============================================================ */
(function (w, d) {
  'use strict';
  var UI = w.CC.UI, S = w.CC.Store, esc = UI.esc;
  var AA = { sections: [['banners', 'Banners'], ['popup', 'Popup'], ['claims', 'Cashback claims'], ['reports', 'User reports']], views: {} };

  var PAGES = [['coupons', 'All coupons'], ['offers', 'All stores'], ['apply-earn', 'Apply & Earn'], ['cards', 'Cards'], ['referrals', 'Refer & Earn'], ['earn', 'Share & Earn'],
    ['lounge', 'Lounge Access'], ['movies', 'Movie Offers'], ['compare', 'Compare cards'], ['leaderboard', 'Top savers'], ['rewards', 'Rewards']];
  var TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  // Where a banner can show in the app (supabase/20_banner_sections.sql): the top slideshow, or the Flash deals row.
  var SECTIONS = [['home', 'Home slideshow'], ['flash', 'Flash deals row']];

  function sb() { return w.CC.Auth && w.CC.Auth.client; }
  function who(id) { var u = S.find('users', id); return u ? u.name : String(id || '').slice(0, 8); }
  function shell(id, note) {
    return '<div data-aa="' + id + '"><div class="note" style="margin-bottom:16px">' + note + '</div>' +
      (sb() ? '<p class="muted" data-aa-body>Loading…</p>' : '<div class="note note--warn">This section needs the live Supabase connection, so it is not available in demo mode.</div>') + '</div>';
  }
  function missing(err, file) {
    return /does not exist|schema cache|relation|Bucket not found/i.test(err.message || '') ? 'Not set up yet. Run ' + file + ' in the Supabase SQL Editor.' : err.message;
  }
  function table(head, rows, empty) {
    return '<div class="panel panel--flush"><div class="tbl-wrap"><table class="tbl"><thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (rows.length ? rows.join('') : '<tr><td colspan="' + head.length + '" class="muted" style="padding:40px; text-align:center">' + empty + '</td></tr>') + '</tbody></table></div></div>';
  }
  function opts(list, cur) { return list.map(function (o) { return '<option value="' + o + '"' + (o === cur ? ' selected' : '') + '>' + o.charAt(0).toUpperCase() + o.slice(1) + '</option>'; }).join(''); }
  function intro(box) { return box.querySelector('.note').outerHTML; }

  /* ---------------- banners ---------------- */
  AA.views.banners = function () {
    return shell('banners', 'The slideshow at the top of Home in the app, or a card in its "Flash deals & ending soon" row — pick which with "Section". Each banner is a picture and where tapping it goes: a store, a page of the app or a web address. A slideshow picture is wide, about 2.6:1 (for example 1600 × 620px); a Flash deals card is exactly 780 × 588px (a 65:49 ratio) so it isn\'t cropped. Pictures up to 3 MB (JPG, PNG or WebP). The app shows them in this order within their section.');
  };
  function bannerUrl(b) { return w.CC_CONFIG.SUPABASE_URL + '/storage/v1/object/public/banners/' + b.image_path; }
  function linkValue(kind, val) {
    if (kind === 'store') return '<select data-bn-v style="height:36px">' + w.CC.Offers.allStores().slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === val ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select>';
    if (kind === 'page') return '<select data-bn-v style="height:36px">' + PAGES.map(function (p) { return '<option value="' + p[0] + '"' + (p[0] === val ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>';
    if (kind === 'web') return '<input data-bn-v type="url" placeholder="https://…" value="' + esc(val) + '" style="height:36px; min-width:200px">';
    return '';
  }
  function linkField(link) {
    var kind = /^store:/.test(link) ? 'store' : /^page:/.test(link) ? 'page' : /^https?:/.test(link) ? 'web' : 'none';
    var val = kind === 'store' || kind === 'page' ? link.split(':').slice(1).join(':') : link;
    return '<div class="row" data-bn-link style="gap:6px; flex-wrap:nowrap"><select data-bn-kind style="width:auto; height:36px">' +
      [['none', 'No link'], ['store', 'Store'], ['page', 'App page'], ['web', 'Web address']].map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === kind ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select>' +
      '<span data-bn-val>' + linkValue(kind, val) + '</span></div>';
  }
  function readLink(holder) {
    var k = holder.querySelector('[data-bn-kind]').value, v = holder.querySelector('[data-bn-v]');
    v = v ? v.value.trim() : '';
    if (k === 'none') return { ok: true, link: '' };
    if (k === 'web' && !/^https?:\/\/[^\s]+$/i.test(v)) return { ok: false, error: 'The web address must start with https://' };
    return { ok: true, link: k === 'web' ? v : k + ':' + v };
  }
  function sectionField(name, cur) {
    return '<select ' + name + ' style="height:36px">' + SECTIONS.map(function (s) { return '<option value="' + s[0] + '"' + (s[0] === (cur || 'home') ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>';
  }
  function nextSortFor(data, section) {
    var inSection = data.filter(function (b) { return (b.section || 'home') === section; });
    return inSection.length ? Math.max.apply(null, inSection.map(function (b) { return b.sort || 0; })) + 1 : 1;
  }
  function drawBanners(box) {
    sb().from('home_banners').select('*').order('sort', { ascending: true }).order('created_at', { ascending: false }).then(function (r) {
      var body = box.querySelector('[data-aa-body]');
      if (r.error) { body.outerHTML = '<div class="note note--warn">' + esc(missing(r.error, 'supabase/14_home_banners.sql')) + '</div>'; return; }
      var add = '<div class="panel" style="margin-bottom:18px"><h3 class="h3" style="margin-bottom:12px">Add a banner</h3><div class="form-grid">' +
        '<div class="field"><label for="bn-section">Section</label>' + sectionField('id="bn-section"', 'home') + '</div>' +
        '<div class="field"><label for="bn-file">Picture</label><input id="bn-file" type="file" accept="image/jpeg,image/png,image/webp">' +
        '<span class="muted small">Home slideshow: about 1600 × 620px (2.6:1). Flash deals row: exactly 780 × 588px (65:49), so it isn\'t cropped. Up to 3 MB.</span></div>' +
        '<div class="field"><label for="bn-title">Title (optional)</label><input id="bn-title" maxlength="80"></div>' +
        '<div class="field"><label>Where it goes</label><div data-bn-new>' + linkField('') + '</div></div>' +
        '<div class="field"><label for="bn-sort">Order (lower shows first)</label><input id="bn-sort" type="number" value="' + nextSortFor(r.data, 'home') + '"></div>' +
        '</div><div id="bn-flash-extra" class="form-grid" style="margin-top:12px; display:none">' +
        '<div class="field"><label for="bn-badge">Badge text, e.g. "5% cashback" (optional)</label><input id="bn-badge" maxlength="30"></div>' +
        '<div class="field"><label for="bn-hours">Ends in — hours from now (optional)</label><input id="bn-hours" type="number" min="0"></div>' +
        '</div>' +
        '<p class="err" id="bn-err" style="color:var(--danger); font-size:.88rem; display:none"></p><button class="btn btn--primary btn--sm" id="bn-add" style="margin-top:8px">Add banner</button></div>';
      var rows = r.data.map(function (b) {
        // The thumbnail is shaped like the slot this banner actually fills: the wide slideshow (2.6:1), or the
        // Flash deals card (65:49) — so what staff see here matches what shows on Home.
        var thumbH = b.section === 'flash' ? 90 : 46;
        var endsNote = b.expires_at ? (new Date(b.expires_at) > new Date() ? 'ends ' + new Date(b.expires_at).toLocaleString() : 'ended') : 'no timer';
        return '<tr data-bn="' + esc(b.id) + '"><td><img src="' + esc(bannerUrl(b)) + '" alt="" style="width:120px; height:' + thumbH + 'px; object-fit:cover; border-radius:8px"></td>' +
          '<td>' + sectionField('data-bn-section', b.section) + '</td>' +
          '<td><input data-bn-title value="' + esc(b.title) + '" maxlength="80" style="height:36px; min-width:130px"></td><td>' + linkField(b.link) + '</td>' +
          '<td><input data-bn-sort type="number" value="' + (b.sort || 0) + '" style="width:70px; height:36px"></td>' +
          '<td><input data-bn-badge value="' + esc(b.badge || '') + '" maxlength="30" placeholder="Flash badge" style="height:36px; min-width:110px"></td>' +
          '<td><input data-bn-hours type="number" min="0" placeholder="Flash: hrs" style="width:90px; height:36px"><div class="muted small">' + esc(endsNote) + '</div></td>' +
          '<td>' + (b.active ? '<span class="badge badge--ok">Showing</span>' : '<span class="badge badge--grey">Hidden</span>') + '</td>' +
          '<td><div class="row" style="gap:6px; flex-wrap:nowrap"><button class="btn btn--xs btn--primary" data-bn-save>Save</button><button class="btn btn--xs btn--soft" data-bn-toggle>' + (b.active ? 'Hide' : 'Show') + '</button><button class="btn btn--xs btn--danger" data-bn-del>Delete</button></div></td></tr>';
      });
      body.outerHTML = add + table(['Picture', 'Section', 'Title', 'Goes to', 'Order', 'Badge', 'Ends in', 'Status', ''], rows, 'No banners yet.') +
        '<div data-rc style="margin-top:18px"><p class="muted">Loading…</p></div>';
      bindBanners(box, r.data);
      drawRecommended(box);
    });
  }

  /* ---------------- recommended cards (Home's "Recommended for you") ---------------- */
  function nextRecSort(data) { return data.length ? Math.max.apply(null, data.map(function (c) { return c.sort || 0; })) + 1 : 1; }
  function allCatalogCards() {
    return w.CC.Cards.all().concat(w.CC.Cards.partners()).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  function drawRecommended(box) {
    var holder = box.querySelector('[data-rc]');
    sb().from('recommended_cards').select('*').order('sort', { ascending: true }).order('created_at', { ascending: false }).then(function (r) {
      if (r.error) { holder.innerHTML = '<div class="note note--warn">' + esc(missing(r.error, 'supabase/21_recommended_cards.sql')) + '</div>'; return; }
      var cards = allCatalogCards();
      var rows = r.data.map(function (p, i) {
        var card = cards.filter(function (c) { return c.id === p.id; })[0] || w.CC.Cards.byId(p.id);
        var bank = card && w.CC.Cards.bank(card.bank);
        return '<tr data-rc-row="' + esc(p.id) + '"><td>' + (i + 1) + '</td>' +
          '<td>' + esc(card ? card.name : p.id) + '</td><td>' + esc(card ? (bank ? bank.name : card.bank) : 'Not in the catalog') + '</td>' +
          '<td>' + (p.active ? '<span class="badge badge--ok">Showing</span>' : '<span class="badge badge--grey">Hidden</span>') + '</td>' +
          '<td><div class="row" style="gap:6px; flex-wrap:nowrap">' +
          '<button class="btn btn--xs btn--soft" data-rc-up' + (i === 0 ? ' disabled' : '') + '>Up</button>' +
          '<button class="btn btn--xs btn--soft" data-rc-down' + (i === r.data.length - 1 ? ' disabled' : '') + '>Down</button>' +
          '<button class="btn btn--xs btn--danger" data-rc-del>Remove</button></div></td></tr>';
      });
      holder.innerHTML = '<h3 class="h3" style="margin-bottom:6px">Recommended for you (Home)</h3>' +
        '<p class="muted" style="margin-bottom:12px">Which cards show in Home\'s "Recommended for you" slideshow, and in what order. Leave this empty and Home picks for itself: the catalog\'s popular cards, best rating first.</p>' +
        '<div class="panel" style="margin-bottom:18px"><div class="form-grid">' +
        '<div class="field"><label for="rc-card">Add a card</label><select id="rc-card" style="height:36px">' +
        cards.map(function (c) { var b = w.CC.Cards.bank(c.bank); return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' — ' + esc(b ? b.name : c.bank) + '</option>'; }).join('') +
        '</select></div></div><p class="err" id="rc-err" style="color:var(--danger); font-size:.88rem; display:none"></p>' +
        '<button class="btn btn--primary btn--sm" id="rc-add" style="margin-top:8px">Add card</button></div>' +
        table(['#', 'Card', 'Bank', 'Status', ''], rows, 'None chosen. Showing the catalog\'s own pick for now.');
      bindRecommended(box, r.data);
    });
  }
  function bindRecommended(box, data) {
    function again() { drawRecommended(box); }
    box.querySelector('#rc-add').onclick = function () {
      var b = this, err = box.querySelector('#rc-err'), id = box.querySelector('#rc-card').value;
      err.style.display = 'none';
      if (data.some(function (p) { return p.id === id; })) { err.textContent = 'That card is already on the list.'; err.style.display = 'block'; return; }
      b.disabled = true;
      sb().from('recommended_cards').insert({ id: id, sort: nextRecSort(data), active: true }).then(function (r) {
        b.disabled = false;
        if (r.error) { err.textContent = missing(r.error, 'supabase/21_recommended_cards.sql'); err.style.display = 'block'; return; }
        UI.toast('Card added'); again();
      });
    };
    box.querySelectorAll('[data-rc-row]').forEach(function (tr, i) {
      var id = tr.dataset.rcRow;
      function done(r, msg) { if (r.error) return UI.toast(r.error.message, 'error'); UI.toast(msg); again(); }
      var up = tr.querySelector('[data-rc-up]'), down = tr.querySelector('[data-rc-down]');
      if (up) up.onclick = function () {
        var other = data[i - 1];
        sb().from('recommended_cards').update({ sort: other.sort }).eq('id', id).then(function () {
          sb().from('recommended_cards').update({ sort: data[i].sort }).eq('id', other.id).then(function (r) { done(r, 'Moved up'); });
        });
      };
      if (down) down.onclick = function () {
        var other = data[i + 1];
        sb().from('recommended_cards').update({ sort: other.sort }).eq('id', id).then(function () {
          sb().from('recommended_cards').update({ sort: data[i].sort }).eq('id', other.id).then(function (r) { done(r, 'Moved down'); });
        });
      };
      tr.querySelector('[data-rc-del]').onclick = function () {
        UI.confirm('Remove this card?', 'It disappears from the Recommended for you slideshow.', 'Remove', function () {
          sb().from('recommended_cards').delete().eq('id', id).then(function (r) { done(r, 'Card removed'); });
        }, true);
      };
    });
  }
  function bindBanners(box, data) {
    function again() { box.innerHTML = intro(box) + '<p class="muted" data-aa-body>Loading…</p>'; drawBanners(box); }
    function syncFlashExtra() { box.querySelector('#bn-flash-extra').style.display = box.querySelector('#bn-section').value === 'flash' ? '' : 'none'; }
    syncFlashExtra();
    box.onchange = function (e) {
      if (e.target.matches('[data-bn-kind]')) { e.target.closest('[data-bn-link]').querySelector('[data-bn-val]').innerHTML = linkValue(e.target.value, ''); return; }
      if (e.target.matches('#bn-section')) { box.querySelector('#bn-sort').value = nextSortFor(data, e.target.value); syncFlashExtra(); }
    };
    box.querySelector('#bn-add').onclick = function () {
      var b = this, err = box.querySelector('#bn-err'), f = box.querySelector('#bn-file').files[0], lk = readLink(box.querySelector('[data-bn-new]'));
      function bad(m) { err.textContent = m; err.style.display = 'block'; }
      err.style.display = 'none';
      if (!f) return bad('Choose a picture.');
      if (!TYPES[f.type]) return bad('The picture must be a JPG, PNG or WebP.');
      if (f.size > 3145728) return bad('The picture must be 3 MB or smaller.');
      if (!lk.ok) return bad(lk.error);
      var id = 'bnr-' + Math.random().toString(16).slice(2, 10) + Date.now().toString(16), path = id + '.' + TYPES[f.type];
      var section = box.querySelector('#bn-section').value;
      var hours = Number(box.querySelector('#bn-hours').value) || 0;
      var expiresAt = section === 'flash' && hours > 0 ? new Date(Date.now() + hours * 3600000).toISOString() : null;
      var badgeTxt = section === 'flash' ? box.querySelector('#bn-badge').value.trim() : '';
      b.disabled = true;
      sb().storage.from('banners').upload(path, f, { contentType: f.type, upsert: false }).then(function (u) {
        if (u.error) throw u.error;
        return sb().from('home_banners').insert({
          id: id, image_path: path, title: box.querySelector('#bn-title').value.trim(), link: lk.link, sort: Number(box.querySelector('#bn-sort').value) || 0,
          active: true, section: section, badge: badgeTxt, expires_at: expiresAt
        });
      }).then(function (r) {
        if (r.error) throw r.error;
        UI.toast('Banner added'); again();
      }).catch(function (e2) { b.disabled = false; bad(missing(e2, 'supabase/22_banner_flash_badge.sql')); });
    };
    box.querySelectorAll('[data-bn]').forEach(function (tr) {
      var id = tr.dataset.bn, row = data.filter(function (x) { return x.id === id; })[0];
      function done(r, msg) { if (r.error) return UI.toast(r.error.message, 'error'); UI.toast(msg); again(); }
      tr.querySelector('[data-bn-save]').onclick = function () {
        var lk = readLink(tr.querySelector('[data-bn-link]'));
        if (!lk.ok) return UI.toast(lk.error, 'error');
        var patch = {
          title: tr.querySelector('[data-bn-title]').value.trim(), link: lk.link, sort: Number(tr.querySelector('[data-bn-sort]').value) || 0,
          section: tr.querySelector('[data-bn-section]').value, badge: tr.querySelector('[data-bn-badge]').value.trim()
        };
        // Leaving "Ends in" blank keeps whatever countdown (or lack of one) the banner already has; a number resets it.
        var hours = Number(tr.querySelector('[data-bn-hours]').value) || 0;
        if (hours > 0) patch.expires_at = new Date(Date.now() + hours * 3600000).toISOString();
        sb().from('home_banners').update(patch).eq('id', id).then(function (r) { done(r, 'Banner saved'); });
      };
      tr.querySelector('[data-bn-toggle]').onclick = function () { sb().from('home_banners').update({ active: !row.active }).eq('id', id).then(function (r) { done(r, row.active ? 'Banner hidden' : 'Banner showing'); }); };
      tr.querySelector('[data-bn-del]').onclick = function () {
        UI.confirm('Delete this banner?', 'It disappears from the app and the picture is removed.', 'Delete', function () {
          sb().from('home_banners').delete().eq('id', id).then(function (r) {
            if (!r.error) sb().storage.from('banners').remove([row.image_path]);
            done(r, 'Banner deleted');
          });
        }, true);
      };
    });
  }

  /* ---------------- popup (shown when the app opens) ---------------- */
  AA.views.popup = function () {
    return shell('popup', 'Shows once, right when the app opens, if switched on. An optional picture, a title, a message and where tapping it goes: a store, a page of the app or a web address. Picture up to 3 MB (JPG, PNG or WebP).');
  };
  function popupUrl(p) { return p.image_path ? w.CC_CONFIG.SUPABASE_URL + '/storage/v1/object/public/popups/' + p.image_path : ''; }
  function drawPopup(box) {
    sb().from('app_popup').select('*').eq('id', 'main').then(function (r) {
      var body = box.querySelector('[data-aa-body]');
      if (r.error || !r.data.length) { body.outerHTML = '<div class="note note--warn">' + esc(missing(r.error || { message: 'Not set up' }, 'supabase/19_app_popup.sql')) + '</div>'; return; }
      var p = r.data[0], url = popupUrl(p);
      body.outerHTML = '<div class="panel" style="margin-bottom:18px"><div class="row" style="justify-content:space-between; align-items:center">' +
        '<div><strong>' + (p.enabled ? '<span class="badge badge--ok">Showing</span>' : '<span class="badge badge--grey">Hidden</span>') + '</strong>' +
        '<p class="muted small" style="margin-top:4px">Switch the pop-up on or off for everyone.</p></div>' +
        '<button class="btn btn--sm ' + (p.enabled ? 'btn--soft' : 'btn--primary') + '" id="pu-toggle">' + (p.enabled ? 'Hide' : 'Show') + '</button></div></div>' +
        '<div class="panel" style="margin-bottom:18px"><h3 class="h3" style="margin-bottom:12px">Picture (optional)</h3>' +
        (url ? '<img src="' + esc(url) + '" alt="" style="width:100%; max-width:420px; aspect-ratio:1.6; object-fit:cover; border-radius:8px; display:block; margin-bottom:10px">' : '') +
        '<div class="form-grid"><div class="field"><label for="pu-file">' + (url ? 'Replace the picture' : 'Choose a picture') + '</label><input id="pu-file" type="file" accept="image/jpeg,image/png,image/webp"></div></div>' +
        (url ? '<button class="btn btn--sm btn--soft" id="pu-remove" style="margin-top:8px">Remove picture</button>' : '') +
        '<p class="err" id="pu-img-err" style="color:var(--danger); font-size:.88rem; display:none; margin-top:8px"></p></div>' +
        '<div class="panel"><h3 class="h3" style="margin-bottom:12px">Text</h3><div class="form-grid">' +
        '<div class="field"><label for="pu-title">Title</label><input id="pu-title" maxlength="80" value="' + esc(p.title) + '"></div>' +
        '<div class="field"><label for="pu-body">Message</label><textarea id="pu-body" maxlength="400" rows="3">' + esc(p.body) + '</textarea></div>' +
        '<div class="field"><label>When tapped, open</label><div data-pu-link>' + linkField(p.link) + '</div></div></div>' +
        '<p class="err" id="pu-err" style="color:var(--danger); font-size:.88rem; display:none; margin-top:8px"></p>' +
        '<button class="btn btn--primary btn--sm" id="pu-save" style="margin-top:12px">Save</button></div>';
      bindPopup(box, p);
    });
  }
  function bindPopup(box, row) {
    function again() { box.innerHTML = intro(box) + '<p class="muted" data-aa-body>Loading…</p>'; drawPopup(box); }
    box.onchange = function (e) {
      if (!e.target.matches('[data-bn-kind]')) return;
      e.target.closest('[data-bn-link]').querySelector('[data-bn-val]').innerHTML = linkValue(e.target.value, '');
    };
    var toggle = box.querySelector('#pu-toggle');
    if (toggle) toggle.onclick = function () {
      toggle.disabled = true;
      sb().from('app_popup').update({ enabled: !row.enabled }).eq('id', 'main').then(function (r) {
        if (r.error) { toggle.disabled = false; return UI.toast(r.error.message, 'error'); }
        UI.toast(row.enabled ? 'Pop-up hidden' : 'Pop-up showing'); again();
      });
    };
    var fileInput = box.querySelector('#pu-file');
    if (fileInput) fileInput.onchange = function () {
      var f = fileInput.files[0], err = box.querySelector('#pu-img-err');
      function bad(m) { err.textContent = m; err.style.display = 'block'; fileInput.value = ''; }
      err.style.display = 'none';
      if (!f) return;
      if (!TYPES[f.type]) return bad('The picture must be a JPG, PNG or WebP.');
      if (f.size > 3145728) return bad('The picture must be 3 MB or smaller.');
      var path = 'main-' + Math.random().toString(16).slice(2, 10) + Date.now().toString(16) + '.' + TYPES[f.type];
      fileInput.disabled = true;
      sb().storage.from('popups').upload(path, f, { contentType: f.type, upsert: false }).then(function (u) {
        if (u.error) throw u.error;
        return sb().from('app_popup').update({ image_path: path }).eq('id', 'main');
      }).then(function (r) {
        if (r.error) throw r.error;
        UI.toast('Picture updated'); again();
      }).catch(function (e2) { fileInput.disabled = false; bad(missing(e2, 'supabase/19_app_popup.sql')); });
    };
    var remove = box.querySelector('#pu-remove');
    if (remove) remove.onclick = function () {
      remove.disabled = true;
      sb().from('app_popup').update({ image_path: '' }).eq('id', 'main').then(function (r) {
        if (r.error) { remove.disabled = false; return UI.toast(r.error.message, 'error'); }
        UI.toast('Picture removed'); again();
      });
    };
    var save = box.querySelector('#pu-save');
    if (save) save.onclick = function () {
      var err = box.querySelector('#pu-err'), lk = readLink(box.querySelector('[data-pu-link]'));
      function bad(m) { err.textContent = m; err.style.display = 'block'; }
      err.style.display = 'none';
      if (!lk.ok) return bad(lk.error);
      save.disabled = true;
      sb().from('app_popup').update({
        title: box.querySelector('#pu-title').value.trim(), body: box.querySelector('#pu-body').value.trim(), link: lk.link
      }).eq('id', 'main').then(function (r) {
        save.disabled = false;
        if (r.error) return bad(r.error.message);
        UI.toast('Pop-up saved'); again();
      });
    };
  }

  /* ---------------- missing cashback claims ---------------- */
  AA.views.claims = function () {
    return shell('claims', 'Purchases a member says did not track. Move a claim to reviewing, approved or rejected and add a reply: the member is notified automatically (in the app and on the website).');
  };
  var CLAIM_STATUS = ['submitted', 'reviewing', 'approved', 'rejected'];
  function drawClaims(box) {
    sb().from('cashback_claims').select('*').order('created_at', { ascending: false }).limit(300).then(function (r) {
      var body = box.querySelector('[data-aa-body]');
      if (r.error) { body.outerHTML = '<div class="note note--warn">' + esc(missing(r.error, 'supabase/11_cashback_claims.sql')) + '</div>'; return; }
      // Flags when the same store + order ID was also claimed by a different member -- one real order
      // claimed under several accounts, the same signal already flagged for redemptions, KYC and payouts.
      var byOrder = {};
      r.data.forEach(function (c) {
        var k = (c.store_id + '|' + c.order_id).trim().toUpperCase();
        (byOrder[k] = byOrder[k] || {})[c.user_id] = true;
      });
      var rows = r.data.map(function (c) {
        var st = w.CC.Offers.store(c.store_id);
        var k = (c.store_id + '|' + c.order_id).trim().toUpperCase();
        var others = Object.keys(byOrder[k] || {}).filter(function (u) { return u !== c.user_id; });
        var warn = others.length ? '<div class="small" style="color:var(--danger,#c0392b)">⚠ also claimed by another member</div>' : '';
        return '<tr data-cl="' + esc(c.id) + '"><td><strong>' + esc(who(c.user_id)) + '</strong><div class="small muted">' + UI.date(c.created_at) + '</div></td>' +
          '<td>' + esc(st ? st.name : c.store_id) + '<div class="small mono muted">' + esc(c.order_id) + '</div>' + warn + '</td><td class="muted" style="white-space:nowrap">' + esc(c.order_date) + '</td>' +
          '<td class="num">' + UI.money(c.amount) + '</td><td style="max-width:220px">' + esc(c.note || '') + (c.invoice_path ? '<div><a href="#" data-cl-inv="' + esc(c.invoice_path) + '">View invoice</a></div>' : '') + '</td>' +
          '<td><select data-cl-status style="height:36px; width:auto">' + opts(CLAIM_STATUS, c.status) + '</select></td>' +
          '<td><input data-cl-reply value="' + esc(c.reply || '') + '" maxlength="300" placeholder="Reply to the member" style="height:36px; min-width:180px"></td>' +
          '<td><button class="btn btn--xs btn--primary" data-cl-save>Save</button></td></tr>';
      });
      body.outerHTML = '<div class="mkt__bar"><input type="search" data-aa-filter placeholder="Search claims" style="flex:1"></div>' + table(['Member', 'Store and order', 'Order date', 'Amount', 'Note', 'Status', 'Reply', ''], rows, 'No claims yet.');
      box.querySelectorAll('[data-cl]').forEach(function (tr) {
        tr.querySelector('[data-cl-save]').onclick = function () {
          var b = this; b.disabled = true;
          sb().from('cashback_claims').update({ status: tr.querySelector('[data-cl-status]').value, reply: tr.querySelector('[data-cl-reply]').value.trim() || null }).eq('id', tr.dataset.cl).then(function (r2) {
            b.disabled = false; UI.toast(r2.error ? r2.error.message : 'Claim saved', r2.error ? 'error' : undefined);
          });
        };
        var inv = tr.querySelector('[data-cl-inv]');
        if (inv) inv.onclick = function (e) {
          e.preventDefault();
          sb().storage.from('mk-proofs').createSignedUrl(inv.dataset.clInv, 3600).then(function (r3) { if (r3.data) w.open(r3.data.signedUrl, '_blank', 'noopener'); else UI.toast('Could not open the invoice', 'error'); });
        };
      });
    });
  }

  /* ---------------- user reports ---------------- */
  AA.views.reports = function () {
    return shell('reports', 'Members who reported another member (for example after a Share & Earn request). Set the status and leave a private staff note.');
  };
  var REPORT_STATUS = ['open', 'reviewing', 'closed'];
  function drawReports(box) {
    sb().from('user_reports').select('*').order('created_at', { ascending: false }).limit(300).then(function (r) {
      var body = box.querySelector('[data-aa-body]');
      if (r.error) { body.outerHTML = '<div class="note note--warn">' + esc(missing(r.error, 'supabase/13_payouts_trust_leaderboard.sql')) + '</div>'; return; }
      var rows = r.data.map(function (x) {
        return '<tr data-rp="' + esc(x.id) + '"><td><strong>' + esc(who(x.reported)) + '</strong><div class="small muted">reported by ' + esc(who(x.reporter)) + '</div><div class="small muted">' + UI.date(x.created_at) + '</div></td>' +
          '<td>' + esc(x.reason) + (x.request_id ? '<div class="small mono muted">' + esc(String(x.request_id).slice(-8)) + '</div>' : '') + '</td><td style="max-width:260px">' + esc(x.details) + '</td>' +
          '<td><select data-rp-status style="height:36px; width:auto">' + opts(REPORT_STATUS, x.status) + '</select></td>' +
          '<td><input data-rp-note value="' + esc(x.staff_note || '') + '" placeholder="Staff note" style="height:36px; min-width:180px"></td>' +
          '<td><button class="btn btn--xs btn--primary" data-rp-save>Save</button></td></tr>';
      });
      body.outerHTML = '<div class="mkt__bar"><input type="search" data-aa-filter placeholder="Search reports" style="flex:1"></div>' + table(['Member', 'Reason', 'Details', 'Status', 'Staff note', ''], rows, 'No reports.');
      box.querySelectorAll('[data-rp]').forEach(function (tr) {
        tr.querySelector('[data-rp-save]').onclick = function () {
          var b = this; b.disabled = true;
          sb().from('user_reports').update({ status: tr.querySelector('[data-rp-status]').value, staff_note: tr.querySelector('[data-rp-note]').value.trim() || null }).eq('id', tr.dataset.rp).then(function (r2) {
            b.disabled = false; UI.toast(r2.error ? r2.error.message : 'Report saved', r2.error ? 'error' : undefined);
          });
        };
      });
    });
  }

  AA.bind = function (root) {
    var box;
    if ((box = root.querySelector('[data-aa="banners"]')) && sb()) drawBanners(box);
    if ((box = root.querySelector('[data-aa="popup"]')) && sb()) drawPopup(box);
    if ((box = root.querySelector('[data-aa="claims"]')) && sb()) drawClaims(box);
    if ((box = root.querySelector('[data-aa="reports"]')) && sb()) drawReports(box);
    root.querySelectorAll('[data-aa]').forEach(function (b) {
      b.addEventListener('input', UI.debounce(function (e) {
        if (!e.target.matches('[data-aa-filter]')) return;
        var q = e.target.value.toLowerCase();
        b.querySelectorAll('tbody tr').forEach(function (tr) { tr.style.display = tr.textContent.toLowerCase().indexOf(q) > -1 ? '' : 'none'; });
      }, 150));
    });
  };

  w.CC.AdminApp = AA;
})(window, document);
