// ============================================================
// DXF Parser — Spline center extraction for CNC drill points
// ============================================================
//
// VERIFIED TRANSFORM (matches ArtCAM output 100%):
//   - Uses boundary spline (work area rectangle) as coordinate origin
//   - Falls back to drill point bounds when no boundary exists
//   - Supports Y flip toggle for different CorelDRAW export orientations

/**
 * Parse a DXF file and extract drill point centers from spline entities.
 * @param {string} content — Raw DXF file text
 * @param {Object} options
 * @param {boolean} options.flipY — Mirror Y axis (default: true)
 * @returns {{ centers: Array<{x:number, y:number}>, offsetX: number, offsetY: number }}
 */
function parseDXFSplines(content, options = {}) {
  const flipY = options.flipY !== undefined ? options.flipY : true;

  // Normalize line endings
  content = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Parse into group code/value pairs (standard DXF format)
  const rawLines = content.split('\n');
  const pairs = [];
  for (let i = 0; i < rawLines.length - 1; i += 2) {
    const code = parseInt(rawLines[i].trim(), 10);
    const value = rawLines[i + 1] ? rawLines[i + 1].trim() : '';
    if (!isNaN(code)) {
      pairs.push({ code, value });
    }
  }

  // Extract every SPLINE entity with its control points
  const splines = [];
  let inSpline = false;
  let knotCount = 0;
  let pastKnots = false;
  let xs = [], ys = [];

  function saveSpline() {
    if (xs.length > 0 && ys.length > 0) {
      const sumX = xs.reduce((a, b) => a + b, 0);
      const sumY = ys.reduce((a, b) => a + b, 0);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      splines.push({
        cx: sumX / xs.length,
        cy: sumY / ys.length,
        w: maxX - minX,
        h: maxY - minY,
        xs: xs.slice(),
        ys: ys.slice()
      });
    }
  }

  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (p.code === 0) {
      if (inSpline) saveSpline();
      if (p.value === 'SPLINE') {
        inSpline = true;
        knotCount = 0;
        pastKnots = false;
        xs = [];
        ys = [];
      } else {
        inSpline = false;
      }
      continue;
    }
    if (!inSpline) continue;

    if (p.code === 40) {
      knotCount++;
      if (knotCount >= 8) pastKnots = true;
    }
    if (pastKnots) {
      if (p.code === 10) {
        const v = parseFloat(p.value);
        if (!isNaN(v)) xs.push(v);
      } else if (p.code === 20) {
        const v = parseFloat(p.value);
        if (!isNaN(v)) ys.push(v);
      }
    }
  }
  if (inSpline) saveSpline();

  if (splines.length === 0) {
    return { centers: [], offsetX: 0, offsetY: 0 };
  }

  // Find median spline width to identify the boundary outline
  const widths = splines.map(s => s.w).sort((a, b) => a - b);
  const medianWidth = widths[Math.floor(widths.length / 2)];

  // Separate drill splines from boundary splines
  const drillSplines = splines.filter(s => s.w < medianWidth * 3);
  const boundarySplines = splines.filter(s => s.w >= medianWidth * 3);

  // Compute origin from BOUNDARY if one exists, otherwise from all spline points
  let originMinX, originMinY, originMaxY;
  if (boundarySplines.length > 0) {
    const boundary = boundarySplines.reduce((a, b) => (a.w * a.h > b.w * b.h ? a : b));
    originMinX = Math.min(...boundary.xs);
    originMinY = Math.min(...boundary.ys);
    originMaxY = Math.max(...boundary.ys);
  } else {
    let minX = Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of splines) {
      for (const x of s.xs) if (x < minX) minX = x;
      for (const y of s.ys) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    originMinX = minX;
    originMinY = minY;
    originMaxY = maxY;
  }

  const offsetX = -originMinX;

  // Apply coordinate transform
  const centers = drillSplines.map(s => ({
    x: s.cx + offsetX,
    y: flipY ? (originMaxY - s.cy) : (s.cy - originMinY)
  }));

  return { centers, offsetX, offsetY: flipY ? originMaxY : -originMinY };
}
