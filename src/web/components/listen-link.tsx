import { useEffect } from "react";
import { useCall } from "../lib/api";
import { setParams, useLocation } from "../lib/router";
import { trackOf } from "./calls";
import { usePlayer } from "./player";

/** Los enlaces «escuchar» que da la IA (…?escuchar=ID) abren esa llamada en el reproductor. */
export function ListenFromUrl() {
  const { search } = useLocation();
  const raw = search.get("escuchar");
  const id = raw && /^\d+$/.test(raw) ? Number(raw) : null;
  const call = useCall(id);
  const player = usePlayer();
  useEffect(() => {
    const c = call.data;
    if (!c || !c.record || id === null) return;
    if (player.track?.id !== c.id) player.toggle(trackOf(c));
    setParams({ escuchar: null }, { replace: true });
  }, [call.data, id, player]);
  return null;
}
