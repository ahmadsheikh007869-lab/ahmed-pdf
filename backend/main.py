from __future__ import annotations

import csv
import html as html_escape
import io
import json
import os
import tempfile
import zipfile
from typing import Any

import fitz  # PyMuPDF
import numpy as np
from docx import Document as DocxDocument
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from openpyxl import Workbook
from pdf2docx import Converter
from PIL import Image
from pptx import Presentation
from pptx.util import Inches, Pt

app = FastAPI(title="ahmed.pdf Local PDF Engine", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Original-Size", "X-New-Size", "X-Detected-Angles", "Content-Disposition"],
)


def _pdf_from_bytes(data: bytes) -> fitz.Document:
    try:
        return fitz.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid PDF file: {exc}") from exc


def _safe_filename(name: str | None, suffix: str) -> str:
    base = os.path.splitext(os.path.basename(name or "document.pdf"))[0]
    cleaned = "".join(c if c.isalnum() or c in ("-", "_", " ") else "_" for c in base).strip() or "document"
    return f"{cleaned}{suffix}"


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "engines": {
            "pymupdf": fitz.version[0],
            "pdf2docx": True,
            "python_pptx": True,
            "openpyxl": True,
        },
    }


COMPRESSION_LEVELS: dict[str, dict[str, Any]] = {
    "extreme": {"quality": 42, "dpi": 85, "strip_metadata": True},
    "recommended": {"quality": 72, "dpi": 145, "strip_metadata": False},
    "less": {"quality": 90, "dpi": 230, "strip_metadata": False},
}


@app.post("/api/compress")
async def compress_pdf(
    file: UploadFile = File(...),
    level: str = Form("recommended"),
    quality: int = Form(72),
    dpi: int = Form(145),
    grayscale: bool = Form(False),
) -> Response:
    raw = await file.read()
    orig_size = len(raw)
    doc = _pdf_from_bytes(raw)
    preset = COMPRESSION_LEVELS.get(level.lower().strip())
    if preset:
        quality = preset["quality"]
        dpi = preset["dpi"]
        strip_metadata = bool(preset["strip_metadata"])
    else:
        strip_metadata = quality <= 50

    quality = max(15, min(95, quality))
    dpi = max(60, min(300, dpi))

    try:
        if doc.is_encrypted:
            raise HTTPException(status_code=400, detail="PDF is password-protected. Unlock it first.")

        if strip_metadata:
            doc.set_metadata({})
            try:
                doc.del_xml_metadata()
            except Exception:
                pass

        # Compute target max pixel size per image xref based on its placed page rects and target DPI
        xref_target_dims: dict[int, tuple[int, int]] = {}
        for page in doc:
            for img_info in page.get_images(full=True):
                xref = img_info[0]
                rects = page.get_image_rects(xref)
                for r in rects:
                    tw = max(48, int(round((r.width / 72.0) * dpi)))
                    th = max(48, int(round((r.height / 72.0) * dpi)))
                    prev = xref_target_dims.get(xref)
                    if not prev or (tw * th > prev[0] * prev[1]):
                        xref_target_dims[xref] = (tw, th)

        # Recompress embedded raster images in place
        seen_xrefs: set[int] = set()
        for page in doc:
            for img_info in page.get_images(full=True):
                xref = img_info[0]
                if xref in seen_xrefs:
                    continue
                seen_xrefs.add(xref)
                try:
                    extracted = doc.extract_image(xref)
                    if not extracted or not extracted.get("image"):
                        continue
                    pil_img = Image.open(io.BytesIO(extracted["image"]))
                    if pil_img.mode in ("RGBA", "LA", "P"):
                        bg = Image.new("RGB", pil_img.size, (255, 255, 255))
                        if pil_img.mode == "P":
                            pil_img = pil_img.convert("RGBA")
                        bg.paste(pil_img, mask=pil_img.split()[-1] if pil_img.mode in ("RGBA", "LA") else None)
                        pil_img = bg
                    elif pil_img.mode != "RGB":
                        pil_img = pil_img.convert("RGB")

                    if grayscale:
                        pil_img = pil_img.convert("L")

                    target_box = xref_target_dims.get(xref)
                    max_dim = int(dpi * 10.5)
                    if target_box and (pil_img.width > target_box[0] or pil_img.height > target_box[1]):
                        pil_img.thumbnail((min(max_dim, target_box[0]), min(max_dim, target_box[1])), Image.Resampling.LANCZOS)
                    elif max(pil_img.size) > max_dim:
                        pil_img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

                    buf = io.BytesIO()
                    pil_img.save(buf, format="JPEG", quality=quality, optimize=True)
                    new_bytes = buf.getvalue()
                    if len(new_bytes) < len(extracted["image"]) or grayscale:
                        page.replace_image(xref, stream=new_bytes)
                except Exception:
                    continue

        out_bytes = doc.tobytes(
            garbage=4,
            deflate=True,
            deflate_images=True,
            deflate_fonts=True,
            clean=True,
            preserve_metadata=0 if strip_metadata else 1,
            use_objstms=1,
            compression_effort=100,
        )

        # For extreme/recommended compression (or grayscale), also test rasterized JPEG PDF from fresh source bytes
        if level.lower() == "extreme" or (level.lower() == "recommended" and len(out_bytes) > orig_size * 0.85) or grayscale:
            src_raster = _pdf_from_bytes(raw)
            alt_doc = fitz.open()
            try:
                for page in src_raster:
                    pix = page.get_pixmap(dpi=dpi, colorspace=fitz.csGRAY if grayscale else fitz.csRGB)
                    img_buf = io.BytesIO()
                    Image.frombytes("RGB" if not grayscale else "L", [pix.width, pix.height], pix.samples).save(
                        img_buf, format="JPEG", quality=quality, optimize=True
                    )
                    new_page = alt_doc.new_page(width=page.rect.width, height=page.rect.height)
                    new_page.insert_image(page.rect, stream=img_buf.getvalue())
                raster_bytes = alt_doc.tobytes(
                    garbage=4,
                    deflate=True,
                    deflate_images=True,
                    clean=True,
                    preserve_metadata=0 if strip_metadata else 1,
                    use_objstms=1,
                    compression_effort=100,
                )
            finally:
                alt_doc.close()
                src_raster.close()
            if len(raster_bytes) < len(out_bytes):
                out_bytes = raster_bytes

        out_name = _safe_filename(file.filename, "-compressed.pdf")
        return Response(
            content=out_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{out_name}"',
                "X-Original-Size": str(orig_size),
                "X-New-Size": str(len(out_bytes)),
            },
        )
    finally:
        doc.close()


@app.post("/api/protect")
async def protect_pdf(
    file: UploadFile = File(...),
    user_password: str = Form(""),
    owner_password: str = Form(""),
    allow_print: bool = Form(True),
    allow_copy: bool = Form(False),
    allow_modify: bool = Form(False),
) -> Response:
    if not user_password and not owner_password:
        raise HTTPException(status_code=400, detail="Provide at least a user password or owner password.")

    raw = await file.read()
    doc = _pdf_from_bytes(raw)
    try:
        perms = fitz.PDF_PERM_ACCESSIBILITY
        if allow_print:
            perms |= fitz.PDF_PERM_PRINT
        if allow_copy:
            perms |= fitz.PDF_PERM_COPY
        if allow_modify:
            perms |= fitz.PDF_PERM_MODIFY | fitz.PDF_PERM_ANNOTATE

        effective_owner = owner_password or user_password
        out_bytes = doc.tobytes(
            encryption=fitz.PDF_ENCRYPT_AES_256,
            user_pw=user_password,
            owner_pw=effective_owner,
            permissions=perms,
            garbage=3,
            deflate=True,
        )
        out_name = _safe_filename(file.filename, "-protected.pdf")
        return Response(
            content=out_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
        )
    finally:
        doc.close()


@app.post("/api/unlock")
async def unlock_pdf(
    file: UploadFile = File(...),
    password: str = Form(""),
) -> Response:
    raw = await file.read()
    doc = _pdf_from_bytes(raw)
    try:
        if doc.needs_pass:
            ok = doc.authenticate(password)
            if not ok:
                raise HTTPException(status_code=400, detail="Incorrect password. Please enter the right PDF password.")
        out_bytes = doc.tobytes(garbage=3, deflate=True)
        out_name = _safe_filename(file.filename, "-unlocked.pdf")
        return Response(
            content=out_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
        )
    finally:
        doc.close()


@app.post("/api/flatten")
async def flatten_pdf(file: UploadFile = File(...)) -> Response:
    raw = await file.read()
    doc = _pdf_from_bytes(raw)
    try:
        if doc.is_encrypted:
            raise HTTPException(status_code=400, detail="PDF is password-protected. Unlock it first.")
        doc.bake()
        out_bytes = doc.tobytes(garbage=3, deflate=True)
        out_name = _safe_filename(file.filename, "-flattened.pdf")
        return Response(
            content=out_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
        )
    finally:
        doc.close()


@app.post("/api/redact")
async def redact_pdf(
    file: UploadFile = File(...),
    boxes: str = Form("[]"),
) -> Response:
    raw = await file.read()
    try:
        parsed_boxes = json.loads(boxes)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid redaction boxes JSON: {exc}") from exc

    doc = _pdf_from_bytes(raw)
    try:
        if doc.is_encrypted:
            raise HTTPException(status_code=400, detail="PDF is password-protected. Unlock it first.")

        by_page: dict[int, list[dict[str, float]]] = {}
        for item in parsed_boxes:
            p = int(item.get("page", 1))
            by_page.setdefault(p, []).append(item)

        for page_num, rects in by_page.items():
            if page_num < 1 or page_num > len(doc):
                continue
            page = doc[page_num - 1]
            pr = page.rect
            for box in rects:
                x0 = pr.x0 + float(box["x"]) * pr.width
                y0 = pr.y0 + float(box["y"]) * pr.height
                x1 = x0 + float(box["w"]) * pr.width
                y1 = y0 + float(box["h"]) * pr.height
                rect = fitz.Rect(x0, y0, x1, y1)
                page.add_redact_annot(rect, fill=(0, 0, 0))
            page.apply_redactions()

        out_bytes = doc.tobytes(garbage=4, deflate=True, clean=True)
        out_name = _safe_filename(file.filename, "-redacted.pdf")
        return Response(
            content=out_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
        )
    finally:
        doc.close()


def _estimate_skew_angle(gray_img: Image.Image) -> float:
    """Estimate document skew angle in degrees using horizontal projection profile variance."""
    # Downscale for speed
    w, h = gray_img.size
    scale = min(1.0, 900.0 / max(w, h))
    small = gray_img.resize((max(50, int(w * scale)), max(50, int(h * scale))), Image.Resampling.BILINEAR)
    arr = np.asarray(small, dtype=np.float32)
    # Invert so dark text becomes high signal
    inv = 255.0 - arr
    inv[inv < 35.0] = 0.0

    best_angle = 0.0
    best_score = -1.0

    # Coarse search -8..+8 deg step 0.5
    for angle in np.arange(-8.0, 8.25, 0.5):
        rotated = Image.fromarray(inv).rotate(float(angle), resample=Image.Resampling.BILINEAR, fillcolor=0)
        row_sums = np.asarray(rotated).sum(axis=1)
        score = float(np.var(row_sums))
        if score > best_score:
            best_score = score
            best_angle = float(angle)

    # Fine search around best_angle +/- 0.6 step 0.1
    for angle in np.arange(best_angle - 0.6, best_angle + 0.65, 0.1):
        rotated = Image.fromarray(inv).rotate(float(angle), resample=Image.Resampling.BILINEAR, fillcolor=0)
        row_sums = np.asarray(rotated).sum(axis=1)
        score = float(np.var(row_sums))
        if score > best_score:
            best_score = score
            best_angle = float(angle)

    if abs(best_angle) < 0.15:
        return 0.0
    return round(best_angle, 2)


@app.post("/api/deskew")
async def deskew_pdf(
    file: UploadFile = File(...),
    mode: str = Form("auto"),
    angles: str = Form("{}"),
) -> Response:
    raw = await file.read()
    try:
        manual_angles: dict[str, float] = json.loads(angles) if angles else {}
    except json.JSONDecodeError:
        manual_angles = {}

    doc = _pdf_from_bytes(raw)
    out_doc = fitz.open()
    detected: dict[str, float] = {}

    try:
        if doc.is_encrypted:
            raise HTTPException(status_code=400, detail="PDF is password-protected. Unlock it first.")

        for idx, page in enumerate(doc, start=1):
            pix = page.get_pixmap(dpi=150)
            pil_img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            if mode == "manual" and str(idx) in manual_angles:
                angle = float(manual_angles[str(idx)])
            else:
                angle = _estimate_skew_angle(pil_img.convert("L"))
            detected[str(idx)] = angle

            if abs(angle) > 0.01:
                corrected = pil_img.rotate(angle, resample=Image.Resampling.BICUBIC, fillcolor=(255, 255, 255))
                buf = io.BytesIO()
                corrected.save(buf, format="JPEG", quality=92)
                new_page = out_doc.new_page(width=page.rect.width, height=page.rect.height)
                new_page.insert_image(page.rect, stream=buf.getvalue())
            else:
                out_doc.insert_pdf(doc, from_page=idx - 1, to_page=idx - 1)

        out_bytes = out_doc.tobytes(garbage=3, deflate=True)
        out_name = _safe_filename(file.filename, "-deskewed.pdf")
        return Response(
            content=out_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{out_name}"',
                "X-Detected-Angles": json.dumps(detected),
            },
        )
    finally:
        out_doc.close()
        doc.close()


@app.post("/api/convert/docx")
async def pdf_to_word(file: UploadFile = File(...)) -> Response:
    raw = await file.read()
    with tempfile.TemporaryDirectory() as tmpdir:
        in_path = os.path.join(tmpdir, "input.pdf")
        out_path = os.path.join(tmpdir, "output.docx")
        with open(in_path, "wb") as fh:
            fh.write(raw)

        cv = Converter(in_path)
        try:
            cv.convert(out_path, start=0, end=None)
        finally:
            cv.close()

        with open(out_path, "rb") as fh:
            out_bytes = fh.read()

    out_name = _safe_filename(file.filename, ".docx")
    return Response(
        content=out_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
    )


@app.post("/api/convert/pptx")
async def pdf_to_ppt(
    file: UploadFile = File(...),
    mode: str = Form("editable"),
) -> Response:
    raw = await file.read()
    doc = _pdf_from_bytes(raw)
    try:
        if doc.is_encrypted:
            raise HTTPException(status_code=400, detail="PDF is password-protected. Unlock it first.")

        prs = Presentation()
        first_rect = doc[0].rect if len(doc) > 0 else fitz.Rect(0, 0, 960, 540)
        prs.slide_width = Inches(first_rect.width / 72.0)
        prs.slide_height = Inches(first_rect.height / 72.0)
        blank_layout = prs.slide_layouts[6]

        for page in doc:
            slide = prs.slides.add_slide(blank_layout)
            if mode == "image":
                pix = page.get_pixmap(dpi=150)
                img_buf = io.BytesIO(pix.tobytes("png"))
                slide.shapes.add_picture(
                    img_buf,
                    Inches(0),
                    Inches(0),
                    width=Inches(page.rect.width / 72.0),
                    height=Inches(page.rect.height / 72.0),
                )
            else:
                # Place extracted images first, then editable text boxes
                for img_info in page.get_images(full=True):
                    xref = img_info[0]
                    for rect in page.get_image_rects(xref):
                        try:
                            extracted = doc.extract_image(xref)
                            if extracted and extracted.get("image"):
                                slide.shapes.add_picture(
                                    io.BytesIO(extracted["image"]),
                                    Inches(max(0.0, rect.x0 / 72.0)),
                                    Inches(max(0.0, rect.y0 / 72.0)),
                                    width=Inches(max(0.1, rect.width / 72.0)),
                                    height=Inches(max(0.1, rect.height / 72.0)),
                                )
                        except Exception:
                            continue

                text_dict = page.get_text("dict")
                for block in text_dict.get("blocks", []):
                    if block.get("type") != 0:
                        continue
                    bx0, by0, bx1, by1 = block["bbox"]
                    lines_text: list[str] = []
                    first_size = 11.0
                    for line in block.get("lines", []):
                        spans_text: list[str] = []
                        for span in line.get("spans", []):
                            if span.get("text"):
                                spans_text.append(span["text"])
                                first_size = float(span.get("size", 11.0))
                        if spans_text:
                            lines_text.append("".join(spans_text))
                    full_text = "\n".join(lines_text).strip()
                    if not full_text:
                        continue
                    tb = slide.shapes.add_textbox(
                        Inches(max(0.0, bx0 / 72.0)),
                        Inches(max(0.0, by0 / 72.0)),
                        Inches(max(0.5, (bx1 - bx0) / 72.0 + 0.15)),
                        Inches(max(0.25, (by1 - by0) / 72.0 + 0.05)),
                    )
                    tf = tb.text_frame
                    tf.word_wrap = True
                    p = tf.paragraphs[0]
                    p.text = full_text
                    p.font.size = Pt(max(7.0, min(48.0, first_size)))

        out_buf = io.BytesIO()
        prs.save(out_buf)
        out_name = _safe_filename(file.filename, ".pptx")
        return Response(
            content=out_buf.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
        )
    finally:
        doc.close()


@app.post("/api/convert/xlsx")
async def pdf_to_excel(
    file: UploadFile = File(...),
    output_format: str = Form("xlsx"),
) -> Response:
    raw = await file.read()
    doc = _pdf_from_bytes(raw)
    try:
        if doc.is_encrypted:
            raise HTTPException(status_code=400, detail="PDF is password-protected. Unlock it first.")

        all_pages_rows: list[tuple[str, list[list[str]]]] = []
        for idx, page in enumerate(doc, start=1):
            rows: list[list[str]] = []
            try:
                finder = page.find_tables()
                for tbl in finder.tables:
                    extracted = tbl.extract()
                    for row in extracted:
                        rows.append(["" if cell is None else str(cell).replace("\n", " ").strip() for cell in row])
                    rows.append([])
            except Exception:
                pass

            if not rows:
                # Fallback: group words by Y coordinate into rows and X gaps into columns
                words = page.get_text("words")
                words.sort(key=lambda w: (round(w[1] / 6.0), w[0]))
                current_y = None
                current_line: list[tuple[float, str]] = []
                for w in words:
                    y_bucket = round(w[1] / 6.0)
                    if current_y is None or abs(y_bucket - current_y) > 1:
                        if current_line:
                            rows.append(_split_line_columns(current_line))
                        current_y = y_bucket
                        current_line = [(w[0], w[4])]
                    else:
                        current_line.append((w[0], w[4]))
                if current_line:
                    rows.append(_split_line_columns(current_line))

            all_pages_rows.append((f"Page {idx}", rows))

        if output_format == "csv":
            csv_buf = io.StringIO()
            writer = csv.writer(csv_buf)
            for sheet_name, rows in all_pages_rows:
                writer.writerow([f"--- {sheet_name} ---"])
                for r in rows:
                    writer.writerow(r)
            out_name = _safe_filename(file.filename, ".csv")
            return Response(
                content=csv_buf.getvalue().encode("utf-8"),
                media_type="text/csv",
                headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
            )

        wb = Workbook()
        wb.remove(wb.active)
        for sheet_name, rows in all_pages_rows:
            ws = wb.create_sheet(title=sheet_name[:31])
            if not rows:
                ws.append(["(No text detected on this page)"])
            else:
                for r in rows:
                    ws.append(r)

        xlsx_buf = io.BytesIO()
        wb.save(xlsx_buf)
        out_name = _safe_filename(file.filename, ".xlsx")
        return Response(
            content=xlsx_buf.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
        )
    finally:
        doc.close()


def _split_line_columns(words: list[tuple[float, str]]) -> list[str]:
    words.sort(key=lambda item: item[0])
    cells: list[str] = []
    cur: list[str] = []
    prev_x: float | None = None
    for x, text in words:
        if prev_x is not None and (x - prev_x) > 48.0:
            cells.append(" ".join(cur))
            cur = [text]
        else:
            cur.append(text)
        prev_x = x + len(text) * 4.5
    if cur:
        cells.append(" ".join(cur))
    return cells


def _render_html_story_to_pdf(html_content: str, page_width: float = 612.0, page_height: float = 792.0) -> bytes:
    story = fitz.Story(html=html_content)
    mediabox = fitz.Rect(0, 0, page_width, page_height)
    where = fitz.Rect(48, 48, page_width - 48, page_height - 48)
    buf = io.BytesIO()
    writer = fitz.DocumentWriter(buf)
    more = True
    while more:
        dev = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(dev, fitz.Identity)
        writer.end_page()
    writer.close()
    return buf.getvalue()


@app.post("/api/convert/html-to-pdf")
async def html_to_pdf(
    html: str = Form(""),
    page_size: str = Form("letter"),
    file: UploadFile | None = File(None),
) -> Response:
    content = html.strip()
    filename = "webpage"
    if file is not None:
        raw = await file.read()
        content = raw.decode("utf-8", errors="replace")
        filename = file.filename or "webpage.html"

    if not content:
        raise HTTPException(status_code=400, detail="Provide HTML markup or upload an .html file.")

    pw, ph = (595.0, 842.0) if page_size.lower() == "a4" else (612.0, 792.0)
    wrapped = (
        content
        if "<html" in content.lower()
        else f"<html><body style='font-family:sans-serif;font-size:11pt;line-height:1.45;color:#222;'>{content}</body></html>"
    )
    out_bytes = _render_html_story_to_pdf(wrapped, pw, ph)
    out_name = _safe_filename(filename, ".pdf")
    return Response(
        content=out_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
    )


@app.post("/api/convert/word-to-pdf")
async def word_to_pdf(file: UploadFile = File(...)) -> Response:
    raw = await file.read()
    name = (file.filename or "document.docx").lower()

    if name.endswith(".txt") or name.endswith(".md"):
        text = raw.decode("utf-8", errors="replace")
        paras = "".join(f"<p>{html_escape.escape(line) or '&nbsp;'}</p>" for line in text.splitlines())
        html_doc = f"<html><body style='font-family:sans-serif;font-size:11pt;line-height:1.45;color:#222;'>{paras}</body></html>"
    else:
        try:
            docx_obj = DocxDocument(io.BytesIO(raw))
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not read .docx file: {exc}") from exc

        parts: list[str] = [
            "<html><body style='font-family:sans-serif;font-size:11pt;line-height:1.45;color:#222;'>"
        ]
        for para in docx_obj.paragraphs:
            txt = html_escape.escape(para.text.strip())
            if not txt:
                parts.append("<p>&nbsp;</p>")
                continue
            style_name = (para.style.name or "").lower() if para.style else ""
            if "heading 1" in style_name or style_name == "title":
                parts.append(f"<h1 style='font-size:18pt;margin:12pt 0 6pt;'>{txt}</h1>")
            elif "heading 2" in style_name or style_name == "subtitle":
                parts.append(f"<h2 style='font-size:14pt;margin:10pt 0 4pt;'>{txt}</h2>")
            elif "heading" in style_name:
                parts.append(f"<h3 style='font-size:12pt;margin:8pt 0 4pt;'>{txt}</h3>")
            else:
                parts.append(f"<p style='margin:0 0 6pt;'>{txt}</p>")

        for table in docx_obj.tables:
            parts.append("<table border='1' cellspacing='0' cellpadding='4' style='border-collapse:collapse;width:100%;margin:8pt 0;'>")
            for r_idx, row in enumerate(table.rows):
                tag = "th" if r_idx == 0 else "td"
                cells = "".join(
                    f"<{tag} style='border:1px solid #bbb;padding:4pt;text-align:left;'>{html_escape.escape(c.text.strip())}</{tag}>"
                    for c in row.cells
                )
                parts.append(f"<tr>{cells}</tr>")
            parts.append("</table>")

        parts.append("</body></html>")
        html_doc = "".join(parts)

    out_bytes = _render_html_story_to_pdf(html_doc)
    out_name = _safe_filename(file.filename, ".pdf")
    return Response(
        content=out_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
    )


@app.post("/api/repair")
async def repair_pdf(file: UploadFile = File(...)) -> Response:
    raw = await file.read()
    doc = _pdf_from_bytes(raw)
    try:
        out_bytes = doc.tobytes(garbage=4, clean=True, deflate=True, use_objstms=1)
        out_name = _safe_filename(file.filename, "-repaired.pdf")
        return Response(
            content=out_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
        )
    finally:
        doc.close()


@app.post("/api/extract-images")
async def extract_images(file: UploadFile = File(...)) -> Response:
    raw = await file.read()
    doc = _pdf_from_bytes(raw)
    try:
        if doc.is_encrypted:
            raise HTTPException(status_code=400, detail="PDF is password-protected. Unlock it first.")

        zip_buf = io.BytesIO()
        seen: set[int] = set()
        count = 0
        with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for p_idx, page in enumerate(doc, start=1):
                for img_info in page.get_images(full=True):
                    xref = img_info[0]
                    if xref in seen:
                        continue
                    seen.add(xref)
                    extracted = doc.extract_image(xref)
                    if not extracted or not extracted.get("image"):
                        continue
                    ext = extracted.get("ext", "png")
                    count += 1
                    zf.writestr(f"page-{p_idx:02d}-img-{count:02d}.{ext}", extracted["image"])

        out_name = _safe_filename(file.filename, "-images.zip")
        return Response(
            content=zip_buf.getvalue(),
            media_type="application/zip",
            headers={
                "Content-Disposition": f'attachment; filename="{out_name}"',
                "X-Image-Count": str(count),
            },
        )
    finally:
        doc.close()


@app.post("/api/bookmarks")
async def create_bookmarks(
    file: UploadFile = File(...),
    entries: str = Form("[]"),
) -> Response:
    raw = await file.read()
    try:
        parsed = json.loads(entries)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid bookmarks JSON: {exc}") from exc

    doc = _pdf_from_bytes(raw)
    try:
        if doc.is_encrypted:
            raise HTTPException(status_code=400, detail="PDF is password-protected. Unlock it first.")
        toc: list[list[Any]] = []
        max_p = max(1, len(doc))
        for item in parsed:
            title = str(item.get("title", "")).strip()
            if not title:
                continue
            level = max(1, min(4, int(item.get("level", 1))))
            page_num = max(1, min(max_p, int(item.get("page", 1))))
            toc.append([level, title, page_num])
        doc.set_toc(toc)
        out_bytes = doc.tobytes(garbage=3, deflate=True)
        out_name = _safe_filename(file.filename, "-bookmarked.pdf")
        return Response(
            content=out_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'},
        )
    finally:
        doc.close()
