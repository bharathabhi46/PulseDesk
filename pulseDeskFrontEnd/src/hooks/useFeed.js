import { useEffect, useState } from "react";
import { http } from "../api/http";
import { useSocket } from "./useSocket";

export function useFeed(path, event = "tickets:changed") {
  const socket = useSocket();
  const [state, set] = useState({});
  useEffect(() => {
    let version = 0;
    const load = async () => {
      const current = ++version;
      try {
        const { data } = await http.get(path);
        if (current === version) set({ data, path });
      } catch (error) {
        if (current === version)
          set({
            error: error.response?.data?.message || "Unable to load this view. Refresh to retry.",
            path,
          });
      }
    };
    load();
    socket?.on(event, load);
    socket?.on("connect", load);
    window.addEventListener(event, load);
    return () => {
      version++;
      socket?.off(event, load);
      socket?.off("connect", load);
      window.removeEventListener(event, load);
    };
  }, [path, event, socket]);
  return state.path === path ? state : {};
}
