(() => {
  // Same delivery as the "Request setup" button on /demos/whatsapp-daytime-enquiry/:
  // FormSubmit AJAX -> The Tech Principle inbox. One destination for every waitlist entry point.
  const form = document.querySelector('#waitlistForm');
  const status = document.querySelector('#formStatus');
  const button = form.querySelector('button[type="submit"]');
  const done = document.querySelector('#waitlistDone');
  const params = new URLSearchParams(window.location.search);
  const endpoint = form.getAttribute('action').replace('formsubmit.co/', 'formsubmit.co/ajax/');
  const value = (key) => params.get(key) || '';
  const interest = value('interest') || value('utm_content') || 'strategy-directory-arena';
  const label = button.innerHTML;
  let busy = false, sent = false;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || sent || !form.reportValidity()) return;
    const d = new FormData(form);
    if (d.get('company') || d.get('_honey')) return; // bot trap
    const email = String(d.get('email') || '').trim();
    const payload = {
      _subject: 'Waitlist signup - ' + interest,
      _template: 'table',
      email,
      interest,
      discovery_source: d.get('discoverySource') || '',
      source_detail: d.get('sourceDetail') || '',
      consent: d.get('consent') === 'on' ? 'yes' : 'no',
      utm_source: value('utm_source'),
      utm_medium: value('utm_medium'),
      utm_campaign: value('utm_campaign'),
      utm_content: value('utm_content'),
      landing_path: window.location.pathname + window.location.search,
      referrer: document.referrer || '',
    };
    busy = true; button.disabled = true; button.textContent = 'Sending...';
    status.hidden = false; status.textContent = 'Registering your place. Please wait.';
    const controller = new AbortController();
    const limit = setTimeout(() => controller.abort(), 90000);
    const slow = setTimeout(() => { status.textContent = 'Still sending. Please leave this page open.'; }, 10000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || !(result.success === true || result.success === 'true')) throw new Error('Not confirmed');
      sent = true;
      document.querySelector('#waitlistReply').textContent = email;
      form.hidden = true; done.hidden = false;
      document.querySelector('#waitlistDoneTitle').focus();
    } catch (err) {
      status.innerHTML = 'We could not confirm your place. You may already be registered. If not, email <a href="mailto:edward.bell@thetechprinciple.com?subject=Waitlist%20signup">edward.bell@thetechprinciple.com</a>.';
      button.innerHTML = 'Try again <span>→</span>'; button.disabled = false;
    } finally { clearTimeout(limit); clearTimeout(slow); busy = false; }
  });

  document.querySelector('#waitlistAnother').addEventListener('click', () => {
    if (busy || !sent) return;
    sent = false; form.reset(); form.hidden = false; done.hidden = true;
    status.hidden = true; status.textContent = ''; button.innerHTML = label; button.disabled = false;
    form.querySelector('input[name="email"]').focus();
  });
})();
