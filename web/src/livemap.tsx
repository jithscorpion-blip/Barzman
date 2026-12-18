// Customer tracking map: the van's live GPS position (from the driver app) and the delivery pin,
// joined by the road route when a Mapbox token is set.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { addBaseLayer, roadPath } from './maps';

type P = { lat: number; lng: number };

export function LiveTrackMap({ van, dest, label }: { van: P; dest: P; label: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true });
    addBaseLayer(m);
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    m.fitBounds(L.latLngBounds([[van.lat, van.lng], [dest.lat, dest.lng]]).pad(0.3));
    return () => { m.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    let on = true;
    const line = L.polyline([[van.lat, van.lng], [dest.lat, dest.lng]], { className: 'vline pending' }).addTo(g);
    roadPath([[van.lat, van.lng], [dest.lat, dest.lng]]).then((r) => { if (on && r) { line.setLatLngs(r); line.getElement()?.classList.remove('pending'); } });
    L.marker([dest.lat, dest.lng], { icon: L.divIcon({ className: '', html: '<div class="bz-home">⌂</div>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(g);
    L.marker([van.lat, van.lng], { icon: L.divIcon({ className: '', html: '<div class="bz-van">VAN</div>', iconSize: [64, 26], iconAnchor: [32, 13] }), zIndexOffset: 1000, title: label }).addTo(g);
    return () => { on = false; };
  }, [van.lat, van.lng, dest.lat, dest.lng]);
  return <div ref={el} className="mapbox live-map" role="img" aria-label={label} />;
}
