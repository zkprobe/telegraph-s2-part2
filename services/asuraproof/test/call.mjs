import handler from "../api/index.js";

export async function call(route, query = {}) {
  const qs = new URLSearchParams(query).toString();
  const req = {
    url: `/${route}${qs ? `?${qs}` : ""}`,
    headers: { "user-agent": "asuraproof-test", "x-forwarded-for": "127.0.0.1" },
  };
  let status = 0;
  let raw = "";
  const res = {
    set statusCode(c) { status = c; },
    get statusCode() { return status; },
    setHeader() {},
    end(s) { raw = s; },
  };
  await handler(req, res);
  return { status, out: JSON.parse(raw) };
}
