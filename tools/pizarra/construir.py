# Construye las piezas de la pizarra (assets/pizarra-*.webp) desde el PNG original.
# Uso: python3 tools/pizarra/construir.py tools/pizarra/pizarra-original.png assets
# El original es recto (sin perspectiva): 8 filas de 67 px, líneas en y = 517, 583 … 1054.
#   arriba       → cabecera, hasta la línea de arriba de la tabla (el título lo escribe la app)
#   fila-vacia   → un trozo de fila sin línea (se repite hacia abajo)
#   fila-linea   → la línea que cierra cada fila
#   abajo        → «Próximos torneos» y las patas
# Así la app pinta las filas que hagan falta, a la altura que haga falta, sin deformar nada.
from PIL import Image
import sys
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA'); W, H = im.size
TOP_END = 523          # línea de arriba de la tabla (517) + 6
BLANK = (530, 570)     # entre la primera línea (517) y la segunda (583)
LINE = (575, 593)      # la línea 583–587 con su margen
FOOT = 1064            # última línea (1054–1058) + 6
S = 720 / W
def save(img, name):
    img = img.resize((720, max(1, round(img.height * S))), Image.LANCZOS)
    img.save(f'{out}/{name}.webp', 'WEBP', quality=84, method=6)
    print(name, img.size)
save(im.crop((0, 0, W, TOP_END)), 'pizarra-arriba')
save(im.crop((0, BLANK[0], W, BLANK[1])), 'pizarra-fila-vacia')
save(im.crop((0, LINE[0], W, LINE[1])), 'pizarra-fila-linea')
save(im.crop((0, FOOT, W, H)), 'pizarra-abajo')
