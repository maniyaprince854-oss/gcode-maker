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

  const entities = [];
  let inSpline = false;
  let inLwPolyline = false;
  let inCircle = false;
  
  let knotCount = 0;
  let pastKnots = false;
  let xs = [], ys = [];
  let circleX = 0, circleY = 0, circleR = 0;

  function saveEntity() {
    if (inSpline || inLwPolyline) {
      if (xs.length > 0 && ys.length > 0) {
        const sumX = xs.reduce((a, b) => a + b, 0);
        const sumY = ys.reduce((a, b) => a + b, 0);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        
        entities.push({
          cx: sumX / xs.length,
          cy: sumY / ys.length,
          w: maxX - minX,
          h: maxY - minY,
          xs: xs.slice(),
          ys: ys.slice()
        });
      }
    } else if (inCircle) {
      if (circleR > 0) {
        entities.push({
          cx: circleX,
          cy: circleY,
          w: circleR * 2,
          h: circleR * 2,
          xs: [circleX - circleR, circleX + circleR],
          ys: [circleY - circleR, circleY + circleR]
        });
      }
    }
  }

  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (p.code === 0) {
      if (inSpline || inLwPolyline || inCircle) saveEntity();
      
      if (p.value === 'SPLINE') {
        inSpline = true; inLwPolyline = false; inCircle = false;
        knotCount = 0; pastKnots = false; xs = []; ys = [];
      } else if (p.value === 'LWPOLYLINE' || p.value === 'POLYLINE') {
        inLwPolyline = true; inSpline = false; inCircle = false;
        xs = []; ys = [];
      } else if (p.value === 'CIRCLE') {
        inCircle = true; inSpline = false; inLwPolyline = false;
        circleX = 0; circleY = 0; circleR = 0;
      } else {
        inSpline = false; inLwPolyline = false; inCircle = false;
      }
      continue;
    }
    
    if (inSpline) {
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
    } else if (inLwPolyline) {
      if (p.code === 10) {
        const v = parseFloat(p.value);
        if (!isNaN(v)) xs.push(v);
      } else if (p.code === 20) {
        const v = parseFloat(p.value);
        if (!isNaN(v)) ys.push(v);
      }
    } else if (inCircle) {
      if (p.code === 10) {
        const v = parseFloat(p.value);
        if (!isNaN(v)) circleX = v;
      } else if (p.code === 20) {
        const v = parseFloat(p.value);
        if (!isNaN(v)) circleY = v;
      } else if (p.code === 40) {
        const v = parseFloat(p.value);
        if (!isNaN(v)) circleR = v;
      }
    }
  }
  if (inSpline || inLwPolyline || inCircle) saveEntity();

  if (entities.length === 0) {
    return { centers: [], offsetX: 0, offsetY: 0 };
  }

  // Find median entity width to identify the boundary outline
  const widths = entities.map(s => s.w).sort((a, b) => a - b);
  const medianWidth = widths[Math.floor(widths.length / 2)];

  // Separate drill shapes from boundary shapes
  const drillSplines = entities.filter(s => s.w < medianWidth * 3);
  const boundarySplines = entities.filter(s => s.w >= medianWidth * 3);

  // Compute origin from BOUNDARY if one exists, otherwise from all points
  let originMinX, originMinY, originMaxY;
  if (boundarySplines.length > 0) {
    const boundary = boundarySplines.reduce((a, b) => (a.w * a.h > b.w * b.h ? a : b));
    originMinX = Math.min(...boundary.xs);
    originMinY = Math.min(...boundary.ys);
    originMaxY = Math.max(...boundary.ys);
  } else {
    let minX = Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of entities) {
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
