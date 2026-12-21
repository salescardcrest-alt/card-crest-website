/* ============================================================
   Card Crest — router.js
   Pathname routing (history.pushState), with the real URL hash
   left free for same-page anchors. Every page module returns
   { html, title, desc, mount(root) }.
   ============================================================ */
(function (w, d) {
  'use strict';

  var routes = [];
  function on(pattern, handler) {
    var keys = [];
    var rx = new RegExp('^' + pattern.replace(/:[^/]+/g, function (m) {
      keys.push(m.slice(1)); return '([^/]+)';
    }).replace(/\//g, '\\/') + '$');
    routes.push({ rx: rx, keys: keys, handler: handler });
  }

  /* An old bookmark or shared link in the "#/path" form (from before clean URLs): move it to a real
     path once, before the first render, so it still lands on the right page. */
  function migrateLegacyHash() {
    var h = location.hash;
    if (!h || h.charAt(1) !== '/') return;
    var raw = h.slice(1);
    var hi = raw.indexOf('#');
    var anchor = hi > -1 ? raw.slice(hi + 1) : '';
    if (hi > -1) raw = raw.slice(0, hi);
    history.replaceState(null, '', raw + (anchor ? '#' + anchor : ''));
  }

  function parse() {
    var path = decodeURIComponent(location.pathname) || '/';
    if (path.length > 1 && path.slice(-1) === '/') path = path.slice(0, -1);
    var query = {};
    if (location.search) {
      location.search.slice(1).split('&').forEach(function (pair) {
        if (!pair) return;
        var kv = pair.split('=');
        query[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
      });
    }
    var anchor = location.hash ? location.hash.slice(1) : '';
    return { path: path, query: query, anchor: anchor };
  }

  var lastPath = null;

  function render() {
    var loc = parse();
    var root = d.getElementById('view');
    var page = null, params = {};

    for (var i = 0; i < routes.length; i++) {
      var m = loc.path.match(routes[i].rx);
      if (m) {
        routes[i].keys.forEach(function (k, j) { params[k] = m[j + 1]; });
        page = routes[i].handler;
        break;
      }
    }
    if (!page) page = w.CC.Pages.notFound;

    var out;
    try {
      out = page(params, loc.query);
    } catch (err) {
      console.error('[Card Crest] page failed to render', err);
      out = {
        title: 'Something went wrong | Card Crest',
        html: '<div class="wrap section">' + w.CC.UI.empty(
          'This page could not load',
          'Something went wrong while building this view. Reload the page, and if it keeps happening reset the demo data from your profile settings.',
          'Back to home', '/') + '</div>'
      };
    }
    if (out === false) return; // page handled its own redirect

    w.CC.Router.gen = (w.CC.Router.gen || 0) + 1;   // lets a page know when it has been replaced
    root.innerHTML = out.html;
    w.CC.UI.setMeta(out.title || 'Card Crest', out.desc || 'Discover, compare and maximise the value of your credit cards.');
    if (out.mount) {
      try { out.mount(root); }
      catch (err) { console.error('[Card Crest] mount failed', err); }
    }
    try { w.CC.UI.paginate(root); } catch (err) { console.error('[Card Crest] pager failed', err); }

    w.CC.UI.reveal(root);
    markActive(loc.path);

    if (loc.anchor) {
      var target = d.getElementById(loc.anchor);
      if (target) target.scrollIntoView({ block: 'start' });
    } else if (loc.path !== lastPath) {
      w.scrollTo({ top: 0, behavior: 'instant' in w ? 'instant' : 'auto' });
    }
    lastPath = loc.path;
    root.focus({ preventScroll: true });
    w.dispatchEvent(new CustomEvent('cc:routed', { detail: loc }));
  }

  function markActive(path) {
    d.querySelectorAll('.hdr__nav a').forEach(function (a) {
      var href = a.getAttribute('href');
      a.classList.toggle('is-active', href === path || (href !== '/' && path.indexOf(href) === 0));
    });
    d.querySelectorAll('.tabbar a').forEach(function (a) {
      var t = a.dataset.tab;
      a.classList.toggle('is-active', t === '/' ? path === '/' : path.indexOf(t) === 0);
    });
  }

  var Router = {
    start: function () {
      var P = w.CC.Pages;
      on('/', P.home);
      on('/cards', P.cards);
      on('/cards/:id', P.cardDetail);
      on('/compare', P.compare);
      on('/eligibility', P.eligibility);
      on('/calculator', P.calculator);
      on('/offers', P.offers);
      on('/offers/:id', P.offerDetail);
      on('/stores', P.stores);
      on('/stores/:id', P.storeDetail);
      on('/rewards', P.marketWallet);
      on('/refer', P.refer);
      on('/dashboard', P.dashboard);
      on('/dashboard/cards', P.marketCards);
      on('/dashboard/applications', P.applications);
      on('/dashboard/transactions', P.transactions);
      on('/dashboard/notifications', P.notifications);
      on('/profile', P.profile);
      on('/login', P.login);
      on('/signup', P.signup);
      on('/confirmed', P.confirmed);
      on('/help', P.help);
      on('/contact', P.contact);
      on('/how-it-works', P.howItWorks);
      on('/legal/:doc', P.legal);
      on('/admin', P.admin);
      on('/admin/:section', P.admin);
      on('/shop/:id', P.shop);
      on('/apply/:id', P.applyGo);
      on('/apply-earn', P.applyEarn);
      on('/market', P.market);
      on('/market/new/:module', P.marketNew);
      on('/market/requests', P.marketRequests);
      on('/market/pay-earn', P.marketPayEarn);
      on('/market/earn', P.marketEarn);
      on('/dashboard/earn', P.marketEarn);
      on('/market/cards', P.marketCards);
      on('/market/wallet', P.marketWallet);
      on('/dashboard/wallet', P.marketWallet);
      on('/market/r/:id', P.marketRequest);

      migrateLegacyHash();
      w.addEventListener('popstate', render);
      /* Every in-app link is a real <a href="/..."> so it's crawlable, but a click still needs to go through
         pushState instead of a full page load. External links, new-tab clicks, downloads and plain same-page
         anchors (href="#...") are left for the browser to handle as normal. */
      d.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target.closest && e.target.closest('a[href]');
        if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
        var href = a.getAttribute('href');
        if (!href || href.charAt(0) !== '/') return;
        e.preventDefault();
        Router.go(href);
      });
      render();
    },
    go: function (path) {
      if (path.charAt(0) === '#') path = path.slice(1);
      if (path.charAt(0) !== '/') path = '/' + path;
      if (path === location.pathname + location.search + location.hash) return;
      history.pushState(null, '', path);
      render();
    },
    refresh: render
  };

  w.CC.Router = Router;
})(window, document);
