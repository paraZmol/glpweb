import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MapProvider } from './map-provider';

// OpenStreetMap tile policy: the attribution stays on the map, the Referer is sent (never set a
// no-referrer policy), tiles are fetched only for what is on screen and the browser cache is
// honoured. Nothing here prefetches, and the zoom stops where the street level ends.
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
const MAX_ZOOM = 19;
const PIN_ZOOM = 17;

const PIN_SVG =
  '<svg viewBox="0 0 32 42" width="32" height="42" aria-hidden="true"><path d="M16 1C8 1 2 7 2 15c0 10 14 26 14 26s14-16 14-26C30 7 24 1 16 1z" fill="var(--flame)" stroke="#fff" stroke-width="2"/><circle cx="16" cy="15" r="5" fill="#fff"/></svg>';

const pinIcon = L.divIcon({
  html: PIN_SVG,
  className: 'bg-transparent border-0',
  iconSize: [32, 42],
  iconAnchor: [16, 41],
});

export const leafletProvider: MapProvider = {
  mountPinMap({ container, center, zoom, pin, onPick, onTilesFailed, pinLabel }) {
    const map = L.map(container, { center: [center.lat, center.lng], zoom, maxZoom: MAX_ZOOM });
    const tiles = L.tileLayer(TILE_URL, { maxZoom: MAX_ZOOM, attribution: ATTRIBUTION });
    let hasReported = false;
    tiles.on('tileerror', () => {
      if (hasReported) return;
      hasReported = true;
      onTilesFailed?.();
    });
    tiles.addTo(map);

    let marker: L.Marker | null = null;
    const report = (latlng: L.LatLng) => onPick({ lat: latlng.lat, lng: latlng.lng });
    const place = (point: { lat: number; lng: number }) => {
      const latlng = L.latLng(point.lat, point.lng);
      if (marker) {
        marker.setLatLng(latlng);
        return;
      }
      marker = L.marker(latlng, { icon: pinIcon, draggable: true, alt: pinLabel, title: pinLabel });
      marker.on('dragend', () => marker && report(marker.getLatLng()));
      marker.addTo(map);
    };
    if (pin) place(pin);
    map.on('click', (event: L.LeafletMouseEvent) => {
      place(event.latlng);
      report(event.latlng);
    });

    // A zoom animation (the wheel, a pinch) ends on a 250 ms timer that Leaflet does not cancel
    // on remove(): removed mid-zoom, that timer reads the panes already gone and throws
    // "_leaflet_pos". So a map removed while zooming is removed once that zoom ends.
    let isZooming = false;
    map.on('zoomanim', () => (isZooming = true));
    map.on('zoomend', () => (isZooming = false));

    return {
      setPin(point) {
        if (!point) {
          marker?.remove();
          marker = null;
          return;
        }
        place(point);
        map.setView([point.lat, point.lng], Math.max(map.getZoom(), PIN_ZOOM));
      },
      destroy() {
        map.stop();
        if (isZooming) map.once('zoomend', () => map.remove());
        else map.remove();
      },
    };
  },
};
