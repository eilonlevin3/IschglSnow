/* Tabs (#/map, #/snow), loading and refresh. */
(function () {
  const mapPage = document.getElementById('map-page'), snowPage = document.getElementById('snow-page');

  function tab() { return (location.hash.match(/^#\/(map|snow)/) || [])[1] || localStorage.getItem('is-tab') || 'map'; }

  async function show(force) {
    const t = tab();
    try { localStorage.setItem('is-tab', t); } catch (e) {}
    document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === t));
    document.body.classList.toggle('on-map', t === 'map');
    mapPage.hidden = t !== 'map'; snowPage.hidden = t !== 'snow';
    IS.util.tip(null);
    if (t === 'map') { IS.map.init(); return; }
    if (!snowPage.firstChild || force !== 'quiet') snowPage.innerHTML = '<p class="muted loading">Loading the snow report…</p>';
    try {
      if (tab() === 'snow') await IS.snow.render(snowPage, force === true);
    } catch (err) {
      snowPage.innerHTML = '<section class="card"><h2>No snow report</h2><p>Could not load the snow data (' + IS.util.esc(err.message) + '). Check the connection and tap ↻.</p></section>';
    }
  }

  window.addEventListener('hashchange', () => show());
  document.getElementById('refresh').onclick = () => (tab() === 'map' ? location.reload() : show(true));
  document.addEventListener('click', (e) => { if (!e.target.closest('#tip')) IS.util.tip(null); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && tab() === 'snow') show('quiet'); });
  if (!location.hash) history.replaceState(null, '', '#/' + tab());
  show();
})();
