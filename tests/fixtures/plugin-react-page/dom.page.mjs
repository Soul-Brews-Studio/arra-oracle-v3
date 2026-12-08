// A page that only draws into a DOM box (kind "dom"): no scene, no WebGL renderer.
export default {
  name: 'fixture-dom',
  mount(el, ctx) {
    el.innerHTML = '<div class="fx-card" data-testid="fixture-dom"><p>A DOM page from <b></b>. No canvas here.</p></div>';
    el.querySelector('b').textContent = ctx.host.plugin;
    ctx.host.title({ title: 'Fixture DOM', meta: 'plain DOM, no WebGL' });
    return { dispose() { el.replaceChildren(); window.__fixtureDomDisposed = (window.__fixtureDomDisposed ?? 0) + 1; } };
  },
};
