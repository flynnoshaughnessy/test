/**
 * graph.js — D3 v7 force-directed graph engine.
 * Handles SVG setup, force simulation, node/edge rendering,
 * zoom/pan, drag, drill-down, and add-node/add-edge modes.
 * Depends on: d3 (CDN global), Bus, AppState (app.js globals)
 */
const Graph = (() => {
  // ─── Constants ────────────────────────────────────────────────────────────
  const NODE_W = 186;
  const NODE_H = 72;
  const STRIPE_W = 5;

  const STATUS_COLORS = {
    active:     '#58a6ff',
    draft:      '#f0883e',
    deprecated: '#6e7681',
    review:     '#d29922'
  };

  // ─── Module state ─────────────────────────────────────────────────────────
  let svg, zoomGroup, edgeGroup, nodeGroup;
  let simulation;
  let zoomBehavior;
  let tempEdgeLine;
  let currentNodes = [];
  let currentEdges = [];
  let currentGraphId = null;
  let containerEl = null;
  let svgWidth = 800;
  let svgHeight = 600;

  // ─── Initialization ───────────────────────────────────────────────────────

  function init(container) {
    containerEl = container;
    const rect = container.getBoundingClientRect();
    svgWidth = rect.width || 800;
    svgHeight = rect.height || 600;

    // Create SVG
    svg = d3.select(container)
      .append('svg')
      .attr('width', '100%')
      .attr('height', '100%')
      .attr('class', 'graph-svg');

    // ── Arrow marker definitions ──
    const defs = svg.append('defs');
    defineArrowMarker(defs, 'arrowhead', '#4d5566');
    defineArrowMarker(defs, 'arrowhead-active', '#58a6ff');
    defineArrowMarker(defs, 'arrowhead-hover', '#8b949e');

    // ── Zoom behavior ──
    zoomBehavior = d3.zoom()
      .scaleExtent([0.08, 5])
      .on('zoom', event => zoomGroup.attr('transform', event.transform));
    svg.call(zoomBehavior);

    // Double-click on canvas should not zoom
    svg.on('dblclick.zoom', null);

    // ── Layer groups ──
    zoomGroup = svg.append('g').attr('class', 'zoom-group');
    edgeGroup = zoomGroup.append('g').attr('class', 'edges');
    nodeGroup = zoomGroup.append('g').attr('class', 'nodes');

    // ── Temporary edge line (add-edge mode) ──
    tempEdgeLine = zoomGroup.append('line')
      .attr('class', 'temp-edge')
      .style('display', 'none')
      .attr('pointer-events', 'none');

    // ── Canvas interactions ──
    svg.on('click', handleCanvasClick);
    svg.on('mousemove', handleCanvasMouseMove);

    // ── ResizeObserver ──
    new ResizeObserver(entries => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        svgWidth = width;
        svgHeight = height;
        if (simulation) {
          simulation.force('center', d3.forceCenter(width / 2, height / 2));
          simulation.alpha(0.05).restart();
        }
      }
    }).observe(container);
  }

  function defineArrowMarker(defs, id, color) {
    defs.append('marker')
      .attr('id', id)
      .attr('viewBox', '0 -5 10 10')
      .attr('refX', 8)
      .attr('refY', 0)
      .attr('markerWidth', 7)
      .attr('markerHeight', 7)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-5L10,0L0,5Z')
      .attr('fill', color);
  }

  // ─── Load / Switch Graph ──────────────────────────────────────────────────

  function loadGraph(graphId, graphData) {
    currentGraphId = graphId;

    // Stop any running simulation
    if (simulation) simulation.stop();

    // Preserve positions from current nodes
    const posMap = {};
    currentNodes.forEach(n => { posMap[n.id] = { x: n.x, y: n.y }; });

    // Deep-clone data (forceLink mutates source/target to node objects)
    currentNodes = (graphData.nodes || []).map(n => ({
      ...n,
      x: posMap[n.id]?.x ?? n.x ?? (svgWidth / 2 + (Math.random() - 0.5) * 200),
      y: posMap[n.id]?.y ?? n.y ?? (svgHeight / 2 + (Math.random() - 0.5) * 200)
    }));
    currentEdges = (graphData.edges || []).map(e => ({ ...e }));

    // Clear canvas
    nodeGroup.selectAll('*').remove();
    edgeGroup.selectAll('*').remove();

    // Render
    renderEdges();
    renderNodes();

    // Create new simulation
    simulation = createSimulation(currentNodes, currentEdges);

    // Pin nodes that have a saved position
    currentNodes.forEach(n => {
      if (n.x != null && n.y != null) {
        n.fx = n.x;
        n.fy = n.y;
      }
    });

    // Zoom to fit after simulation settles
    if (currentNodes.length > 0) {
      setTimeout(zoomToFit, 700);
    } else {
      // Reset zoom for empty graph
      svg.transition().duration(400)
        .call(zoomBehavior.transform, d3.zoomIdentity);
    }
  }

  function createSimulation(nodes, edges) {
    return d3.forceSimulation(nodes)
      .force('link', d3.forceLink(edges)
        .id(d => d.id)
        .distance(220)
        .strength(0.4))
      .force('charge', d3.forceManyBody().strength(-600))
      .force('center', d3.forceCenter(svgWidth / 2, svgHeight / 2))
      .force('collision', d3.forceCollide(NODE_W / 2 + 20))
      .on('tick', ticked);
  }

  // ─── Tick ─────────────────────────────────────────────────────────────────

  function ticked() {
    // Update node positions
    nodeGroup.selectAll('g.node')
      .attr('transform', d => `translate(${d.x ?? 0},${d.y ?? 0})`);

    // Update edge paths
    edgeGroup.selectAll('g.edge').each(function(d) {
      const g = d3.select(this);
      const sx = d.source.x ?? 0, sy = d.source.y ?? 0;
      const tx = d.target.x ?? 0, ty = d.target.y ?? 0;

      const src = borderPoint(sx, sy, tx, ty, NODE_W, NODE_H);
      const tgt = borderPoint(tx, ty, sx, sy, NODE_W, NODE_H);

      const pathStr = arcPath(src, tgt);
      g.select('path.edge-path').attr('d', pathStr);

      // Label at arc midpoint
      const mx = (src.x + tgt.x) / 2;
      const my = (src.y + tgt.y) / 2;
      g.select('text.edge-label').attr('x', mx).attr('y', my - 7);
    });
  }

  // ─── Geometry helpers ─────────────────────────────────────────────────────

  /**
   * Find the point on the border of a rectangle (centered at cx,cy with
   * dimensions w×h) that lies on the line from (cx,cy) toward (ox,oy).
   */
  function borderPoint(cx, cy, ox, oy, w, h) {
    const dx = ox - cx;
    const dy = oy - cy;
    if (dx === 0 && dy === 0) return { x: cx, y: cy };
    const hw = w / 2;
    const hh = h / 2;
    // Pick the shorter side distance
    const tx = dx !== 0 ? hw / Math.abs(dx) : Infinity;
    const ty = dy !== 0 ? hh / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty);
    return { x: cx + dx * t, y: cy + dy * t };
  }

  /** Slight arc path between two points for a nicer look than straight lines. */
  function arcPath(src, tgt) {
    const dx = tgt.x - src.x;
    const dy = tgt.y - src.y;
    const dr = Math.sqrt(dx * dx + dy * dy) * 0.35;
    return `M${src.x},${src.y} A${dr},${dr} 0 0,1 ${tgt.x},${tgt.y}`;
  }

  // ─── Node rendering ───────────────────────────────────────────────────────

  function renderNodes() {
    const sel = nodeGroup.selectAll('g.node')
      .data(currentNodes, d => d.id)
      .join(
        enter => {
          const g = enter.append('g')
            .attr('class', d => `node status-${d.status || 'draft'}`)
            .attr('transform', d => `translate(${d.x ?? svgWidth / 2},${d.y ?? svgHeight / 2})`)
            .style('cursor', 'pointer')
            .call(d3.drag()
              .on('start', dragStart)
              .on('drag', dragging)
              .on('end', dragEnd))
            .on('click', handleNodeClick)
            .on('dblclick', handleNodeDblClick);

          // Drop shadow filter per node
          g.append('rect').attr('class', 'node-shadow')
            .attr('x', -NODE_W / 2 + 3).attr('y', -NODE_H / 2 + 4)
            .attr('width', NODE_W).attr('height', NODE_H).attr('rx', 12);

          // Background rectangle
          g.append('rect').attr('class', 'node-bg')
            .attr('x', -NODE_W / 2).attr('y', -NODE_H / 2)
            .attr('width', NODE_W).attr('height', NODE_H).attr('rx', 10);

          // Left status stripe
          g.append('rect').attr('class', 'node-stripe')
            .attr('x', -NODE_W / 2).attr('y', -NODE_H / 2 + 8)
            .attr('width', STRIPE_W).attr('height', NODE_H - 16).attr('rx', 2);

          // Title text
          g.append('text').attr('class', 'node-title')
            .attr('text-anchor', 'middle')
            .attr('dominant-baseline', 'central')
            .attr('x', STRIPE_W / 2)
            .attr('y', -11);

          // Description text
          g.append('text').attr('class', 'node-desc')
            .attr('text-anchor', 'middle')
            .attr('dominant-baseline', 'central')
            .attr('x', STRIPE_W / 2)
            .attr('y', 11);

          // Status badge (bottom-right)
          g.append('text').attr('class', 'node-status-badge')
            .attr('text-anchor', 'end')
            .attr('x', NODE_W / 2 - 10)
            .attr('y', NODE_H / 2 - 9);

          // Drill-down indicator (bottom-center, shown only if sub-graph exists)
          g.append('text').attr('class', 'node-drill-dot')
            .attr('text-anchor', 'middle')
            .attr('x', STRIPE_W / 2)
            .attr('y', NODE_H / 2 - 9)
            .text('▼');

          // Owner badge (top-right)
          g.append('text').attr('class', 'node-owner')
            .attr('text-anchor', 'end')
            .attr('x', NODE_W / 2 - 10)
            .attr('y', -NODE_H / 2 + 14);

          return g;
        },
        update => update,
        exit => exit.remove()
      );

    // ── Update all attributes ──
    sel.attr('class', d => `node status-${d.status || 'draft'}`);

    sel.select('.node-stripe')
      .attr('fill', d => STATUS_COLORS[d.status] || STATUS_COLORS.draft);

    sel.select('.node-title')
      .text(d => truncate(d.title || 'Untitled', 24));

    sel.select('.node-desc')
      .text(d => truncate(d.description || '', 28))
      .style('display', d => d.description ? '' : 'none');

    sel.select('.node-status-badge')
      .text(d => d.status || 'draft');

    sel.select('.node-owner')
      .text(d => d.owner ? truncate(d.owner, 16) : '');

    // Show drill indicator if this node has a non-empty sub-graph
    sel.select('.node-drill-dot')
      .style('display', d => {
        if (typeof AppState === 'undefined') return 'none';
        const sub = AppState.graphs[d.id];
        return (sub && sub.nodes && sub.nodes.length > 0) ? '' : 'none';
      });
  }

  // ─── Edge rendering ───────────────────────────────────────────────────────

  function renderEdges() {
    edgeGroup.selectAll('g.edge')
      .data(currentEdges, d => d.id)
      .join(
        enter => {
          const g = enter.append('g').attr('class', 'edge');
          g.append('path')
            .attr('class', 'edge-path')
            .attr('marker-end', 'url(#arrowhead)');
          // Label background for legibility
          g.append('rect').attr('class', 'edge-label-bg');
          g.append('text').attr('class', 'edge-label').attr('text-anchor', 'middle');
          return g;
        },
        update => update,
        exit => exit.remove()
      );

    // Update label text
    edgeGroup.selectAll('g.edge').select('text.edge-label')
      .text(d => d.label || '');
  }

  // ─── Drag ─────────────────────────────────────────────────────────────────

  function dragStart(event, d) {
    if (!event.active) simulation.alphaTarget(0.3).restart();
    d.fx = d.x;
    d.fy = d.y;
  }

  function dragging(event, d) {
    d.fx = event.x;
    d.fy = event.y;
  }

  function dragEnd(event, d) {
    if (!event.active) simulation.alphaTarget(0);
    // Keep fx/fy set — this pins nodes after manual placement
    d.x = d.fx;
    d.y = d.fy;
    Bus.emit('node:moved', { nodeId: d.id, x: d.x, y: d.y, graphId: currentGraphId });
  }

  // ─── Click handlers ───────────────────────────────────────────────────────

  function handleCanvasClick(event) {
    // Only fire if click landed on background — not on a node or edge child element
    const isBackground = !event.target.closest('.node') && !event.target.closest('.edge');

    if (AppState.mode === 'add-node' && isBackground) {
      const [x, y] = d3.zoomTransform(svg.node()).invert(d3.pointer(event, svg.node()));
      const node = {
        id: crypto.randomUUID(),
        title: 'New Process',
        description: '',
        status: 'draft',
        tags: [],
        owner: '',
        notes: '',
        attachments: [],
        snippets: [],
        x,
        y
      };
      Bus.emit('node:created', { node, graphId: currentGraphId });
      return;
    }

    if (isBackground) {
      // Deselect everything
      nodeGroup.selectAll('g.node').classed('selected', false);
      Bus.emit('node:deselect', {});
      // Cancel edge mode
      if (AppState.mode === 'add-edge') {
        cancelEdgeMode();
      }
    }
  }

  function handleCanvasMouseMove(event) {
    if (AppState.mode !== 'add-edge' || !AppState.edgeSourceId) return;
    const src = currentNodes.find(n => n.id === AppState.edgeSourceId);
    if (!src) return;
    const [mx, my] = d3.zoomTransform(svg.node()).invert(d3.pointer(event, svg.node()));
    tempEdgeLine
      .style('display', '')
      .attr('x1', src.x).attr('y1', src.y)
      .attr('x2', mx).attr('y2', my);
  }

  function handleNodeClick(event, d) {
    event.stopPropagation();
    // Ignore if this event was triggered by a drag
    if (event.defaultPrevented) return;

    if (AppState.mode === 'add-edge') {
      if (!AppState.edgeSourceId) {
        // First node: set source
        AppState.edgeSourceId = d.id;
        d3.select(this).classed('edge-source', true);
        svg.style('cursor', 'crosshair');
      } else if (AppState.edgeSourceId !== d.id) {
        // Second node: create edge
        const edge = {
          id: crypto.randomUUID(),
          source: AppState.edgeSourceId,
          target: d.id,
          label: 'connects'
        };
        Bus.emit('edge:created', { edge, graphId: currentGraphId });
        cancelEdgeMode();
      }
      return;
    }

    // Select this node
    nodeGroup.selectAll('g.node').classed('selected', false);
    d3.select(this).classed('selected', true);
    AppState.selectedNodeId = d.id;
    Bus.emit('node:select', { nodeId: d.id, graphId: currentGraphId });
  }

  function handleNodeDblClick(event, d) {
    event.stopPropagation();
    event.preventDefault();
    Bus.emit('node:dblclick', { nodeId: d.id, nodeTitle: d.title || 'Untitled' });
  }

  function cancelEdgeMode() {
    nodeGroup.selectAll('g.node').classed('edge-source', false);
    tempEdgeLine.style('display', 'none');
    AppState.edgeSourceId = null;
    Bus.emit('mode:change', { mode: 'select' });
    svg.style('cursor', '');
  }

  // ─── Public mutation methods ──────────────────────────────────────────────

  function addNode(node) {
    currentNodes.push({ ...node, fx: node.x, fy: node.y });
    renderNodes();
    if (simulation) {
      simulation.nodes(currentNodes);
      simulation.alpha(0.2).restart();
    }
  }

  function removeNode(nodeId) {
    currentNodes = currentNodes.filter(n => n.id !== nodeId);
    currentEdges = currentEdges.filter(e => {
      const sid = typeof e.source === 'object' ? e.source.id : e.source;
      const tid = typeof e.target === 'object' ? e.target.id : e.target;
      return sid !== nodeId && tid !== nodeId;
    });
    renderNodes();
    renderEdges();
    if (simulation) {
      simulation.nodes(currentNodes);
      simulation.force('link').links(currentEdges);
      simulation.alpha(0.2).restart();
    }
  }

  function updateNodeDatum(nodeId, data) {
    const idx = currentNodes.findIndex(n => n.id === nodeId);
    if (idx === -1) return;
    currentNodes[idx] = { ...currentNodes[idx], ...data };
    renderNodes();
  }

  function addEdge(edge) {
    // Store a fresh copy so forceLink can resolve IDs
    const edgeCopy = { ...edge };
    currentEdges.push(edgeCopy);
    renderEdges();
    if (simulation) {
      simulation.force('link').links(currentEdges);
      simulation.alpha(0.3).restart();
    }
  }

  function bulkAddNodes(nodes) {
    // Lay out new nodes in a rough ring around the center
    const cx = svgWidth / 2, cy = svgHeight / 2;
    const r = 250;
    nodes.forEach((n, i) => {
      const angle = (2 * Math.PI * i) / nodes.length;
      n.x = cx + r * Math.cos(angle);
      n.y = cy + r * Math.sin(angle);
      n.fx = n.x;
      n.fy = n.y;
      currentNodes.push({ ...n });
    });
    renderNodes();
    if (simulation) {
      simulation.nodes(currentNodes);
      simulation.alpha(0.5).restart();
    }
  }

  function bulkAddEdges(edges) {
    edges.forEach(e => currentEdges.push({ ...e }));
    renderEdges();
    if (simulation) {
      simulation.force('link').links(currentEdges);
      simulation.alpha(0.3).restart();
    }
  }

  // ─── Zoom ─────────────────────────────────────────────────────────────────

  function zoomToFit() {
    if (!currentNodes.length) return;
    const xs = currentNodes.map(n => n.x ?? 0);
    const ys = currentNodes.map(n => n.y ?? 0);
    const pad = NODE_W * 1.2;
    const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad, maxY = Math.max(...ys) + pad;
    const bw = maxX - minX, bh = maxY - minY;
    const scale = Math.min(0.9, svgWidth / bw, svgHeight / bh);
    const tx = svgWidth / 2 - scale * (minX + bw / 2);
    const ty = svgHeight / 2 - scale * (minY + bh / 2);
    svg.transition().duration(500)
      .call(zoomBehavior.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
  }

  // ─── Mode ─────────────────────────────────────────────────────────────────

  function setMode(mode) {
    if (mode === 'add-node') {
      svg.style('cursor', 'crosshair');
    } else {
      svg.style('cursor', '');
      tempEdgeLine.style('display', 'none');
    }
  }

  // ─── Utility ─────────────────────────────────────────────────────────────

  function truncate(str, max) {
    if (!str) return '';
    return str.length > max ? str.slice(0, max - 1) + '…' : str;
  }

  // Public API
  return {
    init,
    loadGraph,
    addNode,
    removeNode,
    updateNodeDatum,
    addEdge,
    bulkAddNodes,
    bulkAddEdges,
    zoomToFit,
    setMode
  };
})();
