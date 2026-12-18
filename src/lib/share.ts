import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import { isNative } from './platform';

export async function copyText(text: string): Promise<void> {
  if (isNative) {
    await Clipboard.write({ string: text });
    return;
  }
  if (window.isSecureContext && 'clipboard' in navigator) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Fuera de HTTPS (p. ej. http://192.168.x.x) no hay API de portapapeles.
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('No se pudo copiar');
}

/** Abre el menú de compartir del sistema; devuelve false si no está disponible. */
export async function shareText(title: string, text: string): Promise<boolean> {
  try {
    if (isNative) {
      await Share.share({ title, text, dialogTitle: title });
      return true;
    }
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, text });
      return true;
    }
  } catch (error) {
    // El usuario canceló el diálogo: no es un error.
    if (error instanceof Error && /cancel|abort/i.test(error.message + error.name)) return true;
    throw error;
  }
  return false;
}
