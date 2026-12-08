import { useEffect, useRef, useState } from "react";
import {
  IonButton,
  IonContent,
  IonItem,
  IonLabel,
  IonList,
  IonToast,
  IonToggle,
} from "@ionic/react";
import { Capacitor } from "@capacitor/core";
import Header from "../../components/Header";
import {
  loadPrayerNotificationPreferences,
  syncPrayerNotifications,
} from "../../../utils/prayerNotifications";

type Preferences = Awaited<ReturnType<typeof loadPrayerNotificationPreferences>>;

export default function Hatirlaticilar() {
  const platform = Capacitor.getPlatform();
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const saveInProgress = useRef(false);

  useEffect(() => {
    if (platform === "web") return;
    let active = true;

    void loadPrayerNotificationPreferences().then((stored) => {
      if (active) setPreferences(stored);
    }).catch(() => {
      if (active) setMessage("Hatırlatıcılar okunamadı.");
    });
    return () => { active = false; };
  }, [platform]);

  const save = async () => {
    if (!preferences || saveInProgress.current) return;
    saveInProgress.current = true;
    setSaving(true);
    try {
      const enabled = preferences.some(({ checked }) => checked);
      await syncPrayerNotifications(preferences);
      setMessage(enabled ? "Bildirimler planlandı." : "Namaz vakti bildirimleri kapatıldı.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Bildirimler kaydedilemedi. Lütfen tekrar deneyin.");
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  return (
    <>
      <Header pageTitle="Hatırlatıcılar" />
      <IonContent className="ion-padding bg-white bg-color-white">
        {platform === "web" ? (
          <p>Namaz vakti bildirimleri mobil uygulamada kullanılabilir.</p>
        ) : preferences ? (
          <>
            <IonList lines="none">
              <IonItem>
                <IonLabel>Tümü</IonLabel>
                <IonToggle
                  aria-label="Tümü"
                  slot="end"
                  disabled={saving}
                  checked={preferences.every(({ checked }) => checked)}
                  onIonChange={({ detail }) => setPreferences((current) =>
                    current?.map((entry) => ({ ...entry, checked: detail.checked })) ?? null)}
                />
              </IonItem>
              {preferences.map(({ title, checked }) => (
                <IonItem key={title}>
                  <IonLabel>{title}</IonLabel>
                  <IonToggle
                    aria-label={title}
                    slot="end"
                    disabled={saving}
                    checked={checked}
                    onIonChange={({ detail }) => setPreferences((current) =>
                      current?.map((entry) =>
                        entry.title === title ? { ...entry, checked: detail.checked } : entry) ?? null)}
                  />
                </IonItem>
              ))}
            </IonList>
            <div className="ion-margin-top">
              <IonButton onClick={save} disabled={saving}>Kaydet</IonButton>
            </div>
          </>
        ) : (
          <p>Yükleniyor...</p>
        )}
      </IonContent>
      <IonToast
        isOpen={Boolean(message)}
        message={message}
        duration={4000}
        onDidDismiss={() => setMessage("")}
      />
    </>
  );
}
