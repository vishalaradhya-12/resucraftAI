/**
 * ResuCraft production shell
 * Accounts, cloud save, ₹99 Pro billing and privacy-safe telemetry.
 *
 * Everything is feature-flagged from /api/config. Until Supabase/Razorpay
 * credentials are configured on the server, the app remains local-first and
 * this module does not pretend that accounts, sync or payments are live.
 */
(function () {
  'use strict';

  const SESSION_KEY = 'resucraft_auth_session';
  const PKCE_KEY = 'resucraft_pkce_verifier';
  const ANON_KEY = 'resucraft_anonymous_id';
  const TELEMETRY_OPT_OUT_KEY = 'resucraft_telemetry_opt_out';
  const CLOUD_CACHE_PREFIX = 'resucraft_cloud_cache_';
  const OUTBOX_PREFIX = 'resucraft_cloud_outbox_';

  const state = {
    app: null,
    config: null,
    session: null,
    user: null,
    entitlement: { plan: 'free', isPro: false, status: 'free', accessUntil: null },
    cloudResume: null,
    cloudStatus: 'local',
    lastSavedHash: '',
    saveTimer: null,
    syncInFlight: false,
    importDecisionMadeFor: '',
    cloudSyncApproved: false,
    suppressListSync: false,
    listSyncTimer: null,
    lastProfileId: '',
    lastScoreBucket: '',
    checkoutInFlight: false
  };

  function $(id) { return document.getElementById(id); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function storageGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch { /* private mode */ }
  }
  function storageRemove(key) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }
  function randomId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }
  function anonymousId() {
    let id = storageGet(ANON_KEY);
    if (!id) {
      id = randomId();
      storageSet(ANON_KEY, id);
    }
    return id;
  }
  function telemetryOptedOut() {
    return storageGet(TELEMETRY_OPT_OUT_KEY) === 'true' ||
      navigator.doNotTrack === '1' ||
      window.doNotTrack === '1';
  }
  function toast(message, type = 'info') {
    if (state.app && typeof state.app.showToast === 'function') state.app.showToast(message, type);
  }
  function hashString(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return String(hash >>> 0);
  }
  function base64Url(bytes) {
    let binary = '';
    bytes.forEach(byte => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  async function pkceChallenge() {
    const verifierBytes = new Uint8Array(48);
    window.crypto.getRandomValues(verifierBytes);
    const verifier = base64Url(verifierBytes);
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    storageSet(PKCE_KEY, verifier);
    return base64Url(new Uint8Array(digest));
  }
  function cleanAuthUrl() {
    const url = new URL(window.location.href);
    ['code', 'error', 'error_code', 'error_description'].forEach(key => url.searchParams.delete(key));
    window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
  }
  function saveSession(session) {
    state.session = session;
    state.user = session && session.user ? session.user : state.user;
    if (session) storageSet(SESSION_KEY, JSON.stringify(session));
    else storageRemove(SESSION_KEY);
  }
  function loadStoredSession() {
    try {
      const parsed = JSON.parse(storageGet(SESSION_KEY) || 'null');
      if (parsed && parsed.access_token && parsed.refresh_token) {
        state.session = parsed;
        state.user = parsed.user || null;
      }
    } catch { /* ignore corrupt local session */ }
  }
  function accessToken() {
    return state.session && state.session.access_token ? state.session.access_token : '';
  }
  function authHeaders(extra = {}) {
    const headers = { ...extra };
    if (state.config && state.config.supabasePublishableKey) {
      headers.apikey = state.config.supabasePublishableKey;
    }
    if (accessToken()) headers.Authorization = `Bearer ${accessToken()}`;
    return headers;
  }

  async function fetchJson(url, options = {}) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data.message || data.error_description || data.error || `Request failed (${response.status})`);
      err.status = response.status;
      err.code = data.error;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function loadConfig() {
    try {
      const data = await fetchJson('/api/config', { headers: { Accept: 'application/json' } });
      state.config = data.config || null;
    } catch {
      state.config = {
        accountsEnabled: false,
        cloudSyncEnabled: false,
        paymentsEnabled: false,
        telemetryEnabled: false,
        googleAuthEnabled: false,
        requireAuthForAi: false
      };
    }
    return state.config;
  }

  async function exchangePkceCode(code) {
    const verifier = storageGet(PKCE_KEY);
    if (!verifier) throw new Error('This sign-in link was opened in a different browser. Request a new link here.');
    const data = await fetchJson(`${state.config.supabaseUrl}/auth/v1/token?grant_type=pkce`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ auth_code: code, code_verifier: verifier })
    });
    storageRemove(PKCE_KEY);
    saveSession(data);
    return data;
  }

  async function refreshSessionIfNeeded(force = false) {
    if (!state.session || !state.config || !state.config.accountsEnabled) return false;
    const expiresAt = Number(state.session.expires_at || 0) * 1000;
    if (!force && expiresAt && expiresAt - Date.now() > 60_000) return true;
    try {
      const data = await fetchJson(`${state.config.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ refresh_token: state.session.refresh_token })
      });
      saveSession(data);
      return true;
    } catch {
      saveSession(null);
      state.user = null;
      return false;
    }
  }

  async function loadUser() {
    if (!state.session) return null;
    await refreshSessionIfNeeded(false);
    if (!state.session) return null;
    try {
      const user = await fetchJson(`${state.config.supabaseUrl}/auth/v1/user`, {
        headers: authHeaders()
      });
      state.user = user;
      state.session.user = user;
      saveSession(state.session);
      return user;
    } catch {
      saveSession(null);
      state.user = null;
      return null;
    }
  }

  async function supabaseRest(path, options = {}) {
    await refreshSessionIfNeeded(false);
    return fetchJson(`${state.config.supabaseUrl}/rest/v1/${path}`, {
      method: options.method || 'GET',
      headers: authHeaders({
        'Content-Type': 'application/json',
        ...(options.prefer ? { Prefer: options.prefer } : {})
      }),
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
  }

  function setCloudStatus(status, detail = '') {
    state.cloudStatus = status;
    const labels = {
      local: 'Local only',
      signed_out: 'Sign in to sync',
      checking: 'Checking cloud…',
      syncing: 'Syncing…',
      synced: 'Cloud saved',
      offline: 'Offline — will retry',
      conflict: 'Cloud conflict',
      error: 'Cloud save needs attention',
      setup: 'Accounts not enabled yet'
    };
    document.querySelectorAll('[data-cloud-status]').forEach(el => {
      el.hidden = !(state.config && state.config.accountsEnabled);
      el.textContent = detail || labels[status] || status;
      el.dataset.state = status;
    });
    const accountButton = $('btn-account');
    if (accountButton) {
      accountButton.dataset.cloudStatus = status;
    }
  }

  function renderAccountState() {
    const config = state.config || {};
    const signedIn = Boolean(state.user);
    const accountButton = $('btn-account');
    if (accountButton) {
      accountButton.hidden = !config.accountsEnabled;
      accountButton.textContent = signedIn
        ? (state.entitlement.isPro ? 'Account · Pro' : 'Account')
        : 'Sign in';
      accountButton.title = signedIn
        ? `Signed in as ${state.user.email || 'your account'}`
        : 'Sign in for cloud save and Pro';
    }
    const toolsAccount = $('btn-open-account');
    if (toolsAccount) {
      toolsAccount.hidden = !config.accountsEnabled;
      toolsAccount.textContent = signedIn
        ? (state.entitlement.isPro ? 'Account & Pro' : 'Account & Upgrade to Pro')
        : 'Sign in / Pro';
    }
    const accountSeparator = $('account-menu-separator');
    if (accountSeparator) accountSeparator.hidden = !config.accountsEnabled;
    const aiPolicy = config.paymentsEnabled && config.aiEntitlementMode === 'enforce'
      ? `Free includes ${Number(config.aiFreeMonthlyRequests || 0)} owner-funded AI requests per month. Pro is unlimited for normal human use, with no counters. Local tools remain available without AI.`
      : config.accountsEnabled
        ? 'Cloud save is optional. Pro payments are not enabled until checkout is configured; local tools remain available in guest mode.'
        : '';
    document.querySelectorAll('[data-ai-policy]').forEach(el => { el.textContent = aiPolicy; });

    const setup = $('account-setup-state');
    const signedOut = $('account-signed-out');
    const signedInPanel = $('account-signed-in');
    if (setup) setup.hidden = Boolean(config.accountsEnabled);
    if (signedOut) signedOut.hidden = !config.accountsEnabled || signedIn;
    if (signedInPanel) signedInPanel.hidden = !config.accountsEnabled || !signedIn;

    const google = $('btn-account-google');
    if (google) google.hidden = !config.googleAuthEnabled;

    if (signedIn) {
      const email = $('account-email');
      if (email) email.textContent = state.user.email || 'Signed in';
      const plan = $('account-plan');
      if (plan) {
        plan.textContent = state.entitlement.isPro
          ? `Pro · ₹99/month${state.entitlement.accessUntil ? ` · access until ${new Date(state.entitlement.accessUntil).toLocaleDateString()}` : ''}${state.entitlement.cancelAtPeriodEnd ? ' · cancels at cycle end' : ''}`
          : 'Free plan';
      }
      const upgrade = $('btn-upgrade-pro');
      if (upgrade) {
        upgrade.hidden = state.entitlement.isPro;
        upgrade.disabled = !config.paymentsEnabled;
        upgrade.textContent = config.paymentsEnabled
          ? 'Upgrade to Pro — ₹99/month'
          : 'Pro payments not enabled yet';
      }
      const cancel = $('btn-cancel-pro');
      if (cancel) cancel.hidden = !state.entitlement.isPro || state.entitlement.cancelAtPeriodEnd;
    }
    document.querySelectorAll('[data-telemetry-opt-out]').forEach(toggle => {
      toggle.checked = telemetryOptedOut();
    });
  }

  function openAccount() {
    renderAccountState();
    const modal = $('modal-account');
    if (!modal) return;
    modal.style.display = 'flex';
    const importPanel = $('account-import-panel');
    const preferred = importPanel && !importPanel.hidden
      ? importPanel.querySelector('button')
      : state.user
        ? $('btn-cloud-save-now')
        : state.config && state.config.accountsEnabled
          ? $('account-email-input')
          : $('btn-close-account-modal');
    if (preferred) preferred.focus();
  }
  function closeAccount() {
    const modal = $('modal-account');
    if (modal) modal.style.display = 'none';
  }

  async function sendMagicLink(email) {
    const challenge = await pkceChallenge();
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const url = `${state.config.supabaseUrl}/auth/v1/otp?redirect_to=${encodeURIComponent(redirectTo)}`;
    await fetchJson(url, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        email,
        create_user: true,
        code_challenge: challenge,
        code_challenge_method: 's256'
      })
    });
  }

  async function startGoogleSignIn() {
    const challenge = await pkceChallenge();
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const params = new URLSearchParams({
      provider: 'google',
      redirect_to: redirectTo,
      code_challenge: challenge,
      code_challenge_method: 's256'
    });
    window.location.assign(`${state.config.supabaseUrl}/auth/v1/authorize?${params.toString()}`);
  }

  async function loadEntitlement() {
    if (!state.user) {
      state.entitlement = { plan: 'free', isPro: false, status: 'free', accessUntil: null };
      return state.entitlement;
    }
    try {
      const data = await fetchJson('/api/billing', {
        headers: { Authorization: `Bearer ${accessToken()}` }
      });
      state.entitlement = data.entitlement || state.entitlement;
      if (state.config) state.config.paymentsEnabled = Boolean(data.paymentsEnabled);
    } catch {
      state.entitlement = { plan: 'free', isPro: false, status: 'unknown', accessUntil: null };
    }
    renderAccountState();
    return state.entitlement;
  }

  function workspaceSnapshot() {
    const app = state.app;
    if (!app) return null;
    if (typeof app.syncInlineEdits === 'function') app.syncInlineEdits();
    return {
      title: String((app.resumeData && app.resumeData.name) || 'My Resume').slice(0, 160),
      resume_data: clone(app.resumeData || {}),
      jd_text: String(app.jdText || '').slice(0, 30000),
      template: (window.resumeTemplates && window.resumeTemplates.currentTemplate) || 'classic-ats',
      settings: {
        profileId: isMeaningfulLocalResume() ? 'custom' : (app.currentProfileId || 'custom'),
        aiConsent: Boolean(app.aiConsent)
      },
      schema_version: 1
    };
  }

  function isMeaningfulLocalResume() {
    const app = state.app;
    if (!app || !app.resumeData) return false;
    if (app.currentProfileId === 'custom' || app.isCustomResume) return true;
    if (app.currentProfileId !== 'blank') return false;
    const data = app.resumeData;
    return Boolean(
      (data.name && data.name !== 'Your Full Name') ||
      data.email || data.phone || data.summary ||
      (data.experience || []).length ||
      (data.projects || []).length ||
      (data.education || []).length
    );
  }

  function applyCloudResume(row) {
    const app = state.app;
    if (!app || !row) return;
    state.cloudResume = row;
    app.resumeData = clone(row.resume_data || {});
    app.jdText = row.jd_text || '';
    app.currentProfileId = 'custom';
    app.isCustomResume = true;
    app.hasUserLoadedResume = true;
    const jd = $('jd-input-text');
    const scannerJd = $('scanner-jd-input');
    if (jd) jd.value = app.jdText;
    if (scannerJd) scannerJd.value = app.jdText;
    if (row.template && window.resumeTemplates) window.resumeTemplates.setTemplate(row.template);
    app.populateEditor();
    app.runATSAnalysis();
    app.renderResumePreview();
    if (typeof app.updateProfileStatusUI === 'function') app.updateProfileStatusUI();
    state.lastSavedHash = hashString(JSON.stringify(workspaceSnapshot()));
    state.cloudSyncApproved = true;
    state.importDecisionMadeFor = state.user.id;
    storageSet(`${CLOUD_CACHE_PREFIX}${state.user.id}`, JSON.stringify(row));
    setCloudStatus('synced');
  }

  async function fetchCloudResume() {
    const rows = await supabaseRest(
      'resumes?select=*&is_primary=eq.true&deleted_at=is.null&order=updated_at.desc&limit=1'
    );
    return Array.isArray(rows) ? rows[0] || null : null;
  }

  async function saveWorkspaceNow(options = {}) {
    if (!state.user || !state.config.cloudSyncEnabled || state.syncInFlight) return false;
    if (!state.cloudSyncApproved && !options.importApproved) return false;
    // Never upload the sample profile, even on a forced/manual save.
    if (!isMeaningfulLocalResume()) return false;
    const snapshot = workspaceSnapshot();
    const snapshotHash = hashString(JSON.stringify(snapshot));
    if (!options.force && snapshotHash === state.lastSavedHash) return true;

    state.syncInFlight = true;
    setCloudStatus('syncing');
    try {
      let row;
      if (state.cloudResume && state.cloudResume.id) {
        const baseRevision = Number(state.cloudResume.revision || 1);
        const rows = await supabaseRest(
          `resumes?id=eq.${encodeURIComponent(state.cloudResume.id)}&revision=eq.${baseRevision}`,
          {
            method: 'PATCH',
            prefer: 'return=representation',
            body: {
              ...snapshot,
              revision: baseRevision + 1,
              client_revision: Date.now()
            }
          }
        );
        row = Array.isArray(rows) ? rows[0] : null;
        if (!row) {
          setCloudStatus('conflict');
          track('cloud_conflict', { kind: 'resume', plan: state.entitlement.plan });
          showConflictPrompt();
          return false;
        }
      } else {
        const rows = await supabaseRest('resumes', {
          method: 'POST',
          prefer: 'return=representation',
          body: {
            ...snapshot,
            user_id: state.user.id,
            is_primary: true,
            revision: 1,
            client_revision: Date.now()
          }
        });
        row = Array.isArray(rows) ? rows[0] : rows;
      }
      state.cloudResume = row;
      state.lastSavedHash = snapshotHash;
      storageSet(`${CLOUD_CACHE_PREFIX}${state.user.id}`, JSON.stringify(row));
      storageRemove(`${OUTBOX_PREFIX}${state.user.id}`);
      setCloudStatus('synced');
      track('cloud_saved', { kind: 'resume', plan: state.entitlement.plan });
      return true;
    } catch (err) {
      storageSet(`${OUTBOX_PREFIX}${state.user.id}`, JSON.stringify({
        snapshot,
        savedAt: new Date().toISOString()
      }));
      setCloudStatus(navigator.onLine ? 'error' : 'offline');
      if (options.notify) toast('Cloud save failed. Your local draft is still here and will retry.', 'error');
      return false;
    } finally {
      state.syncInFlight = false;
    }
  }

  function scheduleCloudSave() {
    if (!state.user || !state.config.cloudSyncEnabled || !state.cloudSyncApproved) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => saveWorkspaceNow(), 1800);
  }

  async function syncLocalLists() {
    if (!state.user || !state.config.cloudSyncEnabled || !state.app || !state.cloudSyncApproved) return;
    const versions = state.app.readLocalList('resucraft_versions').slice(0, 30);
    const applications = state.app.readLocalList('resucraft_applications').slice(0, 200);
    try {
      if (versions.length) {
        await supabaseRest('resume_versions?on_conflict=user_id,client_id', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: versions.map(version => ({
            user_id: state.user.id,
            ...(state.cloudResume ? { resume_id: state.cloudResume.id } : {}),
            client_id: String(version.id),
            label: String(version.name || 'Saved version').slice(0, 200),
            resume_data: version.resumeData || {},
            jd_text: String(version.jdText || '').slice(0, 30000)
          }))
        });
      }
      if (applications.length) {
        await supabaseRest('applications?on_conflict=user_id,client_id', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: applications.map(app => ({
            user_id: state.user.id,
            client_id: String(app.id),
            role: String(app.role || '').slice(0, 200),
            company: String(app.company || '').slice(0, 200),
            status: ['Saved', 'Applied', 'Interview', 'Offer', 'Rejected'].includes(app.status)
              ? app.status : 'Saved',
            applied_on: /^\d{4}-\d{2}-\d{2}$/.test(app.date || '') ? app.date : null,
            notes: String(app.notes || '').slice(0, 4000)
          }))
        });
      }
    } catch {
      setCloudStatus(navigator.onLine ? 'error' : 'offline');
    }
  }

  async function syncListChanges(key, previous, next) {
    if (!state.user || !state.config.cloudSyncEnabled || !state.cloudSyncApproved) return;
    const table = key === 'resucraft_versions' ? 'resume_versions' : 'applications';
    const nextIds = new Set((next || []).map(item => String(item.id)));
    const removedIds = (previous || [])
      .map(item => String(item.id))
      .filter(id => id && !nextIds.has(id));
    try {
      await syncLocalLists();
      for (const clientId of removedIds) {
        await supabaseRest(
          `${table}?user_id=eq.${encodeURIComponent(state.user.id)}&client_id=eq.${encodeURIComponent(clientId)}`,
          { method: 'DELETE', prefer: 'return=minimal' }
        );
      }
      if (removedIds.length) track('cloud_saved', { kind: table === 'resume_versions' ? 'versions' : 'applications', plan: state.entitlement.plan });
    } catch {
      setCloudStatus(navigator.onLine ? 'error' : 'offline');
    }
  }

  function installLocalListSync() {
    const app = state.app;
    if (!app || app.__resucraftCloudListSyncInstalled) return;
    app.__resucraftCloudListSyncInstalled = true;
    const originalWriteLocalList = app.writeLocalList.bind(app);
    app.writeLocalList = function (key, value) {
      const previous = ['resucraft_versions', 'resucraft_applications'].includes(key)
        ? app.readLocalList(key)
        : null;
      originalWriteLocalList(key, value);
      if (previous && !state.suppressListSync && state.user && state.cloudSyncApproved) {
        clearTimeout(state.listSyncTimer);
        state.listSyncTimer = setTimeout(() => syncListChanges(key, previous, value), 600);
      }
    };
  }

  async function loadCloudListsIntoLocal() {
    if (!state.user || !state.app) return;
    try {
      const [versions, applications] = await Promise.all([
        supabaseRest('resume_versions?select=*&order=created_at.desc&limit=30'),
        supabaseRest('applications?select=*&order=updated_at.desc&limit=200')
      ]);
      const localVersions = state.app.readLocalList('resucraft_versions');
      const versionMap = new Map(localVersions.map(v => [String(v.id), v]));
      (versions || []).forEach(v => {
        if (!versionMap.has(String(v.client_id))) {
          versionMap.set(String(v.client_id), {
            id: String(v.client_id),
            name: v.label,
            createdAt: v.created_at,
            jdText: v.jd_text || '',
            resumeData: v.resume_data || {}
          });
        }
      });
      state.suppressListSync = true;
      try {
        state.app.writeLocalList('resucraft_versions', Array.from(versionMap.values()).slice(0, 30));
      } finally {
        state.suppressListSync = false;
      }

      const localApps = state.app.readLocalList('resucraft_applications');
      const appMap = new Map(localApps.map(a => [String(a.id), a]));
      (applications || []).forEach(a => {
        if (!appMap.has(String(a.client_id))) {
          appMap.set(String(a.client_id), {
            id: String(a.client_id),
            role: a.role,
            company: a.company,
            status: a.status,
            date: a.applied_on || String(a.created_at || '').slice(0, 10),
            notes: a.notes || ''
          });
        }
      });
      state.suppressListSync = true;
      try {
        state.app.writeLocalList('resucraft_applications', Array.from(appMap.values()).slice(0, 200));
      } finally {
        state.suppressListSync = false;
      }
    } catch {
      setCloudStatus(navigator.onLine ? 'error' : 'offline');
    }
  }

  function showImportPrompt(cloudRow) {
    const panel = $('account-import-panel');
    if (!panel) return;
    panel.hidden = false;
    panel.innerHTML = `
      <strong>Choose what to keep</strong>
      <p>${cloudRow
        ? 'This browser and your cloud account both have a resume. Nothing will be overwritten until you choose.'
        : 'This browser has a local resume, job description, saved versions or tracker entries. Upload them to your account?'}</p>
      <div class="account-actions">
        ${cloudRow ? '<button type="button" class="btn btn-primary btn-sm" id="btn-cloud-use-cloud">Use cloud resume</button>' : ''}
        <button type="button" class="btn ${cloudRow ? 'btn-secondary' : 'btn-primary'} btn-sm" id="btn-cloud-import-local">
          ${cloudRow ? 'Keep this browser version' : 'Upload local work'}
        </button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-cloud-import-later">Decide later</button>
      </div>`;
    const useCloud = $('btn-cloud-use-cloud');
    if (useCloud) useCloud.addEventListener('click', async () => {
      panel.hidden = true;
      state.importDecisionMadeFor = state.user.id;
      applyCloudResume(cloudRow);
      await loadCloudListsIntoLocal();
      toast('Cloud resume loaded.', 'success');
    });
    $('btn-cloud-import-local').addEventListener('click', async () => {
      panel.hidden = true;
      state.importDecisionMadeFor = state.user.id;
      state.cloudSyncApproved = true;
      state.cloudResume = cloudRow || null;
      const saved = !isMeaningfulLocalResume() ||
        await saveWorkspaceNow({ force: true, notify: true, importApproved: true });
      await syncLocalLists();
      if (saved) toast('Your work is now saved to your account.', 'success');
    });
    $('btn-cloud-import-later').addEventListener('click', () => {
      panel.hidden = true;
      state.importDecisionMadeFor = state.user.id;
      state.cloudSyncApproved = false;
      setCloudStatus('local', 'Cloud import paused');
    });
    openAccount();
  }

  function showConflictPrompt() {
    const panel = $('account-import-panel');
    if (!panel) return;
    panel.hidden = false;
    panel.innerHTML = `
      <strong>Cloud conflict</strong>
      <p>Your resume changed on another device. Keep this browser version, or load the newer cloud version?</p>
      <div class="account-actions">
        <button type="button" class="btn btn-primary btn-sm" id="btn-conflict-keep-mine">Keep mine</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-conflict-use-cloud">Use cloud</button>
      </div>`;
    $('btn-conflict-keep-mine').addEventListener('click', async () => {
      panel.hidden = true;
      state.cloudSyncApproved = true;
      const latest = await fetchCloudResume();
      state.cloudResume = latest;
      await saveWorkspaceNow({ force: true, notify: true, importApproved: true });
      await syncLocalLists();
    });
    $('btn-conflict-use-cloud').addEventListener('click', async () => {
      panel.hidden = true;
      const latest = await fetchCloudResume();
      if (latest) applyCloudResume(latest);
    });
    openAccount();
  }

  function applyWorkspaceSnapshot(snapshot) {
    const app = state.app;
    if (!app || !snapshot || !snapshot.resume_data) return false;
    app.resumeData = clone(snapshot.resume_data || {});
    app.jdText = snapshot.jd_text || '';
    app.currentProfileId = 'custom';
    app.isCustomResume = true;
    app.hasUserLoadedResume = true;
    const jd = $('jd-input-text');
    const scannerJd = $('scanner-jd-input');
    if (jd) jd.value = app.jdText;
    if (scannerJd) scannerJd.value = app.jdText;
    if (snapshot.template && window.resumeTemplates) window.resumeTemplates.setTemplate(snapshot.template);
    app.populateEditor();
    app.runATSAnalysis();
    app.renderResumePreview();
    if (typeof app.updateProfileStatusUI === 'function') app.updateProfileStatusUI();
    return isMeaningfulLocalResume();
  }

  async function afterSignIn(method = 'email') {
    if (!state.user) return;
    setCloudStatus('checking');
    await loadEntitlement();
    track('account_signed_in', { method, plan: state.entitlement.plan });
    renderAccountState();

    let cloudRow = null;
    try {
      cloudRow = await fetchCloudResume();
    } catch {
      setCloudStatus(navigator.onLine ? 'error' : 'offline');
      return;
    }
    state.cloudResume = cloudRow;
    state.cloudSyncApproved = false;
    let recoveredOutbox = false;
    if (!isMeaningfulLocalResume()) {
      try {
        const outbox = JSON.parse(storageGet(`${OUTBOX_PREFIX}${state.user.id}`) || 'null');
        if (outbox && outbox.snapshot) recoveredOutbox = applyWorkspaceSnapshot(outbox.snapshot);
      } catch { /* ignore corrupt outbox */ }
    }
    const localMeaningful = isMeaningfulLocalResume();
    const localLists = state.app &&
      (state.app.readLocalList('resucraft_versions').length ||
       state.app.readLocalList('resucraft_applications').length);

    if (cloudRow && !localMeaningful) {
      applyCloudResume(cloudRow);
      await loadCloudListsIntoLocal();
      toast('Signed in. Your cloud resume is loaded.', 'success');
      return;
    }
    if (localMeaningful || localLists) {
      if (cloudRow && localMeaningful) {
        const localHash = hashString(JSON.stringify(workspaceSnapshot()));
        const cloudHash = hashString(JSON.stringify({
          title: cloudRow.title,
          resume_data: cloudRow.resume_data,
          jd_text: cloudRow.jd_text,
          template: cloudRow.template,
          settings: cloudRow.settings,
          schema_version: cloudRow.schema_version
        }));
        if (localHash === cloudHash) {
          state.lastSavedHash = localHash;
          state.cloudSyncApproved = true;
          state.importDecisionMadeFor = state.user.id;
          if (recoveredOutbox) storageRemove(`${OUTBOX_PREFIX}${state.user.id}`);
          setCloudStatus('synced');
          await loadCloudListsIntoLocal();
          return;
        }
      }
      if (state.importDecisionMadeFor !== state.user.id) {
        showImportPrompt(cloudRow);
      } else {
        setCloudStatus('local', 'Cloud import paused');
      }
      return;
    }
    state.cloudSyncApproved = true;
    state.importDecisionMadeFor = state.user.id;
    await loadCloudListsIntoLocal();
    setCloudStatus(cloudRow ? 'synced' : 'local', cloudRow ? 'Cloud saved' : 'Signed in · cloud ready');
  }

  async function signOut() {
    if (!state.user) return;
    const clearBrowser = window.confirm(
      'Sign out and clear your resume, saved versions and tracker from this browser? Your cloud copy stays in your account.'
    );
    if (!clearBrowser) return;
    const userId = state.user.id;
    try {
      await fetch(`${state.config.supabaseUrl}/auth/v1/logout`, {
        method: 'POST',
        headers: authHeaders()
      });
    } catch { /* local sign-out still proceeds */ }
    clearTimeout(state.saveTimer);
    clearTimeout(state.listSyncTimer);
    saveSession(null);
    state.user = null;
    state.cloudResume = null;
    state.lastSavedHash = '';
    state.importDecisionMadeFor = '';
    state.cloudSyncApproved = false;
    state.entitlement = { plan: 'free', isPro: false, status: 'free', accessUntil: null };
    storageRemove(`${CLOUD_CACHE_PREFIX}${userId}`);
    storageRemove(`${OUTBOX_PREFIX}${userId}`);
    if (state.app) {
      state.suppressListSync = true;
      try {
        state.app.writeLocalList('resucraft_versions', []);
        state.app.writeLocalList('resucraft_applications', []);
      } finally {
        state.suppressListSync = false;
      }
      state.app.isCustomResume = false;
      state.app.hasUserLoadedResume = false;
      state.app.loadSampleProfile('vishal_aradhya');
    }
    setCloudStatus('signed_out');
    renderAccountState();
    closeAccount();
    toast('Signed out. This browser copy was cleared.', 'success');
  }

  function loadRazorpayCheckout() {
    if (window.Razorpay) return Promise.resolve(window.Razorpay);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => window.Razorpay ? resolve(window.Razorpay) : reject(new Error('Checkout unavailable'));
      script.onerror = () => reject(new Error('Checkout could not load'));
      document.head.appendChild(script);
    });
  }

  async function startCheckout() {
    if (state.checkoutInFlight) return;
    if (!state.user) {
      openAccount();
      toast('Sign in first so Pro is attached to your account.', 'info');
      return;
    }
    if (!state.config.paymentsEnabled) {
      toast('Pro payments are not enabled yet.', 'info');
      return;
    }
    state.checkoutInFlight = true;
    track('checkout_started', { plan: state.entitlement.plan });
    try {
      const data = await fetchJson('/api/billing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken()}`
        },
        body: JSON.stringify({ action: 'checkout' })
      });
      if (data.alreadyPro) {
        state.entitlement = data.entitlement;
        renderAccountState();
        toast('You already have Pro.', 'success');
        return;
      }
      const Razorpay = await loadRazorpayCheckout();
      const checkout = new Razorpay({
        key: data.checkout.keyId,
        subscription_id: data.checkout.subscriptionId,
        name: 'ResuCraft Pro',
        description: 'Unlimited normal use · ₹99/month · cancel anytime',
        prefill: { email: state.user.email || '' },
        theme: { color: '#0284c7' },
        handler: async response => {
          try {
            const verified = await fetchJson('/api/billing', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken()}`
              },
              body: JSON.stringify({ action: 'verify', ...response })
            });
            state.entitlement = verified.entitlement;
            renderAccountState();
            track('checkout_completed', { plan: 'pro' });
            toast('Pro is active. Unlimited normal use, no counters.', 'success');
          } catch (err) {
            toast(err.message || 'Payment verification failed. Refresh billing status in a minute.', 'error');
            await loadEntitlement();
          }
        },
        modal: {
          ondismiss: () => { state.checkoutInFlight = false; }
        }
      });
      checkout.on('payment.failed', () => {
        toast('Payment did not complete. You have not been upgraded.', 'error');
      });
      checkout.open();
    } catch (err) {
      toast(err.message || 'Checkout is temporarily unavailable.', 'error');
    } finally {
      setTimeout(() => { state.checkoutInFlight = false; }, 1000);
    }
  }

  async function cancelPro() {
    if (!window.confirm('Cancel Pro at the end of the current billing cycle? You keep access until then.')) return;
    try {
      const data = await fetchJson('/api/billing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken()}`
        },
        body: JSON.stringify({ action: 'cancel' })
      });
      state.entitlement = data.entitlement;
      renderAccountState();
      track('subscription_cancelled', { plan: state.entitlement.plan });
      toast('Pro will cancel at the end of this billing cycle.', 'success');
    } catch (err) {
      toast(err.message || 'Cancellation failed. Your Pro status was not changed here.', 'error');
    }
  }

  async function exportAccountData() {
    try {
      const data = await fetchJson('/api/account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken()}`
        },
        body: JSON.stringify({ action: 'export' })
      });
      const blob = new Blob([JSON.stringify(data.export, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'resucraft-account-export.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast(err.message || 'Account export failed.', 'error');
    }
  }

  async function deleteAccount() {
    const confirmation = window.prompt(
      'This permanently deletes your ResuCraft account and cloud resumes, and cancels Pro. Type DELETE to continue.'
    );
    if (confirmation !== 'DELETE') return;
    try {
      await fetchJson('/api/account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken()}`
        },
        body: JSON.stringify({ action: 'delete', confirmation })
      });
      const userId = state.user.id;
      clearTimeout(state.saveTimer);
      clearTimeout(state.listSyncTimer);
      saveSession(null);
      state.user = null;
      state.cloudResume = null;
      state.cloudSyncApproved = false;
      state.importDecisionMadeFor = '';
      storageRemove(`${CLOUD_CACHE_PREFIX}${userId}`);
      storageRemove(`${OUTBOX_PREFIX}${userId}`);
      if (state.app) {
        state.suppressListSync = true;
        try {
          state.app.writeLocalList('resucraft_versions', []);
          state.app.writeLocalList('resucraft_applications', []);
        } finally {
          state.suppressListSync = false;
        }
        state.app.isCustomResume = false;
        state.app.hasUserLoadedResume = false;
        state.app.loadSampleProfile('vishal_aradhya');
      }
      renderAccountState();
      closeAccount();
      toast('Your account and cloud data were deleted.', 'success');
    } catch (err) {
      toast(err.message || 'Account deletion failed.', 'error');
    }
  }

  function clearLocalAccountData(options = {}) {
    const userId = state.user && state.user.id;
    clearTimeout(state.saveTimer);
    clearTimeout(state.listSyncTimer);
    if (state.user && state.config && state.config.accountsEnabled) {
      fetch(`${state.config.supabaseUrl}/auth/v1/logout`, {
        method: 'POST',
        headers: authHeaders(),
        keepalive: true
      }).catch(() => {});
    }
    saveSession(null);
    state.user = null;
    state.cloudResume = null;
    state.lastSavedHash = '';
    state.importDecisionMadeFor = '';
    state.cloudSyncApproved = false;
    state.entitlement = { plan: 'free', isPro: false, status: 'free', accessUntil: null };
    storageRemove(PKCE_KEY);
    if (options.erasePreferences !== false) {
      storageRemove(ANON_KEY);
      storageRemove(TELEMETRY_OPT_OUT_KEY);
    }
    if (userId) {
      storageRemove(`${CLOUD_CACHE_PREFIX}${userId}`);
      storageRemove(`${OUTBOX_PREFIX}${userId}`);
    }
    try {
      Object.keys(localStorage)
        .filter(key => key.startsWith(CLOUD_CACHE_PREFIX) || key.startsWith(OUTBOX_PREFIX))
        .forEach(key => localStorage.removeItem(key));
    } catch { /* ignore */ }
    renderAccountState();
    setCloudStatus(state.config && state.config.accountsEnabled ? 'signed_out' : 'setup');
  }

  function track(eventName, properties = {}) {
    if (!state.config || !state.config.telemetryEnabled || telemetryOptedOut()) return;
    const payload = {
      kind: 'event',
      event_name: eventName,
      properties,
      anonymous_id: anonymousId(),
      path: window.location.pathname
    };
    fetch('/api/telemetry', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken() ? { Authorization: `Bearer ${accessToken()}` } : {})
      },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {});
  }

  function trackError(error) {
    if (!state.config || !state.config.telemetryEnabled || telemetryOptedOut()) return;
    const message = error && error.message ? error.message : String(error || 'Unknown error');
    fetch('/api/telemetry', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken() ? { Authorization: `Bearer ${accessToken()}` } : {})
      },
      body: JSON.stringify({
        kind: 'error',
        message,
        stack: error && error.stack ? String(error.stack) : '',
        anonymous_id: anonymousId(),
        path: window.location.pathname
      }),
      keepalive: true
    }).catch(() => {});
  }

  function installFetchAuth() {
    if (window.__resucraftProductionFetchInstalled) return;
    window.__resucraftProductionFetchInstalled = true;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async function (input, init = {}) {
      const url = typeof input === 'string' ? input : input && input.url;
      const isAiProxy = url && (
        url.includes('/api/parse-resume') ||
        url.includes('/.netlify/functions/parse-resume')
      );
      if (!isAiProxy) return originalFetch(input, init);
      if (state.session) await refreshSessionIfNeeded(false);
      const headers = new Headers(init.headers || (typeof input !== 'string' ? input.headers : undefined));
      if (accessToken() && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${accessToken()}`);
      }
      headers.set('x-resucraft-anonymous-id', anonymousId());
      const response = await originalFetch(input, { ...init, headers });
      if (response.status === 401 || response.status === 402) {
        const data = await response.clone().json().catch(() => ({}));
        if (['AUTH_REQUIRED', 'FREE_AI_LIMIT_REACHED'].includes(data.error)) {
          openAccount();
          toast(data.message || 'Sign in to continue with AI.', 'info');
        }
      }
      return response;
    };
  }

  function bindUi() {
    const accountButton = $('btn-account');
    if (accountButton) accountButton.addEventListener('click', openAccount);
    const toolsAccount = $('btn-open-account');
    if (toolsAccount) toolsAccount.addEventListener('click', openAccount);
    const close = $('btn-close-account-modal');
    if (close) close.addEventListener('click', closeAccount);
    const modal = $('modal-account');
    if (modal) modal.addEventListener('click', event => {
      if (event.target === modal) closeAccount();
    });

    const magicForm = $('account-magic-form');
    if (magicForm) magicForm.addEventListener('submit', async event => {
      event.preventDefault();
      const email = $('account-email-input').value.trim();
      const status = $('account-auth-status');
      if (!email) return;
      try {
        status.textContent = 'Sending secure sign-in link…';
        await sendMagicLink(email);
        status.textContent = 'Check your email. Open the link in this browser to finish signing in.';
      } catch (err) {
        status.textContent = err.message || 'Could not send the sign-in link.';
      }
    });
    const google = $('btn-account-google');
    if (google) google.addEventListener('click', () => startGoogleSignIn().catch(err => toast(err.message, 'error')));
    const signOutButton = $('btn-account-sign-out');
    if (signOutButton) signOutButton.addEventListener('click', signOut);
    const saveNow = $('btn-cloud-save-now');
    if (saveNow) saveNow.addEventListener('click', async () => {
      if (!state.cloudSyncApproved) {
        toast('Choose whether to upload this browser work before cloud save starts.', 'info');
        if (state.user) showImportPrompt(state.cloudResume);
        return;
      }
      if (!isMeaningfulLocalResume()) {
        toast('The sample profile is not cloud-saved. Upload or start your own resume first.', 'info');
        return;
      }
      const saved = await saveWorkspaceNow({ force: true, notify: true });
      await syncLocalLists();
      if (saved) toast('Cloud save complete.', 'success');
    });
    const upgrade = $('btn-upgrade-pro');
    if (upgrade) upgrade.addEventListener('click', startCheckout);
    const cancel = $('btn-cancel-pro');
    if (cancel) cancel.addEventListener('click', cancelPro);
    const exportButton = $('btn-export-account');
    if (exportButton) exportButton.addEventListener('click', exportAccountData);
    const deleteButton = $('btn-delete-account');
    if (deleteButton) deleteButton.addEventListener('click', deleteAccount);
    document.querySelectorAll('[data-telemetry-opt-out]').forEach(telemetryToggle => {
      telemetryToggle.addEventListener('change', () => {
        storageSet(TELEMETRY_OPT_OUT_KEY, telemetryToggle.checked ? 'true' : 'false');
        document.querySelectorAll('[data-telemetry-opt-out]').forEach(toggle => {
          toggle.checked = telemetryToggle.checked;
        });
        toast(telemetryToggle.checked ? 'Product telemetry is off on this browser.' : 'Product telemetry is on.', 'info');
      });
    });

    document.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (['btn-print-pdf', 'btn-print-pdf-results'].includes(target.id)) {
        track('export_completed', {
          format: 'pdf',
          template: window.resumeTemplates?.currentTemplate || 'classic-ats',
          signed_in: Boolean(state.user),
          plan: state.entitlement.plan
        });
      }
      if (target.id === 'btn-export-docx') {
        track('export_completed', {
          format: 'docx',
          template: window.resumeTemplates?.currentTemplate || 'classic-ats',
          signed_in: Boolean(state.user),
          plan: state.entitlement.plan
        });
      }
    });

    window.addEventListener('online', () => {
      if (state.user && state.cloudSyncApproved) {
        saveWorkspaceNow();
        syncLocalLists();
      }
    });
    window.addEventListener('storage', event => {
      if (event.key !== SESSION_KEY) return;
      if (!event.newValue && state.user) {
        clearLocalAccountData({ erasePreferences: false });
        if (state.app) {
          state.suppressListSync = true;
          try {
            state.app.writeLocalList('resucraft_versions', []);
            state.app.writeLocalList('resucraft_applications', []);
          } finally {
            state.suppressListSync = false;
          }
          state.app.isCustomResume = false;
          state.app.hasUserLoadedResume = false;
          state.app.loadSampleProfile('vishal_aradhya');
        }
        toast('Signed out in another tab. This browser copy was cleared.', 'info');
        return;
      }
      try {
        const nextSession = JSON.parse(event.newValue || 'null');
        const nextUserId = nextSession && nextSession.user && nextSession.user.id;
        if (nextUserId && state.user && nextUserId !== state.user.id) window.location.reload();
      } catch { /* ignore */ }
    });
    window.addEventListener('beforeunload', () => {
      if (state.user && state.cloudSyncApproved && isMeaningfulLocalResume()) {
        const snapshot = workspaceSnapshot();
        if (hashString(JSON.stringify(snapshot)) !== state.lastSavedHash) {
          storageSet(`${OUTBOX_PREFIX}${state.user.id}`, JSON.stringify({
            snapshot,
            savedAt: new Date().toISOString()
          }));
        }
      }
    });
    window.addEventListener('error', event => trackError(event.error || event.message));
    window.addEventListener('unhandledrejection', event => trackError(event.reason));
  }

  function installTailorTelemetry() {
    const app = state.app;
    if (!app || app.__resucraftTailorTelemetryInstalled) return;
    app.__resucraftTailorTelemetryInstalled = true;
    if (typeof app.autoTailorAll === 'function') {
      const originalAutoTailor = app.autoTailorAll.bind(app);
      app.autoTailorAll = async function (...args) {
        const result = await originalAutoTailor(...args);
        track('tailor_completed', {
          method: 'ai',
          signed_in: Boolean(state.user),
          plan: state.entitlement.plan
        });
        return result;
      };
    }
    if (typeof app.applySelectedAITailoring === 'function') {
      const originalApply = app.applySelectedAITailoring.bind(app);
      app.applySelectedAITailoring = function (...args) {
        const result = originalApply(...args);
        track('tailor_completed', {
          method: 'ai',
          signed_in: Boolean(state.user),
          plan: state.entitlement.plan
        });
        return result;
      };
    }
  }

  function observeApp() {
    setInterval(() => {
      const app = state.app;
      if (!app) return;
      if (app.currentProfileId !== state.lastProfileId) {
        const previous = state.lastProfileId;
        state.lastProfileId = app.currentProfileId;
        if (app.currentProfileId === 'custom' && previous) {
          track('resume_loaded', {
            source: 'custom',
            signed_in: Boolean(state.user),
            plan: state.entitlement.plan
          });
        }
      }
      const score = app.atsResult && Number(app.atsResult.overallScore);
      if (Number.isFinite(score) && app.jdText && app.jdText.trim().length > 30) {
        const bucket = score >= 90 ? '90-100' : score >= 75 ? '75-89' : score >= 50 ? '50-74' : '0-49';
        if (bucket !== state.lastScoreBucket) {
          state.lastScoreBucket = bucket;
          track('analysis_completed', {
            score_bucket: bucket,
            signed_in: Boolean(state.user),
            plan: state.entitlement.plan
          });
        }
      }
      if (state.user && state.cloudSyncApproved && isMeaningfulLocalResume()) {
        const snapshot = workspaceSnapshot();
        if (hashString(JSON.stringify(snapshot)) !== state.lastSavedHash) scheduleCloudSave();
      } else if (state.user && state.cloudSyncApproved && !isMeaningfulLocalResume() &&
                 state.cloudStatus === 'synced') {
        setCloudStatus('local', 'Sample not cloud-saved');
      }
    }, 2500);
  }

  async function init() {
    let attempts = 0;
    while (!window.app && attempts < 50) {
      await new Promise(resolve => setTimeout(resolve, 100));
      attempts += 1;
    }
    state.app = window.app || null;
    await loadConfig();
    installFetchAuth();
    installLocalListSync();
    installTailorTelemetry();
    bindUi();
    loadStoredSession();

    if (!state.config.accountsEnabled) {
      setCloudStatus('setup');
      renderAccountState();
      track('app_loaded', { view: 'scanner', signed_in: false, plan: 'free' });
      observeApp();
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const authError = params.get('error_description') || params.get('error');
    if (code || authError) cleanAuthUrl();
    if (authError) toast(`Sign-in failed: ${authError}`, 'error');
    if (code) {
      try {
        await exchangePkceCode(code);
        toast('Signed in.', 'success');
      } catch (err) {
        toast(err.message || 'Sign-in link could not be used.', 'error');
      }
    }

    await loadUser();
    renderAccountState();
    track('app_loaded', {
      view: 'scanner',
      signed_in: Boolean(state.user),
      plan: state.entitlement.plan
    });
    observeApp();
    if (state.user) await afterSignIn(code ? 'magic_link' : 'session');
    else setCloudStatus('signed_out');
  }

  window.ResuCraftProduction = {
    state,
    track,
    openAccount,
    saveWorkspaceNow,
    clearLocalAccountData,
    startCheckout,
    accessToken,
    escapeHtml
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
