/* ============================================================
   Card Crest — authService.js
   Supabase auth when js/config.js has a project URL + anon key;
   otherwise the local demo accounts. Login, signup, changePassword,
   resetPassword and init return Promises; everything else is sync.
   Supabase users are mirrored into the local store (no password)
   so the rest of the app keeps reading Auth.current() as before.
   ============================================================ */
(function (w) {
  'use strict';
  var S = w.CC.Store;
  var cfg = w.CC_CONFIG || {};
  var sb = null;
  var demoCode = '';
  if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && w.supabase) {
    sb = w.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      // PKCE puts the link's ?code= in the query string; the implicit flow would
      // use the URL hash, which the app's hash router already owns.
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
    });
  }


  /* A password-reset link signs the person in and fires PASSWORD_RECOVERY. Remember it (the page may not be
     ready yet) and tell the app so it can ask for the new password instead of just landing on the home page. */
  var recovering = false;
  var pending = false;
  try { pending = w.sessionStorage.getItem('cc.confirm') === 'pending'; } catch (e) {}
  if (pending) setTimeout(function () { pending = false; try { if (w.sessionStorage.getItem('cc.confirm') === 'pending') w.sessionStorage.removeItem('cc.confirm'); } catch (e) {} }, 15000);
  if (sb) sb.auth.onAuthStateChange(function (event) {
    if (event === 'PASSWORD_RECOVERY') {
      pending = false; try { w.sessionStorage.removeItem('cc.confirm'); } catch (e) {}
      recovering = true; w.dispatchEvent(new CustomEvent('cc:recovery'));
    } else if (event === 'SIGNED_IN' && pending) {
      /* the sign-up email link was opened: the email is confirmed, so show that and ask them to log in */
      pending = false;
      try { w.sessionStorage.setItem('cc.confirm', 'ok'); } catch (e) {}
      setTimeout(function () {
        sb.auth.signOut().then(function () { w.CC.Router.go('/confirmed'); w.CC.App && w.CC.App.paintAuth && w.CC.App.paintAuth(); });
      }, 0);
    }
  });
  w.CC.Sync.init(sb);
  if (w.CC.Market) w.CC.Market.init(sb);
  if (w.CC.Trackers) w.CC.Trackers.init(sb);
  if (w.CC.CatalogLive) w.CC.CatalogLive.init(sb);
  if (w.CC.Staff) w.CC.Staff.init(sb);

  /* Load this user's server-side rows into the local store. */
  function hydrate(u) {
    var jobs = [w.CC.Sync.hydrate(u)];
    if (w.CC.Market) jobs.push(w.CC.Market.load(u));
    if (w.CC.Staff) jobs.push(w.CC.Staff.load(u));
    if (w.CC.CatalogLive && u && u.role === 'admin') jobs.push(w.CC.CatalogLive.publishLocal());
    return Promise.all(jobs).then(function () { return u; });
  }

  function fail(msg) { return { ok: false, error: msg }; }

  /* kind says which email was being sent, so a send failure names the right one instead of always
     saying "confirmation email" (that used to happen even for a failed password-reset or code send). */
  function friendly(err, kind) {
    var m = (err && err.message) || 'Something went wrong. Please try again.';
    if (/invalid login credentials/i.test(m)) return 'Email or password is incorrect.';
    if (/email not confirmed/i.test(m)) return 'Confirm your email first — check your inbox for the link.';
    if (/already registered|already been registered/i.test(m)) return 'An account already uses that email address.';
    if (/rate limit/i.test(m)) return 'Too many attempts. Wait a minute and try again.';
    if (/only request this after|security purposes/i.test(m)) return 'Please wait a minute before asking for another code.';
    if (/error sending (confirmation|recovery|magic|email)|sending .* email|smtp/i.test(m)) {
      var what = kind === 'recovery' ? 'password reset email' : kind === 'code' ? 'verification code' :
        kind === 'emailChange' ? 'confirmation email to your new address' : 'confirmation email';
      /* console.error, not just the toast, so the real reason (bad SMTP auth, wrong host, blocked port...) is
         visible in devtools without reproducing the failure again. */
      console.error('[CardCrest email send failed - ' + (kind || 'confirmation') + ']', m);
      return 'We could not send the ' + what + ' just now (' + m + '). Please try again in a few minutes, or contact Card Crest support if it keeps happening.';
    }
    return m;
  }

  /* Pull the profiles row and mirror it into the local store. */
  function syncUser(authUser) {
    return sb.from('profiles').select('*').eq('id', authUser.id).maybeSingle().then(function (r) {
      var p = r.data || {};
      var meta = authUser.user_metadata || {};
      var row = {
        id: authUser.id,
        name: w.CC.UI.titleCase(p.name || meta.name || authUser.email.split('@')[0]),
        email: authUser.email,
        mobile: p.mobile || meta.mobile || '',
        role: p.role || 'user',
        city: p.city || '',
        employment: p.employment || '',
        income: Number(p.income) || 0,
        credit: Number(p.credit) || 0,
        joined: p.joined || String(authUser.created_at || '').slice(0, 10),
        avatar: p.avatar_url || '',
        active: p.active !== false,
        referredBy: p.referred_by || ''   // set by the database when a friend's code was used (supabase/08_referrals_app.sql)
      };
      row.lastSeen = new Date().toISOString();
      sb.from('profiles').update({ last_seen: row.lastSeen }).eq('id', authUser.id).then(function () {}, function () {});   // quietly; the column comes from supabase/07_user_activity.sql
      var existing = S.find('users', row.id);
      var user = existing ? S.update('users', row.id, row) : S.insert('users', row);
      return user;
    });
  }

  var Auth = {
    remote: !!sb,
    client: sb,

    /* Call once at boot: restores a saved Supabase session. */
    init: function () {
      if (!sb) return Promise.resolve();
      /* Reset link in the "token_hash" form (works from any browser or device, no stored code needed):
         ?token_hash=...&type=recovery. Exchange it for a session, then the app asks for the new password. */
      var pre = Promise.resolve();
      var qs = new URLSearchParams(location.search), th = qs.get('token_hash');
      if (th && qs.get('type') === 'recovery') {
        pre = sb.auth.verifyOtp({ token_hash: th, type: 'recovery' }).then(function (r) {
          history.replaceState(null, '', location.pathname + location.hash);
          if (r.error) Auth.recoveryError = 'That reset link has expired or was already used. Request a new one from Sign in, then Forgot password.';
          else { recovering = true; w.dispatchEvent(new CustomEvent('cc:recovery')); }   // the onAuthStateChange listener above only
          // fires PASSWORD_RECOVERY for the hash-based flow; verifyOtp signs the person in as a plain SIGNED_IN, so without this the
          // app never asks for a new password and the reset link just logs them straight into their existing account.
        }).catch(function () { Auth.recoveryError = 'We could not check that reset link. Request a new one and try again.'; });
      }
      return pre.then(function () { return sb.auth.getSession(); }).then(function (r) {
        if (/[?&]code=/.test(location.search)) { // tidy the one-time code left by an email link
          history.replaceState(null, '', location.pathname + location.hash);
        }
        var s = r.data && r.data.session;
        if (!s) { S.set('session', null); return; }
        return syncUser(s.user).then(hydrate).then(function (u) { S.set('session', u.active ? u.id : null); });
      }).catch(function () { S.set('session', null); });
    },

    current: function () {
      var id = S.get('session');
      return id ? S.find('users', id) : null;
    },
    isAdmin: function () {
      var u = Auth.current();
      return !!u && u.role === 'admin';
    },

    login: function (email, password) {
      email = String(email).trim();
      if (sb) {
        return sb.auth.signInWithPassword({ email: email, password: password }).then(function (r) {
          if (r.error) return fail(friendly(r.error));
          return syncUser(r.data.user).then(hydrate).then(function (u) {
            if (!u.active) {
              return sb.auth.signOut().then(function () {
                return fail('This account has been disabled. Contact support to reopen it.');
              });
            }
            S.set('session', u.id);
            return { ok: true, user: u };
          });
        }).catch(function (e) { return fail(friendly(e)); });
      }
      var u = S.where('users', function (x) {
        return x.email.toLowerCase() === email.toLowerCase();
      })[0];
      if (!u) return Promise.resolve(fail('No account found with that email address.'));
      if (u.password !== password) return Promise.resolve(fail('That password does not match our records.'));
      if (!u.active) return Promise.resolve(fail('This account has been disabled. Contact support to reopen it.'));
      S.update('users', u.id, { lastSeen: new Date().toISOString() });
      S.set('session', u.id);
      return Promise.resolve({ ok: true, user: u });
    },

    signup: function (data) {
      var email = data.email.trim().toLowerCase();
      if (sb) {
        var meta = { name: w.CC.UI.titleCase(data.name).trim(), mobile: data.mobile };
        if (data.referralCode) meta.referral_code = String(data.referralCode).trim().toUpperCase();   // matched to the referrer by the database
        return sb.auth.signUp({
          email: email, password: data.password,
          options: { data: meta, emailRedirectTo: location.origin + location.pathname }
        }).then(function (r) {
          if (r.error) return fail(friendly(r.error, 'confirmation'));
          // Supabase returns an empty identities list for an email that already exists.
          if (r.data.user && r.data.user.identities && !r.data.user.identities.length) {
            return fail('An account already uses that email address.');
          }
          // No session = email confirmation is switched on in the project.
          if (!r.data.session) return { ok: true, confirmEmail: true };
          return syncUser(r.data.user).then(hydrate).then(function (u) {
            S.set('session', u.id);
            return { ok: true, user: u };
          });
        }).catch(function (e) { return fail(friendly(e, 'confirmation')); });
      }
      var exists = S.where('users', function (x) { return x.email.toLowerCase() === email; }).length;
      if (exists) return Promise.resolve(fail('An account already uses that email address.'));
      var u = {
        id: S.uid('u'), name: w.CC.UI.titleCase(data.name).trim(), email: email,
        password: data.password, mobile: data.mobile, role: 'user', city: '',
        employment: '', income: 0, credit: 0,
        joined: new Date().toISOString().slice(0, 10), active: true
      };
      S.insert('users', u);
      S.set('session', u.id);
      w.CC.Notifications.push(u.id, 'system', 'Welcome to Card Crest',
        'Start by checking which cards you are eligible for.');
      /* a friend's code was used: the friend is paid at once (the live site does the same in the database) */
      var used = String(data.referralCode || '').trim().toUpperCase();
      if (used) {
        var friend = S.where('users', function (x) { return x.id !== u.id && w.CC.Auth.referralCode(x) === used; })[0];
        if (friend) {
          var parts = u.name.split(' '), shortName = parts.length > 1 ? parts[0] + ' ' + parts[1].charAt(0).toUpperCase() + '.' : u.name;
          S.insert('referrals', { id: S.uid('r'), userId: friend.id, name: shortName, status: 'successful', reward: w.CC.Referrals.REWARD, createdAt: new Date().toISOString() });
          w.CC.Notifications.push(friend.id, 'referral', 'Referral reward credited',
            shortName + ' joined with your code. ' + w.CC.UI.money(w.CC.Referrals.REWARD) + ' added to your balance.');
        }
      }
      return Promise.resolve({ ok: true, user: u });
    },

    logout: function () {
      S.set('session', null);
      if (w.CC.Staff) w.CC.Staff.clear();
      if (sb) { sb.auth.signOut(); w.CC.Sync.clear(); if (w.CC.Market) w.CC.Market.clear(); }
    },

    resetPassword: function (email) {
      if (!sb) return Promise.resolve({ ok: true });
      return sb.auth.resetPasswordForEmail(String(email).trim(), {
        redirectTo: location.origin + location.pathname
      }).then(function (r) { return r.error ? fail(friendly(r.error, 'recovery')) : { ok: true }; })
        .catch(function (e) { return fail(friendly(e, 'recovery')); });
    },

    /* Real-time "is this email registered?" check for the sign-in page, so Forgot password can tell someone
       straight away instead of only after they submit. Only a true/false comes back (see supabase/14_email_registered.sql). */
    emailExists: function (email) {
      email = String(email || '').trim().toLowerCase();
      if (!email) return Promise.resolve({ ok: true, exists: false });
      if (!sb) {
        var u = S.where('users', function (x) { return x.email.toLowerCase() === email; })[0];
        return Promise.resolve({ ok: true, exists: !!u });
      }
      return sb.rpc('email_registered', { p_email: email }).then(function (r) {
        return r.error ? fail(friendly(r.error)) : { ok: true, exists: r.data === true };
      }).catch(function (e) { return fail(friendly(e)); });
    },

    /* ---- verification code for sensitive changes (email / mobile) ----
       Supabase: a one-time code is emailed to the CURRENT address (the "Magic Link" email template
       must include {{ .Token }}). Demo mode: the code is made locally and shown in the dialog. */
    sendCode: function () {
      var u = Auth.current();
      if (!u) return Promise.resolve(fail('You need to be signed in.'));
      if (sb) {
        return sb.auth.signInWithOtp({ email: u.email, options: { shouldCreateUser: false } })
          .then(function (r) { return r.error ? fail(friendly(r.error, 'code')) : { ok: true, to: u.email }; })
          .catch(function (e) { return fail(friendly(e, 'code')); });
      }
      demoCode = String(Math.floor(100000 + Math.random() * 900000));
      return Promise.resolve({ ok: true, to: u.email, demoCode: demoCode });
    },
    checkCode: function (code) {
      var u = Auth.current();
      code = String(code).replace(/\D/g, '');
      if (!u) return Promise.resolve(fail('You need to be signed in.'));
      if (sb) {
        return sb.auth.verifyOtp({ email: u.email, token: code, type: 'email' })
          .then(function (r) { return r.error ? fail('That code is not right, or it has expired.') : { ok: true }; })
          .catch(function (e) { return fail(friendly(e)); });
      }
      return Promise.resolve(code && code === demoCode ? { ok: true } : fail('That code is not right.'));
    },
    /* Supabase emails a confirmation link to the new address; the login email changes once it is opened. */
    changeEmail: function (newEmail) {
      var u = Auth.current();
      newEmail = String(newEmail).trim().toLowerCase();
      if (!u) return Promise.resolve(fail('You need to be signed in.'));
      if (sb) {
        return sb.auth.updateUser({ email: newEmail }, { emailRedirectTo: location.origin + location.pathname })
          .then(function (r) { return r.error ? fail(friendly(r.error, 'emailChange')) : { ok: true, pending: true }; })
          .catch(function (e) { return fail(friendly(e, 'emailChange')); });
      }
      S.update('users', u.id, { email: newEmail });
      return Promise.resolve({ ok: true });
    },

    updateProfile: function (patch) {
      var u = Auth.current();
      if (patch && typeof patch.name === 'string') patch = Object.assign({}, patch, { name: w.CC.UI.titleCase(patch.name).trim() });
      if (!u) return { ok: false, error: 'You need to be signed in.' };
      if (sb) {
        patch = Object.assign({}, patch);
        delete patch.email; // email changes go through Supabase's confirmation flow, not here
        var remote = {};
        ['name', 'mobile', 'city', 'employment', 'income', 'credit'].forEach(function (k) {
          if (k in patch) remote[k] = patch[k];
        });
        if (Object.keys(remote).length) sb.from('profiles').update(remote).eq('id', u.id);
      }
      S.update('users', u.id, patch);
      return { ok: true, user: Auth.current() };
    },

    /* Profile photo. `blob` is an already-cropped square JPEG (see the profile page).
       Supabase: stored in the public `avatars` bucket under the user's own folder (supabase/03_avatars.sql).
       Demo mode: kept in the browser as a data URL. */
    setAvatar: function (blob) {
      var u = Auth.current();
      if (!u) return Promise.resolve(fail('You need to be signed in.'));
      if (sb) {
        var path = u.id + '/avatar.jpg';
        return sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' })
          .then(function (r) {
            if (r.error) return fail(/bucket not found/i.test(r.error.message)
              ? 'Photo upload is not switched on yet. Run supabase/03_avatars.sql in Supabase.' : friendly(r.error));
            var url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
            return sb.from('profiles').update({ avatar_url: url }).eq('id', u.id).then(function (r2) {
              if (r2.error) return fail(friendly(r2.error));
              S.update('users', u.id, { avatar: url });
              return { ok: true, url: url };
            });
          }).catch(function (e) { return fail(friendly(e)); });
      }
      return new Promise(function (resolve) {
        var fr = new FileReader();
        fr.onload = function () { S.update('users', u.id, { avatar: fr.result }); resolve({ ok: true, url: fr.result }); };
        fr.onerror = function () { resolve(fail('Could not read that image.')); };
        fr.readAsDataURL(blob);
      });
    },

    removeAvatar: function () {
      var u = Auth.current();
      if (!u) return Promise.resolve(fail('You need to be signed in.'));
      if (sb) {
        return sb.storage.from('avatars').remove([u.id + '/avatar.jpg']).then(function () {
          return sb.from('profiles').update({ avatar_url: null }).eq('id', u.id);
        }).then(function (r) {
          if (r && r.error) return fail(friendly(r.error));
          S.update('users', u.id, { avatar: '' });
          return { ok: true };
        }).catch(function (e) { return fail(friendly(e)); });
      }
      S.update('users', u.id, { avatar: '' });
      return Promise.resolve({ ok: true });
    },

    /* Reset-link landing: set the new password (the link already signed the person in). */
    isRecovering: function () { return recovering; },
    setNewPassword: function (newPw) {
      if (!sb) return Promise.resolve(fail('Password reset is not available in demo mode.'));
      return sb.auth.updateUser({ password: newPw }).then(function (r) {
        if (r.error) return fail(friendly(r.error));
        recovering = false; return { ok: true };
      }).catch(function (e) { return fail(friendly(e)); });
    },

    changePassword: function (oldPw, newPw) {
      var u = Auth.current();
      if (!u) return Promise.resolve(fail('You need to be signed in.'));
      if (sb) {
        // Re-verify the current password, then set the new one.
        return sb.auth.signInWithPassword({ email: u.email, password: oldPw }).then(function (r) {
          if (r.error) return fail('Your current password is not correct.');
          return sb.auth.updateUser({ password: newPw }).then(function (r2) {
            return r2.error ? fail(friendly(r2.error)) : { ok: true };
          });
        }).catch(function (e) { return fail(friendly(e)); });
      }
      if (u.password !== oldPw) return Promise.resolve(fail('Your current password is not correct.'));
      S.update('users', u.id, { password: newPw });
      return Promise.resolve({ ok: true });
    },

    /* Permanently deletes the signed-in member's account and data. Needs the current password re-entered first.
       Calls the same delete-account Edge Function the app uses (card-crest-android/supabase/functions/delete-account),
       since both share one Supabase project. It checks check_account_deletable() first and refuses with a clear
       reason while an open Share & Earn request, pending payout or unredeemed reward balance would otherwise be
       lost silently, then deletes the account through GoTrue's admin API. */
    deleteAccount: function (password) {
      var u = Auth.current();
      if (!u) return Promise.resolve(fail('You need to be signed in.'));
      if (sb) {
        return sb.auth.signInWithPassword({ email: u.email, password: password }).then(function (r) {
          if (r.error) return fail('Your password is not correct.');
          var token = r.data && r.data.session && r.data.session.access_token;
          if (!token) return fail('Could not confirm your session. Try again.');
          return fetch(cfg.SUPABASE_URL + '/functions/v1/delete-account', {
            method: 'POST', headers: { Authorization: 'Bearer ' + token }
          }).then(function (resp) {
            if (resp.ok) { Auth.logout(); return { ok: true }; }
            return resp.text().then(function (t) { return fail(t || 'Could not delete the account. Try again.'); });
          }, function () { return fail('Could not reach the server. Try again.'); });
        }).catch(function (e) { return fail(friendly(e)); });
      }
      if (u.password !== password) return Promise.resolve(fail('Your password is not correct.'));
      S.remove('users', u.id);
      Auth.logout();
      return Promise.resolve({ ok: true });
    },

    /* Add a friend's code after sign up, the same as the app's "Have a friend's code?" box. The friend is paid once,
       and a member can only ever use one code (the database checks it, so the app and the website agree). */
    applyReferral: function (code) {
      var u = Auth.current();
      code = String(code || '').trim().toUpperCase();
      if (!u) return Promise.resolve(fail('Sign in first.'));
      if (!/^CC-[A-Z]{0,6}-[A-Z0-9]{4}$/.test(code)) return Promise.resolve(fail('That does not look like a Card Crest code. It looks like CC-RAVI-1A2B.'));
      if (u.referredBy) return Promise.resolve(fail('You have already used a referral code.'));
      if (code === Auth.referralCode(u)) return Promise.resolve(fail('You cannot use your own code.'));
      if (sb) {
        return sb.rpc('apply_referral_code', { p: { code: code } }).then(function (r) {
          if (r.error) {
            var m = r.error.message || '';
            if (/could not find the function|apply_referral_code/i.test(m) && /find|schema cache/i.test(m)) m = 'Referral codes are not switched on for this project yet. Run supabase/08_referrals_app.sql in Supabase.';
            return fail(m || 'Could not use that code. Try again.');
          }
          S.update('users', u.id, { referredBy: code });
          return { ok: true };
        }, function () { return fail('Could not reach the server. Try again.'); });
      }
      var friend = S.where('users', function (x) { return x.id !== u.id && Auth.referralCode(x) === code; })[0];
      if (!friend) return Promise.resolve(fail('We could not find that code. Check it and try again.'));
      var parts = String(u.name || '').split(' '), shortName = parts.length > 1 ? parts[0] + ' ' + parts[1].charAt(0).toUpperCase() + '.' : u.name;
      S.insert('referrals', { id: S.uid('r'), userId: friend.id, name: shortName, status: 'successful', reward: w.CC.Referrals.REWARD, createdAt: new Date().toISOString() });
      w.CC.Notifications.push(friend.id, 'referral', 'Referral reward credited',
        shortName + ' joined with your code. ' + w.CC.UI.money(w.CC.Referrals.REWARD) + ' added to your balance.');
      S.update('users', u.id, { referredBy: friend.id });
      return Promise.resolve({ ok: true });
    },

    referralCode: function (user) {
      var first = (user.name || 'user').split(' ')[0].toUpperCase().replace(/[^A-Z]/g, '');
      return 'CC-' + first.slice(0, 6) + '-' + user.id.slice(-4).toUpperCase();
    },

    /* Gate a route. Returns true if allowed, otherwise redirects. */
    require: function (adminOnly) {
      var u = Auth.current();
      if (!u) {
        w.CC.UI.toast('Sign in to continue', 'error');
        w.CC.Router.go('/login?next=' + encodeURIComponent(location.pathname + location.search));
        return false;
      }
      if (adminOnly && u.role !== 'admin') {
        w.CC.UI.toast('That area is for Card Crest staff', 'error');
        w.CC.Router.go('/dashboard');
        return false;
      }
      return true;
    }
  };

  w.CC.Auth = Auth;
})(window);
