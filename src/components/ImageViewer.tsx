import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModal,
  IonToolbar,
} from '@ionic/react';
import { closeOutline } from 'ionicons/icons';

interface Props {
  image: { url: string; alt: string } | null;
  onClose: () => void;
}

/** Visor de imagen a pantalla completa. */
export function ImageViewer({ image, onClose }: Props) {
  return (
    <IonModal isOpen={image !== null} onDidDismiss={onClose} className="image-viewer">
      <IonHeader>
        <IonToolbar className="viewer-bar">
          <IonButtons slot="end">
            <IonButton onClick={onClose} aria-label="Cerrar">
              <IonIcon slot="icon-only" icon={closeOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="image-viewer__content">
        {image && <img src={image.url} alt={image.alt} className="image-viewer__img" />}
      </IonContent>
    </IonModal>
  );
}
