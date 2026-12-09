import "./HomeContainer.css";
import { IonCol, IonGrid, IonRow, IonIcon, IonNavLink } from "@ionic/react";
import {
  compassOutline,
  calendarOutline,
  bookOutline,
  moonOutline,
  alarmOutline,
  settingsOutline,
} from "ionicons/icons";
import LiveClock from "./Home/LiveClock";
import Hatirlaticilar from "../pages/Hatirlaticilar/Hatirlaticilar";
import DiniGunler from "../pages/DiniGunler/DiniGunler";
import Ayarlar from "../pages/Ayarlar/Ayarlar";
import Imsakiye from "../pages/Imsakiye/Imsakiye";
import Kible from "../pages/Kible/Kible";
import { useEffect, useRef, useState } from "react";
import { getPrayerTimes, getStorageData } from "../../utils/functions";
import { localDay, readPrayerTimetable } from "../../utils/prayerTimes";
import type { SettingsProps, ContainerProps } from "../../utils/types";
import Kitaplar from "../pages/Kitaplarr/Kitaplar/Kitaplar";
import { all_books } from "../../data/books";

const HomeContainer: React.FC<ContainerProps> = () => {
  const [timetable, setTimetable] = useState<ReturnType<typeof readPrayerTimetable>>();
  const [settings, setSettings] = useState<SettingsProps>();
  const [now, setNow] = useState(() => new Date());
  const settingsRef = useRef<HTMLIonNavLinkElement>(null);
  const districtId = settings?.district?.IlceID;
  const today = localDay(now);
  const prayerTimes = timetable?.days.get(today);
  const nextPrayer = timetable?.times.find(({ at }) => at > now.getTime());
  const hasUpcomingPrayer = nextPrayer !== undefined;

  useEffect(() => {
    let active = true;
    void getStorageData("settings").then((stored: SettingsProps | null) => {
      if (!active) return;
      if (stored?.district?.IlceID) setSettings(stored);
      else settingsRef.current?.click();
    }).catch((error) => console.warn("Ayarlar okunamadı:", error));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const interval = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  useEffect(() => {
    if (!districtId || hasUpcomingPrayer) return;
    let active = true;
    void getPrayerTimes(districtId).then(({ status, data }) => {
      if (!active || status !== 200) return;
      const updated = readPrayerTimetable(data);
      if (updated.days.size) setTimetable(updated);
    }).catch((error) => console.warn("Namaz vakitleri alınamadı:", error));
    return () => { active = false; };
  }, [districtId, today, hasUpcomingPrayer]);

  return (
    <>
      {/*logo*/}
      <div className={"w-full my-2 mt-[120px]"}>
        <img
          src="/logo.png"
          alt="logo"
          className={"max-w-[40%] mx-auto mt-9 sm:max-w-[20%]"}
        />
      </div>
      {/*top*/}
      <IonGrid>
        <IonRow>
          <IonCol>
            <span className={"opacity-80 text-sm"}>
              {settings?.district?.IlceAdi}
            </span>
            <span>
              <img
                src="/home/mosque.svg"
                alt=""
                className={"w-[64px] h-auto"}
              />
            </span>
          </IonCol>
          <IonCol>
            {nextPrayer ? (
              <>
                <span className={"font-medium text-[1rem] text-center"}>
                  Sonraki Vakit:
                </span>
                <span>{nextPrayer.name}</span>
                <span className={"text-3xl font-medium "}>
                  {nextPrayer.time}
                </span>
                <span className={"opacity-95"}>
                  <LiveClock time={now} />
                </span>
                <span className={"font-medium text-[1rem] text-center mt-5"}>
                  Vaktin Çıkmasına:
                </span>
                <span className={"font-medium"}>{formatCountdown(nextPrayer.at - now.getTime())}</span>
              </>
            ) : (
              <span className={"opacity-95 text-xl"}>
                <LiveClock time={now} />
              </span>
            )}
          </IonCol>
          <IonCol>
            <IonCol>
              <img
                src={prayerTimes?.AyinSekliURL}
                alt="ayinsekli"
                className="w-[80px] h-[80px] z-10"
              />
            </IonCol>
          </IonCol>
        </IonRow>
        <IonRow>
          <IonCol>
            <span className={"font-semibold text-sm"}>{getFormattedClock(now)}</span>
          </IonCol>
          <IonCol>
            <span className={"font-semibold text-sm"}>
              {prayerTimes?.HicriTarihUzun}
            </span>
          </IonCol>
        </IonRow>
      </IonGrid>
      <div className={"divider"}></div>

      {/*middle*/}
      <IonGrid className={"mt-2"}>
        <IonRow>
          <IonCol className={"border-b-[1px] border-[#fdfdfd4f]"}>
            <img className={"w-[30px]"} src="/home/imsak.png" alt="imsak" />
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              İmsak
            </span>
          </IonCol>
          <IonCol className={"border-b-[1px] border-[#fdfdfd4f]"}>
            <img className={"w-[30px]"} src="/home/gunes.png" alt="gunes" />
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              Guneş
            </span>
          </IonCol>
          <IonCol className={"border-b-[1px] border-[#fdfdfd4f]"}>
            <img className={"w-[30px]"} src="/home/ogle.png" alt="ogle" />
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              Öğle
            </span>
          </IonCol>
        </IonRow>
        <IonRow>
          <IonCol>
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              {prayerTimes?.Imsak}
            </span>
          </IonCol>
          <IonCol>
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              {prayerTimes?.Gunes}
            </span>
          </IonCol>
          <IonCol>
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              {prayerTimes?.Ogle}
            </span>
          </IonCol>
        </IonRow>
        <IonRow className={"mt-3"}>
          <IonCol className={"border-b-[1px] border-[#fdfdfd4f]"}>
            <img className={"w-[30px]"} src="/home/ikindi.png" alt="İkindi" />
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              İkindi
            </span>
          </IonCol>
          <IonCol className={"border-b-[1px] border-[#fdfdfd4f]"}>
            <img className={"w-[30px]"} src="/home/aksam.png" alt="Aksam" />
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              Akşam
            </span>
          </IonCol>
          <IonCol className={"border-b-[1px] border-[#fdfdfd4f]"}>
            <img className={"w-[30px]"} src="/home/yatsi.png" alt="Yatsi" />
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              Yatsı
            </span>
          </IonCol>
        </IonRow>
        <IonRow>
          <IonCol>
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              {prayerTimes?.Ikindi}
            </span>
          </IonCol>
          <IonCol>
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              {prayerTimes?.Aksam}
            </span>
          </IonCol>
          <IonCol>
            <span
              className={
                "my-[1px] font-medium text-[1rem] text-center  font-semibold text-sm"
              }
            >
              {prayerTimes?.Yatsi}
            </span>
          </IonCol>
        </IonRow>
      </IonGrid>
      {/*end*/}
      <IonGrid className={"w-full flex justify-center items-center flex-col"}>
        <IonRow className={"w-[80%] flex justify-center items-center"}>
          <IonCol
            className={
              "m-2 aspect-square bg-opacity-60 shadow-xl bg-[#438e6f] w-fit sm:aspect-auto"
            }
          >
            <IonNavLink routerDirection="forward" component={() => <Kible />}>
              <IonIcon
                className={"w-[25px]"}
                icon={compassOutline}
                size={"large"}
              ></IonIcon>
              <span
                className={
                  "my-[1px] font-medium text-[1rem] text-center text-sm"
                }
              >
                Kıble
              </span>
            </IonNavLink>
          </IonCol>
          <IonCol
            className={
              "m-2 aspect-square bg-opacity-60 shadow-xl bg-[#438e6f] w-fit sm:aspect-auto"
            }
          >
            <IonNavLink
              routerDirection="forward"
              component={() => <DiniGunler />}
            >
              <IonIcon
                className={"w-[25px]"}
                icon={calendarOutline}
                size={"large"}
              ></IonIcon>
              <span
                className={
                  "my-[1px] font-medium text-[1rem] text-center text-sm"
                }
              >
                Dini Günler
              </span>
            </IonNavLink>
          </IonCol>
          <IonCol
            className={
              "m-2 aspect-square bg-opacity-60 shadow-xl bg-[#438e6f] w-fit sm:aspect-auto"
            }
          >
            <IonNavLink
              routerDirection="forward"
              component={() => (
                <Kitaplar title={"Kitaplar"} books={all_books} />
              )}
            >
              <IonIcon
                className={"w-[25px]"}
                icon={bookOutline}
                size={"large"}
              ></IonIcon>
              <span
                className={
                  "my-[1px] font-medium text-[1rem] text-center text-sm"
                }
              >
                Kitaplar
              </span>
            </IonNavLink>
          </IonCol>
        </IonRow>
        <IonRow className={"w-[80%] flex justify-center items-center"}>
          <IonCol
            className={
              "m-2 aspect-square bg-opacity-60 shadow-xl bg-[#438e6f] w-fit sm:aspect-auto"
            }
          >
            <IonNavLink
              routerDirection="forward"
              component={() => <Imsakiye />}
            >
              <IonIcon
                className={"w-[25px]"}
                icon={moonOutline}
                size={"large"}
              ></IonIcon>
              <span
                className={
                  "my-[1px] font-medium text-[1rem] text-center text-sm"
                }
              >
                İmsakiye
              </span>
            </IonNavLink>
          </IonCol>
          <IonCol
            className={
              "m-2 aspect-square bg-opacity-60 shadow-xl bg-[#438e6f] w-fit sm:aspect-auto"
            }
          >
            <IonNavLink
              routerDirection="forward"
              component={() => <Hatirlaticilar />}
            >
              <IonIcon
                className={"w-[25px]"}
                icon={alarmOutline}
                size={"large"}
              ></IonIcon>
              <span
                className={
                  "my-[1px] font-medium text-[1rem] text-center text-sm"
                }
              >
                Hatırlatıcılar
              </span>
            </IonNavLink>
          </IonCol>
          <IonCol
            className={
              "m-2 aspect-square bg-opacity-60 shadow-xl bg-[#438e6f] w-fit sm:aspect-auto"
            }
          >
            <IonNavLink
              ref={settingsRef}
              routerDirection="forward"
              component={() => <Ayarlar />}
            >
              <IonIcon
                className={"w-[25px]"}
                icon={settingsOutline}
                size={"large"}
              ></IonIcon>
              <span
                className={
                  "my-[1px] font-medium text-[1rem] text-center text-sm"
                }
              >
                Ayarlar
              </span>
            </IonNavLink>
          </IonCol>
        </IonRow>
      </IonGrid>
    </>
  );
};

function formatCountdown(remainingMs: number) {
  const seconds = Math.ceil(remainingMs / 1000);
  return `${Math.floor(seconds / 3600)}s ${Math.floor(seconds / 60) % 60}d ${seconds % 60}s`;
}

function getFormattedClock(now: Date) {
  const daysOfWeek = [
    "Pazar",
    "Pazartesi",
    "Salı",
    "Çarşamba",
    "Perşembe",
    "Cuma",
    "Cumartesi",
  ];
  const months = [
    "Ocak",
    "Şubat",
    "Mart",
    "Nisan",
    "Mayıs",
    "Haziran",
    "Temmuz",
    "Ağustos",
    "Eylül",
    "Ekim",
    "Kasım",
    "Aralık",
  ];

  const day = now.getDate();
  const month = months[now.getMonth()];
  const year = now.getFullYear();
  const dayOfWeek = daysOfWeek[now.getDay()];
  return `${day} ${month} ${year} ${dayOfWeek}`;
}

export default HomeContainer;
