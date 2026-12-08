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
import { Capacitor } from "@capacitor/core";
import {
  enableAllReligiousDayReminders,
  getReligiousDayReminderStatus,
  religiousDayNotificationId,
  religiousDaysByYear,
  toggleReligiousDayReminder,
  type ReligiousDay,
} from "../../../utils/religiousDayNotifications";
import "./DiniGunler.css";
import Header from "../../components/Header";

const years = Object.keys(religiousDaysByYear);

function DiniGunler() {
  const platform = Capacitor.getPlatform();
  const [activeTab, setActiveTab] = useState(() =>
    years.find((year) => Number(year) >= new Date().getFullYear()) ?? years[years.length - 1]);
  const [reminders, setReminders] = useState({
    scheduledIds: new Set<number>(),
    queuedIds: new Set<number>(),
  });
  const [working, setWorking] = useState(false);
  const updateInProgress = useRef(false);
  const [presentToast] = useIonToast();

  useEffect(() => {
    if (platform === "web") return;
    let active = true;
    void getReligiousDayReminderStatus(platform).then((status) => {
      if (active && !updateInProgress.current) {
        setReminders(status);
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

  const runReminderAction = async (action: () => Promise<void>) => {
    if (updateInProgress.current || platform === "web") return;
    updateInProgress.current = true;
    setWorking(true);
    try {
      await action();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Hatırlatma güncellenemedi.", "danger");
    } finally {
      updateInProgress.current = false;
      setWorking(false);
    }
  };

  const toggleReminder = (gun: ReligiousDay, id: number) => runReminderAction(async () => {
    const enabled = await toggleReligiousDayReminder(gun, id, platform);
    setReminders((current) => {
      const scheduledIds = new Set(current.scheduledIds);
      const queuedIds = new Set(current.queuedIds);
      if (enabled) scheduledIds.add(id);
      else scheduledIds.delete(id);
      queuedIds.delete(id);
      return { scheduledIds, queuedIds };
    });
    showToast(enabled ? "Hatırlatma kuruldu." : "Hatırlatma kapatıldı.", enabled ? "success" : "medium");
  });

  const enableAll = () => runReminderAction(async () => {
    const status = await enableAllReligiousDayReminders(platform);
    setReminders(status);
    if (status.queuedIds.size) showToast("Dini gün hatırlatmaları plana alındı.");
    else showToast("Tüm yılların yaklaşan dini gün hatırlatmaları aktif.", "success");
  });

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

        {platform !== "web" && (
          <IonButton size="small" fill="outline" disabled={working} onClick={enableAll}>
            Tümünü aktif et
          </IonButton>
        )}
        {reminders.queuedIds.size > 0 && (
          <p className="text-sm">
            {reminders.queuedIds.size} hatırlatma iOS bildirim sınırı nedeniyle sırada.
            Uygulamayı açtıkça boşalan yerlere eklenecek.
          </p>
        )}

        <IonList lines="none">
          {religiousDaysByYear[activeTab]?.map((gun, index) => {
            const id = religiousDayNotificationId(activeTab, index);
            const isQueued = reminders.queuedIds.has(id);
            const isActive = reminders.scheduledIds.has(id) || isQueued;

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
                    {isQueued && <small className="block">Sırada</small>}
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
