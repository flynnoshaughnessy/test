/**
 * snippets.js — Code snippet management with Prism.js syntax highlighting.
 * Depends on: Prism (CDN global), Bus (app.js global)
 */
const Snippets = (() => {
  const LANGUAGES = [
    { value: 'javascript', label: 'JavaScript' },
    { value: 'typescript', label: 'TypeScript' },
    { value: 'python',     label: 'Python' },
    { value: 'bash',       label: 'Bash / Shell' },
    { value: 'sql',        label: 'SQL' },
    { value: 'json',       label: 'JSON' },
    { value: 'css',        label: 'CSS' },
    { value: 'markup',     label: 'HTML / XML' },
    { value: 'yaml',       label: 'YAML' },
    { value: 'go',         label: 'Go' },
    { value: 'rust',       label: 'Rust' },
    { value: 'java',       label: 'Java' },
    { value: 'csharp',     label: 'C#' },
  ];

  let _container = null;
  let _currentNodeId = null;
  let _snippets = [];

  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildLangOptions(selected) {
    return LANGUAGES.map(l =>
      `<option value="${l.value}" ${l.value === selected ? 'selected' : ''}>${l.label}</option>`
    ).join('');
  }

  function renderSnippet(snippet) {
    const div = document.createElement('div');
    div.className = 'snippet-block';
    div.dataset.id = snippet.id;
    const langLabel = LANGUAGES.find(l => l.value === snippet.language)?.label || snippet.language;
    div.innerHTML = `
      <div class="snippet-header">
        <span class="lang-badge">${escapeHtml(langLabel)}</span>
        <span class="snippet-caption">${escapeHtml(snippet.caption || '')}</span>
        <button class="snippet-delete btn-icon" title="Delete snippet" data-id="${snippet.id}">×</button>
      </div>
      <pre class="snippet-pre"><code class="language-${snippet.language}">${escapeHtml(snippet.code)}</code></pre>
    `;
    // Highlight the code block
    if (typeof Prism !== 'undefined') {
      Prism.highlightAllUnder(div);
    }
    div.querySelector('.snippet-delete').addEventListener('click', () => {
      removeSnippet(snippet.id);
    });
    return div;
  }

  function renderAddForm(container) {
    // Remove any existing form first
    const existing = container.querySelector('.snippet-add-form');
    if (existing) { existing.remove(); return; }

    const form = document.createElement('div');
    form.className = 'snippet-add-form';
    form.innerHTML = `
      <div class="snippet-form-row">
        <select class="snippet-lang-select field-select">
          ${buildLangOptions('javascript')}
        </select>
        <input type="text" class="snippet-caption-input field-input" placeholder="Caption (optional)">
      </div>
      <textarea class="snippet-code-input field-textarea" rows="7" placeholder="Paste your code here..."></textarea>
      <div class="snippet-form-actions">
        <button class="btn-secondary btn-sm snippet-cancel">Cancel</button>
        <button class="btn-primary btn-sm snippet-save">Add Snippet</button>
      </div>
    `;
    form.querySelector('.snippet-cancel').addEventListener('click', () => form.remove());
    form.querySelector('.snippet-save').addEventListener('click', () => {
      const lang = form.querySelector('.snippet-lang-select').value;
      const caption = form.querySelector('.snippet-caption-input').value.trim();
      const code = form.querySelector('.snippet-code-input').value;
      if (!code.trim()) return;
      const snippet = {
        id: crypto.randomUUID(),
        language: lang,
        caption,
        code
      };
      addSnippet(snippet);
      form.remove();
    });
    container.appendChild(form);
    form.querySelector('.snippet-code-input').focus();
  }

  function addSnippet(snippet) {
    _snippets.push(snippet);
    if (_container) {
      const addBtn = _container.querySelector('#btn-add-snippet');
      const snippetEl = renderSnippet(snippet);
      if (addBtn) {
        _container.insertBefore(snippetEl, addBtn.parentElement?.nextSibling || null);
      } else {
        _container.appendChild(snippetEl);
      }
    }
    if (typeof Bus !== 'undefined') {
      Bus.emit('snippet:changed', { nodeId: _currentNodeId, snippets: [..._snippets] });
    }
  }

  function removeSnippet(snippetId) {
    _snippets = _snippets.filter(s => s.id !== snippetId);
    const el = _container?.querySelector(`.snippet-block[data-id="${snippetId}"]`);
    if (el) el.remove();
    if (typeof Bus !== 'undefined') {
      Bus.emit('snippet:changed', { nodeId: _currentNodeId, snippets: [..._snippets] });
    }
  }

  /**
   * Render all snippets into the container element.
   * Call this when opening the editor panel.
   */
  function render(snippets, container, nodeId) {
    _container = container;
    _currentNodeId = nodeId;
    _snippets = snippets ? [...snippets] : [];

    // Clear existing snippet blocks (keep the add button)
    container.querySelectorAll('.snippet-block, .snippet-add-form').forEach(el => el.remove());

    _snippets.forEach(s => {
      const el = renderSnippet(s);
      container.appendChild(el);
    });
  }

  function getSnippets() {
    return [..._snippets];
  }

  function showAddForm() {
    if (_container) renderAddForm(_container);
  }

  return { render, getSnippets, showAddForm };
})();
