"""Adversarial PDFs for the review: each page targets one suspected bug."""
import os, io, subprocess
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, Color
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw
import pikepdf

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'corpus')
os.makedirs(OUT, exist_ok=True)
pdfmetrics.registerFont(TTFont('DejaVu', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('DejaVuB', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'))
W, H = 960, 540


def photo():
    img = Image.new('RGB', (400, 400))
    d = ImageDraw.Draw(img)
    for y in range(400):
        d.line([(0, y), (400, y)], fill=(200 - y // 3, 80 + y // 4, 120))
    d.rectangle([150, 150, 250, 250], fill=(255, 230, 0))
    b = io.BytesIO(); img.save(b, 'PNG'); b.seek(0)
    return ImageReader(b)


def title(c, t):
    c.setFont('DejaVuB', 30); c.setFillColor(HexColor('#111111')); c.drawString(50, H - 70, t)


def edge_text():
    c = canvas.Canvas(os.path.join(OUT, 'text_edge.pdf'), pagesize=(W, H))
    # p1: letter-spaced title, superscript, XML specials, emoji, ligature char
    title(c, 'Spacing & specials')
    t = c.beginText(50, 380); t.setFont('DejaVu', 28); t.setCharSpace(9); t.textOut('TRACKED HEADING'); c.drawText(t)
    c.setFont('DejaVu', 24); c.drawString(50, 320, 'E = mc')
    c.setFont('DejaVu', 14); c.drawString(50 + c.stringWidth('E = mc', 'DejaVu', 24), 332, '2')
    c.setFont('DejaVu', 24); c.drawString(50, 270, 'Tags <b> & "quotes" → ok')
    c.drawString(50, 220, 'Smile \U0001F600 and ﬁnance office')  # emoji + fi ligature codepoint
    c.showPage()
    # p2: RTL Hebrew and Arabic lines
    title(c, 'Right to left')
    c.setFont('DejaVu', 28)
    heb = 'שלום עולם 2026'   # logical order
    # PDF producers emit visual order: reverse the RTL letters (keep digits LTR)
    vis = '2026 ' + 'םלוע םולש'
    c.drawRightString(900, 380, vis)
    arab = 'مرحبا بالعالم'
    c.drawRightString(900, 320, arab[::-1])
    c.drawString(50, 260, 'Mixed: English then עברית')
    c.showPage()
    # p3: duplicated text (shadow) and fake bold
    title(c, 'Shadow copy')
    c.setFont('DejaVuB', 40)
    c.setFillColor(HexColor('#999999')); c.drawString(52, 348, 'Shadowed headline')
    c.setFillColor(HexColor('#1F4E79')); c.drawString(50, 350, 'Shadowed headline')
    c.setFillColor(HexColor('#000000')); c.setFont('DejaVu', 28)
    c.drawString(50, 260, 'Fake bold words'); c.drawString(50.4, 260, 'Fake bold words')
    c.showPage()
    # p4: text used as clip (render mode 7) over an image, and invisible OCR-like text
    title(c, 'Clip text')
    c.saveState()
    p = c.beginPath()
    t = c.beginText(50, 300); t.setFont('DejaVuB', 110); t.setTextRenderMode(7); t.textOut('CLIP'); c.drawText(t)
    c.drawImage(photo(), 40, 260, 420, 150)
    c.restoreState()
    t = c.beginText(600, 300); t.setFont('DejaVu', 20); t.setTextRenderMode(3); t.textOut('invisible layer'); c.drawText(t)
    c.showPage()
    # p5: picture cropped to a circle, link with a space and javascript link
    title(c, 'Round photo + links')
    c.saveState(); p = c.beginPath(); p.circle(200, 270, 120); c.clipPath(p, stroke=0, fill=0)
    c.drawImage(photo(), 80, 150, 240, 240); c.restoreState()
    c.setFont('DejaVu', 22); c.setFillColor(HexColor('#0563C1'))
    c.drawString(450, 300, 'Report with space'); c.linkURL('https://example.com/my report.pdf', (450, 295, 650, 322), relative=0)
    c.drawString(450, 250, 'Bad link'); c.linkURL('javascript:alert(1)', (450, 245, 560, 272), relative=0)
    c.drawString(450, 200, 'Mail us'); c.linkURL('mailto:team@example.com', (450, 195, 560, 222), relative=0)
    c.showPage()
    # p6: text partly hidden under an opaque picture drawn later (z-order)
    title(c, 'Covered text')
    c.setFont('DejaVu', 26); c.setFillColor(HexColor('#000000'))
    c.drawString(50, 300, 'This sentence is partly covered by a photo')
    c.drawImage(photo(), 300, 250, 300, 120)
    c.showPage()
    # p7: numbered list drawn with literal labels
    title(c, 'Numbered')
    c.setFont('DejaVu', 24)
    for k, s in enumerate(['First step', 'Second step', 'Third step'] + [f'Item {n}' for n in range(4, 12)]):
        y = 400 - k * 30
        c.drawString(60, y, f'{k + 1}.'); c.drawString(110, y, s)
    c.showPage()
    c.save()


def edge_pages():
    # mixed page sizes + rotated page + tiny + huge
    c = canvas.Canvas(os.path.join(OUT, 'mixed_sizes.pdf'), pagesize=(W, H))
    title(c, 'Landscape 16:9'); c.setFont('DejaVu', 20); c.drawString(50, 300, 'Normal page'); c.showPage()
    c.setPageSize((540, 960)); title(c, 'Portrait'); c.setFont('DejaVu', 20); c.drawString(50, 500, 'A portrait page in a 16:9 deck'); c.rect(40, 40, 460, 300); c.showPage()
    c.setPageSize((W, H)); title(c, 'Back to landscape'); c.drawString(50, 300, 'Third'); c.showPage()
    c.save()
    pdf = pikepdf.open(os.path.join(OUT, 'mixed_sizes.pdf'), allow_overwriting_input=True)
    pdf.pages[2].Rotate = 90
    pdf.save(os.path.join(OUT, 'mixed_sizes.pdf'))
    # poster wider than PowerPoint's 56-inch limit
    c = canvas.Canvas(os.path.join(OUT, 'banner.pdf'), pagesize=(72 * 80, 72 * 20))
    c.setFont('DejaVuB', 200); c.drawString(200, 600, 'Eighty inch banner'); c.setFont('DejaVu', 60); c.drawString(200, 400, 'Body text at 60 pt'); c.save()
    # tiny page (half an inch) — below PowerPoint's 1-inch minimum
    c = canvas.Canvas(os.path.join(OUT, 'tiny.pdf'), pagesize=(36, 24))
    c.setFont('DejaVu', 6); c.drawString(3, 10, 'tiny'); c.save()
    # encrypted
    c = canvas.Canvas(os.path.join(OUT, 'locked_src.pdf'), pagesize=(W, H)); title(c, 'Secret deck'); c.save()
    pdf = pikepdf.open(os.path.join(OUT, 'locked_src.pdf'))
    pdf.save(os.path.join(OUT, 'locked.pdf'), encryption=pikepdf.Encryption(owner='own', user='open123', R=6))
    os.remove(os.path.join(OUT, 'locked_src.pdf'))
    # truncated / corrupt
    data = open(os.path.join(OUT, 'banner.pdf'), 'rb').read()
    open(os.path.join(OUT, 'corrupt.pdf'), 'wb').write(data[: len(data) // 3])
    open(os.path.join(OUT, 'not_a_pdf.pdf'), 'wb').write(b'hello world, I am text')
    # empty page
    c = canvas.Canvas(os.path.join(OUT, 'blank.pdf'), pagesize=(W, H)); c.showPage(); c.save()


def edge_nounicode():
    # text whose font has no ToUnicode map → garbage extraction
    src = os.path.join(OUT, 'nouni_src.pdf')
    c = canvas.Canvas(src, pagesize=(W, H)); title(c, 'Readable title')
    c.setFont('DejaVu', 30); c.drawString(50, 300, 'This line loses its unicode map'); c.save()
    pdf = pikepdf.open(src)
    for page in pdf.pages:
        for name, font in page.Resources.Font.items():
            if '/ToUnicode' in font and 'DejaVuSans-Bold' not in str(font.get('/BaseFont')):
                del font['/ToUnicode']
    pdf.save(os.path.join(OUT, 'no_unicode.pdf')); os.remove(src)


def edge_gradients():
    from reportlab.lib.colors import red, blue, yellow
    c = canvas.Canvas(os.path.join(OUT, 'gradients.pdf'), pagesize=(W, H))
    title(c, 'Gradients')
    c.saveState(); p = c.beginPath(); p.rect(50, 100, 380, 330); c.clipPath(p, stroke=0)
    c.radialGradient(240, 265, 190, (HexColor('#FFFF00'), HexColor('#FF0000'), HexColor('#0000FF')), extend=True); c.restoreState()
    c.saveState(); p = c.beginPath(); p.rect(520, 100, 380, 330); c.clipPath(p, stroke=0)
    c.linearGradient(520, 100, 900, 430, (HexColor('#00AA00'), HexColor('#FFFFFF')), extend=True); c.restoreState()
    c.save()


def edge_special():
    # a JPEG 2000 picture (needs PDF.js's decoder) and Japanese text in a font that is not embedded (needs its character maps)
    N, D = pikepdf.Name, pikepdf.Dictionary
    im = Image.new('RGB', (400, 240), '#d33a2c'); ImageDraw.Draw(im).ellipse((60, 30, 340, 210), fill='#ffd84a')
    b = io.BytesIO(); im.save(b, 'JPEG2000')
    pdf = pikepdf.new(); img = pikepdf.Stream(pdf, b.getvalue())
    img.Type = N.XObject; img.Subtype = N.Image; img.Width = 400; img.Height = 240; img.ColorSpace = N.DeviceRGB; img.BitsPerComponent = 8; img.Filter = N.JPXDecode
    face = N('/HeiseiKakuGo-W5')
    desc = D(Type=N.FontDescriptor, FontName=face, Flags=4, FontBBox=[-92, -250, 1010, 922], ItalicAngle=0, Ascent=752, Descent=-221, CapHeight=737, StemV=114)
    cid = D(Type=N.Font, Subtype=N.CIDFontType0, BaseFont=face, CIDSystemInfo=D(Registry=b'Adobe', Ordering=b'Japan1', Supplement=2), FontDescriptor=desc)
    jp = D(Type=N.Font, Subtype=N.Type0, BaseFont=face, Encoding=N('/90ms-RKSJ-H'), DescendantFonts=[cid])
    pdf.add_blank_page(page_size=(W, H)); pg = pdf.pages[0]
    pg.Resources = D(XObject=D(I=img), Font=D(H=pdf.make_indirect(D(Type=N.Font, Subtype=N.Type1, BaseFont=N.Helvetica)), J=pdf.make_indirect(jp)))
    text = '日本語のスライド'.encode('cp932').hex()
    pg.Contents = pikepdf.Stream(pdf, f'q 400 0 0 240 500 60 cm /I Do Q BT /H 36 Tf 60 440 Td (Quarterly results) Tj ET BT /J 28 Tf 60 340 Td <{text}> Tj ET'.encode())
    pdf.save(os.path.join(OUT, 'special.pdf'))


if __name__ == '__main__':
    edge_text(); edge_pages(); edge_nounicode(); edge_gradients(); edge_special()
    for f in sorted(os.listdir(OUT)): print(f, os.path.getsize(os.path.join(OUT, f)))
