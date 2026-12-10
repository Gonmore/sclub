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

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initialLat?: string | number | null;
  initialLng?: string | number | null;
  radiusMeters?: number | null;
  title?: string;
  onSave: (v: { lat: number; lng: number; radiusMeters: number }) => void;
  saving?: boolean;
};

function num(v: any): number | null {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function LocationPickerModal({ open, onOpenChange, initialLat, initialLng, radiusMeters, title, onSave, saving }: Props) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapObj = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const [lat, setLat] = useState<number | null>(num(initialLat));
  const [lng, setLng] = useState<number | null>(num(initialLng));
  const [radius, setRadius] = useState<string>(String(radiusMeters ?? 1000));

  useEffect(() => {
    if (open) {
      setLat(num(initialLat));
      setLng(num(initialLng));
      setRadius(String(radiusMeters ?? 1000));
    }
  }, [open, initialLat, initialLng, radiusMeters]);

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
      const la2 = p.coords.latitude; const ln2 = p.coords.longitude;
      setLat(la2); setLng(ln2);
      const map = mapObj.current;
      if (map) {
        const ll: [number, number] = [la2, ln2];
        if (!markerRef.current) markerRef.current = L.marker(ll).addTo(map);
        else markerRef.current.setLatLng(ll);
        const r = Math.min(1000, Math.max(50, Number(radius) || 1000));
        if (!circleRef.current) circleRef.current = L.circle(ll, { radius: r, color: '#0ea5e9' }).addTo(map);
        else { circleRef.current.setLatLng(ll); circleRef.current.setRadius(r); }
        map.setView(ll, 17);
      }
    }, () => alert('No se pudo obtener la ubicación. Revisa permisos de GPS.'), { enableHighAccuracy: true, timeout: 12000 });
  }

  const selected = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader title={title ?? 'Ubicación de la sesión'} />
        <div className="space-y-3">
          <div ref={mapRef} className="w-full rounded-md border border-border" style={{ height: 320 }} />
          <div className="flex gap-2 flex-wrap">
            <Button type="button" size="sm" variant="outline" onClick={useMyLocation}>Usar mi ubicación</Button>
            <div className="text-xs text-muted self-center">{selected ? `Seleccionado: ${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : 'Toca el mapa para marcar un punto.'}</div>
          </div>
          <div className="space-y-1">
            <Label>Radio (m, máx 1000)</Label>
            <Input type="number" min={50} max={1000} value={radius} onChange={(e) => setRadius(e.target.value)} />
          </div>
          <Button className="w-full" disabled={!selected || saving} onClick={() => { if (!selected) return; const r = Math.min(1000, Math.max(50, Number(radius) || 1000)); onSave({ lat: lat!, lng: lng!, radiusMeters: r }); }}>
            {saving ? 'Guardando...' : 'Guardar dirección'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
