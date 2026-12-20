import io
import json
import fitz
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def make_sample_pdf() -> bytes:
    doc = fitz.open()
    p1 = doc.new_page(width=612, height=792)
    p1.insert_text((72, 100), "Quarterly Revenue Report", fontsize=18)
    p1.insert_text((72, 140), "Secret Code: XYZ-999", fontsize=12)
    p1.insert_text((72, 180), "Item\tQty\tPrice", fontsize=11)
    p1.insert_text((72, 200), "Widget\t10\t$250", fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_compress():
    from PIL import Image, ImageDraw
    # Build an image-rich PDF so compression ratio differences are measurable
    img = Image.new("RGB", (1400, 1000), (240, 240, 240))
    draw = ImageDraw.Draw(img)
    for i in range(0, 1400, 14):
        draw.line([(i, 0), (1400 - i, 1000)], fill=(40 + (i % 150), 120, 180), width=3)
    buf = io.BytesIO()
    img.save(buf, format="PNG")

    img_doc = fitz.open()
    p = img_doc.new_page(width=612, height=792)
    p.insert_image(fitz.Rect(36, 36, 576, 440), stream=buf.getvalue())
    p.insert_text((72, 500), "Compression Verification PDF", fontsize=18)
    pdf = img_doc.tobytes()
    img_doc.close()

    sizes = {}
    for lvl in ("extreme", "recommended", "less"):
        r = client.post(
            "/api/compress",
            files={"file": ("test.pdf", pdf, "application/pdf")},
            data={"level": lvl, "grayscale": "false"},
        )
        assert r.status_code == 200, f"compress {lvl} failed: {r.text}"
        assert r.headers["content-type"] == "application/pdf"
        assert "x-original-size" in r.headers and "x-new-size" in r.headers
        sizes[lvl] = len(r.content)

    assert sizes["extreme"] < len(pdf) * 0.45, f"Expected >55% reduction on extreme, got {sizes['extreme']} vs {len(pdf)}"
    assert sizes["extreme"] <= sizes["recommended"] <= sizes["less"] + 2048


def test_protect_and_unlock():
    pdf = make_sample_pdf()
    r = client.post(
        "/api/protect",
        files={"file": ("test.pdf", pdf, "application/pdf")},
        data={"user_password": "secret123", "owner_password": "owner", "allow_print": "true", "allow_copy": "false", "allow_modify": "false"},
    )
    assert r.status_code == 200
    enc_doc = fitz.open(stream=r.content, filetype="pdf")
    assert enc_doc.needs_pass
    assert enc_doc.authenticate("secret123")
    enc_doc.close()

    # Wrong password fails
    bad = client.post(
        "/api/unlock",
        files={"file": ("enc.pdf", r.content, "application/pdf")},
        data={"password": "wrong"},
    )
    assert bad.status_code == 400

    # Right password unlocks
    ok = client.post(
        "/api/unlock",
        files={"file": ("enc.pdf", r.content, "application/pdf")},
        data={"password": "secret123"},
    )
    assert ok.status_code == 200
    dec_doc = fitz.open(stream=ok.content, filetype="pdf")
    assert not dec_doc.needs_pass
    dec_doc.close()


def test_redact_removes_text():
    pdf = make_sample_pdf()
    boxes = json.dumps([{"page": 1, "x": 0.08, "y": 0.14, "w": 0.5, "h": 0.08}])
    r = client.post(
        "/api/redact",
        files={"file": ("test.pdf", pdf, "application/pdf")},
        data={"boxes": boxes},
    )
    assert r.status_code == 200
    red_doc = fitz.open(stream=r.content, filetype="pdf")
    extracted = red_doc[0].get_text()
    red_doc.close()
    assert "Secret Code" not in extracted


def test_flatten_and_deskew():
    pdf = make_sample_pdf()
    rf = client.post("/api/flatten", files={"file": ("test.pdf", pdf, "application/pdf")})
    assert rf.status_code == 200

    rd = client.post(
        "/api/deskew",
        files={"file": ("test.pdf", pdf, "application/pdf")},
        data={"mode": "auto", "angles": "{}"},
    )
    assert rd.status_code == 200
    assert "x-detected-angles" in rd.headers


def test_conversions():
    pdf = make_sample_pdf()
    for ep in ("/api/convert/docx", "/api/convert/pptx", "/api/convert/xlsx"):
        r = client.post(ep, files={"file": ("test.pdf", pdf, "application/pdf")})
        assert r.status_code == 200, f"{ep} failed: {r.text}"
        assert len(r.content) > 500


if __name__ == "__main__":
    test_health()
    test_compress()
    test_protect_and_unlock()
    test_redact_removes_text()
    test_flatten_and_deskew()
    test_conversions()
    print("ALL BACKEND TESTS PASSED")
