import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  AndroidSettings,
  IOSSettings,
  NativeSettings,
} from "capacitor-native-settings";
import type { GeoJSONSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  createQiblaRoute,
  getQiblaBearing,
  getQiblaDistanceKm,
  KAABA_COORDINATES,
} from "./qibla";
import { useQiblaLocation } from "./useQiblaLocation";
import QiblaCompass from "./QiblaCompass";
import "./Harita.css";

type MapView = "local" | "kaaba" | "route";
const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
const numberFormat = new Intl.NumberFormat("tr-TR", {
  maximumFractionDigits: 0,
});

function makeKaabaMarker() {
  const element = document.createElement("div");
  element.className = "qibla-kaaba-marker";
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", "Kâbe, Mekke");
  const image = document.createElement("img");
  image.src = "/kaaba-marker.svg";
  image.alt = "";
  const label = document.createElement("span");
  label.textContent = "Kâbe";
  element.append(image, label);
  return element;
}

function makeUserMarker() {
  const element = document.createElement("div");
  element.className = "qibla-user-marker";
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", "Konumunuz");
  const label = document.createElement("span");
  label.textContent = "Konumunuz";
  element.append(label);
  return element;
}

export default function Harita({ active = true }: { active?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const { location, status, refresh } = useQiblaLocation();
  const [view, setView] = useState<MapView>("route");
  const [viewRequest, setViewRequest] = useState(0);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [settingsError, setSettingsError] = useState(false);
  const activeView = location ? view : "kaaba";
  const coordinates: [number, number] | null = location
    ? [location.longitude, location.latitude]
    : null;
  const distance = coordinates ? getQiblaDistanceKm(coordinates) : null;
  // Inside the GPS uncertainty circle, the destination has no reliable bearing.
  const bearing =
    coordinates &&
    location &&
    Number.isFinite(location.accuracy) &&
    location.accuracy >= 0 &&
    distance !== null &&
    distance * 1000 > Math.max(10, location.accuracy)
      ? getQiblaBearing(coordinates)
      : null;

  useEffect(() => {
    let disposed = false;
    let map: MapLibreMap | undefined;
    let observer: ResizeObserver | undefined;
    setMapReady(false);
    setMapError(null);
    const loadingTimeout = window.setTimeout(() => {
      if (!disposed)
        setMapError(
          "Harita yüklenemedi. İnternet bağlantınızı kontrol edip tekrar deneyin."
        );
    }, 20000);

    const initialize = async () => {
      try {
        const { Map, Marker, NavigationControl, AttributionControl } =
          await import("maplibre-gl");
        if (disposed || !containerRef.current) return;
        // Use the bundled blob worker to avoid fetching a worker via Capacitor's custom scheme.
        map = new Map({
          container: containerRef.current,
          style: MAP_STYLE,
          center: KAABA_COORDINATES,
          zoom: 16,
          minZoom: 1,
          maxZoom: 19,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          maxPitch: 0,
          locale: {
            "NavigationControl.ZoomIn": "Yakınlaştır",
            "NavigationControl.ZoomOut": "Uzaklaştır",
            "AttributionControl.ToggleAttribution": "Harita kaynakları",
            "Map.Title": "Kıble haritası",
          },
        });
        mapRef.current = map;
        map.touchZoomRotate.disableRotation();
        map.keyboard.disableRotation();
        map.addControl(
          new NavigationControl({ showCompass: false }),
          "top-right"
        );
        map.addControl(
          new AttributionControl({ compact: true }),
          "bottom-right"
        );
        const kaabaElement = makeKaabaMarker();
        new Marker({ element: kaabaElement, anchor: "bottom" })
          .setLngLat(KAABA_COORDINATES)
          .addTo(map);
        // MapLibre replaces the accessible label when adding a marker.
        kaabaElement.setAttribute("aria-label", "Kâbe, Mekke");

        map.on("load", () => {
          if (disposed || !map) return;
          window.clearTimeout(loadingTimeout);
          map.addSource("qibla-route", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "qibla-route-outline",
            type: "line",
            source: "qibla-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": "#ffffff",
              "line-width": 8,
              "line-opacity": 0.9,
            },
          });
          map.addLayer({
            id: "qibla-route-line",
            type: "line",
            source: "qibla-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#19705b", "line-width": 4 },
          });
          setMapError(null);
          setMapReady(true);
        });
        map.on("error", () => {
          if (!disposed)
            setMapError(
              "Bazı harita verileri yüklenemedi. İnternet bağlantınızı kontrol edip tekrar deneyin."
            );
        });
        observer = new ResizeObserver(() => map?.resize());
        observer.observe(containerRef.current);
      } catch {
        window.clearTimeout(loadingTimeout);
        if (!disposed)
          setMapError(
            "Harita açılamadı. İnternet bağlantınızı ve cihazınızın harita desteğini kontrol edin."
          );
      }
    };
    void initialize();
    return () => {
      disposed = true;
      window.clearTimeout(loadingTimeout);
      observer?.disconnect();
      userMarkerRef.current = null;
      mapRef.current = null;
      map?.remove();
    };
  }, [mapAttempt]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !location) return;
    const point: [number, number] = [location.longitude, location.latitude];
    (map.getSource("qibla-route") as GeoJSONSource).setData(
      createQiblaRoute(point)
    );
    let disposed = false;
    // The library is already loaded; the import keeps it out of the app's initial bundle.
    void import("maplibre-gl").then(({ Marker }) => {
      if (disposed || mapRef.current !== map) return;
      if (!userMarkerRef.current) {
        const userElement = makeUserMarker();
        userMarkerRef.current = new Marker({ element: userElement })
          .setLngLat(point)
          .addTo(map);
        userElement.setAttribute("aria-label", "Konumunuz");
      } else {
        userMarkerRef.current.setLngLat(point);
      }
    });
    return () => {
      disposed = true;
    };
  }, [location, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches
      ? 0
      : 900;
    if (activeView === "kaaba" || !location) {
      map.flyTo({
        center: KAABA_COORDINATES,
        zoom: 17,
        bearing: 0,
        pitch: 0,
        duration,
      });
    } else if (activeView === "local") {
      map.flyTo({
        center: [location.longitude, location.latitude],
        zoom: 16,
        bearing: 0,
        pitch: 0,
        duration,
      });
    } else {
      // Unwrap longitudes to fit the shorter arc, including routes across the date line.
      const route = createQiblaRoute([location.longitude, location.latitude]);
      const segments =
        route.geometry.type === "LineString"
          ? [route.geometry.coordinates]
          : route.geometry.coordinates;
      let previousLng = location.longitude;
      const points = segments.flat().map(([lng, lat]) => {
        const unwrapped = lng + 360 * Math.round((previousLng - lng) / 360);
        previousLng = unwrapped;
        return [unwrapped, Math.max(-85, Math.min(85, lat))] as [
          number,
          number
        ];
      });
      const west = Math.min(...points.map(([lng]) => lng));
      const east = Math.max(...points.map(([lng]) => lng));
      const south = Math.min(...points.map(([, lat]) => lat));
      const north = Math.max(...points.map(([, lat]) => lat));
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        {
          padding: { top: 95, bottom: 65, left: 55, right: 55 },
          maxZoom: 16,
          bearing: 0,
          pitch: 0,
          duration,
        }
      );
    }
  }, [activeView, location, mapReady, viewRequest]);

  const focusView = (nextView: MapView) => {
    setView(nextView);
    setViewRequest((request) => request + 1);
  };

  const openSettings = async () => {
    try {
      setSettingsError(false);
      if (Capacitor.getPlatform() === "android") {
        await NativeSettings.openAndroid({
          option: AndroidSettings.ApplicationDetails,
        });
      } else {
        await NativeSettings.openIOS({ option: IOSSettings.App });
      }
    } catch {
      setSettingsError(true);
    }
  };

  return (
    <section className="qibla" aria-label="Kıble haritası">
      <div className="qibla-heading">
        <div className="qibla-heading-icon">
          <img src="/kaaba-marker.svg" alt="" />
        </div>
        <div>
          <p className="qibla-eyebrow">KIBLE HARİTASI</p>
          <h1>Yönünüz Kâbe’ye</h1>
          <p>Telefonunuzu çevirin, kıble yönünü bulun.</p>
        </div>
      </div>

      <QiblaCompass
        enabled={active}
        bearing={bearing}
        coordinates={coordinates}
        locationReady={status === "ready"}
      />
      <div className="qibla-summary">
        <div className="qibla-stat">
          <span>Kıble açısı</span>
          <strong>
            {bearing === null
              ? "—"
              : `${bearing.toFixed(1).replace(".", ",")}°`}
          </strong>
          <small>
            {distance !== null && distance <= 0.01
              ? "Kâbe konumundasınız"
              : "Gerçek kuzeye göre"}
          </small>
        </div>
        <div className="qibla-stat qibla-stat-distance">
          <span>Kâbe’ye uzaklık</span>
          <strong>
            {distance === null ? (
              "—"
            ) : distance < 1 ? (
              `${numberFormat.format(distance * 1000)} m`
            ) : (
              <>
                {numberFormat.format(distance)} <em>km</em>
              </>
            )}
          </strong>
          <small>Kuş uçuşu mesafe</small>
        </div>
      </div>

      <div className="qibla-location-status" role="status" aria-live="polite">
        {status === "loading" ? (
          <p>
            <span className="qibla-spinner" aria-hidden="true" />
            Konumunuz alınıyor… Kâbe haritasını inceleyebilirsiniz.
          </p>
        ) : status === "ready" && location ? (
          <p>
            <span className="qibla-status-dot" aria-hidden="true" />
            Konumunuz güncel · Yaklaşık {numberFormat.format(
              location.accuracy
            )}{" "}
            m hassasiyet
          </p>
        ) : (
          <p>
            {status === "denied"
              ? "Konum izni kapalı. Kıble yönünüz için konum erişimine izin verin."
              : "Konumunuz alınamadı. Konum servislerinizi kontrol edip tekrar deneyin."}
            {location
              ? " Son alınan konum gösteriliyor."
              : " Kâbe haritasını kullanmaya devam edebilirsiniz."}
          </p>
        )}
        {status !== "loading" && (
          <div className="qibla-location-actions">
            <button type="button" onClick={() => void refresh()}>
              {status === "ready" ? "Konumu yenile" : "Tekrar dene"}
            </button>
            {status === "denied" && Capacitor.isNativePlatform() && (
              <button type="button" onClick={() => void openSettings()}>
                Ayarları aç
              </button>
            )}
          </div>
        )}
      </div>
      {settingsError && (
        <p className="qibla-settings-error" role="alert">
          Ayarlar açılamadı. Cihaz ayarlarından uygulamanın konum iznini
          açabilirsiniz.
        </p>
      )}

      <div className="qibla-map-card">
        <div className="qibla-views" role="group" aria-label="Harita görünümü">
          <button
            type="button"
            aria-pressed={activeView === "local"}
            disabled={!location || !mapReady}
            onClick={() => focusView("local")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="6" />
              <path d="M12 2v4m0 12v4M2 12h4m12 0h4" />
            </svg>
            Konumum
          </button>
          <button
            type="button"
            aria-pressed={activeView === "kaaba"}
            disabled={!mapReady}
            onClick={() => focusView("kaaba")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m12 3 9 4v12l-9 3-9-3V7Zm0 7v12M3 7l9 3 9-3M3 11l9 3 9-3" />
            </svg>
            Kâbe
          </button>
          <button
            type="button"
            aria-pressed={activeView === "route"}
            disabled={!location || !mapReady}
            onClick={() => focusView("route")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="5" cy="18" r="2" />
              <circle cx="19" cy="6" r="2" />
              <path d="M7 18h6a4 4 0 0 0 0-8h-2a4 4 0 0 1 0-8h6" />
            </svg>
            Tümünü gör
          </button>
        </div>
        <div className="qibla-map-wrap">
          <div
            ref={containerRef}
            className="qibla-map"
            aria-label="Konumunuz ve Kâbe arasındaki kıble yönü"
          />
          <div className="qibla-map-north" aria-hidden="true">
            ↑ <span>Kuzey</span>
          </div>
          {!mapReady && !mapError && (
            <div className="qibla-map-message" role="status">
              <span className="qibla-spinner" />
              Harita yükleniyor…
            </div>
          )}
          {mapError && (
            <div className="qibla-map-message qibla-map-error" role="alert">
              <p>{mapError}</p>
              <button
                type="button"
                onClick={() => setMapAttempt((attempt) => attempt + 1)}
              >
                Haritayı yeniden yükle
              </button>
            </div>
          )}
        </div>
        <div className="qibla-map-legend">
          <span className="qibla-legend-line" aria-hidden="true" />
          <span>Kıble yönü</span>
          <span className="qibla-legend-destination">Kâbe · Mekke</span>
        </div>
      </div>
      <p className="qibla-help">
        Haritanın üstü kuzeydir. Canlı pusula, telefonun baktığı yöne göre
        döner.
      </p>
    </section>
  );
}
