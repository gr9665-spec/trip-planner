// 사진을 줄여서 두 벌로 만든다: 목록용 작은 사진(일정과 함께 저장), 크게 보기용(따로 저장, 눌렀을 때만 받음)
const FULL_MAX = 380000, THUMB_MAX = 14000;

function draw(img, w, h, crop) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(img, ...crop, 0, 0, w, h);
  return c;
}
function encode(canvas, start, max) {
  for (let q = start; q >= 0.3; q -= 0.1) { const s = canvas.toDataURL('image/jpeg', q); if (s.length <= max) return s; }
  return null;
}
async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* 아래 방법으로 다시 */ }
  const url = URL.createObjectURL(file);
  try { const i = new Image(); i.src = url; await i.decode(); return i; } finally { URL.revokeObjectURL(url); }
}
export async function shrink(file) {
  const img = await decode(file), W = img.width, H = img.height;
  let full = null;
  for (let side = 1280; !full && side >= 480; side -= 200) {
    const k = Math.min(1, side / Math.max(W, H));
    full = encode(draw(img, Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)), [0, 0, W, H]), 0.75, FULL_MAX);
  }
  const s = Math.min(W, H);
  const thumb = encode(draw(img, 168, 168, [(W - s) / 2, (H - s) / 2, s, s]), 0.7, THUMB_MAX);
  if (!full || !thumb) throw new Error('사진을 줄이지 못함');
  return { full, thumb };
}
export const isPhoto = s => typeof s === 'string' && s.startsWith('data:image/jpeg;base64,');
