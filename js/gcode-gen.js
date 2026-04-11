// ============================================================
// G-Code Generator & Preview Renderer
// ============================================================

/**
 * Nearest neighbor sort — optimizes drill path for shortest travel.
 * @param {Array<{x:number, y:number}>} points
 * @returns {Array<{x:number, y:number}>}
 */
function nearestNeighborSort(points) {
  if (points.length <= 1) return points;
  const remaining = points.map((p, i) => ({ ...p, idx: i }));
  const sorted = [];
  let cx = 0, cy = 0;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const dx = remaining[i].x - cx;
      const dy = remaining[i].y - cy;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const picked = remaining.splice(bestIdx, 1)[0];
    cx = picked.x;
    cy = picked.y;
    sorted.push({ x: picked.x, y: picked.y });
  }
  return sorted;
}

/**
 * Generate G-Code from drill points.
 * Returns an array of string chunks (not one giant string) for memory efficiency.
 * @param {Array<{x:number, y:number}>} points
 * @param {Object} params — CNC parameters
 * @returns {string[]}
 */
function generateGCode(points, params = {}) {
  const spindle = params.spindle || 12000;
  const feed = params.feed || 4800;
  const depth = params.depth || -1.830;
  const safeZ = params.safeZ || 50;
  const approachZ = params.approachZ || 1.000;
  const tool = params.tool || 1;

  const safeZStr = safeZ.toFixed(3);
  const approachZStr = approachZ.toFixed(3);
  const depthStr = depth.toFixed(3);
  const feedStr = feed.toFixed(1);

  const parts = [];

  // Header
  parts.push(`T${tool}M6\n`);
  parts.push(`G0Z${safeZStr}\n`);
  parts.push(`G0X0.000Y0.000S${spindle}M3\n`);

  // Drill points (4 lines each, combined per point for efficiency)
  for (let i = 0; i < points.length; i++) {
    const x = points[i].x.toFixed(3);
    const y = points[i].y.toFixed(3);
    parts.push(`G0X${x}Y${y}\nG0X${x}Y${y}Z${approachZStr}\nG1Z${depthStr}F${feedStr}\nG0Z${approachZStr}\n`);
  }

  // Footer
  parts.push(`G0X0.000Y0.000Z${safeZStr}\n`);
  parts.push(`G0Z${safeZStr}\n`);
  parts.push(`G0X0Y0\n`);
  parts.push(`M30\n`);

  return parts;
}

/**
 * Draw drill point preview on a canvas.
 * Uses single-path rendering for performance with large point sets.
 * @param {HTMLCanvasElement} canvas
 * @param {Array<{x:number, y:number}>} points
 */
function drawPreview(canvas, points) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;

  // Read theme colors
  const styles = getComputedStyle(document.documentElement);
  const canvasBg = styles.getPropertyValue('--canvas-bg').trim() || '#0d0d14';
  const canvasGrid = styles.getPropertyValue('--canvas-grid').trim() || '#1a1a26';
  const canvasDot = styles.getPropertyValue('--canvas-dot').trim() || '#f59e0b';

  // Background
  ctx.fillStyle = canvasBg;
  ctx.fillRect(0, 0, w, h);

  if (points.length === 0) return { spanX: 0, spanY: 0 };

  // Compute bounds
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const margin = 30;
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const scale = Math.min((w - margin * 2) / spanX, (h - margin * 2) / spanY);
  const ox = (w - spanX * scale) / 2;
  const oy = (h - spanY * scale) / 2;

  // Grid lines
  ctx.strokeStyle = canvasGrid;
  ctx.lineWidth = 0.5;
  const gridStep = 50;
  for (let gx = 0; gx <= spanX; gx += gridStep) {
    const sx = ox + gx * scale;
    ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
  }
  for (let gy = 0; gy <= spanY; gy += gridStep) {
    const sy = oy + gy * scale;
    ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
  }

  // Points — single path for performance
  const dotSize = Math.max(1, Math.min(3, 800 / points.length));
  ctx.fillStyle = canvasDot;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const sx = ox + (p.x - minX) * scale;
    const sy = oy + (p.y - minY) * scale;
    ctx.moveTo(sx + dotSize, sy);
    ctx.arc(sx, sy, dotSize, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;

  return { spanX, spanY };
}
