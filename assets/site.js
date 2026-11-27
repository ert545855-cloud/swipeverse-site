const showcase = document.querySelector('[data-showcase]');

if (showcase) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const video = showcase.querySelector('video');
  const toggle = showcase.querySelector('button');
  const label = showcase.querySelector('[data-scene-label]');
  const scenes = [...showcase.querySelectorAll('[data-scene]')];
  let current = 0;
  let timer;
  let requested = !motion.matches;

  function showScene(index) {
    current = index;
    scenes.forEach((scene, position) => {
      scene.hidden = position !== current;
      scene.classList.toggle('is-active', position === current);
    });
    label.textContent = scenes[current].dataset.scene;
  }

  function syncPlayback() {
    clearInterval(timer);
    toggle.setAttribute('aria-pressed', String(!requested));
    toggle.textContent = requested ? toggle.dataset.pause : toggle.dataset.play;
    if (requested && !document.hidden) {
      video.play().catch(() => {});
      timer = setInterval(() => showScene((current + 1) % scenes.length), 4600);
    } else {
      video.pause();
    }
  }

  toggle.addEventListener('click', () => {
    requested = !requested;
    syncPlayback();
  });
  document.addEventListener('visibilitychange', syncPlayback);
  motion.addEventListener('change', () => {
    requested = !motion.matches;
    if (motion.matches) showScene(0);
    syncPlayback();
  });
  showcase.querySelector('[data-showcase-controls]').hidden = false;
  syncPlayback();
}

const form = document.querySelector('[data-contact-form]');

if (form) {
  const submit = form.querySelector('button[type="submit"]');
  const status = form.querySelector('[role="status"]');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const body = [
      form.dataset.name + ': ' + data.get('name'),
      form.dataset.email + ': ' + data.get('email'),
      '',
      data.get('message'),
    ].join('\r\n');
    const draft = form.dataset.recipient +
      '?subject=' + encodeURIComponent(data.get('subject')) +
      '&body=' + encodeURIComponent(body);
    status.textContent = form.dataset.status;
    window.location.assign(draft);
  });
  submit.disabled = false;
}
