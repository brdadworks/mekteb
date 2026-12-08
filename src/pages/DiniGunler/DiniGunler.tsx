import { useEffect, useRef, useState } from "react";
import {
  IonButton,
  IonContent,
  IonItem,
  IonList,
  IonLabel,
  IonGrid,
  IonCol,
  IonRow,
  IonIcon,
  useIonToast,
} from "@ionic/react";
import { notifications, notificationsOutline } from "ionicons/icons";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Capacitor } from "@capacitor/core";
import {
  ensureNotificationChannel,
  IOS_PENDING_LIMIT,
  updateLocalNotifications,
} from "../../../utils/localNotifications";
import {
  buildReligiousDayNotification,
  religiousDayNotificationId,
  religiousDaysByYear,
} from "../../../utils/religiousDayNotifications";
import "./DiniGunler.css";
import Header from "../../components/Header";

const years = Object.keys(religiousDaysByYear);

function DiniGunler() {
  const platform = Capacitor.getPlatform();
  const [activeTab, setActiveTab] = useState(() =>
    years.find((year) => Number(year) >= new Date().getFullYear()) ?? years[years.length - 1]);
  const [activeAlarmIds, setActiveAlarmIds] = useState(new Set<number>());
  const [working, setWorking] = useState(false);
  const updateInProgress = useRef(false);
  const [presentToast] = useIonToast();

  useEffect(() => {
    if (platform === "web") return;
    let active = true;
    void LocalNotifications.getPending().then(({ notifications: pending }) => {
      if (active && !updateInProgress.current) {
        setActiveAlarmIds(new Set(pending.map(({ id }) => id)));
      }
    }).catch((error) => console.warn("Hatırlatmalar okunamadı:", error));
    return () => { active = false; };
  }, [platform]);

  const showToast = (message: string, color: string = "dark") =>
    presentToast({
      message,
      duration: 1800,
      position: "bottom",
      color,
      animated: true,
    });

  const toggleReminder = async (gun: (typeof religiousDaysByYear)[string][number], id: number) => {
    if (updateInProgress.current || platform === "web") return;
    updateInProgress.current = true;
    setWorking(true);
    try {
      const enabled = await updateLocalNotifications(async () => {
        const { notifications: pending } = await LocalNotifications.getPending();
        if (pending.some((notification) => notification.id === id)) {
          await LocalNotifications.cancel({ notifications: [{ id }] });
          return false;
        }

        const notification = buildReligiousDayNotification(gun, id, platform);
        const { at } = notification.schedule;
        if (Number.isNaN(at.getTime())) throw new Error("Tarih okunamadı.");
        if (at.getTime() <= Date.now()) throw new Error("Bu gün için hatırlatma zamanı geçti.");

        const { display } = await LocalNotifications.checkPermissions();
        if (display !== "granted") {
          throw new Error("Bildirim iznini Ayarlar → Bildirim ayarları bölümünden açın.");
        }
        if (platform === "ios" && pending.length >= IOS_PENDING_LIMIT) {
          throw new Error("Cihazın bildirim sınırına ulaşıldı.");
        }
        await ensureNotificationChannel("religiousDay");
        if (at.getTime() <= Date.now()) throw new Error("Bu gün için hatırlatma zamanı geçti.");

        await LocalNotifications.schedule({ notifications: [notification] });
        return true;
      });
      setActiveAlarmIds((prev) => {
        const next = new Set(prev);
        if (enabled) next.add(id);
        else next.delete(id);
        return next;
      });
      showToast(enabled ? "Hatırlatma kuruldu." : "Hatırlatma kapatıldı.", enabled ? "success" : "medium");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Hatırlatma güncellenemedi.", "danger");
    } finally {
      updateInProgress.current = false;
      setWorking(false);
    }
  };

  return (
    <>
      <Header pageTitle={"Dini Günler"} />
      <IonContent className="ion-padding bg-white bg-color-white">
        {platform === "web" && <p>Hatırlatmalar mobil uygulamada kullanılabilir.</p>}
        <IonGrid>
          <IonRow>
            {years.map((y) => (
              <IonCol
                key={y}
                onClick={() => setActiveTab(y)}
                className={`py-3 ${
                  activeTab === y ? "bg-[#4ac3a4]" : "bg-[#2c7663]"
                }`}
              >
                <span className={"text-white mx-auto"}>{y}</span>
              </IonCol>
            ))}
          </IonRow>
        </IonGrid>

        <IonList lines="none">
          {religiousDaysByYear[activeTab]?.map((gun, index) => {
            const id = religiousDayNotificationId(activeTab, index);
            const isActive = activeAlarmIds.has(id);

            return (
              <IonItem key={`${activeTab}-${index}`} className="mt-3 dg-ion-item">
                <IonLabel>
                  <span
                    className="font-medium text-sm text-green-800 whitespace-pre-wrap"
                    style={{ display: "inline-block", width: 110 }}
                  >
                    {gun.title}
                  </span>
                </IonLabel>

                <IonLabel slot="end">
                  <span
                    className="font-medium text-green-800 whitespace-pre-wrap"
                    style={{ textAlign: "end", display: "block" }}
                  >
                    {gun.date}
                    <hr style={{ background: "#166534", margin: "5px 0" }} />
                    {gun.hicri}
                  </span>
                </IonLabel>

                {platform !== "web" && (
                  <IonButton
                    slot="end"
                    fill="clear"
                    disabled={working}
                    aria-label={isActive ? "Hatırlatmayı kapat" : "Hatırlatma kur"}
                    aria-pressed={isActive}
                    onClick={() => toggleReminder(gun, id)}
                  >
                    <IonIcon
                      slot="icon-only"
                      icon={isActive ? notifications : notificationsOutline}
                      className={`dg-bell ${isActive ? "dg-bell--active" : ""}`}
                    />
                  </IonButton>
                )}
              </IonItem>
            );
          })}
        </IonList>
      </IonContent>
    </>
  );
}

export default DiniGunler;
