package uy.corrertinta.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;

/**
 * Guarda la imagen en la galería (Imágenes/Correr tinta), sin pedir ningún permiso.
 * Llega en partes porque una imagen grande no conviene pasarla de una sola vez.
 * Necesita Android 10 o más nuevo; en los anteriores la app usa el menú Compartir.
 */
@CapacitorPlugin(name = "Galeria")
public class GaleriaPlugin extends Plugin {

    private Uri destino = null;
    private OutputStream salida = null;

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
