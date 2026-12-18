// Browser preview only (the real app uses the native map). Shows an OpenStreetMap tile around the pin.
import { Image, Pressable, View } from 'react-native';

export type Pin = { lat: number; lng: number };

function tile(p: Pin, z: number) {
  const n = 2 ** z;
  const x = ((p.lng + 180) / 360) * n;
  const r = (p.lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  return { x, y };
}

export function MapPicker({ value, onChange, height = 300 }: { value: Pin; onChange: (p: Pin) => void; height?: number }) {
  const z = 16;
  const { x, y } = tile(value, z);
  const tx = Math.floor(x), ty = Math.floor(y);
  const size = 256;
  const offX = (x - tx) * size, offY = (y - ty) * size;
  const tiles = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => ({ dx, dy })));
  return (
    <Pressable onPress={() => onChange({ lat: value.lat + 0.0003, lng: value.lng })} style={{ height, borderRadius: 14, overflow: 'hidden', backgroundColor: '#E9EFF5' }}>
      <View style={{ position: 'absolute', left: '50%', top: height / 2 }}>
        {tiles.map(({ dx, dy }) => (
          <Image key={`${dx}${dy}`} source={{ uri: `https://tile.openstreetmap.org/${z}/${tx + dx}/${ty + dy}.png` }}
            style={{ position: 'absolute', width: size, height: size, left: dx * size - offX, top: dy * size - offY }} />
        ))}
        <View style={{ position: 'absolute', left: -14, top: -38, width: 28, height: 38, alignItems: 'center' }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#0077C8', borderWidth: 3, borderColor: '#fff' }} />
          <View style={{ width: 4, height: 10, backgroundColor: '#0077C8' }} />
        </View>
      </View>
    </Pressable>
  );
}
