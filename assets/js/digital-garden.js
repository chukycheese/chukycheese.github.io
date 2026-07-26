/**
 * DIGITAL GARDEN & SECOND BRAIN ENGINE
 * Kyoyoung's Digital Garden
 */

(function () {
  'use strict';

  let gardenData = [];
  let graphNodes = [];
  let graphLinks = [];
  let canvas, ctx;
  let animId = null;
  let activeFilter = 'all';
  let searchQuery = '';

  // Hover Popover Element
  let popoverEl = null;

  document.addEventListener('DOMContentLoaded', initDigitalGarden);

  async function initDigitalGarden() {
    createPopoverElement();
    await fetchGardenIndex();
    
    // Setup features depending on current page
    setupBacklinks();
    setupLinkPopovers();
    setupGardenPageExplorer();
    setupMiniGraphWidget();
  }

  // 1. Fetch JSON Index
  async function fetchGardenIndex() {
    try {
      const response = await fetch('/assets/js/garden-index.json');
      if (!response.ok) return;
      gardenData = await response.json();
    } catch (err) {
      console.warn('Digital Garden: Could not load index', err);
    }
  }

  // 2. Create Floating Popover
  function createPopoverElement() {
    popoverEl = document.createElement('div');
    popoverEl.className = 'dg-popover-preview';
    popoverEl.innerHTML = `
      <div class="dg-popover-header">
        <h4 class="dg-popover-title"></h4>
        <span class="stage-badge stage-evergreen dg-popover-stage"></span>
      </div>
      <div class="dg-popover-meta"></div>
      <div class="dg-popover-excerpt"></div>
    `;
    document.body.appendChild(popoverEl);
  }

  // 3. Link Popover Previews
  function setupLinkPopovers() {
    const pageContent = document.querySelector('.page__content');
    if (!pageContent || gardenData.length === 0) return;

    const links = pageContent.querySelectorAll('a[href]');
    links.forEach((link) => {
      const href = link.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('http')) return;

      // Find matching note in index
      const matchedNote = gardenData.find((n) => n.url === href || href.endsWith(n.url));
      if (!matchedNote) return;

      link.addEventListener('mouseenter', (e) => showPopover(e, matchedNote));
      link.addEventListener('mouseleave', hidePopover);
      link.addEventListener('mousemove', movePopover);
    });
  }

  function showPopover(e, note) {
    if (!popoverEl) return;

    popoverEl.querySelector('.dg-popover-title').textContent = note.title;
    
    // Stage badge
    const stageBadge = popoverEl.querySelector('.dg-popover-stage');
    const stage = (note.stage || 'evergreen').toLowerCase();
    stageBadge.className = `stage-badge stage-${stage}`;
    stageBadge.textContent = getStageIcon(stage) + ' ' + stage;

    // Meta
    const meta = popoverEl.querySelector('.dg-popover-meta');
    meta.textContent = `Tended: ${note.last_tended || note.date}`;

    // Excerpt
    popoverEl.querySelector('.dg-popover-excerpt').textContent = note.excerpt || '';

    movePopover(e);
    popoverEl.classList.add('active');
  }

  function movePopover(e) {
    if (!popoverEl || !popoverEl.classList.contains('active')) return;
    const padding = 15;
    let x = e.clientX + padding;
    let y = e.clientY + padding;

    // Boundary check
    if (x + 320 > window.innerWidth) {
      x = e.clientX - 330;
    }
    if (y + 180 > window.innerHeight) {
      y = e.clientY - 190;
    }

    popoverEl.style.left = `${x}px`;
    popoverEl.style.top = `${y}px`;
  }

  function hidePopover() {
    if (popoverEl) {
      popoverEl.classList.remove('active');
    }
  }

  function getStageIcon(stage) {
    switch (stage) {
      case 'seedling': return '🌱';
      case 'budding': return '🌿';
      case 'evergreen': return '🌳';
      default: return '🌳';
    }
  }

  // 4. Backlinks Engine (Linked References)
  function setupBacklinks() {
    const pageContent = document.querySelector('.page__content');
    const pageWrap = document.querySelector('.page__inner-wrap');
    if (!pageContent || !pageWrap || gardenData.length === 0) return;

    const currentPath = window.location.pathname;

    // Find notes linking to current page
    const backlinks = gardenData.filter((n) => {
      if (n.url === currentPath || currentPath.endsWith(n.url)) return false;
      return n.raw_content && (n.raw_content.includes(currentPath) || n.raw_content.includes(n.url));
    });

    if (backlinks.length === 0) return;

    const section = document.createElement('div');
    section.className = 'digital-garden-backlinks';
    section.innerHTML = `
      <h3><i class="fas fa-link" style="color:#27ae60;"></i> Linked References (${backlinks.length})</h3>
      <div class="backlinks-grid">
        ${backlinks
          .map(
            (b) => `
          <a href="${b.url}" class="backlink-card">
            <div class="backlink-card-header">
              <span class="backlink-card-title">${escapeHtml(b.title)}</span>
              <span class="stage-badge stage-${(b.stage || 'evergreen').toLowerCase()}">
                ${getStageIcon((b.stage || 'evergreen').toLowerCase())} ${(b.stage || 'evergreen')}
              </span>
            </div>
            <div class="backlink-card-excerpt">${escapeHtml(b.excerpt)}</div>
          </a>
        `
          )
          .join('')}
      </div>
    `;

    pageContent.appendChild(section);
  }

  // 5. Dedicated Garden Explorer Page & Knowledge Graph
  function setupGardenPageExplorer() {
    const gardenContainer = document.getElementById('digital-garden-explorer');
    if (!gardenContainer) return;

    // Render Stats
    const totalCount = gardenData.length;
    const seedlings = gardenData.filter((n) => (n.stage || '').toLowerCase() === 'seedling').length;
    const budding = gardenData.filter((n) => (n.stage || '').toLowerCase() === 'budding').length;
    const evergreen = totalCount - seedlings - budding;

    const statsContainer = document.getElementById('garden-stats-container');
    if (statsContainer) {
      statsContainer.innerHTML = `
        <div class="garden-stat-item">🌱 Seedlings: <strong>${seedlings}</strong></div>
        <div class="garden-stat-item">🌿 Budding: <strong>${budding}</strong></div>
        <div class="garden-stat-item">🌳 Evergreen: <strong>${evergreen}</strong></div>
        <div class="garden-stat-item">📚 Total Notes: <strong>${totalCount}</strong></div>
      `;
    }

    // Setup Filter Listeners
    const pills = document.querySelectorAll('.filter-pill');
    pills.forEach((pill) => {
      pill.addEventListener('click', () => {
        pills.forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        activeFilter = pill.dataset.stage;
        renderGardenGrid();
        updateGraphNodes();
      });
    });

    const searchInput = document.getElementById('garden-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase();
        renderGardenGrid();
        updateGraphNodes();
      });
    }

    renderGardenGrid();
    initKnowledgeGraphCanvas('garden-graph-canvas');
  }

  function renderGardenGrid() {
    const gridEl = document.getElementById('garden-cards-grid');
    if (!gridEl) return;

    const filtered = gardenData.filter((note) => {
      const stage = (note.stage || 'evergreen').toLowerCase();
      const matchesStage = activeFilter === 'all' || stage === activeFilter;
      const matchesSearch =
        !searchQuery ||
        note.title.toLowerCase().includes(searchQuery) ||
        note.excerpt.toLowerCase().includes(searchQuery) ||
        (note.tags && note.tags.some((t) => t.toLowerCase().includes(searchQuery)));
      return matchesStage && matchesSearch;
    });

    if (filtered.length === 0) {
      gridEl.innerHTML = `<p style="grid-column: 1/-1; text-align:center; color:#888; padding: 2rem;">No notes match your filter criteria.</p>`;
      return;
    }

    gridEl.innerHTML = filtered
      .map((note) => {
        const stage = (note.stage || 'evergreen').toLowerCase();
        return `
        <a href="${note.url}" class="backlink-card">
          <div class="backlink-card-header">
            <span class="backlink-card-title">${escapeHtml(note.title)}</span>
            <span class="stage-badge stage-${stage}">${getStageIcon(stage)} ${stage}</span>
          </div>
          <div class="backlink-card-excerpt">${escapeHtml(note.excerpt)}</div>
          <div style="margin-top:0.6rem; font-size:0.75rem; color:#888;">
            Tended: ${note.last_tended || note.date}
          </div>
        </a>
      `;
      })
      .join('');
  }

  // 6. Force-Directed Knowledge Graph Visualizer (Canvas 2D Engine)
  function initKnowledgeGraphCanvas(canvasId) {
    canvas = document.getElementById(canvasId);
    if (!canvas) return;

    ctx = canvas.getContext('2d');
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    buildGraphData();

    // Interaction handling
    let isDragging = false;
    let dragNode = null;
    let mousePos = { x: 0, y: 0 };

    canvas.addEventListener('mousedown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      dragNode = graphNodes.find((n) => Math.hypot(n.x - x, n.y - y) < n.r + 4);
      if (dragNode) {
        isDragging = true;
      }
    });

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      mousePos.x = e.clientX - rect.left;
      mousePos.y = e.clientY - rect.top;

      if (isDragging && dragNode) {
        dragNode.x = mousePos.x;
        dragNode.y = mousePos.y;
        dragNode.vx = 0;
        dragNode.vy = 0;
      }
    });

    canvas.addEventListener('mouseup', () => {
      isDragging = false;
      dragNode = null;
    });

    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const clickedNode = graphNodes.find((n) => Math.hypot(n.x - x, n.y - y) < n.r + 4);
      if (clickedNode && clickedNode.url) {
        window.location.href = clickedNode.url;
      }
    });

    startGraphAnimation();
  }

  function resizeCanvas() {
    if (!canvas) return;
    const parent = canvas.parentElement;
    canvas.width = parent.clientWidth;
    canvas.height = parent.clientHeight;
  }

  function buildGraphData() {
    graphNodes = gardenData.map((note, idx) => {
      const stage = (note.stage || 'evergreen').toLowerCase();
      let color = '#8e44ad';
      if (stage === 'seedling') color = '#27ae60';
      if (stage === 'budding') color = '#d35400';

      return {
        id: idx,
        title: note.title,
        url: note.url,
        stage: stage,
        color: color,
        r: 7 + (note.tags ? note.tags.length : 0),
        x: Math.random() * (canvas.width || 600),
        y: Math.random() * (canvas.height || 400),
        vx: 0,
        vy: 0,
        visible: true,
      };
    });

    // Build connections based on shared tags & links
    graphLinks = [];
    for (let i = 0; i < graphNodes.length; i++) {
      for (let j = i + 1; j < graphNodes.length; j++) {
        const n1 = gardenData[i];
        const n2 = gardenData[j];

        let connected = false;
        if (n1.tags && n2.tags) {
          const common = n1.tags.filter((t) => n2.tags.includes(t));
          if (common.length > 0) connected = true;
        }

        if (connected) {
          graphLinks.push({ source: graphNodes[i], target: graphNodes[j] });
        }
      }
    }
  }

  function updateGraphNodes() {
    graphNodes.forEach((node) => {
      const matchesStage = activeFilter === 'all' || node.stage === activeFilter;
      const matchesSearch = !searchQuery || node.title.toLowerCase().includes(searchQuery);
      node.visible = matchesStage && matchesSearch;
    });
  }

  function startGraphAnimation() {
    if (animId) cancelAnimationFrame(animId);

    function step() {
      if (!ctx || !canvas) return;

      // Physics Simulation
      const kRepulsion = 1200;
      const kSpring = 0.005;
      const damping = 0.85;

      for (let i = 0; i < graphNodes.length; i++) {
        const n1 = graphNodes[i];
        if (!n1.visible) continue;

        // Center gravity
        n1.vx += (canvas.width / 2 - n1.x) * 0.0005;
        n1.vy += (canvas.height / 2 - n1.y) * 0.0005;

        for (let j = i + 1; j < graphNodes.length; j++) {
          const n2 = graphNodes[j];
          if (!n2.visible) continue;

          const dx = n2.x - n1.x;
          const dy = n2.y - n1.y;
          const dist = Math.hypot(dx, dy) || 1;

          // Repulsion
          const force = kRepulsion / (dist * dist);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;

          n1.vx -= fx;
          n1.vy -= fy;
          n2.vx += fx;
          n2.vy += fy;
        }
      }

      // Spring attraction
      graphLinks.forEach((link) => {
        if (!link.source.visible || !link.target.visible) return;
        const dx = link.target.x - link.source.x;
        const dy = link.target.y - link.source.y;
        const dist = Math.hypot(dx, dy) || 1;

        const fx = dx * kSpring;
        const fy = dy * kSpring;

        link.source.vx += fx;
        link.source.vy += fy;
        link.target.vx -= fx;
        link.target.vy -= fy;
      });

      // Update positions
      graphNodes.forEach((n) => {
        if (!n.visible) return;
        n.vx *= damping;
        n.vy *= damping;
        n.x += n.vx;
        n.y += n.vy;

        // Boundaries
        n.x = Math.max(n.r, Math.min(canvas.width - n.r, n.x));
        n.y = Math.max(n.r, Math.min(canvas.height - n.r, n.y));
      });

      // Clear Canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Draw Links
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(150, 150, 150, 0.25)';
      graphLinks.forEach((link) => {
        if (!link.source.visible || !link.target.visible) return;
        ctx.beginPath();
        ctx.moveTo(link.source.x, link.source.y);
        ctx.lineTo(link.target.x, link.target.y);
        ctx.stroke();
      });

      // Draw Nodes
      graphNodes.forEach((n) => {
        if (!n.visible) return;

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.fill();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Node Title Label
        ctx.fillStyle = '#444444';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(n.title.substring(0, 18), n.x, n.y + n.r + 14);
      });

      animId = requestAnimationFrame(step);
    }

    step();
  }

  // 7. Mini Graph Widget on Post Pages
  function setupMiniGraphWidget() {
    const widgetCanvas = document.getElementById('mini-graph-canvas');
    if (!widgetCanvas) return;
    // Render compact graph view for individual note
  }

  function escapeHtml(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
})();
