import { createContext, useContext, useEffect, useCallback, useState } from "react";
import { http } from "../api/http";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem("pulsedesk_token"));
  const [loading, setLoading] = useState(Boolean(token));

  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const refresh = () => setToken(localStorage.getItem("pulsedesk_token"));
    const sync = (e) => {
      if (e.key === "pulsedesk_refresh_token") window.location.reload();
    };
    window.addEventListener("session-renewed", refresh);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("session-renewed", refresh);
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    let active = true;
    const loadMe = async () => {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const { data } = await http.get("/auth/me");
        if (active) setUser(data.user);
      } catch (err) {
        if (!active) return;
        if (err.response?.status !== 401) {
          setFailed(true);
          return;
        }
        setUser(null);
        localStorage.removeItem("pulsedesk_token");
        localStorage.removeItem("pulsedesk_refresh_token");
        setToken(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadMe();
    return () => {
      active = false;
    };
  }, [token, attempt]);

  const login = async (payload) => {
    const { data } = await http.post("/auth/login", payload);
    localStorage.setItem("pulsedesk_token", data.token);
    localStorage.setItem("pulsedesk_refresh_token", data.refreshToken);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const signup = async (payload) => {
    const { data } = await http.post("/auth/signup", payload);
    localStorage.setItem("pulsedesk_token", data.token);
    localStorage.setItem("pulsedesk_refresh_token", data.refreshToken);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    await http.post("/auth/logout", {}, { timeout: 3000 }).catch(() => {});
    clearSession();
  };
  const clearSession = useCallback(() => {
    localStorage.removeItem("pulsedesk_token");
    setFailed(false);
    localStorage.removeItem("pulsedesk_refresh_token");
    setToken(null);
    setUser(null);
  }, []);

  const value = {
      user,
      token,
      loading,
      login,
      signup,
      logout,
      clearSession,
      isStaff: ["superadmin", "admin", "manager", "agent"].includes(user?.role),
  };

  if (failed && !user && token) return (
    <main className="grid min-h-screen place-content-center gap-4">
      <p>Couldn’t connect to PulseDesk.</p>
      <button className="primary" onClick={() => { setFailed(false); setLoading(true); retry(attempt + 1); }}>
        Try again
      </button>
      <button onClick={clearSession}>Sign out</button>
    </main>
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
