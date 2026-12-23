/* A guest's plus ones (src/components/PlusOnes.astro), from data attributes
   rather than inline handlers (which the Content Security Policy blocks):
   - data-copy="…" on a button: copy that text (their invite message, or
     just their link), and say so; without a clipboard, show it to copy;
   - data-confirm="…" on a form: ask first, and only submit on OK;
   - their link box selects itself when clicked, to copy by hand. */
(function () {
  var live = document.createElement('p');
  live.className = 'visually-hidden';
  live.setAttribute('role', 'status');
  document.body.appendChild(live);

  document.querySelectorAll('.plus-ones [data-copy]').forEach(function (button) {
    var label = button.textContent.trim();
    button.addEventListener('click', function () {
      var text = button.getAttribute('data-copy');
      var copied = navigator.clipboard && navigator.clipboard.writeText
        ? navigator.clipboard.writeText(text)
        : Promise.reject(new Error('no clipboard'));
      copied.then(function () {
        button.textContent = 'Copied!';
        live.textContent = button.getAttribute('data-copied') || 'Copied';
        setTimeout(function () { button.textContent = label; }, 2500);
      }, function () {
        window.prompt('Copy this:', text);
      });
    });
  });

  document.querySelectorAll('.plus-ones form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      if (!window.confirm(form.getAttribute('data-confirm'))) event.preventDefault();
    });
  });

  document.querySelectorAll('.plus-ones .plus-one-link').forEach(function (input) {
    input.addEventListener('click', function () { input.select(); });
  });
})();
