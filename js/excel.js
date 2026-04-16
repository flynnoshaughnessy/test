/**
 * excel.js — Excel bulk import/export via SheetJS (XLSX CDN global).
 * Generates a downloadable template and parses uploaded .xlsx files.
 * Depends on: XLSX (CDN global), Bus (app.js global), AppState (app.js global)
 */
const Excel = (() => {
  const VALID_STATUSES = new Set(['active', 'draft', 'deprecated', 'review']);

  // ─── Template Generation ──────────────────────────────────────────────────

  function generateTemplate() {
    if (typeof XLSX === 'undefined') {
      alert('SheetJS library not loaded. Check your internet connection.');
      return;
    }
    const wb = XLSX.utils.book_new();

    // ── Sheet 1: Processes ──
    const processData = [
      ['Title', 'Description', 'Status', 'Tags', 'Owner', 'Notes', 'Parent Process'],
      ['Order Intake', 'Receive and validate incoming customer orders', 'active', 'ops, intake', 'Operations Team', '## Order Intake\n\nValidate SKU availability and customer details.', ''],
      ['Fulfillment', 'Pick, pack, and ship the order to the customer', 'active', 'ops, logistics', 'Warehouse Team', '', 'Order Intake'],
      ['Quality Check', 'Inspect items before shipment', 'active', 'ops, quality', 'QA Team', '## Quality Check\n\nAll items must pass visual inspection.', 'Fulfillment'],
      ['Returns Processing', 'Handle customer returns, refunds, and restocking', 'draft', 'ops, finance', 'Support Team', '', ''],
    ];
    const ws1 = XLSX.utils.aoa_to_sheet(processData);
    ws1['!cols'] = [
      { wch: 24 }, { wch: 42 }, { wch: 14 }, { wch: 24 },
      { wch: 20 }, { wch: 44 }, { wch: 24 }
    ];

    // ── Sheet 2: Connections ──
    const connData = [
      ['Source Process', 'Target Process', 'Label'],
      ['Order Intake', 'Fulfillment', 'triggers'],
      ['Fulfillment', 'Quality Check', 'leads to'],
      ['Fulfillment', 'Returns Processing', 'may result in'],
    ];
    const ws2 = XLSX.utils.aoa_to_sheet(connData);
    ws2['!cols'] = [{ wch: 24 }, { wch: 24 }, { wch: 20 }];

    XLSX.utils.book_append_sheet(wb, ws1, 'Processes');
    XLSX.utils.book_append_sheet(wb, ws2, 'Connections');
    XLSX.writeFile(wb, 'process-knowledge-template.xlsx');
  }

  // ─── Import ───────────────────────────────────────────────────────────────

  async function importFile(file) {
    if (typeof XLSX === 'undefined') {
      alert('SheetJS library not loaded. Check your internet connection.');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const result = parseWorkbook(wb);
      Bus.emit('excel:imported', result);
    } catch (e) {
      alert('Failed to parse Excel file: ' + e.message);
    }
  }

  function parseWorkbook(wb) {
    const errors = [];
    const titleToNode = {}; // title (lowercase) → new node object
    const topLevelNodes = [];
    const childEntries = []; // { node, parentTitle }

    // ── Parse Processes sheet ──
    const processSheet = wb.Sheets['Processes'];
    if (!processSheet) {
      errors.push('Missing "Processes" sheet. Ensure the template is used.');
      return { topLevelNodes: [], childEntries: [], edges: [], errors };
    }

    const rows = XLSX.utils.sheet_to_json(processSheet, { defval: '' });
    rows.forEach((row, i) => {
      const rowNum = i + 2; // 1-indexed with header
      const title = String(row['Title'] || '').trim();
      if (!title) {
        errors.push(`Row ${rowNum} (Processes): Title is required — row skipped.`);
        return;
      }
      if (titleToNode[title.toLowerCase()]) {
        errors.push(`Row ${rowNum} (Processes): Duplicate title "${title}" — row skipped.`);
        return;
      }

      const rawStatus = String(row['Status'] || '').trim().toLowerCase();
      const status = VALID_STATUSES.has(rawStatus) ? rawStatus : 'draft';

      const rawTags = String(row['Tags'] || '');
      const tags = rawTags
        .split(',')
        .map(t => t.trim())
        .filter(Boolean);

      const node = {
        id: crypto.randomUUID(),
        title,
        description: String(row['Description'] || '').trim(),
        status,
        tags,
        owner: String(row['Owner'] || '').trim(),
        notes: String(row['Notes'] || '').trim(),
        attachments: [],
        snippets: [],
        x: null,
        y: null
      };

      titleToNode[title.toLowerCase()] = node;

      const parentTitle = String(row['Parent Process'] || '').trim();
      if (parentTitle) {
        childEntries.push({ node, parentTitle });
      } else {
        topLevelNodes.push(node);
      }
    });

    // ── Resolve child nodes whose parent is also being imported ──
    // (Parents that already exist in the graph are resolved by app.js)
    childEntries.forEach(entry => {
      const parentNode = titleToNode[entry.parentTitle.toLowerCase()];
      if (parentNode) {
        entry.resolvedParentId = parentNode.id;
      } else {
        // Try to resolve against existing graph (app.js handles this)
        entry.resolvedParentId = null; // app.js will resolve
      }
    });

    // ── Parse Connections sheet ──
    const connSheet = wb.Sheets['Connections'];
    const edges = [];
    if (connSheet) {
      const connRows = XLSX.utils.sheet_to_json(connSheet, { defval: '' });
      connRows.forEach((row, i) => {
        const rowNum = i + 2;
        const srcTitle = String(row['Source Process'] || '').trim();
        const tgtTitle = String(row['Target Process'] || '').trim();
        if (!srcTitle || !tgtTitle) return;

        // Resolve source and target IDs from this import batch
        const srcNode = titleToNode[srcTitle.toLowerCase()];
        const tgtNode = titleToNode[tgtTitle.toLowerCase()];

        if (!srcNode && !tgtNode) {
          // Both might already exist in the graph — app.js resolves by title
          edges.push({
            id: crypto.randomUUID(),
            sourceTitleFallback: srcTitle,
            targetTitleFallback: tgtTitle,
            label: String(row['Label'] || '').trim()
          });
        } else {
          edges.push({
            id: crypto.randomUUID(),
            source: srcNode ? srcNode.id : null,
            sourceTitleFallback: srcNode ? null : srcTitle,
            target: tgtNode ? tgtNode.id : null,
            targetTitleFallback: tgtNode ? null : tgtTitle,
            label: String(row['Label'] || '').trim()
          });
        }
      });
    }

    return { topLevelNodes, childEntries, edges, errors, titleToNode };
  }

  return { generateTemplate, importFile };
})();
