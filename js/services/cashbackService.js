/* ============================================================
   Card Crest — cashbackService.js
   Activation and the tracked → pending → confirmed lifecycle.
   Everything here is simulated. No real merchant network is
   involved and no money moves.
   ============================================================ */
(function (w) {
  'use strict';
  var S = w.CC.Store;

  var FLOW = ['clicked', 'tracked', 'pending', 'confirmed'];

  var Cashback = {
    FLOW: FLOW,

    find: function (id) { return S.find('transactions', id); },

    /* How a transaction row should read: a store purchase, or a reward paid for an approved card application. */
    describe: function (t) {
      var UI = w.CC.UI;
      if (t.storeId === 'cardreward') {
        var app = w.CC.Applications.byId(t.offerId), card = app && w.CC.Cards.byId(app.cardId), bank = card && w.CC.Cards.bank(card.bank);
        return { name: 'Card approval reward' + (card ? ' \u00B7 ' + card.name : ''), logo: bank ? UI.bankLogo(bank, 'bank-logo--md') : '', reward: true };
      }
      var st = w.CC.Offers.store(t.storeId);
      return { name: st ? st.name : 'Store', logo: st ? UI.logo(st, 'logo-badge--sm') : '', reward: false };
    },

    /* The link the shopper is sent to. If an affiliate link for this store is set in js/config.js
       (AFFILIATE_LINKS: { flipkart: 'https://...{click}...' }) it is used, with {click} replaced by the tracking
       reference, which is how the affiliate network reports the order back. Otherwise the store's own site opens
       with the reference attached, so the session still carries a click id. */
    trackedUrl: function (txn) {
      /* a tracker link set by staff in Admin → Tracker links comes first */
      var set = w.CC.Trackers && w.CC.Trackers.get('store', txn.storeId);
      if (set) return w.CC.Trackers.fill(set, { click: txn.id, user: txn.userId });
      var store = w.CC.Offers.store(txn.storeId), cfg = (w.CC_CONFIG && w.CC_CONFIG.AFFILIATE_LINKS) || {};
      if (cfg[txn.storeId]) return String(cfg[txn.storeId]).replace(/\{click\}/g, encodeURIComponent(txn.id));
      var domain = store && (store.domain || w.CC.DATA.storeDomains[store.id]);
      var base = txn.retailerUrl || (domain ? 'https://www.' + String(domain).replace(/^www\./, '') + '/' : '');
      if (!base) return '';
      return base + (base.indexOf('?') > -1 ? '&' : '?') + 'cc_click=' + encodeURIComponent(txn.id);
    },

    forUser: function (userId, filter) {
      var list = S.where('transactions', function (t) { return t.userId === userId; });
      if (filter && filter.status && filter.status !== 'all') {
        list = list.filter(function (t) { return t.status === filter.status; });
      }
      if (filter && filter.q) {
        var q = filter.q.toLowerCase();
        list = list.filter(function (t) {
          var st = w.CC.Offers.store(t.storeId);
          return ((st ? st.name : '') + ' ' + t.id).toLowerCase().indexOf(q) > -1;
        });
      }
      return list.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    },

    all: function () {
      return S.get('transactions').slice().sort(function (a, b) {
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
    },

    /* Activation creates the click record the whole lifecycle hangs off. The order amount is not known yet (no
       merchant network has reported it back), so it starts at 0 rather than a guess — staff fills in the real
       figure in Admin → Transactions once the network reports it, via setAmount below. A flat-₹ offer's cashback
       does not depend on the amount, so it is already known from the moment of activation.

       The offer's rate and unit (%, or flat ₹) are copied onto the transaction itself (cashbackRate/cashbackType)
       rather than read live off the offer every time it is shown or recomputed. Staff can and do change an
       offer's rate later — without this snapshot, an old session's "This session" panel would show *today's*
       rate next to an amount/cashback that were actually computed under the rate at the time, which looks like
       a mismatch (e.g. rate ₹127 next to a ₹1,646 cashback from when the rate was a %) even though both numbers
       were correct when they were set. */
    activate: function (userId, offer, estimatedAmount) {
      var store = w.CC.Offers.store(offer.storeId);
      var amount = estimatedAmount || 0;
      var rate = offer.cashback, type = offer.cashbackType || 'percent';
      var txn = {
        id: S.uid('txn'), userId: userId, storeId: offer.storeId, offerId: offer.id,
        amount: amount, cashback: type === 'flat' ? Math.round(rate) : (amount ? Math.round(amount * rate / 100) : 0),
        cashbackRate: rate, cashbackType: type,
        status: 'clicked', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        retailerUrl: offer.url || (store && store.url) || ''
      };
      S.insert('transactions', txn);
      w.CC.Notifications.push(userId, 'cashback', 'Cashback activated',
        'Your ' + (store ? store.name : 'store') + ' session is being tracked. Complete the purchase in the same session.');

      /* In demo mode we move the record along on a timer so the
         lifecycle is visible without waiting 90 days. */
      if (!w.CC.Auth.remote) setTimeout(function () {
        if (S.find('transactions', txn.id)) {
          Cashback.setStatus(txn.id, 'tracked', true);
        }
      }, 12000);

      return txn;
    },

    /* Same click record as activate(), for a store page with no specific offer picked: the store's own
       cashback rate stands in for an offer's. A flat-₹ store's cashback is already known now; a percent
       one waits at 0 until staff enter the real order amount, same as activate(). */
    activateStore: function (userId, store) {
      var rate = store.cashback, type = store.cashbackType || 'percent';
      var txn = {
        id: S.uid('txn'), userId: userId, storeId: store.id, offerId: null,
        amount: 0, cashback: type === 'flat' ? Math.round(rate) : 0,
        cashbackRate: rate, cashbackType: type,
        status: 'clicked', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        retailerUrl: store.url || ''
      };
      S.insert('transactions', txn);
      w.CC.Notifications.push(userId, 'cashback', 'Cashback activated',
        'Your ' + store.name + ' session is being tracked. Complete the purchase in the same session.');

      if (!w.CC.Auth.remote) setTimeout(function () {
        if (S.find('transactions', txn.id)) Cashback.setStatus(txn.id, 'tracked', true);
      }, 12000);

      return txn;
    },

    /* Staff records the real order amount once the merchant network reports it (Admin → Transactions). Recomputes
       a percentage transaction's cashback from it, using the rate locked onto the transaction at activation
       (cashbackRate/cashbackType) — not the store's/offer's rate today, which may since have changed. A flat-₹
       transaction's cashback is unaffected, since it never depended on the amount. Older transactions saved
       before cashbackRate existed fall back to the offer's/store's current rate as a best effort. */
    setAmount: function (txnId, amount) {
      var t = S.find('transactions', txnId);
      if (!t) return null;
      amount = Math.max(0, Number(amount) || 0);
      var type = t.cashbackType;
      var rate = t.cashbackRate;
      if (rate == null) {
        var fallback = t.offerId ? w.CC.Offers.byId(t.offerId) : w.CC.Offers.store(t.storeId);
        type = fallback ? fallback.cashbackType : 'percent';
        rate = fallback ? fallback.cashback : 0;
      }
      var cashback = type === 'flat' ? Math.round(rate) : Math.round(amount * rate / 100);
      S.update('transactions', txnId, { amount: amount, cashback: cashback, updatedAt: new Date().toISOString() });
      return S.find('transactions', txnId);
    },

    setStatus: function (txnId, status, silent) {
      var t = S.find('transactions', txnId);
      if (!t) return null;
      S.update('transactions', txnId, { status: status, updatedAt: new Date().toISOString() });
      var store = w.CC.Offers.store(t.storeId);
      var name = store ? store.name : 'your order';
      if (!silent) return S.find('transactions', txnId);

      var copy = {
        tracked: ['Cashback tracked', 'We have matched your ' + name + ' order. It moves to pending once the merchant confirms.'],
        pending: ['Cashback pending', w.CC.UI.money(t.cashback) + ' from ' + name + ' is waiting on the merchant\'s return window.'],
        confirmed: ['Cashback confirmed', w.CC.UI.money(t.cashback) + ' from ' + name + ' has been added to your rewards balance.'],
        cancelled: ['Cashback cancelled', 'Your ' + name + ' order was cancelled, so the cashback was reversed.'],
        rejected: ['Cashback rejected', 'The merchant did not accept the ' + name + ' claim. Raise a ticket if you think this is wrong.']
      }[status];
      if (copy) w.CC.Notifications.push(t.userId, 'cashback', copy[0], copy[1]);
      return S.find('transactions', txnId);
    },

    totals: function (userId) {
      var list = S.where('transactions', function (t) { return t.userId === userId; });
      var sum = function (f) {
        return list.filter(f).reduce(function (a, t) { return a + t.cashback; }, 0);
      };
      var confirmed = sum(function (t) { return t.status === 'confirmed'; });
      var pending = sum(function (t) { return t.status === 'pending' || t.status === 'tracked' || t.status === 'clicked'; });
      var redeemed = w.CC.Rewards.redemptions(userId)
        .filter(function (r) { return r.status !== 'rejected'; })
        .reduce(function (a, r) { return a + r.amount; }, 0);
      var referral = w.CC.Referrals.earned(userId);
      return {
        confirmed: confirmed, pending: pending, referral: referral,
        lifetime: confirmed + referral,
        available: Math.max(0, confirmed + referral - redeemed),
        redeemed: redeemed,
        count: list.length
      };
    },

    platformTotals: function () {
      var list = S.get('transactions');
      var sum = function (f) { return list.filter(f).reduce(function (a, t) { return a + t.cashback; }, 0); };
      return {
        gross: list.reduce(function (a, t) { return a + t.amount; }, 0),
        confirmed: sum(function (t) { return t.status === 'confirmed'; }),
        pending: sum(function (t) { return t.status === 'pending' || t.status === 'tracked'; }),
        rejected: sum(function (t) { return t.status === 'rejected' || t.status === 'cancelled'; }),
        count: list.length
      };
    }
  };

  w.CC.Cashback = Cashback;
})(window);
