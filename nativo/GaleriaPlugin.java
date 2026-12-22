package uy.corrertinta.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.InputStream;
import java.io.OutputStream;

/**
 * 1) Recibe la imagen que otra app manda con Compartir o Editar.
 * 2) Guarda la imagen en la galería (Imágenes/Correr tinta), sin pedir ningún permiso.
 * En los dos casos va en partes, porque una imagen grande no conviene pasarla de una sola vez.
 * Guardar en la galería necesita Android 10 o más nuevo; en los anteriores la app usa el menú Compartir.
 */
@CapacitorPlugin(name = "Galeria")
public class GaleriaPlugin extends Plugin {

    private Uri destino = null;
    private OutputStream salida = null;

    private static final int PARTE = 900000;   // múltiplo de 3, para que cada parte en base64 quede completa
    private Uri recibida = null;
    private InputStream entrada = null;

    @Override
    public void load() {
        // La app se abrió desde el menú Compartir
        if (getActivity() != null) anotar(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        // La app ya estaba abierta y llega otra imagen
        if (anotar(intent)) notifyListeners("recibida", new JSObject());
    }

    private boolean anotar(Intent it) {
        if (it == null) return false;
        // Al volver desde "apps recientes" Android repite el pedido viejo: no es una imagen nueva
        if ((it.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        Uri u = null;
        if (Intent.ACTION_SEND.equals(it.getAction())) {
            if (Build.VERSION.SDK_INT >= 33) u = it.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            else u = it.getParcelableExtra(Intent.EXTRA_STREAM);
        } else if (Intent.ACTION_EDIT.equals(it.getAction())) {
            u = it.getData();
        }
        if (u == null) return false;
        it.setAction(Intent.ACTION_MAIN);
        recibida = u;
        return true;
    }

    /** Abre la imagen recibida, si hay una, y devuelve su nombre. */
    @PluginMethod
    public void tomar(PluginCall call) {
        JSObject r = new JSObject();
        Uri u = recibida;
        recibida = null;
        if (u == null) {
            call.resolve(r);
            return;
        }
        try {
            if (entrada != null) entrada.close();
            entrada = getContext().getContentResolver().openInputStream(u);
            if (entrada == null) throw new Exception("la otra app no la entregó");
            r.put("nombre", nombreDe(u));
            call.resolve(r);
        } catch (Throwable t) {
            entrada = null;
            call.reject("No se pudo leer la imagen: " + t.getMessage());
        }
    }

    /** Siguiente parte de la imagen. Vacía cuando ya no queda nada. */
    @PluginMethod
    public void leer(PluginCall call) {
        try {
            if (entrada == null) throw new Exception("no hay una imagen abierta");
            byte[] b = new byte[PARTE];
            int n = 0;
            while (n < PARTE) {
                int k = entrada.read(b, n, PARTE - n);
                if (k < 0) break;
                n += k;
            }
            if (n == 0) {
                entrada.close();
                entrada = null;
            }
            JSObject r = new JSObject();
            r.put("base64", Base64.encodeToString(b, 0, n, Base64.NO_WRAP));
            call.resolve(r);
        } catch (Throwable t) {
            entrada = null;
            call.reject("No se pudo leer la imagen: " + t.getMessage());
        }
    }

    private String nombreDe(Uri u) {
        String nombre = "imagen";
        try {
            Cursor c = getContext().getContentResolver().query(u, null, null, null, null);
            if (c != null) {
                try {
                    int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (i >= 0 && c.moveToFirst() && c.getString(i) != null) nombre = c.getString(i);
                } finally {
                    c.close();
                }
            }
        } catch (Throwable t) {
            // queda el nombre genérico
        }
        return nombre;
    }

    @PluginMethod
    public void abrir(PluginCall call) {
        if (Build.VERSION.SDK_INT < 29) {
            call.reject("Hace falta Android 10 o más nuevo.");
            return;
        }
        descartar();
        try {
            ContentValues v = new ContentValues();
            v.put("_display_name", call.getString("nombre", "imagen.png"));
            v.put("mime_type", call.getString("mime", "image/png"));
            v.put("relative_path", "Pictures/Correr tinta");
            v.put("is_pending", Integer.valueOf(1));
            ContentResolver cr = getContext().getContentResolver();
            destino = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (destino == null) throw new Exception("la galería no respondió");
            salida = cr.openOutputStream(destino);
            if (salida == null) throw new Exception("no se pudo escribir");
            call.resolve();
        } catch (Throwable t) {
            descartar();
            call.reject("No se pudo crear la imagen: " + t.getMessage());
        }
    }

    @PluginMethod
    public void parte(PluginCall call) {
        try {
            if (salida == null) throw new Exception("no hay una imagen abierta");
            salida.write(Base64.decode(call.getString("base64", ""), Base64.DEFAULT));
            call.resolve();
        } catch (Throwable t) {
            descartar();
            call.reject("No se pudo guardar: " + t.getMessage());
        }
    }

    @PluginMethod
    public void cerrar(PluginCall call) {
        try {
            if (salida == null) throw new Exception("no hay una imagen abierta");
            salida.close();
            salida = null;
            ContentValues v = new ContentValues();
            v.put("is_pending", Integer.valueOf(0));
            getContext().getContentResolver().update(destino, v, null, null);
            JSObject r = new JSObject();
            r.put("uri", destino.toString());
            destino = null;
            call.resolve(r);
        } catch (Throwable t) {
            descartar();
            call.reject("No se pudo terminar de guardar: " + t.getMessage());
        }
    }

    /** Si algo falla a mitad de camino, no deja una imagen rota en la galería. */
    private void descartar() {
        try { if (salida != null) salida.close(); } catch (Throwable t) { /* nada */ }
        try { if (destino != null) getContext().getContentResolver().delete(destino, null, null); } catch (Throwable t) { /* nada */ }
        salida = null;
        destino = null;
    }
}
