(() => {
  document.documentElement.classList.remove('no-js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* mobile menu */
  const btn = document.querySelector('.menu-btn');
  if (btn) btn.addEventListener('click', () => {
    const open = document.body.classList.toggle('menu-open');
    btn.setAttribute('aria-expanded', open);
  });

  /* reveal on scroll */
  const items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver((es) => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    items.forEach(el => io.observe(el));
  } else items.forEach(el => el.classList.add('in'));

  /* contact form → server (contact.php) */
  const form = document.querySelector('[data-contact-form]');
  if (form) {
    const status = form.querySelector('.form-status');
    const btn = form.querySelector('button[type="submit"]');
    const show = (msg, ok) => { status.textContent = msg; status.classList.toggle('err', !ok); };
    const q = new URLSearchParams(location.search);
    if (q.get('sent')) show(form.dataset.ok, true);
    else if (q.get('error')) show(form.dataset[q.get('error')] || form.dataset.err, false);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!form.reportValidity()) return;
      btn.disabled = true; show(form.dataset.sending, true);
      try {
        const res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) { form.reset(); show(form.dataset.ok, true); }
        else show(form.dataset[data.code] || form.dataset.err, false);
      } catch (e) { show(form.dataset.err, false); }
      btn.disabled = false;
    });
  }

  /* neon digital world */
  const cv = document.getElementById('world');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  let W, H, dpr, nodes = [], t = 0, mx = 0, my = 0, raf, running = true;
  const COLORS = ['#ff9a1f', '#ff3d9a', '#e13cff', '#8b5cff', '#2fd6ff'];

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round(Math.min(90, Math.max(34, W * H / 17000)));
    nodes = Array.from({ length: count }, () => ({
      x: Math.random() * W, y: Math.random() * H * .72,
      vx: (Math.random() - .5) * .28, vy: (Math.random() - .5) * .22,
      r: Math.random() * 1.6 + .6, c: COLORS[(Math.random() * COLORS.length) | 0],
      p: Math.random() * Math.PI * 2
    }));
  }

  function grid() {
    const horizon = H * .64, vpx = W / 2 + mx * 40;
    const g = ctx.createLinearGradient(0, horizon, 0, H);
    g.addColorStop(0, 'rgba(225,60,255,.05)'); g.addColorStop(.2, 'rgba(225,60,255,.85)'); g.addColorStop(1, 'rgba(47,214,255,1)');
    ctx.strokeStyle = g; ctx.lineWidth = 1.2; ctx.shadowColor = '#e13cff'; ctx.shadowBlur = 6;
    // glow at horizon
    const hg = ctx.createRadialGradient(vpx, horizon, 0, vpx, horizon, W * .6);
    hg.addColorStop(0, 'rgba(255,61,154,.5)'); hg.addColorStop(.4, 'rgba(139,92,255,.2)'); hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg; ctx.fillRect(0, 0, W, H);
    ctx.beginPath();
    for (let i = -24; i <= 24; i++) {
      ctx.moveTo(vpx + i * 6, horizon);
      ctx.lineTo(vpx + i * W * .16, H + 40);
    }
    const speed = (t * .0045) % 1;
    for (let i = 0; i < 18; i++) {
      const z = (i + speed) / 18;
      const y = horizon + Math.pow(z, 2.6) * (H - horizon + 40);
      ctx.moveTo(0, y); ctx.lineTo(W, y);
    }
    ctx.stroke(); ctx.shadowBlur = 0;
  }

  function sun() {
    const cx = W * .5 + mx * 20, cy = H * .64, R = Math.min(W, H) * .2;
    const g = ctx.createLinearGradient(0, cy - R, 0, cy);
    g.addColorStop(0, 'rgba(255,170,40,.9)'); g.addColorStop(.6, 'rgba(255,61,154,.75)'); g.addColorStop(1, 'rgba(225,60,255,.35)');
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, cy); ctx.clip();
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI, 0); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 7; i++) { const y = cy - R * .08 - i * R * .11; ctx.fillRect(cx - R, y, R * 2, 2 + (7 - i) * .9); }
    ctx.restore();
  }

  function network() {
    const max = Math.min(170, W * .16);
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
        if (d < max) {
          ctx.globalAlpha = (1 - d / max) * .7;
          ctx.strokeStyle = a.c; ctx.lineWidth = .7;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    for (const n of nodes) {
      const pulse = .6 + Math.sin(t * .03 + n.p) * .4;
      ctx.fillStyle = n.c; ctx.shadowColor = n.c; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(n.x + mx * 14 * n.r, n.y + my * 10 * n.r, n.r * (1 + pulse * .5), 0, 7); ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  function move() {
    for (const n of nodes) {
      n.x += n.vx; n.y += n.vy;
      if (n.x < -20) n.x = W + 20; if (n.x > W + 20) n.x = -20;
      if (n.y < -20) n.y = H * .7; if (n.y > H * .72) n.y = -10;
    }
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#06040f'); bg.addColorStop(.5, '#170c38'); bg.addColorStop(.64, '#2b0d45'); bg.addColorStop(.66, '#0b0618'); bg.addColorStop(1, '#05040d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    sun(); network(); grid();
    if (!reduce) { move(); t++; if (running) raf = requestAnimationFrame(frame); }
  }

  size(); frame();
  addEventListener('resize', () => { size(); if (reduce) frame(); });
  addEventListener('pointermove', (e) => { mx = e.clientX / W - .5; my = e.clientY / H - .5; }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (reduce) return;
    running = !document.hidden;
    cancelAnimationFrame(raf); if (running) raf = requestAnimationFrame(frame);
  });
})();
