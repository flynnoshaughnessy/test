/**
 * attachments.js — File upload via FileReader API, base64 storage, attachment list.
 * Depends on: Storage (storage.js global), Bus (app.js global)
 */
const Attachments = (() => {
  const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4 MB per file
  const QUOTA_WARN_BYTES = 6 * 1024 * 1024; // warn when localStorage > 6 MB

  let _container = null;
  let _currentNodeId = null;
  let _attachments = [];

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function mimeIcon(mimeType) {
    if (!mimeType) return '📄';
    if (mimeType.startsWith('image/')) return '🖼️';
    if (mimeType === 'application/pdf') return '📕';
    if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return '📊';
    if (mimeType.includes('word') || mimeType.includes('document')) return '📝';
    if (mimeType.includes('zip') || mimeType.includes('compressed')) return '🗜️';
    if (mimeType.startsWith('text/')) return '📃';
    return '📄';
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
      reader.readAsDataURL(file);
    });
  }

  function renderAttachment(att) {
    const div = document.createElement('div');
    div.className = 'attachment-item';
    div.dataset.id = att.id;

    const isImage = att.mimeType && att.mimeType.startsWith('image/');
    const thumb = isImage
      ? `<img class="att-thumb" src="${att.dataUrl}" alt="${att.filename}">`
      : `<span class="att-icon">${mimeIcon(att.mimeType)}</span>`;

    div.innerHTML = `
      <div class="att-preview">${thumb}</div>
      <div class="att-info">
        <span class="att-name" title="${att.filename}">${truncate(att.filename, 32)}</span>
        <span class="att-size">${formatBytes(att.size)}</span>
      </div>
      <div class="att-actions">
        <a class="btn-icon att-download" href="${att.dataUrl}" download="${att.filename}" title="Download">⬇</a>
        <button class="btn-icon att-delete" data-id="${att.id}" title="Remove">×</button>
      </div>
    `;
    div.querySelector('.att-delete').addEventListener('click', () => {
      removeAttachment(att.id);
    });
    return div;
  }

  function truncate(str, max) {
    if (!str || str.length <= max) return str;
    const ext = str.lastIndexOf('.');
    if (ext > 0) {
      const name = str.slice(0, ext);
      const extension = str.slice(ext);
      return name.slice(0, max - extension.length - 1) + '…' + extension;
    }
    return str.slice(0, max - 1) + '…';
  }

  function addAttachment(att) {
    _attachments.push(att);
    if (_container) {
      _container.appendChild(renderAttachment(att));
    }
    if (typeof Bus !== 'undefined') {
      Bus.emit('attachment:changed', { nodeId: _currentNodeId, attachments: [..._attachments] });
    }
  }

  function removeAttachment(attId) {
    _attachments = _attachments.filter(a => a.id !== attId);
    const el = _container?.querySelector(`.attachment-item[data-id="${attId}"]`);
    if (el) el.remove();
    if (typeof Bus !== 'undefined') {
      Bus.emit('attachment:changed', { nodeId: _currentNodeId, attachments: [..._attachments] });
    }
  }

  async function handleFiles(files) {
    const errors = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_FILE_SIZE) {
        errors.push(`"${file.name}" exceeds the 4 MB limit (${formatBytes(file.size)})`);
        continue;
      }
      // Quota check
      if (typeof Storage !== 'undefined') {
        const usage = Storage.estimateStorageUsage();
        if (usage > QUOTA_WARN_BYTES) {
          errors.push(`Storage nearly full (${formatBytes(usage)} used). Remove attachments to free space.`);
          break;
        }
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const att = {
          id: crypto.randomUUID(),
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          dataUrl,
          uploadedAt: new Date().toISOString()
        };
        addAttachment(att);
      } catch (e) {
        errors.push(`Failed to read "${file.name}": ${e.message}`);
      }
    }
    if (errors.length) {
      alert('Attachment warnings:\n' + errors.join('\n'));
    }
  }

  /**
   * Render all attachments into the container element.
   */
  function render(attachments, container, nodeId) {
    _container = container;
    _currentNodeId = nodeId;
    _attachments = attachments ? [...attachments] : [];

    container.querySelectorAll('.attachment-item').forEach(el => el.remove());
    _attachments.forEach(a => container.appendChild(renderAttachment(a)));
  }

  function getAttachments() {
    return [..._attachments];
  }

  return { render, handleFiles, getAttachments };
})();
