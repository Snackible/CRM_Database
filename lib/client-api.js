// Browser-side helper for the JSON API. Throws an Error with the server's own message.
// quiet401: a 401 here is an expected answer (wrong sign-in, master or reset-admin password), not an
// expired session - show it inline instead of bouncing to /login. See lib/accounts.js's HttpError(401, ...).
export async function api(path, { method = "GET", body, quiet401 = false } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (res.status === 401 && !quiet401) {
    window.location.href = "/login";
    throw new Error("Sign in to continue.");
  }
  if (!res.ok) {
    const err = new Error(data.error || "Something went wrong.");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
