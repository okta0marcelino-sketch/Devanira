export const url = "/api/v1/";
const codes: Record<number, string> = {
  401: "signIn",
  404: "notFound",
  409: "conflict",
  429: "tooMany",
};
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const response = await fetch(url + path, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok)
    throw Error(
      codes[response.status] ?? (response.status >= 500 ? "offline" : "error"),
    );
  return response.json();
}
// Sign-in reports why it was refused, so the form can ask for a code.
export async function signIn(token: string, code: string) {
  const response = await fetch(url + "session", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token,
      ...(code ? { code } : {}),
      label: device(),
    }),
  });
  if (response.ok) return "";
  if (response.status === 429) return "tooManyCodes";
  if (response.status !== 401) return "offline";
  const { error } = await response.json().catch(() => ({ error: "" }));
  return error === "Code required"
    ? "codeNeeded"
    : error === "Wrong code"
      ? "codeWrong"
      : "wrongKey";
}
// A short, readable name for the list of signed-in devices.
function device() {
  const a = navigator.userAgent;
  const system =
    a.match(/iPhone|iPad|Android|Windows|CrOS|Mac OS X|Linux/)?.[0] ?? "Web";
  const browser =
    a.match(/Edg|SamsungBrowser|OPR|Firefox|Chrome|Safari/)?.[0] ?? "";
  return [
    browser.replace("Edg", "Edge").replace("OPR", "Opera"),
    system.replace("Mac OS X", "Mac"),
  ]
    .filter(Boolean)
    .join(" · ");
}
export type T = (k: string) => string;
