import { FC, useEffect, useRef, useState } from "react";
import { IonContent } from "@ionic/react";
import Header from "../../components/Header";
import Harita from "../../components/Kible/Harita";

const Kible: FC = () => {
  const contentRef = useRef<HTMLIonContentElement>(null);
  const [active, setActive] = useState(true);
  useEffect(() => {
    // IonNav creates the page host outside React's router lifecycle context.
    const page = contentRef.current?.closest(".ion-page");
    if (!page) return;
    const enter = () => setActive(true);
    const leave = () => setActive(false);
    page.addEventListener("ionViewWillEnter", enter);
    page.addEventListener("ionViewWillLeave", leave);
    return () => {
      page.removeEventListener("ionViewWillEnter", enter);
      page.removeEventListener("ionViewWillLeave", leave);
    };
  }, []);
  return (
    <>
      <Header pageTitle={"Kıble"} />
      <IonContent ref={contentRef} class="bg-white bg-color-white">
        <Harita active={active} />
      </IonContent>
    </>
  );
};

export default Kible;
