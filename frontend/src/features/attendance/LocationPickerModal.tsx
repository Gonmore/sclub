import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// @ts-ignore
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow });

type KnownLocation = { id: string; name: string; locationLat: string | number; locationLng: string | number; geofenceRadiusMeters?: number | null };
type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initialLat?: string | number | null;
  initialLng?: string | number | null;
  initialName?: string | null;
  initialLocationId?: string | null;
  radiusMeters?: number | null;
  title?: string;
  searchContext?: string;
  knownLocations?: KnownLocation[];
  onSave: (v: { lat: number; lng: number; radiusMeters: number; name?: string; locationId?: string | null; saveAsKnown?: boolean }) => void;
  saving?: boolean;
};
type SearchResult = { display_name: string; lat: string; lon: string };

function num(v: any): number | null {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function LocationPickerModal({ open, onOpenChange, initialLat, initialLng, initialName, initialLocationId, radiusMeters, title, searchContext, knownLocations = [], onSave, saving }: Props) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapObj = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const [lat, setLat] = useState<number | null>(num(initialLat));
  const [lng, setLng] = useState<number | null>(num(initialLng));
  const [radius, setRadius] = useState<string>(String(radiusMeters ?? 1000));
  const [name, setName] = useState<string>(initialName ?? '');
  const [locationId, setLocationId] = useState<string>(initialLocationId ?? '');
  const [saveAsKnown, setSaveAsKnown] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (open) {
      setLat(num(initialLat));
      setLng(num(initialLng));
      setRadius(String(radiusMeters ?? 1000));
      setName(initialName ?? '');
      setLocationId(initialLocationId ?? '');
      setSaveAsKnown(false);
      setQuery('');
      setResults([]);
    }
  }, [open, initialLat, initialLng, initialName, initialLocationId, radiusMeters]);

  function placePoint(la2: number, ln2: number, zoom = 17) {
    setLat(la2); setLng(ln2);
    const map = mapObj.current;
    if (!map) return;
    const ll: [number, number] = [la2, ln2];
    if (!markerRef.current) markerRef.current = L.marker(ll).addTo(map);
    else markerRef.current.setLatLng(ll);
    const r = Math.min(1000, Math.max(50, Number(radius) || 1000));
    if (!circleRef.current) circleRef.current = L.circle(ll, { radius: r, color: '#0ea5e9' }).addTo(map);
    else { circleRef.current.setLatLng(ll); circleRef.current.setRadius(r); }
    map.setView(ll, zoom);
  }

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      if (!mapRef.current) return;
      if (mapObj.current) { mapObj.current.remove(); mapObj.current = null; markerRef.current = null; circleRef.current = null; }
      const la = num(initialLat);
      const ln = num(initialLng);
      const center: [number, number] = la != null && ln != null ? [la, ln] : [-17.7833, -63.1821];
      const map = L.map(mapRef.current).setView(center, la != null && ln != null ? 16 : 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap' }).addTo(map);
      const place = (la2: number, ln2: number) => {
        setLat(la2); setLng(ln2);
        const ll: [number, number] = [la2, ln2];
        if (!markerRef.current) markerRef.current = L.marker(ll).addTo(map);
        else markerRef.current.setLatLng(ll);
        const r = Math.min(1000, Math.max(50, Number(radius) || 1000));
        if (!circleRef.current) circleRef.current = L.circle(ll, { radius: r, color: '#0ea5e9' }).addTo(map);
        else { circleRef.current.setLatLng(ll); circleRef.current.setRadius(r); }
      };
      if (la != null && ln != null) place(la, ln);
      map.on('click', (e: L.LeafletMouseEvent) => place(e.latlng.lat, e.latlng.lng));
      mapObj.current = map;
      setTimeout(() => map.invalidateSize(), 150);
    }, 60);
    return () => { clearTimeout(t); if (mapObj.current) { mapObj.current.remove(); mapObj.current = null; markerRef.current = null; circleRef.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    const r = Math.min(1000, Math.max(50, Number(radius) || 1000));
    if (circleRef.current) circleRef.current.setRadius(r);
  }, [radius]);

  function useMyLocation() {
    if (!navigator.geolocation) { alert('Geolocalización no disponible'); return; }
    navigator.geolocation.getCurrentPosition((p) => {
      placePoint(p.coords.latitude, p.coords.longitude, 17);
    }, () => alert('No se pudo obtener la ubicación. Revisa permisos de GPS.'), { enableHighAccuracy: true, timeout: 12000 });
  }

  async function searchPlace() {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    try {
      const ctx = (searchContext ?? '').trim();
      const parts = ctx.split(',').map((p) => p.trim()).filter(Boolean);
      const city = parts[0] ?? '';
      const countryCode = (parts[1] ?? '').toLowerCase();
      const qWithCtx = city && !q.toLowerCase().includes(city.toLowerCase()) ? `${q}, ${city}` : q;
      const run = async (term: string, cc?: string) => {
        const params = new URLSearchParams({ format: 'jsonv2', limit: '6', q: term, addressdetails: '0' });
        if (cc) params.set('countrycodes', cc);
        const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, { headers: { 'Accept': 'application/json', 'Accept-Language': 'es' } });
        const data = (await res.json()) as SearchResult[];
        return Array.isArray(data) ? data : [];
      };
      let data = await run(qWithCtx, countryCode || undefined);
      if (!data.length && countryCode) data = await run(qWithCtx);
      if (!data.length && qWithCtx !== q) data = await run(q, countryCode || undefined);
      if (!data.length && qWithCtx !== q) data = await run(q);
      setResults(data);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  const selected = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader title={title ?? 'Ubicación de la sesión'} />
        <div className="space-y-3">
          {knownLocations.length > 0 && (
            <div className="space-y-1">
              <Label>Ubicación conocida</Label>
              <select className="h-10 w-full rounded-sm border border-border bg-white px-2 text-sm" value={locationId} onChange={(e) => {
                const id = e.target.value; setLocationId(id);
                const loc = knownLocations.find((l) => l.id === id);
                if (loc) { setName(loc.name); setRadius(String(loc.geofenceRadiusMeters ?? 1000)); placePoint(Number(loc.locationLat), Number(loc.locationLng), 16); }
              }}>
                <option value="">Seleccionar...</option>
                {knownLocations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
          )}
          <div className="space-y-1">
            <Label>Buscar lugar</Label>
            <div className="flex gap-2">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ej: cancha de blooming" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void searchPlace(); } }} />
              <Button type="button" variant="outline" onClick={() => void searchPlace()} disabled={searching || !query.trim()}>{searching ? '...' : 'Buscar'}</Button>
            </div>
            {results.length > 0 && (
              <div className="max-h-36 overflow-y-auto border border-border rounded-sm divide-y divide-border bg-white">
                {results.map((r, i) => (
                  <button key={`${r.lat}-${r.lon}-${i}`} type="button" className="w-full text-left px-2 py-1.5 text-xs hover:bg-muted/10" onClick={() => { placePoint(Number(r.lat), Number(r.lon), 16); setResults([]); if (!name) setName(r.display_name.split(',')[0] ?? ''); }}>
                    {r.display_name}
                  </button>
                ))}
              </div>
            )}
            <div className="text-xs text-muted">Si no aparece, busca un punto cercano y luego toca el mapa para ajustar el punto exacto.</div>
          </div>

          <div ref={mapRef} className="w-full rounded-md border border-border" style={{ height: 320 }} />

          <div className="flex gap-2 flex-wrap">
            <Button type="button" size="sm" variant="outline" onClick={useMyLocation}>Usar mi ubicación</Button>
            <div className="text-xs text-muted self-center">{selected ? `Seleccionado: ${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : 'Toca el mapa para marcar un punto.'}</div>
          </div>
          <div className="space-y-1">
            <Label>Nombre de la cancha/lugar (opcional)</Label>
            <Input value={name} onChange={(e) => { setName(e.target.value); if (locationId) setLocationId(''); }} placeholder="Ej: Cancha La Bombonera 1" />
            <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={saveAsKnown} onChange={(e) => setSaveAsKnown(e.target.checked)} />Guardar como ubicación conocida</label>
          </div>
          <div className="space-y-1">
            <Label>Radio (m, máx 1000)</Label>
            <Input type="number" min={50} max={1000} value={radius} onChange={(e) => setRadius(e.target.value)} />
          </div>
          <Button className="w-full" disabled={!selected || saving} onClick={() => { if (!selected) return; const r = Math.min(1000, Math.max(50, Number(radius) || 1000)); onSave({ lat: lat!, lng: lng!, radiusMeters: r, name: name.trim() || undefined, locationId: locationId || null, saveAsKnown: saveAsKnown && !!name.trim() }); }}>
            {saving ? 'Guardando...' : 'Guardar dirección'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
