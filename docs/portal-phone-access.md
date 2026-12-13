# Phone access

The portal runs on this Mac. A phone on the same Wi-Fi or hotspot opens it with a
stable local address. There is no cloud service, no VPN, and no account.

## How it works

- `npm run portal` starts Next on `0.0.0.0:4311` and creates `portal/data/access.json`.
- Loopback (`127.0.0.1`, `localhost`) needs no key.
- Any other device must send the key once: `http://<mac>.local:4311/?k=<key>`.
  The middleware swaps it for a one-year HttpOnly cookie and redirects to the clean URL.
- Hosts other than loopback, `*.local`, and private IPv4 ranges get `403`.
- `/settings/phone` shows the QR code for that pairing link.

## Stable address

The settings page shows one QR code per network address. The primary QR uses the
numeric address, because Android has no mDNS resolver: Chrome on Android returns
`DNS_PROBE_FINISHED_NXDOMAIN` for any `.local` name.

A numeric address can change with the network. When the page stops loading, open
`/settings/phone` on the Mac and scan the new QR. The pairing cookie survives, so
the phone does not need to pair again; only the host in the bookmark changes.

`http://<mac>.local:4311` works on iPhone and Safari through Bonjour and survives
address changes. It does not work on Android.

The hotspot address is fixed only while the hotspot stays on. Android hotspots
usually use `192.168.43.x`; iPhone hotspots use `172.20.10.x`.

## Phone hotspot

1. On the iPhone, turn on Personal Hotspot. Keep the network name stable.
2. On the Mac, join it once, then set **Auto-Join** for that network:
   System Settings → Wi-Fi → Details (next to the network) → Auto-Join.
3. Open `/settings/phone` on the Mac and scan the QR with the phone camera.
4. Bookmark the clean URL.

macOS does not switch away from a working network by itself. If the Mac stays on
home Wi-Fi while the phone is on the hotspot, the two are on different networks
and cannot reach each other. Pick one network for both devices.

If the hotspot is toggled off and on, the Mac rejoins only when Auto-Join is on
for that network. macOS may take a few seconds to reassociate.

## Firewall

The first non-loopback connection can trigger the macOS application firewall.
Allow incoming connections for `node`, or the phone sees a timeout with no error
on the Mac. Check under System Settings → Network → Firewall → Options.

## Remote access over a tunnel

Use this when the phone is on mobile data and not on the Mac's network.

```sh
npm run portal     # terminal 1, keep it running
npm run tunnel     # terminal 2, keep it running
```

The tunnel command uses Cloudflare's quick tunnel. It prints two links:

- `Tunnel` is the public HTTPS URL.
- `Pairing` is the same URL with the access key. Open it once on the phone.

The middleware allows `*.trycloudflare.com` hosts, but a tunnel host is never
loopback and never key-free. A request without the key gets a 403 page. The
pairing link swaps the key for an HttpOnly cookie and removes the key from the
URL. The tunnel URL also appears in Settings → Phone access with a QR code.

Stop the tunnel with Ctrl+C. The URL dies with the process, so the next start
prints a new one. Pair again with the new link.

## Security boundaries

- HTTP on the local network; HTTPS through the tunnel. Do not reuse important
  passwords on this app.
- The key is a bearer credential. Anyone who has the pairing link can pair.
  Treat the tunnel pairing link like a password.
- Rotate by deleting `portal/data/access.json` and restarting. Every device must
  pair again.
- `noindex` is set globally. The tunnel URL is still public, so stop the tunnel
  when you do not need it.
- Never add a second proxy or a tunnel rule that skips the middleware key gate.

## Limits

- Same network needs no tunnel. Mobile data needs the tunnel.
- Android cannot resolve `.local`. Use the numeric QR.
- The phone must be paired again after a key rotation or a cookie clear.
- A quick tunnel URL changes on every start.
