// Render the finished document privately in this tab so printing needs neither
// a download nor the browser's built-in PDF viewer.
const vendor = name => new URL('./vendor/' + name + '/', import.meta.url).href;
const pageSize = n => Number(n.toFixed(3)) + 'pt';
function imageBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('Unable to render print page')), 'image/png'));
}
export async function showPrintDialog(pdfjs, data, progress) {
  const root = document.createElement('div');
  root.id = 'pdf-print-pages';
  root.setAttribute('aria-hidden', 'true');
  const style = document.createElement('style');
  const urls = [];
  const sizes = new Map();
  const task = pdfjs.getDocument({
    data, isEvalSupported: false, useWasm: true, enableXfa: false,
    wasmUrl: vendor('wasm'), cMapUrl: vendor('cmaps'), cMapPacked: true,
    standardFontDataUrl: vendor('standard_fonts'),
  });
  const cleanup = () => {
    window.removeEventListener('afterprint', cleanup);
    root.remove(); style.remove();
    for (const url of urls) URL.revokeObjectURL(url);
    urls.length = 0;
  };
  try {
    const pdf = await task.promise;
    for (let i = 1; i <= pdf.numPages; i++) {
      progress(i, pdf.numPages);
      const page = await pdf.getPage(i);
      const size = page.getViewport({scale: 1});
      const scale = Math.min(240 / 72, 4096 / Math.max(size.width, size.height));
      const vp = page.getViewport({scale});
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(vp.width));
      canvas.height = Math.max(1, Math.ceil(vp.height));
      try {
        await page.render({canvas, viewport: vp, intent: 'print', annotationMode: pdfjs.AnnotationMode.ENABLE_STORAGE}).promise;
        const url = URL.createObjectURL(await imageBlob(canvas));
        urls.push(url);
        const img = document.createElement('img');
        img.src = url;
        img.alt = '';
        await img.decode();
        const w = pageSize(size.width), h = pageSize(size.height);
        const key = w + ' ' + h;
        if (!sizes.has(key)) sizes.set(key, 'pdfsheet' + sizes.size);
        const sheet = document.createElement('div');
        sheet.style.page = sizes.get(key);
        sheet.style.width = w;
        sheet.style.height = h;
        sheet.append(img);
        root.append(sheet);
      } finally {
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }
    style.textContent = Array.from(sizes, ([size, id]) => '@page ' + id + '{size:' + size + ';margin:0}').join('\n') +
      '\n@media screen{#pdf-print-pages{display:none}}' +
      '\n@media print{@page{margin:0}html,body{margin:0!important;padding:0!important;background:white!important;overflow:visible!important}' +
      'body>:not(#pdf-print-pages){display:none!important}#pdf-print-pages{display:block!important}' +
      '#pdf-print-pages>div{break-inside:avoid;overflow:hidden;margin:0;padding:0}' +
      '#pdf-print-pages>div:not(:last-child){break-after:page}#pdf-print-pages img{display:block;width:100%;height:100%}}';
    document.head.append(style);
    document.body.append(root);
    window.addEventListener('afterprint', cleanup, {once: true});
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  } finally {
    await task.destroy();
  }
}
