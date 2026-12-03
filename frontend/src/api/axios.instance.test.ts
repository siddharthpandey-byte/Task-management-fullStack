import { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_ENDPOINTS } from "./api.endpoints";
import { HttpError } from "./api.helper";
import { onSessionExpired } from "./auth.events";
import axiosInstance from "./axios.instance";

// A fake server: each URL answers with the next status in its script (the last
// status repeats). Every call is recorded so tests can count refreshes/retries.
function fakeServer(script: Record<string, number[]>) {
  const calls: string[] = [];
  const adapter: AxiosAdapter = async (config) => {
    const url = config.url ?? "";
    calls.push(url);
    const statuses = script[url] ?? [200];
    const status = statuses.length > 1 ? statuses.shift()! : statuses[0];
    const response: AxiosResponse = {
      data:
        status < 400
          ? { success: true, data: { url } }
          : { success: false, message: `${status}`, errors: [] },
      status,
      statusText: String(status),
      headers: {},
      config: { ...config, headers: config.headers ?? new AxiosHeaders() },
    };
    if (status >= 400) {
      throw new AxiosError(`HTTP ${status}`, String(status), response.config, null, response);
    }
    return response;
  };
  return { adapter, calls };
}

const REFRESH = API_ENDPOINTS.AUTH.REFRESH;
let expired: ReturnType<typeof vi.fn<() => void>>;
let unsubscribe: () => void;
const originalAdapter = axiosInstance.defaults.adapter;

function serve(script: Record<string, number[]>) {
  const server = fakeServer(script);
  axiosInstance.defaults.adapter = server.adapter;
  return server.calls;
}

beforeEach(() => {
  expired = vi.fn<() => void>();
  unsubscribe = onSessionExpired(expired);
});
afterEach(() => {
  unsubscribe();
  axiosInstance.defaults.adapter = originalAdapter;
});

describe("axios auth interceptor", () => {
  it("refreshes once on a 401 and retries the request", async () => {
    const calls = serve({ "/tasks": [401, 200], [REFRESH]: [200] });
    const res = await axiosInstance.get("/tasks");
    expect(res.status).toBe(200);
    expect(calls).toEqual(["/tasks", REFRESH, "/tasks"]);
    expect(expired).not.toHaveBeenCalled();
  });

  it("shares a single refresh between concurrent requests", async () => {
    const calls = serve({
      "/tasks": [401, 200],
      "/projects": [401, 200],
      "/dashboard": [401, 200],
      [REFRESH]: [200],
    });
    await Promise.all(["/tasks", "/projects", "/dashboard"].map((u) => axiosInstance.get(u)));
    expect(calls.filter((url) => url === REFRESH)).toHaveLength(1);
    expect(calls).toHaveLength(7); // 3 failures + 1 refresh + 3 retries
  });

  it("signs out when the refresh fails", async () => {
    serve({ "/tasks": [401], [REFRESH]: [401] });
    await expect(axiosInstance.get("/tasks")).rejects.toBeInstanceOf(HttpError);
    expect(expired).toHaveBeenCalledOnce();
  });

  it("signs out when the retried request is still refused", async () => {
    const calls = serve({ "/tasks": [401, 401], [REFRESH]: [200] });
    await expect(axiosInstance.get("/tasks")).rejects.toMatchObject({ status: 401 });
    // exactly one refresh: never loops
    expect(calls).toEqual(["/tasks", REFRESH, "/tasks"]);
    expect(expired).toHaveBeenCalledOnce();
  });

  it("never refreshes for auth endpoints (a 401 there means bad credentials)", async () => {
    const calls = serve({ [API_ENDPOINTS.AUTH.LOGIN]: [401] });
    await expect(axiosInstance.post(API_ENDPOINTS.AUTH.LOGIN, {})).rejects.toMatchObject({
      status: 401,
    });
    expect(calls).toEqual([API_ENDPOINTS.AUTH.LOGIN]);
    expect(expired).not.toHaveBeenCalled();
  });

  it("passes other errors through as HttpError without refreshing", async () => {
    const calls = serve({ "/tasks/WEB-1": [403] });
    const error = await axiosInstance.get("/tasks/WEB-1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 403, message: "403" });
    expect(calls).toEqual(["/tasks/WEB-1"]);
    expect(expired).not.toHaveBeenCalled();
  });
});
