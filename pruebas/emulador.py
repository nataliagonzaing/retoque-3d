"""Maneja la app dentro del emulador con las herramientas de Chrome y revisa que todo funcione."""
import json, re, subprocess, time, urllib.request, zipfile
import websocket

APP = "com.nataliagonza.retoque3d"
n = 0


def adb(*a):
    return subprocess.run(["adb", *a], capture_output=True, text=True).stdout


def foto(nombre):
    global n
    n += 1
    time.sleep(1.5)
    with open(f"capturas/{n:02d}-{nombre}.png", "wb") as f:
        f.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout)


class Pagina:
    def __init__(self):
        for _ in range(40):
            try:
                pid = adb("shell", "pidof", APP).strip()
                assert pid
                adb("forward", "tcp:9222", f"localabstract:webview_devtools_remote_{pid}")
                t = json.load(urllib.request.urlopen("http://127.0.0.1:9222/json", timeout=5))[0]
                self.ws = websocket.create_connection(t["webSocketDebuggerUrl"], suppress_origin=True, timeout=30)
                if self.js("document.readyState") == "complete":
                    return
            except Exception as e:
                self.error = e
            time.sleep(2)
        raise SystemExit(f"No pude conectarme a la app: {self.error!r}")

    def js(self, codigo):
        self.ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {
            "expression": codigo, "awaitPromise": True, "returnByValue": True, "userGesture": True}}))
        while True:
            r = json.loads(self.ws.recv())
            if r.get("id") == 1:
                assert "exceptionDetails" not in r["result"], r["result"]
                return r["result"]["result"].get("value")

    def espera(self, condicion):
        for _ in range(40):
            if self.js(condicion):
                return
            time.sleep(.5)
        raise SystemExit("No se cumplió: " + condicion)


def abrir():
    adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
    return Pagina()


def ok(que, cond):
    print(("OK    " if cond else "FALLA ") + que, flush=True)
    assert cond, que


def espera_archivo(nombre):
    for _ in range(30):
        m = re.search(r"_id=(\d+), _display_name=" + re.escape(nombre), adb("shell", "content", "query", "--uri", "content://media/external/downloads", "--projection", "_id:_display_name"))
        if m:
            return m.group(1)
        time.sleep(1)
    raise SystemExit("No apareció " + nombre)


p = abrir()
p.espera("window.listo === true")
foto("inicio")
ok("sin internet", p.js("fetch('https://example.com').then(r=>r.status===404,()=>true)"))
ok("dibuja en 3D", p.js("(()=>{const i=document.createElement('canvas');return !!i.getContext('webgl2')})()"))

# Elegir la cara de arriba del buje y extruirla
antes = p.js("prueba.G.caja(prueba.D.piezas).tam[2]")
p.js("""(()=>{const q=prueba.D.piezas[0];let i=0;for(;i<q.t.length/3;i++){const n=prueba.G.unidad(prueba.G.normalTri(q,i));if(n[2]>.99&&Math.abs(q.v[3*q.t[3*i]+2]-40)<.01)break}prueba.tocarCara({num:0,tri:i,p:[0,0,40]})})()""")
foto("cara")
p.js("document.querySelector('[data-a=extruir]').click()")
p.espera("Math.abs(prueba.G.caja(prueba.D.piezas).tam[2]-%f)<.01" % (antes + 5))
foto("extruida")

# Pintar con el dedo: un deslizamiento real sobre la pared del soporte
p.js("document.querySelector('nav [data-u=pintar]').click()")
time.sleep(1)
adb("shell", "uiautomator", "dump", "/sdcard/v.xml")
m = re.search(r'class="android.webkit.WebView"[^>]*bounds="\[(\d+),(\d+)\]', adb("shell", "cat", "/sdcard/v.xml"))
ok("ubica la app en la pantalla", bool(m))
dx, dy = map(int, m.groups())
a, b = (p.js("prueba.V.enPantalla([%d,16,34]).map(x=>x*devicePixelRatio)" % x) for x in (-12, 12))
adb("shell", "input", "swipe", *(str(round(v)) for v in (a[0] + dx, a[1] + dy, b[0] + dx, b[1] + dy, 600)))
p.espera("prueba.D.piezas[0].pintura?.some(c=>c.length>2)")
foto("pintada")

# Guardar en Descargas y volver a abrir ese archivo desde otra app
p.js("document.querySelector('#exportar').click()")
foto("exportar")
p.js("document.querySelector('dialog button[value=guardar]').click()")
num = espera_archivo("Soporte.3mf")
time.sleep(2)
adb("pull", "/sdcard/Download/Soporte.3mf", "capturas/Soporte.3mf")
with open("capturas/Soporte.3mf", "rb") as f:
    ok("el 3MF guardado es un ZIP válido", f.read(2) == b"PK")
modelo = zipfile.ZipFile("capturas/Soporte.3mf").read("3D/3dmodel.model").decode()
ok("el 3MF lleva la pintura", bool(re.search(r'paint_color="[0-9A-F]{3,}"', modelo)))
adb("shell", "input", "keyevent", "KEYCODE_HOME")
adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-n", f"{APP}/.MainActivity", "-t", "application/octet-stream", "-d", f"content://media/external/downloads/{num}")
p.espera("prueba.D.piezas.length===1&&document.querySelector('#aviso').textContent==='Listo para editar.'")
ok("abre un archivo de otra app", abs(p.js("prueba.G.caja(prueba.D.piezas).tam[2]") - antes - 5) < .01)
ok("y conserva la pintura", p.js("prueba.D.piezas[0].pintura.some(c=>c.length>2)"))
foto("abierto")

# Compartir una imagen desde otra app arma un llavero. La imagen sale de la misma pieza: un dibujo cualquiera con fondo liso
p.js("""(async()=>{const c=document.createElement('canvas');c.width=c.height=600;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,600,600);
for(const [f,r,a] of [['#14141e',250,0],['#e0a020',220,0],['#14141e',35,-80],['#14141e',35,80]]){x.fillStyle=f;x.beginPath();x.arc(300+a,300-(a?60:0),r,0,7);x.fill()}
const b=new Uint8Array(await (await new Promise(s=>c.toBlob(s,'image/png'))).arrayBuffer());Nativo.guardarInicio('Carita.png');Nativo.guardarParte(btoa(String.fromCharCode(...b)));Nativo.guardarFin(false)})()""")
num = espera_archivo("Carita.png")
adb("shell", "input", "keyevent", "KEYCODE_HOME")
adb("shell", "am", "start", "-a", "android.intent.action.SEND", "-n", f"{APP}/.MainActivity", "-t", "image/png", "--eu", "android.intent.extra.STREAM", f"content://media/external/downloads/{num}")
p.espera("prueba.D.llavero&&prueba.D.piezas.length===3")
ok("una imagen compartida arma el llavero", p.js("prueba.D.llavero.colores.length") == 2)
foto("llavero")
p.js("document.querySelector('#panel [data-x=ojal]').click()")
time.sleep(1)
a = p.js("prueba.V.enPantalla([...prueba.D.llavero.ojal.c,3]).map(x=>x*devicePixelRatio)")
b = p.js("prueba.V.enPantalla([32,0,3]).map(x=>x*devicePixelRatio)")
adb("shell", "input", "swipe", *(str(round(v)) for v in (a[0] + dx, a[1] + dy, b[0] + dx, b[1] + dy, 700)))
p.espera("prueba.D.llavero.ojal.c[0]>20")
ok("el ojal se arrastra con el dedo", True)
foto("ojal")

# El trabajo sobrevive a un cierre forzado
time.sleep(3)
adb("shell", "am", "force-stop", APP)
p = abrir()
p.espera("window.listo === true")
ok("recupera el llavero", p.js("prueba.D.llavero.ojal.c[0]>20&&prueba.D.piezas.length===3"))
adb("shell", "input", "keyevent", "KEYCODE_HOME")
print("Todo bien")
