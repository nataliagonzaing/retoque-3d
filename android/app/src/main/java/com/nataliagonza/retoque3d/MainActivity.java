package com.nataliagonza.retoque3d;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Muestra el editor (los archivos web van adentro del APK) y lo conecta con los archivos del celular. */
public class MainActivity extends Activity {
    private static final String TAG = "Retoque3D";
    private static final String SITIO = "appassets.androidplatform.net"; // dirección interna, no sale a internet
    private static final int ARCHIVO = 1;
    private WebView web;
    private ValueCallback<Uri[]> eleccion;
    private volatile Uri recibido, abierto; // archivo que mandó otra app

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        if (estado == null) recibir(getIntent());
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.papel));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Puente(), "Nativo");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest p) {
                return archivo(p.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest p) {
                return !SITIO.equals(p.getUrl().getHost());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate(); // un modelo demasiado grande agotó la memoria: se vuelve a abrir con el último trabajo guardado
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> r, FileChooserParams p) {
                if (eleccion != null) eleccion.onReceiveValue(null);
                eleccion = r;
                String[] tipos = p.getAcceptTypes();
                boolean imagen = tipos != null && tipos.length > 0 && tipos[0].startsWith("image/"); // los STL y 3MF no tienen un tipo que Android reconozca
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType(imagen ? "image/*" : "*/*"), ARCHIVO);
                } catch (ActivityNotFoundException e) {
                    eleccion = null;
                    return false;
                }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("https://" + SITIO + "/index.html");
    }

    private void recibir(Intent i) {
        if (i == null) return;
        Uri u = Intent.ACTION_SEND.equals(i.getAction()) ? (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM)
                : Intent.ACTION_VIEW.equals(i.getAction()) ? i.getData() : null;
        if (u != null && "content".equals(u.getScheme())) recibido = u;
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        recibir(i);
        if (recibido != null) web.evaluateJavascript("window.abrirExterno&&abrirExterno()", null);
    }

    private static String tipo(String ruta) {
        return ruta.endsWith(".html") ? "text/html" : ruta.endsWith(".js") ? "text/javascript"
                : ruta.endsWith(".woff2") ? "font/woff2" : ruta.endsWith(".woff") ? "font/woff" : "application/octet-stream";
    }

    private WebResourceResponse archivo(Uri u) {
        String ruta = u.getPath();
        if (SITIO.equals(u.getHost()) && ruta != null && !ruta.contains("..")) {
            try {
                if (ruta.equals("/_abierto")) {
                    InputStream d = abierto == null ? null : getContentResolver().openInputStream(abierto);
                    if (d != null) return new WebResourceResponse("application/octet-stream", null, d);
                } else {
                    String t = tipo(ruta);
                    return new WebResourceResponse(t, t.startsWith("text/") ? "utf-8" : null, getAssets().open("www" + ruta));
                }
            } catch (IOException | RuntimeException e) {
                Log.w(TAG, "No pude abrir " + ruta, e);
            }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "No encontrado", null, new ByteArrayInputStream(new byte[0]));
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent datos) {
        super.onActivityResult(pedido, resultado, datos);
        if (pedido != ARCHIVO || eleccion == null) return;
        eleccion.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultado, datos));
        eleccion = null;
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.atras?atras():false", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }

    /** Lo que la página puede pedirle a Android */
    private class Puente {
        private Uri destino;
        private OutputStream salida;

        /** Nombre del archivo que mandó otra app, o vacío si no hay ninguno. El contenido se lee en /_abierto */
        @JavascriptInterface
        public String pendiente() {
            Uri u = recibido;
            recibido = null;
            if (u == null) return "";
            abierto = u;
            try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
            } catch (RuntimeException e) {
                Log.w(TAG, "Sin nombre", e);
            }
            return "Pieza";
        }

        @JavascriptInterface
        public synchronized boolean guardarInicio(String nombre) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, nombre.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-"));
            v.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
            try {
                destino = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                salida = destino == null ? null : getContentResolver().openOutputStream(destino);
                return salida != null;
            } catch (IOException | RuntimeException e) {
                return descartar(e);
            }
        }

        @JavascriptInterface
        public synchronized boolean guardarParte(String base64) {
            try {
                salida.write(Base64.decode(base64, Base64.NO_WRAP));
                return true;
            } catch (IOException | RuntimeException e) {
                return descartar(e);
            }
        }

        @JavascriptInterface
        public synchronized boolean guardarFin(boolean compartir) {
            try {
                salida.close();
                salida = null;
            } catch (IOException | RuntimeException e) {
                return descartar(e);
            }
            if (compartir) {
                Intent i = new Intent(Intent.ACTION_SEND).setType("application/octet-stream")
                        .putExtra(Intent.EXTRA_STREAM, destino).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(i, "Compartir la pieza")));
            }
            return true;
        }

        private boolean descartar(Exception e) {
            Log.w(TAG, "No se pudo guardar", e);
            try {
                if (salida != null) salida.close();
            } catch (IOException x) {
                Log.w(TAG, "Al cerrar", x);
            }
            salida = null;
            if (destino != null) getContentResolver().delete(destino, null, null);
            destino = null;
            return false;
        }
    }
}
