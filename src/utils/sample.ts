import { context, createCanvas, release, toBlob } from './canvas';
import type { Quad } from '../types';

/**
 * Draws a fictional ID card "photographed" on a desk, with warm light and a shadow,
 * so every tool can be tried without a real document.
 */
export async function makeSample(side: 'front' | 'back') {
  const W = 1600, H = 1200;
  const c = createCanvas(W, H);
  const g = context(c);
  g.fillStyle = '#4a3a2c';
  g.fillRect(0, 0, W, H);

  const cw = 1100, ch = Math.round((cw * 54) / 85.6);
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate(side === 'front' ? -0.05 : 0.04);
  g.translate(-cw / 2, -ch / 2);
  g.fillStyle = '#f4f1e6';
  g.fillRect(0, 0, cw, ch);
  g.fillStyle = side === 'front' ? '#1d5c46' : '#2b4a7a';
  g.fillRect(0, 0, cw, 110);
  g.fillStyle = '#fff';
  g.font = 'bold 46px sans-serif';
  g.fillText('REPUBLIC OF SAMPLELAND', 40, 70);
  g.fillStyle = '#1b1b1b';
  if (side === 'front') {
    g.fillStyle = '#b9c7d6';
    g.fillRect(48, 160, 270, 340);
    g.fillStyle = '#54677d';
    g.beginPath(); g.arc(183, 285, 70, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(183, 470, 115, 95, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#1b1b1b';
    const rows = [['NAME', 'ALEX SAMPLE'], ['DATE OF BIRTH', '01 JAN 1990'], ['ID NUMBER', '0000 1111 2222']];
    rows.forEach(([k, v], i) => {
      g.font = '28px sans-serif'; g.fillText(k, 370, 200 + i * 110);
      g.font = 'bold 48px sans-serif'; g.fillText(v, 370, 252 + i * 110);
    });
    g.font = 'italic bold 40px serif';
    g.fillText('SPECIMEN – NOT A REAL ID', 370, 600);
  } else {
    g.font = '32px sans-serif';
    ['ADDRESS: 12 EXAMPLE ROAD, DEMO CITY 1000', 'This card is a specimen generated in your browser.',
      'It has no legal value.', 'ISSUED: 01 JAN 2025   EXPIRES: 01 JAN 2035']
      .forEach((t, i) => g.fillText(t, 48, 190 + i * 62));
    for (let x = 48, i = 0; x < cw - 60; i++) {
      const bar = 4 + ((i * 7) % 11);
      g.fillRect(x, 470, bar, 160);
      x += bar + 6;
    }
  }
  g.restore();

  // Warm indoor light with a soft diagonal shadow.
  g.globalCompositeOperation = 'multiply';
  const light = g.createLinearGradient(0, 0, W, H);
  light.addColorStop(0, '#fff0c4');
  light.addColorStop(0.45, '#f6e2ae');
  light.addColorStop(1, '#8d8069');
  g.fillStyle = light;
  g.fillRect(0, 0, W, H);

  // Corner positions of the drawn card (used if automatic detection is unsure).
  const a = side === 'front' ? -0.05 : 0.04;
  const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = (sx * cw) / 2, y = (sy * ch) / 2;
    return { x: (W / 2 + x * Math.cos(a) - y * Math.sin(a)) / W, y: (H / 2 + x * Math.sin(a) + y * Math.cos(a)) / H };
  }) as Quad;
  const blob = await toBlob(c, 0.92);
  release(c);
  return { blob, width: W, height: H, quad };
}
