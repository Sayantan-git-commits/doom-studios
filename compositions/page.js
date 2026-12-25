// The page (html and css) is the picture. Move it with GSAP, CSS or Web Animations; the Studio sets the time.
DOOM.composition({
  setup(ctx) {
    ctx.loadFont('Inter', 'Inter[opsz,wght].ttf', { weight: '100 900' });
    const tl = ctx.timeline(gsap.timeline());
    tl.fromTo('#kicker', { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' }, 0.1);
    tl.fromTo('h1 span', { clipPath: 'inset(0 0 100% 0)', y: 60 }, { clipPath: 'inset(0 0 -10% 0)', y: 0, duration: 0.7, ease: 'power4.out', stagger: 0.18 }, 0.25);
    tl.fromTo('#bar', { scaleX: 0 }, { scaleX: 1, duration: 1.1, ease: 'power3.inOut' }, 0.9);
  },
});
