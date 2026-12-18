/**
 * Genera los iconos de la PWA (public/icons) y las imágenes fuente de Android
 * (assets/, que luego procesa `npx capacitor-assets generate --android`)
 * a partir del corazón de la marca. Uso: npm run icons
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const ROSE = '#B5345F';
const CREAM = '#FFF6F3';
const NIGHT = '#1E1517';
const HEART =
  'M32 50s-16-9.6-16-21.2C16 22.7 20.6 18 26.2 18c2.6 0 4.6 1 5.8 2.8C33.2 19 35.2 18 37.8 18 43.4 18 48 22.7 48 28.8 48 40.4 32 50 32 50z';

/** Corazón escalado (scale = fracción del lienzo que ocupa la caja 64x64). */
function heart(size, scale, fill) {
  const k = (size * scale) / 64;
  const off = (size - size * scale) / 2;
  return `<path d="${HEART}" fill="${fill}" transform="translate(${off} ${off}) scale(${k})"/>`;
}

function svg(size, { bg, radius = 0, scale, fill }) {
  const rect = bg ? `<rect width="${size}" height="${size}" rx="${radius}" fill="${bg}"/>` : '';
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${rect}${heart(size, scale, fill)}</svg>`,
  );
}

async function png(file, size, opts) {
  await sharp(svg(size, opts)).png().toFile(file);
  console.log(`✔ ${file}`);
}

mkdirSync('public/icons', { recursive: true });
mkdirSync('assets', { recursive: true });

// PWA
await png('public/icons/icon-192.png', 192, { bg: ROSE, radius: 42, scale: 1, fill: CREAM });
await png('public/icons/icon-512.png', 512, { bg: ROSE, radius: 112, scale: 1, fill: CREAM });
await png('public/icons/icon-maskable-512.png', 512, { bg: ROSE, scale: 0.8, fill: CREAM });
await png('public/icons/apple-touch-icon.png', 180, { bg: ROSE, scale: 0.9, fill: CREAM });
await png('public/icons/badge-96.png', 96, { scale: 1.1, fill: '#FFFFFF' });

// Android (fuentes para @capacitor/assets)
await png('assets/icon-only.png', 1024, { bg: ROSE, scale: 0.9, fill: CREAM });
await png('assets/icon-foreground.png', 1024, { scale: 0.62, fill: CREAM });
await png('assets/icon-background.png', 1024, { bg: ROSE, scale: 0, fill: ROSE });
await png('assets/splash.png', 2732, { bg: CREAM, scale: 0.22, fill: ROSE });
await png('assets/splash-dark.png', 2732, { bg: NIGHT, scale: 0.22, fill: '#FF9BB9' });
