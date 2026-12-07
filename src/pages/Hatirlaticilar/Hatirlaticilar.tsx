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
import { App } from "@capacitor/app";
import { Capacitor, type PermissionState } from "@capacitor/core";
import { NativeSettings, AndroidSettings, IOSSettings } from "capacitor-native-settings";
import Header from "../../components/Header";
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
} from "../../../utils/functions";
import { canScheduleExactAlarms, openExactAlarmSettings } from "../../../utils/localNotifications";
import {
  loadPrayerNotificationPreferences,
  sendPrayerTestNotification,
  syncPrayerNotifications,
} from "../../../utils/prayerNotifications";

type Preferences = Awaited<ReturnType<typeof loadPrayerNotificationPreferences>>;

export default function Hatirlaticilar() {
  const platform = Capacitor.getPlatform();
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [permission, setPermission] = useState<PermissionState>();
  const [exact, setExact] = useState<boolean>();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const saveInProgress = useRef(false);

  useEffect(() => {
    if (platform === "web") return;
    let active = true;

    const refreshPermissions = async () => {
      const status = await getNotificationPermissionStatus();
      const exactAllowed = await canScheduleExactAlarms();
      if (active) {
        setPermission(status);
        setExact(exactAllowed);
      }
    };
    const reportError = (error: unknown) => {
      console.warn("Bildirim ayarları okunamadı:", error);
      if (active) setMessage("Bildirim ayarları okunamadı.");
    };

    void loadPrayerNotificationPreferences().then((stored) => {
      if (active) setPreferences(stored);
    }).catch(reportError);
    void refreshPermissions().catch(reportError);

    const listener = App.addListener("resume", () => {
      void refreshPermissions().catch(reportError);
    });
    return () => {
      active = false;
      void listener.then((handle) => handle.remove()).catch(console.warn);
    };
  }, [platform]);

  const allowNotifications = async () => {
    const current = await getNotificationPermissionStatus();
    const status = current === "granted" ? current : await requestNotificationPermission();
    setPermission(status);
    if (status !== "granted") throw new Error("Bildirim izni verilmedi.");
  };

  const openSettings = async () => {
    try {
      if (platform === "ios") {
        await NativeSettings.openIOS({ option: IOSSettings.App });
      } else {
        await NativeSettings.openAndroid({ option: AndroidSettings.AppNotification });
      }
    } catch {
      setMessage("Bildirim ayarları açılamadı.");
    }
  };

  const save = async () => {
    if (!preferences || saveInProgress.current) return;
    saveInProgress.current = true;
    setSaving(true);
    try {
      const enabled = preferences.some(({ checked }) => checked);
      if (enabled) await allowNotifications();
      await syncPrayerNotifications(preferences);
      setMessage(enabled ? "Bildirimler planlandı." : "Namaz vakti bildirimleri kapatıldı.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Bildirimler kaydedilemedi. Lütfen tekrar deneyin.");
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  const sendTest = async () => {
    try {
      await allowNotifications();
      await sendPrayerTestNotification();
      setMessage("Test bildirimi gönderildi.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Test bildirimi gönderilemedi.");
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
            {permission === "denied" && (
              <>
                <p>Bildirimlere izin vermek için telefon ayarlarını açın.</p>
                <IonButton onClick={openSettings}>Bildirim ayarları</IonButton>
              </>
            )}
            {exact === false && (
              <>
                <p>Tam zamanlı alarm izni kapalı. Bildirimler gecikebilir.</p>
                <IonButton onClick={() => {
                  void openExactAlarmSettings().catch(() => setMessage("Alarm ayarları açılamadı."));
                }}>
                  Alarm ayarları
                </IonButton>
              </>
            )}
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
              {permission === "granted" && (
                <IonButton onClick={sendTest} disabled={saving} fill="outline">
                  Test Bildirimi
                </IonButton>
              )}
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
