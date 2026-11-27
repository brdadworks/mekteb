import { useEffect, useMemo, useState } from "react";
import type { Coordinates } from "./qibla";
import {
  getMagneticDeclination,
  signedAngleDifference,
  toTrueHeading,
} from "./compassMath";
import { useCompassHeading } from "./useCompassHeading";
import "./QiblaCompass.css";

interface QiblaCompassProps {
  enabled?: boolean;
  bearing: number | null;
  coordinates: Coordinates | null;
  locationReady: boolean;
}

export default function QiblaCompass({
  enabled = true,
  bearing,
  coordinates,
  locationReady,
}: QiblaCompassProps) {
  const { heading, status, start } = useCompassHeading(enabled);
  const longitude = coordinates?.[0];
  const latitude = coordinates?.[1];
  const declination = useMemo(
    () =>
      longitude !== undefined && latitude !== undefined
        ? getMagneticDeclination([longitude, latitude])
        : null,
    [longitude, latitude]
  );
  const canGuide =
    enabled &&
    locationReady &&
    bearing !== null &&
    heading !== null &&
    status === "ready" &&
    declination !== null;
  const trueHeading = canGuide ? toTrueHeading(heading, declination) : null;
  const difference =
    trueHeading !== null && bearing !== null
      ? signedAngleDifference(bearing, trueHeading)
      : null;
  const withinEntryRange = difference !== null && Math.abs(difference) <= 5;
  const outsideExitRange = difference === null || Math.abs(difference) > 8;
  const [aligned, setAligned] = useState(false);

  useEffect(() => {
    if (!canGuide || outsideExitRange) {
      setAligned(false);
      return;
    }
    if (!aligned && withinEntryRange) {
      // A short steady hold and a wider exit range prevent flickering sensor confirmations.
      const timer = window.setTimeout(() => setAligned(true), 600);
      return () => window.clearTimeout(timer);
    }
  }, [canGuide, withinEntryRange, outsideExitRange, aligned]);

  const isAligned = canGuide && !outsideExitRange && aligned;
  const turnAngle =
    difference === null ? null : Math.max(1, Math.round(Math.abs(difference)));
  let message = "Pusula başlatılıyor…";
  let detail = "Telefonu ekranı yukarı bakacak şekilde düz tutun.";
  if (status === "permission" || status === "idle") {
    message = "Baktığınız yönü görmek için pusulayı açın";
    detail = "Yön sensörünü kullanmak için aşağıdaki düğmeye dokunun.";
  } else if (status === "denied") {
    message = "Pusula izni verilmedi";
    detail =
      "Cihazınızın veya tarayıcınızın hareket ve yön erişimine izin verip tekrar deneyin.";
  } else if (status === "unsupported") {
    message = "Bu cihazda pusula bilgisi alınamıyor";
    detail =
      "Yön sensörü olan bir telefon kullanın. Kâbe’yi aşağıdaki haritadan görebilirsiniz.";
  } else if (status === "tilted") {
    message = "Telefonu düz tutun";
    detail = "Ekran yukarı, telefonun üst kenarı ileri bakacak şekilde tutun.";
  } else if (status === "calibrating") {
    message = "Pusulanın kalibre edilmesi gerekiyor";
    detail =
      "Metal ve mıknatıslardan uzaklaşın; telefonu havada 8 çizer gibi hareket ettirin.";
  } else if (status === "error") {
    message = "Yön bilgisi alınamadı";
    detail =
      "Telefonu düz tutup pusulayı yeniden başlatın. Tarayıcıda HTTPS bağlantısı gerekir.";
  } else if (!locationReady || bearing === null) {
    message =
      coordinates && bearing === null
        ? "Konum hassasiyeti kıble yönünü belirlemek için yetersiz"
        : "Kıble yönü için konumunuz bekleniyor";
    detail =
      coordinates && bearing === null
        ? "Kâbe konum belirsizliği içinde kalıyor. Daha hassas bir konum için konumunuzu yenileyin."
        : "Kıble yönünü hesaplamak için geçerli konum bilgisi gerekir.";
  } else if (status === "ready" && declination === null) {
    message = "Pusula yönü doğrulanamadı";
    detail =
      "Konumunuzu ve cihaz tarihini kontrol edin. Kıble yönünü haritadan görebilirsiniz.";
  } else if (isAligned) {
    message = "Kıble konumu bu yönde";
    detail = "Telefonun üst kenarı Kâbe yönüne bakıyor.";
  } else if (difference !== null) {
    message = withinEntryRange
      ? "Bu yönde kısa bir süre sabit tutun"
      : `${turnAngle}° ${difference > 0 ? "sağa" : "sola"} dönün`;
    detail = "Mavi işaret ile Kâbe işaretini üstte hizalayın.";
  }
  const canStart =
    status === "permission" ||
    status === "idle" ||
    status === "denied" ||
    status === "error";

  return (
    <section
      className={`qibla-live-compass${isAligned ? " is-aligned" : ""}`}
      aria-label="Canlı kıble pusulası"
    >
      <div className="qibla-live-heading">
        <h2>Kıble pusulası</h2>
        <span>{canGuide ? "Canlı yön" : "Yön sensörü"}</span>
      </div>
      <div className="qibla-live-body">
        <svg
          className="qibla-dial"
          viewBox="0 0 240 240"
          role="img"
          aria-label={
            trueHeading === null
              ? "Yön bilgisi bekleniyor"
              : `Baktığınız yön ${Math.round(
                  trueHeading
                )} derece; Kâbe yönü ${Math.round(bearing!)} derece`
          }
        >
          <circle cx="120" cy="120" r="111" className="qibla-dial-halo" />
          <circle cx="120" cy="120" r="96" className="qibla-dial-ring" />
          <g
            transform={`rotate(${-(trueHeading ?? 0)} 120 120)`}
            className={canGuide ? "" : "qibla-dial-muted"}
          >
            {Array.from({ length: 24 }, (_, index) => (
              <line
                key={index}
                x1="120"
                y1="27"
                x2="120"
                y2={index % 6 === 0 ? "38" : "32"}
                transform={`rotate(${index * 15} 120 120)`}
                className="qibla-dial-tick"
              />
            ))}
            <text
              x="120"
              y="53"
              className="qibla-dial-cardinal qibla-dial-north"
            >
              K
            </text>
            <text x="191" y="124" className="qibla-dial-cardinal">
              D
            </text>
            <text x="120" y="195" className="qibla-dial-cardinal">
              G
            </text>
            <text x="49" y="124" className="qibla-dial-cardinal">
              B
            </text>
          </g>
          {canGuide && difference !== null && (
            <>
              <g
                className="qibla-target-pointer"
                transform={`rotate(${difference} 120 120)`}
              >
                <path
                  d="M120 46 127 117 120 132 113 117Z"
                  className="qibla-target-needle"
                />
                <circle
                  cx="120"
                  cy="47"
                  r="16"
                  className="qibla-target-badge"
                />
                <image
                  href="/kaaba-marker.svg"
                  x="108"
                  y="35"
                  width="24"
                  height="24"
                  transform={`rotate(${-difference} 120 47)`}
                />
              </g>
              <path d="m120 9 10 16h-20Z" className="qibla-facing-pointer" />
            </>
          )}
          <circle cx="120" cy="120" r="28" className="qibla-dial-center" />
          <text x="120" y="124" className="qibla-dial-reading">
            {trueHeading === null ? "—" : `${Math.round(trueHeading) % 360}°`}
          </text>
          {isAligned && (
            <circle cx="120" cy="120" r="111" className="qibla-aligned-ring" />
          )}
        </svg>
        <div className="qibla-live-guidance">
          <div className="qibla-compass-legend">
            <span>
              <i className="qibla-facing-key" />
              Baktığınız yön
            </span>
            <span>
              <i className="qibla-target-key" />
              Kâbe yönü
            </span>
          </div>
          <div
            className="qibla-alignment-status"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <h3>
              {isAligned && <span aria-hidden="true">✓ </span>}
              {message}
            </h3>
          </div>
          <p className="qibla-guidance-detail">{detail}</p>
          {canStart && (
            <button
              type="button"
              className="qibla-enable-compass"
              onClick={() => void start()}
            >
              {status === "permission" || status === "idle"
                ? "Pusulayı etkinleştir"
                : "Pusulayı yeniden başlat"}
            </button>
          )}
          <p className="qibla-compass-tip">
            Telefonu düz tutun. Metal ve mıknatıslar pusula ölçümünü
            etkileyebilir.
          </p>
        </div>
      </div>
    </section>
  );
}
