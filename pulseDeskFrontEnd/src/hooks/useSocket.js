import { useEffect, useState, createContext, useContext } from "react";
import { io } from "socket.io-client";
import { API_URL, http } from "../api/http";
import { useAuth } from "../context/AuthContext";
export const SocketContext = createContext(null);
export const useSocket = () => useContext(SocketContext);
export function useConnection() {
  const { token } = useAuth();
  const [socket, setSocket] = useState(null);
  useEffect(() => {
    if (!token) return;
    const client = io(import.meta.env.VITE_SOCKET_URL || new URL(API_URL, location.origin).origin, {
      auth: { token },
    });
    client.on("disconnect", (reason) => {
      if (reason === "io server disconnect") http.get("/auth/me").catch(() => {});
    });
    setSocket(client);
    return () => client.disconnect();
  }, [token]);
  return socket;
}
