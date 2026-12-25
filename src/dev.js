// Development only: drive the experience frame by frame, for checks in a throttled or hidden tab.
export function devTools(d) {
  let fake = 0, gt = 0;
  d.manual = () => {
    d.renderer.setAnimationLoop(null); d.gsap.ticker.sleep(); fake = performance.now(); gt = d.gsap.globalTimeline.time();
    document.head.insertAdjacentHTML('beforeend', '<style>*{transition:none!important}</style>');
  };
  d.adv = (sec) => { d.gsap.ticker.sleep(); gt = d.gsap.globalTimeline.time(); for (let i = 0; i < Math.round(sec * 30); i++) { fake += 33.3; gt = d.gsap.globalTimeline.time() + 1 / 30; d.gsap.updateRoot(gt); d.step(1 / 30, fake); } d.gsap.ticker.sleep(); };
  d.to = (s) => {
    const i = Math.min(3, Math.floor(s)), y = d.tops[i] + (d.tops[i + 1] - d.tops[i]) * (s - i);
    if (d.lenis) d.lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y);
    d.adv(1.8); return d.st.s;
  };
  // Real time on a timer instead of requestAnimationFrame, which hidden tabs throttle.
  d.realtime = () => {
    d.renderer.setAnimationLoop(null); d.gsap.ticker.lagSmoothing(0);
    let last = performance.now();
    return setInterval(() => { const n = performance.now(); d.gsap.ticker.tick(); d.step(Math.min(0.1, (n - last) / 1000), n); last = n; }, 25);
  };
  window.__dev = d;
}
