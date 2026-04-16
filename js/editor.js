/**
 * editor.js — Node editor panel logic.
 * Populates form fields, handles tags/save/delete, coordinates with
 * Markdown, Snippets, and Attachments modules.
 * Depends on: Bus, Markdown, Snippets, Attachments (all globals)
 */
const Editor = (() => {
  let _currentNodeId = null;
  let _currentGraphId = null;
  let _currentTags = [];
  let _panel = null;

  // ─── Init ─────────────────────────────────────────────────────────────────

  function init() {
    _panel = document.getElementById('editor-panel');

    // Close button
    document.getElementById('btn-close-editor')
      ?.addEventListener('click', close);

    // Save / Cancel / Delete
    document.getElementById('btn-save-node')
      ?.addEventListener('click', save);
    document.getElementById('btn-cancel-node')
      ?.addEventListener('click', close);
    document.getElementById('btn-delete-node')
      ?.addEventListener('click', confirmDelete);

    // Markdown preview toggle
    document.getElementById('btn-edit-mode')?.addEventListener('click', () => {
      setMarkdownMode(false);
    });
    document.getElementById('btn-preview-mode')?.addEventListener('click', () => {
      setMarkdownMode(true);
    });

    // Tags input — add on Enter or comma
    const tagsInput = document.getElementById('field-tags-input');
    tagsInput?.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        const val = tagsInput.value.trim().replace(/,$/, '');
        if (val) addTag(val);
        tagsInput.value = '';
      }
    });
    tagsInput?.addEventListener('blur', () => {
      const val = tagsInput.value.trim().replace(/,$/, '');
      if (val) { addTag(val); tagsInput.value = ''; }
    });

    // Add snippet button
    document.getElementById('btn-add-snippet')
      ?.addEventListener('click', () => Snippets.showAddForm());

    // File attachment input
    const fileInput = document.getElementById('file-input');
    fileInput?.addEventListener('change', e => {
      if (e.target.files.length) {
        Attachments.handleFiles(e.target.files);
        e.target.value = ''; // allow re-selecting same file
      }
    });

    // Delete confirm modal
    document.getElementById('btn-confirm-delete')
      ?.addEventListener('click', executeDelete);
    document.getElementById('btn-cancel-delete')
      ?.addEventListener('click', () => hideModal('confirm-modal'));

    // Import result modal close
    document.getElementById('btn-close-import-modal')
      ?.addEventListener('click', () => hideModal('import-modal'));
  }

  // ─── Open / Close ─────────────────────────────────────────────────────────

  function open(node, graphId) {
    _currentNodeId = node.id;
    _currentGraphId = graphId;

    // Basic fields
    document.getElementById('field-title').value = node.title || '';
    document.getElementById('field-description').value = node.description || '';
    document.getElementById('field-status').value = node.status || 'draft';
    document.getElementById('field-owner').value = node.owner || '';

    // Tags
    _currentTags = Array.isArray(node.tags) ? [...node.tags] : [];
    renderTagChips();

    // Markdown notes — reset to edit mode
    const notesTextarea = document.getElementById('field-notes');
    const notesPreview = document.getElementById('notes-preview');
    if (notesTextarea) notesTextarea.value = node.notes || '';
    setMarkdownMode(false);
    Markdown.attach(notesTextarea, notesPreview);

    // Snippets
    const snippetsContainer = document.getElementById('snippets-container');
    if (snippetsContainer) {
      Snippets.render(node.snippets || [], snippetsContainer, node.id);
    }

    // Attachments
    const attContainer = document.getElementById('attachments-container');
    if (attContainer) {
      Attachments.render(node.attachments || [], attContainer, node.id);
    }

    // Show panel
    _panel?.classList.add('open');
    document.getElementById('field-title')?.focus();
  }

  function close() {
    _panel?.classList.remove('open');
    _currentNodeId = null;
    _currentGraphId = null;
    Bus.emit('editor:closed', {});
  }

  function isOpen() {
    return _panel?.classList.contains('open') || false;
  }

  // ─── Tags ─────────────────────────────────────────────────────────────────

  function addTag(value) {
    const tag = value.trim();
    if (!tag || _currentTags.includes(tag)) return;
    _currentTags.push(tag);
    renderTagChips();
  }

  function removeTag(tag) {
    _currentTags = _currentTags.filter(t => t !== tag);
    renderTagChips();
  }

  function renderTagChips() {
    const container = document.getElementById('tags-container');
    if (!container) return;
    // Remove existing chips (keep the input)
    container.querySelectorAll('.tag-chip').forEach(el => el.remove());
    const input = document.getElementById('field-tags-input');
    _currentTags.forEach(tag => {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.innerHTML = `${escapeHtml(tag)}<button class="tag-remove" title="Remove tag">×</button>`;
      chip.querySelector('.tag-remove').addEventListener('click', () => removeTag(tag));
      container.insertBefore(chip, input);
    });
  }

  // ─── Markdown mode toggle ─────────────────────────────────────────────────

  function setMarkdownMode(showPreview) {
    Markdown.setMode(showPreview);
    document.getElementById('btn-edit-mode')?.classList.toggle('active', !showPreview);
    document.getElementById('btn-preview-mode')?.classList.toggle('active', showPreview);
  }

  // ─── Collect & Save ───────────────────────────────────────────────────────

  function collectData() {
    const title = document.getElementById('field-title')?.value.trim() || 'Untitled';
    const description = document.getElementById('field-description')?.value.trim() || '';
    const status = document.getElementById('field-status')?.value || 'draft';
    const owner = document.getElementById('field-owner')?.value.trim() || '';
    const notes = document.getElementById('field-notes')?.value || '';
    const snippets = Snippets.getSnippets();
    const attachments = Attachments.getAttachments();

    return { title, description, status, owner, tags: [..._currentTags], notes, snippets, attachments };
  }

  function save() {
    if (!_currentNodeId) return;
    const patch = collectData();
    Bus.emit('node:updated', { nodeId: _currentNodeId, graphId: _currentGraphId, patch });
    // Visual feedback — flash save button
    const btn = document.getElementById('btn-save-node');
    if (btn) {
      btn.textContent = 'Saved ✓';
      btn.classList.add('btn-saved');
      setTimeout(() => { btn.textContent = 'Save'; btn.classList.remove('btn-saved'); }, 1500);
    }
  }

  // ─── Delete ───────────────────────────────────────────────────────────────

  function confirmDelete() {
    showModal('confirm-modal');
  }

  function executeDelete() {
    hideModal('confirm-modal');
    if (!_currentNodeId) return;
    const nodeId = _currentNodeId;
    const graphId = _currentGraphId;
    close();
    Bus.emit('node:deleted', { nodeId, graphId });
  }

  // ─── Import Result Modal ──────────────────────────────────────────────────

  function showImportResult(nodesCount, edgesCount, errors) {
    const summary = document.getElementById('import-summary');
    const errorsEl = document.getElementById('import-errors');
    if (summary) {
      summary.textContent = `${nodesCount} process${nodesCount !== 1 ? 'es' : ''} and ${edgesCount} connection${edgesCount !== 1 ? 's' : ''} imported successfully.`;
    }
    if (errorsEl) {
      if (errors && errors.length) {
        errorsEl.innerHTML = `<details><summary>${errors.length} warning${errors.length !== 1 ? 's' : ''}</summary><ul>${errors.map(e => `<li>${escapeHtml(e)}</li>`).join('')}</ul></details>`;
      } else {
        errorsEl.innerHTML = '';
      }
    }
    showModal('import-modal');
  }

  // ─── Modal helpers ────────────────────────────────────────────────────────

  function showModal(id) {
    const el = document.getElementById(id);
    if (el) { el.style.display = 'flex'; }
  }

  function hideModal(id) {
    const el = document.getElementById(id);
    if (el) { el.style.display = 'none'; }
  }

  // ─── Utility ─────────────────────────────────────────────────────────────

  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return { init, open, close, isOpen, showImportResult };
})();
