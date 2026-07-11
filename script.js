/* ── Gallery images ── */
const images = [
  'bilder/foto1.jpeg',
  'bilder/foto2.jpeg',
  'bilder/foto3.jpeg',
  'bilder/foto4.jpeg',
  'bilder/foto5.jpeg',
  'bilder/foto6.jpeg',
  'bilder/foto7.jpeg',
  'bilder/foto8.jpeg',
  'bilder/foto9.jpeg',
  'bilder/foto10.jpeg',
];

/* ── Slideshow ── */
const track  = document.getElementById('track');
const dots   = document.getElementById('dots');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');

let current = 0;
let timer;

(function build() {
  images.forEach((src, i) => {
    /* Slide */
    const slide = document.createElement('div');
    slide.className = 'gallery-slide';

    const bg = document.createElement('div');
    bg.className = 'gallery-slide-bg';
    bg.style.backgroundImage = `url(${src})`;

    const img = document.createElement('img');
    img.src = src;
    img.alt = 'GingerSummer turnering';
    img.loading = 'lazy';

    slide.appendChild(bg);
    slide.appendChild(img);
    track.appendChild(slide);

    /* Dot */
    const dot = document.createElement('button');
    dot.className = 'dot' + (i === 0 ? ' active' : '');
    dot.setAttribute('aria-label', `Bilete ${i + 1}`);
    dot.addEventListener('click', () => goTo(i));
    dots.appendChild(dot);
  });
})();

function goTo(n) {
  current = (n + images.length) % images.length;
  track.style.transform = `translateX(-${current * 100}%)`;
  document.querySelectorAll('.dot').forEach((d, i) =>
    d.classList.toggle('active', i === current)
  );
  clearInterval(timer);
  timer = setInterval(() => goTo(current + 1), 3000);
}

prevBtn.addEventListener('click', () => goTo(current - 1));
nextBtn.addEventListener('click', () => goTo(current + 1));

/* Touch / swipe support */
let touchX = null;
track.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
track.addEventListener('touchend',   e => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 40) goTo(dx < 0 ? current + 1 : current - 1);
  touchX = null;
});

goTo(0);

/* ── Mobile hamburger ── */
const burger  = document.getElementById('burger');
const drawer  = document.getElementById('drawer');

burger.addEventListener('click', () => {
  const open = drawer.classList.toggle('open');
  burger.classList.toggle('open', open);
  burger.setAttribute('aria-expanded', String(open));
  drawer.setAttribute('aria-hidden', String(!open));
});

drawer.querySelectorAll('a').forEach(a =>
  a.addEventListener('click', () => {
    drawer.classList.remove('open');
    burger.classList.remove('open');
    burger.setAttribute('aria-expanded', 'false');
    drawer.setAttribute('aria-hidden', 'true');
  })
);

/* ── Active nav link on scroll ── */
const sections = document.querySelectorAll('section[id]');
const navLinks  = document.querySelectorAll('.nav-links a, .nav-drawer a');

const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      navLinks.forEach(a => {
        a.style.color = '';
        a.style.opacity = '';
        if (a.getAttribute('href') === '#' + entry.target.id) {
          a.style.color = 'var(--orange)';
          a.style.opacity = '1';
        }
      });
    }
  });
}, { threshold: 0.35 });

sections.forEach(s => observer.observe(s));
