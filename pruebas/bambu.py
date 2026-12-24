"""Abre los 3MF en Bambu Studio de verdad (en una pantalla virtual), los guarda y mira qué quedó de la pintura."""
import json, os, re, shutil, subprocess, sys, time, zipfile, glob, collections

APP, *archivos = sys.argv[1:]
CASA = os.path.expanduser("~/.config/BambuStudio")
corre = lambda *a, **k: subprocess.run(a, capture_output=True, text=True, **k)


def preparar():
    shutil.rmtree(CASA, ignore_errors=True)
    os.makedirs(CASA)
    json.dump({"app": {"severity_level": "debug", "language": "en_US", "region": "North America", "user_mode": "advanced", "check_stable_update_only": "true", "sync_user_preset": "false", "show_splash_screen": "false", "show_daily_tips": "false", "show_hints": "false", "single_instance": "false", "no_warn_when_modified_gcodes": "true", "tls_cert_store_accepted": "yes", "tls_accepted_cert_store_location": "/etc/ssl/certs/ca-certificates.crt"},
               "firstguide": {"finish": "1", "privacyuse": "false"},
               "models": [{"vendor": "BBL", "model": "Bambu Lab A1", "nozzle_diameter": "\"0.4\""}],
               "filaments": ["Bambu PLA Basic @BBL A1", "Generic PLA @BBL A1"],
               "presets": {"machine": "Bambu Lab A1 0.4 nozzle", "process": "0.20mm Standard @BBL A1", "filament": "Bambu PLA Basic @BBL A1", "filaments": ["Bambu PLA Basic @BBL A1"], "filament_colors": "#00AE42"}}, open(CASA + "/BambuStudio.conf", "w"), indent=1)


def ventanas():
    r = []
    for i in corre("xdotool", "search", "--onlyvisible", "--name", ".").stdout.split():
        n = corre("xdotool", "getwindowname", i).stdout.strip()
        g = corre("xdotool", "getwindowgeometry", i).stdout.split("Geometry:")[-1].strip()
        r.append((i, n, g))
    return r


def leer(nombre):
    f = f"capturas/{nombre}.png"
    corre("import", "-window", "root", f)
    corre("convert", f, "-resize", "200%", "/tmp/g.png")
    return " | ".join(l.strip() for l in corre("tesseract", "/tmp/g.png", "stdout", "--psm", "11").stdout.splitlines() if len(l.strip()) > 2)


def colores(modelo):
    c = collections.Counter(re.findall(r'paint_color="([0-9A-F]+)"', modelo))
    return sum(c.values()), sorted({x for x in c if len(x) <= 2}), sum(v for x, v in c.items() if len(x) > 2)


def mirar(ruta):
    z = zipfile.ZipFile(ruta)
    m = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".model"))
    r = {"hecho por": re.findall(r'name="Application">([^<]*)', m)[:1], "triángulos pintados, códigos enteros, partidos": colores(m)}
    if "Metadata/project_settings.config" in z.namelist():
        c = json.loads(z.read("Metadata/project_settings.config"))
        for k in ("printer_settings_id", "print_settings_id", "filament_settings_id", "filament_colour", "curr_bed_type", "different_settings_to_system", "layer_height", "nozzle_temperature", "textured_plate_temp", "outer_wall_speed", "flush_volumes_matrix", "enable_prime_tower"):
            r[k] = c.get(k)
    if "Metadata/model_settings.config" in z.namelist():
        r["filamento por pieza"] = re.findall(r'key="extruder" value="(\d+)"', z.read("Metadata/model_settings.config").decode())
    return r


def laminado(desde):  # el G-code que Bambu Studio deja en la carpeta temporal
    r = [os.path.join(d, f) for d, _, l in os.walk("/tmp") for f in l if f.endswith(".gcode") and "squashfs" not in d]
    r = [f for f in r if os.stat(f).st_mtime > desde and os.stat(f).st_size > 20000]
    return max(r, key=lambda f: os.stat(f).st_mtime) if r else None


def recorridos(ruta):  # (altura, filamento, x, y, largo) con el centro de la cama en 0,0
    t, x, y, z, r, dentro, tipo = 0, 0, 0, 0, [], False, ''
    for l in open(ruta, errors="replace"):
        if l.startswith("; FEATURE:"):
            tipo = l[10:].strip()
            dentro = not re.search("tower|Custom|Brim|Skirt|Support", l)
        m = re.match(r"\s*T(\d)\s*(;|$)", l)
        if m:
            t = int(m.group(1))
        if not re.match(r"G[0123] ", l):
            continue
        v = {q[0]: float(q[1:]) for q in l.split(";")[0].split()[1:] if re.fullmatch(r"[XYZEIJ]-?[\d.]+", q)}
        nx, ny, z = v.get("X", x), v.get("Y", y), v.get("Z", z)
        if v.get("E", 0) > 0 and dentro and (nx, ny) != (x, y):
            r.append((round(z, 2), t + 1, (x + nx) / 2 - 128, (y + ny) / 2 - 128, ((nx - x) ** 2 + (ny - y) ** 2) ** .5, tipo))
        x, y = nx, ny
    return r


def clic_laminar(donde=.5):  # el botón es la franja verde de arriba a la derecha
    from PIL import Image
    corre("import", "-window", "root", "capturas/boton.png")
    im = Image.open("capturas/boton.png").convert("RGB")
    w, h = im.size
    px = im.load()
    verde = lambda q: q[1] > 130 and q[0] < 90 and q[2] < 130 and q[1] - q[0] > 70
    filas = {y: [x for x in range(w // 2, w) if verde(px[x, y])] for y in range(0, h // 2)}
    filas = {y: l for y, l in filas.items() if len(l) > 50}
    if not filas:
        tonos = collections.Counter(px[x, y] for y in range(0, h // 2, 2) for x in range(w // 2, w, 2) if px[x, y][1] > px[x, y][0] + 40)
        return print("   no encuentro el botón verde; tonos:", tonos.most_common(5), im.size)
    y = min(filas) + 8
    l = filas.get(y) or filas[min(filas)]
    x = int(l[0] + (l[-1] - l[0]) * donde)
    print("   laminar: clic en", x, y, "botón de", l[0], "a", l[-1])
    corre("xdotool", "mousemove", str(x), str(y))
    time.sleep(.5)
    corre("xdotool", "mousedown", "1")
    time.sleep(.15)
    corre("xdotool", "mouseup", "1")


def cuenta(l):
    c = collections.Counter()
    for q in l:
        c[q[1]] += q[4]
    s = sum(c.values()) or 1
    return {f"filamento {k}": f"{100 * v / s:.0f} %" for k, v in c.most_common()}


def comparar(nombre, r):
    alto = max(q[0] for q in r)
    if nombre == "soporte":
        r = [q for q in r if abs(q[2]) < 32.2 and abs(q[3]) < 22.2]  # sin las purgas, que caen fuera de la pieza
        borde = lambda q: abs(q[2]) > 31.4 or abs(q[3]) > 21.4
        for f in (1, 2, 3, 4):
            c, w, m = collections.Counter(), collections.Counter(), []
            for q in r:
                if q[0] < 39 and borde(q) and q[1] == f:
                    c[(q[5], int(q[0] // 4) * 4)] += q[4]
                    w[(round(abs(q[2]), 1) if abs(q[2]) > 31.4 else 'y', round(abs(q[3]), 1) if abs(q[3]) > 21.4 else 'x')] += q[4]
                    m.append(q)
            print("   ??", f, {k: round(v) for k, v in sorted(c.items())}, "||", {k: round(v) for k, v in w.most_common(8)}, m[:2], m[len(m) // 2:][:2])
        aro = lambda q: 12.3 < (q[2] ** 2 + (q[3] + 4) ** 2) ** .5 < 13.1
        return {"arriba de todo (amarillo, 4)": cuenta([q for q in r if q[0] > alto - .05]), "aro (negro, 2)": cuenta([q for q in r if 6.5 < q[0] < 11.9 and aro(q)]),
                "contorno (rojo, 3)": cuenta([q for q in r if q[0] < 39 and borde(q)]), "círculo del pincel (blanco, 1)": cuenta([q for q in r if q[0] == 6.0 and ((q[2] - 20) ** 2 + (q[3] - 8) ** 2) ** .5 < 4]),
                "alrededor del círculo (rojo, 3)": cuenta([q for q in r if q[0] == 6.0 and 5.8 < ((q[2] - 20) ** 2 + (q[3] - 8) ** 2) ** .5 < 8 and q[2] < 29])}
    if nombre in ("nuevo", "viejo"):
        d = lambda q: ((q[2] - 2) ** 2 + (q[3] - 1) ** 2) ** .5
        borde = lambda q: max(abs(q[2]), abs(q[3])) > 9.5
        return {"círculo del pincel (2)": cuenta([q for q in r if q[0] == alto and d(q) < 3.2]), "afuera del círculo (1)": cuenta([q for q in r if q[0] == alto and d(q) > 5 and not borde(q)]),
                "franja 3 a 5 mm (3)": cuenta([q for q in r if 3.3 < q[0] < 4.9 and borde(q)]), "contorno fuera de la franja (1)": cuenta([q for q in r if (q[0] < 2.7 or q[0] > 5.5) and borde(q)])}
    return cuenta(r)


for a in archivos:
    preparar()
    copia = "/tmp/" + os.path.basename(a)
    shutil.copy(a, copia)
    antes = os.stat(copia).st_mtime_ns
    print(f"\n######## {os.path.basename(a)}\nANTES  ", json.dumps(mirar(copia), ensure_ascii=False)[:260])
    p = subprocess.Popen([APP, copia], stdout=open("/tmp/salida.txt", "w"), stderr=subprocess.STDOUT)
    vistas, principal, estable = [], None, 0
    tocados, textos = 0, []
    for s in range(60):
        time.sleep(2)
        if p.poll() is not None:
            print("   se cerró con", p.returncode, open("/tmp/salida.txt").read()[-800:])
            break
        v = ventanas()
        for x in v:
            if x[1:] not in vistas:
                vistas.append(x[1:])
                print(f"   {2*s:>3} s ventana: {x[1]!r} {x[2]}", flush=True)
        tam = lambda x: [int(q) for q in x[2].split("x")]
        principal = next((x for x in v if tam(x)[0] > 900 and tam(x)[1] > 600), None)
        chicas = [x for x in v if x is not principal and tam(x)[0] > 250 and tam(x)[1] > 80 and x[1]]
        if chicas and s % 3 == 2 and tocados < 7:
            tocados += 1
            t = leer("cartel")[:420]
            if t not in textos:
                textos.append(t)
                print("   cartel:", chicas[-1][1:], "->", t, flush=True)
            corre("xdotool", "windowactivate", "--sync", chicas[-1][0])
            if "Load 3mf" in chicas[-1][1]:  # el botón OK de este cartel no responde al teclado
                corre("xdotool", "mousemove", "--window", chicas[-1][0], str(tam(chicas[-1])[0] - 78), str(tam(chicas[-1])[1] - 35), "click", "1")
            else:
                corre("xdotool", "key", "Escape" if "update" in chicas[-1][1] else "Return")
            estable = 0
        elif principal and not chicas:
            estable += 1
            if estable > 9:
                break
    if principal and p.poll() is None:
        print("   pantalla:", leer(os.path.basename(a))[:700])
        inicio = time.time() - 1
        corre("xdotool", "windowactivate", "--sync", principal[0])
        clic_laminar()
        g = None
        for i in range(60):
            time.sleep(2)
            if i in (10, 22):
                clic_laminar(.3 if i == 10 else .7)
            g = laminado(inicio)
            if g:
                time.sleep(4)
                break
        if not g:
            print("   NO LAMINÓ:", leer("laminar")[:700])
        else:
            texto = open(g, errors="replace").read()
            print("LAMINADO", {k: (re.search(rf"^; {k} = (.*)$", texto, re.M) or [0, "?"])[1][:110] for k in ("printer_settings_id", "print_settings_id", "filament_settings_id", "filament_colour", "curr_bed_type", "layer_height", "nozzle_temperature", "textured_plate_temp", "outer_wall_speed", "sparse_infill_density", "enable_prime_tower", "flush_volumes_matrix", "different_settings_to_system")})
            print("   primera cama", re.findall(r"^M1[49]0 S\d+", texto, re.M)[:3], "tiempo", re.findall(r"total estimated time: ([^\n]*)", texto)[:1], "cambios", len(re.findall(r"^T[0-3]\s*$", texto, re.M)))
            print("   gramos", re.findall(r"^; (?:total )?filament (?:weight|used|flush|cost)[^\n]*", texto, re.M)[:12], "purga", re.findall(r"flush_volumes_matrix = ([^\n]*)", texto)[:1])
            if "sello" in a:
                import base64, struct, zlib
                T = x = y = z = 0; an = .42; b = bytearray()
                for l in open(g, errors="replace"):
                    m = re.match(r"; LINE_WIDTH: ([\d.]+)", l); an = float(m.group(1)) if m else an
                    m = re.match(r"\s*T(\d)\s*(;|$)", l); T = int(m.group(1)) if m else T
                    if not re.match(r"G[0123] ", l): continue
                    v = {q[0]: float(q[1:]) for q in l.split(";")[0].split()[1:] if re.fullmatch(r"[XYZEIJ]-?[\d.]+", q)}
                    nx, ny, z = v.get("X", x), v.get("Y", y), v.get("Z", z)
                    if v.get("E", 0) > 0 and abs(z - 3.8) < .01 and max(abs(nx - 128), abs(ny - 128)) < 42 and max(abs(x - 128), abs(y - 128)) < 42:
                        pts = [(x, y), (nx, ny)]
                        if l[1] in "23" and l[2] == " ":
                            import math
                            cx, cy = x + v.get("I", 0), y + v.get("J", 0)
                            a0, a1 = math.atan2(y - cy, x - cx), math.atan2(ny - cy, nx - cx)
                            g_ = (a0 - a1 if l[1] == "2" else a1 - a0) % (2 * math.pi) or 2 * math.pi
                            R = math.hypot(x - cx, y - cy)
                            n = max(1, math.ceil(g_ * R / .8))
                            sg = -1 if l[1] == "2" else 1
                            pts = [(cx + R * math.cos(a0 + sg * g_ * k / n), cy + R * math.sin(a0 + sg * g_ * k / n)) for k in range(n + 1)]
                        for (px, py), (qx, qy) in zip(pts, pts[1:]):
                            if (px, py) != (qx, qy):
                                b += struct.pack("<4hHB", *(round((q - 128) * 500) for q in (px, py, qx, qy)), round(an * 1000), T)
                    x, y = nx, ny
                t = base64.b64encode(zlib.compress(bytes(b), 9)).decode(); print("CAPA", len(b) // 11, len(t))
                for i in range(0, len(t), 4000): print("CAPA:" + t[i:i + 4000])
            if "gato" in a:
                por = collections.defaultdict(list)
                for q in recorridos(g):
                    por[q[0]].append(q)
                print("   capas", {z: cuenta(l) for z, l in sorted(por.items()) if z > 2.9})
            for k, v in comparar(os.path.basename(a)[:-4], recorridos(g)).items() if isinstance(comparar(os.path.basename(a)[:-4], recorridos(g)), dict) else []:
                print("   >>", k, v)
    p.kill()
    corre("pkill", "-f", "bambu-studio")
    log = "".join(open(f, errors="replace").read() for f in sorted(glob.glob(CASA + "/log/*.log*")))
    for l in [l for l in log.splitlines() if re.search(r"load_external_preset|preset exists|num_filaments|invalid config|Invalid|update_extruder_count|external preset|load project config|is_bbs_3mf|exception", l, re.I)][:14]:
        print("   log:", l[-230:])
    time.sleep(2)
