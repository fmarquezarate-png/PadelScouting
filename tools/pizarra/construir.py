# Construye las piezas de la pizarra (assets/pizarra-*.webp) desde el PNG original.
# Uso: python3 tools/pizarra/construir.py tools/pizarra/pizarra-original.png assets
# arriba = cabecera sin «Partidos de la semana» (el título lo escribe la app),
# fila = una fila de la tabla (la app la repite las veces que haga falta),
# abajo = «Próximos torneos» y las patas.
# Construye las piezas de la pizarra (assets/pizarra-*.webp) desde el PNG original.
# Uso: python3 tools/pizarra/construir.py tools/pizarra/pizarra-original.png assets
# arriba = cabecera (sin «Partidos de la semana»: el título lo escribe la app),
# fila = una fila de la tabla (se repite tantas veces como haga falta), abajo = «Próximos torneos» y patas.
from PIL import Image, ImageDraw
import sys
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA'); W, H = im.size
# borrar «PARTIDOS DE LA SEMANA» (se escribe encima en HTML con el mes)
px = im.load()
Y0 = 503
def board(q): return q[0] > 232 and q[1] > 232 and q[2] > 232
def avg(xc, y):
    vals = [px[x, y] for x in range(xc - 20, xc + 21) if board(px[x, y])]
    if not vals: return (242, 242, 243, 253)
    return tuple(round(sum(v[i] for v in vals) / len(vals)) for i in range(4))
for x in range(265, 875):
    y1 = 600
    for yy in range(577, 610):
        if not board(px[x, yy]): y1 = yy - 5; break
    a, b = avg(x, Y0), avg(x, y1)
    for y in range(Y0 + 1, y1):
        t = (y - Y0) / (y1 - Y0)
        px[x, y] = tuple(round(a[i] * (1 - t) + b[i] * t) for i in range(4))
TOP_END, BLANK = 705, (715, 735)
LINE = (742, 764)
ROW = 180
top = im.crop((0, 0, W, TOP_END))
blank = im.crop((0, BLANK[0], W, BLANK[1]))
line = im.crop((0, LINE[0], W, LINE[1]))
row = Image.new('RGBA', (W, ROW))
y = 0
while y < ROW:
    row.paste(blank, (0, y)); y += BLANK[1]-BLANK[0]
row.paste(line.crop((225, 0, 960, line.height)), (225, ROW - (LINE[1]-LINE[0])))
foot = im.crop((0, 1086, W, H))
S = 720 / W
def save(img, name):
    img = img.resize((720, max(1, round(img.height * S))), Image.LANCZOS)
    img.save(f'{out}/{name}.webp', 'WEBP', quality=82, method=6)
    return img
save(top, 'pizarra-arriba'); save(row, 'pizarra-fila'); save(foot, 'pizarra-abajo')
print(top.size, row.size, foot.size)
