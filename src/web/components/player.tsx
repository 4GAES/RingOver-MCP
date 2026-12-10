import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { IconBack, IconForward, IconPause, IconPlay, IconX } from "./icons";

// Reproductor de las grabaciones de Ringover dentro de la app. El audio va directo del CDN de
// Ringover al navegador (nunca pasa por nuestro servidor) y se puede saltar a cualquier punto.
// Hay un único reproductor: una barra fija abajo que sigue sonando aunque cambies de pantalla.

export interface Track {
  id: number;
  url: string;
  title: string;
  subtitle: string;
}

interface PlayerState {
  track: Track | null;
  playing: boolean;
  /** Pone esta grabación (o la pausa/reanuda si ya es la que suena). */
  toggle: (t: Track) => void;
  close: () => void;
}

const Ctx = createContext<PlayerState>({ track: null, playing: false, toggle: () => {}, close: () => {} });
export const usePlayer = () => useContext(Ctx);

const SPEEDS = [1, 1.25, 1.5, 2];
const SPEED_KEY = "rg-velocidad";

function storedSpeed(): number {
  try {
    const v = Number(localStorage.getItem(SPEED_KEY));
    return SPEEDS.includes(v) ? v : 1;
  } catch {
    return 1;
  }
}

const clock = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
};

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(storedSpeed);
  const [error, setError] = useState<string | null>(null);

  const toggle = useCallback(
    (t: Track) => {
      const a = audio.current;
      if (!a) return;
      if (track?.id === t.id && !error) {
        if (a.paused) void a.play().catch(() => {});
        else a.pause();
        return;
      }
      setError(null);
      setTime(0);
      setDuration(0);
      setTrack(t);
      a.src = t.url;
      a.playbackRate = speed;
      void a.play().catch(() => {});
    },
    [track, error, speed],
  );

  const close = useCallback(() => {
    const a = audio.current;
    if (a) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    setTrack(null);
    setPlaying(false);
  }, []);

  // Controles del sistema (teclas multimedia, pantalla de bloqueo del móvil).
  useEffect(() => {
    if (!track || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.subtitle,
      album: "Ringover 4Geeks",
    });
    const a = audio.current;
    const skip = (d: number) =>
      a && (a.currentTime = Math.max(0, Math.min(a.duration || 0, a.currentTime + d)));
    navigator.mediaSession.setActionHandler("play", () => void a?.play());
    navigator.mediaSession.setActionHandler("pause", () => a?.pause());
    navigator.mediaSession.setActionHandler("seekbackward", () => skip(-10));
    navigator.mediaSession.setActionHandler("seekforward", () => skip(10));
  }, [track]);

  useEffect(() => {
    document.body.classList.toggle("has-player", Boolean(track));
  }, [track]);

  const value = useMemo(() => ({ track, playing, toggle, close }), [track, playing, toggle, close]);
  const a = audio.current;
  const skip = (d: number) => {
    if (a) a.currentTime = Math.max(0, Math.min(a.duration || 0, a.currentTime + d));
  };
  const pct = duration ? (time / duration) * 100 : 0;

  return (
    <Ctx.Provider value={value}>
      {children}
      <audio
        ref={audio}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onError={() => {
          if (!track) return;
          setPlaying(false);
          setError(
            "No se puede reproducir: Ringover ya no la conserva (las guarda unos 12 meses) o no responde.",
          );
        }}
      />
      {track ? (
        <section className="player" aria-label="Reproductor de la grabación">
          <div className="player-info">
            <b>{track.title}</b>
            <span>{error ?? track.subtitle}</span>
          </div>
          <div className="player-main">
            <div className="player-buttons">
              <button
                type="button"
                className="icon-btn"
                onClick={() => skip(-10)}
                aria-label="Retroceder 10 segundos"
                disabled={!!error}
              >
                <IconBack />
              </button>
              <button
                type="button"
                className="player-play"
                onClick={() => toggle(track)}
                aria-label={playing ? "Pausar" : "Reproducir"}
                disabled={!!error}
              >
                {playing ? <IconPause /> : <IconPlay fill="currentColor" />}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => skip(10)}
                aria-label="Avanzar 10 segundos"
                disabled={!!error}
              >
                <IconForward />
              </button>
            </div>
            <div className="player-seek">
              <span className="num">{clock(time)}</span>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={1}
                value={Math.min(time, duration || 0)}
                onChange={(e) => {
                  if (a) a.currentTime = Number(e.target.value);
                }}
                aria-label="Posición en la grabación"
                aria-valuetext={`${clock(time)} de ${clock(duration)}`}
                style={{ "--pct": `${pct}%` } as React.CSSProperties}
                disabled={!!error || !duration}
              />
              <span className="num">{clock(duration)}</span>
            </div>
          </div>
          <div className="player-side">
            <button
              type="button"
              className="btn player-speed"
              onClick={() => {
                const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] as number;
                setSpeed(next);
                if (a) a.playbackRate = next;
                try {
                  localStorage.setItem(SPEED_KEY, String(next));
                } catch {
                  // sin almacenamiento: dura hasta recargar
                }
              }}
              aria-label={`Velocidad ${speed}×; cambiar`}
            >
              {speed.toLocaleString("es-ES")}×
            </button>
            <button type="button" className="icon-btn" onClick={close} aria-label="Cerrar el reproductor">
              <IconX />
            </button>
          </div>
        </section>
      ) : null}
    </Ctx.Provider>
  );
}

/** Botón ▶ de una grabación: la pone en la barra o la pausa si ya está sonando. */
export function PlayButton({ track, label = "Escuchar la grabación" }: { track: Track; label?: string }) {
  const p = usePlayer();
  const active = p.track?.id === track.id;
  const playing = active && p.playing;
  return (
    <button
      type="button"
      className={`icon-btn play-btn${active ? " active" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        p.toggle(track);
      }}
      aria-label={playing ? "Pausar la grabación" : label}
      aria-pressed={active}
      title={playing ? "Pausar" : label}
    >
      {playing ? <IconPause /> : <IconPlay />}
    </button>
  );
}
