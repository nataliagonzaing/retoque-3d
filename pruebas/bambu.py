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
                corre("xdotool", "key", "Return")
            estable = 0
        elif principal and not chicas:
            estable += 1
            if estable > 9:
                break
    if principal and p.poll() is None:
        print("   pantalla:", leer(os.path.basename(a))[:700])
        corre("xdotool", "windowactivate", "--sync", principal[0])
        corre("xdotool", "key", "--clearmodifiers", "ctrl+s")
        for _ in range(20):
            time.sleep(1)
            if os.stat(copia).st_mtime_ns != antes:
                break
        time.sleep(2)
        print("   tras guardar:", leer("guardar")[:300])
        print("DESPUÉS", "guardado" if os.stat(copia).st_mtime_ns != antes else "SIN GUARDAR", json.dumps(mirar(copia), ensure_ascii=False))
        print("   ventanas al final:", [x[1:] for x in ventanas()])
    p.kill()
    corre("pkill", "-f", "bambu-studio")
    log = "".join(open(f, errors="replace").read() for f in sorted(glob.glob(CASA + "/log/*.log*")))
    for l in [l for l in log.splitlines() if re.search(r"load_external_preset|preset exists|num_filaments|invalid config|Invalid|update_extruder_count|external preset|load project config|is_bbs_3mf|exception", l, re.I)][:14]:
        print("   log:", l[-230:])
    shutil.copy(copia, "guardados/" + os.path.basename(a))
    time.sleep(2)
