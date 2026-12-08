import { IonContent, IonPage } from '@ionic/react';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import HomeContainer from '../../components/HomeContainer';
import './Home.css';
import UpdatePopUp from '../../components/UpdatePopUp';
import { useEffect } from 'react';
import { syncPrayerNotifications } from '../../../utils/prayerNotifications';
import { refreshReligiousDayNotifications } from '../../../utils/religiousDayNotifications';

const Home: React.FC = () => {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const refresh = () => {
      void refreshReligiousDayNotifications().catch((error) => {
        console.warn('Dini gün bildirimleri güncellenemedi:', error);
      });
      void syncPrayerNotifications().catch((error) => {
        console.warn('Namaz vakti bildirimleri güncellenemedi:', error);
      });
    };
    refresh();
    const listener = App.addListener('resume', refresh);
    return () => {
      void listener.then((handle) => handle.remove()).catch(console.warn);
    };
  }, []);
  return (
    <IonPage>
      <IonContent className={"background-image"} fullscreen>
        
        <UpdatePopUp />
        <HomeContainer />
      </IonContent>
    </IonPage>
  );
};

export default Home;
