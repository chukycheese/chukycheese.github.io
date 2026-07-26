---
title: "Digital Garden & Second Brain"
permalink: /garden/
layout: single
author_profile: true
toc: false
header:
  overlay_color: "#27ae60"
  overlay_filter: "0.5"
---

<div id="digital-garden-explorer">

  <div class="garden-hero">
    <h1>🌱 Digital Garden & Knowledge Vault</h1>
    <p>Welcome to my Second Brain! This garden contains raw ideas, growing thoughts, and polished evergreen notes. Explore connections through the interactive knowledge graph below.</p>
    <div id="garden-stats-container" class="garden-stats">
      <!-- Dynamically populated by digital-garden.js -->
    </div>
  </div>

  <div class="garden-controls">
    <div class="garden-filter-pills">
      <button class="filter-pill active" data-stage="all">All Stages</button>
      <button class="filter-pill" data-stage="seedling">🌱 Seedlings</button>
      <button class="filter-pill" data-stage="budding">🌿 Budding</button>
      <button class="filter-pill" data-stage="evergreen">🌳 Evergreen</button>
    </div>
    <div class="garden-search-box">
      <input type="text" id="garden-search-input" placeholder="🔍 Search notes & tags..." />
    </div>
  </div>

  <!-- Interactive Knowledge Graph -->
  <div class="knowledge-graph-container">
    <canvas id="garden-graph-canvas"></canvas>
    <div class="graph-overlay-hint">💡 Drag nodes to explore • Click node to read note</div>
  </div>

  <h3 style="margin-bottom: 1.2rem; font-weight: 800;"><i class="fas fa-th-large" style="color:#27ae60;"></i> Garden Notes</h3>
  <div id="garden-cards-grid" class="backlinks-grid">
    <!-- Dynamically populated by digital-garden.js -->
  </div>

</div>
