"""Abre los 3MF en Bambu Studio de verdad (en una pantalla virtual), los guarda y mira qué quedó de la pintura."""
import json, os, re, shutil, subprocess, sys, time, zipfile, glob, collections

APP, *archivos = sys.argv[1:]
CASA = os.path.expanduser("~/.config/BambuStudio")
corre = lambda *a, **k: subprocess.run(a, capture_output=True, text=True, **k)


def preparar():
    shutil.rmtree(CASA, ignore_errors=True)
    os.makedirs(CASA)
    json.dump({"app": {"severity_level": "debug", "log_severity_level": "debug", "language": "en_US", "region": "North America", "user_mode": "advanced", "check_stable_update_only": "true", "sync_user_preset": "false", "show_splash_screen": "false", "show_daily_tips": "false", "show_hints": "false", "single_instance": "false", "no_warn_when_modified_gcodes": "true"},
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
    print(f"\n######## {os.path.basename(a)}\nANTES  ", json.dumps(mirar(copia), ensure_ascii=False))
    p = subprocess.Popen([APP, copia], stdout=open("/tmp/salida.txt", "w"), stderr=subprocess.STDOUT)
    vistas, principal, estable = [], None, 0
    for s in range(80):
        time.sleep(2)
        v = ventanas()
        for x in v:
            if x[1:] not in vistas:
                vistas.append(x[1:])
                print(f"   {2*s:>3} s ventana: {x[1]!r} {x[2]}", flush=True)
        if p.poll() is not None:
            print("   se cerró con", p.returncode, open("/tmp/salida.txt").read()[-800:])
            break
        chicas = [x for x in v if x[1] and "BambuStudio" not in x[1] and int(x[2].split("x")[0] or 0) > 150]
        principal = next((x for x in v if "BambuStudio" in x[1] and int(x[2].split("x")[0]) > 700), principal)
        if principal and s > 12:
            for x in v:
                if x[0] != principal[0] and re.search(r"Load 3mf|Cargar|Info|Warning|Tips|Customized|Modified|Notice", x[1]):
                    print("   acepto el cartel", x[1])
                    corre("xdotool", "windowactivate", "--sync", x[0], "key", "Return")
            estable += 1
            if estable > 12:
                break
    if principal and p.poll() is None:
        corre("import", "-window", "root", f"capturas/{os.path.basename(a)}.png")
        corre("xdotool", "windowactivate", "--sync", principal[0])
        corre("xdotool", "key", "--clearmodifiers", "ctrl+s")
        for _ in range(20):
            time.sleep(1)
            if os.stat(copia).st_mtime_ns != antes:
                break
        time.sleep(2)
        print("DESPUÉS", "guardado" if os.stat(copia).st_mtime_ns != antes else "SIN GUARDAR", json.dumps(mirar(copia), ensure_ascii=False))
        print("   ventanas al final:", [x[1:] for x in ventanas()])
    p.kill()
    corre("pkill", "-f", "bambu-studio")
    log = "".join(open(f, errors="replace").read() for f in sorted(glob.glob(CASA + "/log/*.log*")))
    for l in [l for l in log.splitlines() if re.search(r"load_external_preset|preset exists|num_filaments|invalid config|Invalid|update_extruder_count|external preset|load project config|is_bbs_3mf|exception", l, re.I)][:24]:
        print("   log:", l[-230:])
    shutil.copy(copia, "guardados/" + os.path.basename(a))
    time.sleep(2)
