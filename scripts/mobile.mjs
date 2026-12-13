// Serve only the built game on a private LAN interface. No dev server or tunnel.
import { networkInterfaces } from "node:os";
import { preview } from "vite";
import QRCode from "qrcode";

const networks = Object.entries(networkInterfaces())
  .flatMap(([name, connections]) =>
    (connections ?? []).map((x) => ({ ...x, name })),
  )
  .filter(
    (x) =>
      x.family === "IPv4" &&
      !x.internal &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address),
  )
  .sort(
    (a, b) =>
      Number(!/^(en0|wlan|wi-?fi)/i.test(a.name)) -
      Number(!/^(en0|wlan|wi-?fi)/i.test(b.name)),
  );
const net = process.env.MOBILE_HOST
  ? networks.find((x) => x.address === process.env.MOBILE_HOST)
  : networks[0];
if (!net)
  throw new Error("Join a private Wi-Fi network and run npm run mobile again.");
const host = net.address;
const server = await preview({
  preview: {
    host,
    port: 4174,
    open: false,
    headers: { "Cache-Control": "no-cache" },
  },
});
const port = server.httpServer.address().port;
const url = "http://" + host + ":" + port + "/";
await QRCode.toFile("ECHO-SIX-mobile.png", url, {
  width: 420,
  errorCorrectionLevel: "M",
  margin: 4,
});
console.log(await QRCode.toString(url, { type: "terminal", small: true }));
console.log(
  "Open " +
    url +
    " or scan ECHO-SIX-mobile.png on the same Wi-Fi. Keep this process running.",
);
