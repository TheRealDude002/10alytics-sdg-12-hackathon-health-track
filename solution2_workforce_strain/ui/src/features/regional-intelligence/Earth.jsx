import React, { useEffect, useRef } from 'react';
import textureUrl from './earth.svg';

let texturePromise;
function loadTexture() {
  if (!texturePromise)
    texturePromise = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        resolve(context.getImageData(0, 0, image.width, image.height));
      };
      image.onerror = reject;
      image.src = textureUrl;
    });
  return texturePromise;
}

// Cache the inverse projection for the current tilt. Longitude only shifts the texture.
let surface;
let surfacePitch;
const size = 440;
function globeSurface(pitch) {
  if (surfacePitch === pitch) return surface;
  surfacePitch = pitch;
  surface = [];
  const tilt = (pitch * Math.PI) / 180;
  const sinTilt = Math.sin(tilt);
  const cosTilt = Math.cos(tilt);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const east = ((x + 0.5) * 2) / size - 1;
      const north = 1 - ((y + 0.5) * 2) / size;
      const depth = Math.sqrt(1 - east * east - north * north);
      if (!Number.isFinite(depth)) continue;
      const lat = Math.asin(north * cosTilt + depth * sinTilt);
      const lon = Math.atan2(
        east,
        depth * cosTilt - north * sinTilt,
      );
      const light =
        0.82 + 0.19 * Math.max(0, -0.42 * east + 0.5 * north + 0.74 * depth);
      surface.push([
        (y * size + x) * 4,
        lon / (2 * Math.PI) + 0.5,
        0.5 - lat / Math.PI,
        light,
        (1 - depth) ** 5,
      ]);
    }
  return surface;
}

export default function Earth({ center, pitch, flat }) {
  const ref = useRef(null);
  const buffer = useRef(null);
  useEffect(() => {
    if (flat) return;
    let active = true;
    loadTexture()
      .then((texture) => {
        if (!active) return;
        const ctx = ref.current.getContext('2d');
        const pixels = buffer.current ??= ctx.createImageData(size, size);
        for (const [index, lon, lat, light, rim] of globeSurface(pitch)) {
          const u = (((lon + center / 360) % 1) + 1) % 1;
          const source =
            (Math.floor(lat * texture.height) * texture.width +
              Math.floor(u * texture.width)) *
            4;
          pixels.data[index] = texture.data[source] * light + 72 * rim;
          pixels.data[index + 1] = texture.data[source + 1] * light + 115 * rim;
          pixels.data[index + 2] = texture.data[source + 2] * light + 135 * rim;
          pixels.data[index + 3] = 255;
        }
        ctx.putImageData(pixels, 0, 0);
      })
      .catch(() => {}); // The underlying geographic dots remain available if the texture fails.
    return () => {
      active = false;
    };
  }, [center, pitch, flat]);
  if (flat)
    return <image href={textureUrl} x="30" y="6.75" width="666" height="333" />;
  return (
    <foreignObject x="203" y="14" width="314" height="314" pointerEvents="none">
      <canvas
        ref={ref}
        width={size}
        height={size}
        style={{ width: '100%', height: '100%' }}
      />
    </foreignObject>
  );
}
