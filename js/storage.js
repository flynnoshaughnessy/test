/**
 * storage.js — localStorage persistence layer
 * Pure I/O: no DOM, no D3, no events. Called by app.js.
 */
const Storage = (() => {
  const GRAPHS_KEY = 'pkm_graphs';
  const SETTINGS_KEY = 'pkm_settings';

  function loadAllGraphs() {
    try {
      const raw = localStorage.getItem(GRAPHS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      console.error('[Storage] Load error:', e);
      return {};
    }
  }

  function saveAllGraphs(graphMap) {
    try {
      localStorage.setItem(GRAPHS_KEY, JSON.stringify(graphMap));
      return true;
    } catch (e) {
      if (e.name === 'QuotaExceededError') {
        throw new Error('Storage quota exceeded. Remove some file attachments to free up space.');
      }
      throw e;
    }
  }

  function loadGraph(graphId) {
    const all = loadAllGraphs();
    return all[graphId] || { nodes: [], edges: [] };
  }

  function saveGraph(graphId, graphData) {
    const all = loadAllGraphs();
    all[graphId] = graphData;
    saveAllGraphs(all);
  }

  /**
   * Merge a patch object into an existing node record.
   * Returns the updated node, or null if not found.
   */
  function updateNode(nodeId, graphId, patch) {
    const all = loadAllGraphs();
    const graph = all[graphId];
    if (!graph) return null;
    const idx = graph.nodes.findIndex(n => n.id === nodeId);
    if (idx === -1) return null;
    graph.nodes[idx] = { ...graph.nodes[idx], ...patch };
    saveAllGraphs(all);
    return graph.nodes[idx];
  }

  /**
   * Remove a node and all its edges from a graph.
   * Also deletes the node's child sub-graph.
   */
  function deleteNode(nodeId, graphId) {
    const all = loadAllGraphs();
    const graph = all[graphId];
    if (!graph) return;
    graph.nodes = graph.nodes.filter(n => n.id !== nodeId);
    graph.edges = graph.edges.filter(e => e.source !== nodeId && e.target !== nodeId);
    // Remove the node's own sub-graph
    delete all[nodeId];
    saveAllGraphs(all);
  }

  function saveEdge(graphId, edge) {
    const all = loadAllGraphs();
    if (!all[graphId]) all[graphId] = { nodes: [], edges: [] };
    all[graphId].edges.push(edge);
    saveAllGraphs(all);
  }

  function deleteEdge(edgeId, graphId) {
    const all = loadAllGraphs();
    const graph = all[graphId];
    if (!graph) return;
    graph.edges = graph.edges.filter(e => e.id !== edgeId);
    saveAllGraphs(all);
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {
      console.error('[Storage] Settings save error:', e);
    }
  }

  /** Rough estimate of used localStorage bytes (UTF-16 encoding). */
  function estimateStorageUsage() {
    let total = 0;
    for (const key of Object.keys(localStorage)) {
      total += (localStorage.getItem(key) || '').length * 2;
    }
    return total;
  }

  function exportData() {
    return JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      graphs: loadAllGraphs(),
      settings: loadSettings()
    }, null, 2);
  }

  function importData(jsonString) {
    const data = JSON.parse(jsonString);
    if (!data.graphs) throw new Error('Invalid export file: missing graphs key');
    saveAllGraphs(data.graphs);
    if (data.settings) saveSettings(data.settings);
  }

  return {
    loadAllGraphs,
    saveAllGraphs,
    loadGraph,
    saveGraph,
    updateNode,
    deleteNode,
    saveEdge,
    deleteEdge,
    loadSettings,
    saveSettings,
    estimateStorageUsage,
    exportData,
    importData
  };
})();
