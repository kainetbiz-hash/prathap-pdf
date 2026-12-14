# ประทับ PDF / Prathap PDF

เครื่องมือใส่ลายเซ็น ตรายาง และลายน้ำบน PDF ในเบราว์เซอร์ รองรับภาษาไทย ใช้ได้โดยไม่สมัครบัญชี

A browser-only PDF tool for signatures, stamps, watermarks, annotations, and direct printing. Thai-first interface; no back end or API key required.

## ใช้งาน / Run locally

1. ต้องมี Python 3 / Requires Python 3.
2. From the repository root, run:
   ```sh
   python3 -m http.server 8080 --bind 127.0.0.1 --directory docs
   ```
3. เปิด <http://127.0.0.1:8080/> แล้วเลือกไฟล์ PDF / Open the local address and choose a PDF.

For public hosting, serve the `docs/` directory as static files over HTTPS. For GitHub Pages use the branch's `/docs` directory. Compatible browsers can install the app as a PWA. No optional runtime services need to be configured.

## Privacy and limits

- PDF loading, editing, and export run in the browser. The app does not upload files or use analytics.
- A saved signature or stamp and annotation drafts are stored in the current browser profile, not synced across devices. Clear site data to remove the browser's stored assets and drafts. Keep your original PDFs.
- An inserted signature image is a visual mark, not a certificate-based digital signature. Editing a signed document may invalidate its existing digital signature.
- Printing sends the document to the printer or print service you select. Browser and operating-system print options may differ.

## Checks

With Node.js 20 or newer, run `node --test tests/smoke.cjs`. A browser with Web Workers, IndexedDB, Canvas and modern JavaScript modules is required for the app itself.

## Contribute

Please report the browser version, steps to reproduce, expected result, and actual result. Use a synthetic PDF for reproductions; do not attach private documents, signatures, or stamps. Small pull requests with a clear manual test are welcome.

## Licensing

Project-authored code is released under the [MIT License](LICENSE). Third-party components and assets retain their existing licenses; see [third-party notices](THIRD_PARTY_NOTICES.md).
