// ============================================================
// Nova G-Code Maker — Main Application
// ============================================================

const state = {
  files: [],    // { name, content, status }
  results: [],  // { name, gcodeParts, size, points }
};

// ---- DOM References ----
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const fileList = document.getElementById('fileList');
const convertBtn = document.getElementById('convertBtn');
const statsBar = document.getElementById('statsBar');
const previewSection = document.getElementById('previewSection');
const previewCanvas = document.getElementById('previewCanvas');
const previewLabel = document.getElementById('previewLabel');
const resultsSection = document.getElementById('resultsSection');
const resultsList = document.getElementById('resultsList');
const downloadAllBtn = document.getElementById('downloadAllBtn');
const logOutput = document.getElementById('logOutput');

// ---- File Upload ----
dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  handleFiles(e.dataTransfer.files);
});
fileInput.addEventListener('change', e => handleFiles(e.target.files));

function handleFiles(fileObjs) {
  for (const f of fileObjs) {
    const ext = f.name.toLowerCase();
    
    // Check if it's a supported file or one we should show a warning for
    if (!ext.endsWith('.dxf') && !ext.endsWith('.cdr') && !ext.endsWith('.tap') && !ext.endsWith('.nc') && !ext.endsWith('.txt')) continue;
    if (state.files.find(sf => sf.name === f.name)) continue;

    if (ext.endsWith('.cdr')) {
      state.files.push({ name: f.name, status: 'error', errorMessage: 'Please export as .DXF in CorelDRAW first!' });
      renderFileList();
      continue;
    }

    if (ext.endsWith('.tap') || ext.endsWith('.nc') || ext.endsWith('.txt')) {
      state.files.push({ name: f.name, status: 'error', errorMessage: 'This is G-Code. Upload a .DXF to create G-Code.' });
      renderFileList();
      continue;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      state.files.push({ name: f.name, content: ev.target.result, status: 'pending' });
      renderFileList();
      convertBtn.disabled = false;
    };
    reader.readAsText(f);
  }
}

function renderFileList() {
  fileList.innerHTML = state.files.map((f, i) => {
    let extType = 'DXF';
    if (f.name.toLowerCase().endsWith('.cdr')) extType = 'CDR';
    else if (f.name.toLowerCase().match(/\.(tap|nc|txt)$/)) extType = 'G-CODE';

    let statusText = '';
    if (f.status === 'pending') statusText = 'Ready';
    else if (f.status === 'done') statusText = '✓ Done';
    else statusText = f.errorMessage || '✗ Error';

    return `
    <div class="file-item">
      <div class="file-icon" ${extType !== 'DXF' ? 'style="background:#ef444420;color:#ef4444;"' : ''}>${extType}</div>
      <div class="file-name">${f.name}</div>
      <div class="file-status ${f.status}" ${f.status === 'error' ? 'style="color:#ef4444;"' : ''}>${statusText}</div>
      <button class="remove-btn" onclick="removeFile(${i})">×</button>
    </div>
    `;
  }).join('');
}

function removeFile(i) {
  state.files.splice(i, 1);
  renderFileList();
  convertBtn.disabled = state.files.length === 0;
}

// ---- Read UI Parameters ----
function readParams() {
  return {
    spindle: parseInt(document.getElementById('paramSpindle').value) || 12000,
    feed: parseFloat(document.getElementById('paramFeed').value) || 4800,
    depth: parseFloat(document.getElementById('paramDepth').value) || -1.830,
    safeZ: parseFloat(document.getElementById('paramSafeZ').value) || 50,
    approachZ: parseFloat(document.getElementById('paramApproachZ').value) || 1.000,
    tool: parseInt(document.getElementById('paramTool').value) || 1,
  };
}

// ---- Convert ----
convertBtn.addEventListener('click', async () => {
  if (state.files.length === 0) return;

  convertBtn.disabled = true;
  convertBtn.classList.add('processing');
  convertBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg> Converting...';

  state.results = [];
  resultsList.innerHTML = '';
  logOutput.innerHTML = '';
  resultsSection.classList.remove('hidden');

  const startTime = performance.now();
  let totalPoints = 0;
  let successCount = 0;
  let allPointsForPreview = [];

  const params = readParams();
  const flipY = document.getElementById('paramFlipY')?.value !== 'no-flip';
  const orderMode = document.getElementById('paramOrder').value;

  for (let i = 0; i < state.files.length; i++) {
    const file = state.files[i];
    await new Promise(r => setTimeout(r, 0)); // yield to UI

    try {
      log(`Processing ${file.name}...`, 'info');
      const { centers } = parseDXFSplines(file.content, { flipY });

      if (centers.length === 0) {
        file.status = 'error';
        log(`✗ ${file.name}: No spline entities found`, 'error');
        renderFileList();
        continue;
      }

      const orderedCenters = orderMode === 'nearest' ? nearestNeighborSort(centers) : centers;
      const gcodeParts = generateGCode(orderedCenters, params);
      const tapName = file.name.replace(/\.dxf$/i, '.tap');

      let totalSize = 0;
      for (const part of gcodeParts) totalSize += part.length;
      const sizeKB = (totalSize / 1024).toFixed(1);

      state.results.push({
        name: tapName,
        gcodeParts,
        size: totalSize,
        points: orderedCenters.length
      });
      totalPoints += orderedCenters.length;

      // Sample points for preview (cap at 5000)
      if (allPointsForPreview.length < 5000) {
        const step = Math.max(1, Math.ceil(orderedCenters.length / 2000));
        for (let k = 0; k < orderedCenters.length; k += step) {
          allPointsForPreview.push(orderedCenters[k]);
        }
      }

      successCount++;
      file.status = 'done';
      log(`✓ ${file.name} → ${tapName} (${orderedCenters.length} points, ${sizeKB} KB) ready`, 'success');

      // Build result item
      const resultIdx = state.results.length - 1;
      const resultDiv = document.createElement('div');
      resultDiv.className = 'result-item';
      resultDiv.innerHTML = `
        <div class="file-icon" style="background:#22c55e20;color:#22c55e">TAP</div>
        <div class="file-name">${tapName}</div>
        <span class="point-count">${orderedCenters.length} pts · ${sizeKB} KB</span>
      `;
      const dlBtn = document.createElement('button');
      dlBtn.className = 'btn btn-download';
      dlBtn.textContent = 'Download';
      dlBtn.dataset.idx = resultIdx;
      dlBtn.addEventListener('click', function () {
        downloadResult(parseInt(this.dataset.idx));
      });
      resultDiv.appendChild(dlBtn);
      resultsList.appendChild(resultDiv);
    } catch (err) {
      file.status = 'error';
      log(`✗ ${file.name}: ${err.message}`, 'error');
      console.error(err);
    }

    renderFileList();
  }

  const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);

  statsBar.classList.remove('hidden');
  document.getElementById('statFiles').textContent = successCount;
  document.getElementById('statPoints').textContent = totalPoints.toLocaleString();
  document.getElementById('statTime').textContent = `${elapsed}s`;

  if (allPointsForPreview.length > 0) {
    previewSection.classList.remove('hidden');
    requestAnimationFrame(() => {
      const { spanX, spanY } = drawPreview(previewCanvas, allPointsForPreview);
      previewLabel.textContent = `${allPointsForPreview.length} points | ${spanX.toFixed(0)} × ${spanY.toFixed(0)} mm`;
    });
  }

  log(`\nDone! ${successCount}/${state.files.length} files converted, ${totalPoints.toLocaleString()} total drill points in ${elapsed}s`, 'success');

  convertBtn.classList.remove('processing');
  convertBtn.disabled = false;
  convertBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg> Convert to G-Code';
});

// ---- Download ----
function downloadResult(idx) {
  const r = state.results[idx];
  if (!r) return;

  const blob = new Blob(r.gcodeParts, { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = r.name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();

  setTimeout(() => {
    if (a.parentNode) document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}

downloadAllBtn.addEventListener('click', async () => {
  if (state.results.length === 0) return;
  downloadAllBtn.disabled = true;
  const originalText = downloadAllBtn.innerHTML;

  for (let i = 0; i < state.results.length; i++) {
    downloadAllBtn.innerHTML = `Downloading ${i + 1}/${state.results.length}...`;
    downloadResult(i);
    await new Promise(resolve => setTimeout(resolve, 600));
  }

  downloadAllBtn.innerHTML = originalText;
  downloadAllBtn.disabled = false;
});

// ---- Log ----
function log(msg, type = '') {
  const div = document.createElement('div');
  div.className = `log-line ${type}`;
  div.textContent = msg;
  logOutput.appendChild(div);
  logOutput.scrollTop = logOutput.scrollHeight;
}

// ---- Theme Toggle ----
const themeToggle = document.getElementById('themeToggle');
const savedTheme = localStorage.getItem('dxf-theme') || 'dark';
if (savedTheme === 'light') document.documentElement.setAttribute('data-theme', 'light');

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'light' ? 'dark' : 'light';
  if (next === 'dark') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', 'light');
  }
  localStorage.setItem('dxf-theme', next);
});

// ---- Refresh / Reset ----
const refreshBtn = document.getElementById('refreshBtn');
refreshBtn.addEventListener('click', () => {
  state.files = [];
  state.results = [];

  fileList.innerHTML = '';
  resultsList.innerHTML = '';
  logOutput.innerHTML = '';
  fileInput.value = '';

  statsBar.classList.add('hidden');
  previewSection.classList.add('hidden');
  resultsSection.classList.add('hidden');

  document.getElementById('statFiles').textContent = '0';
  document.getElementById('statPoints').textContent = '0';
  document.getElementById('statTime').textContent = '0s';

  convertBtn.disabled = true;

  const ctx = previewCanvas.getContext('2d');
  ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);

  refreshBtn.style.transform = 'rotate(360deg)';
  setTimeout(() => { refreshBtn.style.transform = ''; }, 600);
});
