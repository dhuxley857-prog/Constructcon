(function(){
  var btn=document.querySelector('.menu-btn'), nav=document.getElementById('site-nav');
  if(!btn||!nav) return;
  function set(open){btn.setAttribute('aria-expanded',open?'true':'false');nav.classList.toggle('open',open);}
  btn.addEventListener('click',function(){set(btn.getAttribute('aria-expanded')!=='true');});
  nav.addEventListener('click',function(e){if(e.target.closest('a')) set(false);});
  document.addEventListener('keydown',function(e){if(e.key==='Escape') set(false);});
})();

/* First-party, cookieless visit counts for the private Owner dashboard.
   Sends only the page path and the referring site. */
(function(){
  if (location.pathname.indexOf('/dashboard') === 0) return;
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
  function send(url, data){
    try {
      var body = JSON.stringify(data);
      if (navigator.sendBeacon) { navigator.sendBeacon(url, new Blob([body], {type:'application/json'})); return; }
      fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:body, keepalive:true}).catch(function(){});
    } catch (e) {}
  }
  send('/api/visit', {path: location.pathname, referrer: document.referrer || ''});
})();

/* Contact us enquiry form: posts to /api/contact. */
(function(){
  var form = document.getElementById('contact-form');
  if (!form) return;
  var status = document.getElementById('cf-status');
  var button = form.querySelector('button[type="submit"]');
  function say(msg, error){ status.textContent = msg; status.classList.toggle('error', !!error); }
  form.addEventListener('submit', function(e){
    e.preventDefault();
    var data = {
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      company: form.elements.company.value.trim(),
      message: form.elements.message.value.trim(),
      website: form.elements.website.value
    };
    if (!data.name || !data.email || !data.message) { say('Please enter your name, email and message.', true); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { say('Please enter a valid email address.', true); return; }
    button.disabled = true;
    say('Sending\u2026');
    fetch('/api/contact', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(data), credentials:'same-origin'})
      .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ return {ok: r.ok, j: j}; }); })
      .then(function(res){
        if (res.ok && res.j.ok) { form.reset(); say('Thank you. Your enquiry has been sent and we will reply by email.'); }
        else { say(res.j.error || 'Your enquiry could not be sent. Please try again later.', true); }
      })
      .catch(function(){ say('Your enquiry could not be sent. Please try again later.', true); })
      .then(function(){ button.disabled = false; });
  });
})();
