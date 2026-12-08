import { useEffect, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor, type PermissionState } from "@capacitor/core";
import { IonButton, IonContent, IonItem, IonLabel, IonList, IonToast } from "@ionic/react";
import Header from "../../components/Header";
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
} from "../../../utils/functions";
import {
  canScheduleExactAlarms,
  openAppNotificationSettings,
  openExactAlarmSettings,
  openNotificationPresentationSettings,
} from "../../../utils/localNotifications";
import { sendPrayerTestNotification } from "../../../utils/prayerNotifications";

export default function BildirimAyarlari() {
  const platform = Capacitor.getPlatform();
  const [permission, setPermission] = useState<PermissionState>();
  const [exact, setExact] = useState<boolean>();
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (platform === "web") return;
    let active = true;

    const refresh = async () => {
      const [permissionResult, exactResult] = await Promise.allSettled([
        getNotificationPermissionStatus(),
        canScheduleExactAlarms(),
      ]);
      if (!active) return;
      if (permissionResult.status === "fulfilled") setPermission(permissionResult.value);
      if (exactResult.status === "fulfilled") setExact(exactResult.value);
      if (permissionResult.status === "rejected" || exactResult.status === "rejected") {
        setMessage("Bildirim izinleri kontrol edilemedi.");
      }
    };

    void refresh();
    const listener = App.addListener("resume", refresh);
    return () => {
      active = false;
      void listener.then((handle) => handle.remove()).catch(console.warn);
    };
  }, [platform]);

  const run = async (action: () => Promise<void>, errorMessage: string) => {
    setWorking(true);
    try {
      await action();
    } catch {
      setMessage(errorMessage);
    } finally {
      setWorking(false);
    }
  };

  const canRequestPermission = permission === "prompt" || permission === "prompt-with-rationale";
  const editPermission = () => run(async () => {
    if (canRequestPermission) {
      const status = await requestNotificationPermission();
      setPermission(status);
      if (status !== "granted") setMessage("Bildirim izni verilmedi.");
      return;
    }
    await openAppNotificationSettings();
  }, "Bildirim ayarları açılamadı.");

  return (
    <>
      <Header pageTitle="Bildirim ayarları" />
      <IonContent className="ion-padding bg-white bg-color-white">
        {platform === "web" ? (
          <p>Bildirim ayarları mobil uygulamada kullanılabilir.</p>
        ) : (
          <>
            <IonList>
              <IonItem>
                <IonLabel>
                  Bildirim izni
                  {permission === "granted" && <p>İzin açık</p>}
                  {permission === "denied" && <p>İzin kapalı</p>}
                </IonLabel>
                <IonButton slot="end" size="small" fill="outline" disabled={working} onClick={editPermission}>
                  {canRequestPermission ? "İzin ver" : "Telefon ayarları"}
                </IonButton>
              </IonItem>
              {platform === "android" && (
                <>
                  <IonItem>
                    <IonLabel>
                      Namaz Vakitleri
                      <p>Üst bant, ezan sesi ve titreşim</p>
                    </IonLabel>
                    <IonButton
                      slot="end"
                      size="small"
                      fill="outline"
                      aria-label="Namaz vakti bildirim ayarları"
                      disabled={working}
                      onClick={() => run(() => openNotificationPresentationSettings("prayer"), "Bildirim ayarları açılamadı.")}
                    >
                      Düzenle
                    </IonButton>
                  </IonItem>
                  <IonItem>
                    <IonLabel>
                      Dini Günler
                      <p>Üst bant, ses ve titreşim</p>
                    </IonLabel>
                    <IonButton
                      slot="end"
                      size="small"
                      fill="outline"
                      aria-label="Dini gün bildirim ayarları"
                      disabled={working}
                      onClick={() => run(() => openNotificationPresentationSettings("religiousDay"), "Bildirim ayarları açılamadı.")}
                    >
                      Düzenle
                    </IonButton>
                  </IonItem>
                  {exact === false && (
                    <IonItem>
                      <IonLabel>
                        Tam zamanlı alarm
                        <p>İzin kapalı. Bildirimler gecikebilir.</p>
                      </IonLabel>
                      <IonButton
                        slot="end"
                        size="small"
                        fill="outline"
                        disabled={working}
                        onClick={() => run(openExactAlarmSettings, "Alarm ayarları açılamadı.")}
                      >
                        Alarm ayarları
                      </IonButton>
                    </IonItem>
                  )}
                </>
              )}
            </IonList>
            {permission === "granted" && (
              <IonButton
                size="small"
                fill="outline"
                className="ion-margin-top"
                disabled={working}
                onClick={() => run(async () => {
                  await sendPrayerTestNotification();
                  setMessage("Test bildirimi gönderildi.");
                }, "Test bildirimi gönderilemedi.")}
              >
                Test Bildirimi
              </IonButton>
            )}
          </>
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
