// Map tab: one marker per municipality, drawn with Leaflet.
// Coordinates are the DANE DIVIPOLA municipality points published on datos.gov.co.
const COORDS_URL = "https://www.datos.gov.co/resource/gdxc-w37w.json?$where=cod_dpto in('15','25')&$limit=500";
const placeKey = (dept, town) => `${norm(dept)}|${norm(town)}`;

const mapView = (() => {
  let map, layer, coords, loading, lastFit = '';

  const note = text => { $('mapNote').textContent = text; };

  function parseCoords(rows) {
    const num = s => Number(String(s).replace(',', '.'));
    return Object.fromEntries(rows.map(r => [placeKey(r.dpto, r.nom_mpio), [num(r.latitud), num(r.longitud)]]));
  }

  async function loadCoords() {
    try {
      const saved = JSON.parse(localStorage.getItem('sso-coords'));
      if (saved) return saved;
    } catch {}
    const res = await fetch(COORDS_URL);
    if (!res.ok) throw new Error(res.status);
    const found = parseCoords(await res.json());
    try { localStorage.setItem('sso-coords', JSON.stringify(found)); } catch {}
    return found;
  }

  function createMap() {
    map = L.map('map').setView([4.6, -74.1], 6);
    // OpenStreetMap rejects requests without a referrer, which is the case for a double-clicked file.
    const local = location.protocol === 'file:';
    L.tileLayer(local
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'
      : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: local ? 'Mapa &copy; Esri' : '&copy; colaboradores de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    layer = L.layerGroup().addTo(map);
    $('fitColombia').onclick = () => map.fitBounds([[-4.3, -79.1], [12.6, -66.8]]);
    $('fitResults').onclick = () => { lastFit = ''; render(); };
  }

  function popup(items) {
    const p = items[0];
    return `<strong>${esc(p.municipio)}</strong> <span class="muted">${esc(p.departamento)}</span>
      <div>${items.length} ${items.length === 1 ? 'plaza' : 'plazas'}</div>
      <ul class="poplist">${sorted(items).map(r => `<li>
        <b>${money(r.remuneracion)}</b> · inicia ${r.fecha_inicio}${favs.has(r.codigo_plaza) ? ' ★' : ''}
        <div>${esc(r.institucion)}</div>
        <div class="muted">${esc(r.incentivo)}</div>
        <div class="muted">Código ${esc(r.codigo_plaza)}</div>
        <div class="links">${linkButton(mapsSearchUrl(r), '🗺️ Buscar en Google Maps')}</div></li>`).join('')}</ul>`;
  }

  function render() {
    layer.clearLayers();
    const towns = new Map();
    const list = focusId ? plazas.filter(p => p.codigo_plaza === focusId) : shown;
    $('showAll').hidden = !focusId;
    for (const p of list) {
      const key = placeKey(p.departamento, p.municipio);
      if (!towns.has(key)) towns.set(key, []);
      towns.get(key).push(p);
    }
    const points = [], missing = [], markers = [];
    for (const [key, items] of towns) {
      const at = coords[key];
      if (!at) { missing.push(items[0].municipio); continue; }
      points.push(at);
      const incentive = items.some(p => p.conIncentivo === 'Con incentivo');
      const title = `${items[0].municipio}: ${items.length} ${items.length === 1 ? 'plaza' : 'plazas'}`;
      markers.push(L.marker(at, {
        title,
        alt: title,
        icon: L.divIcon({
          className: '',
          html: `<div class="pin${incentive ? ' with' : ''}"><span>${items.length}</span></div>`,
          iconSize: [30, 30], iconAnchor: [15, 36], popupAnchor: [0, -34],
        }),
      }).bindPopup(popup(items), { maxWidth: 300, maxHeight: 280 }).addTo(layer));
    }
    note(focusId
      ? `Mostrando solo la plaza ${focusId} en ${list[0].municipio}. Ubicación aproximada: punto del municipio, no de la sede.` + (missing.length ? ' Sin coordenadas.' : '')
      : `${points.length} municipios en el mapa. El número es la cantidad de plazas; verde indica que al menos una tiene incentivo. Ubicación aproximada: punto del municipio, no de la sede.`
      + (missing.length ? ` Sin coordenadas: ${missing.join(', ')}.` : ''));
    // Reframe only when the set of places changes, so sorting keeps the current zoom.
    const fit = (focusId || '') + [...towns.keys()].sort().join();
    if (points.length && fit !== lastFit) {
      lastFit = fit;
      map.fitBounds(points, { padding: [40, 40], maxZoom: 11, animate: false });
    }
    if (focusId) markers[0]?.openPopup();
  }

  return {
    async show() {
      if (!window.L) return note('No se pudo cargar la librería del mapa. Revisa tu conexión a internet y recarga la página.');
      if (!map) createMap();
      map.invalidateSize();
      if (!coords) {
        note('Cargando ubicaciones de los municipios…');
        try {
          coords = await (loading ??= loadCoords());
        } catch {
          loading = undefined;
          return note('No se pudieron cargar las coordenadas desde datos.gov.co. Revisa tu conexión y vuelve a abrir la pestaña.');
        }
      }
      if (tab === 'mapa') render();
    },
  };
})();
