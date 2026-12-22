// Lo ejecuta Capacitor solo, al sincronizar. Le avisa a Android que esta app recibe imágenes de otras.
const fs = require('fs'), path = require('path');
const p = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(p)) {
  let s = fs.readFileSync(p, 'utf8');
  if (!s.includes('android.intent.action.SEND')) {
    const filtro = a => `
            <intent-filter>
                <action android:name="android.intent.action.${a}" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
            </intent-filter>`;
    if (!s.includes('</activity>')) throw new Error('No se encontró la actividad en el manifiesto');
    s = s.replace('</activity>', filtro('SEND') + filtro('EDIT') + '\n        </activity>');
    fs.writeFileSync(p, s);
    console.log('Manifiesto: la app recibe imágenes con Compartir y Editar');
  }
}
