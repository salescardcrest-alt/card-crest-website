/* ============================================================
   Card Crest — pages/misc.js
   Help centre, how it works, legal pages, 404.
   ============================================================ */
(function (w, d) {
  'use strict';
  var UI = w.CC.UI, Auth = w.CC.Auth, SP = w.CC.Support, DATA = w.CC.DATA;
  w.CC.Pages = w.CC.Pages || {};

  /* ---------------- /help ---------------- */
  w.CC.Pages.help = function () {
    var TOPICS = [
      ['Cashback', 'Tracking, timelines and missing cashback', '#/help'],
      ['Credit cards', 'Applications, eligibility and documents', '#/cards'],
      ['Rewards', 'Balances, redemption and payouts', '#/rewards'],
      ['Referrals', 'Codes, sharing and when rewards land', '#/refer'],
      ['Your account', 'Login, password and profile details', '#/profile'],
      ['The Card Value Score', 'What it measures and what it does not', '#/calculator']
    ];
    var u = Auth.current();

    return {
      title: 'Help and support | Card Crest',
      desc: 'Answers about cashback tracking, rewards, applications and your Card Crest account.',
      html: '<div class="wrap section--tight">' +
        '<div class="section__head"><h1 class="h1">How can we <em>help</em>?</h1>' +
        '<p class="lede">Most questions are answered below. If yours is not, send us a ticket and we will come back within one working day.</p></div>' +

        '<input type="search" id="faqSearch" placeholder="Search help articles" aria-label="Search help" style="margin-bottom:26px">' +

        '<div class="grid g-3" style="margin-bottom:38px">' + TOPICS.map(function (t) {
          return '<a class="panel reveal" href="' + t[2] + '"><h3 class="h3" style="margin-bottom:6px">' + t[0] + '</h3>' +
            '<p class="muted small">' + t[1] + '</p></a>';
        }).join('') + '</div>' +

        '<div class="grid g-2" style="align-items:start">' +
        '<div class="panel" id="ticket"><h2 class="h2" style="margin-bottom:8px">Raise a ticket</h2>' +
        (u ?
          '<p class="muted small" style="margin-bottom:20px">Tell us what happened and we will reply within one working day. Prefer email or phone? <a href="#/contact" style="color:var(--crest)">See our contact details</a>.</p>' +
          '<form id="ticketForm" novalidate><div class="form-grid" style="margin-bottom:16px">' +
          '<div class="field"><label for="t-name">Your name</label><input id="t-name" data-name type="text" value="' + UI.esc(u.name) + '"><span class="err">Tell us who you are.</span></div>' +
          '<div class="field"><label for="t-email">Email address</label><input id="t-email" type="email" value="' + UI.esc(u.email) + '"><span class="err">We need somewhere to reply.</span></div>' +
          '</div>' +
          '<div class="field" style="margin-bottom:16px"><label for="t-cat">What is it about?</label><select id="t-cat">' +
          SP.categories.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select></div>' +
          '<div class="field" style="margin-bottom:16px"><label for="t-msg">What happened?</label>' +
          '<textarea id="t-msg" placeholder="The more specific you are, the faster we can sort it out."></textarea><span class="err">Describe the problem so we can help.</span></div>' +
          '<div class="field" style="margin-bottom:20px"><label for="t-file">Attachment (optional)</label><input id="t-file" type="file">' +
          '<span class="hint">A screenshot of the order confirmation usually settles a cashback query fastest.</span></div>' +
          '<button class="btn btn--primary" type="submit">Send ticket</button></form>'
          :
          '<p class="muted small" style="margin-bottom:20px">Sign in so we know where to send our reply and can show you the ticket’s status afterwards.</p>' +
          '<a class="btn btn--primary" href="#/login?next=' + encodeURIComponent('/help#ticket') + '">Sign in to raise a ticket</a>' +
          '<p class="muted small" style="margin-top:14px">New here? <a href="#/signup?next=' + encodeURIComponent('/help#ticket') + '" style="color:var(--crest)">Create a free account</a>, or <a href="#/contact" style="color:var(--crest)">contact us</a> by email or phone instead.</p>'
        ) + '</div>' +

        '<div><h2 class="h2" style="margin-bottom:14px">Frequently asked</h2>' +
        '<div id="faqList">' + DATA.faqs.map(function (f) {
          return '<div class="accordion" data-faq="' + UI.esc((f[0] + ' ' + f[1]).toLowerCase()) + '">' +
            '<button class="accordion__q">' + f[0] + '</button>' +
            '<div class="accordion__a">' + UI.esc(f[1]) + '</div></div>';
        }).join('') + '</div></div>' +
        '</div>' +
        '</div>',
      mount: function (root) {
        root.querySelector('#faqSearch').addEventListener('input', UI.debounce(function (e) {
          var q = e.target.value.toLowerCase();
          var any = false;
          root.querySelectorAll('[data-faq]').forEach(function (el) {
            var hit = el.dataset.faq.indexOf(q) > -1;
            el.style.display = hit ? '' : 'none';
            if (hit) any = true;
          });
          var list = root.querySelector('#faqList');
          var none = list.querySelector('.js-none');
          if (!any && !none) {
            var p = d.createElement('p');
            p.className = 'muted js-none';
            p.style.padding = '20px 0';
            p.textContent = 'Nothing matches that. Try a different word, or raise a ticket below.';
            list.appendChild(p);
          } else if (any && none) none.remove();
        }, 200));

        var ticketForm = root.querySelector('#ticketForm');
        if (ticketForm) ticketForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var name = root.querySelector('#t-name'), email = root.querySelector('#t-email'), msg = root.querySelector('#t-msg');
          var checks = [
            [name, name.value.trim().length > 1],
            [email, /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim())],
            [msg, msg.value.trim().length > 9]
          ];
          var bad = false;
          checks.forEach(function (c) {
            c[0].closest('.field').classList.toggle('is-bad', !c[1]);
            if (!c[1]) bad = true;
          });
          if (bad) return;
          var t = SP.create({
            userId: u.id, name: UI.titleCase(name.value).trim(), email: email.value.trim(),
            category: root.querySelector('#t-cat').value, message: msg.value.trim()
          });
          UI.modal({
            title: 'Ticket received',
            body: '<p class="muted">We have logged your ticket and will reply to ' + UI.esc(email.value.trim()) + ' within one working day.</p>' +
              '<div class="copy-box" style="margin-top:18px"><code>' + t.id + '</code>' +
              '<button class="btn btn--sm btn--soft" data-c="' + t.id + '">Copy reference</button></div>' +
              (Auth.remote ? '' : '<p class="small muted" style="margin-top:14px">Demo mode — no email is actually sent.</p>'),
            foot: '<button class="btn btn--primary" data-x>Done</button>',
            onMount: function (m) {
              m.querySelector('[data-c]').onclick = function () {
                navigator.clipboard && navigator.clipboard.writeText(t.id);
                UI.toast('Reference copied');
              };
            }
          });
          ticketForm.reset();
        });
      }
    };
  };

  /* ---------------- /contact ---------------- */
  w.CC.Pages.contact = function () {
    return {
      title: 'Contact us | Card Crest',
      desc: 'Email, phone and office details for Card Crest.',
      html: '<div class="wrap section--tight" style="max-width:720px">' +
        '<div class="section__head"><h1 class="h1">Contact <em>us</em></h1>' +
        '<p class="lede">We usually reply within one working day.</p></div>' +

        '<p style="margin-bottom:28px; line-height:2; font-size:1.05rem">' +
        '<strong>Email:</strong> <a href="mailto:support@cardcrest.in" style="color:var(--crest)">support@cardcrest.in</a> (account help)<br>' +
        '<strong>Email:</strong> <a href="mailto:info@cardcrest.in" style="color:var(--crest)">info@cardcrest.in</a> (general enquiries)<br>' +
        '<strong>Phone:</strong> <a href="tel:+919135469842" style="color:var(--crest)">+91 91354 69842</a>' +
        '</p>' +

        '<h3 class="h3" style="margin-bottom:10px">What to write about</h3>' +
        '<ul class="muted" style="margin:0 0 32px 18px; line-height:1.9">' +
        '<li><strong>Cashback or rewards.</strong> Include the transaction reference from your transactions page so we can look it up quickly.</li>' +
        '<li><strong>Your account.</strong> Login, profile or card application questions.</li>' +
        '<li><strong>Partnerships.</strong> Banks, merchants or affiliate enquiries — write to <a href="mailto:business@cardcrest.in" style="color:var(--crest)">business@cardcrest.in</a> instead.</li>' +
        '</ul>' +

        '<p class="note">Want a tracked reply with a reference number? <a href="#/help#ticket" style="color:var(--crest)">Raise a ticket</a> on the Help centre instead.</p>' +
        '</div>'
    };
  };

  /* ---------------- /how-it-works ---------------- */
  w.CC.Pages.howItWorks = function () {
    return {
      title: 'How Card Crest works | Card Crest',
      desc: 'How card discovery, the Card Value Score, cashback tracking and rewards redemption work on Card Crest.',
      html: '<div class="wrap section--tight">' +
        '<div class="section__head"><h1 class="h1">How Card Crest <em>works</em></h1>' +
        '<p class="lede">Two things happen here. We help you pick a card that suits how you spend, and we pay you back a share of what merchants pay us when you shop.</p></div>' +

        '<h2 class="h2" style="margin-bottom:16px">Finding the right card</h2>' +
        '<div class="flow" style="margin-bottom:40px">' +
          '<div class="flow__i"><h3 class="h3">Tell us how you spend</h3><p>Income, employment and rough monthly spend by category.</p></div>' +
          '<div class="flow__i"><h3 class="h3">We estimate eligibility</h3><p>An estimate from what you entered. No credit bureau enquiry is made.</p></div>' +
          '<div class="flow__i"><h3 class="h3">We score the value</h3><p>What each card returns on your pattern, after the annual fee.</p></div>' +
          '<div class="flow__i"><h3 class="h3">You compare and decide</h3><p>Up to four cards side by side on every line that matters.</p></div>' +
        '</div>' +

        '<div class="hiw-grid"><div><h2 class="h2" style="margin-bottom:16px">How cashback reaches you</h2>' +
        '<div class="panel" style="margin-bottom:40px"><div class="tl">' +
          [['You activate an offer', 'We open a tracked session with the retailer.'],
           ['You buy as normal', 'Complete the purchase in that same session. Ad-blockers and coupon extensions break tracking.'],
           ['The order is tracked', 'It appears in your transactions within 48 hours, marked tracked.'],
           ['Cashback goes pending', 'The merchant matches the order and confirms the amount.'],
           ['Cashback is confirmed', 'After the return window closes — usually 30 to 90 days — it lands in your rewards balance.'],
           ['You redeem', 'UPI, bank transfer or a gift card, from ₹250 upwards.']
          ].map(function (s, i) {
            return '<div class="tl__i' + (i < 3 ? ' is-done' : i === 3 ? ' is-now' : '') + '">' +
              '<div class="tl__t">' + s[0] + '</div><div class="tl__d">' + UI.esc(s[1]) + '</div></div>';
          }).join('') + '</div></div></div>' +

        '<div><h2 class="h2" style="margin-bottom:16px">What the Card Value Score measures</h2>' +
        '<div class="panel" style="margin-bottom:40px">' +
          '<p class="muted" style="margin-bottom:20px">A single number out of 100, built from six weighted parts. It is an estimate of value, not a prediction of what you will earn.</p>' +
          [['Net return on spend', 40, 'Rewards and benefits earned, minus the annual fee, as a percentage of what you spend.'],
           ['Fee efficiency', 15, 'How much value the card returns for each rupee of annual fee.'],
           ['Breadth of benefits', 20, 'How many of lounge, fuel, travel, dining, shopping, insurance and milestones the card actually offers.'],
           ['Welcome value', 10, 'What the welcome benefit is worth against the joining fee.'],
           ['Redemption quality', 10, 'Whether points convert cleanly to rupees or are locked into a voucher catalogue.'],
           ['How reachable it is', 5, 'Cards with lower income requirements score slightly higher, because a card you cannot get is worth nothing.']
          ].map(function (p) {
            return '<div style="margin-bottom:18px"><div class="spread" style="margin-bottom:6px">' +
              '<strong>' + p[0] + '</strong><span class="mono small muted">' + p[1] + ' points</span></div>' +
              '<div class="progress" style="margin-bottom:8px"><div class="progress__b" style="width:' + (p[1] / 40 * 100) + '%"></div></div>' +
              '<p class="muted small">' + UI.esc(p[2]) + '</p></div>';
          }).join('') +
          '<div class="note">Scores are calculated against a reference profile of ₹40,000 a month. Change the profile in the <a href="#/calculator">calculator</a> and every number moves with it.</div>' +
        '</div></div></div>' +

        '<h2 class="h2" style="margin-bottom:16px">How we make money</h2>' +
        '<p class="muted" style="margin-bottom:32px">Banks pay us a commission when an application we referred is approved. Merchants pay us a commission on tracked orders. We keep part of it and pass the rest back to you as rewards. Card Crest is free to use, and the commission does not change how cards are ranked — the score is calculated from published fees and benefits, not from what a bank pays.</p>' +

        '<div style="text-align:center"><a class="btn btn--primary btn--lg" href="#/eligibility">Find my card</a></div>' +
        '</div>'
    };
  };

  /* ---------------- /legal/:doc ---------------- */
  var LEGAL = {
    privacy: ['Privacy policy', [
      ['What we collect', 'Your email address and the password you set (handled by our authentication provider — we never see or store the raw password). The profile details you add: name, mobile number, city, employment type, income band and credit score range. The cards you save, the card applications and Share & Earn requests you make, and a record of your rewards and redemptions. If you request a payout, the bank account details and PAN you provide for it. If you buy a gift card, the email address you send it to. If you install the Android app and allow notifications, a device push token used only to send you alerts.'],
      ['Why we collect it', 'To run your account, show you cards and offers, estimate eligibility, track cashback and Share & Earn requests back to you, process payouts, and deliver gift cards you buy. We do not sell personal data.'],
      ['Where it is stored', 'Your account and data are stored with Supabase, our database and authentication provider, on secure cloud infrastructure, not in your browser. Database rules (row-level security) mean each person can read only their own records, and our staff access only what is needed to support you.'],
      ['Who we share it with', 'When you apply for a card, the details you have entered go to the issuing bank so they can process the application. Merchants receive an anonymous tracking identifier for Share & Earn orders, never your name or contact details. Push notifications are delivered through Firebase Cloud Messaging. Gift card confirmation emails are sent through Resend, our email delivery provider. None of these providers may use your data for their own purposes.'],
      ['Credit information', 'Card Crest does not pull your credit report. Eligibility results are estimates calculated from what you tell us. A bank makes a hard enquiry only when you submit a real application to them.'],
      ['Gift card vouchers', 'A gift card\'s code and PIN are encrypted before they are stored, and are only ever decrypted for you, the buyer, when you open your own order. No one else, including anyone with database access, can read them in the clear.'],
      ['How we protect it', 'Connections use HTTPS throughout. Sign-in and passwords are handled by a secure authentication service. We never ask for or store your card number, CVV, PIN or OTP, and we do not sell personal data.'],
      ['How long we keep it', 'We keep your account data for as long as your account is open. Payout and KYC records are kept for as long as the law requires for tax and audit purposes. The rest is deleted once you close your account.'],
      ['Your choices', 'You can edit your profile details at any time from Profile settings. You can ask us to delete your account and the personal data linked to it by writing to support@cardcrest.in, or using Delete account in the app or website\'s Profile settings.'],
      ['Questions or complaints', 'Write to support@cardcrest.in with any privacy question or complaint, and we aim to respond within 30 days.']
    ]],
    terms: ['Terms of use', [
      ['What Card Crest is', 'A discovery, comparison and rewards platform. Card Crest is not a bank, a lender, a broker or a financial adviser, and does not issue any credit card or hold your money.'],
      ['Eligibility results', 'All eligibility results are estimates derived from information you provide. They are not offers of credit and do not bind any bank. Approval, credit limit, interest rate and fees are decided solely by the issuing bank.'],
      ['Cashback', 'Cashback is earned only on purchases we successfully track, and only when the merchant confirms them. Returns, cancellations, part refunds, use of other coupon sites and blocked tracking can all reduce or remove it.'],
      ['Rewards and redemption', 'Confirmed rewards can be redeemed above the stated minimum. We may reverse rewards credited in error or arising from fraudulent or abusive activity.'],
      ['Your account', 'Keep your login details to yourself. You are responsible for activity on your account. We may suspend an account we reasonably believe is being used fraudulently.'],
      ['Account deletion', 'You can delete your account at any time from Profile settings, or by writing to support@cardcrest.in. Deletion is final. If you have an open Share & Earn request, a payout being processed, or an unredeemed reward balance, settle it first so nothing of value is lost.'],
      ['Changes to these terms', 'We may update these terms as Card Crest changes. Continuing to use Card Crest after an update means you accept the revised terms.']
    ]],
    disclaimer: ['Disclaimer', [
      ['Your data is safe with us', 'We protect your information with encrypted connections (HTTPS), password protection handled by a secure sign-in service, and database rules that let each person see only their own records. Card Crest never asks for, or stores, your card number, CVV, PIN or OTP, and we do not sell your personal data. We work hard to keep your data safe, but no website or online service can promise absolute security, so please keep your password private and never share card or contact details with anyone, including in chat.'],
      ['Estimates, not guarantees', 'Card Value Scores, reward projections, eligibility percentages and net value figures are produced by our own model. They are estimates. Nothing on Card Crest is a guarantee of approval, of cashback, of a credit limit or of any financial outcome.'],
      ['Card details change', 'Banks revise fees, reward rates and benefits regularly, sometimes at short notice. Always confirm the current terms on the bank\'s own website before applying.'],
      ['Not financial advice', 'Card Crest provides information and comparison tools. It does not provide financial, tax or legal advice, and does not take your full circumstances into account. Consider getting independent advice before taking on credit.'],
      ['Borrowing responsibly', 'A credit card is borrowing. Interest on revolved balances in India commonly runs from 36% to 48% a year. Rewards never outweigh interest charges. Pay the full statement balance every month.'],
      ['Where things stand today', 'Your account, saved cards, applications and rewards are real and stored on our servers, not simulated in your browser. Applying for a card takes you to the real bank\'s own page. Share & Earn payments currently run in test mode — no real money moves — while we connect a live payment gateway; we will update this notice once that changes.']
    ]],
    cookies: ['Cookie policy', [
      ['What we store', 'Card Crest keeps your sign-in session in your browser\'s local storage, so you stay signed in between visits. Your account data itself — profile, saved cards, applications, transactions and rewards — is stored on our servers, not in your browser.'],
      ['Tracking', 'Card Crest does not set any advertising or analytics tracking cookies. A future version may use affiliate tracking cookies, set by the merchant network, only when you activate a cashback offer — we will update this notice if that changes.'],
      ['Clearing it', 'Clearing your browser\'s storage for this site signs you out. Your account data on our servers is unaffected, and everything reappears the next time you sign in.']
    ]]
  };

  w.CC.Pages.legal = function (params) {
    var doc = LEGAL[params.doc];
    if (!doc) return w.CC.Pages.notFound();
    return {
      title: doc[0] + ' | Card Crest',
      desc: 'Card Crest ' + doc[0].toLowerCase() + ' — how we handle your information, what our estimates mean, and the limits of what this platform does.',
      html: '<div class="wrap section--tight"><div class="prose">' +
        '<h1 class="h1">' + doc[0] + '</h1>' +
        '<p class="muted small" style="margin:10px 0 30px">Last updated ' + UI.date(new Date().toISOString()) + '</p>' +
        doc[1].map(function (s) {
          return '<h2>' + s[0] + '</h2><p>' + UI.esc(s[1]) + '</p>';
        }).join('') +
        '<div class="note" style="margin-top:30px">Questions about any of this? Write to support@cardcrest.in or <a href="#/help">raise a ticket</a>.</div>' +
        '</div></div>'
    };
  };


  /* ---------------- email confirmed (where the link in the sign-up email lands) ---------------- */
  w.CC.Pages.confirmed = function () {
    var state = 'ok';
    try { state = w.sessionStorage.getItem('cc.confirm') || 'ok'; } catch (e) {}
    var bad = state.indexOf('error') === 0;
    var tick = '<svg class="cf-tick" viewBox="0 0 80 80" aria-hidden="true"><circle class="cf-tick__ring" cx="40" cy="40" r="35"/>' +
      '<path class="cf-tick__mark" d="M24 41l11 11 21-24"/></svg>';
    var cross = '<svg class="cf-tick cf-tick--bad" viewBox="0 0 80 80" aria-hidden="true"><circle class="cf-tick__ring" cx="40" cy="40" r="35"/>' +
      '<path class="cf-tick__mark" d="M28 28l24 24M52 28L28 52"/></svg>';
    return {
      title: (bad ? 'Link expired' : 'Email confirmed') + ' | Card Crest',
      html: '<div class="wrap section"><div class="cf-card">' + (bad ? cross : tick) +
        (bad
          ? '<h1 class="h1">This link has expired</h1><p class="lede">The confirmation link was already used or is too old. Log in with your email and password. If that does not work, create the account again.</p>'
          : '<h1 class="h1">Your email id confirmed!</h1><p class="lede">Please login now.</p>') +
        '<div class="row" style="justify-content:center; flex-wrap:wrap; margin-top:22px">' +
        '<a class="btn btn--primary" href="#/login">Log in</a>' + (bad ? '<a class="btn btn--ghost" href="#/signup">Sign up</a>' : '') + '</div></div></div>',
      mount: function () { try { w.sessionStorage.removeItem('cc.confirm'); } catch (e) {} }
    };
  };
  /* ---------------- 404 ---------------- */
  w.CC.Pages.notFound = function () {
    return {
      title: 'Page not found | Card Crest',
      html: '<div class="wrap section" style="text-align:center; max-width:560px">' +
        '<div class="h-display" style="color:var(--crest)">404</div>' +
        '<h1 class="h1" style="margin:10px 0 14px">That page does not exist</h1>' +
        '<p class="lede" style="margin:0 auto 26px">The link may be out of date, or the card or offer may have been withdrawn. Everything else is still where you left it.</p>' +
        '<div class="row" style="justify-content:center; flex-wrap:wrap">' +
        '<a class="btn btn--primary" href="#/">Back to home</a>' +
        '<a class="btn btn--ghost" href="#/cards">Browse cards</a>' +
        '<a class="btn btn--ghost" href="#/help">Get help</a></div></div>'
    };
  };
})(window, document);
