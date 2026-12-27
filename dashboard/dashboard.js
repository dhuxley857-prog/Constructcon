(function () {
  var loginView = document.getElementById('login-view');
  var dashView = document.getElementById('dash-view');
  var panels = document.getElementById('panels');
  var signOut = document.getElementById('sign-out');
  var form = document.getElementById('login-form');
  var loginError = document.getElementById('login-error');
  var state = { data: null, tab: 'overall', editing: null };
  var TABS = ['overall', 'constructcon', 'fernwell', 'rightswell', 'classwell', 'hearthwell'];
  var STATUSES = ['Enquiry', 'Quoted', 'In progress', 'Completed', 'Cancelled'];

  var gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
  var num = new Intl.NumberFormat('en-GB');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return esc(iso);
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso);
    if (isNaN(d)) return esc(iso);
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
  }
  function api(path, opts) {
    opts = opts || {};
    opts.credentials = 'same-origin';
    opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    return fetch(path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) { return { status: res.status, body: body }; });
    });
  }

  function showLogin(msg) {
    dashView.hidden = true;
    signOut.hidden = true;
    loginView.hidden = false;
    if (msg) { loginError.textContent = msg; loginError.hidden = false; }
  }

  function kpi(label, value, sub, empty) {
    return '<div class="dash-card dash-kpi' + (empty ? ' is-empty' : '') + '"><span class="dash-kpi-label">' + esc(label) + '</span><span class="dash-kpi-value">' + esc(value) + '</span>' + (sub ? '<span class="dash-kpi-sub">' + esc(sub) + '</span>' : '') + '</div>';
  }
  function empty(msg) { return '<div class="dash-empty">' + esc(msg) + '</div>'; }

  function bars(series) {
    if (!series || !series.length) return '';
    var max = series.reduce(function (m, d) { return Math.max(m, d.visits); }, 0);
    if (!max) return '';
    return '<div class="dash-bars" role="img" aria-label="Daily visits over the last 30 days">' + series.map(function (d) {
      var h = Math.round((d.visits / max) * 100);
      return '<span class="' + (d.visits ? '' : 'zero') + '" style="height:' + Math.max(h, 2) + '%" title="' + esc(fmtDate(d.date) + ': ' + d.visits) + '"></span>';
    }).join('') + '</div><div class="dash-bars-axis"><span>' + fmtDate(series[0].date) + '</span><span>' + fmtDate(series[series.length - 1].date) + '</span></div>';
  }

  function listTable(rows, cols, emptyMsg) {
    if (!rows || !rows.length) return empty(emptyMsg);
    return '<div class="dash-table-wrap"><table class="dash-table"><thead><tr>' + cols.map(function (c) { return '<th' + (c.num ? ' class="num"' : '') + '>' + esc(c.label) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + cols.map(function (c) { return '<td' + (c.num ? ' class="num"' : '') + '>' + esc(c.get(r)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }

  function analyticsBlock(a, title) {
    var html = '<div class="dash-section"><h2>' + esc(title) + '</h2>';
    if (!a || !a.storeConnected) return html + empty('Analytics storage is not connected yet, so no visit data is available.') + '</div>';
    if (!a.hasData && !a.totalVisits) return html + empty('No visits recorded yet.') + '</div>';
    html += '<div class="dash-grid k4">' +
      kpi('Visits today', num.format(a.todayVisits)) +
      kpi('Visits, last 7 days', num.format(a.last7Days)) +
      kpi('Visits, last 30 days', num.format(a.last30Days)) +
      kpi('Visits, all time', num.format(a.totalVisits)) + '</div>';
    var b = bars(a.dailySeries);
    if (b) html += '<div class="dash-card" style="margin-bottom:16px"><h3>Daily visits, last 30 days</h3>' + b + '</div>';
    html += '<div class="dash-grid k2"><div class="dash-card"><h3>Most visited pages</h3>' +
      listTable(a.topPages, [{ label: 'Page', get: function (r) { return r.path; } }, { label: 'Visits', num: true, get: function (r) { return num.format(r.visits); } }], 'No page visits recorded yet.') +
      '</div><div class="dash-card"><h3>Where visitors came from</h3>' +
      listTable(a.topReferrers, [{ label: 'Source', get: function (r) { return r.referrer; } }, { label: 'Visits', num: true, get: function (r) { return num.format(r.visits); } }], 'No referrer data recorded yet.') +
      '</div></div></div>';
    return html;
  }

  function renderOverall() {
    var d = state.data, o = d.overall;
    var anyBrand = o.brandsConnected > 0;
    var anyIncome = o.consultancyPaidGbp > 0 || o.brandSalesGbp > 0;
    var html = '<div class="dash-grid k4">' +
      kpi('Total income received', anyIncome ? gbp.format(o.totalIncomeGbp) : 'No income recorded yet', anyIncome ? 'Consultancy income paid plus brand sales recorded' : '', !anyIncome) +
      kpi('Construct Con Direct income paid', o.consultancyPaidGbp > 0 ? gbp.format(o.consultancyPaidGbp) : 'None recorded yet', o.consultancyInvoicedGbp > 0 ? gbp.format(o.consultancyInvoicedGbp) + ' invoiced' : '', !(o.consultancyPaidGbp > 0)) +
      kpi('Brand sales recorded', anyBrand ? gbp.format(o.brandSalesGbp) : 'No brand connected', anyBrand ? num.format(o.brandSalesUnits) + ' items across ' + o.brandsConnected + ' of ' + o.brandsTotal + ' brands' : '', !(anyBrand && o.brandSalesGbp > 0)) +
      kpi('Website visits, all sites', o.siteVisitsTotal > 0 ? num.format(o.siteVisitsTotal) : 'No visits recorded yet', num.format(o.constructConVisits30Days + o.brandVisits30Days) + ' in the last 30 days', !(o.siteVisitsTotal > 0)) +
      '</div>';
    html += '<div class="dash-section"><h2>By business</h2><div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Business</th><th>Status</th><th class="num">Visits, all time</th><th class="num">Visits, last 30 days</th><th class="num">Income recorded</th></tr></thead><tbody>';
    var a = d.constructCon.analytics, js = d.constructCon.jobSummary;
    html += '<tr><td>Construct Con Direct</td><td><span class="dash-status' + (a.storeConnected ? ' ok' : '') + '">' + (a.storeConnected ? 'Connected' : 'Storage not connected') + '</span></td><td class="num">' + (a.storeConnected && a.totalVisits ? num.format(a.totalVisits) : 'None') + '</td><td class="num">' + (a.storeConnected && a.last30Days ? num.format(a.last30Days) : 'None') + '</td><td class="num">' + (js.paidGbp ? gbp.format(js.paidGbp) : 'None') + '</td></tr>';
    d.brands.forEach(function (b) {
      html += '<tr><td>' + esc(b.name) + '</td><td><span class="dash-status' + (b.connected ? ' ok' : '') + '">' + esc(b.connected ? 'Connected' : (b.configured ? 'Unavailable' : 'Not connected')) + '</span></td>' +
        '<td class="num">' + (b.connected && b.analytics.totalVisits ? num.format(b.analytics.totalVisits) : 'None') + '</td>' +
        '<td class="num">' + (b.connected && b.analytics.last30Days ? num.format(b.analytics.last30Days) : 'None') + '</td>' +
        '<td class="num">' + (b.connected && b.sales.grossGbp ? gbp.format(b.sales.grossGbp) : 'None') + '</td></tr>';
    });
    html += '</tbody></table></div><p class="dash-note" style="margin-top:12px">Income recorded is consultancy income marked as paid for Construct Con Direct, and sales recorded in each brand\'s own Owner dashboard. A dash means there is no figure to show.</p></div>';
    html += '<div class="dash-grid k3">' +
      (function(){ var q = d.constructCon.enquiries || []; var n = q.filter(function (x) { return x.status !== 'Read'; }).length; return kpi('Contact us enquiries', q.length ? num.format(q.length) : 'None received yet', q.length ? n + ' new' : '', !q.length); })() +
      kpi('Consultancy jobs', js.count ? num.format(js.count) : 'None recorded yet', js.outstandingGbp ? gbp.format(js.outstandingGbp) + ' invoiced and unpaid' : '', !js.count) +
      kpi('Brand dashboards connected', o.brandsConnected + ' of ' + o.brandsTotal) + '</div>';
    return html;
  }

  function jobForm() {
    var j = state.editing || {};
    function f(name, label, type, cls, extra) {
      var v = j[name] == null ? '' : j[name];
      return '<div class="field ' + (cls || '') + '"><label for="job-' + name + '">' + label + '</label><input id="job-' + name + '" name="' + name + '" type="' + type + '" value="' + esc(v) + '"' + (extra || '') + '></div>';
    }
    return '<div class="dash-card" style="margin-bottom:16px"><h3>' + (j.id ? 'Edit job' : 'Add a consultancy job') + '</h3><form class="dash-form" id="job-form">' +
      f('client', 'Client', 'text', 'half') +
      f('title', 'Job title', 'text', 'half') +
      '<div class="field"><label for="job-status">Status</label><select id="job-status" name="status">' + STATUSES.map(function (s) { return '<option' + ((j.status || 'Enquiry') === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
      f('feeGbp', 'Agreed fee (£)', 'number', '', ' min="0" step="0.01" inputmode="decimal"') +
      f('invoicedGbp', 'Invoiced (£)', 'number', '', ' min="0" step="0.01" inputmode="decimal"') +
      f('paidGbp', 'Paid (£)', 'number', '', ' min="0" step="0.01" inputmode="decimal"') +
      f('startDate', 'Start date', 'date') +
      f('endDate', 'End date', 'date') +
      '<div class="field full"><label for="job-notes">Notes</label><textarea id="job-notes" name="notes" rows="2">' + esc(j.notes || '') + '</textarea></div>' +
      '<div class="full dash-form-actions"><button type="submit" class="dash-btn dash-btn-dark">' + (j.id ? 'Save changes' : 'Add job') + '</button>' + (j.id ? '<button type="button" class="dash-btn dash-btn-light" id="job-cancel">Cancel</button>' : '') + '<span class="dash-error" id="job-error" role="alert" hidden></span></div>' +
      '</form></div>';
  }

  function renderDirect() {
    var c = state.data.constructCon, js = c.jobSummary, q = c.enquiries || [];
    var html = '<div class="dash-brand-head"><h2>Construct Con Direct</h2><span class="dash-muted">Consultancy work and constructcon.co.uk</span></div>';
    html += '<div class="dash-grid k4">' +
      kpi('Income paid', js.paidGbp ? gbp.format(js.paidGbp) : 'None recorded yet', '', !js.paidGbp) +
      kpi('Invoiced', js.invoicedGbp ? gbp.format(js.invoicedGbp) : 'None recorded yet', '', !js.invoicedGbp) +
      kpi('Invoiced and unpaid', js.outstandingGbp ? gbp.format(js.outstandingGbp) : 'None', '', !js.outstandingGbp) +
      kpi('Agreed fees', js.feeGbp ? gbp.format(js.feeGbp) : 'None recorded yet', js.count ? js.count + (js.count === 1 ? ' job' : ' jobs') : '', !js.feeGbp) + '</div>';
    html += '<div class="dash-section"><h2>Consultancy jobs and income</h2>';
    if (state.data.store === 'not configured') html += empty('No private store is configured, so jobs cannot be saved yet.');
    else html += jobForm();
    if (!c.jobs.length) html += empty('No consultancy jobs recorded yet.');
    else {
      html += '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Client</th><th>Job</th><th>Status</th><th>Dates</th><th class="num">Fee</th><th class="num">Invoiced</th><th class="num">Paid</th><th></th></tr></thead><tbody>' +
        c.jobs.map(function (j) {
          var dates = [fmtDate(j.startDate), fmtDate(j.endDate)].filter(Boolean).join(' – ');
          return '<tr><td>' + esc(j.client) + '</td><td>' + esc(j.title) + (j.notes ? '<br><span class="dash-muted">' + esc(j.notes) + '</span>' : '') + '</td><td>' + esc(j.status) + '</td><td>' + dates + '</td><td class="num">' + gbp.format(j.feeGbp) + '</td><td class="num">' + gbp.format(j.invoicedGbp) + '</td><td class="num">' + gbp.format(j.paidGbp) + '</td><td class="actions"><button type="button" class="dash-btn dash-btn-light" data-edit="' + esc(j.id) + '">Edit</button><button type="button" class="dash-btn dash-btn-danger" data-delete="' + esc(j.id) + '">Delete</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    html += '</div>';
    html += '<div class="dash-section"><h2>Contact us enquiries</h2>';
    if (state.data.store === 'not configured') html += empty('No private store is configured, so enquiries cannot be received yet.');
    else if (!q.length) html += empty('No enquiries have been sent through the Contact us form yet.');
    else {
      html += '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Received</th><th>Name</th><th>Email</th><th>Company</th><th>Message</th><th>Status</th><th></th></tr></thead><tbody>' +
        q.map(function (x) {
          var read = x.status === 'Read';
          return '<tr' + (read ? '' : ' class="dash-enquiry-new"') + '><td>' + fmtDateTime(x.receivedAt) + '</td><td>' + esc(x.name) + '</td><td><a href="mailto:' + esc(x.email) + '">' + esc(x.email) + '</a></td><td>' + (x.company ? esc(x.company) : 'None') + '</td><td class="dash-enquiry-msg">' + esc(x.message).replace(/\n/g, '<br>') + '</td><td>' + (read ? 'Read' : '<strong>New</strong>') + '</td><td class="dash-row-actions"><button type="button" class="dash-btn dash-btn-light" data-enq-status="' + esc(x.id) + '" data-status="' + (read ? 'New' : 'Read') + '">' + (read ? 'Mark as new' : 'Mark as read') + '</button> <button type="button" class="dash-btn dash-btn-danger" data-enq-delete="' + esc(x.id) + '">Delete</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    html += '</div>';
    html += analyticsBlock(c.analytics, 'constructcon.co.uk visits');
    return html;
  }

  function renderBrand(id) {
    var b = state.data.brands.filter(function (x) { return x.id === id; })[0];
    if (!b) return empty('No data.');
    var html = '<div class="dash-brand-head"><h2>' + esc(b.name) + '</h2><span class="dash-status' + (b.connected ? ' ok' : '') + '">' + esc(b.connected ? 'Connected to the ' + b.name + ' Owner dashboard' : (b.configured ? 'Unavailable' : 'Not connected')) + '</span></div>';
    if (!b.connected) {
      return html + empty(b.configured ? (b.error || 'The brand dashboard could not be read.') + '. No figures are shown.' : 'The ' + b.name + ' Owner dashboard is not connected yet. Once its address and Owner sign-in are added to the hosting settings, its visits and sales will appear here.');
    }
    if (b.sourceConnected === false) html += '<p class="dash-note">The ' + esc(b.name) + ' dashboard reported that its own storage is not connected.</p>';
    html += '<div class="dash-grid k4">' +
      kpi('Sales recorded', b.sales.grossGbp ? gbp.format(b.sales.grossGbp) : 'None recorded yet', b.sales.entries ? b.sales.entries + (b.sales.entries === 1 ? ' entry' : ' entries') : '', !b.sales.grossGbp) +
      kpi('Items sold', b.sales.units ? num.format(b.sales.units) : 'None recorded yet', '', !b.sales.units) +
      kpi('Visits, last 30 days', b.analytics.last30Days ? num.format(b.analytics.last30Days) : 'None recorded yet', '', !b.analytics.last30Days) +
      kpi('Visits, all time', b.analytics.totalVisits ? num.format(b.analytics.totalVisits) : 'None recorded yet', '', !b.analytics.totalVisits) + '</div>';
    html += '<div class="dash-section"><h2>Sales by channel</h2>' + listTable(b.sales.bySite, [
      { label: 'Channel', get: function (r) { return r.site; } },
      { label: 'Entries', num: true, get: function (r) { return num.format(r.orders); } },
      { label: 'Items', num: true, get: function (r) { return num.format(r.units); } },
      { label: 'Gross', num: true, get: function (r) { return gbp.format(r.grossGbp); } }], 'No sales recorded yet.') + '</div>';
    html += '<div class="dash-section"><h2>Recent sales</h2>' + listTable(b.sales.recent, [
      { label: 'Date', get: function (r) { return fmtDate(r.date); } },
      { label: 'Channel', get: function (r) { return r.site; } },
      { label: 'Item', get: function (r) { return r.itemTitle; } },
      { label: 'Qty', num: true, get: function (r) { return num.format(r.quantity); } },
      { label: 'Gross', num: true, get: function (r) { return gbp.format(r.grossGbp); } }], 'No sales recorded yet.') + '</div>';
    if (b.leads != null) html += '<div class="dash-grid k3">' + kpi('Free guide subscribers', b.leads ? num.format(b.leads) : 'None recorded yet', '', !b.leads) + '</div>';
    html += analyticsBlock(Object.assign({ storeConnected: true }, b.analytics), b.site + ' visits');
    return html;
  }

  function render() {
    if (!state.data) return;
    document.querySelectorAll('.dash-tabs button').forEach(function (btn) { btn.setAttribute('aria-selected', btn.dataset.tab === state.tab ? 'true' : 'false'); });
    if (state.tab === 'overall') panels.innerHTML = renderOverall();
    else if (state.tab === 'constructcon') panels.innerHTML = renderDirect();
    else panels.innerHTML = renderBrand(state.tab);
    if (location.hash.slice(1) !== state.tab) history.replaceState(null, '', '#' + state.tab);
  }

  function load() {
    return api('/api/dashboard/summary').then(function (r) {
      if (r.status === 401) { showLogin(); return; }
      if (r.status !== 200 || !r.body.ok) { showLogin('The dashboard could not be loaded.'); return; }
      state.data = r.body;
      loginView.hidden = true;
      dashView.hidden = false;
      signOut.hidden = false;
      var g = new Date(r.body.generatedAt);
      document.getElementById('generated').textContent = 'Updated ' + g.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) + ' (UK time)';
      render();
    });
  }

  document.querySelector('.dash-tabs').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-tab]');
    if (!btn) return;
    state.tab = btn.dataset.tab;
    state.editing = null;
    render();
  });

  panels.addEventListener('submit', function (ev) {
    if (ev.target.id !== 'job-form') return;
    ev.preventDefault();
    var fd = new FormData(ev.target);
    var body = {};
    fd.forEach(function (v, k) { body[k] = v; });
    ['feeGbp', 'invoicedGbp', 'paidGbp'].forEach(function (k) { body[k] = body[k] === '' ? 0 : Number(body[k]); });
    if (state.editing && state.editing.id) body.id = state.editing.id;
    api('/api/dashboard/jobs', { method: 'POST', body: JSON.stringify(body) }).then(function (r) {
      if (r.status === 401) { showLogin('Your session has ended. Please sign in again.'); return; }
      if (!r.body.ok) { var el = document.getElementById('job-error'); el.textContent = r.body.error || 'The job could not be saved.'; el.hidden = false; return; }
      state.editing = null;
      load();
    });
  });

  panels.addEventListener('click', function (ev) {
    var edit = ev.target.closest('[data-edit]');
    var del = ev.target.closest('[data-delete]');
    if (ev.target.id === 'job-cancel') { state.editing = null; render(); return; }
    if (edit) {
      state.editing = state.data.constructCon.jobs.filter(function (j) { return j.id === edit.dataset.edit; })[0] || null;
      render();
      var c = document.getElementById('job-client'); if (c) c.focus();
    }
    if (del) {
      if (!confirm('Delete this job? This cannot be undone.')) return;
      api('/api/dashboard/jobs?id=' + encodeURIComponent(del.dataset.delete), { method: 'DELETE' }).then(function (r) {
        if (r.status === 401) { showLogin('Your session has ended. Please sign in again.'); return; }
        load();
      });
    }
    var es = ev.target.closest('[data-enq-status]');
    var ed = ev.target.closest('[data-enq-delete]');
    if (es) {
      api('/api/dashboard/enquiries', { method: 'POST', body: JSON.stringify({ id: es.dataset.enqStatus, status: es.dataset.status }) }).then(function (r) {
        if (r.status === 401) { showLogin('Your session has ended. Please sign in again.'); return; }
        load();
      });
    }
    if (ed) {
      if (!confirm('Delete this enquiry? This cannot be undone.')) return;
      api('/api/dashboard/enquiries?id=' + encodeURIComponent(ed.dataset.enqDelete), { method: 'DELETE' }).then(function (r) {
        if (r.status === 401) { showLogin('Your session has ended. Please sign in again.'); return; }
        load();
      });
    }
  });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    loginError.hidden = true;
    api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: form.username.value, password: form.password.value }) }).then(function (r) {
      if (r.body.ok) { form.password.value = ''; load(); }
      else { loginError.textContent = r.body.error || 'Sign-in failed.'; loginError.hidden = false; }
    });
  });

  signOut.addEventListener('click', function () {
    api('/api/auth/logout', { method: 'POST' }).then(function () { state.data = null; showLogin(); });
  });

  var h = location.hash.slice(1);
  if (TABS.indexOf(h) > -1) state.tab = h;
  load();
})();
