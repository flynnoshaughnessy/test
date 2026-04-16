/**
 * app.js — Application entry point, global state, event bus,
 * breadcrumb navigation, toolbar wiring.
 * Loaded LAST — all other modules must be loaded first.
 */

// ─── Global State ─────────────────────────────────────────────────────────────
const AppState = {
  currentGraphId: 'root',
  currentGraphTitle: 'Root',
  breadcrumbStack: [],   // [{ id, title }] — ancestors (not including current)
  selectedNodeId: null,
  mode: 'select',        // 'select' | 'add-node' | 'add-edge'
  edgeSourceId: null,
  graphs: {}             // in-memory mirror of all localStorage graph data
};

// ─── Event Bus ────────────────────────────────────────────────────────────────
const Bus = {
  _listeners: {},
  on(event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
  },
  off(event, fn) {
    if (!this._listeners[event]) return;
    this._listeners[event] = this._listeners[event].filter(f => f !== fn);
  },
  emit(event, data) {
    (this._listeners[event] || []).forEach(fn => {
      try { fn(data); } catch (e) { console.error(`[Bus] Error in "${event}" handler:`, e); }
    });
  }
};

// ─── Welcome data ─────────────────────────────────────────────────────────────
function createWelcomeGraph() {
  const n1 = { id: crypto.randomUUID(), title: 'Start Here', description: 'Double-click to drill in', status: 'active', tags: ['intro'], owner: '', notes: '## Welcome!\n\nThis is your **Process Knowledge Map**.\n\n- Click **+ Process** to add a node\n- Click **+ Connect** then two nodes to link them\n- **Double-click** any node to open its sub-map\n- Click a node once to edit its details\n- Use **Import Excel** to bulk upload processes', attachments: [], snippets: [], x: 0, y: 0 };
  const n2 = { id: crypto.randomUUID(), title: 'Plan', description: 'Define goals and strategy', status: 'active', tags: ['planning'], owner: '', notes: '', attachments: [], snippets: [], x: -220, y: 130 };
  const n3 = { id: crypto.randomUUID(), title: 'Execute', description: 'Run the process', status: 'active', tags: ['ops'], owner: '', notes: '', attachments: [], snippets: [], x: 0, y: 200 };
  const n4 = { id: crypto.randomUUID(), title: 'Review', description: 'Evaluate outcomes', status: 'review', tags: ['quality'], owner: '', notes: '', attachments: [], snippets: [], x: 220, y: 130 };
  const edges = [
    { id: crypto.randomUUID(), source: n1.id, target: n2.id, label: 'starts with' },
    { id: crypto.randomUUID(), source: n2.id, target: n3.id, label: 'leads to' },
    { id: crypto.randomUUID(), source: n3.id, target: n4.id, label: 'followed by' },
    { id: crypto.randomUUID(), source: n4.id, target: n1.id, label: 'informs' },
  ];
  return { nodes: [n1, n2, n3, n4], edges };
}

// ─── Breadcrumb ───────────────────────────────────────────────────────────────
function renderBreadcrumb() {
  const nav = document.getElementById('breadcrumb');
  if (!nav) return;
  nav.innerHTML = '';

  const crumbs = [...AppState.breadcrumbStack, { id: AppState.currentGraphId, title: AppState.currentGraphTitle, current: true }];

  crumbs.forEach((crumb, i) => {
    if (i > 0) {
      const sep = document.createElement('span');
      sep.className = 'breadcrumb-sep';
      sep.textContent = '/';
      nav.appendChild(sep);
    }
    const btn = document.createElement('button');
    btn.className = 'breadcrumb-item' + (crumb.current ? ' current' : '');
    btn.textContent = crumb.title || 'Untitled';
    btn.disabled = !!crumb.current;
    if (!crumb.current) {
      btn.addEventListener('click', () => navigateBack(i));
    }
    nav.appendChild(btn);
  });
}

// ─── Navigation ───────────────────────────────────────────────────────────────
function navigateToGraph(graphId, title) {
  // Push current context onto breadcrumb stack
  AppState.breadcrumbStack.push({
    id: AppState.currentGraphId,
    title: AppState.currentGraphTitle
  });
  AppState.currentGraphId = graphId;
  AppState.currentGraphTitle = title || 'Untitled';
  AppState.selectedNodeId = null;

  // Ensure graph record exists
  if (!AppState.graphs[graphId]) {
    AppState.graphs[graphId] = { nodes: [], edges: [] };
    Storage.saveGraph(graphId, AppState.graphs[graphId]);
  }

  if (Editor.isOpen()) Editor.close();
  Graph.loadGraph(graphId, AppState.graphs[graphId]);
  renderBreadcrumb();
}

function navigateBack(stackIndex) {
  if (stackIndex < 0 || stackIndex >= AppState.breadcrumbStack.length) return;
  const target = AppState.breadcrumbStack[stackIndex];
  AppState.breadcrumbStack = AppState.breadcrumbStack.slice(0, stackIndex);
  AppState.currentGraphId = target.id;
  AppState.currentGraphTitle = target.title;
  AppState.selectedNodeId = null;

  if (Editor.isOpen()) Editor.close();
  Graph.loadGraph(target.id, AppState.graphs[target.id] || { nodes: [], edges: [] });
  renderBreadcrumb();
}

// ─── Mode management ──────────────────────────────────────────────────────────
function setMode(mode) {
  AppState.mode = mode;
  AppState.edgeSourceId = null;
  Graph.setMode(mode);

  // Update toolbar button active states
  document.getElementById('btn-add-node')?.classList.toggle('active', mode === 'add-node');
  document.getElementById('btn-add-edge')?.classList.toggle('active', mode === 'add-edge');

  // Show/hide mode hint
  const hint = document.getElementById('mode-hint');
  if (hint) {
    if (mode === 'add-node') hint.textContent = 'Click on the canvas to place a process node';
    else if (mode === 'add-edge') hint.textContent = 'Click source node, then target node';
    else hint.textContent = '';
    hint.style.display = (mode !== 'select') ? 'block' : 'none';
  }
}

// ─── Resolve title to node ID in current graph ────────────────────────────────
function findNodeIdByTitle(title, graphId) {
  const graph = AppState.graphs[graphId];
  if (!graph) return null;
  const lower = title.toLowerCase();
  const found = graph.nodes.find(n => (n.title || '').toLowerCase() === lower);
  return found ? found.id : null;
}

// ─── Event bus handlers ───────────────────────────────────────────────────────

Bus.on('node:created', ({ node, graphId }) => {
  if (!AppState.graphs[graphId]) AppState.graphs[graphId] = { nodes: [], edges: [] };
  AppState.graphs[graphId].nodes.push(node);
  try { Storage.saveGraph(graphId, AppState.graphs[graphId]); } catch (e) { alert(e.message); }
  Graph.addNode(node);
  setMode('select');
  // Auto-open editor for the new node after it renders
  setTimeout(() => Bus.emit('node:select', { nodeId: node.id, graphId }), 80);
});

Bus.on('node:select', ({ nodeId, graphId }) => {
  AppState.selectedNodeId = nodeId;
  const graph = AppState.graphs[graphId];
  if (!graph) return;
  const node = graph.nodes.find(n => n.id === nodeId);
  if (node) Editor.open(node, graphId);
});

Bus.on('node:deselect', () => {
  AppState.selectedNodeId = null;
  if (Editor.isOpen()) Editor.close();
});

Bus.on('editor:closed', () => {
  AppState.selectedNodeId = null;
});

Bus.on('node:dblclick', ({ nodeId, nodeTitle }) => {
  navigateToGraph(nodeId, nodeTitle);
});

Bus.on('node:updated', ({ nodeId, graphId, patch }) => {
  const updated = Storage.updateNode(nodeId, graphId, patch);
  if (!updated) return;
  // Sync in-memory state
  const graph = AppState.graphs[graphId];
  if (graph) {
    const idx = graph.nodes.findIndex(n => n.id === nodeId);
    if (idx !== -1) graph.nodes[idx] = updated;
  }
  Graph.updateNodeDatum(nodeId, updated);
});

Bus.on('node:deleted', ({ nodeId, graphId }) => {
  Storage.deleteNode(nodeId, graphId);
  // Sync in-memory state
  if (AppState.graphs[graphId]) {
    AppState.graphs[graphId].nodes = AppState.graphs[graphId].nodes.filter(n => n.id !== nodeId);
    AppState.graphs[graphId].edges = AppState.graphs[graphId].edges.filter(
      e => e.source !== nodeId && e.target !== nodeId
    );
  }
  // Remove sub-graph from memory
  delete AppState.graphs[nodeId];
  Graph.removeNode(nodeId);
});

Bus.on('node:moved', ({ nodeId, x, y, graphId }) => {
  Storage.updateNode(nodeId, graphId, { x, y });
  const graph = AppState.graphs[graphId];
  if (graph) {
    const node = graph.nodes.find(n => n.id === nodeId);
    if (node) { node.x = x; node.y = y; }
  }
});

Bus.on('edge:created', ({ edge, graphId }) => {
  if (!AppState.graphs[graphId]) AppState.graphs[graphId] = { nodes: [], edges: [] };
  AppState.graphs[graphId].edges.push(edge);
  try { Storage.saveEdge(graphId, edge); } catch (e) { alert(e.message); }
  Graph.addEdge(edge);
});

Bus.on('mode:change', ({ mode }) => {
  setMode(mode);
});

Bus.on('snippet:changed', ({ nodeId, snippets }) => {
  if (!AppState.currentGraphId) return;
  Storage.updateNode(nodeId, AppState.currentGraphId, { snippets });
  const graph = AppState.graphs[AppState.currentGraphId];
  if (graph) {
    const node = graph.nodes.find(n => n.id === nodeId);
    if (node) node.snippets = snippets;
  }
});

Bus.on('attachment:changed', ({ nodeId, attachments }) => {
  if (!AppState.currentGraphId) return;
  try {
    Storage.updateNode(nodeId, AppState.currentGraphId, { attachments });
    const graph = AppState.graphs[AppState.currentGraphId];
    if (graph) {
      const node = graph.nodes.find(n => n.id === nodeId);
      if (node) node.attachments = attachments;
    }
  } catch (e) {
    alert(e.message);
  }
});

Bus.on('excel:imported', ({ topLevelNodes, childEntries, edges, errors, titleToNode }) => {
  let nodesAdded = 0;
  let edgesAdded = 0;
  const gid = AppState.currentGraphId;

  if (!AppState.graphs[gid]) AppState.graphs[gid] = { nodes: [], edges: [] };
  const graph = AppState.graphs[gid];

  // ── Add top-level nodes to current graph ──
  topLevelNodes.forEach(node => {
    graph.nodes.push(node);
    nodesAdded++;
  });

  // ── Add child nodes to their parent's sub-graphs ──
  childEntries.forEach(({ node, parentTitle, resolvedParentId }) => {
    // Try to resolve parent ID from this import batch or existing graph
    const parentId = resolvedParentId
      || (titleToNode && titleToNode[parentTitle?.toLowerCase()]?.id)
      || findNodeIdByTitle(parentTitle, gid);

    if (parentId) {
      if (!AppState.graphs[parentId]) {
        AppState.graphs[parentId] = { nodes: [], edges: [] };
      }
      AppState.graphs[parentId].nodes.push(node);
      Storage.saveGraph(parentId, AppState.graphs[parentId]);
      nodesAdded++;
    } else {
      // Can't find parent — add to current graph with a warning
      graph.nodes.push(node);
      nodesAdded++;
      errors.push(`"${node.title}": parent process "${parentTitle}" not found — added to current level.`);
    }
  });

  // ── Resolve and add edges ──
  edges.forEach(edge => {
    // Resolve any title-based source/target fallbacks
    if (!edge.source && edge.sourceTitleFallback) {
      edge.source = findNodeIdByTitle(edge.sourceTitleFallback, gid)
        || (titleToNode && titleToNode[edge.sourceTitleFallback.toLowerCase()]?.id);
    }
    if (!edge.target && edge.targetTitleFallback) {
      edge.target = findNodeIdByTitle(edge.targetTitleFallback, gid)
        || (titleToNode && titleToNode[edge.targetTitleFallback.toLowerCase()]?.id);
    }
    if (edge.source && edge.target) {
      graph.edges.push({ id: edge.id, source: edge.source, target: edge.target, label: edge.label });
      edgesAdded++;
    } else {
      errors.push(`Connection "${edge.sourceTitleFallback || edge.source}" → "${edge.targetTitleFallback || edge.target}" could not be resolved.`);
    }
  });

  // ── Persist and refresh ──
  try {
    Storage.saveGraph(gid, graph);
  } catch (e) {
    alert(e.message);
    return;
  }

  // Reload current graph to show new nodes
  Graph.loadGraph(gid, graph);

  // Show result modal
  Editor.showImportResult(nodesAdded, edgesAdded, errors);
});

// ─── Toolbar wiring ───────────────────────────────────────────────────────────
function wireToolbar() {
  // Mode buttons
  document.getElementById('btn-add-node')?.addEventListener('click', () => {
    setMode(AppState.mode === 'add-node' ? 'select' : 'add-node');
  });
  document.getElementById('btn-add-edge')?.addEventListener('click', () => {
    setMode(AppState.mode === 'add-edge' ? 'select' : 'add-edge');
  });

  // Zoom to fit
  document.getElementById('btn-zoom-fit')?.addEventListener('click', () => {
    Graph.zoomToFit();
  });

  // Excel import
  document.getElementById('btn-import-excel')?.addEventListener('click', () => {
    document.getElementById('excel-import-input')?.click();
  });
  document.getElementById('excel-import-input')?.addEventListener('change', e => {
    if (e.target.files[0]) {
      Excel.importFile(e.target.files[0]);
      e.target.value = '';
    }
  });

  // Excel template download
  document.getElementById('btn-download-template')?.addEventListener('click', () => {
    Excel.generateTemplate();
  });

  // Export JSON
  document.getElementById('btn-export')?.addEventListener('click', () => {
    const data = Storage.exportData();
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pkm-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    // Don't fire shortcuts when typing in a form field
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'n' || e.key === 'N') setMode(AppState.mode === 'add-node' ? 'select' : 'add-node');
    if (e.key === 'e' || e.key === 'E') setMode(AppState.mode === 'add-edge' ? 'select' : 'add-edge');
    if (e.key === 'Escape') setMode('select');
    if (e.key === 'f' || e.key === 'F') Graph.zoomToFit();
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (AppState.selectedNodeId && !Editor.isOpen()) {
        Bus.emit('node:deleted', { nodeId: AppState.selectedNodeId, graphId: AppState.currentGraphId });
      }
    }
  });
}

// ─── Init ─────────────────────────────────────────────────────────────────────
function initApp() {
  // Initialize markdown
  Markdown.init();

  // Load all persisted graphs
  AppState.graphs = Storage.loadAllGraphs();

  // Seed with welcome content if nothing exists
  if (!AppState.graphs['root'] || AppState.graphs['root'].nodes.length === 0) {
    AppState.graphs['root'] = createWelcomeGraph();
    Storage.saveGraph('root', AppState.graphs['root']);
  }

  // Mount D3 graph
  const container = document.getElementById('canvas-container');
  if (container) Graph.init(container);

  // Initialize editor module
  Editor.init();

  // Wire toolbar
  wireToolbar();

  // Load root graph
  AppState.currentGraphId = 'root';
  AppState.currentGraphTitle = 'Root';
  renderBreadcrumb();
  Graph.loadGraph('root', AppState.graphs['root']);
}

document.addEventListener('DOMContentLoaded', initApp);
