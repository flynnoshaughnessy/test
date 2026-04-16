/**
 * markdown.js — marked.js configuration, render, and live preview toggle.
 * Depends on: marked (CDN global), Prism (CDN global)
 */
const Markdown = (() => {
  let _textarea = null;
  let _preview = null;
  let _debounceTimer = null;
  let _isPreviewMode = false;

  function init() {
    // Configure marked with GFM and line breaks
    if (typeof marked === 'undefined') return;
    marked.setOptions({
      breaks: true,
      gfm: true
    });
  }

  /**
   * Render markdown text to the preview container.
   * Uses Prism for code block syntax highlighting.
   */
  function renderPreview(markdownText) {
    if (!_preview) return;
    const html = typeof marked !== 'undefined'
      ? marked.parse(markdownText || '')
      : escapeHtmlContent(markdownText || '');
    _preview.innerHTML = html;
    // Highlight code blocks inside the preview
    if (typeof Prism !== 'undefined') {
      Prism.highlightAllUnder(_preview);
    }
  }

  /**
   * Attach the markdown module to specific textarea and preview elements.
   * Call this each time the editor panel opens.
   */
  function attach(textarea, previewEl) {
    _textarea = textarea;
    _preview = previewEl;

    if (!textarea) return;

    // Live preview with 300ms debounce
    textarea.addEventListener('input', () => {
      clearTimeout(_debounceTimer);
      _debounceTimer = setTimeout(() => {
        if (_isPreviewMode) renderPreview(textarea.value);
      }, 300);
    });
  }

  /**
   * Switch between Edit and Preview modes.
   */
  function setMode(showPreview) {
    _isPreviewMode = showPreview;
    if (!_textarea || !_preview) return;
    if (showPreview) {
      _textarea.style.display = 'none';
      _preview.style.display = 'block';
      renderPreview(_textarea.value);
    } else {
      _textarea.style.display = 'block';
      _preview.style.display = 'none';
    }
  }

  function isPreviewMode() {
    return _isPreviewMode;
  }

  function escapeHtmlContent(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  return { init, attach, renderPreview, setMode, isPreviewMode };
})();
