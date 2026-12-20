<div align="center">

![ahmed.pdf Banner](assets/banner.png)

# ahmed.pdf

**A privacy-first, full-stack PDF workspace with 45 interactive document tools powered by an in-browser WebAssembly/JS engine and a FastAPI Python worker.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-2e9e66?style=for-the-badge&logo=vercel&logoColor=white)](https://ahmad-pdf-clone.vercel.app)
[![React](https://img.shields.io/badge/React-19-1f85de?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python%20Worker-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-4d6780?style=for-the-badge)](LICENSE)

[**Launch Live App →**](https://ahmad-pdf-clone.vercel.app)

</div>

---

## Overview

`ahmed.pdf` combines a fast client-side PDF studio (`pdfjs-dist`, `pdf-lib`, `tesseract.js`) with a FastAPI + PyMuPDF backend (`backend/main.py`) to deliver **45 PDF editing, conversion, security, OCR, and page-manipulation workflows** with zero sign-ups or paywalls.

- **Browser-first execution**: Page rendering, thumbnails, inline editing, signatures, splitting, merging, cropping, watermarking, and Tesseract WASM OCR run directly inside browser memory.
- **Python worker acceleration**: Heavy transformations—AES-256 encryption/unlocking, irreversible redaction, projection-profile deskewing, PDF-to-DOCX/PPTX/XLSX conversion, and structural repair—run via FastAPI endpoints under `/api/*`.
- **Automatic health detection**: The UI polls `/api/health` and displays **Worker Ready** when the FastAPI service is reachable, or **Browser Mode** when running standalone.

---

## UI Preview, Workflow & Architecture

### Live UI Preview

![ahmed.pdf Live UI Preview](assets/ui-preview.png)

### End-to-End PDF Workflow & 45-Tool Suite

![ahmed.pdf Workflow Overview](assets/workflow.png)

### Hybrid Client + FastAPI Architecture

![ahmed.pdf Hybrid Architecture](assets/architecture.png)

<details>
<summary><strong>API Endpoints Exposed by <code>backend/main.py</code></strong></summary>

| Method & Path | Purpose |
| --- | --- |
| `GET /api/health` | Reports worker readiness and active Python engine versions |
| `POST /api/compress` | Recompresses embedded raster images (`extreme`, `recommended`, `less`, grayscale) |
| `POST /api/protect` | Encrypts PDF with AES-256 user/owner passwords & permission flags |
| `POST /api/unlock` | Removes password protection and restrictions |
| `POST /api/flatten` | Bakes interactive AcroForm fields and annotations into page content |
| `POST /api/redact` | Irreversibly removes text/content beneath normalized redaction boxes |
| `POST /api/deskew` | Auto-detects skew angles (or applies manual angles) and straightens pages |
| `POST /api/convert/docx` | Converts PDF to editable Word `.docx` via `pdf2docx` |
| `POST /api/convert/pptx` | Converts PDF pages to `.pptx` slides (`editable` or `image` mode) |
| `POST /api/convert/xlsx` | Extracts tables and text lines to `.xlsx` or `.csv` |
| `POST /api/convert/html-to-pdf` | Renders HTML markup/files into PDF pages |
| `POST /api/convert/word-to-pdf` | Converts `.docx` / `.txt` / `.md` documents to PDF |
| `POST /api/repair` | Rebuilds cross-reference tables and recovers malformed PDFs |
| `POST /api/extract-images` | Extracts embedded raster images as a ZIP archive |
| `POST /api/bookmarks` | Writes hierarchical table-of-contents outline bookmarks |

</details>

---

## Key Features (45 Tools Across 9 Categories)

- **Edit & Sign**:
  - **PDF Editor**: Continuous HD page rendering, inline text editing & restyling (font, size, color, alignment), clickable links, shapes, highlights, whiteouts, and undo/redo history.
  - **Fill & Sign**: Draw freehand, type cursive styles, or upload transparent signature images with local signature persistence.
  - **Create Forms & Delete Pages**: Add interactive form fields or remove pages from thumbnail previews.
- **Merge & Organize**:
  - **Merge**, **Alternate & Mix**, and **Organize** (drag-and-drop page reordering across one or multiple PDFs/images).
- **Split (6 Modes)**:
  - **Extract Pages**, **Split By Pages**, **Split By Bookmarks**, **Split In Half** (A3/A4 two-up splitting), **Split By Size**, and **Split By Text**.
- **Compress & Scans**:
  - **Compress** (3 compression tiers + optional grayscale), **Deskew** (automatic projection-profile detection or manual angle per page), and **OCR** (offline `tesseract.js` WASM producing searchable PDFs + `.txt`).
- **Security**:
  - **Protect** (AES-256 + print/copy/modify permissions), **Unlock**, **Watermark** (text or image), **Flatten**, and **Redact** (permanent content removal).
- **Convert From & To PDF**:
  - PDF to **Word (`.docx`)**, **Excel (`.xlsx` / `.csv`)**, **PowerPoint (`.pptx`)**, **JPG/PNG** (72/150/220 DPI single or `.zip`), and **Text (`.txt`)**.
  - **HTML to PDF**, **JPG/PNG/WebP to PDF**, and **Word (`.docx`/`.txt`/`.md`) to PDF**.
- **Page & Document Utilities (15 Tools)**:
  - **Bates Numbering**, **Create Bookmarks**, **Crop**, **Edit Metadata**, **Extract Images**, **Extract Text**, **Grayscale**, **Header & Footer**, **N-up** (2/4/6/9-up), **Page Numbers**, **Rename**, **Repair**, **Resize** (A4/Letter/Legal/custom), **Rotate**, and **Remove Annotations**.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, `lucide-react`, `@fontsource/atkinson-hyperlegible` |
| **Browser PDF & OCR** | `pdfjs-dist` (`4.10.38`), `pdf-lib` (`1.17.1`), `tesseract.js` (`6.0.0` + local `/public/tesseract` WASM), `jszip`, `xlsx` |
| **Backend Worker** | FastAPI, Uvicorn, `PyMuPDF` (`1.25.3`), `pypdf`, `pdf2docx`, `python-pptx`, `openpyxl`, `Pillow`, `NumPy` |
| **Deployment** | Vercel multi-service deployment (`vercel.json` routing `/` to Vite SPA and `/api/*` to FastAPI) |

---

## Local Setup

### Prerequisites

- **Node.js** 18+ and **npm**
- **Python** 3.11+ (tested with Python 3.14)

### 1. Install Frontend Dependencies

```bash
npm install
```

### 2. Set Up the Python Worker

```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
```

### 3. Run Both Services Locally

Use the provided helper script (starts FastAPI on `http://127.0.0.1:8001` and Vite on `http://127.0.0.1:5173`):

```bash
./start.sh
```

Or run them in separate terminals:

```bash
# Terminal 1 — FastAPI worker
backend/.venv/bin/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8001

# Terminal 2 — Vite dev server (proxies /api/* to 127.0.0.1:8001)
npm run dev
```

### 4. Build & Verify

```bash
# Type-check & production frontend bundle
npm run build

# Backend API integration suite (requires httpx or pytest in backend/.venv)
backend/.venv/bin/python backend/test_api.py
```

---

## Environment Variables

Copy `.env.example` to `.env` only if you want to point the frontend to an external FastAPI worker URL:

```env
# Optional: Base URL of a separately hosted FastAPI worker.
# Leave unset in local dev (uses Vite's /api proxy) or on unified Vercel deployments.
# VITE_API_BASE_URL=https://your-pdf-worker.example.com
```

---

## Project Structure

```text
├── assets/                  # Repository banner, architecture, and workflow diagrams
├── backend/
│   ├── main.py              # FastAPI PDF worker (/api/*)
│   ├── requirements.txt     # Python dependencies
│   └── test_api.py          # FastAPI TestClient integration tests
├── public/
│   ├── favicon.svg
│   └── tesseract/           # Locally bundled Tesseract WASM & eng.traineddata.gz
├── src/
│   ├── components/
│   │   ├── Homepage.tsx     # Landing page, category grids, and how-to guides
│   │   ├── Navbar.tsx       # Navigation, tool mega-menu, and worker status pill
│   │   └── workspace/       # Specialized tool workspaces & inline PDF editor
│   ├── data/tools.ts        # Metadata & category definitions for all 45 tools
│   ├── lib/
│   │   ├── pdfApiClient.ts  # Typed /api/* client with configurable VITE_API_BASE_URL
│   │   ├── pdfClientTools.ts# Client-side compression, OCR, split/merge, editor export
│   │   ├── pdfCore.ts       # pdfjs-dist loader, thumbnails, sample PDF generators
│   │   └── pdfExtraTools.ts # Client-side conversions, N-up, Bates, metadata, resize
│   └── App.tsx
├── .env.example
├── start.sh
└── vercel.json              # Vercel multi-service config (Vite frontend + FastAPI backend)
```

---

## Roadmap

- [ ] Additional Tesseract OCR language packs selectable in the OCR workspace
- [ ] Batch multi-file queue for compression, watermarking, and format conversion
- [ ] Automated Vitest + Playwright end-to-end test suite in CI alongside `backend/test_api.py`
- [ ] Progressive Web App (PWA) offline caching for Browser Mode tools

---

## License

Released under the [MIT License](LICENSE).
