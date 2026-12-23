/* Admin pages' small behaviours, from data attributes rather than inline
   onchange/onsubmit handlers (which the Content Security Policy blocks):
   - data-autosubmit on a select: submit its form when it changes;
   - data-select-on-click on an input: select its text when clicked;
   - data-confirm="…" on a form: ask first, and only submit on OK;
   - data-copy-invite="…" on a button: copy that message, then tick the
     tick box whose form id is in its data-toggle (the invite's Sent, or
     a payment reminder's Followed up) and say so in the row;
   - the tick boxes (.sent-toggle-form): saved in the background and
     shown in place, so the page doesn't reload and jump back to the top.
     Without JavaScript it's a normal form that comes back to the row;
   - Emails' "Preview changes": once the preview frame has the new version,
     bring it into view if it's off screen (on a phone it's below the form). */
(function () {
  document.querySelectorAll('select[data-autosubmit]').forEach(function (select) {
    select.addEventListener('change', function () { if (select.form) select.form.submit(); });
  });
  document.querySelectorAll('[data-select-on-click]').forEach(function (input) {
    input.addEventListener('click', function () { input.select(); });
  });
  document.querySelectorAll('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      if (!window.confirm(form.getAttribute('data-confirm'))) event.preventDefault();
    });
  });

  function today() {
    return new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  // Show a tick box as ticked or not; for an invite, its status in the row
  // (or on the guest's page) too.
  function showSent(form, sent) {
    if (!form) return;
    var cell = form.hasAttribute('data-invite-toggle') && form.closest('[data-invite-cell]');
    var status = cell && cell.querySelector('[data-invite-status]');
    if (status) {
      if (status.classList.contains('badge')) {
        status.textContent = sent ? 'Sent ' + today() : 'Not sent';
        status.className = sent ? 'badge badge-sent' : 'badge badge-muted';
      } else {
        status.textContent = sent ? 'Sent ' + today() : 'Not sent yet';
      }
    }
    form.querySelector('input[name="sent"]').value = sent ? '0' : '1';   // what pressing it next will do
    var toggle = form.querySelector('.sent-toggle');
    toggle.classList.toggle('is-on', sent);
    toggle.setAttribute('aria-pressed', sent ? 'true' : 'false');
    toggle.title = form.getAttribute(sent ? 'data-on-title' : 'data-off-title') || '';
  }

  function postSent(url, sent, how) {
    var body = new FormData();
    body.append('sent', sent ? '1' : '0');
    if (how) body.append('how', how);
    return fetch(url, { method: 'POST', body: body, headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (response) { if (!response.ok) throw new Error('not saved'); });
  }

  document.querySelectorAll('.sent-toggle-form').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var button = form.querySelector('.sent-toggle');
      if (button.disabled) return;
      var sent = form.querySelector('input[name="sent"]').value === '1';
      button.disabled = true;
      showSent(form, sent);                            // straight away; put back if it fails
      postSent(form.action, sent).catch(function () {
        showSent(form, !sent);
        window.alert("That didn't save. Check your connection and try again.");
      }).then(function () { button.disabled = false; });
    });
  });

  // Read out "Copied" to screen readers too (the button's own text change
  // isn't announced everywhere).
  var live = document.createElement('p');
  live.className = 'visually-hidden';
  live.setAttribute('role', 'status');
  document.body.appendChild(live);

  document.querySelectorAll('[data-copy-invite]').forEach(function (button) {
    var label = button.textContent.trim();
    function say(text) {
      button.textContent = text;
      live.textContent = text === 'Copied!' ? (button.getAttribute('data-copied') || 'Copied') : text;
      setTimeout(function () { button.textContent = label; }, 2500);
    }
    button.addEventListener('click', function () {
      var message = button.getAttribute('data-copy-invite');
      var copied = navigator.clipboard && navigator.clipboard.writeText
        ? navigator.clipboard.writeText(message)
        : Promise.reject(new Error('no clipboard'));
      copied.then(function () {
        say('Copied!');
        var form = document.getElementById(button.getAttribute('data-toggle') || '');
        if (!form) return;
        return postSent(form.action, true, 'copied').then(function () { showSent(form, true); });
      }, function () {
        // no clipboard (an old browser, or not allowed): show it to copy by hand
        window.prompt('Copy this message:', message);
      }).catch(function () { /* copied, but not marked sent: the tick box still works */ });
    });
  });

  var preview = document.querySelector('iframe[name="email-preview"]');
  if (preview) {
    var waiting = false;
    document.addEventListener('submit', function (event) {
      if (event.submitter && event.submitter.getAttribute('formtarget') === 'email-preview') waiting = true;
    });
    preview.addEventListener('load', function () {
      if (!waiting) return;
      waiting = false;
      var box = preview.getBoundingClientRect();
      if (box.top > window.innerHeight || box.bottom < 0) preview.scrollIntoView({ block: 'start' });
    });
  }
})();
