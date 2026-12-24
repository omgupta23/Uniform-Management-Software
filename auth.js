const crypto = require("crypto");
const express = require("express");

const USER = process.env.ADMIN_USER || "admin";
const PASS = process.env.ADMIN_PASSWORD;
const TTL = 12 * 60 * 60 * 1000; // stay logged in for 12 hours
const sessions = new Map();
let fails = 0,
  lockedUntil = 0;

const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));
const token = (req) =>
  /(?:^|;\s*)ku_session=([a-f0-9]+)/.exec(req.headers.cookie || "")?.[1];

const page = (
  msg = "",
) => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Log in - Krishna Uniforms</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1B2E4B;font-family:system-ui,sans-serif}
form{background:#fff;padding:32px;border-radius:14px;width:min(320px,86vw);border-top:6px solid #B7791F}
h1{margin:0 0 20px;font-size:22px;color:#1B2E4B}label{display:block;font-size:13px;margin-bottom:14px}
input,button{box-sizing:border-box;width:100%;padding:10px;margin-top:4px;font:inherit;border:1px solid #CFC8B9;border-radius:6px}
button{background:#1B2E4B;color:#fff;border:0;cursor:pointer}p{color:#B42318;font-size:13px}</style>
<form method="post" action="/login"><h1>Krishna Uniforms</h1>
<label>Username<input name="username" autocomplete="username" required autofocus></label>
<label>Password<input name="password" type="password" autocomplete="current-password" required></label>
<button>Log in</button><p>${msg}</p></form></html>`;

module.exports = function auth(app) {
  if (!PASS)
    throw new Error("ADMIN_PASSWORD is missing. Add it to your .env file.");
  app.get("/login", (req, res) => res.send(page()));
  app.post("/login", express.urlencoded({ extended: false }), (req, res) => {
    if (Date.now() < lockedUntil)
      return res.status(429).send(page("Too many tries. Wait 1 minute."));
    const { username = "", password = "" } = req.body || {};
    if (!(same(username, USER) & same(password, PASS))) {
      if (++fails >= 5) {
        lockedUntil = Date.now() + 60000;
        fails = 0;
      }
      return res.status(401).send(page("Wrong username or password."));
    }
    fails = 0;
    const t = crypto.randomBytes(32).toString("hex");
    sessions.set(t, Date.now() + TTL);
    res.cookie("ku_session", t, {
      httpOnly: true,
      secure: !!process.env.RENDER,
      sameSite: "strict",
      maxAge: TTL,
    });
    res.redirect("/");
  });
  app.get("/logout", (req, res) => {
    sessions.delete(token(req));
    res.clearCookie("ku_session");
    res.redirect("/login");
  });
  // Everything registered after this needs a login
  app.use((req, res, next) => {
    if (sessions.get(token(req)) > Date.now()) return next();
    if (req.path.startsWith("/api/"))
      return res.status(401).json({ error: "Please log in again." });
    res.redirect("/login");
  });
};
