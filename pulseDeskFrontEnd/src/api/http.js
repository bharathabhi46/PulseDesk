import axios from "axios";
export const API_URL = (
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "/api" : "http://localhost:5000/api")
).replace(/\/$/, "");
export const http = axios.create({ baseURL: API_URL, timeout: 45000 });
const access = "pulsedesk_token",
  refresh = "pulsedesk_refresh_token";
http.interceptors.request.use((config) => {
  const token = localStorage.getItem(access);
  if (token) config.headers.Authorization = "Bearer " + token;
  return config;
});
let pending;
async function renew(secret) {
  try {
    const { data } = await axios.post(
      API_URL + "/auth/refresh",
      { refreshToken: secret },
      { timeout: 15000 },
    );
    if (localStorage.getItem(refresh) !== secret) throw Error("Session changed");
    localStorage.setItem(access, data.token);
    window.dispatchEvent(new Event("session-renewed"));
  } catch (error) {
    if (error.response?.status === 401 && localStorage.getItem(refresh) === secret) {
      localStorage.removeItem(access);
      localStorage.removeItem(refresh);
      window.location.replace("/login");
    }
    throw error;
  } finally {
    pending = null;
  }
}
http.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    const secret = localStorage.getItem(refresh);
    if (
      !secret ||
      error.response?.status !== 401 ||
      request._retry ||
      /^\/auth\/(login|signup|forgot-password|reset-password)$/.test(request.url)
    )
      throw error;
    request._retry = true;
    await (pending ??= renew(secret));
    return http(request);
  },
);
